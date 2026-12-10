import * as XLSX from 'xlsx';
import {
  AssessmentCategory,
  AssessmentParticipant,
  AssessmentPlatform,
  AssessmentRecord,
  AssessmentReportSummary,
  AssessmentResult,
  AssessmentScoringPolicy,
  IndividualLeaderboardRow,
  OverallAssessmentContribution,
  OverallLeaderboardRow,
  ResultCompletionStatus,
  StudentAssessmentHistoryItem,
  StudentRecord,
  UserRole,
} from '../types';
import { getStudentBatchYear, getStudentForumName, matchesBatchAndForum } from './batchUtils';

export const ASSESSMENT_CATEGORIES: AssessmentCategory[] = [
  'Coding',
  'Technical',
  'Aptitude',
  'Logical Reasoning',
  'MCQ',
  'Other',
];

export const ASSESSMENT_PLATFORMS: AssessmentPlatform[] = [
  'HackerRank',
  'Internal Elite Track Quiz',
  'Other External Platform',
];

export const EXTERNAL_PLATFORM_PRESETS: string[] = [
  'College LMS / Moodle Quiz',
  'Google Forms Quiz',
  'Kahoot / Quizizz',
  'CodeChef Contest',
  'LeetCode Contest',
  'Codeforces Round',
  'Offline Written / Lab Test',
];

export const DEFAULT_SCORING_POLICY: AssessmentScoringPolicy = {
  id: 'default-policy-v1',
  versionNumber: 1,
  name: 'Normalized 100-Point Weighted Scale (v1)',
  description:
    'Percentage is scaled to 0–100 points and multiplied by assessment weight. Unattempted and exempted students are never scored zero.',
  normalizedScale: 100,
  categoryWeights: {
    Coding: 1,
    Technical: 1,
    Aptitude: 1,
    'Logical Reasoning': 1,
    MCQ: 1,
    Other: 1,
  },
  minEligibilityPct: 0,
  isActive: true,
  createdAt: '',
};

/**
 * Documented Tie-Breaking Rule for Individual & Overall Assessments:
 * 1. Higher percentage (or weighted score)
 * 2. Higher raw marks (or average percentage)
 * 3. Earlier submission timestamp (faster completion wins)
 * 4. Lower attempt number (first attempt ranks ahead of retake on exact tie)
 */
export const TIE_BREAKING_POLICY_SUMMARY =
  'Ranks ordered by Percentage (desc), Raw Score (desc), Submission Time (asc), and Attempt # (asc). Standard competition ranking (1, 1, 3) applies on exact ties. Unattempted and exempted participants are excluded.';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function isStaffRole(role: UserRole): boolean {
  return role === 'faculty' || role === 'hod' || role === 'principal' || role === 'super_admin';
}

/**
 * Validates obtained marks against assessment maximum marks and scoring rules.
 */
export function validateScoreInput(
  obtainedMarks: number,
  maxMarks: number
): { valid: boolean; error?: string; percentage: number } {
  if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
    return { valid: false, error: 'Assessment maximum marks must be greater than 0.', percentage: 0 };
  }
  if (!Number.isFinite(obtainedMarks)) {
    return { valid: false, error: 'Score must be a valid number.', percentage: 0 };
  }
  if (obtainedMarks < 0) {
    return { valid: false, error: 'Score cannot be negative.', percentage: 0 };
  }
  if (obtainedMarks > maxMarks) {
    return {
      valid: false,
      error: `Score (${obtainedMarks}) cannot exceed maximum marks (${maxMarks}).`,
      percentage: 0,
    };
  }
  return {
    valid: true,
    percentage: round2((obtainedMarks / maxMarks) * 100),
  };
}

/**
 * Computes normalized weighted points for a submitted result under a given policy & weight.
 */
export function calculateNormalizedPoints(
  percentage: number,
  assessmentWeight: number = 1,
  normalizedScale: number = 100
): number {
  if (!Number.isFinite(percentage) || percentage < 0) return 0;
  return round2((percentage / 100) * normalizedScale * assessmentWeight);
}

/**
 * Computes individual assessment leaderboard from actual persisted results.
 * - Excludes Absent, Exempted, Assigned, and Not Attempted states (never assigns automatic 0).
 * - Blocks students from viewing unpublished results.
 */
