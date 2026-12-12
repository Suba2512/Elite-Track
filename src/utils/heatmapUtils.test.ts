import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRollingYearMonths,
  buildSingleMonthRows,
  computeHeatmapStats,
  formatHeatmapTooltipDate,
  getHeatmapLevel,
  getHeatmapPeriodOptions,
  resolveStudentDailyMap,
} from './heatmapUtils';
import { StudentRecord } from '../types';

function makeStudent(overrides: Partial<StudentRecord> = {}): StudentRecord {
  return {
    id: 'stu-1',
    name: 'Test Student',
    rollNo: '25CS001',
    department: 'Computer Science & Engineering',
    email: 'test@nec.edu.in',
    avatarUrl: '',
    careerObjective: '',
    whatsappNumber: '',
    whatsappConsent: false,
    inAppNotifications: true,
    streakDays: 6,
    weeklyTargetSolved: 15,
    weeklyCurrentSolved: 10,
    totalSolved: 0,
    contestsCount: 2,
    hackathonsCount: 1,
    commandsCompleted: 1,
    commandsTotal: 2,
    activeStatus: 'Active this week',
    lastActive: 'Today',
    platforms: [],
    weeklyActivity: [],
    cumulativeHistory: [],
    ...overrides,
  };
}

test('getHeatmapLevel maps solve counts to 5 theme intensity levels', () => {
  assert.equal(getHeatmapLevel(0), 0);
  assert.equal(getHeatmapLevel(1), 1);
  assert.equal(getHeatmapLevel(3), 2);
  assert.equal(getHeatmapLevel(6), 3);
  assert.equal(getHeatmapLevel(9), 4);
});

test('getHeatmapPeriodOptions returns Current plus 12 chronological month options', () => {
  const ref = new Date(2026, 11, 7); // Dec 7, 2026
  const options = getHeatmapPeriodOptions(ref);
  assert.equal(options[0].value, 'current');
  assert.equal(options[0].label, 'Current');
  assert.equal(options[1].value, '2026-12');
  assert.equal(options[1].label, 'December 2026');
  assert.equal(options.length, 13);
});

test('resolveStudentDailyMap merges live LeetCode and Codeforces calendars per day', () => {
  const stu = makeStudent({
    platforms: [
      {
        id: 'lc',
        platform: 'LeetCode',
        handle: 'coder',
        url: '',
        solvedCount: 100,
        secondaryLabel: '',
        secondaryValue: '',
        verificationType: 'Auto-verified',
        lastSynced: '',
        syncStatus: 'synced',
        submissionCalendar: { '2026-12-05': 3, '2026-12-06': 2 },
      },
      {
        id: 'cf',
        platform: 'Codeforces',
        handle: 'coder_cf',
        url: '',
        solvedCount: 50,
        secondaryLabel: '',
        secondaryValue: '',
        verificationType: 'Auto-verified',
        lastSynced: '',
        syncStatus: 'synced',
        submissionCalendar: { '2026-12-05': 4, '2026-12-07': 1 },
      },
    ],
  });

  const { entries, isLiveSynced } = resolveStudentDailyMap(stu);
  assert.equal(isLiveSynced, true);
  assert.deepEqual(entries['2026-12-05'], { date: '2026-12-05', leetcode: 3, codeforces: 4 });
  assert.deepEqual(entries['2026-12-06'], { date: '2026-12-06', leetcode: 2, codeforces: 0 });
  assert.deepEqual(entries['2026-12-07'], { date: '2026-12-07', leetcode: 0, codeforces: 1 });
});

