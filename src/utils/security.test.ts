import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { verifyUserEmail } from './supabaseClient.js';
import { calculateStudentOverallScore, computeLeaderboard } from './leaderboardLogic.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

test('verifyUserEmail never trusts caller-supplied privileged role', async () => {
  const res = await verifyUserEmail('student123@nec.edu.in');
  assert.equal(res.role, 'student');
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

  // Phase 2.1 SQL invariants
  assert.equal(sql.includes('NEW.total_solved := 0;'), true);
  assert.equal(sql.includes("verification_status <> 'auto_verified'"), true);
  assert.equal(sql.includes('NEW.batch_year IS DISTINCT FROM OLD.batch_year'), true);
  assert.equal(sql.includes('NEW.forum_name IS DISTINCT FROM OLD.forum_name'), true);
  assert.equal(sql.includes('ON public.daily_activity FOR SELECT TO authenticated\n  USING (public.can_access_student(student_id))') || sql.includes('ON public.daily_activity FOR SELECT TO authenticated\r\n  USING (public.can_access_student(student_id))'), true);
  assert.equal(sql.includes('DROP POLICY IF EXISTS "Users read own notifications"'), true);
  assert.equal(sql.includes('NEW.email_confirmed_at IS NOT NULL'), true);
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

test('Client Supabase persistence never writes fabricated metrics or auto_verified directly', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/utils/supabaseDataService.ts'), 'utf8');
  assert.equal(src.includes("plat.verificationType === 'Auto-verified' ? 'auto_verified'"), false);
  assert.equal(src.includes('PROFILE_LOOKUP_TIMEOUT'), false);
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('PROFILE_LOOKUP_TIMEOUT'), true);
});
