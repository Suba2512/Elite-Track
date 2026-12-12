import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculateStudentOverallScore, computeLeaderboard } from './leaderboardLogic.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

test('Google identity access resolves through the server-managed approved roster', () => {
  const client = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/supabaseClient.ts'), 'utf8');
  const migration = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261211_approved_google_access.sql'),
    'utf8'
  );
  assert.equal(client.includes("supabase.rpc('resolve_current_user_identity')"), true);
  assert.equal(client.includes('INSTITUTIONAL_ALLOWLIST'), false);
  assert.equal(migration.includes("NEW.raw_app_meta_data->>'provider' = 'google'"), true);
  assert.equal(migration.includes('auth_user.app_metadata'), false);
  assert.equal(migration.includes('approved_roster_access_gate'), true);
  assert.equal(migration.includes("'25205003@nec.edu.in'"), true);
  assert.equal(migration.includes("display_title = 'Dean'"), true);
  assert.equal(migration.includes("display_title = 'Elite Squad Overview'"), true);
});

test('Unauthenticated landing page offers only Google sign-in', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/components/auth/NoCtrlVLoginScene.tsx'), 'utf8');
  assert.equal(src.includes('Continue with College Google Account'), true);
  assert.equal(src.includes('Forgot password?'), false);
  assert.equal(src.includes('Institutional Email'), false);
  assert.equal(src.includes('First-time student?'), false);
});

test('New student profiles collect a department instead of silently assigning CSE', () => {
  const dataService = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/supabaseDataService.ts'), 'utf8');
  const onboarding = fs.readFileSync(path.join(REPO_ROOT, 'src/components/AuthAndOnboarding.tsx'), 'utf8');
  const onboardingScene = fs.readFileSync(path.join(REPO_ROOT, 'src/components/auth/BookOnboardingScene.tsx'), 'utf8');
  assert.equal(dataService.includes("department: ''"), true);
  assert.equal(onboarding.includes("setOnboardingError('Please select your academic department before finishing setup.')"), true);
  assert.equal(onboardingScene.includes('<option value="">Select your academic department</option>'), true);
});

test('AuthAndOnboarding removes unauthenticated Super Admin password fallback bypass', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/components/AuthAndOnboarding.tsx'), 'utf8');
  assert.equal(src.includes('Fall through to authorized super admin session'), false);
  assert.equal(src.includes("onQuickDemoLogin?.('super_admin'"), false);
});

test('App.tsx prevents localStorage session bypass and email-only admin elevation when Supabase is configured', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(src.includes("identity.email.toLowerCase() === 'smslgr2512@gmail.com'"), false);
  assert.equal(src.includes("const isAdmin = identity.role === 'super_admin';"), true);
  assert.equal(src.includes("if (!isSupabaseConfigured && import.meta.env.DEV"), true);
});

test('StudentPrimaryViews removes fake +1 solvedCount increment and static Jun-Oct trend chart', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/components/StudentPrimaryViews.tsx'), 'utf8');
  assert.equal(src.includes('p.solvedCount + 1'), false);
  assert.equal(src.includes('Steady growth from 210 in June'), false);
  assert.equal(src.includes('await syncPlatform('), true);
});

