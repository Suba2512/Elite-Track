import {
  IntegrationStatus,
  NormalizedDiscoveredEvent,
  PlatformType,
} from '../../models/types.js';

export type FetchOriginMode =
  | 'live_api'
  | 'cached_live'
  | 'fallback_curated'
  | 'unsupported_static'
  | 'failed';

export interface SourceFetchResult {
  sourceId: string;
  platform: PlatformType;
  status: 'success' | 'partial' | 'failed';
  fetchMode?: FetchOriginMode;
  isFallback?: boolean;
  attempts?: number;
  events: NormalizedDiscoveredEvent[];
  error?: string;
  durationMs: number;
}

export interface RetryFetchOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
}

export abstract class SourceAdapter {
  abstract readonly sourceId: string;
  abstract readonly platform: PlatformType;
  abstract readonly sourceType: 'hackathon' | 'contest';
  abstract readonly fetchingMethod: string;

  abstract getCapabilityStatus(): Promise<IntegrationStatus>;
  abstract fetchEvents(): Promise<SourceFetchResult>;

  protected normalizeDate(dateInput: string | number | Date | undefined): string | null {
    if (!dateInput) return null;
    try {
      const d = typeof dateInput === 'number' ? new Date(dateInput * 1000) : new Date(dateInput);
      if (isNaN(d.getTime())) return null;
      return d.toISOString();
    } catch {
      return null;
    }
  }

  protected createTimeoutSignal(timeoutMs: number = 10000): AbortSignal {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), timeoutMs);
    return controller.signal;
  }

  /**
   * Bounded retry wrapper with exponential backoff & jitter.
   * Respects 429 rate limiting and skips retries on non-retryable 4xx client errors.
   */
  protected async fetchWithRetry(
    url: string,
    init: RequestInit = {},
    options: RetryFetchOptions = {}
  ): Promise<{ response: globalThis.Response; attempts: number }> {
    const timeoutMs = options.timeoutMs ?? 8000;
    const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 3));
    const baseDelayMs = Math.max(25, options.baseDelayMs ?? 150);
    const fetchFn = options.fetchImpl ?? fetch;

    let lastErr: Error | null = null;
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        const res = await fetchFn(url, {
          ...init,
          signal: this.createTimeoutSignal(timeoutMs),
        });

        // Do not retry non-retryable 4xx (except 408 / 429)
        if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          return { response: res, attempts: attempt };
        }

        if ((res.status === 429 || res.status >= 500) && attempt <= maxRetries) {
          const retryAfterRaw = res.headers?.get?.('retry-after');
          const retryAfterSec = retryAfterRaw ? parseInt(retryAfterRaw, 10) : NaN;
          const retryDelayMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(retryAfterSec * 1000, 3000)
              : baseDelayMs * Math.pow(2, attempt - 1);
          await new Promise((r) => setTimeout(r, retryDelayMs));
          continue;
        }

        return { response: res, attempts: attempt };
      } catch (err: any) {
        lastErr = err instanceof Error ? err : new Error(String(err || 'Fetch failed'));
        if (attempt <= maxRetries) {
          const backoffMs = baseDelayMs * Math.pow(2, attempt - 1);
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }
    }

    throw lastErr || new Error('Network request failed after bounded retries');
  }
}
