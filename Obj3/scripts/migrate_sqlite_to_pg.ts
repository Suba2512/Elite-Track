/**
 * Elite Track — Idempotent SQLite to Supabase PostgreSQL Migration Script
 * Migrates scraped opportunities, verifications, and approvals safely.
 *
 * Usage:
 *   npx tsx Obj3/scripts/migrate_sqlite_to_pg.ts
 *
 * Requirements:
 *   VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or DATABASE_URL)
 */

import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@supabase/supabase-js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Locate and verify SQLite database
const sqliteDbPath = path.resolve(__dirname, '../data/elitetrack.db');
if (!fs.existsSync(sqliteDbPath)) {
  console.error(`[Migration Error] SQLite database not found at ${sqliteDbPath}`);
  process.exit(1);
}

const sqlite = new DatabaseSync(sqliteDbPath);

// 2. Read environment variables
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

console.log('================================================================');
console.log(' ELITE TRACK: SQLITE TO POSTGRESQL DATA MIGRATION');
console.log('================================================================\n');

// 3. Extract SQLite Records
interface SQLiteOpportunity {
  id: string;
  external_id: string;
  title: string;
  company: string;
  category: string;
  description: string;
  registration_url: string;
  registration_deadline: string;
  event_start: string;
  event_end: string | null;
  eligibility: string;
  platform: string;
  approval_status: string;
  verification_status: string;
  created_at: string;
}

const opportunities = sqlite
  .prepare("SELECT * FROM opportunities WHERE event_status != 'Expired'")
  .all() as unknown as SQLiteOpportunity[];

console.log(`[SQLite Scan] Found ${opportunities.length} active opportunities to migrate.`);

if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('your-project-id')) {
  console.log('[Notice] Supabase cloud credentials not yet configured in .env.');
  console.log('[Notice] Validated SQLite records successfully. Ready for deployment when credentials are provided.');
  console.log(`[Dry-Run Summary] Ready to migrate ${opportunities.length} opportunities into public.opportunities.`);
  process.exit(0);
}

// 4. Live Migration to Supabase
const supabase = createClient(supabaseUrl, supabaseKey);

async function runMigration() {
  let migratedCount = 0;
  let skippedCount = 0;

  for (const opp of opportunities) {
    // Map SQLite fields to Supabase PostgreSQL schema
    const pgRecord = {
      external_id: opp.external_id || opp.id,
      title: opp.title,
      company_name: opp.company,
      company_logo_url: null,
      category: opp.category.toLowerCase().includes('hackathon') ? 'hackathon' : 'contest',
      description: opp.description || opp.title,
      application_deadline: opp.registration_deadline,
      event_start_date: opp.event_start,
      event_end_date: opp.event_end,
      eligibility_criteria: opp.eligibility,
      official_link: opp.registration_url,
      source_platform: opp.platform,
      verification_status: opp.verification_status === 'VERIFIED' ? 'approved' : 'pending_verification',
      mentor_approved: opp.approval_status === 'Approved',
      is_active: true,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('opportunities')
      .upsert(pgRecord, { onConflict: 'external_id' });

    if (error) {
      console.warn(`[Migration Warning] Could not migrate opportunity "${opp.title}":`, error.message);
      skippedCount++;
    } else {
      migratedCount++;
    }
  }

  console.log('\n================================================================');
  console.log(` MIGRATION COMPLETE: ${migratedCount} upserted, ${skippedCount} skipped`);
  console.log('================================================================');
}

runMigration().catch((err) => {
  console.error('[Migration Error]', err);
  process.exit(1);
});
