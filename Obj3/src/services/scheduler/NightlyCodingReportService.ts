import { ENV } from '../../config/env.js';
import {
  CodingSyncFetcher,
  CodingMetricsPersister,
  fetchOfficialCodingStats,
  persistVerifiedStatsToSupabase,
  SupportedCodingPlatform,
} from '../../routes/codingRoutes.js';

export interface NightlyProfileRow {
  id: string;
  full_name: string | null;
  role: string;
  department: string | null;
  is_active?: boolean | null;
}

export interface NightlyCodingProfileRow {
  id?: string;
  student_id: string;
  platform: string;
  handle_or_url: string;
  total_solved: number | null;
  last_successful_sync_at?: string | null;
}

export interface NightlyReportSummary {
  reportDateIst: string;
  triggeredAt: string;
  mode: 'scheduled_10pm_ist' | 'manual_admin';
  skippedReason?: string;
  profilesRefreshed: number;
  profilesFailed: number;
  studentCount: number;
  facultyRecipients: number;
  notificationsSent: number;
  totals: {
    leetcodeSolved: number;
    leetcodeLinkedStudents: number;
    codeforcesSolved: number;
    codeforcesLinkedStudents: number;
  };
  departmentSummary: Array<{
    department: string;
    students: number;
    leetcodeSolved: number;
    codeforcesSolved: number;
  }>;
  topPerformers: Array<{
    name: string;
    department: string;
    leetcodeSolved: number;
    codeforcesSolved: number;
  }>;
  message: string;
  errors: string[];
}

export interface NightlyReportDependencies {
  fetchProfiles: () => Promise<NightlyProfileRow[]>;
  fetchCodingProfiles: () => Promise<NightlyCodingProfileRow[]>;
  fetchStats: CodingSyncFetcher;
  persistStats: CodingMetricsPersister;
  hasNotificationForDate: (dateKey: string) => Promise<boolean>;
  insertNotifications: (
    rows: Array<{
      recipient_id: string;
      title: string;
      message: string;
      type: 'announcement';
      is_read: boolean;
      reference_id: string;
      metadata: Record<string, unknown>;
    }>
  ) => Promise<number>;
}

const DB_PLATFORM_TO_SUPPORTED: Record<string, SupportedCodingPlatform> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
  github: 'GitHub',
};

export function getIstClockParts(date: Date = new Date()): {
  dateKey: string;
  hour: number;
  minute: number;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const rawHour = Number(pick('hour'));
  return {
    dateKey: `${year}-${month}-${day}`,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(pick('minute')),
  };
}

