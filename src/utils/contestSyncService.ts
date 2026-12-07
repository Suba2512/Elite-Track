import { PersistentContest, ContestReminder } from '../types';
import { supabase, isSupabaseConfigured } from './supabaseClient';

const LOCAL_CONTEST_KEY = 'elite_track_persistent_contests';
const LOCAL_REMINDER_KEY = 'elite_track_contest_reminders';

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 3500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Synchronous instant snapshot from localStorage or recurring schedule so UI never blocks.
 */
export function getInstantContestsSnapshot(): PersistentContest[] {
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem(LOCAL_CONTEST_KEY);
    if (stored) {
      try {
        const parsed: PersistentContest[] = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((c) => ({
            ...c,
            status: determineContestStatus(c.startTime, c.endTime),
          }));
        }
      } catch {
        // Ignore malformed local cache
      }
    }
  }
  return generateRecurringContests();
}

/**
 * Calculates current contest status based on start and end timestamps.
 * Preserves historical records as 'completed'.
 */
export function determineContestStatus(startTimeStr: string, endTimeStr: string): 'upcoming' | 'ongoing' | 'completed' {
  const now = Date.now();
  const start = new Date(startTimeStr).getTime();
  const end = new Date(endTimeStr).getTime();

  if (now < start) return 'upcoming';
  if (now >= start && now <= end) return 'ongoing';
  return 'completed';
}

/**
 * Fetches official contests from public APIs:
 * - Codeforces (official API)
 * - LeetCode (GraphQL contest feed)
 * - CodeChef (official public API)
 */
