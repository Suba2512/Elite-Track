import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBatchShortLabel,
  getAvailableBatches,
  inferBatchYearFromRollNo,
  isCommandTargetedToStudent,
  matchesBatchAndForum,
  normalizeBatchYear,
} from './batchUtils';
import { computeLeaderboard } from './leaderboardLogic';
import { MentorCommand, StudentRecord } from '../types';

function makeStudent(overrides: Partial<StudentRecord> = {}): StudentRecord {
  return {
    id: 'stu-1',
    name: 'Test Student',
    rollNo: '22CS001',
    department: 'Computer Science & Engineering',
    email: 'test@nec.edu.in',
    avatarUrl: '',
    careerObjective: '',
    whatsappNumber: '',
    whatsappConsent: false,
    inAppNotifications: true,
    streakDays: 5,
    weeklyTargetSolved: 15,
    weeklyCurrentSolved: 10,
    totalSolved: 100,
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

test('inferBatchYearFromRollNo detects cohort from roll prefix', () => {
  assert.equal(inferBatchYearFromRollNo('22CS001'), '2022 - 2026');
  assert.equal(inferBatchYearFromRollNo('23CS045'), '2023 - 2027');
  assert.equal(inferBatchYearFromRollNo('24IT019'), '2024 - 2028');
  assert.equal(inferBatchYearFromRollNo('25AD012'), '2025 - 2029');
});

test('normalizeBatchYear and formatBatchShortLabel normalize variants', () => {
  assert.equal(normalizeBatchYear('2027'), '2023 - 2027');
  assert.equal(normalizeBatchYear('2023-2027'), '2023 - 2027');
  assert.equal(formatBatchShortLabel('2023 - 2027'), 'Batch 2027');
  assert.equal(formatBatchShortLabel(undefined, '24CS010'), 'Batch 2028');
});

test('matchesBatchAndForum isolates upcoming batches and separate forums', () => {
  const senior = makeStudent({
    id: 's1',
    rollNo: '22CS001',
    batchYear: '2022 - 2026',
    forumName: 'Elite Placement Forum',
  });
  const junior = makeStudent({
    id: 's2',
    rollNo: '23CS015',
    batchYear: '2023 - 2027',
    forumName: 'Junior Coding Forum',
  });

  assert.equal(matchesBatchAndForum(senior, '2022 - 2026', 'All'), true);
  assert.equal(matchesBatchAndForum(junior, '2022 - 2026', 'All'), false);
  assert.equal(matchesBatchAndForum(junior, '2023 - 2027', 'Junior Coding Forum'), true);
  assert.equal(matchesBatchAndForum(junior, '2023 - 2027', 'Elite Placement Forum'), false);

  const batches = getAvailableBatches([senior, junior]);
  assert.ok(batches.includes('2022 - 2026'));
  assert.ok(batches.includes('2023 - 2027'));
});

test('computeLeaderboard isolates leaderboard rankings by batch and forum', () => {
  const senior = makeStudent({
    id: 'senior',
    name: 'Senior Topper',
    rollNo: '22CS001',
    batchYear: '2022 - 2026',
    forumName: 'Elite Placement Forum',
    totalSolved: 500,
    platforms: [{ id: '1', platform: 'LeetCode', handle: 's', url: '', solvedCount: 500, easySolved: 200, mediumSolved: 200, hardSolved: 100, secondaryLabel: '', secondaryValue: '', verificationType: 'Auto-verified', lastSynced: '', syncStatus: 'synced' }],
  });
  const junior = makeStudent({
    id: 'junior',
    name: 'Junior Topper',
    rollNo: '23CS001',
    batchYear: '2023 - 2027',
    forumName: 'Junior Coding Forum',
    totalSolved: 120,
    platforms: [{ id: '2', platform: 'LeetCode', handle: 'j', url: '', solvedCount: 120, easySolved: 80, mediumSolved: 35, hardSolved: 5, secondaryLabel: '', secondaryValue: '', verificationType: 'Auto-verified', lastSynced: '', syncStatus: 'synced' }],
  });

  const batch2027 = computeLeaderboard([senior, junior], { batchYear: '2023 - 2027' });
  assert.equal(batch2027.length, 1);
  assert.equal(batch2027[0].student.id, 'junior');
  assert.equal(batch2027[0].rank, 1);

  const eliteForum = computeLeaderboard([senior, junior], { forumName: 'Elite Placement Forum' });
  assert.equal(eliteForum.length, 1);
  assert.equal(eliteForum[0].student.id, 'senior');
});

test('isCommandTargetedToStudent isolates directives by batch and forum', () => {
  const senior = makeStudent({ id: 's1', department: 'Computer Science & Engineering', rollNo: '22CS001', batchYear: '2022 - 2026', forumName: 'Elite Placement Forum' });
  const junior = makeStudent({ id: 's2', department: 'Computer Science & Engineering', rollNo: '23CS001', batchYear: '2023 - 2027', forumName: 'Junior Coding Forum' });

  const batchCmd: MentorCommand = {
    id: 'cmd-1',
    title: 'Senior System Design Prep',
    description: 'Only for 2026 batch',
    dueDate: 'Dec 10',
    assignedBy: 'Mentor',
    assignedByRole: 'Faculty',
    targetType: 'all',
    targetBatchYear: '2022 - 2026',
    targetForumName: 'Elite Placement Forum',
    attachments: [],
    createdAt: 'Today',
    myStatus: 'Not started',
    myComment: '',
    studentReplies: [],
  };

  assert.equal(isCommandTargetedToStudent(batchCmd, senior), true);
  assert.equal(isCommandTargetedToStudent(batchCmd, junior), false);
});
