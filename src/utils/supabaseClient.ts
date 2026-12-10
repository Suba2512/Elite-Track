/**
 * Elite Track Supabase Client Configuration & Secure Identity Engine
 * Complies with PRODUCTION_READINESS_AUDIT.md (SEC-01, SEC-02, SEC-03, SEC-04)
 */

import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { UserRole } from '../types';

const supabaseUrl =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_URL) ||
  '';
const supabaseAnonKey =
  (typeof import.meta !== 'undefined' &&
    (import.meta.env?.VITE_SUPABASE_ANON_KEY ||
      import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY)) ||
  (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_ANON_KEY) ||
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
  department: string;
  designation?: string;
}

export const INSTITUTIONAL_ALLOWLIST: ApprovedUserRecord[] = [
  {
    email: 'smslgr2512@gmail.com',
    role: 'super_admin',
    department: 'Administration',
    designation: 'Root Super Admin',
  },
  {
    email: 'principal@nec.edu.in',
    role: 'principal',
    department: 'Administration',
    designation: 'Principal',
  },
  {
    email: 'deanrd@nec.edu.in',
    role: 'faculty',
    department: '',
    designation: 'Dean',
  },
  {
    email: 'hodcse@nec.edu.in',
    role: 'hod',
    department: 'Computer Science & Engineering',
    designation: 'HOD - Computer Science & Engineering',
  },
  {
    email: 'hodai@nec.edu.in',
    role: 'hod',
    department: 'Artificial Intelligence & Data Science',
    designation: 'HOD - Artificial Intelligence & Data Science',
  },
  {
    email: 'hodit@nec.edu.in',
    role: 'hod',
    department: 'Information Technology',
    designation: 'HOD - Information Technology',
  },
  {
    email: 'bsp@nec.edu.in',
    role: 'faculty',
    department: 'Computer Science & Engineering',
    designation: 'Faculty - Computer Science & Engineering',
  },
  {
    email: 'anithait@nec.edu.in',
    role: 'faculty',
    department: 'Information Technology',
    designation: 'Faculty - Information Technology',
  },
  {
    email: 'rampriya-aids@nec.edu.in',
    role: 'faculty',
    department: 'Artificial Intelligence & Data Science',
    designation: 'Faculty - Artificial Intelligence & Data Science',
  },
  {
    email: 'naskat@nec.edu.in',
    role: 'faculty',
    department: 'Artificial Intelligence & Data Science',
    designation: 'Faculty - Artificial Intelligence & Data Science',
  },
  {
    email: 'ganesh@uniqshift.com',
    role: 'hod',
    department: 'Elite Squad Overview',
    designation: 'Elite Squad Overview',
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
  name: string;
  fullName: string;
  department: string;
  email: string;
  onboardingCompleted: boolean;
}> {
  const cleanEmail = (user.email || '').trim().toLowerCase();

  // Extract actual name dynamically from Google OAuth metadata
  const rawGoogleName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    (user as any).raw_user_meta_data?.full_name ||
    (user as any).raw_user_meta_data?.name ||
    cleanEmail.split('@')[0];
  const formattedGoogleName =
    rawGoogleName.charAt(0).toUpperCase() + rawGoogleName.slice(1);

  // 1. Query trusted database profile first (always authoritative when Supabase is configured)
  if (supabase) {
    let { data: profile, error } = await supabase
      .from('profiles')
      .select('role, full_name, department, onboarding_completed, is_active')
      .eq('id', user.id)
      .maybeSingle();

    // Compatibility fallback if column probe errors before migration
    if (error && error.message?.toLowerCase().includes('is_active')) {
      const fallback = await supabase
        .from('profiles')
        .select('role, full_name, department, onboarding_completed')
        .eq('id', user.id)
        .maybeSingle();
      profile = fallback.data ? { ...fallback.data, is_active: true } : null;
      error = fallback.error;
    }

    if (error) {
      throw new Error(`Profile verification query failed: ${error.message}`);
    }

    if (profile && (profile as any).is_active === false) {
      throw new Error('ACCOUNT_DEACTIVATED');
    }

    if (profile && profile.role) {
      const isDeanAccount = cleanEmail === 'deanrd@nec.edu.in';
      const defaultDept = isDeanAccount ? '' : 'Computer Science & Engineering';
      const resolvedName =
        isDeanAccount && (!profile.full_name || profile.full_name.trim().toLowerCase() === 'deanrd')
          ? 'Dean'
          : profile.full_name || (isDeanAccount ? 'Dean' : formattedGoogleName);
      return {
        role: profile.role as UserRole,
        name: resolvedName,
        fullName: resolvedName,
        department: isDeanAccount ? '' : profile.department || defaultDept,
        email: cleanEmail,
        onboardingCompleted: profile.onboarding_completed ?? false,
      };
    }

    // When Supabase is configured, never elevate privileges from client-side allowlists.
    // New/unprovisioned accounts default strictly to 'student' with onboarding required.
    return {
      role: 'student',
      name: formattedGoogleName,
      fullName: formattedGoogleName,
      department: 'Computer Science & Engineering',
      email: cleanEmail,
      onboardingCompleted: false,
    };
  }

  // 2. Offline/non-Supabase fallback (strictly when Supabase is not configured)
  const allowlisted = INSTITUTIONAL_ALLOWLIST.find(
    (u) => u.email.toLowerCase() === cleanEmail
  );

  if (allowlisted) {
    return {
      role: allowlisted.role,
      name: allowlisted.email === 'deanrd@nec.edu.in' ? 'Dean' : formattedGoogleName,
      fullName: allowlisted.email === 'deanrd@nec.edu.in' ? 'Dean' : formattedGoogleName,
      department: allowlisted.department,
      email: cleanEmail,
      onboardingCompleted: true,
    };
  }

  // 3. Default student role in offline mode
  return {
    role: 'student',
    name: formattedGoogleName,
    fullName: formattedGoogleName,
    department: 'Computer Science & Engineering',
    email: cleanEmail,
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

/**
 * Compatibility helper for email validation (never trusts caller-supplied privileged roles)
 */
export async function verifyUserEmail(
  email: string
): Promise<{ approved: boolean; role: 'student' | 'faculty'; name?: string; message?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  return {
    approved: isValidCollegeEmail(cleanEmail),
    role: 'student',
    name: cleanEmail.split('@')[0],
  };
}
