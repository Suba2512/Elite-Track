import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { ENV } from '../config/env.js';
import { queryOne } from '../db/database.js';
import { StudentRecordDB } from '../models/types.js';

export type VerifiedAppRole = 'student' | 'faculty' | 'hod' | 'principal' | 'super_admin';

export interface VerifiedIdentity {
  userId: string;
  email: string;
  role: VerifiedAppRole;
  department?: string;
}

export type TokenVerifier = (token: string) => Promise<VerifiedIdentity | null>;

export interface AuthenticatedRequest extends Request {
  userRole?: VerifiedAppRole;
  userId?: string;
  userEmail?: string;
  userDept?: string;
  student?: StudentRecordDB;
}

const VALID_ROLES = new Set<VerifiedAppRole>([
  'student',
  'faculty',
  'hod',
  'principal',
  'super_admin',
]);

export class AuthServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthServiceUnavailableError';
  }
}

export interface JwtClaimValidationOptions {
  supabaseUrl?: string;
  jwtSecret?: string;
  nowSeconds?: number;
}

export interface ParsedJwtClaims {
  valid: boolean;
  alg?: string;
  localSignatureVerified?: boolean;
  sub?: string;
  email?: string;
  roleClaim?: string;
  reason?: string;
}

const SUPPORTED_ASYMMETRIC_ALGS = new Set(['ES256', 'RS256']);

/**
 * Validates JWT structure, claims (exp, nbf, iss, aud), and signing algorithm compatibility.
 * Rejects unsigned ('none') or empty signatures immediately.
 * Verifies HS256 signatures locally when SUPABASE_JWT_SECRET is configured;
 * ES256/RS256 tokens require online verification via Supabase Auth (/auth/v1/user) unless a JWKS verifier is used.
 */
export function validateSupabaseJwtStructureAndClaims(
  token: string,
  options: JwtClaimValidationOptions = {}
): ParsedJwtClaims {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    return { valid: false, reason: 'Malformed JWT structure' };
  }

  try {
    const [headerB64, payloadB64, signatureB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    const alg = String(header.alg || '').trim().toUpperCase();
    if (!alg || alg === 'NONE' || (alg !== 'HS256' && !SUPPORTED_ASYMMETRIC_ALGS.has(alg))) {
      return { valid: false, reason: `Unsupported or unsigned JWT algorithm (${alg || 'empty'})` };
    }
    if (!signatureB64 || signatureB64.length < 16) {
      return { valid: false, reason: 'Missing or truncated JWT signature' };
    }

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      iss?: string;
      aud?: string | string[];
      exp?: number;
      nbf?: number;
      role?: string;
    };

    const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);

    if (!payload.sub || typeof payload.sub !== 'string') {
      return { valid: false, reason: 'Missing subject claim' };
    }
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) {
      return { valid: false, reason: 'JWT expired or missing exp' };
    }
    if (
      payload.nbf !== undefined &&
      (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf) || payload.nbf > nowSeconds)
    ) {
      return { valid: false, reason: 'JWT not active yet (nbf)' };
    }

    const audValid = Array.isArray(payload.aud)
      ? payload.aud.includes('authenticated')
      : payload.aud === 'authenticated';
    if (!audValid) {
      return { valid: false, reason: 'Invalid JWT audience' };
    }

    const expectedBaseUrl = (options.supabaseUrl ?? ENV.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
    if (expectedBaseUrl) {
      const normalizedIss = String(payload.iss || '').trim().replace(/\/+$/, '');
      if (normalizedIss !== `${expectedBaseUrl}/auth/v1`) {
        return { valid: false, reason: 'Invalid JWT issuer' };
      }
    }

    const secret = (options.jwtSecret ?? ENV.SUPABASE_JWT_SECRET ?? '').trim();
    let localSignatureVerified = false;
    if (secret && alg === 'HS256') {
      const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(`${headerB64}.${payloadB64}`)
        .digest();
      const providedSig = Buffer.from(signatureB64, 'base64url');
      if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
        return { valid: false, reason: 'Invalid JWT HMAC signature' };
      }
      localSignatureVerified = true;
    }

    return {
      valid: true,
      alg,
      localSignatureVerified,
      sub: payload.sub,
      email: payload.email,
      roleClaim: payload.role,
    };
  } catch {
    return { valid: false, reason: 'Unparseable JWT payload' };
  }
}

export interface VerifyJwtDeps {
  fetchImpl?: typeof fetch;
  envOverride?: {
    SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    SUPABASE_ANON_KEY?: string;
    SUPABASE_JWT_SECRET?: string;
  };
}

/**
 * Verifies a Supabase access JWT server-side (claims + signature + Supabase Auth revocation check)
 * and resolves the authoritative role from public.profiles in Supabase PostgreSQL.
 * Fails closed: rejects unverified tokens (401) and throws AuthServiceUnavailableError (503)
 * when server verification infrastructure or profile lookup is unavailable.
 */
