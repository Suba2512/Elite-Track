import { Router, Request, Response, NextFunction } from 'express';
import { ENV } from '../config/env.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware.js';

export interface ExtractedLeaderboardEntry {
  rank?: number;
  identifier: string;
  email?: string;
  rollNo?: string;
  score: number;
  status?: 'Submitted' | 'Partial' | 'Disqualified';
  submittedAt?: string;
}

export type ScreenshotExtractorFn = (params: {
  imageBase64: string;
  mimeType: string;
  maxMarks?: number;
  platformName?: string;
  apiKey: string;
}) => Promise<ExtractedLeaderboardEntry[]>;

export type HackerRankFetcherFn = (
  slug: string,
  timeoutMs?: number
) => Promise<{
  ok: boolean;
  statusCode: number;
  rows: ExtractedLeaderboardEntry[];
  errorCode?: string;
  message?: string;
}>;

const FACULTY_WRITE_ROLES = new Set(['faculty', 'super_admin']);
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const CONTEST_SLUG_RE = /^[A-Za-z0-9_-]{2,90}$/;

function requireAssessmentFaculty(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.userId || !req.userRole) {
    res.status(401).json({ error: 'Unauthorized: Sign-in required.' });
    return;
  }
  if (!FACULTY_WRITE_ROLES.has(req.userRole)) {
    res.status(403).json({
      error: 'Forbidden: Only faculty mentors can import or upload assessment results. HODs and Principal have read-only oversight.',
    });
    return;
  }
  next();
}

/**
 * Extracts a safe HackerRank contest slug from a pasted URL (blocks arbitrary URLs / SSRF).
 */
export function parseHackerRankContestSlug(rawUrl: string): string | null {
  const input = String(rawUrl || '').trim();
  if (!input) return null;
  if (CONTEST_SLUG_RE.test(input) && !input.includes('/') && !input.includes('.')) {
    return input;
  }
  try {
    const normalized = input.startsWith('http://') || input.startsWith('https://') ? input : `https://${input}`;
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'hackerrank.com' && host !== 'www.hackerrank.com') {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    const contestsIdx = parts.findIndex((p) => p.toLowerCase() === 'contests');
    if (contestsIdx === -1 || !parts[contestsIdx + 1]) {
      return null;
    }
    const slug = parts[contestsIdx + 1].trim();
    return CONTEST_SLUG_RE.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

async function defaultScreenshotExtractor(params: {
  imageBase64: string;
  mimeType: string;
  maxMarks?: number;
  platformName?: string;
  apiKey: string;
}): Promise<ExtractedLeaderboardEntry[]> {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: params.apiKey });

  const normalizedMime = params.mimeType === 'image/jpg' ? 'image/jpeg' : params.mimeType;
  const maxNote = params.maxMarks ? ` Maximum score on this test is ${params.maxMarks}.` : '';
  const platformNote = params.platformName ? ` Platform shown: ${params.platformName}.` : '';

  const prompt = [
    'Read this assessment leaderboard or quiz score table screenshot carefully.',
    platformNote,
    maxNote,
    'Extract ONLY rows clearly visible in the image. Never invent, guess, or fill missing numbers.',
    'Return a JSON object with a single key "rows", where each item has:',
    '- "rank": optional integer rank if visible',
    '- "identifier": student username/handle or full name exactly as shown (strip leading @)',
    '- "email": email address if visible else null',
    '- "rollNo": roll/register number if visible (e.g. 22CSE012) else null',
    '- "score": numeric score visible in the row (number)',
    '- "status": "Submitted" (or "Partial" / "Disqualified" only if clearly stated)',
    'If no readable score rows are visible, return { "rows": [] }.',
  ].join(' ');

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              data: params.imageBase64,
              mimeType: normalizedMime,
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      temperature: 0,
    },
  });

  const rawText =
    typeof (response as any)?.text === 'function'
      ? (response as any).text()
      : (response as any)?.text ||
        (response as any)?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') ||
        '';
  const cleanedText = String(rawText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleanedText) return [];

  let parsed: any;
  try {
    parsed = JSON.parse(cleanedText);
  } catch {
    const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];
    parsed = JSON.parse(jsonMatch[0]);
  }
  const rawList = Array.isArray(parsed?.rows) ? parsed.rows : Array.isArray(parsed) ? parsed : [];

  return rawList
    .filter((item: any) => item && (item.identifier || item.email || item.rollNo) && item.score !== null && item.score !== undefined && !Number.isNaN(Number(item.score)))
    .map((item: any) => ({
      rank: item.rank != null && Number.isFinite(Number(item.rank)) ? Number(item.rank) : undefined,
      identifier: String(item.identifier || item.rollNo || item.email || '').trim().replace(/^@+/, ''),
      email: item.email ? String(item.email).trim() : undefined,
      rollNo: item.rollNo ? String(item.rollNo).trim().toUpperCase() : undefined,
      score: Number(item.score),
      status: item.status === 'Partial' || item.status === 'Disqualified' ? item.status : 'Submitted',
    }));
}

