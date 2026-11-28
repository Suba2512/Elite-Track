import { PersistentContest, ContestReminder } from '../types';
import { supabase, isSupabaseConfigured } from './supabaseClient';

const LOCAL_CONTEST_KEY = 'elite_track_persistent_contests';
const LOCAL_REMINDER_KEY = 'elite_track_contest_reminders';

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

  // 1. Codeforces Contests
  try {
    const res = await fetch('https://codeforces.com/api/contest.list?gym=false', {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const json = await res.json();
      if (json.status === 'OK' && Array.isArray(json.result)) {
        // Take upcoming, ongoing, and recently completed (last 10 days)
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

  // 2. LeetCode Weekly / Biweekly Contests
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
    const res = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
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

  // 3. CodeChef Starters Contests
  try {
    const res = await fetch('https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all', {
      headers: { Accept: 'application/json' },
    });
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

  return contests;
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
      // Upsert into Supabase
      if (liveContests.length > 0) {
        const payload = liveContests.map((c) => ({
          id: c.id,
          external_id: c.externalId,
          platform: c.platform,
          title: c.title,
          url: c.url,
          start_time: c.startTime,
          end_time: c.endTime,
          duration_minutes: c.durationMinutes,
          status: c.status,
          last_synced_at: c.lastSyncedAt,
        }));

        await supabase.from('contests').upsert(payload, { onConflict: 'id' });
      }

      // Fetch all contests including completed historical ones
      const { data, error } = await supabase
        .from('contests')
        .select('*')
        .order('start_time', { ascending: false });

      if (!error && data && data.length > 0) {
        return data.map((d: any) => ({
          id: d.id,
          externalId: d.external_id,
          platform: d.platform,
          title: d.title,
          url: d.url,
          startTime: d.start_time,
          endTime: d.end_time,
          durationMinutes: d.duration_minutes,
          status: determineContestStatus(d.start_time, d.end_time),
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

  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.from('contest_reminders').upsert(
        {
          id: reminderId,
          contest_id: contestId,
          student_id: studentId,
          reminder_interval: interval,
          dispatched: false,
        },
        { onConflict: 'id' }
      );
      if (!error) return true;
    } catch (e) {
      console.warn('[ContestSync] Failed to persist reminder in Supabase:', e);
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
