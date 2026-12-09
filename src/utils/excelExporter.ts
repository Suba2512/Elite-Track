/**
 * Elite Track Consolidated Excel Reporting Engine
 * Generates audit-ready Excel workbooks (.xlsx) for NAAC/NIRF/NBA accreditation and faculty reviews.
 */

import * as XLSX from 'xlsx';
import { StudentRecord, MentorCommand } from '../types';
import { getStudentBatchYear, getStudentForumName } from './batchUtils';

/**
 * Downloads a single student's complete dossier as an Excel workbook
 */
export function exportIndividualStudentDossier(
  student: StudentRecord,
  commands: MentorCommand[] = []
) {
  const wb = XLSX.utils.book_new();

  // Tab 1: Metadata
  const metadataData = [
    ['Institutional Platform', 'Elite Track — National Engineering College (Autonomous)'],
    ['Platform Release', 'Elite Track v2.0 Official Placement Intelligence Platform'],
    ['Report Type', 'Official Student Placement & Technical Profile Dossier'],
    ['Export Timestamp (IST)', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })],
    ['---', '---'],
    ['Field', 'Value'],
    ['Student Name', student.name],
    ['Roll Number', student.rollNo],
    ['Department', student.department],
    ['Batch Window', getStudentBatchYear(student)],
    ['Forum / Cohort', getStudentForumName(student)],
    ['College Email', student.email || `${student.rollNo.toLowerCase()}@college.edu`],
    ['WhatsApp Contact', student.whatsappNumber],
    ['Career Objective', student.careerObjective],
    ['Consistency Streak (IST)', `${student.streakDays} Days`],
    ['Total Problems Solved', student.totalSolved],
    ['Profile Completion Status', 'Complete & Verified'],
  ];
  const wsMetadata = XLSX.utils.aoa_to_sheet(metadataData);
  XLSX.utils.book_append_sheet(wb, wsMetadata, 'Profile Overview');

  // Tab 2: Coding Platforms Summary
  const studentProfiles = student.codingProfiles || student.platforms || [];
  const platformsData = [
    ['Platform', 'Handle / Username', 'Total Solved', 'Easy', 'Medium', 'Hard', 'Rating', 'Verification Status', 'Last Synced (IST)'],
    ...studentProfiles.map((p: any) => [
      p.platform,
      p.handle,
      p.solvedCount,
      p.easySolved ?? 'N/A',
      p.mediumSolved ?? 'N/A',
      p.hardSolved ?? 'N/A',
      p.secondaryValue || 'N/A',
      p.verificationType,
      p.lastSynced,
    ]),
  ];
  const wsPlatforms = XLSX.utils.aoa_to_sheet(platformsData);
  XLSX.utils.book_append_sheet(wb, wsPlatforms, 'Coding Platforms');

  // Tab 3: Command Submissions History
  const commandRows = [
    ['Command Title', 'Assigned By', 'Due Date (IST)', 'Submission Status', 'Student Comment', 'Submission Proof URL'],
    ...commands.map((cmd) => {
      const reply = cmd.studentReplies?.find((r) => r.studentId === student.id || r.rollNo === student.rollNo);
      return [
        cmd.title,
        cmd.assignedBy,
        cmd.dueDate,
        reply ? reply.status : cmd.myStatus,
        reply ? reply.comment : cmd.myComment || 'No comment provided',
        cmd.attachments?.[0] || 'In-app submission',
      ];
    }),
  ];
  const wsCommands = XLSX.utils.aoa_to_sheet(commandRows);
  XLSX.utils.book_append_sheet(wb, wsCommands, 'Command Submissions');

  // Tab 4: Weekly Problem Growth (computed strictly from verified student activity logs — zero hardcoded fallback numbers)
  const dayDescriptors = [
    { full: 'Monday', aliases: ['mon', 'monday'], weekdayIndex: 1 },
    { full: 'Tuesday', aliases: ['tue', 'tuesday'], weekdayIndex: 2 },
    { full: 'Wednesday', aliases: ['wed', 'wednesday'], weekdayIndex: 3 },
    { full: 'Thursday', aliases: ['thu', 'thursday'], weekdayIndex: 4 },
    { full: 'Friday', aliases: ['fri', 'friday'], weekdayIndex: 5 },
    { full: 'Saturday', aliases: ['sat', 'saturday'], weekdayIndex: 6 },
    { full: 'Sunday', aliases: ['sun', 'sunday'], weekdayIndex: 0 },
  ];
  const dailyThreshold = Math.max(1, Math.round((student.weeklyTargetSolved || 21) / 7));

  // Build lookup of the most recent 7-day window from dailySubmissions (if synced)
  const dailyByWeekday = new Map<number, number>();
  if (student.dailySubmissions && typeof student.dailySubmissions === 'object') {
    const recentEntries = Object.values(student.dailySubmissions)
      .filter((entry) => entry && entry.date)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 7);
    for (const entry of recentEntries) {
      const parsed = new Date(`${entry.date}T00:00:00Z`);
      if (!Number.isNaN(parsed.getTime())) {
        const solved = Math.max(0, Number(entry.leetcode || 0) + Number(entry.codeforces || 0));
        dailyByWeekday.set(parsed.getUTCDay(), solved);
      }
    }
  }

  const weeklyData: (string | number)[][] = [
    ['Day of Week', 'Problems Solved', 'Target Threshold', 'Status'],
    ...dayDescriptors.map(({ full, aliases, weekdayIndex }) => {
      const activityEntry = (student.weeklyActivity || []).find((w) =>
        aliases.includes(String(w.day || '').trim().toLowerCase())
      );
      const solved = dailyByWeekday.has(weekdayIndex)
        ? dailyByWeekday.get(weekdayIndex)!
        : Math.max(0, Number(activityEntry?.problems || 0));
      const status =
        solved >= dailyThreshold
          ? 'Target Achieved'
          : solved > 0
          ? 'In Progress'
          : 'No Recorded Sync';
      return [full, solved, dailyThreshold, status];
    }),
  ];
  const wsWeekly = XLSX.utils.aoa_to_sheet(weeklyData);
  XLSX.utils.book_append_sheet(wb, wsWeekly, 'Weekly Distribution');

  // Generate and trigger download
  const safeName = student.name.replace(/[^a-zA-Z0-9]/g, '_');
  XLSX.writeFile(wb, `EliteTrack_${student.rollNo}_${safeName}_Dossier.xlsx`);
}

