import { Router, Response } from 'express';
import { ENV } from '../config/env.js';
import { queryOne } from '../db/database.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { StudentRecordDB } from '../models/types.js';
import {
  CodeforcesSubmission,
  summarizeCodeforcesSolvedSubmissions,
} from '../services/codeforcesProfileStats.js';
import {
  LeetCodeBadgeSource,
  resolveLeetCodeBadges,
} from '../services/leetcodeProfileBadges.js';

export type SupportedCodingPlatform = 'LeetCode' | 'Codeforces' | 'CodeChef' | 'GitHub';

export interface TargetStudentInfo {
  id: string;
  role: string;
  department?: string | null;
}

export type TargetStudentResolver = (studentId: string) => Promise<TargetStudentInfo | null>;

export interface ServerCodingStats {
  success: boolean;
  platform: SupportedCodingPlatform;
  handle: string;
  solvedCount: number;
  easySolved?: number;
  mediumSolved?: number;
  hardSolved?: number;
  problemRatingRanges?: Record<string, number>;
  contestsCount?: number;
  badges?: string[];
  badgesSource?: LeetCodeBadgeSource;
  rating?: number;
  rank?: string;
  globalRankNum?: number;
  reposCount?: number;
  error?: string;
}

export type CodingSyncFetcher = (
  platform: SupportedCodingPlatform,
  handle: string,
  selfReportedBadges?: string[]
) => Promise<ServerCodingStats>;

export type CodingMetricsPersister = (
  studentId: string,
  dbPlatform: string,
  stats: ServerCodingStats
) => Promise<void>;

export type SelfReportedCodeChefPersister = (
  studentId: string,
  handle: string,
  solvedCount: number
) => Promise<void>;

export type CodingProfileDeleter = (
  studentId: string,
  platform: string
) => Promise<void>;

const SUPPORTED_PLATFORMS: Record<string, SupportedCodingPlatform> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
  github: 'GitHub',
};

const HANDLE_REGEX = /^[A-Za-z0-9_.-]{1,64}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTITUTIONAL_PLACEMENT_DEPTS = new Set([
  'administration',
  'placement',
  'placementcell',
  'researchdevelopment',
  'researchanddevelopment',
  'tpo',
]);

export function normalizeDeptKeyBackend(dept?: string | null): string {
  const clean = String(dept || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  if (['cse', 'computerscience', 'computerscienceengineering', 'computerscienceandengineering'].includes(clean)) {
    return 'cse';
  }
  if (['it', 'infotech', 'informationtechnology'].includes(clean)) {
    return 'it';
  }
  if (['aids', 'ai', 'aidsengineering', 'artificialintelligencedatascience', 'artificialintelligenceanddatascience'].includes(clean)) {
    return 'aids';
  }
  return clean;
}

export function extractSafePlatformHandle(platform: SupportedCodingPlatform, rawInput: string): string {
  const trimmed = String(rawInput || '').trim().replace(/^@+/, '');
  if (!trimmed) return '';

  if (platform === 'CodeChef') {
    const isCodeChefUrl = /^https?:\/\//i.test(trimmed) || /^(?:www\.)?codechef\.com(?:\/|$)/i.test(trimmed);
    if (!isCodeChefUrl) {
      return HANDLE_REGEX.test(trimmed) ? trimmed : '';
    }

    try {
      const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
      if (!['codechef.com', 'www.codechef.com'].includes(parsed.hostname.toLowerCase())) return '';
      const parts = parsed.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
      return parts[0] === 'users' && HANDLE_REGEX.test(parts[1] || '') ? parts[1] : '';
    } catch {
      return '';
    }
  }

  let candidate = trimmed;
  if (trimmed.includes('/') || trimmed.includes('.')) {
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const parts = parsed.pathname
        .split('/')
        .filter(Boolean)
        .map((p) => decodeURIComponent(p).replace(/^@+/, ''));

      if (platform === 'LeetCode') {
        candidate = parts[0] === 'u' && parts[1] ? parts[1] : parts[0] || '';
      } else if (platform === 'Codeforces') {
        candidate = parts[0] === 'profile' && parts[1] ? parts[1] : parts[0] || '';
      } else {
        candidate = parts[0] || '';
      }
    } catch {
      return '';
    }
  }

  return HANDLE_REGEX.test(candidate) ? candidate : '';
}

