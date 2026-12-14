import {
  IntegrationStatus,
  NormalizedDiscoveredEvent,
  OpportunityType,
  PlatformType,
} from '../../models/types.js';
import { SourceAdapter, SourceFetchResult } from './SourceAdapter.js';

interface UnstopOpportunityItem {
  id: number | string;
  title?: string;
  public_url?: string;
  seo_url?: string;
  regnRequirements?: {
    start_regn_dt?: string;
    end_regn_dt?: string;
  };
  start_date?: string;
  end_date?: string;
  organisation?: {
    name?: string;
  };
  prizes?: Array<{ cash?: number; currency?: string; others?: string }>;
  region?: string;
  filters?: Array<{ name?: string }>;
}

export class UnstopAdapter extends SourceAdapter {
  sourceId = 'src-unstop';
  name = 'Unstop';
  platform: PlatformType = 'Unstop' as PlatformType;
  sourceType: 'hackathon' = 'hackathon';
  fetchingMethod = 'official_api' as const;
  integrationStatus: IntegrationStatus = 'Active';

  async getCapabilityStatus(): Promise<IntegrationStatus> {
    return this.integrationStatus;
  }

  async fetchEvents(): Promise<SourceFetchResult> {
    const startedAt = Date.now();
    const url =
      'https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&page=1&per_page=15&oppstatus=open';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; EliteTrackInstitutionalSync/1.0)',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        return {
          sourceId: this.sourceId,
          platform: this.platform,
          status: 'failed',
          events: [],
          isFallback: false,
          durationMs: Date.now() - startedAt,
          error: `Unstop API returned HTTP ${res.status}`,
        };
      }

      const json: any = await res.json();
      const items: UnstopOpportunityItem[] = Array.isArray(json?.data?.data) ? json.data.data : [];
      const now = Date.now();
      const events: NormalizedDiscoveredEvent[] = [];

      for (const item of items) {
        const title = String(item?.title || '').trim();
        const rawPath = String(item?.public_url || item?.seo_url || '').trim();
        if (!title || !rawPath) continue;

        const fullUrl = rawPath.startsWith('http')
          ? rawPath
          : `https://unstop.com/${rawPath.replace(/^\/+/, '')}`;

        const deadlineRaw = item?.regnRequirements?.end_regn_dt || item?.end_date || '';
        const deadlineDate = deadlineRaw ? new Date(deadlineRaw) : null;
        if (!deadlineDate || Number.isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= now) {
          continue; // Only include verified upcoming hackathons
        }

        const startDate = item?.start_date ? new Date(item.start_date) : deadlineDate;
        const organizer = String(item?.organisation?.name || 'Unstop').trim();
        const tags = Array.isArray(item?.filters)
          ? item.filters.map((f) => String(f?.name || '').trim()).filter(Boolean).slice(0, 5)
          : ['Hackathon'];

        events.push({
          externalId: `unstop-${item.id}`,
          title,
          organizer,
          company: organizer,
          sponsors: [organizer],
          category: 'Hackathon',
          opportunityType: 'Company Organized' as OpportunityType,
          platform: this.platform,
          sourceUrl: fullUrl,
          registrationUrl: fullUrl,
          officialEventUrl: fullUrl,
          sourceListingUrl: fullUrl,
          description: `${title} organized by ${organizer} on Unstop.`,
          eligibility: 'College Students',
          prizeOrPerk: 'Prizes & Hiring Opportunities',
          eventStart: !Number.isNaN(startDate.getTime()) ? startDate.toISOString() : deadlineDate.toISOString(),
          eventEnd: deadlineDate.toISOString(),
          registrationDeadline: deadlineDate.toISOString(),
          timezone: 'Asia/Kolkata',
          eventMode: item?.region === 'offline' ? 'offline' : 'online',
          contestRatingType: 'Unrated',
          tags: tags.length > 0 ? tags : ['Hackathon'],
        });
      }

      return {
        sourceId: this.sourceId,
        platform: this.platform,
        status: 'success',
        events,
        isFallback: false,
        durationMs: Date.now() - startedAt,
      };
    } catch (err: any) {
      return {
        sourceId: this.sourceId,
        platform: this.platform,
        status: 'failed',
        events: [],
        isFallback: false,
        durationMs: Date.now() - startedAt,
        error: err?.message || 'Failed to fetch Unstop hackathons',
      };
    }
  }
}
