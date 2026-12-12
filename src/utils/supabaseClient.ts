/**
 * Elite Track Supabase Client Configuration & Server-Verified Identity
 */

import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { UserRole } from '../types';
import { getUserUploadedAvatarUrl } from './avatarUtils';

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

export const ACCOUNT_NOT_APPROVED_ERROR = 'ACCOUNT_NOT_APPROVED';
export const ACCOUNT_NOT_APPROVED_MESSAGE =
  'This Google account isn’t enabled for Elite Track yet. Please contact the administrator if you think this is a mistake.';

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
 * Resolves identity only through the current user's trusted database authorization record.
 */
export async function resolveUserIdentity(user: User): Promise<{
  role: UserRole;
  name: string;
  fullName: string;
  avatarUrl: string;
  department: string;
  email: string;
  displayTitle: string;
  onboardingCompleted: boolean;
}> {
  const cleanEmail = (user.email || '').trim().toLowerCase();
  if (!supabase) {
    throw new Error('Supabase authentication service is not configured.');
  }

  const { data, error } = await supabase.rpc('resolve_current_user_identity');
  if (error) {
    throw new Error(`Account authorization lookup failed: ${error.message}`);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(ACCOUNT_NOT_APPROVED_ERROR);
  }

  const identity = data as Record<string, unknown>;
  const roles: readonly UserRole[] = ['student', 'faculty', 'hod', 'principal', 'super_admin'];
  const role = identity.role;
  const isUserRole = (value: unknown): value is UserRole =>
    typeof value === 'string' && roles.some((validRole) => validRole === value);
  if (!isUserRole(role)) {
    throw new Error(ACCOUNT_NOT_APPROVED_ERROR);
  }
  if (identity.is_active === false) {
    throw new Error('ACCOUNT_DEACTIVATED');
  }

  const metadataFullName = user.user_metadata?.full_name;
  const metadataName = user.user_metadata?.name;
  const name = typeof identity.name === 'string' && identity.name.trim()
    ? identity.name
    : typeof metadataFullName === 'string' && metadataFullName.trim()
      ? metadataFullName
      : typeof metadataName === 'string' && metadataName.trim()
        ? metadataName
        : cleanEmail.split('@')[0];

  return {
    role,
    name,
    fullName: name,
    avatarUrl:
      typeof identity.avatar_url === 'string'
        ? getUserUploadedAvatarUrl(identity.avatar_url)
        : '',
    department: typeof identity.department === 'string' ? identity.department : '',
    email: cleanEmail,
    displayTitle: typeof identity.display_title === 'string' ? identity.display_title : '',
    onboardingCompleted: identity.onboarding_completed === true,
  };
}
