import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildAssessmentReportCsvString,
  buildRawRowsFromExtracted,
  buildStudentAssessmentHistory,
  calculateNormalizedPoints,
  computeAssessmentReportSummary,
  computeIndividualAssessmentLeaderboard,
  computeOverallAssessmentLeaderboard,
  DEFAULT_SCORING_POLICY,
  parsePastedLeaderboardText,
  parseSpreadsheetBuffer,
  validateAssessmentImportRows,
  validateScoreInput,
} from './assessmentLogic';
import {
  AssessmentParticipant,
  AssessmentRecord,
  AssessmentResult,
  StudentRecord,
} from '../types';

const makeStudent = (id: string, name: string, rollNo: string, email: string): StudentRecord => ({
  id,
  name,
  email,
  rollNo,
  department: 'CSE',
  batchYear: '2025 - 2029',
  forumName: 'Elite Placement Forum',
  avatarUrl: '',
  careerObjective: '',
  whatsappNumber: '',
  whatsappConsent: false,
  inAppNotifications: true,
  streakDays: 0,
  weeklyTargetSolved: 15,
  weeklyCurrentSolved: 0,
  totalSolved: 0,
  contestsCount: 0,
  hackathonsCount: 0,
  commandsCompleted: 0,
  commandsTotal: 0,
  activeStatus: 'Active this week',
  lastActive: '2026-12-08',
  platforms: [
    {
      id: `hr-${id}`,
      platform: 'HackerRank',
      handle: `${rollNo.toLowerCase()}_hr`,
      url: `https://hackerrank.com/${rollNo.toLowerCase()}_hr`,
      solvedCount: 0,
      secondaryLabel: 'Badges',
      secondaryValue: '0',
      verificationType: 'Auto-verified',
      lastSynced: '2026-12-08',
      syncStatus: 'synced',
    },
  ],
  weeklyActivity: [],
  cumulativeHistory: [],
});

const makeAssessment = (overrides: Partial<AssessmentRecord> = {}): AssessmentRecord => ({
  id: 'assess-1',
  title: 'DSA Foundation Test 1',
  description: 'Arrays and Strings',
  instructions: 'No external help',
  category: 'Coding',
  platform: 'HackerRank',
  maxMarks: 100,
  passingMarks: 40,
  scoringWeight: 1,
  scheduledDate: '2026-12-08',
  conductedDate: '2026-12-08',
  status: 'Results Published',
  resultsPublished: true,
  targetBatchYear: '2025 - 2029',
  targetForumName: 'Elite Placement Forum',
  targetDepartment: 'All',
  createdAt: '2026-12-08T08:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
  ...overrides,
});

const s1 = makeStudent('stu-1', 'Aarav Rao', '25CSE01', 'aarav@college.edu');
const s2 = makeStudent('stu-2', 'Diya Nair', '25CSE02', 'diya@college.edu');
const s3 = makeStudent('stu-3', 'Kiran Menon', '25CSE03', 'kiran@college.edu');
const s4 = makeStudent('stu-4', 'Meera Iyer', '25CSE04', 'meera@college.edu');
const students = [s1, s2, s3, s4];

test('validateScoreInput rejects negative and above-max marks', () => {
  assert.equal(validateScoreInput(-5, 100).valid, false);
  assert.equal(validateScoreInput(105, 100).valid, false);
  assert.equal(validateScoreInput(80, 0).valid, false);

  const ok = validateScoreInput(37.5, 50);
  assert.equal(ok.valid, true);
  assert.equal(ok.percentage, 75);
});