export async function verifySupabaseJwt(
  token: string,
  deps: VerifyJwtDeps = {}
): Promise<VerifiedIdentity | null> {
  const supabaseUrl = (deps.envOverride?.SUPABASE_URL ?? ENV.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (deps.envOverride?.SUPABASE_SERVICE_ROLE_KEY ?? ENV.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const anonKey = (deps.envOverride?.SUPABASE_ANON_KEY ?? ENV.SUPABASE_ANON_KEY ?? '').trim();
  const jwtSecret = (deps.envOverride?.SUPABASE_JWT_SECRET ?? ENV.SUPABASE_JWT_SECRET ?? '').trim();
  const fetchFn = deps.fetchImpl ?? fetch;

  if (!token) {
    return null;
  }

  // 1. Strict structural, claim (exp, nbf, iss, aud), and optional HS256 signature checks
  const claims = validateSupabaseJwtStructureAndClaims(token, {
    supabaseUrl: supabaseUrl || undefined,
    jwtSecret: jwtSecret || undefined,
  });
  if (!claims.valid) {
    return null;
  }

  // 2. Fail closed if server verification secrets are missing
  if (!supabaseUrl || !serviceKey) {
    throw new AuthServiceUnavailableError(
      'Server authentication misconfigured: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.'
    );
  }

  const apiKey = serviceKey || anonKey;
  let authRes: globalThis.Response;
  try {
    // 3. Validate signature, expiry, and token revocation directly with Supabase Auth
    authRes = await fetchFn(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: apiKey,
      },
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    throw new AuthServiceUnavailableError('Supabase Auth verification endpoint unreachable.');
  }

  if (authRes.status === 401 || authRes.status === 403) {
    return null;
  }
  if (!authRes.ok) {
    throw new AuthServiceUnavailableError(`Supabase Auth verification failed (${authRes.status}).`);
  }

  const authUser = (await authRes.json()) as {
    id?: string;
    email?: string;
    email_confirmed_at?: string | null;
    confirmed_at?: string | null;
  };
  if (!authUser?.id || authUser.id !== claims.sub) {
    return null;
  }

  // Require verified email before authorizing protected routes
  if (!authUser.email_confirmed_at && !authUser.confirmed_at) {
    return null;
  }

  // 4. Fetch authoritative role strictly from trusted public.profiles database table (fail closed on error/missing row)
  let profileRes: globalThis.Response;
  try {
    profileRes = await fetchFn(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(authUser.id)}&select=id,role,department`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
        signal: AbortSignal.timeout(4000),
      }
    );
  } catch {
    throw new AuthServiceUnavailableError('Supabase profile verification lookup unreachable.');
  }

  if (!profileRes.ok) {
    throw new AuthServiceUnavailableError(`Supabase profile lookup failed (${profileRes.status}).`);
  }

  const rows = (await profileRes.json()) as Array<{ id?: string; role?: string; department?: string }>;
  const profileRow = rows?.[0];
  const dbRole = profileRow?.role as VerifiedAppRole | undefined;
  if (!profileRow || !dbRole || !VALID_ROLES.has(dbRole)) {
    return null;
  }

  return {
    userId: authUser.id,
    email: (authUser.email || '').toLowerCase(),
    role: dbRole,
    department: profileRow.department,
  };
}

/**
 * Creates strict Bearer-JWT authentication middleware.
 * Completely ignores legacy x-role / x-student-id headers.
 */
export function createAuthMiddleware(verifier: TokenVerifier = verifySupabaseJwt) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    // Public endpoints exempt from JWT check (health & webhook use their own verification)
    if (req.path === '/api/health' || req.path.startsWith('/api/whatsapp/webhook')) {
      return next();
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Unauthorized: Valid Bearer JWT authentication token required.',
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({
        error: 'Unauthorized: Empty authentication token.',
      });
      return;
    }

    let identity: VerifiedIdentity | null = null;
    try {
      identity = await verifier(token);
    } catch (err) {
      if (err instanceof AuthServiceUnavailableError) {
        res.status(503).json({
          error: 'Service Unavailable: Authentication verification service temporarily unavailable.',
        });
        return;
      }
      res.status(503).json({
        error: 'Service Unavailable: Unable to verify authentication identity.',
      });
      return;
    }

    if (!identity || !VALID_ROLES.has(identity.role)) {
      res.status(401).json({
        error: 'Unauthorized: Invalid, expired, or unverified authentication token.',
      });
      return;
    }

    req.userId = identity.userId;
    req.userEmail = identity.email;
    req.userRole = identity.role;
    req.userDept = identity.department;

    if (identity.role === 'student') {
      const student = queryOne<StudentRecordDB>('SELECT * FROM students WHERE id = ?', [identity.userId]);
      if (student) {
        req.student = student;
      }
    }

    next();
  };
}

export const authMiddleware = createAuthMiddleware();

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.userId || !req.userRole) {
    res.status(401).json({ error: 'Unauthorized: Authenticated session required.' });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: VerifiedAppRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.userId || !req.userRole) {
      res.status(401).json({ error: 'Unauthorized: Authenticated session required.' });
      return;
    }
    if (!allowedRoles.includes(req.userRole)) {
      res.status(403).json({
        error: `Forbidden: Insufficient role privileges (${req.userRole}).`,
      });
      return;
    }
    next();
  };
}

export const requireMentor = requireRole('faculty', 'super_admin');
export const requireFacultyOrLeadership = requireRole('faculty', 'hod', 'principal', 'super_admin');
export const requireSuperAdmin = requireRole('super_admin');

export function requireStudent(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.userId || !req.userRole) {
    res.status(401).json({ error: 'Unauthorized: User identity required.' });
    return;
  }
  next();
}
