import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OBJ3_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(OBJ3_ROOT, '..');

// Load .env from repo root and Obj3 cleanly regardless of working directory
dotenv.config({ path: path.resolve(REPO_ROOT, '.env') });
dotenv.config({ path: path.resolve(OBJ3_ROOT, '.env') });

function parseAllowedOrigins(raw: string | undefined, appUrl: string): string[] {
  const defaults = [appUrl, 'http://localhost:3000', 'http://127.0.0.1:3000'];
  if (!raw || !raw.trim()) {
    return Array.from(new Set(defaults.map((o) => o.trim().replace(/\/+$/, ''))));
  }
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter((s) => s && s !== '*')
    )
  );
}

const appUrl = (process.env.APP_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');

export const ENV = {
  PORT: parseInt(process.env.PORT || '5000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_PATH: process.env.DATABASE_PATH || path.resolve(OBJ3_ROOT, 'data', 'elitetrack.db'),
  APP_URL: appUrl,
  BACKEND_URL: process.env.BACKEND_URL || 'http://localhost:5000',
  ALLOWED_ORIGINS: parseAllowedOrigins(process.env.ALLOWED_ORIGINS, appUrl),
  TIMEZONE: process.env.TIMEZONE || 'Asia/Kolkata',

  // Supabase Auth & Database Verification (server-side only)
  SUPABASE_URL: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  SUPABASE_ANON_KEY: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
  SUPABASE_SERVICE_ROLE_KEY: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  SUPABASE_JWT_SECRET: (process.env.SUPABASE_JWT_SECRET || '').trim(),

  // Optional Gemini Vision key for reading leaderboard screenshots (server-side only)
  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || '').trim(),

  // Discovery schedules
  DISCOVERY_INTERVAL_HACKATHONS_MINUTES: parseInt(process.env.DISCOVERY_INTERVAL_HACKATHONS_MINUTES || '360', 10),
  DISCOVERY_INTERVAL_CONTESTS_MINUTES: parseInt(process.env.DISCOVERY_INTERVAL_CONTESTS_MINUTES || '120', 10),
  VERIFICATION_INTERVAL_MINUTES: parseInt(process.env.VERIFICATION_INTERVAL_MINUTES || '720', 10),
  REMINDERS_INTERVAL_MINUTES: parseInt(process.env.REMINDERS_INTERVAL_MINUTES || '60', 10),

  // Meta WhatsApp Business Cloud API
  // Automated sending stays strictly OFF until explicit approval & template verification
  WHATSAPP_AUTOMATION_ENABLED: process.env.WHATSAPP_AUTOMATION_ENABLED === 'true',
  WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN || '',
  WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  WHATSAPP_BUSINESS_ACCOUNT_ID: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
  WHATSAPP_VERIFY_TOKEN: process.env.WHATSAPP_VERIFY_TOKEN || 'elite_track_secure_webhook_verify_token_2026',
  WHATSAPP_APP_SECRET: process.env.WHATSAPP_APP_SECRET || '',

  // Mentor config
  MENTOR_DEFAULT_ID: process.env.MENTOR_DEFAULT_ID || 'mentor-ganesh',
  MENTOR_NAME: process.env.MENTOR_NAME || 'Placement Cell',
};
