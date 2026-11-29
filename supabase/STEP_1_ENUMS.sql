-- ============================================================================
-- STEP 1: ADD ENUM VALUES
-- Paste this into Supabase SQL Editor and click "Run"
-- Target: https://supabase.com/dashboard/project/vgxrznebpoayrhsdmkup/sql/new
-- ============================================================================

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'hod';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'principal';
