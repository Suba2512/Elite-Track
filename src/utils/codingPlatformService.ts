/**
 * Real Coding Platform Synchronization Engine
 * Connects directly to LeetCode, Codeforces, GitHub, and CodeChef APIs.
 * Complies with ARCHITECTURE.md v3.3 Section 4.
 */

import { DailySolveEntry } from '../types';

async function fetchWithTimeout(url: string, timeoutMs: number = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface PlatformSyncResult {
  success: boolean;
  handle: string;
  solvedCount: number;
  easySolved?: number;
  mediumSolved?: number;
  hardSolved?: number;
  rating?: number;
  rank?: string;
  submissionCalendar?: Record<string, number>;
  extra?: Record<string, any>;
  error?: string;
}

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Formats a Unix epoch (seconds or ms) or Date into YYYY-MM-DD in Asia/Kolkata.
 */
export function formatEpochToIstDate(epochOrDate: number | Date): string {
  const dateObj =
    epochOrDate instanceof Date
      ? epochOrDate
      : new Date(epochOrDate > 1e12 ? epochOrDate : epochOrDate * 1000);
  if (Number.isNaN(dateObj.getTime())) return '';
  return istDateFormatter.format(dateObj);
}

/**
 * Parses LeetCode / API submissionCalendar objects or JSON strings into YYYY-MM-DD -> count maps.
 */
export function parseSubmissionCalendar(raw: unknown): Record<string, number> {
  if (!raw) return {};
  let obj: Record<string, unknown> = {};
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  } else if (typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }

  const calendar: Record<string, number> = {};
  for (const [key, val] of Object.entries(obj)) {
    const count = Number(val);
    if (!Number.isFinite(count) || count <= 0) continue;

    let dateKey = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      dateKey = key;
    } else {
      const epoch = Number(key);
      if (Number.isFinite(epoch) && epoch > 0) {
        dateKey = formatEpochToIstDate(epoch);
      }
    }

    if (dateKey) {
      calendar[dateKey] = (calendar[dateKey] || 0) + count;
    }
  }
  return calendar;
}

/**
 * Cleanly extracts handle from URLs or raw username
 */
export function extractHandle(platform: string, input: string): string {
  let trimmed = input.trim();
  if (!trimmed) return '';
  trimmed = trimmed.replace(/^@+/, '');

  if (!trimmed.includes('/') && !trimmed.includes('.')) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const parts = url.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p).replace(/^@+/, ''));

    if (platform === 'LeetCode') {
      // https://leetcode.com/u/username or https://leetcode.com/username
      if (parts[0] === 'u' && parts[1]) return parts[1];
      return parts[0] || trimmed;
    }

    if (platform === 'Codeforces') {
      // https://codeforces.com/profile/username
      if (parts[0] === 'profile' && parts[1]) return parts[1];
      return parts[0] || trimmed;
    }

    if (platform === 'CodeChef') {
      // https://www.codechef.com/users/username
      if (parts[0] === 'users' && parts[1]) return parts[1];
      return parts[0] || trimmed;
    }

    if (platform === 'GitHub') {
      // https://github.com/username
      return parts[0] || trimmed;
    }

    return parts[parts.length - 1] || trimmed;
  } catch {
    return trimmed.replace(/^https?:\/\/(www\.)?[^/]+\//, '').replace(/\/.*$/, '').replace(/^@+/, '');
  }
}

/**
 * Real Codeforces Fetcher
 * Uses official Codeforces Public API
 */
