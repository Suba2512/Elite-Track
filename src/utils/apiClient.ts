/**
 * Elite Track API Client
 * Connects frontend views to Obj3 backend endpoints with graceful fallback to seed data.
 */

import { Opportunity, PipelineStage, ActivityNotification, UserRole } from '../types';
import { supabase } from './supabaseClient';

const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL)
    ? String(import.meta.env.VITE_API_BASE_URL).replace(/\/+$/, '')
    : '/api';

async function getAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    } catch {
      // Leave unauthenticated; backend enforces 401
    }
  }
  return headers;
}

export interface SourceHealthData {
  id: string;
  name: string;
  platform: string;
  source_type: string;
  base_url: string;
  fetching_method: string;
  integration_status: 'Active' | 'Temporarily unavailable' | 'Access Restricted' | 'Configuration required' | 'Unsupported';
  last_fetch_attempt: string | null;
  last_successful_fetch: string | null;
  records_fetched: number;
  verified_records: number;
  expired_records: number;
  duplicate_records: number;
  invalid_links: number;
  manual_verification_required: number;
  last_error_message: string | null;
  is_operational: boolean;
}

export interface DiscoveryObservabilityStats {
  totalDiscovered: number;
  verified: number;
  pendingApproval: number;
  approved: number;
  rejected: number;
  upcomingCompanyHackathons: number;
  upcomingRatedContests: number;
  expired: number;
  whatsappQueued: number;
  whatsappDelivered: number;
  whatsappFailed: number;
  lastDiscoveryExecution: string | null;
  lastRunStatus: string;
  sources: SourceHealthData[];
}

export interface VerificationEvidencePayload {
  sourceUrl: string;
  sourceName: string;
  checkedAt: string;
  checksPerformed: string[];
  failedChecks: string[];
  evidenceSummary: string;
  isCompanyIdentified: boolean;
  isRegistrationOpen: boolean;
  isExpired: boolean;
}