test('individual leaderboard applies tie-breaking, competition ranks, and excludes unattempted/exempted/absent', () => {
  const assessment = makeAssessment({ maxMarks: 50, passingMarks: 20 });
  const participants: AssessmentParticipant[] = [
    { id: 'p1', assessmentId: 'assess-1', studentId: 'stu-1', participationState: 'Submitted', assignedAt: '', updatedAt: '' },
    { id: 'p2', assessmentId: 'assess-1', studentId: 'stu-2', participationState: 'Submitted', assignedAt: '', updatedAt: '' },
    { id: 'p3', assessmentId: 'assess-1', studentId: 'stu-3', participationState: 'Absent', assignedAt: '', updatedAt: '' },
    { id: 'p4', assessmentId: 'assess-1', studentId: 'stu-4', participationState: 'Exempted', exemptionReason: 'Medical', assignedAt: '', updatedAt: '' },
  ];

  // Earlier submission timestamp breaks tie cleanly (Diya #1, Aarav #2)
  const resultsWithTimestampBreak: AssessmentResult[] = [
    {
      id: 'r1', assessmentId: 'assess-1', studentId: 'stu-1', attemptNumber: 1,
      obtainedMarks: 40, maxMarks: 50, percentage: 80, normalizedPoints: 80,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-08T09:15:00Z',
      importSource: 'csv', createdAt: '', updatedAt: '',
    },
    {
      id: 'r2', assessmentId: 'assess-1', studentId: 'stu-2', attemptNumber: 1,
      obtainedMarks: 40, maxMarks: 50, percentage: 80, normalizedPoints: 80,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-08T09:10:00Z',
      importSource: 'csv', createdAt: '', updatedAt: '',
    },
  ];

  const board = computeIndividualAssessmentLeaderboard(assessment, resultsWithTimestampBreak, participants, students, 'student');
  assert.equal(board.length, 2);
  assert.equal(board[0].studentId, 'stu-2');
  assert.equal(board[0].rank, 1);
  assert.equal(board[1].studentId, 'stu-1');
  assert.equal(board[1].rank, 2);
  assert.equal(board.some((r) => r.studentId === 'stu-3' || r.studentId === 'stu-4'), false);

  // Exact timestamp + score tie produces competition rank 1, 1
  const exactTieResults: AssessmentResult[] = [
    resultsWithTimestampBreak[0],
    { ...resultsWithTimestampBreak[1], submittedAt: '2026-12-08T09:15:00Z' },
  ];
  const tiedBoard = computeIndividualAssessmentLeaderboard(assessment, exactTieResults, participants, students, 'student');
  assert.equal(tiedBoard[0].rank, 1);
  assert.equal(tiedBoard[1].rank, 1);
});

