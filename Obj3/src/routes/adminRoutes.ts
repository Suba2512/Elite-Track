import { Router, Response } from 'express';
import { ENV } from '../config/env.js';
import { execute, queryAll, queryOne } from '../db/database.js';
import {
  AuthenticatedRequest,
  normalizeDepartmentKey,
  requireSuperAdmin,
  VerifiedAppRole,
} from '../middleware/authMiddleware.js';
import {
  DiscoveryRunRecord,
  NotificationLogRecord,
  OpportunityApprovalRecord,
  OpportunityRecord,
} from '../models/types.js';
import { DiscoveryEngine } from '../services/discovery/DiscoveryEngine.js';
import { NotificationService } from '../services/notifications/NotificationService.js';
import { JobScheduler } from '../services/scheduler/JobScheduler.js';
import { SupabaseSyncService } from '../services/sync/SupabaseSyncService.js';
import { NightlyCodingReportService } from '../services/scheduler/NightlyCodingReportService.js';

export interface AdminUserSummary {
  id: string;
  email: string;
  full_name: string;
  role: VerifiedAppRole;
  department: string | null;
  batch_year?: string | null;
  forum_name?: string | null;
  roll_no?: string | null;
  onboarding_completed?: boolean;
  is_active?: boolean;
  account_status: 'active' | 'inactive' | 'pending_signup';
  created_at?: string;
}

export interface ApprovedUserEntry {
  id?: string;
  email: string;
  role: VerifiedAppRole;
  display_title?: string | null;
  department?: string | null;
  batch_year?: string | null;
  forum_name?: string | null;
  notes?: string | null;
  created_at?: string;
}