test('resolveStudentDailyMap excludes activity before each platform was linked', () => {
  const stu = makeStudent({
    dailySubmissions: {
      '2026-12-05': { date: '2026-12-05', leetcode: 2, codeforces: 3 },
      '2026-12-06': { date: '2026-12-06', leetcode: 4, codeforces: 1 },
      '2026-12-07': { date: '2026-12-07', leetcode: 3, codeforces: 2 },
    },
    platforms: [
      {
        id: 'lc',
        platform: 'LeetCode',
        handle: 'coder',
        url: '',
        solvedCount: 100,
        secondaryLabel: '',
        secondaryValue: '',
        verificationType: 'Auto-verified',
        lastSynced: '',
        syncStatus: 'synced',
        linkedAt: '2026-12-06T18:30:00.000Z',
        submissionCalendar: { '2026-12-06': 4, '2026-12-07': 3 },
      },
      {
        id: 'cf',
        platform: 'Codeforces',
        handle: 'coder_cf',
        url: '',
        solvedCount: 50,
        secondaryLabel: '',
        secondaryValue: '',
        verificationType: 'Auto-verified',
        lastSynced: '',
        syncStatus: 'synced',
        linkedAt: '2026-12-05T19:00:00.000Z',
        submissionCalendar: { '2026-12-05': 3, '2026-12-06': 1 },
      },
    ],
  });

  const { entries } = resolveStudentDailyMap(stu, {
    '2026-12-05': { date: '2026-12-05', leetcode: 2, codeforces: 3 },
    '2026-12-06': { date: '2026-12-06', leetcode: 4, codeforces: 1 },
    '2026-12-07': { date: '2026-12-07', leetcode: 3, codeforces: 2 },
  });

  assert.equal(entries['2026-12-05'], undefined);
  assert.deepEqual(entries['2026-12-06'], { date: '2026-12-06', leetcode: 0, codeforces: 1 });
  assert.deepEqual(entries['2026-12-07'], { date: '2026-12-07', leetcode: 3, codeforces: 2 });
});

test('resolveStudentDailyMap suppresses stale activity after a successful empty sync', () => {
  const stu = makeStudent({
    dailySubmissions: {
      '2026-12-05': { date: '2026-12-05', leetcode: 2, codeforces: 0 },
    },
    platforms: [
      {
        id: 'lc',
        platform: 'LeetCode',
        handle: 'coder',
        url: '',
        solvedCount: 100,
        secondaryLabel: '',
        secondaryValue: '',
        verificationType: 'Auto-verified',
        lastSynced: '',
        syncStatus: 'synced',
        submissionCalendar: { '2026-12-05': 2 },
      },
    ],
  });

  const { entries, isLiveSynced } = resolveStudentDailyMap(stu, {}, { leetcode: true, codeforces: false });
  assert.deepEqual(entries, {});
  assert.equal(isLiveSynced, true);
});

test('resolveStudentDailyMap does not invent activity from aggregate solve totals', () => {
  const stu = makeStudent({
    streakDays: 12,
    platforms: [
      {
        id: 'lc',
        platform: 'LeetCode',
        handle: 'coder',
        url: '',
        solvedCount: 500,
        secondaryLabel: '',
        secondaryValue: '',
        verificationType: 'Auto-verified',
        lastSynced: '',
        syncStatus: 'synced',
      },
    ],
  });

  const { entries, isLiveSynced } = resolveStudentDailyMap(stu);
  assert.deepEqual(entries, {});
  assert.equal(isLiveSynced, false);
});

test('buildRollingYearMonths and buildSingleMonthRows compute accurate monthly & yearly stats', () => {
  const ref = new Date(2026, 11, 7);
  const dailyMap = {
    '2026-12-05': { date: '2026-12-05', leetcode: 3, codeforces: 2 },
    '2026-12-06': { date: '2026-12-06', leetcode: 1, codeforces: 1 },
    '2026-11-10': { date: '2026-11-10', leetcode: 4, codeforces: 0 },
  };

  const blocks = buildRollingYearMonths(dailyMap, ref);
  assert.equal(blocks.length, 12);
  assert.equal(blocks[0].label, 'Jan');
  assert.equal(blocks[11].label, 'Dec');

  const decMonth = buildSingleMonthRows(dailyMap, '2026-12', ref);
  assert.equal(decMonth.fullLabel, 'December 2026');
  const decStats = computeHeatmapStats(decMonth.rows.flat());
  assert.equal(decStats.totalSolves, 7);
  assert.equal(decStats.leetcodeTotal, 4);
  assert.equal(decStats.codeforcesTotal, 3);
  assert.equal(decStats.activeDays, 2);
  assert.equal(decStats.maxStreak, 2);
  assert.equal(formatHeatmapTooltipDate('2026-12-07'), 'Mon, Dec 7, 2026');
});