export async function fetchLiveContestsFromAPIs(): Promise<PersistentContest[]> {
  const contests: PersistentContest[] = [];
  const now = new Date();

  const cfPromise = (async () => {
    try {
      const res = await fetchWithTimeout('https://codeforces.com/api/contest.list?gym=false', {
        headers: { Accept: 'application/json' },
      }, 3500);
      if (res.ok) {
        const json = await res.json();
        if (json.status === 'OK' && Array.isArray(json.result)) {
          const cfContests = json.result.filter((c: any) => {
            if (c.phase === 'BEFORE' || c.phase === 'CODING') return true;
            if (c.startTimeSeconds && Date.now() - c.startTimeSeconds * 1000 < 10 * 86400000) return true;
            return false;
          });

          for (const c of cfContests.slice(0, 15)) {
            const startTime = new Date(c.startTimeSeconds * 1000).toISOString();
            const endTime = new Date((c.startTimeSeconds + c.durationSeconds) * 1000).toISOString();
            const durationMinutes = Math.round(c.durationSeconds / 60);

            contests.push({
              id: `cf-${c.id}`,
              externalId: String(c.id),
              platform: 'Codeforces',
              title: c.name,
              url: `https://codeforces.com/contest/${c.id}`,
              startTime,
              endTime,
              durationMinutes,
              status: determineContestStatus(startTime, endTime),
              lastSyncedAt: now.toISOString(),
            });
          }
        }
      }
    } catch (err) {
      console.warn('[ContestSync] Codeforces sync failed, using cached/stored:', err);
    }
  })();

  const lcPromise = (async () => {
    try {
      const query = `
        query upcomingContests {
          topTwoContests {
            title
            titleSlug
            startTime
            duration
          }
        }
      `;
      const res = await fetchWithTimeout('https://leetcode.com/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      }, 3500);
      if (res.ok) {
        const json = await res.json();
        const topTwo = json.data?.topTwoContests || [];
        for (const lc of topTwo) {
          const startTime = new Date(lc.startTime * 1000).toISOString();
          const endTime = new Date((lc.startTime + lc.duration) * 1000).toISOString();
          const durationMinutes = Math.round(lc.duration / 60);

          contests.push({
            id: `lc-${lc.titleSlug}`,
            externalId: lc.titleSlug,
            platform: 'LeetCode',
            title: lc.title,
            url: `https://leetcode.com/contest/${lc.titleSlug}`,
            startTime,
            endTime,
            durationMinutes,
            status: determineContestStatus(startTime, endTime),
            lastSyncedAt: now.toISOString(),
          });
        }
      }
    } catch (err) {
      console.warn('[ContestSync] LeetCode sync failed, using cached/stored:', err);
    }
  })();

  const ccPromise = (async () => {
    try {
      const res = await fetchWithTimeout('https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all', {
        headers: { Accept: 'application/json' },
      }, 3500);
      if (res.ok) {
        const json = await res.json();
        const future = json.future_contests || [];
        const present = json.present_contests || [];
        const combined = [...present, ...future];

        for (const cc of combined.slice(0, 10)) {
          const start = new Date(cc.contest_start_date_iso || cc.contest_start_date).toISOString();
          const end = new Date(cc.contest_end_date_iso || cc.contest_end_date).toISOString();
          const durationMinutes = parseInt(cc.contest_duration, 10) || 120;

          contests.push({
            id: `cc-${cc.contest_code}`,
            externalId: cc.contest_code,
            platform: 'CodeChef',
            title: cc.contest_name,
            url: `https://www.codechef.com/${cc.contest_code}`,
            startTime: start,
            endTime: end,
            durationMinutes,
            status: determineContestStatus(start, end),
            lastSyncedAt: now.toISOString(),
          });
        }
      }
    } catch (err) {
      console.warn('[ContestSync] CodeChef sync failed, using cached/stored:', err);
    }
  })();

  await Promise.allSettled([cfPromise, lcPromise, ccPromise]);

  // 4. Merge universal recurring weekly schedules for LeetCode (Sundays 8:00 AM IST & alternate Sat 8:00 PM IST)
  // and CodeChef Starters (Wednesdays 8:00 PM IST) for December 2026 and surrounding months
  const recurringContests = generateRecurringContests();
  const contestMap = new Map<string, PersistentContest>();

  // Add recurring standard rounds first
  for (const rc of recurringContests) {
    contestMap.set(rc.id, rc);
  }

  // Overlay with live API entries
  for (const c of contests) {
    contestMap.set(c.id, c);
  }

  return Array.from(contestMap.values());
}

/**
 * Standard competitive programming weekly routine generator:
 * - LeetCode Weekly: Sundays 08:00 AM - 09:30 AM IST (02:30 - 04:00 UTC)
 * - LeetCode Biweekly: Alternate Saturdays 08:00 PM - 09:30 PM IST (14:30 - 16:00 UTC)
 * - CodeChef Starters: Wednesdays 08:00 PM - 10:00 PM IST (14:30 - 16:30 UTC)
 */
export function generateRecurringContests(): PersistentContest[] {
  const recurring: PersistentContest[] = [];
  const now = new Date();

  // Dynamically generate across a rolling 7-month window (-1 month to +5 months relative to current date)
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const monthTargets: { year: number; month: number }[] = [];
  for (let offset = -1; offset <= 5; offset++) {
    const d = new Date(currentYear, currentMonth + offset, 1);
    monthTargets.push({ year: d.getFullYear(), month: d.getMonth() });
  }

  let weeklyIndex = 425;
  let biweeklyIndex = 145;
  let starterIndex = 162;

  for (const { year, month } of monthTargets) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(Date.UTC(year, month, day));
      const dayOfWeek = d.getUTCDay(); // 0 is Sunday, 3 is Wednesday, 6 is Saturday

      // LeetCode Weekly Contest (Sunday 02:30 UTC = 08:00 AM IST)
      if (dayOfWeek === 0) {
        weeklyIndex++;
        const start = new Date(Date.UTC(year, month, day, 2, 30, 0));
        const end = new Date(Date.UTC(year, month, day, 4, 0, 0));
        recurring.push({
          id: `lc-weekly-${weeklyIndex}`,
          externalId: `weekly-contest-${weeklyIndex}`,
          platform: 'LeetCode',
          title: `LeetCode Weekly Contest ${weeklyIndex}`,
          url: `https://leetcode.com/contest/weekly-contest-${weeklyIndex}`,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          durationMinutes: 90,
          status: determineContestStatus(start.toISOString(), end.toISOString()),
          lastSyncedAt: now.toISOString(),
        });
      }

      // CodeChef Starters (Wednesday 14:30 UTC = 08:00 PM IST)
      if (dayOfWeek === 3) {
        starterIndex++;
        const start = new Date(Date.UTC(year, month, day, 14, 30, 0));
        const end = new Date(Date.UTC(year, month, day, 16, 30, 0));
        recurring.push({
          id: `cc-starters-${starterIndex}`,
          externalId: `START${starterIndex}`,
          platform: 'CodeChef',
          title: `CodeChef Starters ${starterIndex} (Div. 2, 3, 4)`,
          url: `https://www.codechef.com/START${starterIndex}`,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          durationMinutes: 120,
          status: determineContestStatus(start.toISOString(), end.toISOString()),
          lastSyncedAt: now.toISOString(),
        });
      }

      // LeetCode Biweekly Contest (Alternate Saturdays 14:30 UTC = 08:00 PM IST)
      if (dayOfWeek === 6 && (day % 2 === 0 || day <= 7)) {
        biweeklyIndex++;
        const start = new Date(Date.UTC(year, month, day, 14, 30, 0));
        const end = new Date(Date.UTC(year, month, day, 16, 0, 0));
        recurring.push({
          id: `lc-biweekly-${biweeklyIndex}`,
          externalId: `biweekly-contest-${biweeklyIndex}`,
          platform: 'LeetCode',
          title: `LeetCode Biweekly Contest ${biweeklyIndex}`,
          url: `https://leetcode.com/contest/biweekly-contest-${biweeklyIndex}`,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          durationMinutes: 90,
          status: determineContestStatus(start.toISOString(), end.toISOString()),
          lastSyncedAt: now.toISOString(),
        });
      }
    }
  }

  return recurring;
}