export function parseCodeChefSolvedCount(html: string): number | null {
  const sections = html.matchAll(
    /<section\b[^>]*class=["'][^"']*\bproblems-solved\b[^"']*["'][^>]*>([\s\S]*?)<\/section>/gi
  );
  for (const section of sections) {
    const match = section[1].match(
      /<h3\b[^>]*>\s*Total\s+Problems\s+Solved\s*:\s*((?:\d{1,3}(?:,\d{3})+|\d+))\s*<\/h3>/i
    );
    if (!match) continue;
    const count = Number(match[1].replace(/,/g, ''));
    if (Number.isSafeInteger(count) && count >= 0 && count <= 1_000_000) return count;
  }
  return null;
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 6000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOfficialCodingStats(
  platform: SupportedCodingPlatform,
  handle: string,
  selfReportedBadges?: string[]
): Promise<ServerCodingStats> {
  try {
    if (platform === 'CodeChef') {
      const profileRes = await fetchWithTimeout(
        `https://www.codechef.com/users/${encodeURIComponent(handle)}`,
        {
          headers: {
            Accept: 'text/html',
            'User-Agent': 'EliteTrack-Profile-Reader',
          },
        },
        8000
      );
      if (!profileRes.ok) {
        return {
          success: false,
          platform,
          handle,
          solvedCount: 0,
          error: `CodeChef returned HTTP ${profileRes.status}`,
        };
      }
      const contentLength = Number(profileRes.headers.get('content-length') || 0);
      if (contentLength > 1_000_000) {
        return { success: false, platform, handle, solvedCount: 0, error: 'CodeChef profile response was too large.' };
      }
      const html = await profileRes.text();
      if (html.length > 1_000_000) {
        return { success: false, platform, handle, solvedCount: 0, error: 'CodeChef profile response was too large.' };
      }
      const solvedCount = parseCodeChefSolvedCount(html);
      if (solvedCount === null) {
        return {
          success: false,
          platform,
          handle,
          solvedCount: 0,
          error: 'CodeChef did not provide a readable solved total for this public profile.',
        };
      }
      return { success: true, platform, handle, solvedCount };
    }

    if (platform === 'Codeforces') {
      const infoRes = await fetchWithTimeout(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`
      );
      if (!infoRes.ok) {
        return { success: false, platform, handle, solvedCount: 0, error: `Codeforces returned HTTP ${infoRes.status}` };
      }
      const infoData: any = await infoRes.json();
      if (infoData.status !== 'OK' || !infoData.result?.[0]) {
        return { success: false, platform, handle, solvedCount: 0, error: infoData.comment || 'Codeforces profile not found' };
      }
      const userInfo = infoData.result[0];

      const statusRes = await fetchWithTimeout(
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=2000`
      );
      let submissions: CodeforcesSubmission[] = [];
      if (statusRes.ok) {
        const statusData: any = await statusRes.json();
        if (statusData.status === 'OK' && Array.isArray(statusData.result)) {
          submissions = statusData.result;
        }
      }

      const { solvedCount, problemRatingRanges } = summarizeCodeforcesSolvedSubmissions(submissions);
      let contestsCount: number | undefined;
      try {
        const ratingRes = await fetchWithTimeout(
          `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`
        );
        if (ratingRes.ok) {
          const ratingData: any = await ratingRes.json();
          if (ratingData.status === 'OK' && Array.isArray(ratingData.result)) {
            contestsCount = ratingData.result.length;
          }
        }
      } catch (err) {
        console.warn('[CodingSync] Codeforces contest history unavailable:', err);
      }

      return {
        success: true,
        platform,
        handle: userInfo.handle || handle,
        solvedCount,
        problemRatingRanges,
        contestsCount,
        rating: userInfo.rating || userInfo.maxRating || 0,
        rank: userInfo.rank || 'Unrated',
      };
    }

    if (platform === 'LeetCode') {
      const gqlRes = await fetchWithTimeout('https://leetcode.com/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `query userProblemsSolved($username: String!) {
            matchedUser(username: $username) {
              username
              profile { ranking }
              submitStatsGlobal {
                acSubmissionNum { difficulty count }
              }
            }
          }`,
          variables: { username: handle },
        }),
      });

      if (!gqlRes.ok) {
        return { success: false, platform, handle, solvedCount: 0, error: `LeetCode returned HTTP ${gqlRes.status}` };
      }
      const gqlData: any = await gqlRes.json();
      const matchedUser = gqlData?.data?.matchedUser;
      if (!matchedUser?.submitStatsGlobal?.acSubmissionNum) {
        return { success: false, platform, handle, solvedCount: 0, error: 'LeetCode user not found or private' };
      }

      const buckets: Array<{ difficulty: string; count: number }> = matchedUser.submitStatsGlobal.acSubmissionNum;
      const getCount = (diff: string) => Number(buckets.find((b) => b.difficulty === diff)?.count || 0);
      const easySolved = getCount('Easy');
      const mediumSolved = getCount('Medium');
      const hardSolved = getCount('Hard');
      const total = getCount('All') || easySolved + mediumSolved + hardSolved;
      let badgeData: unknown;
      try {
        const badgeRes = await fetchWithTimeout('https://leetcode.com/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `query userBadges($username: String!) {
              matchedUser(username: $username) {
                badges { displayName }
              }
            }`,
            variables: { username: matchedUser.username || handle },
          }),
        });
        if (!badgeRes.ok) {
          throw new Error(`LeetCode badge request returned HTTP ${badgeRes.status}`);
        }
        const badgeResponse: any = await badgeRes.json();
        if (badgeResponse?.errors?.length) {
          throw new Error('LeetCode badge query was unavailable');
        }
        badgeData = badgeResponse?.data?.matchedUser?.badges;
      } catch (err) {
        console.warn('[CodingSync] LeetCode badges unavailable; using self-reported badges when supplied:', err);
      }
      const { badges, badgesSource } = resolveLeetCodeBadges(badgeData, selfReportedBadges);

      return {
        success: true,
        platform,
        handle: matchedUser.username || handle,
        solvedCount: total,
        easySolved,
        mediumSolved,
        hardSolved,
        globalRankNum: matchedUser.profile?.ranking || undefined,
        rank: matchedUser.profile?.ranking ? `#${matchedUser.profile.ranking}` : undefined,
        badges,
        badgesSource,
      };
    }

    if (platform === 'GitHub') {
      const ghRes = await fetchWithTimeout(`https://api.github.com/users/${encodeURIComponent(handle)}`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EliteTrack-Verifier' },
      });
      if (!ghRes.ok) {
        return { success: false, platform, handle, solvedCount: 0, error: `GitHub returned HTTP ${ghRes.status}` };
      }
      const ghData: any = await ghRes.json();
      const publicRepos = Number(ghData.public_repos || 0);
      return {
        success: true,
        platform,
        handle: ghData.login || handle,
        solvedCount: publicRepos,
        reposCount: publicRepos,
      };
    }

    return { success: false, platform, handle, solvedCount: 0, error: `Unsupported platform: ${platform}` };
  } catch (err: any) {
    return {
      success: false,
      platform,
      handle,
      solvedCount: 0,
      error: err?.message || `Failed to reach ${platform} API`,
    };
  }
}