export async function fetchCodeforcesData(handle: string): Promise<PlatformSyncResult> {
  try {
    // 1. Fetch user rating and ranking info
    const infoRes = await fetchWithTimeout(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`);
    const infoData = await infoRes.json();

    if (infoData.status !== 'OK' || !infoData.result?.[0]) {
      return {
        success: false,
        handle,
        solvedCount: 0,
        error: infoData.comment || 'Codeforces user not found',
      };
    }

    const userInfo = infoData.result[0];

    // 2. Fetch user submissions to calculate unique solved problems & daily IST heatmap calendar
    const statusRes = await fetchWithTimeout(`https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=1000`);
    const statusData = await statusRes.json();

    const uniqueSolved = new Set<string>();
    const dailyUniqueMap: Record<string, Set<string>> = {};
    if (statusData.status === 'OK' && Array.isArray(statusData.result)) {
      statusData.result.forEach((sub: any) => {
        if (sub.verdict === 'OK' && sub.problem) {
          const probKey = `${sub.problem.contestId || ''}-${sub.problem.index || sub.problem.name}`;
          uniqueSolved.add(probKey);

          if (typeof sub.creationTimeSeconds === 'number') {
            const dateKey = formatEpochToIstDate(sub.creationTimeSeconds);
            if (dateKey) {
              if (!dailyUniqueMap[dateKey]) dailyUniqueMap[dateKey] = new Set<string>();
              dailyUniqueMap[dateKey].add(probKey);
            }
          }
        }
      });
    }

    const submissionCalendar: Record<string, number> = {};
    for (const [dateKey, set] of Object.entries(dailyUniqueMap)) {
      submissionCalendar[dateKey] = set.size;
    }

    return {
      success: true,
      handle,
      solvedCount: uniqueSolved.size,
      rating: userInfo.rating || 0,
      rank: userInfo.rank || 'unranked',
      submissionCalendar,
      extra: {
        maxRating: userInfo.maxRating,
        maxRank: userInfo.maxRank,
        avatar: userInfo.titlePhoto || userInfo.avatar,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      handle,
      solvedCount: 0,
      error: err.message || 'Failed to connect to Codeforces API',
    };
  }
}

/**
 * Real LeetCode Fetcher
 * Connects to live public LeetCode GraphQL / REST profile API
 */
export async function fetchLeetCodeData(handle: string): Promise<PlatformSyncResult> {
  // Primary: Alfa LeetCode API (free, reliable public GraphQL mirror)
  try {
    const res = await fetchWithTimeout(`https://alfa-leetcode-api.onrender.com/userProfile/${encodeURIComponent(handle)}`);
    if (res.ok) {
      const data = await res.json();
      if (typeof data.totalSolved === 'number') {
        let submissionCalendar = parseSubmissionCalendar(data.submissionCalendar);
        if (Object.keys(submissionCalendar).length === 0) {
          try {
            const calRes = await fetch(`https://alfa-leetcode-api.onrender.com/${encodeURIComponent(handle)}/calendar`);
            if (calRes.ok) {
              const calData = await calRes.json();
              submissionCalendar = parseSubmissionCalendar(calData?.submissionCalendar || calData);
            }
          } catch {
            // Optional calendar endpoint
          }
        }
        return {
          success: true,
          handle,
          solvedCount: data.totalSolved,
          easySolved: data.easySolved || 0,
          mediumSolved: data.mediumSolved || 0,
          hardSolved: data.hardSolved || 0,
          rank: data.ranking ? `#${data.ranking}` : undefined,
          submissionCalendar,
          extra: {
            ranking: data.ranking,
            reputation: data.reputation,
            acceptanceRate: data.acceptanceRate,
          },
        };
      }
    }
  } catch {
    // Continue to fallback mirror
  }

  // Backup mirror: leetcode-stats-api
  try {
    const res = await fetchWithTimeout(`https://leetcode-stats-api.herokuapp.com/${encodeURIComponent(handle)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && (data.status === 'success' || typeof data.totalSolved === 'number')) {
        return {
          success: true,
          handle,
          solvedCount: data.totalSolved || 0,
          easySolved: data.easySolved || 0,
          mediumSolved: data.mediumSolved || 0,
          hardSolved: data.hardSolved || 0,
          rank: data.ranking ? `#${data.ranking}` : undefined,
          submissionCalendar: parseSubmissionCalendar(data.submissionCalendar),
          extra: {
            acceptanceRate: data.acceptanceRate,
            contributionPoints: data.contributionPoints,
          },
        };
      }
    }
  } catch {
    // Continue to error return
  }

  return {
    success: false,
    handle,
    solvedCount: 0,
    error: 'LeetCode user statistics unavailable. Self-reported stats preserved.',
  };
}

/**
 * Real GitHub Fetcher
 * Uses official GitHub Public REST API
 */