test('unpublished assessment leaderboard returns empty for students but visible to staff', () => {
  const assessment = makeAssessment({ status: 'Completed', resultsPublished: false });
  const results: AssessmentResult[] = [
    {
      id: 'r1', assessmentId: 'assess-1', studentId: 'stu-1', attemptNumber: 1,
      obtainedMarks: 90, maxMarks: 100, percentage: 90, normalizedPoints: 90,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-08T09:15:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
  ];

  assert.equal(computeIndividualAssessmentLeaderboard(assessment, results, [], students, 'student').length, 0);
  assert.equal(computeIndividualAssessmentLeaderboard(assessment, results, [], students, 'faculty').length, 1);
});

test('overall cumulative leaderboard normalizes across different max marks & preserves frozen historical points', () => {
  const a1 = makeAssessment({ id: 'a1', title: 'Test A', maxMarks: 50, scoringWeight: 1, conductedDate: '2026-12-01' });
  const a2 = makeAssessment({ id: 'a2', title: 'Test B', maxMarks: 20, scoringWeight: 1.5, category: 'Aptitude', conductedDate: '2026-12-05' });

  const pts1 = calculateNormalizedPoints(80, 1, DEFAULT_SCORING_POLICY.normalizedScale);
  const pts2 = calculateNormalizedPoints(100, 1.5, DEFAULT_SCORING_POLICY.normalizedScale);
  assert.equal(pts1, 80);
  assert.equal(pts2, 150);

  const results: AssessmentResult[] = [
    {
      id: 'r1', assessmentId: 'a1', studentId: 'stu-1', attemptNumber: 1,
      obtainedMarks: 40, maxMarks: 50, percentage: 80, normalizedPoints: pts1,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-01T10:00:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
    {
      id: 'r2', assessmentId: 'a2', studentId: 'stu-1', attemptNumber: 1,
      obtainedMarks: 20, maxMarks: 20, percentage: 100, normalizedPoints: pts2,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-05T10:00:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
    {
      id: 'r3', assessmentId: 'a1', studentId: 'stu-2', attemptNumber: 1,
      obtainedMarks: 45, maxMarks: 50, percentage: 90, normalizedPoints: 90,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-01T10:00:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
  ];

  const overall = computeOverallAssessmentLeaderboard([a1, a2], results, [], students, 'student');
  assert.equal(overall.length, 2);
  assert.equal(overall[0].studentId, 'stu-1');
  assert.equal(overall[0].weightedScore, 230);
  assert.equal(overall[0].assessmentsAttempted, 2);
  assert.equal(overall[0].averagePercentage, 90);
  assert.equal(overall[1].studentId, 'stu-2');
  assert.equal(overall[1].weightedScore, 90);
  assert.equal(overall[1].assessmentsAttempted, 1);
  assert.equal(overall[1].averagePercentage, 90);

  const aptitudeOnly = computeOverallAssessmentLeaderboard([a1, a2], results, [], students, 'student', {
    category: 'Aptitude',
  });
  assert.equal(aptitudeOnly.length, 1);
  assert.equal(aptitudeOnly[0].studentId, 'stu-1');
  assert.equal(aptitudeOnly[0].weightedScore, 150);
});

test('CSV/Excel import parser & validator flags matched, unmatched (+manual resolve), duplicates, and invalid rows', () => {
  const assessment = makeAssessment({ id: 'imp-1', maxMarks: 100 });
  const existingResults: AssessmentResult[] = [
    {
      id: 'db-r1', assessmentId: 'imp-1', studentId: 'stu-2', attemptNumber: 1,
      obtainedMarks: 70, maxMarks: 100, percentage: 70, normalizedPoints: 70,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-08T09:00:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Email', 'Roll No', 'Score', 'Attempt', 'Status'],
    ['aarav@college.edu', '25CSE01', 88, 1, 'Submitted'],
    ['aarav@college.edu', '25CSE01', 90, 1, 'Submitted'],
    ['diya@college.edu', '25CSE02', 82, 1, 'Submitted'],
    ['unknown@college.edu', '99XXX00', 75, 1, 'Submitted'],
    ['kiran@college.edu', '25CSE03', 150, 1, 'Submitted'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Results');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const rawRows = parseSpreadsheetBuffer(buf);
  assert.equal(rawRows.length, 5);

  const preview1 = validateAssessmentImportRows(rawRows, assessment, students, existingResults, []);
  assert.equal(preview1.matchedValid.length, 1);
  assert.equal(preview1.duplicates.length, 2);
  assert.equal(preview1.unmatched.length, 1);
  assert.equal(preview1.invalid.length, 1);

  const unmatchedRowIdx = preview1.unmatched[0].rowIndex;
  const preview2 = validateAssessmentImportRows(rawRows, assessment, students, existingResults, [], {
    [unmatchedRowIdx]: 'stu-4',
  });
  assert.equal(preview2.matchedValid.length, 2);
  assert.equal(preview2.unmatched.length, 0);
});

test('date-wise report summary computes submitted-only stats without treating absent/pending as zeros', () => {
  const assessment = makeAssessment({ maxMarks: 100 });
  const participants: AssessmentParticipant[] = [
    { id: 'p1', assessmentId: 'assess-1', studentId: 'stu-1', participationState: 'Submitted', assignedAt: '', updatedAt: '' },
    { id: 'p2', assessmentId: 'assess-1', studentId: 'stu-2', participationState: 'Absent', assignedAt: '', updatedAt: '' },
    { id: 'p3', assessmentId: 'assess-1', studentId: 'stu-3', participationState: 'Not Attempted', assignedAt: '', updatedAt: '' },
    { id: 'p4', assessmentId: 'assess-1', studentId: 'stu-4', participationState: 'Exempted', assignedAt: '', updatedAt: '' },
  ];
  const results: AssessmentResult[] = [
    {
      id: 'r1', assessmentId: 'assess-1', studentId: 'stu-1', attemptNumber: 1,
      obtainedMarks: 84, maxMarks: 100, percentage: 84, normalizedPoints: 84,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-08T10:00:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
  ];

  const report = computeAssessmentReportSummary(assessment, participants, results, students, 'faculty');
  assert.equal(report.assignedCount, 4);
  assert.equal(report.submittedCount, 1);
  assert.equal(report.absentCount, 1);
  assert.equal(report.pendingCount, 1);
  assert.equal(report.exemptedCount, 1);
  assert.equal(report.highestScore, 84);
  assert.equal(report.lowestScore, 84);
  assert.equal(report.averageScore, 84);
  assert.match(buildAssessmentReportCsvString(report), /Aarav Rao/);
});

test('buildStudentAssessmentHistory hides unpublished scores while preserving assignment state', () => {
  const pub = makeAssessment({ id: 'pub-1', title: 'Published', resultsPublished: true });
  const unpub = makeAssessment({ id: 'unpub-1', title: 'Unpublished', status: 'Completed', resultsPublished: false });

  const participants: AssessmentParticipant[] = [
    { id: 'p1', assessmentId: 'pub-1', studentId: 'stu-1', participationState: 'Submitted', assignedAt: '', updatedAt: '' },
    { id: 'p2', assessmentId: 'unpub-1', studentId: 'stu-1', participationState: 'Assigned', assignedAt: '', updatedAt: '' },
  ];
  const results: AssessmentResult[] = [
    {
      id: 'r1', assessmentId: 'pub-1', studentId: 'stu-1', attemptNumber: 1,
      obtainedMarks: 92, maxMarks: 100, percentage: 92, normalizedPoints: 92,
      policyVersion: 1, completionStatus: 'Submitted', submittedAt: '2026-12-08T10:00:00Z',
      importSource: 'manual', createdAt: '', updatedAt: '',
    },
  ];

  const history = buildStudentAssessmentHistory('stu-1', [pub, unpub], participants, results, students, 'student');
  assert.equal(history.length, 2);
  const pubItem = history.find((h) => h.assessmentId === 'pub-1')!;
  const unpubItem = history.find((h) => h.assessmentId === 'unpub-1')!;
  assert.equal(pubItem.obtainedMarks, 92);
  assert.equal(pubItem.rank, 1);
  assert.equal(unpubItem.obtainedMarks, null);
  assert.equal(unpubItem.rank, null);
});

test('parsePastedLeaderboardText and screenshot/URL extractor normalizer match handles, roll numbers, and full names cleanly', () => {
  const assessment = makeAssessment({ maxMarks: 100 });

  // 1. Tab-separated paste with header (HackerRank / LMS / Excel copy)
  const tabbedPaste = [
    'Rank\tHacker\tScore\tTime',
    '1\t@25cse01_hr\t96.5\t00:24:10',
    '2\tDiya Nair\t88\t00:32:00',
    '3\t25CSE03\t79',
  ].join('\n');

  const parsedTabbed = parsePastedLeaderboardText(tabbedPaste);
  assert.equal(parsedTabbed.length, 3);
  const previewTabbed = validateAssessmentImportRows(parsedTabbed, assessment, students, [], []);
  assert.equal(previewTabbed.matchedValid.length, 3);
  assert.equal(previewTabbed.matchedValid[0].student.id, 'stu-1');
  assert.equal(previewTabbed.matchedValid[1].student.id, 'stu-2');
  assert.equal(previewTabbed.matchedValid[2].student.id, 'stu-3');

  // 2. Vertical multi-line HackerRank card copy
  const verticalPaste = ['1', '@25cse02_hr', '91.5', '00:18:10', '2', '25CSE01', '84', '00:25:00'].join('\n');
  const parsedVertical = parsePastedLeaderboardText(verticalPaste);
  assert.equal(parsedVertical.length, 2);
  const previewVertical = validateAssessmentImportRows(parsedVertical, assessment, students, [], []);
  assert.equal(previewVertical.matchedValid.length, 2);
  assert.equal(previewVertical.matchedValid[0].student.id, 'stu-2');
  assert.equal(previewVertical.matchedValid[0].obtainedMarks, 91.5);

  // 3. Screenshot / URL normalized rows flow directly into validation & match cleanly
  const fromShot = buildRawRowsFromExtracted([
    { rank: 1, identifier: 'Aarav Rao', score: 98 },
    { rank: 2, identifier: '25cse02_hr', score: 90 },
  ]);
  const previewShot = validateAssessmentImportRows(fromShot, assessment, students, [], []);
  assert.equal(previewShot.matchedValid.length, 2);
});
