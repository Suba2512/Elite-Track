import { MentorCommand, StudentRecord } from '../types';

export const KNOWN_BATCH_YEARS = [
  '2025 - 2029',
  '2026 - 2030',
  '2027 - 2031',
  '2028 - 2032',
] as const;

export const DEFAULT_BATCH_YEAR = '2025 - 2029';

export const FORUM_OPTIONS = [
  'Elite Placement Forum',
  'Junior Coding Forum',
  'Competitive Programming Wing',
  'General Placement Track',
] as const;

export const DEFAULT_FORUM_NAME = 'Elite Placement Forum';

/**
 * Infers the 4-year engineering batch window from a college roll number prefix (e.g., 25CS001 -> 2025 - 2029).
 */
export function inferBatchYearFromRollNo(rollNo?: string): string {
  if (!rollNo) return DEFAULT_BATCH_YEAR;
  const trimmed = rollNo.trim();
  const match = trimmed.match(/^(?:20)?(\d{2})/);
  if (!match) return DEFAULT_BATCH_YEAR;

  const twoDigitYear = parseInt(match[1], 10);
  if (!Number.isFinite(twoDigitYear) || twoDigitYear < 18 || twoDigitYear > 40) {
    return DEFAULT_BATCH_YEAR;
  }

  const startYear = 2000 + twoDigitYear;
  return `${startYear} - ${startYear + 4}`;
}

/**
 * Normalizes various batch representations ("2026", "2022-2026", "Batch 2027") into canonical "YYYY - YYYY" form.
 */
export function normalizeBatchYear(batch?: string, rollNo?: string): string {
  if (!batch || !batch.trim()) {
    return inferBatchYearFromRollNo(rollNo);
  }

  const clean = batch.trim();
  const rangeMatch = clean.match(/(\d{4})\s*[-–/]\s*(\d{4})/);
  if (rangeMatch) {
    return `${rangeMatch[1]} - ${rangeMatch[2]}`;
  }

  const gradYearMatch = clean.match(/\b(20\d{2})\b/);
  if (gradYearMatch) {
    const gradYear = parseInt(gradYearMatch[1], 10);
    return `${gradYear - 4} - ${gradYear}`;
  }

  return inferBatchYearFromRollNo(rollNo);
}

/**
 * Resolves a student's canonical batch year, checking explicit batchYear before falling back to rollNo.
 */
export function getStudentBatchYear(student: Pick<StudentRecord, 'batchYear' | 'rollNo'>): string {
  return normalizeBatchYear(student.batchYear, student.rollNo);
}

/**
 * Resolves a student's forum / cohort track name.
 */
export function getStudentForumName(student: Pick<StudentRecord, 'forumName'>): string {
  return student.forumName?.trim() || DEFAULT_FORUM_NAME;
}

/**
 * Formats canonical batch year into a short pill label (e.g., "2023 - 2027" -> "Batch 2027").
 */
export function formatBatchShortLabel(batchYear?: string, rollNo?: string): string {
  const normalized = normalizeBatchYear(batchYear, rollNo);
  const parts = normalized.split('-').map((p) => p.trim());
  const gradYear = parts[1] || normalized;
  return `Batch ${gradYear}`;
}

/**
 * Returns sorted unique canonical batch years available across a student roster plus standard presets.
 */
export function getAvailableBatches(students: Pick<StudentRecord, 'batchYear' | 'rollNo'>[]): string[] {
  const set = new Set<string>(KNOWN_BATCH_YEARS);
  for (const s of students) {
    set.add(getStudentBatchYear(s));
  }
  return Array.from(set).sort();
}

/**
 * Returns unique forum names present across a student roster plus standard institutional forum tracks.
 */
export function getAvailableForums(students: Pick<StudentRecord, 'forumName'>[]): string[] {
  const set = new Set<string>(FORUM_OPTIONS);
  for (const s of students) {
    if (s.forumName?.trim()) {
      set.add(s.forumName.trim());
    }
  }
  return Array.from(set);
}

/**
 * Uniform filter check matching a student against selected batchYear and optional forumName ('All' matches all).
 */
export function matchesBatchAndForum(
  student: Pick<StudentRecord, 'batchYear' | 'rollNo' | 'forumName'>,
  selectedBatch: string = 'All',
  selectedForum: string = 'All'
): boolean {
  if (selectedBatch && selectedBatch !== 'All') {
    const studentBatch = getStudentBatchYear(student);
    const targetBatch = normalizeBatchYear(selectedBatch);
    if (studentBatch !== targetBatch) {
      return false;
    }
  }

  if (selectedForum && selectedForum !== 'All') {
    const studentForum = getStudentForumName(student).toLowerCase();
    if (studentForum !== selectedForum.trim().toLowerCase()) {
      return false;
    }
  }

  return true;
}

/**
 * Checks whether a faculty/HOD/Principal directive applies to a specific student based on batch, forum, dept, and ID.
 */
export function isCommandTargetedToStudent(
  cmd: MentorCommand,
  student: Pick<StudentRecord, 'id' | 'department' | 'batchYear' | 'rollNo' | 'forumName'>
): boolean {
  if (cmd.targetType === 'individual' && cmd.targetStudentId) {
    if (cmd.targetStudentId !== student.id) return false;
  }

  if (cmd.targetType === 'department' && cmd.targetDepartment) {
    const cmdDept = cmd.targetDepartment.toLowerCase();
    const stuDept = (student.department || '').toLowerCase();
    const sameDept =
      stuDept === cmdDept ||
      (cmdDept === 'cse' && stuDept.includes('computer')) ||
      (cmdDept === 'it' && stuDept.includes('information')) ||
      (cmdDept === 'ai&ds' && (stuDept.includes('artificial') || stuDept.includes('data')));
    if (!sameDept) return false;
  }

  if (cmd.targetBatchYear && cmd.targetBatchYear !== 'All') {
    if (getStudentBatchYear(student) !== normalizeBatchYear(cmd.targetBatchYear)) {
      return false;
    }
  }

  if (cmd.targetForumName && cmd.targetForumName !== 'All') {
    if (getStudentForumName(student).toLowerCase() !== cmd.targetForumName.trim().toLowerCase()) {
      return false;
    }
  }

  return true;
}
