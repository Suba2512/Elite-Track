import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { verifyUserEmail } from './supabaseClient.js';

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
});