/**
 * Synchronizes contests into Supabase `public.contests` if configured,
 * otherwise merges and updates in localStorage.
 * Always retains past completed contests for historical records.
 */
export async function syncContests(): Promise<PersistentContest[]> {
  const liveContests = await fetchLiveContestsFromAPIs();

  if (isSupabaseConfigured && supabase) {
    try {
      // Upsert into Supabase using official schema columns (official_url, duration_seconds, platform+external_id key)
      if (liveContests.length > 0) {
        const payload = liveContests.map((c) => ({
          external_id: c.externalId,
          platform: c.platform,
          title: c.title,
          official_url: c.url || c.officialUrl || '#',
          start_time: c.startTime,
          end_time: c.endTime,
          duration_seconds: c.durationSeconds || (c.durationMinutes || 90) * 60,
          status: c.status,
          rating_type: c.ratingType || 'Rated',
          last_synced_at: c.lastSyncedAt,
        }));

        await supabase.from('contests').upsert(payload, { onConflict: 'platform,external_id' });
      }

      // Fetch all contests including completed historical ones
      const { data, error } = await supabase
        .from('contests')
        .select('*')
        .order('start_time', { ascending: false });

      if (!error && data && data.length > 0) {
        return data
          .filter((d: any) => String(d.platform || '').toLowerCase() !== 'codegalatta')
          .map((d: any) => ({
            id: d.id,
            externalId: d.external_id,
            platform: d.platform,
            title: d.title,
            url: d.official_url || d.url,
            officialUrl: d.official_url || d.url,
            startTime: d.start_time,
            endTime: d.end_time,
            durationSeconds: d.duration_seconds,
            durationMinutes: d.duration_seconds ? Math.round(d.duration_seconds / 60) : d.duration_minutes,
            status: determineContestStatus(d.start_time, d.end_time),
            ratingType: d.rating_type || 'Rated',
            lastSyncedAt: d.last_synced_at,
          }));
      }
    } catch (e) {
      console.warn('[ContestSync] Supabase sync error, falling back to local storage:', e);
    }
  }

  // Fallback to localStorage merge
  const existingStoredStr = typeof window !== 'undefined' ? localStorage.getItem(LOCAL_CONTEST_KEY) : null;
  const existingStored: PersistentContest[] = existingStoredStr ? JSON.parse(existingStoredStr) : [];

  // Merge live into existing so past contests are never lost
  const mergedMap = new Map<string, PersistentContest>();
  for (const c of existingStored) {
    mergedMap.set(c.id, {
      ...c,
      status: determineContestStatus(c.startTime, c.endTime),
    });
  }
  for (const c of liveContests) {
    mergedMap.set(c.id, c);
  }

  const merged = Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
  );

  if (typeof window !== 'undefined') {
    localStorage.setItem(LOCAL_CONTEST_KEY, JSON.stringify(merged));
  }

  return merged;
}