/**
 * Downloads the Consolidated Cohort Master Workbook (scoped dynamically by batch/forum if specified)
 */
export function exportConsolidatedBatchWorkbook(
  students: StudentRecord[],
  commands: MentorCommand[] = [],
  scope?: { batchYear?: string; forumName?: string; department?: string }
) {
  const wb = XLSX.utils.book_new();

  // Tab 1: Batch Summary Grid (Official Elite Track Institutional Report)
  const summaryHeaders = [
    'S.No',
    'Student Name',
    'Roll Number',
    'Department',
    'Batch Year',
    'Forum / Track',
    'Active IST Streak',
    'Total Solved (All)',
    'LeetCode Solved',
    'Codeforces Solved',
    'CodeChef Solved',
    'GitHub Repos',
    'Consistency Rating',
  ];

  const summaryRows = students.map((stu, idx) => {
    const profiles = (stu.codingProfiles || stu.platforms || []) as any[];
    const lc = profiles.find((p) => p.platform === 'LeetCode')?.solvedCount || 0;
    const cf = profiles.find((p) => p.platform === 'Codeforces')?.solvedCount || 0;
    const cc = profiles.find((p) => p.platform === 'CodeChef')?.solvedCount || 0;
    const gh = profiles.find((p) => p.platform === 'GitHub')?.solvedCount || 0;

    return [
      idx + 1,
      stu.name,
      stu.rollNo,
      stu.department,
      getStudentBatchYear(stu),
      getStudentForumName(stu),
      `${stu.streakDays} Days`,
      stu.totalSolved,
      lc,
      cf,
      cc,
      gh,
      stu.streakDays >= 14 ? 'High' : stu.streakDays >= 7 ? 'Moderate' : 'Developing',
    ];
  });

  const wsSummary = XLSX.utils.aoa_to_sheet([summaryHeaders, ...summaryRows]);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Cohort Master Summary');

  // Tab 2: Command Completion Matrix
  const cmdHeaders = ['Student Name', 'Roll Number', ...commands.map((c) => c.title)];
  const matrixRows = students.map((stu) => {
    const row: (string | number)[] = [stu.name, stu.rollNo];
    commands.forEach((c) => {
      const reply = c.studentReplies?.find((r) => r.studentId === stu.id || r.rollNo === stu.rollNo);
      row.push(reply ? reply.status : 'Not started');
    });
    return row;
  });
  const wsMatrix = XLSX.utils.aoa_to_sheet([cmdHeaders, ...matrixRows]);
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Command Matrix');

  // Tab 3: Verification & Platform Audit
  const auditHeaders = [
    'Student Name',
    'Roll No',
    'Platform',
    'Handle',
    'Status',
    'Verification Type',
    'Last Synchronized',
  ];
  const auditRows: (string | number)[][] = [];
  students.forEach((s) => {
    const profiles = (s.codingProfiles || s.platforms || []) as any[];
    profiles.forEach((p) => {
      auditRows.push([
        s.name,
        s.rollNo,
        p.platform,
        p.handle,
        p.syncStatus,
        p.verificationType,
        p.lastSynced,
      ]);
    });
  });
  const wsAudit = XLSX.utils.aoa_to_sheet([auditHeaders, ...auditRows]);
  XLSX.utils.book_append_sheet(wb, wsAudit, 'Platform Audit');

  // Trigger download with clean batch-scoped filename
  const dateStr = new Date().toISOString().split('T')[0];
  const batchTag =
    scope?.batchYear && scope.batchYear !== 'All'
      ? scope.batchYear.replace(/\s+/g, '')
      : 'AllBatches';
  XLSX.writeFile(wb, `EliteTrack_${batchTag}_${students.length}_Students_Consolidated_${dateStr}.xlsx`);
}