export function computeIndividualAssessmentLeaderboard(
  assessment: AssessmentRecord,
  results: AssessmentResult[],
  participants: AssessmentParticipant[],
  students: StudentRecord[],
  viewerRole: UserRole
): IndividualLeaderboardRow[] {
  if (!assessment.resultsPublished && !isStaffRole(viewerRole)) {
    return [];
  }

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const participantMap = new Map(
    participants
      .filter((p) => p.assessmentId === assessment.id)
      .map((p) => [p.studentId, p])
  );

  // Pick best/latest eligible attempt per student (highest percentage, or latest attempt if tied)
  const bestByStudent = new Map<string, AssessmentResult>();
  for (const r of results) {
    if (r.assessmentId !== assessment.id) continue;
    const part = participantMap.get(r.studentId);
    if (
      part &&
      (part.participationState === 'Exempted' ||
        part.participationState === 'Absent' ||
        part.participationState === 'Assigned' ||
        part.participationState === 'Not Attempted')
    ) {
      continue;
    }

    const existing = bestByStudent.get(r.studentId);
    if (!existing || r.percentage > existing.percentage || (r.percentage === existing.percentage && r.attemptNumber > existing.attemptNumber)) {
      bestByStudent.set(r.studentId, r);
    }
  }

  const rows: Omit<IndividualLeaderboardRow, 'rank'>[] = [];
  for (const r of bestByStudent.values()) {
    const stu = studentMap.get(r.studentId);
    if (!stu) continue;
    rows.push({
      studentId: stu.id,
      studentName: stu.name,
      rollNo: stu.rollNo || '—',
      department: stu.department || 'Engineering',
      batchYear: getStudentBatchYear(stu),
      obtainedMarks: r.obtainedMarks,
      maxMarks: r.maxMarks,
      percentage: r.percentage,
      completionStatus: r.completionStatus,
      submittedAt: r.submittedAt,
      attemptNumber: r.attemptNumber,
      isPassed: r.obtainedMarks >= (assessment.passingMarks || 0),
    });
  }

  rows.sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (b.obtainedMarks !== a.obtainedMarks) return b.obtainedMarks - a.obtainedMarks;
    const timeDiff = new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
    return a.attemptNumber - b.attemptNumber;
  });

  // Assign standard competition ranks (1, 1, 3) on identical percentage+marks+timestamp
  const ranked: IndividualLeaderboardRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const curr = rows[i];
    const prev = i > 0 ? ranked[i - 1] : null;
    const isExactTie =
      prev &&
      prev.percentage === curr.percentage &&
      prev.obtainedMarks === curr.obtainedMarks &&
      prev.submittedAt === curr.submittedAt;
    ranked.push({
      ...curr,
      rank: isExactTie ? prev.rank : i + 1,
    });
  }

  return ranked;
}

/**
 * Computes normalized cumulative Elite Squad leaderboard across eligible assessments.
 * - Uses stored frozen `normalizedPoints` so historical policy changes never mutate past entries.
 * - Excludes unattempted / absent / exempted assessments from penalizing a student with 0.
 */