/**
 * Saves a student's contest reminder (10m, 30m, 1h, 1d)
 */
export async function scheduleContestReminder(
  contestId: string,
  studentId: string,
  interval: '10m' | '30m' | '1h' | '1d'
): Promise<boolean> {
  const reminderId = `rem-${studentId}-${contestId}-${interval}`;
  const offsetMap: Record<'10m' | '30m' | '1h' | '1d', number> = {
    '10m': 10,
    '30m': 30,
    '1h': 60,
    '1d': 1440,
  };
  const offsetMinutes = offsetMap[interval];
  const isUuidVal = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

  if (isSupabaseConfigured && supabase) {
    try {
      let resolvedContestUuid = isUuidVal(contestId) ? contestId : '';
      if (!resolvedContestUuid) {
        const { data: cRow } = await supabase
          .from('contests')
          .select('id, start_time')
          .eq('external_id', contestId)
          .maybeSingle();
        if (!cRow?.id) return false;
        resolvedContestUuid = cRow.id;
        const scheduledAt = new Date(new Date(cRow.start_time).getTime() - offsetMinutes * 60000).toISOString();
        const { error } = await supabase.from('contest_reminders').upsert(
          {
            student_id: studentId,
            contest_id: resolvedContestUuid,
            reminder_offset_minutes: offsetMinutes,
            channel: 'in_app',
            scheduled_at: scheduledAt,
            status: 'pending',
          },
          { onConflict: 'student_id,contest_id,reminder_offset_minutes,channel' }
        );
        return !error;
      }

      const { data: contestRow } = await supabase
        .from('contests')
        .select('start_time')
        .eq('id', resolvedContestUuid)
        .maybeSingle();
      if (!contestRow?.start_time) return false;

      const scheduledAt = new Date(new Date(contestRow.start_time).getTime() - offsetMinutes * 60000).toISOString();
      const { error } = await supabase.from('contest_reminders').upsert(
        {
          student_id: studentId,
          contest_id: resolvedContestUuid,
          reminder_offset_minutes: offsetMinutes,
          channel: 'in_app',
          scheduled_at: scheduledAt,
          status: 'pending',
        },
        { onConflict: 'student_id,contest_id,reminder_offset_minutes,channel' }
      );
      return !error;
    } catch (e) {
      console.warn('[ContestSync] Failed to persist reminder in Supabase:', e);
      return false;
    }
  }

  // Store in localStorage
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem(LOCAL_REMINDER_KEY);
    const reminders: ContestReminder[] = stored ? JSON.parse(stored) : [];
    const updated = reminders.filter((r) => r.id !== reminderId);
    updated.push({
      id: reminderId,
      contestId,
      studentId,
      reminderInterval: interval,
      reminderTime: new Date().toISOString(),
      dispatched: false,
    });
    localStorage.setItem(LOCAL_REMINDER_KEY, JSON.stringify(updated));
  }

  return true;
}

/**
 * Retrieves set reminders for a student
 */
export function getStudentContestReminders(studentId: string): ContestReminder[] {
  if (typeof window === 'undefined') return [];
  const stored = localStorage.getItem(LOCAL_REMINDER_KEY);
  if (!stored) return [];
  try {
    const list: ContestReminder[] = JSON.parse(stored);
    return list.filter((r) => r.studentId === studentId);
  } catch {
    return [];
  }
}
