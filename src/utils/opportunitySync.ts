import { EventStatus, Opportunity, PipelineStage, UserRole } from '../types';

export interface OpportunityLoadState {
  opportunities: Opportunity[];
  error: string | null;
  sources: {
    supabaseCount: number;
    obj3Count: number;
    supabaseError: string | null;
    obj3Error: string | null;
  };
}

/**
 * Normalizes a URL for deterministic duplicate matching across Supabase and Obj3.
 */
export function normalizeOpportunityUrl(rawUrl?: string | null): string {
  const input = String(rawUrl || '').trim();
  if (!input || input === '#') return '';

  try {
    const parsed = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();

    const cleanParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      const lowerKey = k.toLowerCase();
      if (
        lowerKey.startsWith('utm_') ||
        lowerKey === 'ref' ||
        lowerKey === 'fbclid' ||
        lowerKey === 'gclid'
      ) {
        continue;
      }
      cleanParams.append(k, v);
    }
    const qs = cleanParams.toString();
    return `${host}${path}${qs ? `?${qs}` : ''}`;
  } catch {
    return input.toLowerCase().replace(/\/+$/, '');
  }
}

/**
 * Maps raw database statuses cleanly to canonical PipelineStage.
 */
export function normalizePipelineStage(rawStatus?: string | null): PipelineStage {
  const lower = String(rawStatus || '').trim().toLowerCase();
  if (lower === 'approved' || lower === 'expired') return 'Approved';
  if (lower === 'verified') return 'Verified';
  if (lower === 'rejected') return 'Rejected';
  return 'Fetched';
}

const DIRECT_PUBLISH_CONTEST_PLATFORMS = new Set(['codeforces', 'leetcode', 'codechef']);

export function isDirectPublishContest(opportunity: Pick<Opportunity, 'category' | 'source'>): boolean {
  return opportunity.category === 'Contest' &&
    DIRECT_PUBLISH_CONTEST_PLATFORMS.has(opportunity.source.trim().toLowerCase());
}

const GENERIC_EVENT_PATHS = new Set([
  '/',
  '/home',
  '/contest',
  '/contests',
  '/event',
  '/events',
  '/hackathon',
  '/hackathons',
  '/opportunities',
  '/jobs',
  '/careers',
  '/internships',
]);

const ROOT_PORTAL_HOSTS = new Set([
  'devpost.com',
  'www.devpost.com',
  'unstop.com',
  'www.unstop.com',
  'codeforces.com',
  'www.codeforces.com',
  'leetcode.com',
  'www.leetcode.com',
  'codechef.com',
  'www.codechef.com',
  'codegalatta.com',
  'www.codegalatta.com',
  'hackerrank.com',
  'www.hackerrank.com',
]);

/**
 * Returns a safe, exact event URL. Root portal homepages and generic listing routes are excluded
 * so faculty never approve a portal homepage as a specific opportunity, while event subdomains
 * (such as <event>.devpost.com/) are preserved.
 */
export function getExactOpportunityUrl(opportunity: Opportunity): string {
  const candidates = [
    opportunity.officialEventUrl,
    opportunity.registrationUrl,
    opportunity.sourceListingUrl,
  ];

  for (const candidate of candidates) {
    const raw = String(candidate || '').trim();
    if (!raw || raw === '#') continue;

    try {
      const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      if (!['http:', 'https:'].includes(parsed.protocol)) continue;
      if (!parsed.hostname.includes('.') || parsed.username || parsed.password) continue;

      const host = parsed.hostname.toLowerCase();
      const path = parsed.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      if (path === '/' && ROOT_PORTAL_HOSTS.has(host)) continue;
      if (path !== '/' && GENERIC_EVENT_PATHS.has(path)) continue;
      return parsed.toString();
    } catch {
      continue;
    }
  }

  return '';
}

export function isFacultyReviewableOpportunity(opportunity: Opportunity): boolean {
  return (
    !isDirectPublishContest(opportunity) &&
    !isOpportunityExpired(opportunity) &&
    Boolean(getExactOpportunityUrl(opportunity))
  );
}

/**
 * Parses an opportunity cutoff date/timestamp into epoch ms.
 * Date-only display strings (without time/timezone) resolve to 23:59:59.999 of that day
 * so same-day events are not marked expired at midnight.
 */
