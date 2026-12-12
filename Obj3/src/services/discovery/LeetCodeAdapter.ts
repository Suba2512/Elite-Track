import {
  IntegrationStatus,
  NormalizedDiscoveredEvent,
  PlatformType,
} from '../../models/types.js';
import { SourceAdapter, SourceFetchResult } from './SourceAdapter.js';

interface LeetCodeContestItem {
  title: string;
  titleSlug: string;
  startTime: number;
  duration: number;
  originStartTime: number;
  isVirtual: boolean;
}

export class LeetCodeAdapter extends SourceAdapter {
  readonly sourceId = 'src-leetcode';
  readonly platform: PlatformType = 'LeetCode';
  readonly sourceType = 'contest' as const;
  readonly fetchingMethod = 'Official Public Contest Feed Extraction & Mentor Manual Fallback';

  async getCapabilityStatus(): Promise<IntegrationStatus> {
    return 'Active';
  }

  async fetchEvents(): Promise<SourceFetchResult> {
    const startTime = Date.now();
    let attempts = 0;
    try {
      const query = `
        query upcomingContests {
          topTwoContests {
            title
            titleSlug
            startTime
            duration
            cardImg
          }
        }
      `;

      const result = await this.fetchWithRetry(
        'https://leetcode.com/graphql',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'EliteTrack-DiscoveryEngine/1.0 (College Placement Hub; contact: mentor@college.edu)',
          },
          body: JSON.stringify({ query }),
        },
        { timeoutMs: 8000, maxRetries: 2, baseDelayMs: 120 }
      );
      attempts = result.attempts;

      if (!result.response.ok) {
        throw new Error(`LeetCode GraphQL returned HTTP ${result.response.status}`);
      }

      const data = (await result.response.json()) as any;
      const contests: LeetCodeContestItem[] = data.data?.topTwoContests || [];

      const events: NormalizedDiscoveredEvent[] = contests.map((c) => {
        const startIso = new Date(c.startTime * 1000).toISOString();
        const endIso = new Date((c.startTime + c.duration) * 1000).toISOString();
        const durationMins = Math.round(c.duration / 60);
        const contestUrl = `https://leetcode.com/contest/${c.titleSlug}`;
        const matchEdition = c.title.match(/\d+/);
        const edition = matchEdition ? matchEdition[0] : 'Current';

        return {
          externalId: `lc-${c.titleSlug}`,
          title: `LeetCode ${c.title}`,
          edition,
          organizer: 'LeetCode',
          company: 'LeetCode',
          sponsors: ['LeetCode'],
          category: 'Contest',
          opportunityType: 'Competitive Programming',
          platform: 'LeetCode',
          sourceUrl: contestUrl,
          registrationUrl: contestUrl,
          officialEventUrl: contestUrl,
          sourceListingUrl: 'https://leetcode.com/contest',
          registrationOpenDate: new Date().toISOString(),
          description: `Official 90-minute algorithmic competition: 4 questions (Easy, 2 Medium, Hard). Standard rating penalty for wrong submissions.`,
          eligibility: 'Open to all students globally. Free registration on LeetCode.',
          prizeOrPerk: 'LeetCode Rating Update, Guardian/Knight Badge Track, LeetCode Coins',
          eventStart: startIso,
          eventEnd: endIso,
          registrationDeadline: startIso,
          timezone: 'Asia/Kolkata',
          eventMode: 'online',
          contestRatingType: 'Rated',
          tags: ['LeetCode', 'Weekly Contest', 'Rated', 'DSA', 'Interview Prep'],
          rawData: { slug: c.titleSlug, durationMins },
        };
      });

      if (events.length === 0) {
        throw new Error('No upcoming LeetCode contests in response');
      }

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
      console.warn(`[LeetCodeAdapter] Live contest fetch failed: ${err.message}`);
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