function createSupabaseDependencies(): NightlyReportDependencies {
  const baseHeaders = () => ({
    apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  });

  return {
    async fetchProfiles(): Promise<NightlyProfileRow[]> {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) return [];
      const res = await fetch(
        `${ENV.SUPABASE_URL}/rest/v1/profiles?select=id,full_name,role,department,is_active`,
        { headers: baseHeaders() }
      );
      if (!res.ok) {
        // Fallback if is_active migration isn't applied yet
        const fallback = await fetch(
          `${ENV.SUPABASE_URL}/rest/v1/profiles?select=id,full_name,role,department`,
          { headers: baseHeaders() }
        );
        if (!fallback.ok) return [];
        return ((await fallback.json()) as NightlyProfileRow[]) || [];
      }
      return ((await res.json()) as NightlyProfileRow[]) || [];
    },

    async fetchCodingProfiles(): Promise<NightlyCodingProfileRow[]> {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) return [];
      const res = await fetch(
        `${ENV.SUPABASE_URL}/rest/v1/coding_profiles?select=id,student_id,platform,handle_or_url,total_solved,last_successful_sync_at`,
        { headers: baseHeaders() }
      );
      if (!res.ok) return [];
      return ((await res.json()) as NightlyCodingProfileRow[]) || [];
    },

    fetchStats: fetchOfficialCodingStats,
    persistStats: persistVerifiedStatsToSupabase,

    async hasNotificationForDate(dateKey: string): Promise<boolean> {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) return false;
      const refId = `daily-coding-report-${dateKey}`;
      const res = await fetch(
        `${ENV.SUPABASE_URL}/rest/v1/notifications?reference_id=eq.${encodeURIComponent(refId)}&select=id&limit=1`,
        { headers: baseHeaders() }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ id: string }>;
        return Array.isArray(rows) && rows.length > 0;
      }
      // Fallback when reference_id column does not exist yet
      const expectedTitle = `10:00 PM Daily Coding Report (${dateKey})`;
      const fallback = await fetch(
        `${ENV.SUPABASE_URL}/rest/v1/notifications?title=eq.${encodeURIComponent(expectedTitle)}&select=id&limit=1`,
        { headers: baseHeaders() }
      );
      if (!fallback.ok) return false;
      const rows = (await fallback.json()) as Array<{ id: string }>;
      return Array.isArray(rows) && rows.length > 0;
    },

    async insertNotifications(rows): Promise<number> {
      if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY || rows.length === 0) return 0;

      const res = await fetch(`${ENV.SUPABASE_URL}/rest/v1/notifications`, {
        method: 'POST',
        headers: {
          ...baseHeaders(),
          Prefer: 'resolution=ignore-duplicates,return=representation',
        },
        body: JSON.stringify(rows),
      });

      if (res.ok) {
        const created = (await res.json().catch(() => [])) as unknown[];
        return Array.isArray(created) ? created.length : rows.length;
      }

      // Retry with baseline schema columns if reference_id/metadata are absent on legacy Supabase schema
      if (res.status === 400) {
        const minimalRows = rows.map((r) => ({
          recipient_id: r.recipient_id,
          title: r.title,
          message: r.message,
          type: r.type,
          is_read: r.is_read,
        }));
        const fallbackRes = await fetch(`${ENV.SUPABASE_URL}/rest/v1/notifications`, {
          method: 'POST',
          headers: {
            ...baseHeaders(),
            Prefer: 'return=representation',
          },
          body: JSON.stringify(minimalRows),
        });
        if (fallbackRes.ok) {
          const created = (await fallbackRes.json().catch(() => [])) as unknown[];
          return Array.isArray(created) ? created.length : minimalRows.length;
        }
      }

      throw new Error(`Failed to insert daily faculty report notifications (HTTP ${res.status})`);
    },
  };
}

export class NightlyCodingReportService {
  private static isRunning = false;
  private static lastRunAt: string | null = null;
  private static lastDispatchedDateKey: string | null = null;
  private static lastSummary: NightlyReportSummary | null = null;
  private static lastError: string | null = null;

  static getStatus() {
    return {
      isRunning: this.isRunning,
      scheduledTimeIst: '22:00 IST (Asia/Kolkata)',
      lastRunAt: this.lastRunAt,
      lastDispatchedDateKey: this.lastDispatchedDateKey,
      lastError: this.lastError,
      lastSummary: this.lastSummary
        ? {
            reportDateIst: this.lastSummary.reportDateIst,
            profilesRefreshed: this.lastSummary.profilesRefreshed,
            profilesFailed: this.lastSummary.profilesFailed,
            facultyRecipients: this.lastSummary.facultyRecipients,
            notificationsSent: this.lastSummary.notificationsSent,
            leetcodeSolved: this.lastSummary.totals.leetcodeSolved,
            codeforcesSolved: this.lastSummary.totals.codeforcesSolved,
          }
        : null,
    };
  }

  /**
   * Called every 60s by JobScheduler. Runs once per IST calendar day at 22:00 IST (10:00 PM).
   */
  static async runIfDueAt10PmIst(now: Date = new Date()): Promise<NightlyReportSummary | null> {
    if (!ENV.SUPABASE_URL || !ENV.SUPABASE_SERVICE_ROLE_KEY) {
      return null;
    }

    const ist = getIstClockParts(now);
    if (ist.hour !== 22) {
      return null;
    }
    if (this.lastDispatchedDateKey === ist.dateKey || this.isRunning) {
      return null;
    }

    return this.executeNightlyCodingReport({
      mode: 'scheduled_10pm_ist',
      now,
      force: false,
    });
  }