export async function persistVerifiedStatsToSupabase(
  studentId: string,
  dbPlatform: string,
  stats: ServerCodingStats
): Promise<void> {
  if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED');
  }

  const nowIso = new Date().toISOString();
  const payload = {
    student_id: studentId,
    platform: dbPlatform,
    handle_or_url: stats.handle,
    total_solved: Math.max(0, Math.round(stats.solvedCount || 0)),
    easy_solved: Math.max(0, Math.round(stats.easySolved || 0)),
    medium_solved: Math.max(0, Math.round(stats.mediumSolved || 0)),
    hard_solved: Math.max(0, Math.round(stats.hardSolved || 0)),
    rating: stats.rating ? Math.round(stats.rating) : null,
    global_rank: stats.globalRankNum || null,
    repos_count: stats.reposCount ? Math.max(0, Math.round(stats.reposCount)) : 0,
    metadata: {
      contestsCount: stats.contestsCount ?? null,
      problemRatingRanges: stats.problemRatingRanges ?? null,
      badges: stats.badges ?? null,
      badgesSource: stats.badgesSource ?? null,
    },
    verification_status: 'auto_verified',
    last_attempted_sync_at: nowIso,
    last_successful_sync_at: nowIso,
    sync_error_reason: null,
    updated_at: nowIso,
  };

  // Upsert against existing standard row if present
  const lookupRes = await fetchWithTimeout(
    `${ENV.SUPABASE_URL}/rest/v1/coding_profiles?student_id=eq.${encodeURIComponent(studentId)}&platform=eq.${encodeURIComponent(dbPlatform)}&select=id`,
    {
      headers: {
        apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  );
  if (!lookupRes.ok) {
    throw new Error(`Supabase lookup failed (${lookupRes.status})`);
  }
  const rows = (await lookupRes.json()) as Array<{ id: string }>;

  if (Array.isArray(rows) && rows[0]?.id) {
    const patchRes = await fetchWithTimeout(
      `${ENV.SUPABASE_URL}/rest/v1/coding_profiles?id=eq.${encodeURIComponent(rows[0].id)}`,
      {
        method: 'PATCH',
        headers: {
          apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(payload),
      }
    );
    if (!patchRes.ok) {
      throw new Error(`Supabase update failed (${patchRes.status})`);
    }
    return;
  }

  const insertRes = await fetchWithTimeout(`${ENV.SUPABASE_URL}/rest/v1/coding_profiles`, {
    method: 'POST',
    headers: {
      apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(payload),
  });
  if (!insertRes.ok) {
    throw new Error(`Supabase insert failed (${insertRes.status})`);
  }
}

export async function persistSelfReportedCodeChefStatsToSupabase(
  studentId: string,
  handle: string,
  solvedCount: number
): Promise<void> {
  if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED');
  }

  const nowIso = new Date().toISOString();
  const payload = {
    student_id: studentId,
    platform: 'codechef',
    custom_platform_name: null,
    handle_or_url: handle,
    total_solved: solvedCount,
    easy_solved: null,
    medium_solved: null,
    hard_solved: null,
    rating: null,
    global_rank: null,
    repos_count: 0,
    verification_status: 'self_reported',
    last_attempted_sync_at: null,
    last_successful_sync_at: null,
    sync_error_reason: null,
    updated_at: nowIso,
  };
  const query = new URLSearchParams({
    student_id: `eq.${studentId}`,
    platform: 'eq.codechef',
    select: 'id',
  });
  const lookupRes = await fetchWithTimeout(
    `${ENV.SUPABASE_URL}/rest/v1/coding_profiles?${query.toString()}`,
    {
      headers: {
        apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  );
  if (!lookupRes.ok) {
    throw new Error(`Supabase CodeChef profile lookup failed (${lookupRes.status})`);
  }

  const rows = (await lookupRes.json()) as Array<{ id: string }>;
  if (rows[0]?.id) {
    const updateRes = await fetchWithTimeout(
      `${ENV.SUPABASE_URL}/rest/v1/coding_profiles?id=eq.${encodeURIComponent(rows[0].id)}`,
      {
        method: 'PATCH',
        headers: {
          apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(payload),
      }
    );
    if (!updateRes.ok) {
      throw new Error(`Supabase CodeChef profile update failed (${updateRes.status})`);
    }
    return;
  }

  const insertRes = await fetchWithTimeout(`${ENV.SUPABASE_URL}/rest/v1/coding_profiles`, {
    method: 'POST',
    headers: {
      apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(payload),
  });
  if (!insertRes.ok) {
    throw new Error(`Supabase CodeChef profile insert failed (${insertRes.status})`);
  }
}

export async function deleteCodingProfileFromSupabase(
  studentId: string,
  platform: string
): Promise<void> {
  if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED');
  }

  const cleanPlatform = platform.trim();
  const platformKey = cleanPlatform.toLowerCase();
  const isStandardPlatform = Object.prototype.hasOwnProperty.call(SUPPORTED_PLATFORMS, platformKey);
  const filters = new URLSearchParams({
    student_id: `eq.${studentId}`,
    platform: `eq.${isStandardPlatform ? platformKey : 'other'}`,
  });
  if (!isStandardPlatform) {
    filters.set('custom_platform_name', `eq.${cleanPlatform}`);
  }

  const res = await fetchWithTimeout(
    `${ENV.SUPABASE_URL}/rest/v1/coding_profiles?${filters.toString()}`,
    {
      method: 'DELETE',
      headers: {
        apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: 'return=minimal',
      },
    }
  );
  if (!res.ok) {
    throw new Error(`Supabase coding profile delete failed (${res.status})`);
  }
}

export async function resolveTargetStudentFromSupabase(
  studentId: string
): Promise<TargetStudentInfo | null> {
  if (!ENV.SUPABASE_URL) {
    const localStudent = queryOne<StudentRecordDB>('SELECT id, department FROM students WHERE id = ?', [studentId]);
    if (!localStudent) return null;
    return {
      id: localStudent.id,
      role: 'student',
      department: localStudent.department,
    };
  }
  if (!ENV.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED');
  }
  if (!UUID_REGEX.test(studentId)) {
    return null;
  }

  const res = await fetchWithTimeout(
    `${ENV.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(studentId)}&select=id,role,department`,
    {
      headers: {
        apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  );
  if (!res.ok) {
    throw new Error(`TARGET_STUDENT_LOOKUP_FAILED_${res.status}`);
  }
  const rows = (await res.json()) as Array<{ id: string; role: string; department?: string | null }>;
  return rows?.[0] || null;
}

export function createCodingRouter(deps?: {
  fetcher?: CodingSyncFetcher;
  persister?: CodingMetricsPersister;
  manualCodeChefPersister?: SelfReportedCodeChefPersister;
  targetResolver?: TargetStudentResolver;
  profileDeleter?: CodingProfileDeleter;
}) {
  const router = Router();
  const fetcher = deps?.fetcher || fetchOfficialCodingStats;
  const persister = deps?.persister || persistVerifiedStatsToSupabase;
  const manualCodeChefPersister = deps?.manualCodeChefPersister || persistSelfReportedCodeChefStatsToSupabase;
  const targetResolver = deps?.targetResolver || resolveTargetStudentFromSupabase;
  const profileDeleter = deps?.profileDeleter || deleteCodingProfileFromSupabase;

  router.post('/profile/codechef/fetch', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.userRole !== 'student') {
      res.status(403).json({ error: 'Only students may fetch their own CodeChef profile count.' });
      return;
    }
    if (!req.userId) {
      res.status(401).json({ error: 'Student identity is required.' });
      return;
    }

    const handle = extractSafePlatformHandle('CodeChef', String(req.body?.handleOrUrl || ''));
    if (!handle) {
      res.status(400).json({ error: 'Enter a valid CodeChef profile URL or handle.' });
      return;
    }

    try {
      const stats = await fetcher('CodeChef', handle);
      if (
        !stats.success ||
        !Number.isSafeInteger(stats.solvedCount) ||
        stats.solvedCount < 0 ||
        stats.solvedCount > 1_000_000
      ) {
        res.status(502).json({
          error: stats.error || 'Could not read the solved total from this CodeChef profile. Enter it manually instead.',
        });
        return;
      }
      res.json({
        success: true,
        verified: false,
        source: 'CodeChef public profile',
        handle: stats.handle || handle,
        solvedCount: stats.solvedCount,
      });
    } catch (err: any) {
      console.error('[CodeChefProfileFetch] Failed to fetch public profile count:', err);
      res.status(502).json({
        error: 'Could not fetch the CodeChef profile count. Enter it manually instead.',
      });
    }
  });

  router.post('/profile/manual', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.userRole !== 'student') {
      res.status(403).json({ error: 'Only students may save their own self-reported CodeChef stats.' });
      return;
    }

    if (!req.userId) {
      res.status(401).json({ error: 'Student identity is required.' });
      return;
    }

    const handle = extractSafePlatformHandle('CodeChef', String(req.body?.handleOrUrl || ''));
    const solvedCount = Number(req.body?.solvedCount);
    if (!handle || !Number.isSafeInteger(solvedCount) || solvedCount < 0 || solvedCount > 1_000_000) {
      res.status(400).json({ error: 'Enter a valid CodeChef profile and a whole-number solved count from 0 to 1,000,000.' });
      return;
    }

    try {
      await manualCodeChefPersister(req.userId, handle, solvedCount);
      res.json({
        success: true,
        verified: false,
        verificationType: 'Self-reported',
        platform: 'CodeChef',
        handle,
        solvedCount,
      });
    } catch (err: any) {
      if (err?.message === 'SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED') {
        res.status(503).json({ error: 'Saving self-reported CodeChef stats is temporarily unavailable.' });
        return;
      }
      console.error('[CodeChefManualProfile] Failed to save self-reported stats:', err);
      res.status(500).json({ error: 'Could not save your CodeChef stats. Please try again.' });
    }
  });

  router.delete('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.userRole !== 'student') {
      res.status(403).json({ error: 'Only students may remove their own coding profiles.' });
      return;
    }

    const platform = String(req.body?.platform || '').trim();
    if (!platform || platform.length > 80 || !req.userId) {
      res.status(400).json({ error: 'A valid coding platform is required.' });
      return;
    }

    try {
      await profileDeleter(req.userId, platform);
      res.json({ success: true, platform });
    } catch (err: any) {
      if (err?.message === 'SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED') {
        res.status(503).json({ error: 'Profile removal is temporarily unavailable.' });
        return;
      }
      console.error('[CodingProfileDelete] Failed to remove profile:', err);
      res.status(500).json({ error: 'Could not remove the coding profile. Please try again.' });
    }
  });

  /**
   * Server-side verified coding platform sync.
   * Ignores any client-supplied metrics/ratings/roles and enforces role & department authorization.
   */
  router.post('/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawPlatform = String(req.body?.platform || '').trim().toLowerCase();
      const normalizedPlatform = SUPPORTED_PLATFORMS[rawPlatform];
      if (!normalizedPlatform || normalizedPlatform === 'CodeChef') {
        res.status(400).json({ error: 'Unsupported coding platform for server verification.' });
        return;
      }

      const requestedStudentId =
        typeof req.body?.studentId === 'string' && req.body.studentId.trim()
          ? req.body.studentId.trim()
          : undefined;

      const isCrossStudentSync = Boolean(requestedStudentId && requestedStudentId !== req.userId);
      let targetStudentId = req.userId!;

      if (isCrossStudentSync) {
        if (req.userRole === 'student') {
          res.status(403).json({ error: 'Forbidden: Students may only sync their own coding profiles.' });
          return;
        }
        if (req.userRole === 'hod' || req.userRole === 'principal') {
          res.status(403).json({
            error: 'Forbidden: HOD and Principal leadership roles have read-only oversight and cannot overwrite student coding profiles.',
          });
          return;
        }
        if (req.userRole !== 'faculty' && req.userRole !== 'super_admin') {
          res.status(403).json({ error: 'Forbidden: Insufficient privileges for cross-student verification.' });
          return;
        }

        const targetStudent = await targetResolver(requestedStudentId!);
        if (!targetStudent) {
          res.status(404).json({ error: 'Target student profile not found.' });
          return;
        }
        if (targetStudent.role !== 'student') {
          res.status(403).json({ error: 'Forbidden: Server coding sync can only target student accounts.' });
          return;
        }

        if (req.userRole === 'faculty') {
          const callerDeptKey = normalizeDeptKeyBackend(req.userDept);
          const targetDeptKey = normalizeDeptKeyBackend(targetStudent.department);
          const isInstitutionalPlacementMentor = INSTITUTIONAL_PLACEMENT_DEPTS.has(callerDeptKey);
          const isSameDepartment = Boolean(callerDeptKey && targetDeptKey && callerDeptKey === targetDeptKey);

          if (!isInstitutionalPlacementMentor && !isSameDepartment) {
            res.status(403).json({
              error: 'Forbidden: Faculty cross-student verification is restricted to students in your authorized department.',
            });
            return;
          }
        }

        targetStudentId = targetStudent.id;
      } else if (req.userRole !== 'student' && !ENV.SUPABASE_URL && !deps?.persister) {
        // Non-student syncing self is allowed when verified
        targetStudentId = req.userId!;
      }

      const safeHandle = extractSafePlatformHandle(normalizedPlatform, String(req.body?.handleOrUrl || ''));
      if (!safeHandle) {
        res.status(400).json({ error: 'Invalid or empty coding handle.' });
        return;
      }

      // Fetch live telemetry strictly from trusted upstream platform APIs (never req.body metrics)
      const selfReportedBadges =
        normalizedPlatform === 'LeetCode' && Array.isArray(req.body?.selfReportedBadges)
          ? req.body.selfReportedBadges
              .filter((badge: unknown): badge is string => typeof badge === 'string')
              .map((badge: string) => badge.trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 20)
          : undefined;
      const stats = await fetcher(normalizedPlatform, safeHandle, selfReportedBadges);
      if (!stats.success) {
        res.status(502).json({
          success: false,
          verified: false,
          verificationType: 'Pending verification',
          platform: normalizedPlatform,
          handle: safeHandle,
          error: stats.error || 'Upstream coding platform could not be verified.',
        });
        return;
      }

      // Persist verified counts with server service_role when Supabase is configured or custom persister provided
      if (deps?.persister || ENV.SUPABASE_URL) {
        await persister(targetStudentId, rawPlatform, stats);
      }

      res.json({
        success: true,
        verified: true,
        verificationType: 'Auto-verified',
        platform: stats.platform,
        handle: stats.handle,
        solvedCount: stats.solvedCount,
        easySolved: stats.easySolved ?? 0,
        mediumSolved: stats.mediumSolved ?? 0,
        hardSolved: stats.hardSolved ?? 0,
        problemRatingRanges: stats.problemRatingRanges,
        contestsCount: stats.contestsCount,
        badges: stats.badges,
        badgesSource: stats.badgesSource,
        rating: stats.rating ?? 0,
        rank: stats.rank,
        lastSynced: new Date().toISOString(),
      });
    } catch (err: any) {
      if (
        err?.message === 'SUPABASE_SERVICE_ROLE_KEY_UNCONFIGURED' ||
        String(err?.message || '').startsWith('TARGET_STUDENT_LOOKUP_FAILED')
      ) {
        res.status(503).json({
          success: false,
          verified: false,
          error: 'Service Unavailable: Server verification credentials or lookup service unavailable.',
        });
        return;
      }
      res.status(500).json({
        success: false,
        verified: false,
        error: 'Failed to verify coding metrics cleanly.',
      });
    }
  });

  return router;
}

export const codingRouter = createCodingRouter();