export interface CohortEntry {
  id: string;
  name: string;
  batch_year: string;
  forum_name: string;
  department_scope?: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface AuditLogEntry {
  id: string;
  admin_id: string;
  admin_name?: string;
  action: string;
  target_type: string;
  target_id?: string | null;
  details: Record<string, any>;
  created_at: string;
}

export interface AdminCodingAggregate {
  student_id: string;
  platform: string;
  total_solved: number | null;
  verification_status: string;
}

export interface AdminDataStore {
  checkSupabaseConnectivity(): Promise<{
    connected: boolean;
    latencyMs: number | null;
    error?: string;
    isActiveColumnSupported: boolean;
  }>;
  listUsers(): Promise<{
    users: AdminUserSummary[];
    isActiveColumnSupported: boolean;
    source: 'supabase' | 'unavailable';
    error?: string;
  }>;
  getUserDetail(userId: string): Promise<{
    user: (AdminUserSummary & { academic_cgpa?: number | null; career_objective?: string | null; coding_profiles?: any[] }) | null;
    error?: string;
  }>;
  listApprovedUsers(): Promise<{ entries: ApprovedUserEntry[]; error?: string }>;
  upsertApprovedUser(input: {
    adminId: string;
    email: string;
    role: Exclude<VerifiedAppRole, 'super_admin'>;
    department?: string;
    batch_year?: string;
    forum_name?: string;
    notes?: string;
  }): Promise<{ ok: boolean; error?: string }>;
  revokeApprovedUser(input: { adminId: string; email: string }): Promise<{ ok: boolean; error?: string }>;
  updateUserRole(input: {
    adminId: string;
    userId: string;
    role: Exclude<VerifiedAppRole, 'super_admin'>;
    department?: string;
  }): Promise<{ ok: boolean; status?: number; error?: string }>;
  setUserActiveStatus(input: {
    adminId: string;
    userId: string;
    isActive: boolean;
    reason?: string;
  }): Promise<{ ok: boolean; status?: number; error?: string }>;
  listCohorts(): Promise<{ cohorts: CohortEntry[]; error?: string }>;
  createCohort(input: {
    adminId: string;
    name: string;
    batch_year: string;
    forum_name: string;
    department_scope?: string;
  }): Promise<{ ok: boolean; cohort?: CohortEntry; error?: string }>;
  toggleCohortStatus(input: {
    adminId: string;
    cohortId: string;
    isActive: boolean;
  }): Promise<{ ok: boolean; error?: string }>;
  listAuditLogs(limit?: number): Promise<{ logs: AuditLogEntry[]; error?: string }>;
  recordAuditEvent?(input: {
    adminId: string;
    action: string;
    targetType: string;
    targetId?: string;
    details?: Record<string, unknown>;
  }): Promise<void>;
  listCodingAggregates(): Promise<{ rows: AdminCodingAggregate[]; error?: string }>;
}

const ASSIGNABLE_ROLES = new Set<Exclude<VerifiedAppRole, 'super_admin'>>([
  'student',
  'faculty',
  'hod',
  'principal',
]);

async function supabaseRestFetch(
  path: string,
  init: RequestInit = {},
  timeoutMs = 5000
): Promise<globalThis.Response> {
  if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_UNCONFIGURED');
  }
  const headers: Record<string, string> = {
    apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
    ...(init.headers as Record<string, string> | undefined),
  };
  return fetch(`${ENV.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function createSupabaseAdminStore(): AdminDataStore {
  return {
    async checkSupabaseConnectivity() {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return {
          connected: false,
          latencyMs: null,
          error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured on Obj3 backend.',
          isActiveColumnSupported: false,
        };
      }
      const start = Date.now();
      try {
        const res = await supabaseRestFetch('profiles?select=id&limit=1');
        const latencyMs = Date.now() - start;
        if (!res.ok) {
          return {
            connected: false,
            latencyMs,
            error: `Supabase REST returned HTTP ${res.status}`,
            isActiveColumnSupported: false,
          };
        }
        const activeProbe = await supabaseRestFetch('profiles?select=is_active&limit=1');
        return {
          connected: true,
          latencyMs,
          isActiveColumnSupported: activeProbe.ok,
        };
      } catch (err: any) {
        return {
          connected: false,
          latencyMs: Date.now() - start,
          error: err?.message || 'Supabase unreachable',
          isActiveColumnSupported: false,
        };
      }
    },

    async listUsers() {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return {
          users: [],
          isActiveColumnSupported: false,
          source: 'unavailable',
          error: 'SUPABASE_SERVICE_ROLE_KEY is required for institution-wide directory queries.',
        };
      }

      // Explicitly exclude phone_number, whatsapp_opt_in, or secrets from user management listings
      const colsWithActive =
        'id,email,full_name,role,department,batch_year,forum_name,roll_no,onboarding_completed,is_active,created_at';
      const colsBaseline =
        'id,email,full_name,role,department,batch_year,forum_name,roll_no,onboarding_completed,created_at';

      let isActiveColumnSupported = true;
      let res = await supabaseRestFetch(`profiles?select=${colsWithActive}&order=created_at.desc`);
      if (res.status === 400) {
        isActiveColumnSupported = false;
        res = await supabaseRestFetch(`profiles?select=${colsBaseline}&order=created_at.desc`);
      }

      if (!res.ok) {
        return {
          users: [],
          isActiveColumnSupported: false,
          source: 'unavailable',
          error: `Failed to fetch Supabase profiles (HTTP ${res.status})`,
        };
      }

      const rawRows = (await res.json()) as any[];
      const users: AdminUserSummary[] = rawRows.map((r) => {
        const activeFlag = isActiveColumnSupported ? r.is_active !== false : true;
        return {
          id: r.id,
          email: r.email || '',
          full_name: r.full_name || 'User',
          role: r.role,
          department: r.department || null,
          batch_year: r.batch_year || null,
          forum_name: r.forum_name || null,
          roll_no: r.roll_no || null,
          onboarding_completed: Boolean(r.onboarding_completed),
          is_active: isActiveColumnSupported ? activeFlag : undefined,
          account_status: activeFlag ? 'active' : 'inactive',
          created_at: r.created_at,
        };
      });

      return { users, isActiveColumnSupported, source: 'supabase' };
    },

    async getUserDetail(userId: string) {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return { user: null, error: 'Supabase service role unconfigured' };
      }
      const cols =
        'id,email,full_name,role,department,batch_year,forum_name,roll_no,onboarding_completed,academic_cgpa,career_objective,created_at,coding_profiles(id,platform,custom_platform_name,handle_or_url,total_solved,easy_solved,medium_solved,hard_solved,rating,verification_status,last_successful_sync_at)';
      const res = await supabaseRestFetch(
        `profiles?id=eq.${encodeURIComponent(userId)}&select=${cols}`
      );
      if (!res.ok) {
        return { user: null, error: `Profile lookup failed (HTTP ${res.status})` };
      }
      const rows = (await res.json()) as any[];
      const r = rows?.[0];
      if (!r) return { user: null };

      return {
        user: {
          id: r.id,
          email: r.email || '',
          full_name: r.full_name || 'User',
          role: r.role,
          department: r.department || null,
          batch_year: r.batch_year || null,
          forum_name: r.forum_name || null,
          roll_no: r.roll_no || null,
          onboarding_completed: Boolean(r.onboarding_completed),
          academic_cgpa: r.academic_cgpa ?? null,
          career_objective: r.career_objective || null,
          account_status: 'active',
          created_at: r.created_at,
          coding_profiles: Array.isArray(r.coding_profiles) ? r.coding_profiles : [],
        },
      };
    },

    async listApprovedUsers() {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return { entries: [], error: 'Supabase service role unconfigured' };
      }
      const res = await supabaseRestFetch(
        'approved_users?select=id,email,role,display_title,department,batch_year,forum_name,notes,created_at&order=created_at.desc'
      );
      if (!res.ok) {
        return { entries: [], error: `Approved users query failed (HTTP ${res.status})` };
      }
      const entries = (await res.json()) as ApprovedUserEntry[];
      return { entries };
    },

    async upsertApprovedUser(input) {
      const cleanEmail = input.email.trim().toLowerCase();
      // Safety: never allow modifying an existing super_admin account
      const profCheck = await supabaseRestFetch(
        `profiles?email=eq.${encodeURIComponent(cleanEmail)}&select=id,role`
      );
      if (profCheck.ok) {
        const existing = (await profCheck.json()) as Array<{ id: string; role: string }>;
        if (existing?.[0]?.role === 'super_admin' || existing?.[0]?.id === input.adminId) {
          return { ok: false, error: 'Safety Guard: Existing Super Admin account cannot be modified here.' };
        }
      }

      const upsertRes = await supabaseRestFetch('approved_users?on_conflict=email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          email: cleanEmail,
          role: input.role,
          department: input.department || null,
          batch_year: input.batch_year || null,
          forum_name: input.forum_name || null,
          notes: input.notes || null,
        }),
      });
      if (!upsertRes.ok) {
        return { ok: false, error: `Failed to upsert allowlist entry (HTTP ${upsertRes.status})` };
      }

      // Sync existing profile if user already registered
      await supabaseRestFetch(`profiles?email=eq.${encodeURIComponent(cleanEmail)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          role: input.role,
          department: input.department || undefined,
          updated_at: new Date().toISOString(),
        }),
      });

      await supabaseRestFetch('super_admin_audit_logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          admin_id: input.adminId,
          action: 'approved_users_upsert',
          target_type: 'approved_users',
          details: { email: cleanEmail, role: input.role, department: input.department || null },
        }),
      });

      return { ok: true };
    },

    async revokeApprovedUser(input) {
      const cleanEmail = input.email.trim().toLowerCase();
      const profCheck = await supabaseRestFetch(
        `profiles?email=eq.${encodeURIComponent(cleanEmail)}&select=id,role`
      );
      if (profCheck.ok) {
        const existing = (await profCheck.json()) as Array<{ id: string; role: string }>;
        if (existing?.[0]?.role === 'super_admin' || existing?.[0]?.id === input.adminId) {
          return { ok: false, error: 'Safety Guard: Cannot revoke Super Admin or active self account.' };
        }
      }

      const delRes = await supabaseRestFetch(
        `approved_users?email=eq.${encodeURIComponent(cleanEmail)}`,
        { method: 'DELETE' }
      );
      if (!delRes.ok) {
        return { ok: false, error: `Failed to revoke allowlist entry (HTTP ${delRes.status})` };
      }

      await supabaseRestFetch('super_admin_audit_logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          admin_id: input.adminId,
          action: 'approved_users_revoke',
          target_type: 'approved_users',
          details: { email: cleanEmail },
        }),
      });

      return { ok: true };
    },

    async updateUserRole(input) {
      if (input.userId === input.adminId) {
        return { ok: false, status: 400, error: 'Safety Guard: Super Admin cannot modify own role.' };
      }
      const targetRes = await supabaseRestFetch(
        `profiles?id=eq.${encodeURIComponent(input.userId)}&select=id,email,role,department`
      );
      if (!targetRes.ok) {
        return { ok: false, status: 502, error: `Profile lookup failed (HTTP ${targetRes.status})` };
      }
      const rows = (await targetRes.json()) as Array<{ id: string; email: string; role: string; department?: string }>;
      const target = rows?.[0];
      if (!target) {
        return { ok: false, status: 404, error: 'User profile not found.' };
      }
      if (target.role === 'super_admin') {
        return { ok: false, status: 403, error: 'Safety Guard: Existing Super Admin account role is locked.' };
      }

      const nextDept = input.department?.trim() || target.department || null;
      const patchRes = await supabaseRestFetch(`profiles?id=eq.${encodeURIComponent(input.userId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          role: input.role,
          department: nextDept,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!patchRes.ok) {
        return { ok: false, status: 502, error: `Role update failed (HTTP ${patchRes.status})` };
      }

      if (target.email) {
        await supabaseRestFetch('approved_users?on_conflict=email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            email: target.email.toLowerCase(),
            role: input.role,
            department: nextDept,
          }),
        });
      }

      await supabaseRestFetch('super_admin_audit_logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          admin_id: input.adminId,
          action: 'user_role_updated',
          target_type: 'profiles',
          target_id: input.userId,
          details: {
            email: target.email,
            previous_role: target.role,
            new_role: input.role,
            department: nextDept,
          },
        }),
      });

      return { ok: true };
    },

    async setUserActiveStatus(input) {
      if (input.userId === input.adminId) {
        return { ok: false, status: 400, error: 'Safety Guard: Super Admin cannot deactivate own account.' };
      }
      const probe = await supabaseRestFetch('profiles?select=id,is_active&limit=1');
      if (!probe.ok) {
        return {
          ok: false,
          status: 409,
          error:
            'Account activation toggle requires applying prepared migration supabase/migrations/20261208_super_admin_governance.sql (missing public.profiles.is_active column).',
        };
      }

      const targetRes = await supabaseRestFetch(
        `profiles?id=eq.${encodeURIComponent(input.userId)}&select=id,email,role,is_active`
      );
      if (!targetRes.ok) {
        return { ok: false, status: 502, error: `Profile lookup failed (HTTP ${targetRes.status})` };
      }
      const rows = (await targetRes.json()) as Array<{ id: string; email: string; role: string; is_active?: boolean }>;
      const target = rows?.[0];
      if (!target) return { ok: false, status: 404, error: 'User profile not found.' };
      if (target.role === 'super_admin') {
        return { ok: false, status: 403, error: 'Safety Guard: Existing Super Admin account cannot be deactivated.' };
      }

      const patchRes = await supabaseRestFetch(`profiles?id=eq.${encodeURIComponent(input.userId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          is_active: input.isActive,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!patchRes.ok) {
        return { ok: false, status: 502, error: `Status update failed (HTTP ${patchRes.status})` };
      }

      await supabaseRestFetch('super_admin_audit_logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          admin_id: input.adminId,
          action: input.isActive ? 'user_account_activated' : 'user_account_deactivated',
          target_type: 'profiles',
          target_id: input.userId,
          details: {
            email: target.email,
            is_active: input.isActive,
            reason: input.reason || null,
          },
        }),
      });

      return { ok: true };
    },

    async listCohorts() {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return { cohorts: [], error: 'Supabase service role unconfigured' };
      }
      const res = await supabaseRestFetch(
        'cohorts?select=id,name,batch_year,forum_name,department_scope,is_active,created_at&order=batch_year.desc'
      );
      if (!res.ok) {
        return { cohorts: [], error: `Cohorts query failed (HTTP ${res.status})` };
      }
      return { cohorts: (await res.json()) as CohortEntry[] };
    },

    async createCohort(input) {
      const insertRes = await supabaseRestFetch('cohorts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          name: input.name.trim(),
          batch_year: input.batch_year.trim(),
          forum_name: input.forum_name.trim(),
          department_scope: input.department_scope?.trim() || 'All',
          is_active: true,
        }),
      });
      if (!insertRes.ok) {
        return { ok: false, error: `Cohort creation failed (HTTP ${insertRes.status})` };
      }
      const rows = (await insertRes.json()) as CohortEntry[];
      const created = rows?.[0];

      await supabaseRestFetch('super_admin_audit_logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          admin_id: input.adminId,
          action: 'cohort_created',
          target_type: 'cohorts',
          target_id: created?.id || null,
          details: { name: input.name, batch_year: input.batch_year, forum_name: input.forum_name },
        }),
      });

      return { ok: true, cohort: created };
    },

    async toggleCohortStatus(input) {
      const patchRes = await supabaseRestFetch(`cohorts?id=eq.${encodeURIComponent(input.cohortId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ is_active: input.isActive }),
      });
      if (!patchRes.ok) {
        return { ok: false, error: `Cohort status update failed (HTTP ${patchRes.status})` };
      }

      await supabaseRestFetch('super_admin_audit_logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
          admin_id: input.adminId,
          action: input.isActive ? 'cohort_activated' : 'cohort_deactivated',
          target_type: 'cohorts',
          target_id: input.cohortId,
          details: { is_active: input.isActive },
        }),
      });
      return { ok: true };
    },

    async listAuditLogs(limit = 60) {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return { logs: [], error: 'Supabase service role unconfigured' };
      }
      const res = await supabaseRestFetch(
        `super_admin_audit_logs?select=id,admin_id,action,target_type,target_id,details,created_at&order=created_at.desc&limit=${Math.min(limit, 200)}`
      );
      if (!res.ok) {
        return { logs: [], error: `Audit log lookup failed (HTTP ${res.status})` };
      }
      const logs = (await res.json()) as AuditLogEntry[];
      return { logs };
    },

    async listCodingAggregates() {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
        return { rows: [], error: 'Supabase service role unconfigured' };
      }
      const res = await supabaseRestFetch(
        'coding_profiles?select=student_id,platform,total_solved,verification_status'
      );
      if (!res.ok) {
        return { rows: [], error: `Coding aggregates lookup failed (HTTP ${res.status})` };
      }
      return { rows: (await res.json()) as AdminCodingAggregate[] };
    },
  };
}

export function createAdminRouter(deps?: { store?: AdminDataStore; discoveryEngine?: DiscoveryEngine }) {
  const router = Router();
  const store = deps?.store || createSupabaseAdminStore();
  const engine = deps?.discoveryEngine || new DiscoveryEngine();

  // Strictly protect EVERY endpoint in /api/admin/* with verified Super Admin JWT
  router.use(requireSuperAdmin);

  router.get('/overview', async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [supaHealth, userResult, approvedResult, cohortsResult, codingResult, auditResult] =
        await Promise.all([
          store.checkSupabaseConnectivity(),
          store.listUsers(),
          store.listApprovedUsers(),
          store.listCohorts(),
          store.listCodingAggregates(),
          store.listAuditLogs(15),
        ]);

      const users = userResult.users;
      const roleCounts: Record<VerifiedAppRole, number> = {
        student: 0,
        faculty: 0,
        hod: 0,
        principal: 0,
        super_admin: 0,
      };
      for (const u of users) {
        if (u.role in roleCounts) {
          roleCounts[u.role]++;
        }
      }

      const registeredEmails = new Set(users.map((u) => u.email.toLowerCase()));
      const pendingApprovals = approvedResult.entries.filter(
        (a) => !registeredEmails.has(a.email.toLowerCase())
      );

      // Department coding & engagement summary using real auto_verified records
      const studentDeptMap = new Map<string, string>();
      const deptCounts = new Map<string, { studentCount: number; totalVerifiedSolved: number; verifiedCoders: number }>();

      for (const u of users) {
        if (u.role === 'student') {
          const dept = u.department || 'Unassigned';
          studentDeptMap.set(u.id, dept);
          const cur = deptCounts.get(dept) || { studentCount: 0, totalVerifiedSolved: 0, verifiedCoders: 0 };
          cur.studentCount++;
          deptCounts.set(dept, cur);
        }
      }

      const verifiedCoderSet = new Set<string>();
      let totalVerifiedSolved = 0;
      let autoVerifiedProfilesCount = 0;
      for (const cp of codingResult.rows) {
        if (cp.verification_status === 'auto_verified') {
          autoVerifiedProfilesCount++;
          verifiedCoderSet.add(cp.student_id);
          const solved = Math.max(0, Number(cp.total_solved || 0));
          totalVerifiedSolved += solved;
          const dept = studentDeptMap.get(cp.student_id) || 'Unassigned';
          const cur = deptCounts.get(dept) || { studentCount: 0, totalVerifiedSolved: 0, verifiedCoders: 0 };
          cur.totalVerifiedSolved += solved;
          deptCounts.set(dept, cur);
        }
      }
      for (const sid of verifiedCoderSet) {
        const dept = studentDeptMap.get(sid);
        if (dept && deptCounts.has(dept)) {
          deptCounts.get(dept)!.verifiedCoders++;
        }
      }

      const obs = DiscoveryEngine.getObservabilityStats();
      const schedulerStatus = JobScheduler.getStatus();

      res.json({
        generatedAt: new Date().toISOString(),
        users: {
          source: userResult.source,
          error: userResult.error || null,
          totalRegisteredUsers: users.length,
          roleCounts,
          pendingApprovalsCount: pendingApprovals.length,
          approvedAllowlistCount: approvedResult.entries.length,
          cohortsCount: cohortsResult.cohorts.length,
          isActiveColumnSupported: supaHealth.isActiveColumnSupported,
        },
        codingActivity: {
          available: !codingResult.error,
          error: codingResult.error || null,
          totalVerifiedSolved,
          verifiedCodersCount: verifiedCoderSet.size,
          autoVerifiedProfilesCount,
          departmentBreakdown: Array.from(deptCounts.entries()).map(([department, d]) => ({
            department,
            ...d,
            avgVerifiedSolved: d.studentCount > 0 ? Math.round(d.totalVerifiedSolved / d.studentCount) : 0,
          })),
        },
        opportunities: obs,
        recentAuditLogsCount: auditResult.logs.length,
        systemHealth: {
          backendStatus: 'ok',
          backendUptimeSeconds: Math.round(process.uptime()),
          supabaseConnected: supaHealth.connected,
          supabaseLatencyMs: supaHealth.latencyMs,
          supabaseError: supaHealth.error || null,
          whatsappAutomationEnabled: ENV.WHATSAPP_AUTOMATION_ENABLED,
          scheduler: schedulerStatus,
        },
        unavailableMetrics: [
          { metric: 'Daily / Monthly Active Users (DAU/MAU)', reason: 'No session activity telemetry stream is recorded in Supabase schema.' },
          { metric: 'Failed Login & Login History Events', reason: 'Per-event auth logs are managed by Supabase Auth service logs and are not persisted in local application tables.' },
        ],
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/users', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const search = String(req.query.search || '').trim().toLowerCase();
      const roleFilter = String(req.query.role || 'All').trim();
      const deptFilter = String(req.query.department || 'All').trim();
      const statusFilter = String(req.query.status || 'All').trim();

      const [userResult, approvedResult] = await Promise.all([
        store.listUsers(),
        store.listApprovedUsers(),
      ]);

      const registeredEmails = new Set(userResult.users.map((u) => u.email.toLowerCase()));
      const pendingUsers: AdminUserSummary[] = approvedResult.entries
        .filter((a) => !registeredEmails.has(a.email.toLowerCase()))
        .map((a) => ({
          id: `pending:${a.email}`,
          email: a.email,
          full_name: a.notes ? `Pending (${a.notes})` : 'Pending Signup',
          role: a.role,
          department: a.department || null,
          batch_year: a.batch_year || null,
          forum_name: a.forum_name || null,
          roll_no: null,
          onboarding_completed: false,
          account_status: 'pending_signup',
          created_at: a.created_at,
        }));

      let combined = [...userResult.users, ...pendingUsers];

      if (roleFilter !== 'All') {
        combined = combined.filter((u) => u.role === roleFilter);
      }
      if (deptFilter !== 'All') {
        const targetKey = normalizeDepartmentKey(deptFilter);
        combined = combined.filter(
          (u) => normalizeDepartmentKey(u.department) === targetKey
        );
      }
      if (statusFilter !== 'All') {
        combined = combined.filter((u) => u.account_status === statusFilter);
      }
      if (search) {
        combined = combined.filter(
          (u) =>
            u.full_name.toLowerCase().includes(search) ||
            u.email.toLowerCase().includes(search) ||
            (u.roll_no || '').toLowerCase().includes(search) ||
            (u.department || '').toLowerCase().includes(search)
        );
      }

      res.json({
        users: combined,
        isActiveColumnSupported: userResult.isActiveColumnSupported,
        source: userResult.source,
        error: userResult.error || null,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/users/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const detail = await store.getUserDetail(req.params.id);
      if (!detail.user) {
        res.status(404).json({ error: detail.error || 'User not found' });
        return;
      }
      res.json({ user: detail.user });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/approvals', async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [approvedResult, usersResult] = await Promise.all([
        store.listApprovedUsers(),
        store.listUsers(),
      ]);
      const registeredEmails = new Set(usersResult.users.map((u) => u.email.toLowerCase()));
      const entries = approvedResult.entries.map((e) => ({
        ...e,
        registered: registeredEmails.has(e.email.toLowerCase()),
      }));
      res.json({ approvals: entries, error: approvedResult.error || null });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/approvals', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { email, role, department, batch_year, forum_name, notes } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        res.status(400).json({ error: 'Valid institutional email is required.' });
        return;
      }
      if (!ASSIGNABLE_ROLES.has(role)) {
        res.status(400).json({ error: 'Role must be one of student, faculty, hod, or principal.' });
        return;
      }

      const result = await store.upsertApprovedUser({
        adminId: req.userId!,
        email: cleanEmail,
        role,
        department,
        batch_year,
        forum_name,
        notes,
      });
      if (!result.ok) {
        res.status(403).json({ error: result.error || 'Operation rejected.' });
        return;
      }
      res.json({ success: true, email: cleanEmail, role });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/approvals', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const email = String(req.body?.email || req.query.email || '').trim().toLowerCase();
      if (!email) {
        res.status(400).json({ error: 'Email is required to revoke allowlist access.' });
        return;
      }
      const result = await store.revokeApprovedUser({ adminId: req.userId!, email });
      if (!result.ok) {
        res.status(403).json({ error: result.error || 'Revocation rejected.' });
        return;
      }
      res.json({ success: true, email });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/users/:id/role', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { role, department } = req.body || {};
      if (!ASSIGNABLE_ROLES.has(role)) {
        res.status(400).json({ error: 'Assignable roles are student, faculty, hod, or principal.' });
        return;
      }
      const result = await store.updateUserRole({
        adminId: req.userId!,
        userId: req.params.id,
        role,
        department,
      });
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }
      res.json({ success: true, userId: req.params.id, role });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/users/:id/status', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { isActive, reason } = req.body || {};
      if (typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Boolean isActive flag is required.' });
        return;
      }
      const result = await store.setUserActiveStatus({
        adminId: req.userId!,
        userId: req.params.id,
        isActive,
        reason,
      });
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }
      res.json({ success: true, userId: req.params.id, isActive });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/cohorts', async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await store.listCohorts();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/cohorts', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { name, batch_year, forum_name, department_scope } = req.body || {};
      if (!name || !batch_year || !forum_name) {
        res.status(400).json({ error: 'name, batch_year, and forum_name are required.' });
        return;
      }
      const result = await store.createCohort({
        adminId: req.userId!,
        name,
        batch_year,
        forum_name,
        department_scope,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ success: true, cohort: result.cohort });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/cohorts/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { isActive } = req.body || {};
      if (typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Boolean isActive is required.' });
        return;
      }
      const result = await store.toggleCohortStatus({
        adminId: req.userId!,
        cohortId: req.params.id,
        isActive,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ success: true, cohortId: req.params.id, isActive });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/audit-logs', async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const supaLogs = await store.listAuditLogs(100);
      const localApprovals = queryAll<OpportunityApprovalRecord>(
        'SELECT * FROM opportunity_approvals ORDER BY approved_at DESC LIMIT 40'
      );
      const localRuns = queryAll<DiscoveryRunRecord>(
        'SELECT * FROM discovery_runs ORDER BY started_at DESC LIMIT 30'
      );

      res.json({
        auditLogs: supaLogs.logs,
        auditLogsError: supaLogs.error || null,
        opportunityApprovals: localApprovals,
        discoveryRuns: localRuns,
        securityCapabilities: {
          loginHistorySupported: false,
          failedLoginEventsSupported: false,
          suspiciousActivitySupported: false,
          note: 'Authentication event history (sign-ins and failed password attempts) is handled externally by Supabase Auth logs and is not persisted in local application tables.',
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/opportunities', (req: AuthenticatedRequest, res: Response) => {
    try {
      const stage = String(req.query.stage || 'All');
      const status = String(req.query.status || 'All');
      const search = String(req.query.search || '').trim();

      JobScheduler.expireStaleOpportunities();

      let sql = 'SELECT * FROM opportunities WHERE 1=1';
      const params: (string | number)[] = [];

      if (stage !== 'All') {
        sql += ' AND approval_status = ?';
        params.push(stage);
      }
      if (status !== 'All') {
        sql += ' AND event_status = ?';
        params.push(status);
      }
      if (search) {
        sql += ' AND (title LIKE ? OR company LIKE ? OR platform LIKE ?)';
        const q = `%${search}%`;
        params.push(q, q, q);
      }
      sql += ' ORDER BY updated_at DESC';

      const rows = queryAll<OpportunityRecord>(sql, params).map((o) => ({
        ...o,
        tags: typeof o.tags === 'string' ? JSON.parse(o.tags) : o.tags,
        sponsors: typeof o.sponsors === 'string' ? JSON.parse(o.sponsors) : o.sponsors,
        is_registration_url_valid: Boolean(o.is_registration_url_valid),
        is_duplicate_flagged: Boolean(o.is_duplicate_flagged),
      }));

      res.json({
        opportunities: rows,
        summary: DiscoveryEngine.getObservabilityStats(),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/discovery/run', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { sourceId } = req.body || {};
      const summary = await engine.runDiscovery(sourceId);
      res.json({
        message: 'Administrative discovery run completed',
        summary,
        observability: DiscoveryEngine.getObservabilityStats(),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/discovery/sources/:id', (req: AuthenticatedRequest, res: Response) => {
    try {
      const { enabled } = req.body || {};
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean enabled flag is required.' });
        return;
      }
      const existing = queryOne('SELECT id FROM opportunity_sources WHERE id = ?', [req.params.id]);
      if (!existing) {
        res.status(404).json({ error: 'Discovery source not found.' });
        return;
      }
      execute('UPDATE opportunity_sources SET enabled = ?, updated_at = ? WHERE id = ?', [
        enabled ? 1 : 0,
        new Date().toISOString(),
        req.params.id,
      ]);
      res.json({ success: true, sourceId: req.params.id, enabled });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/notifications', (req: AuthenticatedRequest, res: Response) => {
    try {
      const status = req.query.status ? String(req.query.status) : undefined;
      const channel = req.query.channel ? String(req.query.channel) : undefined;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 60;

      const summary = {
        inAppTotal:
          queryOne<{ count: number }>(
            "SELECT count(*) as count FROM notification_logs WHERE channel = 'in_app'"
          )?.count || 0,
        inAppDelivered:
          queryOne<{ count: number }>(
            "SELECT count(*) as count FROM notification_logs WHERE channel = 'in_app' AND delivery_status IN ('delivered', 'read')"
          )?.count || 0,
        whatsappQueued:
          queryOne<{ count: number }>(
            "SELECT count(*) as count FROM notification_logs WHERE channel = 'whatsapp' AND delivery_status = 'queued'"
          )?.count || 0,
        whatsappDelivered:
          queryOne<{ count: number }>(
            "SELECT count(*) as count FROM notification_logs WHERE channel = 'whatsapp' AND delivery_status IN ('delivered', 'read')"
          )?.count || 0,
        whatsappFailed:
          queryOne<{ count: number }>(
            "SELECT count(*) as count FROM notification_logs WHERE channel = 'whatsapp' AND delivery_status = 'failed'"
          )?.count || 0,
        whatsappAutomationEnabled: ENV.WHATSAPP_AUTOMATION_ENABLED,
      };

      const logs: NotificationLogRecord[] = NotificationService.getLogs({
        status,
        channel,
        limit: Number.isFinite(limit) ? limit : 60,
      });

      res.json({ summary, logs });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/notifications/:id/retry', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const success = await NotificationService.retryFailedNotification(req.params.id);
      res.json({
        success,
        whatsappAutomationEnabled: ENV.WHATSAPP_AUTOMATION_ENABLED,
        message: success
          ? 'Notification retried'
          : !ENV.WHATSAPP_AUTOMATION_ENABLED
          ? 'WhatsApp automation remains disabled; delivery blocked by safety flag'
          : 'Retry failed or record not eligible',
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/coding/daily-report', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const skipRemoteSync = Boolean(req.body?.skipRemoteSync);
      const summary = await NightlyCodingReportService.executeNightlyCodingReport({
        mode: 'manual_admin',
        force: true,
        skipRemoteSync,
      });

      if (typeof store.recordAuditEvent === 'function') {
        await store.recordAuditEvent({
          adminId: req.userId || 'system',
          action: 'nightly_coding_report.triggered',
          targetType: 'notifications',
          targetId: summary.reportDateIst,
          details: {
            mode: summary.mode,
            profilesRefreshed: summary.profilesRefreshed,
            facultyRecipients: summary.facultyRecipients,
            notificationsSent: summary.notificationsSent,
            totals: summary.totals,
          },
        });
      } else if (ENV.SUPABASE_URL && ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await supabaseRestFetch('super_admin_audit_logs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({
            admin_id: req.userId || null,
            action: 'nightly_coding_report.triggered',
            target_type: 'notifications',
            target_id: summary.reportDateIst,
            details: {
              mode: summary.mode,
              profilesRefreshed: summary.profilesRefreshed,
              facultyRecipients: summary.facultyRecipients,
              notificationsSent: summary.notificationsSent,
              totals: summary.totals,
            },
          }),
        }).catch(() => {});
      }

      res.json({ success: true, summary });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/system-health', async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [supa, postgresSync] = await Promise.all([
        store.checkSupabaseConnectivity(),
        SupabaseSyncService.checkSyncSchemaStatus(),
      ]);
      const obs = DiscoveryEngine.getObservabilityStats();
      const recentRuns = queryAll<DiscoveryRunRecord>(
        'SELECT * FROM discovery_runs ORDER BY started_at DESC LIMIT 20'
      );

      res.json({
        checkedAt: new Date().toISOString(),
        supabase: supa,
        postgresSync,
        backend: {
          status: 'ok',
          service: 'Elite Track Obj3 API',
          uptimeSeconds: Math.round(process.uptime()),
          whatsappAutomationEnabled: ENV.WHATSAPP_AUTOMATION_ENABLED,
        },
        scheduler: JobScheduler.getStatus(),
        sources: obs.sources,
        lastDiscoveryExecution: obs.lastDiscoveryExecution,
        lastRunStatus: obs.lastRunStatus,
        recentRuns,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
