/**
 * Elite Track Supabase Client Configuration & Secure Identity Engine
 * Complies with PRODUCTION_READINESS_AUDIT.md (SEC-01, SEC-02, SEC-03, SEC-04)
 */

import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { UserRole } from '../types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('your-project-id')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Institutional Pre-Registered Allowlist
 */
export interface ApprovedUserRecord {
  email: string;
  role: UserRole;
  name: string;
  department: string;
}

export const INSTITUTIONAL_ALLOWLIST: ApprovedUserRecord[] = [
  {
    email: 'smslgr2512@gmail.com',
    role: 'super_admin',
    name: 'Suba',
    department: 'Administration',
  },
  {
    email: 'principal@nec.edu.in',
    role: 'principal',
    name: 'Dr. K. Kalidasa Murugavel',
    department: 'Administration',
  },
  {
    email: 'deanrd@nec.edu.in',
    role: 'faculty',
    name: 'Dr. Shenbagavalli',
    department: 'Research & Development',
  },
  {
    email: 'hodcse@nec.edu.in',
    role: 'hod',
    name: 'Dr. V. Gomathi',
    department: 'Computer Science & Engineering',
  },
  {
    email: 'hodai@nec.edu.in',
    role: 'hod',
    name: 'Dr. L. Jerart Julus',
    department: 'Artificial Intelligence & Data Science',
  },
  {
    email: 'hodit@nec.edu.in',
    role: 'hod',
    name: 'Dr. D. Manimegalai',
    department: 'Information Technology',
  },
  {
    email: 'bsp@nec.edu.in',
    role: 'faculty',
    name: 'Dr. B. Shanmuga Priya',
    department: 'Information Technology',
  },
  {
    email: 'ganesh@uniqshift.com',
    role: 'faculty',
    name: 'Prof. Ganesh',
    department: 'Placement Cell',
  },
  {
    email: 'anithait@nec.edu.in',
    role: 'faculty',
    name: 'Prof. Anitha',
    department: 'Information Technology',
  },
  {
    email: 'rampriya-aids@nec.edu.in',
    role: 'faculty',
    name: 'Prof. Rampriya',
    department: 'Artificial Intelligence & Data Science',
  },
  {
    email: 'naskat@nec.edu.in',
    role: 'faculty',
    name: 'Dr. J. Naskath',
    department: 'Artificial Intelligence & Data Science',
  },
];

/**
 * Sign in using Supabase Google OAuth
 */
export async function signInWithGoogle() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}`,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Real email and password authentication
 */
export async function signInWithPasswordAuth(email: string, pass: string) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password: pass,
  });

  if (error) throw error;
  return data;
}

/**
 * Request password recovery email with institutional redirect
 */
export async function requestPasswordReset(email: string) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const redirectUrl = `${window.location.origin}/?reset=true`;
  const { data, error } = await supabase.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo: redirectUrl }
  );

  if (error) throw error;
  return data;
}

/**
 * Updates password for an authenticated or recovery-linked session
 */
export async function updateUserPassword(newPass: string) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const { data, error } = await supabase.auth.updateUser({
    password: newPass,
  });

  if (error) throw error;
  return data;
}

/**
 * Resolves verified institutional role from Supabase database or institutional allowlist
 */
export async function resolveUserIdentity(user: User): Promise<{
  role: UserRole;
  fullName: string;
  department: string;
  onboardingCompleted: boolean;
}> {
  const cleanEmail = (user.email || '').trim().toLowerCase();

  // 1. Check database profile first
  if (supabase) {
    try {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('role, full_name, department, onboarding_completed')
        .eq('id', user.id)
        .maybeSingle();

      if (!error && profile && profile.role) {
        return {
          role: profile.role as UserRole,
          fullName: profile.full_name || cleanEmail.split('@')[0],
          department: profile.department || 'Computer Science & Engineering',
          onboardingCompleted: profile.onboarding_completed ?? false,
        };
      }
    } catch (err) {
      console.warn('[resolveUserIdentity] Error querying profiles:', err);
    }
  }

  // 2. Check institutional allowlist
  const allowlisted = INSTITUTIONAL_ALLOWLIST.find(
    (u) => u.email.toLowerCase() === cleanEmail
  );

  if (allowlisted) {
    return {
      role: allowlisted.role,
      fullName: allowlisted.name,
      department: allowlisted.department,
      onboardingCompleted: true,
    };
  }

  // 3. Default for all other verified college student Google/Email accounts
  const rawName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    cleanEmail.split('@')[0];
  const formattedName =
    rawName.charAt(0).toUpperCase() + rawName.slice(1);

  return {
    role: 'student',
    fullName: formattedName,
    department: 'Computer Science & Engineering',
    onboardingCompleted: false,
  };
}

/**
 * Validates email format
 */
export function isValidCollegeEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return trimmed.includes('@') && trimmed.includes('.');
}