test('Migration 20261206_security_rls_hardening.sql and rollback script are valid and non-destructive', () => {
  const migrationPath = path.join(REPO_ROOT, 'supabase/migrations/20261206_security_rls_hardening.sql');
  const rollbackPath = path.join(REPO_ROOT, 'supabase/rollback_20261206_security_rls_hardening.sql');

  const sql = fs.readFileSync(migrationPath, 'utf8');
  const sqlWithoutComments = sql.replace(/--.*$/gm, '');
  const rollbackSql = fs.readFileSync(rollbackPath, 'utf8');

  // Non-destructive checks (ignoring SQL comments)
  assert.equal(/DROP\s+TABLE/i.test(sqlWithoutComments), false);
  assert.equal(/DELETE\s+FROM\s+public\.profiles/i.test(sqlWithoutComments), false);

  // Critical security primitives present
  assert.equal(sql.includes('check_student_profile_insert'), true);
  assert.equal(sql.includes('BEFORE INSERT OR UPDATE ON public.coding_profiles'), true);
  assert.equal(sql.includes('BEFORE INSERT OR UPDATE ON public.opportunity_participations'), true);
  assert.equal(sql.includes('can_access_student'), true);
  assert.equal(sql.includes('admin_manage_approved_user'), true);
  assert.equal(sql.includes('Student achievements submit'), true);
  assert.equal(sql.includes('Notifications faculty insert'), true);

  // Rollback script tears down newly added triggers/functions/policies safely
  assert.equal(rollbackSql.includes('DROP TRIGGER IF EXISTS trg_protect_student_profile_insert'), true);
  assert.equal(rollbackSql.includes('DROP FUNCTION IF EXISTS public.admin_manage_approved_user'), true);

  // Dependency-order & Phase 2.1 checks
  const lastDropPolicyIdx = rollbackSql.lastIndexOf('DROP POLICY IF EXISTS');
  const firstDropFnIdx = rollbackSql.indexOf('DROP FUNCTION IF EXISTS');
  assert.equal(lastDropPolicyIdx > 0 && firstDropFnIdx > lastDropPolicyIdx, true, 'Rollback must drop all policies before dropping functions');
  assert.equal(rollbackSql.includes('CREATE POLICY "Student achievements read"'), true);
  assert.equal(rollbackSql.includes('CREATE POLICY "Students read own academic records"'), true);

  // Phase 2.1 + 2.2 SQL column & security invariants
  assert.equal(sql.includes('NEW.total_solved := 0;'), true);
  assert.equal(sql.includes("verification_status <> 'auto_verified'"), true);
  assert.equal(sql.includes('NEW.batch_year IS DISTINCT FROM OLD.batch_year') || sql.includes("COALESCE(NEW.batch_year, '')"), true);
  assert.equal(sql.includes('NEW.forum_name IS DISTINCT FROM OLD.forum_name') || sql.includes("COALESCE(NEW.forum_name, '')"), true);
  assert.equal(sql.includes('ON public.daily_activity FOR SELECT TO authenticated\n  USING (public.can_access_student(student_id))') || sql.includes('ON public.daily_activity FOR SELECT TO authenticated\r\n  USING (public.can_access_student(student_id))'), true);
  assert.equal(sql.includes('DROP POLICY IF EXISTS "Users read own notifications"'), true);
  assert.equal(sql.includes('NEW.email_confirmed_at IS NOT NULL'), true);

  // Critical A: Canonical column alignment (no last_synced_at, announcements.created_by, report_exports.requested_by)
  assert.equal(sqlWithoutComments.includes('last_synced_at'), false);
  assert.equal(sql.includes('last_attempted_sync_at'), true);
  assert.equal(sql.includes('last_successful_sync_at'), true);
  assert.equal(sqlWithoutComments.includes('created_by'), false);
  assert.equal(sql.includes('author_id = auth.uid()'), true);
  assert.equal(sqlWithoutComments.includes('requested_by'), false);
  assert.equal(sql.includes('exported_by = auth.uid()'), true);

  // Critical B: Email spoofing prevention strictly inside check_student_profile_insert
  const insertFnStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.check_student_profile_insert()');
  const insertFnEnd = sql.indexOf('CREATE OR REPLACE FUNCTION public.check_student_profile_update()');
  const insertFnSql = sql.slice(insertFnStart, insertFnEnd);
  assert.equal(insertFnSql.includes('SELECT email, (email_confirmed_at IS NOT NULL)'), true);
  assert.equal(insertFnSql.includes('WHERE LOWER(email) = LOWER(TRIM(v_auth_email));'), true);
  assert.equal(insertFnSql.includes('WHERE LOWER(email) = LOWER(TRIM(NEW.email));'), false);
  assert.equal(insertFnSql.includes('NEW.id IS DISTINCT FROM auth.uid()'), true);

  // Medium D/E/G/H: Command dept isolation, participation ownership, profile normalization, HOD notification scoping
  assert.equal(sql.includes('OR target_department IS NULL'), false);
  assert.equal(sql.includes('NEW.student_id IS DISTINCT FROM OLD.student_id'), true);
  assert.equal(sql.includes('Participations student update'), true);
  assert.equal(sql.includes('public.is_hod() AND public.can_access_student(recipient_id)'), true);
  assert.equal(sql.includes('NULLIF(UPPER(TRIM(COALESCE(NEW.roll_no'), true);

  // Rollback I: preserves get_auth_department(), restores batch_year/forum_name handle_new_auth_user & participation policies
  assert.equal(rollbackSql.includes('DROP FUNCTION IF EXISTS public.get_auth_department'), false);
  assert.equal(rollbackSql.includes('CREATE OR REPLACE FUNCTION public.get_auth_department()'), true);
  assert.equal(rollbackSql.includes('v_approved.batch_year'), true);
  assert.equal(rollbackSql.includes('CREATE POLICY "Participations student update"'), true);
  assert.equal(rollbackSql.includes('NON-REVERSIBLE DATA NOTE'), true);
});

