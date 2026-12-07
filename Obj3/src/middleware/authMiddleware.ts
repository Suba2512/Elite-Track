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

/**
 * Verifies a Supabase access JWT server-side using Supabase Auth (/auth/v1/user)
 * and resolves the authoritative role from public.profiles in Supabase PostgreSQL.
 * Never trusts x-role headers, query parameters, or unverified JWT claims.
 */
export async function verifySupabaseJwt(token: string): Promise<VerifiedIdentity | null> {
  if (!token || !ENV.SUPABASE_URL) {
    return null;
  }

  const apiKey = ENV.SUPABASE_SERVICE_ROLE_KEY || ENV.SUPABASE_ANON_KEY;
  if (!apiKey) {
    return null;
  }

  try {
    // 1. Validate signature, expiry, and revocation directly with Supabase Auth
    const authRes = await fetch(`${ENV.SUPABASE_URL}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: apiKey,
      },
      signal: AbortSignal.timeout(4000),
    });

    if (!authRes.ok) {
      return null;
    }

    const authUser = (await authRes.json()) as { id?: string; email?: string };
    if (!authUser?.id) {
      return null;
    }

    // 2. Fetch authoritative role from trusted public.profiles database table
    let resolvedRole: VerifiedAppRole = 'student';
    let department: string | undefined;

    if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
      const profileRes = await fetch(
        `${ENV.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(authUser.id)}&select=id,role,department`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
          },
          signal: AbortSignal.timeout(4000),
        }
      );

      if (profileRes.ok) {
        const rows = (await profileRes.json()) as Array<{ role?: string; department?: string }>;
        const dbRole = rows?.[0]?.role as VerifiedAppRole | undefined;
        if (dbRole && VALID_ROLES.has(dbRole)) {
          resolvedRole = dbRole;
        }
        department = rows?.[0]?.department;
      }
    }

    return {
      userId: authUser.id,
      email: (authUser.email || '').toLowerCase(),
      role: resolvedRole,
      department,
    };
  } catch {
    return null;
  }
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

    const identity = await verifier(token);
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