export function parseOpportunityCutoffMs(rawDate?: string | null): number | null {
  const input = String(rawDate || '').trim();
  if (!input || input.toUpperCase() === 'TBD' || !/\b\d{4}\b/.test(input)) {
    return null;
  }

  const hasExplicitTime = /[T ]\d{1,2}:\d{2}/.test(input);
  if (hasExplicitTime) {
    const ms = new Date(input).getTime();
    return Number.isNaN(ms) ? null : ms;
  }

  const isoDateMatch = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateMatch) {
    const y = parseInt(isoDateMatch[1], 10);
    const m = parseInt(isoDateMatch[2], 10) - 1;
    const d = parseInt(isoDateMatch[3], 10);
    const ms = new Date(y, m, d, 23, 59, 59, 999).getTime();
    return Number.isNaN(ms) ? null : ms;
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setHours(23, 59, 59, 999);
  return parsed.getTime();
}

/**
 * Computes consistent days left preferring exact ISO `registrationDeadline` over formatted `deadline`.
 */
export function computeOpportunityDaysLeft(
  opp: Opportunity,
  nowMs: number = Date.now()
): number {
  const cutoffMs =
    parseOpportunityCutoffMs(opp.registrationDeadline) ??
    parseOpportunityCutoffMs(opp.deadline);
  if (cutoffMs === null) return opp.daysLeft ?? 0;
  if (cutoffMs <= nowMs) return 0;
  return Math.ceil((cutoffMs - nowMs) / (1000 * 60 * 60 * 24));
}

/**
 * Checks whether an opportunity is concluded/expired by explicit status or past deadline/end time.
 */
export function isOpportunityExpired(opp: Opportunity, nowMs: number = Date.now()): boolean {
  if (
    opp.eventStatus === 'Expired' ||
    opp.eventStatus === 'Completed' ||
    opp.eventStatus === 'Cancelled'
  ) {
    return true;
  }

  // Ongoing events remain active ONLY while their eventEnd (or deadline) is still in the future
  if (opp.eventStatus === 'Ongoing') {
    const ongoingEndMs =
      parseOpportunityCutoffMs(opp.eventEnd) ??
      parseOpportunityCutoffMs(opp.registrationDeadline) ??
      parseOpportunityCutoffMs(opp.deadline);
    if (ongoingEndMs !== null && ongoingEndMs < nowMs) {
      return true;
    }
    return false;
  }

  const cutoffMs =
    parseOpportunityCutoffMs(opp.registrationDeadline) ??
    parseOpportunityCutoffMs(opp.deadline);
  if (cutoffMs !== null && cutoffMs < nowMs) {
    return true;
  }

  return false;
}

/**
 * Produces canonical deduplication keys so Supabase and Obj3 copies never duplicate.
 */