test('Leaderboard excludes self-reported and pending-verification coding metrics from rankings and scores', () => {
  const verifiedStudent = {
    id: 'stu-verified',
    name: 'Verified Coder',
    rollNo: '22CS01',
    department: 'Computer Science & Engineering',
    streakDays: 2,
    weeklyCurrentSolved: 5,
    totalSolved: 100,
    platforms: [
      {
        id: 'p1',
        platform: 'LeetCode',
        handle: 'ver',
        url: '',
        solvedCount: 100,
        easySolved: 50,
        mediumSolved: 30,
        hardSolved: 20,
        verificationType: 'Auto-verified' as const,
        secondaryLabel: 'Rank',
        secondaryValue: '1000',
        lastSynced: 'now',
        syncStatus: 'synced' as const,
      },
    ],
  };

  const fabricatorStudent = {
    id: 'stu-fake',
    name: 'Metric Fabricator',
    rollNo: '22CS02',
    department: 'Computer Science & Engineering',
    streakDays: 0,
    weeklyCurrentSolved: 0,
    totalSolved: 9999,
    problemsEasy: 5000,
    problemsMedium: 3000,
    problemsHard: 1999,
    platforms: [
      {
        id: 'p2',
        platform: 'LeetCode',
        handle: 'fake',
        url: '',
        solvedCount: 9999,
        easySolved: 5000,
        mediumSolved: 3000,
        hardSolved: 1999,
        verificationType: 'Self-reported' as const,
        secondaryLabel: 'Rank',
        secondaryValue: '1',
        lastSynced: 'never',
        syncStatus: 'pending' as const,
      },
      {
        id: 'p3',
        platform: 'Codeforces',
        handle: 'fake_cf',
        url: '',
        solvedCount: 500,
        rating: 2900,
        verificationType: 'Pending verification' as const,
        secondaryLabel: 'Rating',
        secondaryValue: '2900',
        lastSynced: 'never',
        syncStatus: 'pending' as const,
      },
    ],
  };

  assert.equal(calculateStudentOverallScore(fabricatorStudent as any), 0);
  const ranked = computeLeaderboard([fabricatorStudent, verifiedStudent] as any, { dimension: 'overall' });
  assert.equal(ranked[0].student.id, 'stu-verified');
  assert.equal(ranked[1].student.id, 'stu-fake');
  assert.equal(ranked[1].overallScore, 0);
  assert.equal(ranked[1].lcTotal, 0);
  assert.equal(ranked[1].totalSolved, 0);
});

test('Client Supabase persistence never writes fabricated metrics and skips identity overwrite post-onboarding', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/supabaseDataService.ts'), 'utf8');
  assert.equal(src.includes("plat.verificationType === 'Auto-verified' ? 'auto_verified'"), false);
  assert.equal(src.includes('mutableProfileFields'), true);
  assert.equal(src.includes('existingProfile.onboarding_completed'), true);
  assert.equal(src.includes('PROFILE_LOOKUP_TIMEOUT'), false);
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('PROFILE_LOOKUP_TIMEOUT'), true);
});

test('Role separation: App.tsx mounts SuperAdminWorkspace for super_admin and PrincipalWorkspace strictly for principal', () => {
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes("role === 'super_admin'") && appSrc.includes('<SuperAdminWorkspace'), true);
  assert.equal(appSrc.includes("role === 'principal'") && appSrc.includes('<PrincipalWorkspace'), true);
  assert.equal(appSrc.includes("role === 'principal' || role === 'super_admin'"), false);

  const principalSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/PrincipalWorkspace.tsx'), 'utf8');
  assert.equal(principalSrc.includes('super_admin'), false);

  const superAdminSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/SuperAdminWorkspace.tsx'), 'utf8');
  assert.equal(superAdminSrc.includes('WhatsApp Delivered'), true);
  assert.equal(superAdminSrc.includes('17/17 WhatsApp Linked'), false);
  assert.equal(superAdminSrc.includes("'WhatsApp Delivered': 16"), false);
  assert.equal(superAdminSrc.includes('api.adminGetOverview'), true);
});