export async function fetchGitHubData(handle: string): Promise<PlatformSyncResult> {
  try {
    const res = await fetchWithTimeout(`https://api.github.com/users/${encodeURIComponent(handle)}`);
    
    if (!res.ok) {
      return {
        success: false,
        handle,
        solvedCount: 0,
        error: res.status === 404 ? 'GitHub user not found' : 'GitHub rate limit or network error',
      };
    }

    const data = await res.json();

    return {
      success: true,
      handle,
      solvedCount: data.public_repos || 0, // Public repositories
      extra: {
        publicRepos: data.public_repos,
        followers: data.followers,
        avatar: data.avatar_url,
        bio: data.bio,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      handle,
      solvedCount: 0,
      error: err.message || 'Failed to fetch GitHub profile',
    };
  }
}

/**
 * Real CodeChef Fetcher
 */
export async function fetchCodeChefData(handle: string): Promise<PlatformSyncResult> {
  try {
    const res = await fetchWithTimeout(`https://codechef-api.vercel.app/handle/${encodeURIComponent(handle)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success !== false) {
        return {
          success: true,
          handle,
          solvedCount: data.fullySolved?.count || data.solvedCount || 0,
          rating: data.currentRating || 0,
          rank: data.stars || '1★',
          extra: {
            highestRating: data.highestRating,
            globalRank: data.globalRank,
          },
        };
      }
    }
  } catch {
    // Graceful fallback for CodeChef
  }

  return {
    success: false,
    handle,
    solvedCount: 0,
    error: 'CodeChef live API unreachable. Self-reported count preserved.',
  };
}

/**
 * Unified Dispatcher: Sync Any Platform
 */
export async function syncPlatform(platform: string, inputUrlOrHandle: string): Promise<PlatformSyncResult> {
  const handle = extractHandle(platform, inputUrlOrHandle);

  if (!handle) {
    return {
      success: false,
      handle: '',
      solvedCount: 0,
      error: 'Invalid handle provided',
    };
  }

  switch (platform) {
    case 'Codeforces':
      return await fetchCodeforcesData(handle);
    case 'LeetCode':
      return await fetchLeetCodeData(handle);
    case 'GitHub':
      return await fetchGitHubData(handle);
    case 'CodeChef':
      return await fetchCodeChefData(handle);
    default:
      return {
        success: true,
        handle,
        solvedCount: 0,
        extra: { note: 'Other platform self-reported' },
      };
  }
}

/**
 * Fetches live daily problem-solving breakdown across LeetCode & Codeforces in parallel.
 */
export async function fetchDailyActivityCalendar(
  leetcodeInput?: string,
  codeforcesInput?: string
): Promise<{
  entries: Record<string, DailySolveEntry>;
  lcSynced: boolean;
  cfSynced: boolean;
}> {
  const lcHandle = leetcodeInput ? extractHandle('LeetCode', leetcodeInput) : '';
  const cfHandle = codeforcesInput ? extractHandle('Codeforces', codeforcesInput) : '';

  const [lcRes, cfRes] = await Promise.all([
    lcHandle ? fetchLeetCodeData(lcHandle) : Promise.resolve(null),
    cfHandle ? fetchCodeforcesData(cfHandle) : Promise.resolve(null),
  ]);

  const entries: Record<string, DailySolveEntry> = {};

  if (lcRes?.submissionCalendar) {
    for (const [date, count] of Object.entries(lcRes.submissionCalendar)) {
      if (!entries[date]) entries[date] = { date, leetcode: 0, codeforces: 0 };
      entries[date].leetcode = count;
    }
  }

  if (cfRes?.submissionCalendar) {
    for (const [date, count] of Object.entries(cfRes.submissionCalendar)) {
      if (!entries[date]) entries[date] = { date, leetcode: 0, codeforces: 0 };
      entries[date].codeforces = count;
    }
  }

  return {
    entries,
    lcSynced: Boolean(lcRes?.success && lcRes.submissionCalendar && Object.keys(lcRes.submissionCalendar).length > 0),
    cfSynced: Boolean(cfRes?.success && cfRes.submissionCalendar && Object.keys(cfRes.submissionCalendar).length > 0),
  };
}