export function getOpportunityDedupeKeys(opp: Opportunity): string[] {
  const keys: string[] = [];
  const extId = (opp as any).externalId || (opp as any).external_id;
  if (extId && String(extId).trim()) {
    keys.push(`ext:${String(extId).trim().toLowerCase()}`);
  }

  const regUrl = normalizeOpportunityUrl(opp.registrationUrl);
  if (regUrl) {
    keys.push(`url:${regUrl}`);
  }

  const officialUrl = normalizeOpportunityUrl(opp.officialEventUrl);
  if (officialUrl) {
    keys.push(`url:${officialUrl}`);
  }

  const titleNorm = String(opp.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const sourceNorm = String(opp.source || opp.company || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .trim();

  if (titleNorm) {
    keys.push(`title:${titleNorm}::${sourceNorm}`);
  }

  return keys;
}

function normalizeOpportunityTimestamps(opp: Opportunity, nowMs: number): Opportunity {
  const isExpired = isOpportunityExpired(opp, nowMs);
  const endMs = parseOpportunityCutoffMs(opp.eventEnd);
  const computedDaysLeft = isExpired ? 0 : computeOpportunityDaysLeft(opp, nowMs);

  let resolvedEventStatus: EventStatus | undefined = opp.eventStatus;
  if (
    isExpired &&
    resolvedEventStatus !== 'Completed' &&
    resolvedEventStatus !== 'Cancelled'
  ) {
    resolvedEventStatus = endMs !== null && endMs < nowMs ? 'Completed' : 'Expired';
  }

  return {
    ...opp,
    daysLeft: computedDaysLeft,
    eventStatus: resolvedEventStatus,
  };
}

/**
 * Reconciles Supabase (authoritative store) and Obj3 (discovery backend) without blind merging:
 * - Supabase records take authoritative precedence on duplicate keys.
 * - Duplicates across sources are collapsed cleanly.
 * - Students strictly receive ONLY Approved and non-expired opportunities (unless includeExpired is true).
 * - Leadership/faculty receive all pipeline stages with accurate expiration metadata.
 */
export function reconcileOpportunities(options: {
  supabaseOpps: Opportunity[];
  obj3Opps: Opportunity[];
  userRole: UserRole | string;
  includeExpired?: boolean;
  nowMs?: number;
}): Opportunity[] {
  const {
    supabaseOpps = [],
    obj3Opps = [],
    userRole,
    includeExpired = false,
    nowMs = Date.now(),
  } = options;

  const isStudent = userRole === 'student';
  const merged: Opportunity[] = [];
  const seenKeys = new Map<string, number>();

  const registerItem = (rawItem: Opportunity, authoritative: boolean) => {
    const item = normalizeOpportunityTimestamps(rawItem, nowMs);
    const keys = getOpportunityDedupeKeys(item);

    let existingIndex: number | undefined;
    for (const key of keys) {
      if (seenKeys.has(key)) {
        existingIndex = seenKeys.get(key);
        break;
      }
    }

    if (existingIndex !== undefined) {
      // Preserve authoritative record while enriching missing student state from Obj3
      const existing = merged[existingIndex];
      if (!authoritative) {
        merged[existingIndex] = {
          ...existing,
          saved: existing.saved || item.saved,
          remindMe: existing.remindMe || item.remindMe,
          participationStatus: existing.participationStatus || item.participationStatus,
          registrationConfirmedAt: existing.registrationConfirmedAt || item.registrationConfirmedAt,
        };
      }
      return;
    }

    const idx = merged.length;
    merged.push(item);
    for (const key of keys) {
      seenKeys.set(key, idx);
    }
  };

  for (const opp of supabaseOpps) {
    registerItem(opp, true);
  }
  for (const opp of obj3Opps) {
    registerItem(opp, false);
  }

  const upcomingOrFiltered = includeExpired
    ? merged
    : merged.filter((opp) => !isOpportunityExpired(opp, nowMs));

  if (isStudent) {
    return upcomingOrFiltered.filter((opp) => opp.pipelineStage === 'Approved');
  }

  return upcomingOrFiltered;
}

/**
 * Loads opportunities concurrently from Supabase and Obj3 discovery backend,
 * never dropping opportunities just because one source is empty or temporarily unavailable,
 * and never injecting fake seed records as live institutional data.
 */
export async function loadUnifiedOpportunities(deps: {
  role: UserRole | string;
  fetchSupabase: () => Promise<{ opportunities: Opportunity[]; error: string | null }>;
  fetchObj3: () => Promise<{ opportunities: Opportunity[]; error: string | null; unreachable?: boolean }>;
  isSupabaseConfigured: boolean;
  includeExpired?: boolean;
}): Promise<OpportunityLoadState> {
  const { role, fetchSupabase, fetchObj3, isSupabaseConfigured, includeExpired = false } = deps;

  const [supaSettled, obj3Settled] = await Promise.allSettled([
    isSupabaseConfigured
      ? fetchSupabase()
      : Promise.resolve({ opportunities: [] as Opportunity[], error: null as string | null }),
    fetchObj3(),
  ]);

  const supaRes =
    supaSettled.status === 'fulfilled'
      ? supaSettled.value
      : { opportunities: [] as Opportunity[], error: 'Supabase opportunities lookup failed.' };

  const obj3Res =
    obj3Settled.status === 'fulfilled'
      ? obj3Settled.value
      : { opportunities: [] as Opportunity[], error: 'Backend opportunities lookup failed.', unreachable: true };

  const opportunities = reconcileOpportunities({
    supabaseOpps: supaRes.opportunities,
    obj3Opps: obj3Res.opportunities,
    userRole: role,
    includeExpired,
  });

  let error: string | null = null;
  if (opportunities.length === 0) {
    if (isSupabaseConfigured && supaRes.error && obj3Res.error) {
      error = 'Could not load opportunities from Supabase or the discovery backend.';
    } else if (!isSupabaseConfigured && obj3Res.error) {
      error = obj3Res.error;
    } else if (isSupabaseConfigured && supaRes.error && obj3Res.opportunities.length === 0) {
      error = supaRes.error;
    } else if (isSupabaseConfigured && supaRes.opportunities.length === 0 && obj3Res.error) {
      error = obj3Res.error;
    }
  }

  return {
    opportunities,
    error,
    sources: {
      supabaseCount: supaRes.opportunities.length,
      obj3Count: obj3Res.opportunities.length,
      supabaseError: supaRes.error,
      obj3Error: obj3Res.error,
    },
  };
}