export function computeOverallAssessmentLeaderboard(
  assessments: AssessmentRecord[],
  results: AssessmentResult[],
  participants: AssessmentParticipant[],
  students: StudentRecord[],
  viewerRole: UserRole,
  filters: {
    category?: string;
    platform?: string;
    dateFrom?: string;
    dateTo?: string;
    batchYear?: string;
    forumName?: string;
    department?: string;
    searchQuery?: string;
  } = {}
): OverallLeaderboardRow[] {
  const {
    category = 'All',
    platform = 'All',
    dateFrom = '',
    dateTo = '',
    batchYear = 'All',
    forumName = 'All',
    department = 'All',
    searchQuery = '',
  } = filters;

  const isStaff = isStaffRole(viewerRole);

  // Filter eligible assessments
  const eligibleAssessments = assessments.filter((a) => {
    if (!isStaff && !a.resultsPublished) return false;
    if (a.status === 'Draft') return false;
    if (category !== 'All' && a.category !== category) return false;
    if (platform !== 'All' && a.platform !== platform) return false;
    const effDate = a.conductedDate || a.scheduledDate;
    if (dateFrom && effDate < dateFrom) return false;
    if (dateTo && effDate > dateTo) return false;
    return true;
  });

  const assessmentMap = new Map(eligibleAssessments.map((a) => [a.id, a]));
  const studentMap = new Map(students.map((s) => [s.id, s]));

  // Track participant state per (assessmentId:studentId)
  const participantStateMap = new Map<string, AssessmentParticipant['participationState']>();
  for (const p of participants) {
    participantStateMap.set(`${p.assessmentId}:${p.studentId}`, p.participationState);
  }

  // Group best eligible result per (studentId, assessmentId)
  const byStudent = new Map<string, Map<string, AssessmentResult>>();
  for (const r of results) {
    const assessment = assessmentMap.get(r.assessmentId);
    if (!assessment) continue;
    const stu = studentMap.get(r.studentId);
    if (!stu) continue;

    if (!matchesBatchAndForum(stu, batchYear, forumName)) continue;
    if (department !== 'All' && stu.department.toLowerCase() !== department.toLowerCase()) continue;

    const pState = participantStateMap.get(`${r.assessmentId}:${r.studentId}`);
    if (
      pState === 'Exempted' ||
      pState === 'Absent' ||
      pState === 'Assigned' ||
      pState === 'Not Attempted'
    ) {
      continue;
    }

    if (!byStudent.has(r.studentId)) byStudent.set(r.studentId, new Map());
    const stuMap = byStudent.get(r.studentId)!;
    const prev = stuMap.get(r.assessmentId);
    if (!prev || r.percentage > prev.percentage) {
      stuMap.set(r.assessmentId, r);
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const entries: Omit<OverallLeaderboardRow, 'rank'>[] = [];

  for (const [studentId, resMap] of byStudent.entries()) {
    const stu = studentMap.get(studentId);
    if (!stu) continue;
    if (
      q &&
      !stu.name.toLowerCase().includes(q) &&
      !stu.rollNo.toLowerCase().includes(q) &&
      !stu.department.toLowerCase().includes(q)
    ) {
      continue;
    }

    const contributions: OverallAssessmentContribution[] = [];
    let weightedScore = 0;
    let pctSum = 0;

    for (const r of resMap.values()) {
      const a = assessmentMap.get(r.assessmentId)!;
      const pts = r.normalizedPoints > 0 ? r.normalizedPoints : calculateNormalizedPoints(r.percentage, a.scoringWeight);
      weightedScore += pts;
      pctSum += r.percentage;
      contributions.push({
        assessmentId: a.id,
        title: a.title,
        category: a.category,
        conductedDate: a.conductedDate || a.scheduledDate,
        obtainedMarks: r.obtainedMarks,
        maxMarks: r.maxMarks,
        percentage: r.percentage,
        weight: a.scoringWeight,
        normalizedPoints: pts,
      });
    }

    contributions.sort((a, b) => b.conductedDate.localeCompare(a.conductedDate));

    // Count how many eligible assessments this student was assigned & not exempted from
    const totalEligibleForStudent = eligibleAssessments.filter((a) => {
      const pState = participantStateMap.get(`${a.id}:${studentId}`);
      if (pState === 'Exempted') return false;
      if (pState) return true;
      return matchesBatchAndForum(stu, a.targetBatchYear, a.targetForumName);
    }).length;

    entries.push({
      studentId,
      studentName: stu.name,
      rollNo: stu.rollNo || '—',
      department: stu.department || 'Engineering',
      batchYear: getStudentBatchYear(stu),
      forumName: getStudentForumName(stu),
      assessmentsAttempted: contributions.length,
      totalEligibleAssessments: Math.max(contributions.length, totalEligibleForStudent),
      weightedScore: round2(weightedScore),
      averagePercentage: round2(pctSum / contributions.length),
      contributions,
    });
  }

  entries.sort((a, b) => {
    if (b.weightedScore !== a.weightedScore) return b.weightedScore - a.weightedScore;
    if (b.averagePercentage !== a.averagePercentage) return b.averagePercentage - a.averagePercentage;
    return b.assessmentsAttempted - a.assessmentsAttempted;
  });

  const ranked: OverallLeaderboardRow[] = [];
  for (let i = 0; i < entries.length; i++) {
    const curr = entries[i];
    const prev = i > 0 ? ranked[i - 1] : null;
    const isTie =
      prev &&
      prev.weightedScore === curr.weightedScore &&
      prev.averagePercentage === curr.averagePercentage;
    ranked.push({
      ...curr,
      rank: isTie ? prev.rank : i + 1,
    });
  }

  return ranked;
}

/**
 * Date-wise & assessment-level summary report calculations.
 * Average, highest, and lowest are strictly computed over the submitted population (`n = submittedCount`).
 */
export function computeAssessmentReportSummary(
  assessment: AssessmentRecord,
  participants: AssessmentParticipant[],
  results: AssessmentResult[],
  students: StudentRecord[],
  viewerRole: UserRole
): AssessmentReportSummary {
  const assessParts = participants.filter((p) => p.assessmentId === assessment.id);
  const leaderboard = computeIndividualAssessmentLeaderboard(
    assessment,
    results,
    participants,
    students,
    viewerRole
  );

  const absentCount = assessParts.filter((p) => p.participationState === 'Absent').length;
  const exemptedCount = assessParts.filter((p) => p.participationState === 'Exempted').length;
  const pendingCount = assessParts.filter(
    (p) => p.participationState === 'Assigned' || p.participationState === 'Not Attempted'
  ).length;
  const submittedCount = leaderboard.length;
  const assignedCount = Math.max(assessParts.length, submittedCount);

  if (submittedCount === 0) {
    return {
      assessment,
      assignedCount,
      submittedCount: 0,
      absentCount,
      pendingCount,
      exemptedCount,
      highestScore: null,
      lowestScore: null,
      averageScore: null,
      averagePercentage: null,
      populationNote: 'No submitted attempts recorded yet.',
      leaderboard: [],
    };
  }

  const scores = leaderboard.map((r) => r.obtainedMarks);
  const pcts = leaderboard.map((r) => r.percentage);
  const highestScore = Math.max(...scores);
  const lowestScore = Math.min(...scores);
  const averageScore = round2(scores.reduce((s, v) => s + v, 0) / submittedCount);
  const averagePercentage = round2(pcts.reduce((s, v) => s + v, 0) / submittedCount);

  return {
    assessment,
    assignedCount,
    submittedCount,
    absentCount,
    pendingCount,
    exemptedCount,
    highestScore,
    lowestScore,
    averageScore,
    averagePercentage,
    populationNote: `Statistics computed strictly across ${submittedCount} submitted result(s); ${absentCount} absent, ${pendingCount} pending, ${exemptedCount} exempted excluded from averages.`,
    leaderboard,
  };
}

/**
 * Builds chronological assessment performance history for a single student.
 * Students only see published results and non-Draft assessments they are part of.
 */
export function buildStudentAssessmentHistory(
  studentId: string,
  assessments: AssessmentRecord[],
  participants: AssessmentParticipant[],
  results: AssessmentResult[],
  allStudents: StudentRecord[],
  viewerRole: UserRole
): StudentAssessmentHistoryItem[] {
  const isStaff = isStaffRole(viewerRole);
  const items: StudentAssessmentHistoryItem[] = [];

  for (const a of assessments) {
    if (!isStaff && a.status === 'Draft') continue;
    const part = participants.find((p) => p.assessmentId === a.id && p.studentId === studentId);
    const stuResults = results
      .filter((r) => r.assessmentId === a.id && r.studentId === studentId)
      .sort((x, y) => y.attemptNumber - x.attemptNumber);
    const res = stuResults[0];

    if (!part && !res) continue;

    const canRevealScore = isStaff || a.resultsPublished;
    const leaderboard = canRevealScore
      ? computeIndividualAssessmentLeaderboard(a, results, participants, allStudents, viewerRole)
      : [];
    const rankedRow = leaderboard.find((row) => row.studentId === studentId);

    const state = part?.participationState || (res ? 'Submitted' : 'Assigned');

    items.push({
      assessmentId: a.id,
      title: a.title,
      date: a.conductedDate || a.scheduledDate,
      category: a.category,
      platform: a.platform,
      participationState: state,
      resultsPublished: a.resultsPublished,
      obtainedMarks: canRevealScore && res ? res.obtainedMarks : null,
      maxMarks: a.maxMarks,
      percentage: canRevealScore && res ? res.percentage : null,
      normalizedPoints: canRevealScore && res ? res.normalizedPoints : null,
      rank: canRevealScore && rankedRow ? rankedRow.rank : null,
      totalRanked: leaderboard.length,
      completionStatus: res ? res.completionStatus : state,
      facultyComment: canRevealScore ? res?.facultyComment : undefined,
    });
  }

  return items.sort((a, b) => b.date.localeCompare(a.date));
}

// ============================================================================
// CSV / EXCEL RESULT IMPORT ENGINE (HackerRank & External Assessment Spreadsheets)
// ============================================================================

export interface RawImportRow {
  rowIndex: number;
  email?: string;
  rollNo?: string;
  externalIdentifier?: string;
  marksRaw: unknown;
  attemptRaw?: unknown;
  statusRaw?: unknown;
  submittedAtRaw?: unknown;
}

export interface ValidatedImportRow {
  rowIndex: number;
  student: StudentRecord;
  obtainedMarks: number;
  percentage: number;
  attemptNumber: number;
  completionStatus: ResultCompletionStatus;
  submittedAt: string;
  externalIdentifier?: string;
  warning?: string;
}

export interface UnmatchedImportRow {
  rowIndex: number;
  identifier: string;
  email?: string;
  rollNo?: string;
  obtainedMarks: number;
  attemptNumber: number;
  submittedAt: string;
  reason: string;
}

export interface InvalidImportRow {
  rowIndex: number;
  identifier: string;
  rawMarks: string;
  reason: string;
}

export interface DuplicateImportRow {
  rowIndex: number;
  student: StudentRecord;
  attemptNumber: number;
  obtainedMarks: number;
  source: 'file' | 'database';
  reason: string;
}

export interface ImportPreviewSummary {
  totalRows: number;
  matchedValid: ValidatedImportRow[];
  duplicates: DuplicateImportRow[];
  unmatched: UnmatchedImportRow[];
  invalid: InvalidImportRow[];
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extracts raw import rows from an uploaded CSV or Excel ArrayBuffer using SheetJS (`xlsx`).
 */
export function parseSpreadsheetBuffer(buffer: ArrayBuffer): RawImportRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  return rawObjects.map((row, idx) => {
    let email = '';
    let rollNo = '';
    let externalIdentifier = '';
    let marksRaw: unknown = '';
    let attemptRaw: unknown = 1;
    let statusRaw: unknown = 'Submitted';
    let submittedAtRaw: unknown = '';

    for (const [k, v] of Object.entries(row)) {
      const nk = normalizeHeader(k);
      if (['email', 'emailaddress', 'studentemail', 'candidateemail'].includes(nk)) {
        email = String(v || '').trim();
      } else if (['rollno', 'rollnumber', 'regno', 'register', 'studentid'].includes(nk)) {
        rollNo = String(v || '').trim();
      } else if (['hackerrankid', 'handle', 'username', 'candidateid', 'externalid'].includes(nk)) {
        externalIdentifier = String(v || '').trim();
      } else if (
        ['score', 'marks', 'obtainedmarks', 'totalscore', 'points', 'marksobtained'].includes(nk)
      ) {
        marksRaw = v;
      } else if (['attempt', 'attemptnumber', 'attemptno'].includes(nk)) {
        attemptRaw = v;
      } else if (['status', 'completionstatus', 'state'].includes(nk)) {
        statusRaw = v;
      } else if (['submittedat', 'timestamp', 'submissiontime', 'date', 'endtime'].includes(nk)) {
        submittedAtRaw = v;
      }
    }

    return {
      rowIndex: idx + 2, // 1-based Excel row accounting for header
      email: email || undefined,
      rollNo: rollNo || undefined,
      externalIdentifier: externalIdentifier || undefined,
      marksRaw,
      attemptRaw,
      statusRaw,
      submittedAtRaw,
    };
  });
}

/**
 * Validates parsed spreadsheet rows against Elite Squad students, assessment max marks,
 * in-file duplicates, and already-stored database results.
 */
export function validateAssessmentImportRows(
  rawRows: RawImportRow[],
  assessment: AssessmentRecord,
  students: StudentRecord[],
  existingResults: AssessmentResult[],
  participants: AssessmentParticipant[],
  manualResolutionMap: Record<number, string> = {} // rowIndex -> resolved studentId
): ImportPreviewSummary {
  const emailLookup = new Map<string, StudentRecord>();
  const rollLookup = new Map<string, StudentRecord>();
  const idLookup = new Map<string, StudentRecord>();

  for (const s of students) {
    idLookup.set(s.id, s);
    if (s.email) emailLookup.set(s.email.trim().toLowerCase(), s);
    if (s.rollNo) rollLookup.set(s.rollNo.trim().toUpperCase(), s);
  }

  const dbAttemptSet = new Set<string>(
    existingResults
      .filter((r) => r.assessmentId === assessment.id)
      .map((r) => `${r.studentId}:${r.attemptNumber}`)
  );

  const exemptedSet = new Set<string>(
    participants
      .filter((p) => p.assessmentId === assessment.id && p.participationState === 'Exempted')
      .map((p) => p.studentId)
  );

  const fileSeenSet = new Set<string>();
  const matchedValid: ValidatedImportRow[] = [];
  const duplicates: DuplicateImportRow[] = [];
  const unmatched: UnmatchedImportRow[] = [];
  const invalid: InvalidImportRow[] = [];

  for (const row of rawRows) {
    const identifier = row.email || row.rollNo || row.externalIdentifier || `Row #${row.rowIndex}`;
    const rawMarksStr = String(row.marksRaw ?? '').trim();

    if (rawMarksStr === '' || Number.isNaN(Number(rawMarksStr))) {
      invalid.push({
        rowIndex: row.rowIndex,
        identifier,
        rawMarks: rawMarksStr || '(empty)',
        reason: 'Missing or non-numeric score value.',
      });
      continue;
    }

    const obtainedMarks = Number(rawMarksStr);
    const check = validateScoreInput(obtainedMarks, assessment.maxMarks);
    if (!check.valid) {
      invalid.push({
        rowIndex: row.rowIndex,
        identifier,
        rawMarks: rawMarksStr,
        reason: check.error || 'Score outside assessment range.',
      });
      continue;
    }

    const parsedAttempt = parseInt(String(row.attemptRaw ?? '1'), 10);
    const attemptNumber = Number.isFinite(parsedAttempt) && parsedAttempt >= 1 ? parsedAttempt : 1;

    const rawStatus = String(row.statusRaw ?? 'Submitted').trim().toLowerCase();
    const completionStatus: ResultCompletionStatus =
      rawStatus === 'partial'
        ? 'Partial'
        : rawStatus === 'disqualified'
        ? 'Disqualified'
        : 'Submitted';

    let submittedAt = new Date().toISOString();
    if (row.submittedAtRaw) {
      const parsedDate = new Date(String(row.submittedAtRaw));
      if (!Number.isNaN(parsedDate.getTime())) {
        submittedAt = parsedDate.toISOString();
      }
    }

    // Match student: manual mapping -> email -> rollNo -> handle
    let matchedStudent: StudentRecord | undefined;
    if (manualResolutionMap[row.rowIndex]) {
      matchedStudent = idLookup.get(manualResolutionMap[row.rowIndex]);
    }
    if (!matchedStudent && row.email) {
      matchedStudent = emailLookup.get(row.email.trim().toLowerCase());
    }
    if (!matchedStudent && row.rollNo) {
      matchedStudent = rollLookup.get(row.rollNo.trim().toUpperCase());
    }
    if (!matchedStudent && row.externalIdentifier) {
      const extLower = row.externalIdentifier.trim().replace(/^@+/, '').toLowerCase();
      matchedStudent = students.find((s) =>
        (s.platforms || []).some(
          (p) => p.handle.trim().replace(/^@+/, '').toLowerCase() === extLower
        )
      );

      // Fallback: roll number typed inside handle/identifier column (e.g. "22CSE012")
      if (!matchedStudent) {
        matchedStudent = rollLookup.get(extLower.toUpperCase());
      }

      // Fallback: unique exact full-name match (helpful when pasting LMS/Google Forms/Screenshot names)
      if (!matchedStudent && extLower.length >= 3) {
        const cleanTargetName = extLower.replace(/\s+/g, ' ');
        const nameMatches = students.filter(
          (s) => s.name.trim().replace(/\s+/g, ' ').toLowerCase() === cleanTargetName
        );
        if (nameMatches.length === 1) {
          matchedStudent = nameMatches[0];
        }
      }
    }

    if (!matchedStudent) {
      unmatched.push({
        rowIndex: row.rowIndex,
        identifier,
        email: row.email,
        rollNo: row.rollNo,
        obtainedMarks,
        attemptNumber,
        submittedAt,
        reason: 'No Elite Squad student matched this email, roll number, or handle.',
      });
      continue;
    }

    const attemptKey = `${matchedStudent.id}:${attemptNumber}`;
    if (fileSeenSet.has(attemptKey)) {
      duplicates.push({
        rowIndex: row.rowIndex,
        student: matchedStudent,
        attemptNumber,
        obtainedMarks,
        source: 'file',
        reason: `Duplicate entry in uploaded file for Attempt #${attemptNumber}.`,
      });
      continue;
    }
    fileSeenSet.add(attemptKey);

    if (dbAttemptSet.has(attemptKey)) {
      duplicates.push({
        rowIndex: row.rowIndex,
        student: matchedStudent,
        attemptNumber,
        obtainedMarks,
        source: 'database',
        reason: `Result already exists in database for Attempt #${attemptNumber} (skipped to protect existing record).`,
      });
      continue;
    }

    matchedValid.push({
      rowIndex: row.rowIndex,
      student: matchedStudent,
      obtainedMarks,
      percentage: check.percentage,
      attemptNumber,
      completionStatus,
      submittedAt,
      externalIdentifier: row.externalIdentifier,
      warning: exemptedSet.has(matchedStudent.id)
        ? 'Student was marked Exempted; importing will change state to Submitted.'
        : undefined,
    });
  }

  return {
    totalRows: rawRows.length,
    matchedValid,
    duplicates,
    unmatched,
    invalid,
  };
}

/**
 * Generates and downloads an Excel (.xlsx) import template pre-populated with assigned Elite Squad students.
 */
export function downloadAssessmentImportTemplate(
  assessment: AssessmentRecord,
  assignedStudents: StudentRecord[]
) {
  const headers = [
    'Email',
    'Roll No',
    'Student Name',
    'External Handle',
    `Score (Max ${assessment.maxMarks})`,
    'Status (Submitted/Partial)',
    'Attempt',
    'Submitted At (YYYY-MM-DD HH:mm)',
  ];

  const rows = assignedStudents.map((s) => [
    s.email,
    s.rollNo,
    s.name,
    s.platforms?.find((p) => p.platform.toLowerCase() === 'hackerrank')?.handle || '',
    '',
    'Submitted',
    1,
    '',
  ]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, ws, 'Results Template');
  const safeTitle = assessment.title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 32);
  XLSX.writeFile(wb, `EliteTrack_${safeTitle}_Import_Template.xlsx`);
}

/**
 * Builds deterministic CSV text for a single assessment report summary.
 */
export function buildAssessmentReportCsvString(report: AssessmentReportSummary): string {
  const esc = (v: string | number | null | undefined) => {
    const str = String(v ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const lines: string[] = [
    `Assessment Title,${esc(report.assessment.title)}`,
    `Scheduled Date,${esc(report.assessment.scheduledDate)}`,
    `Conducted Date,${esc(report.assessment.conductedDate || report.assessment.scheduledDate)}`,
    `Category,${esc(report.assessment.category)}`,
    `Platform,${esc(report.assessment.platform)}`,
    `Assigned,${report.assignedCount},Submitted,${report.submittedCount},Absent,${report.absentCount},Pending,${report.pendingCount},Exempted,${report.exemptedCount}`,
    `Highest Score,${report.highestScore ?? 'N/A'},Lowest Score,${report.lowestScore ?? 'N/A'},Average Score,${report.averageScore ?? 'N/A'},Average Percentage,${report.averagePercentage !== null ? `${report.averagePercentage}%` : 'N/A'}`,
    `Population Note,${esc(report.populationNote)}`,
    '',
    'Rank,Student Name,Roll No,Department,Batch,Marks Obtained,Max Marks,Percentage,Status,Submitted At',
    ...report.leaderboard.map((r) =>
      [
        r.rank,
        esc(r.studentName),
        esc(r.rollNo),
        esc(r.department),
        esc(r.batchYear),
        r.obtainedMarks,
        r.maxMarks,
        `${r.percentage}%`,
        r.completionStatus,
        esc(r.submittedAt),
      ].join(',')
    ),
  ];

  return lines.join('\n');
}

/**
 * Exports date-wise or single assessment report as CSV.
 */
export function exportAssessmentReportCsv(report: AssessmentReportSummary) {
  const csv = buildAssessmentReportCsvString(report);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeTitle = report.assessment.title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 36);
  link.href = url;
  link.download = `EliteTrack_Report_${safeTitle}_${report.assessment.scheduledDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports multi-assessment date-wise & overall report workbook as Excel (.xlsx).
 */
export function exportAssessmentReportsWorkbook(
  reports: AssessmentReportSummary[],
  overallLeaderboard: OverallLeaderboardRow[],
  label: string = 'Consolidated'
) {
  const wb = XLSX.utils.book_new();

  const summaryHeader = [
    'Assessment Title',
    'Date',
    'Category',
    'Platform',
    'Status',
    'Assigned',
    'Submitted',
    'Absent',
    'Pending',
    'Exempted',
    'Highest Score',
    'Lowest Score',
    'Avg Score',
    'Avg %',
  ];
  const summaryRows = reports.map((r) => [
    r.assessment.title,
    r.assessment.conductedDate || r.assessment.scheduledDate,
    r.assessment.category,
    r.assessment.platform,
    r.assessment.status,
    r.assignedCount,
    r.submittedCount,
    r.absentCount,
    r.pendingCount,
    r.exemptedCount,
    r.highestScore ?? 'N/A',
    r.lowestScore ?? 'N/A',
    r.averageScore ?? 'N/A',
    r.averagePercentage !== null ? `${r.averagePercentage}%` : 'N/A',
  ]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([summaryHeader, ...summaryRows]), 'Date-Wise Reports');

  const lbHeader = [
    'Rank',
    'Student Name',
    'Roll No',
    'Department',
    'Batch',
    'Forum',
    'Assessments Attempted',
    'Normalized Score',
    'Avg Percentage',
  ];
  const lbRows = overallLeaderboard.map((row) => [
    row.rank,
    row.studentName,
    row.rollNo,
    row.department,
    row.batchYear,
    row.forumName,
    `${row.assessmentsAttempted}/${row.totalEligibleAssessments}`,
    row.weightedScore,
    `${row.averagePercentage}%`,
  ]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([lbHeader, ...lbRows]), 'Overall Elite Squad');

  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
  const todayStr = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `EliteTrack_Assessments_${safeLabel}_${todayStr}.xlsx`);
}

// ============================================================================
// COPY-PASTE LEADERBOARD & SCREENSHOT / URL EXTRACTION NORMALIZER
// ============================================================================

const DURATION_TOKEN_RE = /^\d{1,3}:\d{2}(:\d{2})?(\s*(am|pm))?$/i;
const ROLL_TOKEN_RE = /^\d{2}[A-Za-z]{2,6}\d{2,4}$/;
const HEADER_KEYWORDS = new Set([
  'rank',
  'hacker',
  'username',
  'handle',
  'name',
  'student',
  'studentname',
  'rollno',
  'rollnumber',
  'email',
  'score',
  'marks',
  'points',
  'totalscore',
  'time',
  'penalty',
  'country',
  'status',
]);

function isNumericScoreToken(token: string): boolean {
  const clean = token.trim().replace(/%$/, '');
  if (!clean || DURATION_TOKEN_RE.test(clean)) return false;
  return /^-?\d+(\.\d+)?$/.test(clean);
}

function classifyIdentifier(token: string): Pick<RawImportRow, 'email' | 'rollNo' | 'externalIdentifier'> {
  const clean = token.trim();
  if (!clean) return {};
  if (clean.includes('@') && clean.includes('.') && !clean.startsWith('@')) {
    return { email: clean };
  }
  if (ROLL_TOKEN_RE.test(clean)) {
    return { rollNo: clean.toUpperCase() };
  }
  return { externalIdentifier: clean.replace(/^@+/, '') };
}

function parseCellArrayToRawRow(cells: string[], rowIndex: number): RawImportRow | null {
  const trimmed = cells.map((c) => c.trim()).filter(Boolean);
  if (trimmed.length < 2) return null;

  // Skip pure header rows (e.g. "Rank | Hacker | Score | Time")
  const headerHitCount = trimmed.filter((c) => HEADER_KEYWORDS.has(normalizeHeader(c))).length;
  if (headerHitCount >= 2 && !trimmed.some((c) => isNumericScoreToken(c))) {
    return null;
  }

  let email: string | undefined;
  let rollNo: string | undefined;
  let externalIdentifier: string | undefined;
  const numericCandidates: Array<{ idx: number; val: string }> = [];

  trimmed.forEach((cell, idx) => {
    if (DURATION_TOKEN_RE.test(cell)) return;
    if (cell.includes('@') && cell.includes('.') && !cell.startsWith('@')) {
      email = cell;
      return;
    }
    if (ROLL_TOKEN_RE.test(cell)) {
      rollNo = cell.toUpperCase();
      return;
    }
    if (isNumericScoreToken(cell)) {
      numericCandidates.push({ idx, val: cell.replace(/%$/, '') });
      return;
    }
    // Keep non-status descriptive text as externalIdentifier (handle or student full name)
    const lower = cell.toLowerCase();
    if (!['submitted', 'partial', 'disqualified', 'passed', 'failed'].includes(lower)) {
      if (!externalIdentifier) {
        externalIdentifier = cell.replace(/^@+/, '');
      }
    }
  });

  if (numericCandidates.length === 0) return null;
  // If 2+ numbers (e.g. [Rank=1, Score=95.0]), the score follows the rank column
  const scoreToken =
    numericCandidates.length >= 2 && numericCandidates[0].idx === 0
      ? numericCandidates[1].val
      : numericCandidates[numericCandidates.length - 1].val;

  if (!email && !rollNo && !externalIdentifier) return null;

  return {
    rowIndex,
    email,
    rollNo,
    externalIdentifier,
    marksRaw: Number(scoreToken),
    attemptRaw: 1,
    statusRaw: 'Submitted',
  };
}

/**
 * Parses copied text/table rows from HackerRank leaderboards, College LMS quizzes,
 * Google Sheets, or vertical web cards without requiring an uploaded Excel file.
 */
export function parsePastedLeaderboardText(rawText: string): RawImportRow[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  // Check if lines carry multi-column delimiters (tabs, pipes, commas, or 2+ spaces)
  const delimitedCount = lines.filter((l) => /[\t|,]/.test(l) || /\S\s{2,}\S/.test(l)).length;
  const rows: RawImportRow[] = [];

  if (delimitedCount >= Math.max(1, Math.floor(lines.length * 0.4))) {
    lines.forEach((line, i) => {
      const cells = line.includes('\t')
        ? line.split('\t')
        : line.includes('|')
        ? line.split('|')
        : line.includes(',')
        ? line.split(',')
        : /\s{2,}/.test(line)
        ? line.split(/\s{2,}/)
        : line.split(/\s+/);
      const parsed = parseCellArrayToRawRow(cells, i + 1);
      if (parsed) rows.push(parsed);
    });
    return rows;
  }

  // Handle single-line "identifier score" pairs OR vertical HackerRank copy blocks
  // Test if most lines already contain both text + number on the same line
  const singleLinePairs = lines.filter((l) => /\s+/.test(l) && isNumericScoreToken(l.split(/\s+/).pop() || '')).length;
  if (singleLinePairs >= Math.max(1, Math.floor(lines.length * 0.5))) {
    lines.forEach((line, i) => {
      const parts = line.split(/\s+/);
      if (parts.length < 2) return;
      const last = parts[parts.length - 1];
      if (!isNumericScoreToken(last)) return;
      let startIdx = 0;
      if (parts.length >= 3 && /^\d{1,4}\.?$/.test(parts[0])) {
        startIdx = 1; // Strip leading rank token ("1")
      }
      const ident = parts.slice(startIdx, -1).join(' ');
      if (!ident) return;
      rows.push({
        rowIndex: i + 1,
        ...classifyIdentifier(ident),
        marksRaw: Number(last.replace(/%$/, '')),
        attemptRaw: 1,
        statusRaw: 'Submitted',
      });
    });
    return rows;
  }

  // Vertical multi-line HackerRank card blocks (e.g., Rank -> Handle -> Score -> Time)
  let pendingIdent = '';
  let rowCounter = 1;
  for (const token of lines) {
    if (HEADER_KEYWORDS.has(normalizeHeader(token)) || DURATION_TOKEN_RE.test(token)) {
      continue;
    }
    if (isNumericScoreToken(token)) {
      if (pendingIdent) {
        rows.push({
          rowIndex: rowCounter++,
          ...classifyIdentifier(pendingIdent),
          marksRaw: Number(token.replace(/%$/, '')),
          attemptRaw: 1,
          statusRaw: 'Submitted',
        });
        pendingIdent = '';
      }
      // Otherwise it's the leading rank number ("1", "2") right before a username — skip cleanly
      continue;
    }
    pendingIdent = token;
  }

  return rows;
}

export interface ExtractedResultCandidate {
  rank?: number;
  identifier?: string;
  email?: string;
  rollNo?: string;
  score: number | string;
  status?: string;
  submittedAt?: string;
}

/**
 * Converts rows extracted by screenshot reader or URL fetcher into RawImportRow[]
 * so they flow through the same validation, unmatched resolution, and audit-safe commit pipeline.
 */
export function buildRawRowsFromExtracted(items: ExtractedResultCandidate[]): RawImportRow[] {
  return items.map((item, idx) => {
    const cleanIdent = String(item.identifier || '').trim();
    const classified = cleanIdent ? classifyIdentifier(cleanIdent) : {};
    return {
      rowIndex: idx + 1,
      email: item.email?.trim() || classified.email,
      rollNo: item.rollNo?.trim()?.toUpperCase() || classified.rollNo,
      externalIdentifier: classified.externalIdentifier || cleanIdent.replace(/^@+/, '') || undefined,
      marksRaw: item.score,
      attemptRaw: 1,
      statusRaw: item.status || 'Submitted',
      submittedAtRaw: item.submittedAt,
    };
  });
}
