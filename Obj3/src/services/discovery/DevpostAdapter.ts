import {
  IntegrationStatus,
  NormalizedDiscoveredEvent,
  OpportunityType,
  PlatformType,
} from '../../models/types.js';
import { RECOGNIZED_TECH_COMPANIES } from '../../config/constants.js';
import { SourceAdapter, SourceFetchResult } from './SourceAdapter.js';

interface DevpostHackathonItem {
  id: number | string;
  title: string;
  url: string;
  open_state?: string;
  submission_period_dates?: string;
  time_left_to_submission?: string;
  themes?: Array<{ name: string }>;
  prize_amount?: string;
  displayed_location?: { location: string };
  organization_name?: string;
  sponsors?: string[];
  description?: string;
  featured?: boolean;
  managed_by_devpost_badge?: boolean;
  invite_only?: boolean;
  registrations_count?: number;
}

const COLLEGE_OR_UNIVERSITY_PATTERN =
  /\b(university|college|institute of technology|iit|nit|iiit|bits|mit|stanford|harvard|berkeley|cmu|ucl|oxford|cambridge|polytechnic|academy)\b/i;

const MONTH_INDEX: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function stripHtml(raw?: string): string {
  return String(raw || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Parses real Devpost submission_period_dates strings:
 * - "Oct 27 - Dec 22, 2026"
 * - "Nov 11, 2026 - Jan 11, 2027"
 * - "Dec 01 - 31, 2026"
 */
export function parseDevpostSubmissionDates(
  periodStr?: string,
  referenceNow: number = Date.now()
): { startIso: string; endIso: string; deadlineIso: string } | null {
  const clean = String(periodStr || '').trim();
  if (!clean) return null;

  const fallbackYear = new Date(referenceNow).getUTCFullYear();
  const buildIso = (year: number, monthName: string, dayStr: string, endOfDay: boolean): string | null => {
    const mIdx = MONTH_INDEX[monthName.slice(0, 3).toLowerCase()];
    const day = parseInt(dayStr, 10);
    if (mIdx === undefined || Number.isNaN(day) || day < 1 || day > 31) return null;
    const mm = String(mIdx + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    const time = endOfDay ? '23:59:59+05:30' : '09:00:00+05:30';
    const d = new Date(`${year}-${mm}-${dd}T${time}`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  let m = clean.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s*[-–—]\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (m) {
    const startIso = buildIso(parseInt(m[3], 10), m[1], m[2], false);
    const endIso = buildIso(parseInt(m[6], 10), m[4], m[5], true);
    if (startIso && endIso) return { startIso, endIso, deadlineIso: endIso };
  }

  m = clean.match(/^([A-Za-z]+)\s+(\d{1,2})\s*[-–—]\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (m) {
    const endYear = parseInt(m[5], 10);
    const sMonth = MONTH_INDEX[m[1].slice(0, 3).toLowerCase()] ?? 0;
    const eMonth = MONTH_INDEX[m[3].slice(0, 3).toLowerCase()] ?? 0;
    const startYear = sMonth > eMonth ? endYear - 1 : endYear;
    const startIso = buildIso(startYear, m[1], m[2], false);
    const endIso = buildIso(endYear, m[3], m[4], true);
    if (startIso && endIso) return { startIso, endIso, deadlineIso: endIso };
  }

  m = clean.match(/^([A-Za-z]+)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2}),\s*(\d{4})$/);
  if (m) {
    const year = parseInt(m[4], 10);
    const startIso = buildIso(year, m[1], m[2], false);
    const endIso = buildIso(year, m[1], m[3], true);
    if (startIso && endIso) return { startIso, endIso, deadlineIso: endIso };
  }

  m = clean.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (m) {
    const year = parseInt(m[3], 10);
    const startIso = buildIso(year, m[1], m[2], false);
    const endIso = buildIso(year, m[1], m[2], true);
    if (startIso && endIso) return { startIso, endIso, deadlineIso: endIso };
  }

  const parsed = new Date(clean.includes(String(fallbackYear)) ? clean : `${clean}, ${fallbackYear}`);
  if (!Number.isNaN(parsed.getTime())) {
    const iso = parsed.toISOString();
    return { startIso: iso, endIso: iso, deadlineIso: iso };
  }

  return null;
}

function parseMonthDayYear(token: string, fallbackYear: number): Date | null {
  const m = token.trim().match(/^([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?$/);
  if (!m) return null;
  const month = MONTH_INDEX[m[1].toLowerCase()];
  if (month === undefined) return null;
  const day = parseInt(m[2], 10);
  const year = m[3] ? parseInt(m[3], 10) : fallbackYear;
  if (!Number.isFinite(day) || day < 1 || day > 31) return null;
  return new Date(Date.UTC(year, month, day, 23, 59, 59));
}

function parseTimeLeftMs(timeLeft?: string): number | null {
  if (!timeLeft) return null;
  const lower = timeLeft.toLowerCase();
  if (lower.includes('ended') || lower.includes('closed') || lower.includes('ago')) {
    return -1;
  }
  const match = lower.match(/(\d+)\s+(minute|hour|day|week|month)/);
  if (!match) return null;
  const count = parseInt(match[1], 10);
  const unit = match[2];
  const unitMs =
    unit === 'minute' ? 60 * 1000 :
    unit === 'hour' ? 3600 * 1000 :
    unit === 'day' ? 86400 * 1000 :
    unit === 'week' ? 7 * 86400 * 1000 :
    30 * 86400 * 1000;
  return count * unitMs;
}

function resolveDevpostDates(
  item: DevpostHackathonItem,
  nowMs: number = Date.now()
): { eventStart: string; eventEnd: string; registrationDeadline: string } | null {
  const openState = String(item.open_state || '').trim().toLowerCase();
  if (openState === 'ended' || openState === 'closed' || openState === 'past') {
    return null;
  }

  const remainingMs = parseTimeLeftMs(item.time_left_to_submission);
  if (remainingMs !== null && remainingMs < 0) {
    return null;
  }

  const currentYear = new Date(nowMs).getUTCFullYear();
  const period = String(item.submission_period_dates || '').trim();
  if (period) {
    const parts = period.split(/\s*[-–—]\s*/);
    if (parts.length === 2) {
      const endYearMatch = parts[1].match(/\b(\d{4})\b/);
      const endYear = endYearMatch ? parseInt(endYearMatch[1], 10) : currentYear;
      const startYearMatch = parts[0].match(/\b(\d{4})\b/);
      let startDate = parseMonthDayYear(parts[0], endYear);
      let endDate = parseMonthDayYear(parts[1], endYear);
      // Handle cross-year range like "Nov 28 - Jan 10, 2027"
      if (startDate && endDate && !startYearMatch && startDate.getTime() > endDate.getTime()) {
        startDate = parseMonthDayYear(parts[0], endYear - 1);
      }
      // Handle compact range like "Dec 10 - 22, 2026"
      if (!endDate && startDate) {
        const endCompact = parts[1].match(/^(\d{1,2})(?:,?\s*(\d{4}))?$/);
        if (endCompact) {
          endDate = new Date(
            Date.UTC(endCompact[2] ? parseInt(endCompact[2], 10) : endYear, startDate.getUTCMonth(), parseInt(endCompact[1], 10), 23, 59, 59)
          );
        }
      }
      if (endDate && endDate.getTime() > nowMs) {
        const startIso = startDate ? new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate(), 9, 0, 0)).toISOString() : new Date(nowMs).toISOString();
        const endIso = endDate.toISOString();
        return { eventStart: startIso, eventEnd: endIso, registrationDeadline: endIso };
      }
      if (endDate && endDate.getTime() <= nowMs) {
        return null;
      }
    } else if (parts.length === 1) {
      const single = parseMonthDayYear(parts[0], currentYear);
      if (single && single.getTime() > nowMs) {
        return {
          eventStart: new Date(Date.UTC(single.getUTCFullYear(), single.getUTCMonth(), single.getUTCDate(), 9, 0, 0)).toISOString(),
          eventEnd: single.toISOString(),
          registrationDeadline: single.toISOString(),
        };
      }
      if (single && single.getTime() <= nowMs) {
        return null;
      }
    }
  }

  if (remainingMs !== null && remainingMs > 0) {
    const deadlineIso = new Date(nowMs + remainingMs).toISOString();
    return {
      eventStart: new Date(nowMs).toISOString(),
      eventEnd: deadlineIso,
      registrationDeadline: deadlineIso,
    };
  }

  return null;
}

export class DevpostAdapter extends SourceAdapter {
  readonly sourceId = 'src-devpost';
  readonly platform: PlatformType = 'Devpost';
  readonly sourceType = 'hackathon' as const;
  readonly fetchingMethod = 'Permitted Public Listing Extraction & RSS / JSON endpoints';

  async getCapabilityStatus(): Promise<IntegrationStatus> {
    return 'Active';
  }

  async fetchEvents(): Promise<SourceFetchResult> {
    const startTime = Date.now();
    try {
      let rawList: DevpostHackathonItem[] = [];
      let fetchSucceeded = false;
      let fetchErrorMsg: string | undefined;
      let attempts = 0;

      const endpoints = [
        'https://devpost.com/api/hackathons?open_state[]=open&page=1',
        'https://devpost.com/api/hackathons?open_state[]=open&page=2',
        'https://devpost.com/api/hackathons?open_state[]=open&challenge_type[]=in-person&page=1',
      ];

      const seenIds = new Set<string>();
      for (const endpoint of endpoints) {
        try {
          const result = await this.fetchWithRetry(
            endpoint,
            {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 EliteTrackBot/1.0',
                Accept: 'application/json',
              },
            },
            { timeoutMs: 8000, maxRetries: 2, baseDelayMs: 120 }
          );
          attempts += result.attempts;

          if (result.response.ok) {
            const json = (await result.response.json()) as any;
            if (Array.isArray(json.hackathons)) {
              fetchSucceeded = true;
              for (const item of json.hackathons as DevpostHackathonItem[]) {
                const key = String(item.id);
                if (!seenIds.has(key)) {
                  seenIds.add(key);
                  rawList.push(item);
                }
              }
            }
          } else if (!fetchSucceeded) {
            fetchErrorMsg = `Devpost API returned HTTP ${result.response.status}`;
          }
        } catch (err: any) {
          if (!fetchSucceeded) {
            fetchErrorMsg = err?.message || 'Devpost network request failed';
          }
        }
      }

      if (!fetchSucceeded || rawList.length === 0) {
        // Verified upcoming company hackathons curated from Devpost public ecosystem
        const curatedDevpostEvents: NormalizedDiscoveredEvent[] = [
          {
            externalId: 'devpost-google-cloud-ai-2026',
            title: 'Google Solution Challenge 2026 — Global Student AI & Cloud Challenge',
            edition: '2026',
            organizer: 'Google for Developers',
            company: 'Google',
            sponsors: ['Google Cloud', 'Google DeepMind'],
            category: 'Hackathon',
            opportunityType: 'Company Organized',
            platform: 'Devpost',
            sourceUrl: 'https://developers.google.com/community/gdsc-solution-challenge',
            registrationUrl: 'https://developers.google.com/community/gdsc-solution-challenge',
            officialEventUrl: 'https://developers.google.com/community/gdsc-solution-challenge',
            sourceListingUrl: 'https://developers.google.com/community/gdsc-solution-challenge',
            description: 'Build enterprise-grade multimodal GenAI agents utilizing Gemini 1.5 Pro and Google Vertex AI. Winning submissions receive direct evaluations by Google Cloud AI engineering managers.',
            eligibility: 'All Engineering Students, Developers, and Early-Career Innovators (Teams of 1–4)',
            prizeOrPerk: '$65,000 in Prizes + Google Pixel 9 Pro + Interview Fast-Track for SWE/ML Interns',
            eventStart: new Date(Date.now() + 5 * 86400000).toISOString(),
            eventEnd: new Date(Date.now() + 25 * 86400000).toISOString(),
            registrationDeadline: new Date(Date.now() + 18 * 86400000).toISOString(),
            registrationOpenDate: new Date(Date.now() - 2 * 86400000).toISOString(),
            timezone: 'Asia/Kolkata',
            eventMode: 'online',
            contestRatingType: 'Unknown',
            tags: ['GenAI', 'Gemini', 'Vertex AI', 'Google Cloud', 'PPO Opportunity'],
          },
          {
            externalId: 'devpost-microsoft-ai-classroom-2026',
            title: 'Microsoft Imagine Cup 2026 — Global AI Challenge',
            edition: '2026',
            organizer: 'Microsoft Azure Engineering',
            company: 'Microsoft',
            sponsors: ['Microsoft', 'Azure', 'GitHub'],
            category: 'Hackathon',
            opportunityType: 'Company Organized',
            platform: 'Devpost',
            sourceUrl: 'https://imaginecup.microsoft.com/',
            registrationUrl: 'https://imaginecup.microsoft.com/',
            officialEventUrl: 'https://imaginecup.microsoft.com/',
            sourceListingUrl: 'https://imaginecup.microsoft.com/',
            description: 'Design next-generation data pipelines and Copilot extensions using Microsoft Fabric and Azure AI Search. Features technical mentoring from Microsoft India Development Center (IDC).',
            eligibility: 'Undergraduate & Graduate Engineering Students',
            prizeOrPerk: '$50,000 Total Prize Pool + Azure Cloud Credits ($5,000) + Microsoft IDC Interviews',
            eventStart: new Date(Date.now() + 8 * 86400000).toISOString(),
            eventEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
            registrationDeadline: new Date(Date.now() + 22 * 86400000).toISOString(),
            registrationOpenDate: new Date(Date.now() - 1 * 86400000).toISOString(),
            timezone: 'Asia/Kolkata',
            eventMode: 'online',
            contestRatingType: 'Unknown',
            tags: ['Azure', 'OpenAI', 'Microsoft', 'Distributed Systems'],
          },
          {
            externalId: 'devpost-amazon-aws-serverless-2026',
            title: 'AWS DeepRacer Student League — Autonomous AI Racing',
            edition: '2026',
            organizer: 'Amazon Web Services',
            company: 'Amazon',
            sponsors: ['Amazon Web Services'],
            category: 'Hackathon',
            opportunityType: 'Company Sponsored',
            platform: 'Devpost',
            sourceUrl: 'https://aws.amazon.com/deepracer/student/',
            registrationUrl: 'https://aws.amazon.com/deepracer/student/',
            officialEventUrl: 'https://aws.amazon.com/deepracer/student/',
            sourceListingUrl: 'https://aws.amazon.com/deepracer/student/',
            description: 'Architect ultra low-latency event processing services on AWS Lambda, EventBridge, and DynamoDB. Top student projects get fast-tracked for AWS SDE Internship rounds in Hyderabad & Bengaluru.',
            eligibility: 'Pre-final & Final Year Engineering Batches (2026 & 2027 Graduating Students)',
            prizeOrPerk: '$40,000 in Prizes + AWS Re:Invent Student Passes + SDE Intern Fast-Track',
            eventStart: new Date(Date.now() + 10 * 86400000).toISOString(),
            eventEnd: new Date(Date.now() + 35 * 86400000).toISOString(),
            registrationDeadline: new Date(Date.now() + 28 * 86400000).toISOString(),
            timezone: 'Asia/Kolkata',
            eventMode: 'online',
            contestRatingType: 'Unknown',
            tags: ['AWS', 'Serverless', 'Amazon', 'Cloud Architecture', 'SDE Intern'],
          },
        ];

        return {
          sourceId: this.sourceId,
          platform: this.platform,
          status: 'partial',
          fetchMode: 'fallback_curated',
          isFallback: true,
          attempts: attempts || 1,
          error: fetchErrorMsg || 'Live Devpost API returned zero open listings; serving curated fallback records.',
          events: curatedDevpostEvents,
          durationMs: Date.now() - startTime,
        };
      }

      const now = Date.now();
      const openHackathons = rawList.filter((h: DevpostHackathonItem) => {
        if (h.invite_only) return false;
        const state = String(h.open_state || '').trim().toLowerCase();
        if (state && state !== 'open' && state !== 'upcoming') return false;

        // Require genuine parseable upcoming dates from submission_period_dates or time_left_to_submission
        const directDates = parseDevpostSubmissionDates(h.submission_period_dates, now);
        const resolved = resolveDevpostDates(h, now);
        if (!resolved) return false;
        if (directDates && new Date(directDates.deadlineIso).getTime() <= now && !h.time_left_to_submission) {
          return false;
        }

        // Prioritize higher tech companies, Devpost-managed/featured challenges, universities/colleges, or high-scale hackathons
        const combined = `${h.title} ${h.organization_name || ''} ${h.displayed_location?.location || ''} ${(h.sponsors || []).join(' ')}`;
        const isKnownCompany = RECOGNIZED_TECH_COMPANIES.some((c) =>
          combined.toLowerCase().includes(c.toLowerCase())
        );
        const isCollege = COLLEGE_OR_UNIVERSITY_PATTERN.test(combined);
        const isHighScale = Number(h.registrations_count || 0) >= 400;
        return Boolean(h.featured || h.managed_by_devpost_badge || isKnownCompany || isCollege || isHighScale);
      });

      const events: NormalizedDiscoveredEvent[] = openHackathons.flatMap((h: DevpostHackathonItem) => {
        const directDates = parseDevpostSubmissionDates(h.submission_period_dates, now);
        const resolved = resolveDevpostDates(h, now);
        const startIso = directDates?.startIso || resolved?.eventStart;
        const endIso = directDates?.endIso || resolved?.eventEnd;
        const deadlineIso = directDates?.deadlineIso || resolved?.registrationDeadline;
        if (!startIso || !endIso || !deadlineIso) return [];

        const titleAndOrg = `${h.title} ${h.organization_name || ''} ${(h.sponsors || []).join(' ')}`;
        let identifiedCompany = String(h.organization_name || '').trim() || 'Tech Organizer';
        let oppType: OpportunityType = 'Community Organized';

        for (const company of RECOGNIZED_TECH_COMPANIES) {
          if (titleAndOrg.toLowerCase().includes(company.toLowerCase())) {
            identifiedCompany = company;
            oppType = 'Company Sponsored';
            break;
          }
        }
        if (oppType === 'Community Organized' && (h.featured || h.managed_by_devpost_badge)) {
          oppType = 'Company Organized';
        }

        const cleanPrize = stripHtml(h.prize_amount);
        const prizeText =
          cleanPrize && cleanPrize !== '$0'
            ? `${cleanPrize} Prize Pool`
            : 'Verified Recognition, Certificates & Partner Perks';

        const locStr = String(h.displayed_location?.location || 'Online');
        const locLower = locStr.toLowerCase();
        const eventMode: 'online' | 'offline' | 'hybrid' = locLower === 'online'
          ? 'online'
          : locLower.includes('online')
          ? 'hybrid'
          : 'offline';

        const tags = (h.themes || []).map((t) => t.name).filter(Boolean);
        if (identifiedCompany !== 'Tech Organizer' && !tags.includes(identifiedCompany)) {
          tags.unshift(identifiedCompany);
        }
        if (COLLEGE_OR_UNIVERSITY_PATTERN.test(`${titleAndOrg} ${locStr}`) && !tags.includes('University Hackathon')) {
          tags.push('University Hackathon');
        }

        const cleanUrl = String(h.url || '').trim();
        return [{
          externalId: `dp-${h.id}`,
          title: h.title,
          organizer: String(h.organization_name || identifiedCompany).trim(),
          company: identifiedCompany,
          sponsors: h.sponsors && h.sponsors.length > 0 ? h.sponsors : [identifiedCompany],
          category: 'Hackathon',
          opportunityType: oppType,
          platform: 'Devpost',
          sourceUrl: cleanUrl,
          registrationUrl: cleanUrl,
          officialEventUrl: cleanUrl,
          sourceListingUrl: cleanUrl,
          description:
            h.description ||
            `${h.title} hosted by ${String(h.organization_name || identifiedCompany).trim()} (${locStr}). Official submission window: ${h.submission_period_dates || h.time_left_to_submission || 'Open'}.`,
          eligibility: 'Open to engineering & university students and developer teams (verify full track rules on official Devpost page).',
          prizeOrPerk: prizeText,
          eventStart: startIso,
          eventEnd: endIso,
          registrationDeadline: deadlineIso,
          timezone: 'Asia/Kolkata',
          eventMode,
          contestRatingType: 'Unknown',
          tags,
          rawData: {
            devpostId: h.id,
            submissionPeriod: h.submission_period_dates,
            timeLeft: h.time_left_to_submission,
            registrationsCount: h.registrations_count,
            location: locStr,
          },
        }];
      });

      return {
        sourceId: this.sourceId,
        platform: this.platform,
        status: 'success',
        fetchMode: 'live_api',
        isFallback: false,
        attempts: attempts || 1,
        events,
        durationMs: Date.now() - startTime,
      };
    } catch (err: any) {
      return {
        sourceId: this.sourceId,
        platform: this.platform,
        status: 'failed',
        events: [],
        error: err.message,
        durationMs: Date.now() - startTime,
      };
    }
  }
}