test('Frontend fetchAllStudents avoids unnecessary personal email and phone PII exposure', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/supabaseDataService.ts'), 'utf8');
  const fnStart = src.indexOf('export async function fetchAllStudents(');
  const fnEnd = src.indexOf('export async function fetchStudentMentorContact', fnStart);
  const fetchAllStudentsSrc = src
    .slice(fnStart, fnEnd)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

  assert.equal(fetchAllStudentsSrc.includes("select('*, coding_profiles(*)')"), false);
  assert.equal(fetchAllStudentsSrc.includes('phone_number'), false);
  assert.equal(fetchAllStudentsSrc.includes('whatsapp_opt_in'), false);
  assert.equal(fetchAllStudentsSrc.includes('id, full_name, roll_no, department'), true);
});

test('Migration 20261208_super_admin_governance.sql and rollback are non-destructive and protect super_admin', () => {
  const migPath = path.join(REPO_ROOT, 'supabase/migrations/20261208_super_admin_governance.sql');
  const rbPath = path.join(REPO_ROOT, 'supabase/rollback_20261208_super_admin_governance.sql');
  const migSql = fs.readFileSync(migPath, 'utf8');
  const rbSql = fs.readFileSync(rbPath, 'utf8');
  const migCode = migSql.replace(/--.*$/gm, '');

  assert.equal(/DROP\s+TABLE/i.test(migCode), false);
  assert.equal(migSql.includes('ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE'), true);
  assert.equal(migSql.includes("OLD.role = 'super_admin'"), true);
  assert.equal(migSql.includes('admin_set_account_active'), true);
  assert.equal(rbSql.includes('DROP FUNCTION IF EXISTS public.admin_set_account_active'), true);
  assert.equal(rbSql.includes('DROP COLUMN IF EXISTS is_active'), true);
});

test('Step 2 cleanup: legacy AdminViews.tsx removed, Faculty uses on-demand contact lookup, Student totals exclude self-reported stats', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/components/AdminViews.tsx')), false);

  const mentorSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/MentorWorkspace.tsx'), 'utf8');
  assert.equal(mentorSrc.includes('fetchStudentMentorContact'), true);

  const studentSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/StudentPrimaryViews.tsx'), 'utf8');
  assert.equal(
    studentSrc.includes("student.platforms.filter((p) => p.verificationType === 'Auto-verified')"),
    true
  );
  assert.equal(
    studentSrc.includes("nextPlatforms.filter((p) => p.verificationType === 'Auto-verified')"),
    true
  );
});

test('Step 3 cleanup: HOD scopes leaderboard & directives to own department, Principal uses clean non-PII roster', () => {
  const hodSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/HodWorkspace.tsx'), 'utf8');
  assert.equal(hodSrc.includes('students={branchStudents}'), true);
  assert.equal(hodSrc.includes('normalizeDept(c.targetDepartment) === targetDeptNorm'), true);

  const principalSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/PrincipalWorkspace.tsx'), 'utf8');
  assert.equal(principalSrc.includes('{s.email}'), false);
  assert.equal(principalSrc.includes('Kalidasa Murugavel'), false);
});

test('Migration 20261208_obj3_postgres_sync.sql and rollback are non-destructive and complete', () => {
  const migPath = path.join(REPO_ROOT, 'supabase/migrations/20261208_obj3_postgres_sync.sql');
  const rbPath = path.join(REPO_ROOT, 'supabase/rollback_20261208_obj3_postgres_sync.sql');
  const migSql = fs.readFileSync(migPath, 'utf8');
  const rbSql = fs.readFileSync(rbPath, 'utf8');
  const migCode = migSql.replace(/--.*$/gm, '');

  assert.equal(/DROP\s+TABLE/i.test(migCode), false);
  assert.equal(migSql.includes('idx_opportunities_external_key'), true);
  assert.equal(migSql.includes('CREATE TABLE IF NOT EXISTS public.discovery_sources'), true);
  assert.equal(migSql.includes('CREATE TABLE IF NOT EXISTS public.discovery_runs'), true);
  assert.equal(migSql.includes('CREATE TABLE IF NOT EXISTS public.obj3_notification_logs'), true);
  assert.equal(rbSql.includes('DROP TABLE IF EXISTS public.obj3_notification_logs'), true);
  assert.equal(rbSql.includes('DROP COLUMN IF EXISTS external_key'), true);
});