  static async executeNightlyCodingReport(options?: {
    mode?: 'scheduled_10pm_ist' | 'manual_admin';
    now?: Date;
    force?: boolean;
    skipRemoteSync?: boolean;
    deps?: Partial<NightlyReportDependencies>;
  }): Promise<NightlyReportSummary> {
    const mode = options?.mode || 'manual_admin';
    const now = options?.now || new Date();
    const force = options?.force ?? (mode === 'manual_admin');
    const ist = getIstClockParts(now);

    const baseDeps = createSupabaseDependencies();
    const deps: NightlyReportDependencies = {
      ...baseDeps,
      ...(options?.deps || {}),
    };

    if (this.isRunning) {
      return {
        reportDateIst: ist.dateKey,
        triggeredAt: now.toISOString(),
        mode,
        skippedReason: 'ALREADY_RUNNING',
        profilesRefreshed: 0,
        profilesFailed: 0,
        studentCount: 0,
        facultyRecipients: 0,
        notificationsSent: 0,
        totals: {
          leetcodeSolved: 0,
          leetcodeLinkedStudents: 0,
          codeforcesSolved: 0,
          codeforcesLinkedStudents: 0,
        },
        departmentSummary: [],
        topPerformers: [],
        message: 'Nightly coding sync and report job is already running.',
        errors: [],
      };
    }

    this.isRunning = true;
    const errors: string[] = [];

    try {
      if (!force) {
        const alreadySent = await deps.hasNotificationForDate(ist.dateKey);
        if (alreadySent) {
          this.lastDispatchedDateKey = ist.dateKey;
          return {
            reportDateIst: ist.dateKey,
            triggeredAt: now.toISOString(),
            mode,
            skippedReason: 'ALREADY_DISPATCHED_TODAY',
            profilesRefreshed: 0,
            profilesFailed: 0,
            studentCount: 0,
            facultyRecipients: 0,
            notificationsSent: 0,
            totals: {
              leetcodeSolved: 0,
              leetcodeLinkedStudents: 0,
              codeforcesSolved: 0,
              codeforcesLinkedStudents: 0,
            },
            departmentSummary: [],
            topPerformers: [],
            message: `Daily coding report for ${ist.dateKey} (IST) was already delivered.`,
            errors: [],
          };
        }
      }

      const profiles = await deps.fetchProfiles();
      const activeProfiles = profiles.filter((p) => p.is_active !== false);
      const students = activeProfiles.filter((p) => p.role === 'student');
      const faculties = activeProfiles.filter((p) => p.role === 'faculty');
      const studentMap = new Map(students.map((s) => [s.id, s]));

      let codingProfiles = await deps.fetchCodingProfiles();
      let profilesRefreshed = 0;
      let profilesFailed = 0;

      // 1. Automated Nightly Sync across verified student coding profiles
      if (!options?.skipRemoteSync) {
        for (const cp of codingProfiles) {
          if (!studentMap.has(cp.student_id)) continue;
          const platformKey = String(cp.platform || '').trim().toLowerCase();
          const supportedPlatform = DB_PLATFORM_TO_SUPPORTED[platformKey];
          const handle = String(cp.handle_or_url || '').trim();
          if (!supportedPlatform || !handle || handle === 'pending') continue;

          try {
            const stats = await deps.fetchStats(supportedPlatform, handle);
            if (stats.success) {
              await deps.persistStats(cp.student_id, platformKey, stats);
              cp.total_solved = Math.max(0, Math.round(stats.solvedCount || 0));
              profilesRefreshed += 1;
            } else {
              profilesFailed += 1;
              errors.push(`${supportedPlatform}/${handle}: ${stats.error || 'Sync failed'}`);
            }
          } catch (err: any) {
            profilesFailed += 1;
            errors.push(`${supportedPlatform}/${handle}: ${err?.message || 'Unexpected error'}`);
          }
        }
      }

      // 2. Aggregate student LeetCode & Codeforces totals + Department summary
      const perStudentCounts = new Map<string, { leetcode: number; codeforces: number }>();
      let leetcodeSolved = 0;
      let codeforcesSolved = 0;
      const lcStudentSet = new Set<string>();
      const cfStudentSet = new Set<string>();

      for (const cp of codingProfiles) {
        if (!studentMap.has(cp.student_id)) continue;
        const platform = String(cp.platform || '').toLowerCase();
        const solved = Math.max(0, Number(cp.total_solved || 0));
        const current = perStudentCounts.get(cp.student_id) || { leetcode: 0, codeforces: 0 };

        if (platform === 'leetcode') {
          current.leetcode = Math.max(current.leetcode, solved);
          lcStudentSet.add(cp.student_id);
        } else if (platform === 'codeforces') {
          current.codeforces = Math.max(current.codeforces, solved);
          cfStudentSet.add(cp.student_id);
        }
        perStudentCounts.set(cp.student_id, current);
      }

      const deptAgg = new Map<
        string,
        { students: number; leetcodeSolved: number; codeforcesSolved: number }
      >();

      const leaderboardRows: Array<{
        name: string;
        department: string;
        leetcodeSolved: number;
        codeforcesSolved: number;
        combined: number;
      }> = [];

      for (const student of students) {
        const counts = perStudentCounts.get(student.id) || { leetcode: 0, codeforces: 0 };
        leetcodeSolved += counts.leetcode;
        codeforcesSolved += counts.codeforces;

        const deptName = (student.department || 'Unassigned').trim() || 'Unassigned';
        const dEntry = deptAgg.get(deptName) || {
          students: 0,
          leetcodeSolved: 0,
          codeforcesSolved: 0,
        };
        dEntry.students += 1;
        dEntry.leetcodeSolved += counts.leetcode;
        dEntry.codeforcesSolved += counts.codeforces;
        deptAgg.set(deptName, dEntry);

        leaderboardRows.push({
          name: student.full_name || 'Student',
          department: deptName,
          leetcodeSolved: counts.leetcode,
          codeforcesSolved: counts.codeforces,
          combined: counts.leetcode + counts.codeforces,
        });
      }

      const departmentSummary = Array.from(deptAgg.entries())
        .map(([department, d]) => ({ department, ...d }))
        .sort((a, b) => b.leetcodeSolved + b.codeforcesSolved - (a.leetcodeSolved + a.codeforcesSolved));

      const topPerformers = leaderboardRows
        .sort((a, b) => b.combined - a.combined)
        .slice(0, 3)
        .map(({ name, department, leetcodeSolved: lc, codeforcesSolved: cf }) => ({
          name,
          department,
          leetcodeSolved: lc,
          codeforcesSolved: cf,
        }));

      const deptLines = departmentSummary
        .slice(0, 4)
        .map((d) => `${d.department} (${d.students}): LC ${d.leetcodeSolved} · CF ${d.codeforcesSolved}`)
        .join(' | ');

      const topLine = topPerformers
        .map((t, idx) => `#${idx + 1} ${t.name} (${t.department}: LC ${t.leetcodeSolved}, CF ${t.codeforcesSolved})`)
        .join('; ');

      const message = [
        `Daily 10:00 PM IST Coding Summary (${ist.dateKey}): ${students.length} students tracked.`,
        `LeetCode Total: ${leetcodeSolved} solved (${lcStudentSet.size} linked) | Codeforces Total: ${codeforcesSolved} solved (${cfStudentSet.size} linked).`,
        deptLines ? `By Department: ${deptLines}.` : '',
        topLine ? `Top Solvers: ${topLine}.` : '',
        `Nightly sync refreshed ${profilesRefreshed} coding handles (${profilesFailed} skipped/failed).`,
      ]
        .filter(Boolean)
        .join(' ');

      const referenceId = `daily-coding-report-${ist.dateKey}`;
      const notificationRows = faculties.map((faculty) => ({
        recipient_id: faculty.id,
        title: `10:00 PM Daily Coding Report (${ist.dateKey})`,
        message,
        type: 'announcement' as const,
        is_read: false,
        reference_id: referenceId,
        metadata: {
          reportDateIst: ist.dateKey,
          studentCount: students.length,
          leetcodeSolved,
          codeforcesSolved,
          profilesRefreshed,
          topPerformers,
        },
      }));

      const notificationsSent = await deps.insertNotifications(notificationRows);

      const summary: NightlyReportSummary = {
        reportDateIst: ist.dateKey,
        triggeredAt: now.toISOString(),
        mode,
        profilesRefreshed,
        profilesFailed,
        studentCount: students.length,
        facultyRecipients: faculties.length,
        notificationsSent,
        totals: {
          leetcodeSolved,
          leetcodeLinkedStudents: lcStudentSet.size,
          codeforcesSolved,
          codeforcesLinkedStudents: cfStudentSet.size,
        },
        departmentSummary,
        topPerformers,
        message,
        errors,
      };

      this.lastRunAt = now.toISOString();
      this.lastDispatchedDateKey = ist.dateKey;
      this.lastSummary = summary;
      this.lastError = errors.length > 0 ? errors.slice(0, 5).join('; ') : null;

      console.log(
        `[NightlyCodingReportService] Completed ${ist.dateKey} (${mode}): refreshed=${profilesRefreshed}, LC=${leetcodeSolved}, CF=${codeforcesSolved}, facultyNotified=${notificationsSent}`
      );

      return summary;
    } catch (err: any) {
      this.lastRunAt = now.toISOString();
      this.lastError = err?.message || 'Nightly report execution error';
      throw err;
    } finally {
      this.isRunning = false;
    }
  }
}
