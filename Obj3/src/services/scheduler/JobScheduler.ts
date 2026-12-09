import { execute } from '../../db/database.js';
import { ENV } from '../../config/env.js';
import { DiscoveryEngine } from '../discovery/DiscoveryEngine.js';
import { ReminderScheduler } from '../reminders/ReminderScheduler.js';
import { NightlyCodingReportService } from './NightlyCodingReportService.js';

export class JobScheduler {
  private static discoveryEngine = new DiscoveryEngine();
  private static timers: NodeJS.Timeout[] = [];
  private static isDiscoveryRunning = false;
  private static isReminderRunning = false;
  private static schedulerStartedAt: string | null = null;
  private static lastDiscoveryRunAt: string | null = null;
  private static lastDiscoveryDurationMs: number | null = null;
  private static lastDiscoveryError: string | null = null;
  private static lastReminderRunAt: string | null = null;

  static startAllJobs(): void {
    console.log('[JobScheduler] Initializing automated background schedules...');
    this.schedulerStartedAt = new Date().toISOString();

    // 0. Expire any stale past-deadline opportunities immediately on startup
    this.expireStaleOpportunities();

    // Run a non-blocking live discovery refresh right after server startup so data is immediately current
    const startupTimer = setTimeout(() => {
      void this.safeRunDiscovery('all');
    }, 2500);
    this.timers.push(startupTimer);

    // 1. Hackathons discovery interval
    const hackathonIntervalMs = ENV.DISCOVERY_INTERVAL_HACKATHONS_MINUTES * 60 * 1000;
    const hackathonTimer = setInterval(async () => {
      this.expireStaleOpportunities();
      await this.safeRunDiscovery('hackathon');
    }, hackathonIntervalMs);
    this.timers.push(hackathonTimer);

    // 2. Rated contests discovery interval
    const contestIntervalMs = ENV.DISCOVERY_INTERVAL_CONTESTS_MINUTES * 60 * 1000;
    const contestTimer = setInterval(async () => {
      this.expireStaleOpportunities();
      await this.safeRunDiscovery('contest');
    }, contestIntervalMs);
    this.timers.push(contestTimer);

    // 3. Reminder & expiration sweep monitor
    const reminderIntervalMs = Math.min(ENV.REMINDERS_INTERVAL_MINUTES, 15) * 60 * 1000;
    const reminderTimer = setInterval(async () => {
      this.expireStaleOpportunities();
      await this.safeRunReminders();
    }, reminderIntervalMs);
    this.timers.push(reminderTimer);

    // 4. Nightly coding refresh & 10:00 PM IST faculty daily report monitor (checks IST clock every 60s)
    const nightlyTimer = setInterval(() => {
      void NightlyCodingReportService.runIfDueAt10PmIst().catch((err) => {
        console.error('[JobScheduler] Nightly 10PM IST report monitor error:', err);
      });
    }, 60 * 1000);
    this.timers.push(nightlyTimer);

    console.log(
      `[JobScheduler] Scheduled: Startup sync + Hackathons (${ENV.DISCOVERY_INTERVAL_HACKATHONS_MINUTES}m), Contests (${ENV.DISCOVERY_INTERVAL_CONTESTS_MINUTES}m), Reminders (${ENV.REMINDERS_INTERVAL_MINUTES}m), Nightly Coding Report (22:00 IST)`
    );
  }

  static expireStaleOpportunities(): void {
    try {
      const nowIso = new Date().toISOString();
      execute(
        `UPDATE opportunities
         SET event_status = 'Expired', updated_at = ?
         WHERE datetime(registration_deadline) < datetime(?)
           AND event_status NOT IN ('Expired', 'Completed', 'Cancelled')`,
        [nowIso, nowIso]
      );
    } catch (err) {
      console.warn('[JobScheduler] Expiration sweep skipped:', err);
    }
  }

  static stopAllJobs(): void {
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
    console.log('[JobScheduler] All automated schedules stopped.');
  }

  static async safeRunDiscovery(categoryFilter?: 'hackathon' | 'contest' | 'all'): Promise<void> {
    if (this.isDiscoveryRunning) {
      console.log('[JobScheduler] Discovery job already running. Skipping overlap.');
      return;
    }
    this.isDiscoveryRunning = true;
    try {
      console.log(`[JobScheduler] Starting scheduled discovery (${categoryFilter || 'all'})...`);
      const summary = await this.discoveryEngine.runDiscovery();
      this.lastDiscoveryRunAt = new Date().toISOString();
      this.lastDiscoveryDurationMs = summary.durationMs;
      this.lastDiscoveryError = summary.errors.length > 0 ? summary.errors.join('; ') : null;
      console.log(
        `[JobScheduler] Scheduled discovery completed: found=${summary.totalFound}, created=${summary.totalCreated}, updated=${summary.totalUpdated}, duration=${summary.durationMs}ms`
      );
    } catch (err: any) {
      this.lastDiscoveryRunAt = new Date().toISOString();
      this.lastDiscoveryError = err?.message || 'Discovery job execution error';
      console.error('[JobScheduler] Error during scheduled discovery:', err);
    } finally {
      this.isDiscoveryRunning = false;
    }
  }

  static async safeRunReminders(): Promise<void> {
    if (this.isReminderRunning) return;
    this.isReminderRunning = true;
    try {
      const res = await ReminderScheduler.processDueReminders();
      this.lastReminderRunAt = new Date().toISOString();
      if (res.processedCount > 0) {
        console.log(`[JobScheduler] Processed ${res.processedCount} due reminders.`);
      }
    } catch (err) {
      console.error('[JobScheduler] Error processing due reminders:', err);
    } finally {
      this.isReminderRunning = false;
    }
  }

  static getStatus() {
    return {
      startedAt: this.schedulerStartedAt,
      activeTimers: this.timers.length,
      isDiscoveryRunning: this.isDiscoveryRunning,
      isReminderRunning: this.isReminderRunning,
      lastDiscoveryRunAt: this.lastDiscoveryRunAt,
      lastDiscoveryDurationMs: this.lastDiscoveryDurationMs,
      lastDiscoveryError: this.lastDiscoveryError,
      lastReminderRunAt: this.lastReminderRunAt,
      nightlyReport: NightlyCodingReportService.getStatus(),
      intervalsMinutes: {
        hackathons: ENV.DISCOVERY_INTERVAL_HACKATHONS_MINUTES,
        contests: ENV.DISCOVERY_INTERVAL_CONTESTS_MINUTES,
        reminders: Math.min(ENV.REMINDERS_INTERVAL_MINUTES, 15),
      },
    };
  }
}
