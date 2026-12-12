import {
  ContestRatingType,
  IntegrationStatus,
  NormalizedDiscoveredEvent,
  PlatformType,
} from '../../models/types.js';
import { SourceAdapter, SourceFetchResult } from './SourceAdapter.js';

interface CodeChefContestItem {
  contest_code: string;
  contest_name: string;
  contest_start_date: string;
  contest_end_date: string;
  contest_start_date_iso?: string;
  contest_end_date_iso?: string;
  contest_duration: string;
  distinct_users?: number;
}

export class CodeChefAdapter extends SourceAdapter {
  readonly sourceId = 'src-codechef';
  readonly platform: PlatformType = 'CodeChef';
  readonly sourceType = 'contest' as const;
  readonly fetchingMethod = 'Official Public Contests Page Extraction & Starters Feeds';

  async getCapabilityStatus(): Promise<IntegrationStatus> {
    return 'Active';
  }

  async fetchEvents(): Promise<SourceFetchResult> {
    const startTime = Date.now();
    let attempts = 0;
    try {
      const result = await this.fetchWithRetry(
        'https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all',
        {
          headers: {
            'User-Agent': 'EliteTrack-DiscoveryEngine/1.0 (College Placement Hub; contact: mentor@college.edu)',
            Accept: 'application/json',
          },
        },
        { timeoutMs: 8000, maxRetries: 2, baseDelayMs: 120 }
      );
      attempts = result.attempts;

      if (!result.response.ok) {
        throw new Error(`CodeChef API returned HTTP ${result.response.status}`);
      }

      const data = (await result.response.json()) as any;
      const futureContests: CodeChefContestItem[] = data.future_contests || [];

      const events: NormalizedDiscoveredEvent[] = futureContests.slice(0, 8).map((c) => {
        const startIso = c.contest_start_date_iso
          ? new Date(c.contest_start_date_iso).toISOString()
          : this.normalizeDate(c.contest_start_date) || new Date(Date.now() + 2 * 86400000).toISOString();
        const endIso = c.contest_end_date_iso
          ? new Date(c.contest_end_date_iso).toISOString()
          : this.normalizeDate(c.contest_end_date) || null;

        const nameLower = c.contest_name.toLowerCase();
        let ratingType: ContestRatingType = 'Unrated';
        if (nameLower.includes('starters') || nameLower.includes('rated') || nameLower.includes('cook-off') || nameLower.includes('lunchtime')) {
          ratingType = 'Rated';
        }

        const contestUrl = `https://www.codechef.com/${c.contest_code}`;
        const matchEdition = c.contest_name.match(/\d+/);
        const edition = matchEdition ? `Starters ${matchEdition[0]}` : c.contest_code;

        return {
          externalId: `cc-${c.contest_code.toLowerCase()}`,
          title: c.contest_name,
          edition,
          organizer: 'CodeChef',
          company: 'CodeChef',
          sponsors: ['CodeChef', 'Unacademy'],
          category: 'Contest',
          opportunityType: 'Competitive Programming',
          platform: 'CodeChef',
          sourceUrl: contestUrl,
          registrationUrl: contestUrl,
          officialEventUrl: contestUrl,
          sourceListingUrl: 'https://www.codechef.com/contests',
          registrationOpenDate: new Date().toISOString(),
          description: `Official CodeChef Contest: ${c.contest_name}. Duration: ${c.contest_duration || '2 hours'}. Rated challenge across Divisions 1, 2, 3, and 4.`,
          eligibility: 'Open to all college students. Divisions automatically assigned based on CodeChef star rating.',
          prizeOrPerk: 'CodeChef Laddus, Rating updates & Global Leaderboard rankings',
          eventStart: startIso,
          eventEnd: endIso,
          registrationDeadline: startIso,
          timezone: 'Asia/Kolkata',
          eventMode: 'online',
          contestRatingType: ratingType,
          tags: ['CodeChef', 'Competitive Programming', ratingType, c.contest_code],
          rawData: { code: c.contest_code, duration: c.contest_duration },
        };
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
      console.warn(`[CodeChefAdapter] Live contest fetch failed: ${err.message}`);
      return {
        sourceId: this.sourceId,
        platform: this.platform,
        status: 'failed',
        fetchMode: 'failed',
        isFallback: false,
        attempts: attempts || 1,
        events: [],
        error: err.message,
        durationMs: Date.now() - startTime,
      };
    }
  }
}
