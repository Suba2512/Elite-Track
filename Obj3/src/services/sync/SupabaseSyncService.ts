import { ENV } from '../../config/env.js';
import { execute, queryOne } from '../../db/database.js';
import {
  NotificationLogRecord,
  OpportunityRecord,
  OpportunitySourceRecord,
  PipelineStage,
} from '../../models/types.js';

export interface SupabaseSyncDeps {
  fetchImpl?: typeof fetch;
  envOverride?: {
    SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    NODE_ENV?: string;
  };
}

export interface SupabaseOpportunitySyncResult {
  synced: boolean;
  skipped?: boolean;
  mode?: 'upsert_external_key' | 'legacy_fallback';
  error?: string;
}

export function buildExternalKey(platform: string, externalId: string): string {
  return `${String(platform || 'manual').trim().toLowerCase()}:${String(externalId || '').trim()}`;
}

export function mapCategoryToPg(category: OpportunityRecord['category']): string {
  switch (category) {
    case 'Contest':
      return 'contest';
    case 'Hiring Challenge':
      return 'hiring_challenge';
    case 'Technical Competition':
      return 'workshop';
    case 'Hackathon':
    default:
      return 'hackathon';
  }
}

export function mapCategoryFromPg(pgCategory?: string | null): OpportunityRecord['category'] {
  const c = String(pgCategory || '').trim().toLowerCase();
  if (c === 'contest') return 'Contest';
  if (c === 'hiring_challenge') return 'Hiring Challenge';
  if (c === 'workshop') return 'Technical Competition';
  return 'Hackathon';
}

export function mapStatusToPg(opp: Pick<OpportunityRecord, 'approval_status' | 'event_status'>): string {
  if (opp.approval_status === 'Rejected') return 'rejected';
  if (opp.event_status === 'Expired' || opp.event_status === 'Completed' || opp.event_status === 'Cancelled') {
    return 'expired';
  }
  if (opp.approval_status === 'Approved') return 'approved';
  return 'pending_verification';
}

export function mapApprovalFromPg(pgStatus?: string | null, approvalStage?: string | null): PipelineStage {
  if (approvalStage === 'Fetched' || approvalStage === 'Verified' || approvalStage === 'Approved' || approvalStage === 'Rejected') {
    return approvalStage;
  }
  const s = String(pgStatus || '').trim().toLowerCase();
  if (s === 'approved' || s === 'expired') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  if (s === 'verified') return 'Verified';
  return 'Fetched';
}