async function defaultHackerRankFetcher(
  slug: string,
  timeoutMs = 8000
): Promise<{
  ok: boolean;
  statusCode: number;
  rows: ExtractedLeaderboardEntry[];
  errorCode?: string;
  message?: string;
}> {
  const rows: ExtractedLeaderboardEntry[] = [];
  const limit = 100;
  const maxPages = 3;

  for (let page = 0; page < maxPages; page++) {
    const offset = page * limit;
    const url = `https://www.hackerrank.com/rest/contests/${encodeURIComponent(slug)}/leaderboard?offset=${offset}&limit=${limit}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: globalThis.Response;
    try {
      res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; EliteTrackInstitutionalSync/1.0)',
        },
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timer);
      return {
        ok: false,
        statusCode: 502,
        rows: [],
        errorCode: 'NETWORK_ERROR',
        message: `Could not reach HackerRank (${err?.message || 'network timeout'}). Use Copy-Paste Mode or Screenshot Paste instead.`,
      };
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 401 || res.status === 403 || res.status === 429) {
      return {
        ok: false,
        statusCode: 422,
        rows: [],
        errorCode: 'PRIVATE_OR_BLOCKED',
        message:
          'HackerRank blocked automated access or this contest is private/invite-only. Open the leaderboard in Chrome, select & copy rows (Ctrl+C), and paste into Copy-Paste Mode or upload a screenshot!',
      };
    }
    if (res.status === 404) {
      return {
        ok: false,
        statusCode: 404,
        rows: [],
        errorCode: 'CONTEST_NOT_FOUND',
        message: `HackerRank contest "${slug}" was not found or has no public leaderboard.`,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        statusCode: 502,
        rows: [],
        errorCode: 'UPSTREAM_ERROR',
        message: `HackerRank returned HTTP ${res.status}. Use Copy-Paste Mode or Screenshot Paste instead.`,
      };
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('json')) {
      return {
        ok: false,
        statusCode: 422,
        rows: [],
        errorCode: 'PRIVATE_OR_BLOCKED',
        message:
          'HackerRank returned an HTML security challenge instead of leaderboard JSON. Please use Copy-Paste Mode or Screenshot Paste from Chrome.',
      };
    }

    const data: any = await res.json();
    const models: any[] = Array.isArray(data?.models) ? data.models : [];
    for (const m of models) {
      const handle = String(m?.hacker || m?.user?.username || '').trim();
      const score = Number(m?.score);
      if (!handle || Number.isNaN(score)) continue;
      rows.push({
        rank: m?.rank != null ? Number(m.rank) : undefined,
        identifier: handle.replace(/^@+/, ''),
        score,
        status: 'Submitted',
      });
    }

    if (models.length < limit) break;
  }

  return { ok: true, statusCode: 200, rows };
}

export function createAssessmentRouter(deps?: {
  screenshotExtractor?: ScreenshotExtractorFn;
  hackerRankFetcher?: HackerRankFetcherFn;
  geminiApiKeyOverride?: string;
}) {
  const router = Router();
  const extractScreenshot = deps?.screenshotExtractor ?? defaultScreenshotExtractor;
  const fetchHackerRank = deps?.hackerRankFetcher ?? defaultHackerRankFetcher;

  router.post(
    '/extract-screenshot',
    requireAuth,
    requireAssessmentFaculty,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const apiKey = (deps?.geminiApiKeyOverride ?? ENV.GEMINI_API_KEY ?? '').trim();
        if (!apiKey) {
          res.status(503).json({
            error: 'SCREENSHOT_AI_UNCONFIGURED',
            message:
              'Screenshot reading requires GEMINI_API_KEY in the backend .env. Meanwhile, use Copy & Paste Text (Ctrl+C from HackerRank/LMS) or the Fast Excel Sheet.',
          });
          return;
        }

        const rawBase64 = String(req.body?.imageBase64 || '').trim();
        const mimeType = String(req.body?.mimeType || 'image/png').trim().toLowerCase();
        const maxMarks = req.body?.maxMarks != null ? Number(req.body.maxMarks) : undefined;
        const platformName = req.body?.platformName ? String(req.body.platformName).slice(0, 80) : undefined;

        if (!rawBase64) {
          res.status(400).json({ error: 'Image screenshot data is required.' });
          return;
        }
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.' });
          return;
        }

        // Strip data URL prefix if supplied ("data:image/png;base64,...")
        const cleanBase64 = rawBase64.includes('base64,') ? rawBase64.split('base64,')[1] : rawBase64;
        if (cleanBase64.length > 8_000_000) {
          res.status(413).json({ error: 'Screenshot file is too large (max ~5 MB).' });
          return;
        }

        const rows = await extractScreenshot({
          imageBase64: cleanBase64,
          mimeType,
          maxMarks,
          platformName,
          apiKey,
        });

        res.json({
          success: true,
          rows,
          count: rows.length,
        });
      } catch (err: any) {
        console.error('[AssessmentScreenshot] Extraction failed:', err);
        const rawMsg = String(err?.message || '').toLowerCase();
        let friendlyMessage =
          'Could not read scores from this screenshot. Try cropping closely to the score table, or use Copy-Paste Mode instead.';
        if (rawMsg.includes('429') || rawMsg.includes('quota') || rawMsg.includes('rate')) {
          friendlyMessage =
            'Screenshot reading is temporarily busy. Please wait a moment and try again, or use Copy-Paste Mode.';
        } else if (rawMsg.includes('api key') || rawMsg.includes('401') || rawMsg.includes('403')) {
          friendlyMessage =
            'Screenshot reading is not available right now. Please use Copy-Paste Mode or Excel/CSV upload.';
        }
        res.status(502).json({
          error: 'SCREENSHOT_EXTRACT_FAILED',
          message: friendlyMessage,
        });
      }
    }
  );

  router.post(
    '/fetch-hackerrank',
    requireAuth,
    requireAssessmentFaculty,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const contestUrl = String(req.body?.contestUrl || '').trim();
        const slug = parseHackerRankContestSlug(contestUrl);
        if (!slug) {
          res.status(400).json({
            error: 'INVALID_HACKERRANK_URL',
            message: 'Enter a valid HackerRank contest URL (e.g. https://www.hackerrank.com/contests/my-contest/leaderboard).',
          });
          return;
        }

        const result = await fetchHackerRank(slug);
        if (!result.ok) {
          res.status(result.statusCode).json({
            error: result.errorCode || 'FETCH_FAILED',
            message: result.message || 'Could not fetch HackerRank leaderboard.',
          });
          return;
        }

        res.json({
          success: true,
          slug,
          rows: result.rows,
          count: result.rows.length,
        });
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'Unexpected error fetching HackerRank leaderboard.' });
      }
    }
  );

  return router;
}

export const assessmentRouter = createAssessmentRouter();
