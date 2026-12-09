import { UserRole } from '../types';

export type FrontendPermission =
  | 'workspace:student'
  | 'workspace:faculty'
  | 'workspace:hod'
  | 'workspace:principal'
  | 'workspace:super_admin'
  | 'opportunities:verify_and_approve'
  | 'admin:user_management'
  | 'admin:audit_logs'
  | 'admin:discovery_controls'
  | 'admin:notifications_retry'
  | 'admin:system_health';

export const FRONTEND_ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<FrontendPermission>> = {
  student: new Set<FrontendPermission>(['workspace:student']),
  faculty: new Set<FrontendPermission>([
    'workspace:faculty',
    'opportunities:verify_and_approve',
  ]),
  hod: new Set<FrontendPermission>(['workspace:hod']),
  principal: new Set<FrontendPermission>(['workspace:principal']),
  super_admin: new Set<FrontendPermission>([
    'workspace:super_admin',
    'opportunities:verify_and_approve',
    'admin:user_management',
    'admin:audit_logs',
    'admin:discovery_controls',
    'admin:notifications_retry',
    'admin:system_health',
  ]),
};

export function canPerformAction(
  role: UserRole | undefined | null,
  permission: FrontendPermission
): boolean {
  if (!role) return false;
  return FRONTEND_ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}