function getSyncConfig(deps?: SupabaseSyncDeps) {
  const supabaseUrl = (deps?.envOverride?.SUPABASE_URL ?? ENV.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (deps?.envOverride?.SUPABASE_SERVICE_ROLE_KEY ?? ENV.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const nodeEnv = deps?.envOverride?.NODE_ENV ?? ENV.NODE_ENV;
  const fetchFn = deps?.fetchImpl ?? fetch;
  return { supabaseUrl, serviceKey, nodeEnv, fetchFn };
}

function isSyncConfigured(deps?: SupabaseSyncDeps): boolean {
  const { supabaseUrl, serviceKey, nodeEnv, fetchFn } = getSyncConfig(deps);
  if (!supabaseUrl || !serviceKey) return false;
  // Avoid unintended external network calls during unit tests unless explicitly injected
  if ((nodeEnv === 'test' || process.env.OBJ3_DISABLE_REMOTE_SYNC === 'true') && !deps?.fetchImpl) {
    return false;
  }
  return Boolean(fetchFn);
}

export class SupabaseSyncService {
  /**
   * Probes whether the additive PostgreSQL sync tables & columns exist in Supabase.
   */
  static async checkSyncSchemaStatus(deps?: SupabaseSyncDeps): Promise<{
    configured: boolean;
    opportunitiesExtended: boolean;
    discoverySourcesTable: boolean;
    discoveryRunsTable: boolean;
    notificationLogsTable: boolean;
  }> {
    if (!isSyncConfigured(deps)) {
      return {
        configured: false,
        opportunitiesExtended: false,
        discoverySourcesTable: false,
        discoveryRunsTable: false,
        notificationLogsTable: false,
      };
    }

    const { supabaseUrl, serviceKey, fetchFn } = getSyncConfig(deps);
    const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

    const probe = async (path: string): Promise<boolean> => {
      try {
        const res = await fetchFn(`${supabaseUrl}/rest/v1/${path}`, {
          headers,
          signal: AbortSignal.timeout(3000),
        });
        return res.ok;
      } catch {
        return false;
      }
    };

    const [opportunitiesExtended, discoverySourcesTable, discoveryRunsTable, notificationLogsTable] =
      await Promise.all([
        probe('opportunities?select=external_key&limit=1'),
        probe('discovery_sources?select=id&limit=1'),
        probe('discovery_runs?select=id&limit=1'),
        probe('obj3_notification_logs?select=id&limit=1'),
      ]);

    return {
      configured: true,
      opportunitiesExtended,
      discoverySourcesTable,
      discoveryRunsTable,
      notificationLogsTable,
    };
  }

  /**
   * Upserts a normalized Obj3 opportunity record into Supabase public.opportunities.
   * Falls back cleanly to legacy base columns if 20261208_obj3_postgres_sync.sql hasn't been executed.
   */
  static async syncOpportunity(
    opp: OpportunityRecord,
    deps?: SupabaseSyncDeps
  ): Promise<SupabaseOpportunitySyncResult> {
    if (!isSyncConfigured(deps)) {
      return { synced: false, skipped: true };
    }

    const { supabaseUrl, serviceKey, fetchFn } = getSyncConfig(deps);
    const externalKey = buildExternalKey(opp.platform, opp.external_id || opp.id);
    const pgStatus = mapStatusToPg(opp);
    const pgCategory = mapCategoryToPg(opp.category);
    const tagsArray = Array.isArray(opp.tags)
      ? opp.tags
      : typeof opp.tags === 'string'
      ? JSON.parse(opp.tags || '[]')
      : [];

    const basePayload = {
      title: opp.title,
      company_or_organizer: opp.company || opp.organizer || opp.platform,
      description: opp.description,
      category: pgCategory,
      eligibility: opp.eligibility || 'All Engineering Students',
      registration_url: opp.registration_url,
      start_date: opp.event_start || null,
      end_date: opp.event_end || null,
      registration_deadline: opp.registration_deadline,
      source: String(opp.platform || 'manual').toLowerCase(),
      status: pgStatus,
      approved_at: opp.published_at || (pgStatus === 'approved' ? new Date().toISOString() : null),
      updated_at: opp.updated_at || new Date().toISOString(),
    };

    const extendedPayload = {
      ...basePayload,
      external_key: externalKey,
      platform: opp.platform,
      event_status: opp.event_status,
      official_event_url: opp.official_event_url || opp.source_url,
      prize_or_perk: opp.prize_or_perk,
      event_mode: opp.event_mode || 'online',
      contest_rating_type: opp.contest_rating_type || 'Unknown',
      tags: tagsArray,
      approval_stage: opp.approval_status,
    };

    try {
      const headers = {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      };

      const upsertRes = await fetchFn(
        `${supabaseUrl}/rest/v1/opportunities?on_conflict=external_key`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(extendedPayload),
          signal: AbortSignal.timeout(5000),
        }
      );

      if (upsertRes.ok) {
        return { synced: true, mode: 'upsert_external_key' };
      }

      // Compatibility fallback if additive columns/index haven't been applied in Supabase yet
      if (upsertRes.status === 400) {
        const lookupRes = await fetchFn(
          `${supabaseUrl}/rest/v1/opportunities?registration_url=eq.${encodeURIComponent(
            opp.registration_url
          )}&title=eq.${encodeURIComponent(opp.title)}&select=id&limit=1`,
          {
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
            },
            signal: AbortSignal.timeout(4000),
          }
        );

        if (lookupRes.ok) {
          const existing = (await lookupRes.json()) as Array<{ id: string }>;
          if (existing?.[0]?.id) {
            const patchRes = await fetchFn(
              `${supabaseUrl}/rest/v1/opportunities?id=eq.${encodeURIComponent(existing[0].id)}`,
              {
                method: 'PATCH',
                headers: {
                  apikey: serviceKey,
                  Authorization: `Bearer ${serviceKey}`,
                  'Content-Type': 'application/json',
                  Prefer: 'return=minimal',
                },
                body: JSON.stringify(basePayload),
                signal: AbortSignal.timeout(4000),
              }
            );
            if (patchRes.ok) {
              return { synced: true, mode: 'legacy_fallback' };
            }
          } else {
            const insRes = await fetchFn(`${supabaseUrl}/rest/v1/opportunities`, {
              method: 'POST',
              headers: {
                apikey: serviceKey,
                Authorization: `Bearer ${serviceKey}`,
                'Content-Type': 'application/json',
                Prefer: 'return=minimal',
              },
              body: JSON.stringify(basePayload),
              signal: AbortSignal.timeout(4000),
            });
            if (insRes.ok) {
              return { synced: true, mode: 'legacy_fallback' };
            }
          }
        }
      }

      return { synced: false, error: `Supabase opportunities sync failed (${upsertRes.status})` };
    } catch (err: any) {
      return { synced: false, error: err?.message || 'Supabase opportunities sync error' };
    }
  }

  /**
   * Mirrors Obj3 discovery source status and run history to Supabase when tables exist.
   */
  static async syncDiscoveryRunAndSource(
    params: {
      source: OpportunitySourceRecord;
      runId: string;
      status: 'running' | 'success' | 'partial' | 'failed';
      startedAt: string;
      completedAt: string;
      eventsFound: number;
      eventsCreated: number;
      eventsUpdated: number;
      errors: string | null;
      lastSuccessfulFetch: string | null;
      integrationStatus: string;
    },
    deps?: SupabaseSyncDeps
  ): Promise<{ synced: boolean; skipped?: boolean; error?: string }> {
    if (!isSyncConfigured(deps)) {
      return { synced: false, skipped: true };
    }

    const { supabaseUrl, serviceKey, fetchFn } = getSyncConfig(deps);
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    };

    try {
      const srcRes = await fetchFn(`${supabaseUrl}/rest/v1/discovery_sources?on_conflict=id`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: params.source.id,
          name: params.source.name,
          source_type: params.source.source_type,
          base_url: params.source.base_url,
          enabled: Boolean(params.source.enabled),
          integration_status: params.integrationStatus,
          last_successful_fetch: params.lastSuccessfulFetch,
          last_fetch_error: params.errors,
          updated_at: params.completedAt,
        }),
        signal: AbortSignal.timeout(4000),
      });

      if (!srcRes.ok) {
        return { synced: false, error: `discovery_sources sync HTTP ${srcRes.status}` };
      }

      const runRes = await fetchFn(`${supabaseUrl}/rest/v1/discovery_runs?on_conflict=id`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: params.runId,
          source_id: params.source.id,
          status: params.status,
          started_at: params.startedAt,
          completed_at: params.completedAt,
          events_found: params.eventsFound,
          events_created: params.eventsCreated,
          events_updated: params.eventsUpdated,
          errors: params.errors,
        }),
        signal: AbortSignal.timeout(4000),
      });

      return runRes.ok
        ? { synced: true }
        : { synced: false, error: `discovery_runs sync HTTP ${runRes.status}` };
    } catch (err: any) {
      return { synced: false, error: err?.message || 'Discovery sync error' };
    }
  }

  /**
   * Mirrors a notification log entry to public.obj3_notification_logs when present.
   */
  static async syncNotificationLog(
    log: Omit<NotificationLogRecord, 'provider_message_id' | 'failure_reason' | 'sent_at' | 'delivered_at' | 'read_at'> & {
      provider_message_id?: string | null;
      failure_reason?: string | null;
      sent_at?: string | null;
      delivered_at?: string | null;
      read_at?: string | null;
    },
    deps?: SupabaseSyncDeps
  ): Promise<{ synced: boolean; skipped?: boolean; error?: string }> {
    if (!isSyncConfigured(deps)) {
      return { synced: false, skipped: true };
    }

    const { supabaseUrl, serviceKey, fetchFn } = getSyncConfig(deps);
    try {
      const res = await fetchFn(
        `${supabaseUrl}/rest/v1/obj3_notification_logs?on_conflict=idempotency_key`,
        {
          method: 'POST',
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            id: log.id,
            opportunity_id: log.opportunity_id || null,
            student_id: log.student_id,
            channel: log.channel,
            notification_type: log.notification_type,
            message_content: log.message_content,
            delivery_status: log.delivery_status,
            provider_message_id: log.provider_message_id || null,
            failure_reason: log.failure_reason || null,
            idempotency_key: log.idempotency_key,
            sent_at: log.sent_at || null,
            delivered_at: log.delivered_at || null,
            read_at: log.read_at || null,
            created_at: log.created_at,
          }),
          signal: AbortSignal.timeout(4000),
        }
      );
      return res.ok ? { synced: true } : { synced: false, error: `HTTP ${res.status}` };
    } catch (err: any) {
      return { synced: false, error: err?.message };
    }
  }

  /**
   * Hydrates local SQLite cache on server boot from authoritative Supabase PostgreSQL tables
   * so ephemeral container restarts preserve all opportunities and approval decisions.
   */
  static async hydrateFromSupabase(deps?: SupabaseSyncDeps): Promise<{
    hydratedOpportunities: number;
    hydratedSources: number;
    skipped?: boolean;
  }> {
    if (!isSyncConfigured(deps)) {
      return { hydratedOpportunities: 0, hydratedSources: 0, skipped: true };
    }

    const { supabaseUrl, serviceKey, fetchFn } = getSyncConfig(deps);
    const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    let hydratedOpportunities = 0;
    let hydratedSources = 0;

    try {
      // 1. Hydrate discovery sources if table exists
      const srcRes = await fetchFn(`${supabaseUrl}/rest/v1/discovery_sources?select=*`, {
        headers,
        signal: AbortSignal.timeout(4000),
      });
      if (srcRes.ok) {
        const pgSources = (await srcRes.json()) as any[];
        for (const s of pgSources) {
          execute(
            `UPDATE opportunity_sources SET
               enabled = ?,
               integration_status = ?,
               last_successful_fetch = COALESCE(?, last_successful_fetch),
               last_fetch_error = ?,
               updated_at = ?
             WHERE id = ?`,
            [
              s.enabled ? 1 : 0,
              s.integration_status || 'Active',
              s.last_successful_fetch || null,
              s.last_fetch_error || null,
              s.updated_at || new Date().toISOString(),
              s.id,
            ]
          );
          hydratedSources++;
        }
      }

      // 2. Hydrate opportunities (preserving/restoring Postgres approvals & deadlines)
      const oppRes = await fetchFn(
        `${supabaseUrl}/rest/v1/opportunities?select=*&order=updated_at.desc&limit=200`,
        { headers, signal: AbortSignal.timeout(5000) }
      );
      if (oppRes.ok) {
        const pgOpps = (await oppRes.json()) as any[];
        const nowIso = new Date().toISOString();
        for (const pg of pgOpps) {
          const rawExtKey = String(pg.external_key || '');
          const extParts = rawExtKey.includes(':') ? rawExtKey.split(':') : [];
          const externalId = extParts.slice(1).join(':') || pg.id;
          const platform =
            pg.platform ||
            (String(pg.source || '').toLowerCase() === 'codeforces'
              ? 'Codeforces'
              : String(pg.source || '').toLowerCase() === 'leetcode'
              ? 'LeetCode'
              : String(pg.source || '').toLowerCase() === 'codechef'
              ? 'CodeChef'
              : String(pg.source || '').toLowerCase() === 'devpost'
              ? 'Devpost'
              : 'Manual');
          const approvalStatus = mapApprovalFromPg(pg.status, pg.approval_stage);
          const category = mapCategoryFromPg(pg.category);
          const eventStatus =
            pg.event_status ||
            (String(pg.status || '').toLowerCase() === 'expired' ? 'Expired' : 'Upcoming');

          const existing = queryOne<OpportunityRecord>(
            'SELECT * FROM opportunities WHERE (platform = ? AND external_id = ?) OR registration_url = ? LIMIT 1',
            [platform, externalId, pg.registration_url]
          );

          if (existing) {
            // Only overwrite approval status if Supabase holds a newer updated_at timestamp
            const pgUpdatedMs = pg.updated_at ? new Date(pg.updated_at).getTime() : 0;
            const localUpdatedMs = existing.updated_at ? new Date(existing.updated_at).getTime() : 0;
            if (pgUpdatedMs >= localUpdatedMs) {
              execute(
                `UPDATE opportunities SET
                   approval_status = ?,
                   event_status = ?,
                   published_at = COALESCE(?, published_at),
                   updated_at = ?
                 WHERE id = ?`,
                [
                  approvalStatus,
                  eventStatus,
                  pg.approved_at || null,
                  pg.updated_at || nowIso,
                  existing.id,
                ]
              );
              hydratedOpportunities++;
            }
          } else {
            const newId = `opp-pg-${pg.id}`;
            execute(
              `INSERT OR IGNORE INTO opportunities (
                 id, external_id, title, organizer, company, sponsors, category, opportunity_type,
                 platform, source_url, registration_url, official_event_url, source_listing_url,
                 event_status, is_registration_url_valid, description, eligibility, prize_or_perk,
                 event_start, event_end, registration_deadline, timezone, event_mode,
                 contest_rating_type, tags, verification_status, approval_status, confidence_score,
                 discovered_at, published_at, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Company Organized', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', ?, ?, ?, 'VERIFIED', ?, 0.9, ?, ?, ?, ?)`,
              [
                newId,
                externalId,
                pg.title,
                pg.company_or_organizer || platform,
                pg.company_or_organizer || platform,
                JSON.stringify([pg.company_or_organizer || platform]),
                category,
                platform,
                pg.official_event_url || pg.registration_url,
                pg.registration_url,
                pg.official_event_url || pg.registration_url,
                pg.registration_url,
                eventStatus,
                pg.description || '',
                pg.eligibility || 'All Engineering Students',
                pg.prize_or_perk || 'Placement Exposure & Certificates',
                pg.start_date || pg.registration_deadline,
                pg.end_date || null,
                pg.registration_deadline,
                pg.event_mode || 'online',
                pg.contest_rating_type || 'Unknown',
                JSON.stringify(Array.isArray(pg.tags) ? pg.tags : []),
                approvalStatus,
                pg.created_at || nowIso,
                pg.approved_at || null,
                pg.created_at || nowIso,
                pg.updated_at || nowIso,
              ]
            );
            hydratedOpportunities++;
          }
        }
      }
    } catch (err: any) {
      console.warn('[SupabaseSync] Cold-start hydration skipped:', err?.message);
    }

    return { hydratedOpportunities, hydratedSources };
  }
}