export const api = {
  /**
   * Fetches opportunities from Obj3 backend with explicit error/reachability metadata.
   * Mentors/leadership query all pipeline stages; students strictly query approved upcoming items.
   */
  async getOpportunitiesDetailed(role: UserRole | string): Promise<{
    opportunities: Opportunity[];
    error: string | null;
    status?: number;
    unreachable?: boolean;
  }> {
    try {
      const isLeadership =
        role === 'admin' ||
        role === 'faculty' ||
        role === 'hod' ||
        role === 'principal' ||
        role === 'super_admin';
      const endpoint = isLeadership ? `${API_BASE}/opportunities` : `${API_BASE}/student/opportunities`;
      const res = await fetch(endpoint, {
        headers: await getAuthHeaders(),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        return {
          opportunities: [],
          error: errBody?.error || `Backend opportunities request failed (HTTP ${res.status}).`,
          status: res.status,
          unreachable: false,
        };
      }
      const data = await res.json();
      return {
        opportunities: Array.isArray(data.opportunities) ? data.opportunities : [],
        error: null,
        status: res.status,
        unreachable: false,
      };
    } catch (err: any) {
      console.warn('[apiClient] Backend fetch failed:', err);
      return {
        opportunities: [],
        error: err?.message || 'Discovery backend unreachable.',
        unreachable: true,
      };
    }
  },

  /**
   * Fetches opportunities from backend.
   * Mentor sees all stages; students only see Approved.
   */
  async getOpportunities(role: UserRole | string): Promise<Opportunity[]> {
    const res = await this.getOpportunitiesDetailed(role);
    return res.opportunities;
  },

  /**
   * Updates an opportunity's pipeline stage (Verify, Approve, Reject).
   */
  async updateOpportunityStage(
    oppId: string,
    nextStage: PipelineStage,
    reason?: string
  ): Promise<{ success: boolean; opportunity?: Opportunity; distribution?: any }> {
    try {
      let actionEndpoint = 'verify';
      if (nextStage === 'Approved') actionEndpoint = 'approve';
      else if (nextStage === 'Rejected') actionEndpoint = 'reject';
      else if (nextStage === 'Verified') actionEndpoint = 'verify';

      const res = await fetch(`${API_BASE}/opportunities/${oppId}/${actionEndpoint}`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { success: true, opportunity: data.opportunity, distribution: data.distributionResult };
    } catch (err: any) {
      console.warn('[apiClient] updateOpportunityStage failed:', err);
      return { success: false };
    }
  },

  /**
   * Creates a verified opportunity manually.
   */
  async createOpportunity(opp: Partial<Opportunity>): Promise<{ success: boolean; opportunity?: Opportunity }> {
    try {
      const res = await fetch(`${API_BASE}/opportunities`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(opp),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { success: true, opportunity: data.opportunity };
    } catch (err) {
      console.warn('[apiClient] createOpportunity failed:', err);
      return { success: false };
    }
  },

  /**
   * Triggers background discovery run across all sources or a specific source.
   */
  async triggerDiscovery(sourceId?: string): Promise<{ success: boolean; summary?: any }> {
    try {
      const res = await fetch(`${API_BASE}/discovery/run`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ sourceId }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { success: true, summary: data.summary };
    } catch (err: any) {
      console.warn('[apiClient] triggerDiscovery failed:', err);
      return { success: false };
    }
  },

  /**
   * Fetches observability stats for Mentor dashboard.
   */
  async getDiscoveryStatus(): Promise<DiscoveryObservabilityStats | null> {
    try {
      const res = await fetch(`${API_BASE}/discovery/status`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      return null;
    }
  },

  /**
   * Fetches verification evidence and audit history for an opportunity.
   */
  async getOpportunityEvidence(oppId: string): Promise<{
    verifications: Array<{
      id: string;
      verification_status: string;
      evidence: VerificationEvidencePayload;
      checked_at: string;
    }>;
    approvals: Array<{
      id: string;
      action: string;
      previous_status: string;
      new_status: string;
      reason: string;
      approved_at: string;
    }>;
  }> {
    try {
      const res = await fetch(`${API_BASE}/opportunities/${oppId}`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return {
        verifications: data.verifications || [],
        approvals: data.approvals || [],
      };
    } catch {
      return { verifications: [], approvals: [] };
    }
  },

  /**
   * Previews WhatsApp announcement text before approving.
   */
  async previewWhatsApp(opportunityId: string): Promise<string | null> {
    try {
      const res = await fetch(`${API_BASE}/notifications/preview`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ opportunityId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.previewText || null;
    } catch {
      return null;
    }
  },

  /**
   * Student: Toggle save/bookmark.
   */
  async toggleSave(oppId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/student/opportunities/${oppId}/save`, {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.saved;
    } catch {
      return false;
    }
  },

  /**
   * Student: Toggle Remind Me.
   */
  async toggleRemind(oppId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/student/opportunities/${oppId}/remind`, {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.remindMe;
    } catch {
      return false;
    }
  },

  /**
   * Student: Update participation status ('Interested', 'Registered', 'Participating', 'Completed', 'Not Participating').
   */
  async updateParticipationStatus(
    oppId: string,
    status: string,
    notes?: string
  ): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/student/opportunities/${oppId}/status`, {
        method: 'PATCH',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status, notes }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Student: Fetch dedicated competitive programming contests.
   */
  async getContests(view?: 'upcoming' | 'ongoing' | 'history' | 'all', platform?: string): Promise<Opportunity[]> {
    try {
      const params = new URLSearchParams();
      if (view) params.set('view', view);
      if (platform && platform !== 'All') params.set('platform', platform);
      const res = await fetch(`${API_BASE}/student/contests?${params.toString()}`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.contests || [];
    } catch {
      return [];
    }
  },

  /**
   * Student: Fetch in-app notifications.
   */
  async getStudentNotifications(): Promise<ActivityNotification[]> {
    try {
      const res = await fetch(`${API_BASE}/student/notifications`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.notifications || [];
    } catch {
      return [];
    }
  },

  /**
   * Request trusted server-side coding profile verification & Supabase persistence.
   * Never supplies metrics from browser state.
   */
  async syncCodingPlatform(
    platform: string,
    handleOrUrl: string,
    selfReportedBadges?: string[]
  ): Promise<{
    success: boolean;
    verified: boolean;
    verificationType?: 'Auto-verified' | 'Pending verification';
    handle?: string;
    solvedCount?: number;
    easySolved?: number;
    mediumSolved?: number;
    hardSolved?: number;
    problemRatingRanges?: Record<string, number>;
    contestsCount?: number;
    badges?: string[];
    badgesSource?: 'leetcode' | 'self-reported';
    rating?: number;
    rank?: string;
    error?: string;
    backendUnreachable?: boolean;
  }> {
    try {
      const res = await fetch(`${API_BASE}/coding/sync`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ platform, handleOrUrl, selfReportedBadges }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          verified: false,
          verificationType: 'Pending verification',
          error: data.error || `Verification failed (HTTP ${res.status})`,
        };
      }
      return data;
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        verificationType: 'Pending verification',
        backendUnreachable: true,
        error: err?.message || 'Verification server unavailable',
      };
    }
  },

  async deleteCodingPlatform(platform: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/coding/profile`, {
        method: 'DELETE',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ platform }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true) {
        return {
          success: false,
          error: data.error || `Profile removal failed (HTTP ${res.status})`,
        };
      }
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Profile removal server unavailable',
      };
    }
  },

  // ===========================================================================
  // SUPER ADMIN API CLIENT (/api/admin/* — Strictly verified Super Admin JWT)
  // ===========================================================================

  async adminRequest<T = any>(
    path: string,
    options: { method?: string; body?: any } = {}
  ): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
    try {
      const headers = await getAuthHeaders(
        options.body !== undefined ? { 'Content-Type': 'application/json' } : {}
      );
      const res = await fetch(`${API_BASE}/admin${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: json?.error || `Request failed (HTTP ${res.status})`,
        };
      }
      return { ok: true, status: res.status, data: json as T };
    } catch (err: any) {
      return {
        ok: false,
        status: 0,
        error: err?.message || 'Obj3 Super Admin API unreachable',
      };
    }
  },

  adminGetOverview() {
    return this.adminRequest<any>('/overview');
  },

  adminGetUsers(filters?: { search?: string; role?: string; department?: string; status?: string }) {
    const params = new URLSearchParams();
    if (filters?.search) params.set('search', filters.search);
    if (filters?.role && filters.role !== 'All') params.set('role', filters.role);
    if (filters?.department && filters.department !== 'All') params.set('department', filters.department);
    if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
    const qs = params.toString();
    return this.adminRequest<any>(`/users${qs ? `?${qs}` : ''}`);
  },

  adminGetUserDetail(userId: string) {
    return this.adminRequest<any>(`/users/${encodeURIComponent(userId)}`);
  },

  adminGetApprovals() {
    return this.adminRequest<any>('/approvals');
  },

  adminUpsertApproval(payload: {
    email: string;
    role: 'student' | 'faculty' | 'hod' | 'principal';
    department?: string;
    batch_year?: string;
    forum_name?: string;
    notes?: string;
  }) {
    return this.adminRequest<any>('/approvals', { method: 'POST', body: payload });
  },

  adminRevokeApproval(email: string) {
    return this.adminRequest<any>('/approvals', { method: 'DELETE', body: { email } });
  },

  adminUpdateUserRole(
    userId: string,
    role: 'student' | 'faculty' | 'hod' | 'principal',
    department?: string
  ) {
    return this.adminRequest<any>(`/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: { role, department },
    });
  },

  adminSetUserStatus(userId: string, isActive: boolean, reason?: string) {
    return this.adminRequest<any>(`/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: { isActive, reason },
    });
  },

  adminGetCohorts() {
    return this.adminRequest<any>('/cohorts');
  },

  adminCreateCohort(payload: {
    name: string;
    batch_year: string;
    forum_name: string;
    department_scope?: string;
  }) {
    return this.adminRequest<any>('/cohorts', { method: 'POST', body: payload });
  },

  adminToggleCohort(cohortId: string, isActive: boolean) {
    return this.adminRequest<any>(`/cohorts/${encodeURIComponent(cohortId)}`, {
      method: 'PATCH',
      body: { isActive },
    });
  },

  adminGetAuditLogs() {
    return this.adminRequest<any>('/audit-logs');
  },

  adminGetOpportunities(filters?: { stage?: string; status?: string; search?: string }) {
    const params = new URLSearchParams();
    if (filters?.stage && filters.stage !== 'All') params.set('stage', filters.stage);
    if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    return this.adminRequest<any>(`/opportunities${qs ? `?${qs}` : ''}`);
  },

  adminRunDiscovery(sourceId?: string) {
    return this.adminRequest<any>('/discovery/run', { method: 'POST', body: { sourceId } });
  },

  adminToggleSource(sourceId: string, enabled: boolean) {
    return this.adminRequest<any>(`/discovery/sources/${encodeURIComponent(sourceId)}`, {
      method: 'PATCH',
      body: { enabled },
    });
  },

  adminGetNotifications(filters?: { status?: string; channel?: string }) {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
    if (filters?.channel && filters.channel !== 'All') params.set('channel', filters.channel);
    const qs = params.toString();
    return this.adminRequest<any>(`/notifications${qs ? `?${qs}` : ''}`);
  },

  adminRetryNotification(notificationId: string) {
    return this.adminRequest<any>(`/notifications/${encodeURIComponent(notificationId)}/retry`, {
      method: 'POST',
    });
  },

  adminGetSystemHealth() {
    return this.adminRequest<any>('/system-health');
  },

  adminTriggerDailyCodingReport(skipRemoteSync = false) {
    return this.adminRequest<any>('/coding/daily-report', {
      method: 'POST',
      body: { skipRemoteSync },
    });
  },

  async extractAssessmentScreenshot(payload: {
    imageBase64: string;
    mimeType: string;
    maxMarks?: number;
    platformName?: string;
  }): Promise<{
    ok: boolean;
    status: number;
    rows?: Array<{
      rank?: number;
      identifier: string;
      email?: string;
      rollNo?: string;
      score: number;
      status?: string;
    }>;
    error?: string;
    message?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE}/assessments/extract-screenshot`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: json?.error || `HTTP ${res.status}`,
          message: json?.message || json?.error || 'Could not extract screenshot rows.',
        };
      }
      return { ok: true, status: res.status, rows: json?.rows || [] };
    } catch (err: any) {
      return {
        ok: false,
        status: 0,
        error: 'NETWORK_ERROR',
        message: err?.message || 'Backend service unreachable.',
      };
    }
  },

  async fetchPublicHackerRankLeaderboard(contestUrl: string): Promise<{
    ok: boolean;
    status: number;
    rows?: Array<{
      rank?: number;
      identifier: string;
      email?: string;
      rollNo?: string;
      score: number;
      status?: string;
    }>;
    error?: string;
    message?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE}/assessments/fetch-hackerrank`, {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ contestUrl }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: json?.error || `HTTP ${res.status}`,
          message: json?.message || json?.error || 'Could not fetch HackerRank leaderboard.',
        };
      }
      return { ok: true, status: res.status, rows: json?.rows || [] };
    } catch (err: any) {
      return {
        ok: false,
        status: 0,
        error: 'NETWORK_ERROR',
        message: err?.message || 'Backend service unreachable.',
      };
    }
  },
};
