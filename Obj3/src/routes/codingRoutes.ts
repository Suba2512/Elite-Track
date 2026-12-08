import { Router, Response } from 'express';
import { ENV } from '../config/env.js';
import { queryOne } from '../db/database.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';
import { StudentRecordDB } from '../models/types.js';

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
  rating?: number;
  rank?: string;
  globalRankNum?: number;
  reposCount?: number;
  error?: string;
}

export type CodingSyncFetcher = (
  platform: SupportedCodingPlatform,
  handle: string
) => Promise<ServerCodingStats>;

export type CodingMetricsPersister = (
  studentId: string,
  dbPlatform: string,
  stats: ServerCodingStats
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
      } else if (platform === 'CodeChef') {
        candidate = parts[0] === 'users' && parts[1] ? parts[1] : parts[0] || '';
      } else {
        candidate = parts[0] || '';
      }
    } catch {
      return '';
    }
  }

  return HANDLE_REGEX.test(candidate) ? candidate : '';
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
  handle: string
): Promise<ServerCodingStats> {
  try {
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
      const uniqueSolved = new Set<string>();
      if (statusRes.ok) {
        const statusData: any = await statusRes.json();
        if (statusData.status === 'OK' && Array.isArray(statusData.result)) {
          for (const sub of statusData.result) {
            if (sub.verdict === 'OK' && sub.problem) {
              uniqueSolved.add(`${sub.problem.contestId || 'p'}-${sub.problem.index}-${sub.problem.name}`);
            }
          }
        }
      }

      return {
        success: true,
        platform,
        handle: userInfo.handle || handle,
        solvedCount: uniqueSolved.size,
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

    // CodeChef
    const ccRes = await fetchWithTimeout(`https://codechef-api.vercel.app/handle/${encodeURIComponent(handle)}`);
    if (!ccRes.ok) {
      return { success: false, platform, handle, solvedCount: 0, error: `CodeChef API returned HTTP ${ccRes.status}` };
    }
    const ccData: any = await ccRes.json();
    if (!ccData || ccData.success === false) {
      return { success: false, platform, handle, solvedCount: 0, error: 'CodeChef profile not found' };
    }
    return {
      success: true,
      platform,
      handle,
      solvedCount: Number(ccData.totalProblemsSolved || ccData.solved || 0),
      rating: Number(ccData.currentRating || ccData.rating || 0),
      rank: ccData.stars || '1★',
      globalRankNum: ccData.globalRank ? Number(ccData.globalRank) : undefined,
    };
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
  targetResolver?: TargetStudentResolver;
}) {
  const router = Router();
  const fetcher = deps?.fetcher || fetchOfficialCodingStats;
  const persister = deps?.persister || persistVerifiedStatsToSupabase;
  const targetResolver = deps?.targetResolver || resolveTargetStudentFromSupabase;

  /**
   * Server-side verified coding platform sync.
   * Ignores any client-supplied metrics/ratings/roles and enforces role & department authorization.
   */
  router.post('/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawPlatform = String(req.body?.platform || '').trim().toLowerCase();
      const normalizedPlatform = SUPPORTED_PLATFORMS[rawPlatform];
      if (!normalizedPlatform) {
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
      const stats = await fetcher(normalizedPlatform, safeHandle);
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