test('Step 5 & 6: Unsupported/unavailable discovery sources default disabled and App.tsx lazy-loads role workspaces', () => {
  const seedSrc = fs.readFileSync(path.join(REPO_ROOT, 'Obj3/src/db/seed.ts'), 'utf8');
  assert.equal(seedSrc.includes("integration_status: 'Unsupported'"), true);
  assert.equal(seedSrc.includes("integration_status: 'Temporarily unavailable'"), true);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('const SuperAdminWorkspace = lazy('), true);
  assert.equal(appSrc.includes('const PrincipalWorkspace = lazy('), true);
  assert.equal(appSrc.includes('const MentorWorkspace = lazy('), true);
  assert.equal(appSrc.includes('const HodWorkspace = lazy('), true);
});

test('Quality & UX upgrades: dynamic Excel weekly data, live HOD faculty lookup, heatmap badge, read persistence, and role-specific tour', () => {
  const exporterSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/excelExporter.ts'), 'utf8');
  assert.equal(exporterSrc.includes("['Monday', 6"), false);
  assert.equal(exporterSrc.includes('dailySubmissions'), true);
  assert.equal(exporterSrc.includes("'No Recorded Sync'"), true);

  const hodSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/HodWorkspace.tsx'), 'utf8');
  assert.equal(hodSrc.includes('fetchDepartmentFaculty(department)'), true);
  assert.equal(hodSrc.includes('Placement Cell Lead Mentor'), false);

  const heatmapSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/common/CodingActivityHeatmap.tsx'), 'utf8');
  assert.equal(heatmapSrc.includes('Live Calendar Sync'), true);
  assert.equal(heatmapSrc.includes('No Daily Data Yet'), true);
  assert.equal(heatmapSrc.includes('Estimated Offline Pattern'), false);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('markAllNotificationsReadInDb(loadedUserIdRef.current)'), true);
  assert.equal(appSrc.includes('<RoleGuidedTour'), true);

  const tourSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/common/RoleGuidedTour.tsx'), 'utf8');
  assert.equal(tourSrc.includes('Quick Start for Students'), true);
  assert.equal(tourSrc.includes('Quick Guide for Faculty Mentors'), true);
  assert.equal(tourSrc.includes('Quick Guide for Department HODs'), true);
  assert.equal(tourSrc.includes('Quick Guide for the Principal'), true);
  assert.equal(tourSrc.includes('Quick Guide for Super Admin'), true);
  assert.equal(tourSrc.includes('Daily 10:00 PM Report in Your Bell'), true);
  assert.equal(tourSrc.includes('Sparkles'), false);
});

test('Assessments permission split: Faculty only writes, HOD sees all departments read-only alongside Principal, SQL migration non-destructive', () => {
  const suiteSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/components/assessments/AssessmentManagementSuite.tsx'),
    'utf8'
  );
  assert.equal(suiteSrc.includes("const canManageAssessments = userRole === 'faculty';"), true);
  assert.equal(suiteSrc.includes('Read-Only Oversight · Managed by Faculty'), true);
  assert.equal(suiteSrc.includes('fetchOverallLeaderboardRpc'), true);

  const hodSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/HodWorkspace.tsx'), 'utf8');
  // In HOD Assessments tab, departmentScope lock is removed so HODs can inspect all departments
  const assessBlock = hodSrc.slice(hodSrc.indexOf("activeTab === 'assessments'"));
  assert.equal(assessBlock.includes('departmentScope={department}'), false);

  const migSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261210_assessments_faculty_only_writes.sql'),
    'utf8'
  );
  const rbSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/rollback_20261210_assessments_faculty_only_writes.sql'),
    'utf8'
  );
  assert.equal(/DROP\s+TABLE/i.test(migSql.replace(/--.*$/gm, '')), false);
  assert.equal(migSql.includes("public.get_auth_role() IN ('faculty', 'super_admin')"), true);
  assert.equal(migSql.includes("IF v_role NOT IN ('faculty', 'super_admin') THEN"), true);
  assert.equal(rbSql.includes('Staff manage assessments'), true);
});

test('Ganesh Sir Elite Squad Overview, Dean clean display, and universal profile edit persistence work cleanly', () => {
  const supaClientSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/supabaseClient.ts'), 'utf8');
  assert.equal(supaClientSrc.includes("'ganesh@uniqshift.com'"), false);
  assert.equal(supaClientSrc.includes("'deanrd@nec.edu.in'"), false);

  const hodSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/workspaces/HodWorkspace.tsx'), 'utf8');
  assert.equal(hodSrc.includes("'Elite Squad Overview'"), true);
  assert.equal(hodSrc.includes('const branchStudents = isGeneralOversight'), true);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('updateOwnProfileDisplay(loadedUserIdRef.current'), true);
  assert.equal(appSrc.includes('readOnly={isSystemDesignationLocked}'), true);

  const migSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261211_approved_google_access.sql'),
    'utf8'
  );
  const rbSql = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/rollback_20261210_ganesh_placement_oversight.sql'),
    'utf8'
  );
  assert.equal(migSql.includes("'ganesh@uniqshift.com'"), true);
  assert.equal(migSql.includes("display_title = 'Elite Squad Overview'"), true);
  assert.equal(migSql.includes("role = 'principal'"), true);
  assert.equal(migSql.includes("display_title = 'Dean'"), true);
  assert.equal(rbSql.includes("DELETE FROM public.approved_users WHERE LOWER(email) = 'ganesh@uniqshift.com';"), true);
});

test('Avatar and coding-profile link-date migration keeps writes owner-scoped and preserves existing data', () => {
  const migration = fs.readFileSync(
    path.join(REPO_ROOT, 'supabase/migrations/20261211_profile_avatars_and_link_dates.sql'),
    'utf8'
  );
  const migrationCode = migration.replace(/--.*$/gm, '');
  assert.equal(/DROP\s+TABLE/i.test(migrationCode), false);
  assert.equal(migration.includes('COALESCE(created_at, NOW())'), true);
  assert.equal(migration.includes('BEFORE INSERT OR UPDATE OF handle_or_url'), true);
  assert.equal(migration.includes('Profile link date is controlled by the database'), true);
  assert.equal(migration.includes("'user-avatars'"), true);
  assert.equal(migration.includes("(storage.foldername(name))[1] = auth.uid()::TEXT"), true);
  assert.equal(migration.includes('file_size_limit'), true);
});

test('Production seed and contest safeguards reject demo records', () => {
  const seedSrc = fs.readFileSync(path.join(REPO_ROOT, 'Obj3/src/db/seed.ts'), 'utf8');
  assert.equal(seedSrc.includes('includeDemoData'), true);
  assert.equal(seedSrc.includes('includeDemoData !== false'), true);

  const serverSrc = fs.readFileSync(path.join(REPO_ROOT, 'Obj3/src/server.ts'), 'utf8');
  assert.equal(serverSrc.includes("runSeeds({ includeDemoData: false })"), true);

  const contestSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/contestSyncService.ts'), 'utf8');
  assert.equal(contestSrc.includes('export function generateRecurringContests'), false);
  assert.equal(contestSrc.includes('Never synthesize recurring contests'), true);
  assert.equal(contestSrc.includes('return []'), true);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('isAdminSession && import.meta.env.DEV'), true);
  assert.equal(appSrc.includes("if (import.meta.env.PROD)"), true);
});

test('Production deployment has CSP, TLS, internal backend exposure, and backup tooling', () => {
  const nginxSrc = fs.readFileSync(path.join(REPO_ROOT, 'nginx/default.conf'), 'utf8');
  assert.equal(nginxSrc.includes("listen 443 ssl"), true);
  assert.equal(nginxSrc.includes("Strict-Transport-Security"), true);
  assert.equal(nginxSrc.includes("Content-Security-Policy"), true);

  const composeSrc = fs.readFileSync(path.join(REPO_ROOT, 'docker-compose.yml'), 'utf8');
  assert.equal(composeSrc.includes('expose:'), true);
  assert.equal(composeSrc.includes('- "5000:5000"'), false);
  assert.equal(composeSrc.includes('./nginx/certs:/etc/nginx/certs:ro'), true);

  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'scripts/backup-sqlite.ps1')), true);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'scripts/generate-self-signed-tls.ps1')), true);
});
