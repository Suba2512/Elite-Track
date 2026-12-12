import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { StudentTab, UserRole } from '../../types';

export interface GuidedTourStep {
  id: string;
  title: string;
  areaLabel: string;
  description: string;
  tip: string;
  studentTab?: StudentTab;
}

export const ROLE_TOUR_LABELS: Record<UserRole, string> = {
  student: 'Quick Start for Students',
  faculty: 'Quick Guide for Faculty Mentors',
  hod: 'Quick Guide for Department HODs',
  principal: 'Quick Guide for the Principal',
  super_admin: 'Quick Guide for Super Admin',
};

export const ROLE_TOUR_STEPS: Record<UserRole, GuidedTourStep[]> = {
  student: [
    {
      id: 'student-home',
      title: 'Your Daily Coding Progress',
      areaLabel: 'Home · Daily Progress',
      description:
        'See how many problems you solved, your active streak, and which days you practiced. Use the month menu on the top right to check any month or the full year.',
      tip: 'Green "Live Calendar Sync" means your real daily counts from LeetCode and Codeforces are loaded.',
      studentTab: 'home',
    },
    {
      id: 'student-coding-profiles',
      title: 'Connect Your Coding Accounts',
      areaLabel: 'Coding Profiles',
      description:
        'Add LeetCode, Codeforces, or GitHub to sync verified stats. Add CodeChef under Other Platforms with a manually entered, unverified count.',
      tip: 'Only verified platform stats affect the department leaderboard.',
      studentTab: 'coding-profiles',
    },
    {
      id: 'student-opportunities',
      title: 'Find Hackathons & Live Contests',
      areaLabel: 'Opportunities · Calendar',
      description:
        'Browse upcoming hackathons and coding contests that are still open—past events are hidden automatically so you only see active ones.',
      tip: 'Tap Remind Me or mark Participating so you do not miss registration.',
      studentTab: 'opportunities',
    },
    {
      id: 'student-assessments',
      title: 'Teacher Tasks & Test Results',
      areaLabel: 'Commands · Assessments · Bell',
      description:
        'Check tasks given by your mentors, reply with your proof links, and view your test ranks once your teachers publish them.',
      tip: 'Keep your skills and phone number updated and watch the top bell for new alerts.',
      studentTab: 'assessments',
    },
  ],
  faculty: [
    {
      id: 'faculty-students',
      title: 'Track Your Students’ Coding Work',
      areaLabel: 'Students · Leaderboard',
      description:
        'Check how many problems each student solved on LeetCode and Codeforces, compare batch progress, and download clean student Excel sheets.',
      tip: 'Use the batch and search boxes to quickly spot students who need a check-in.',
    },
    {
      id: 'faculty-commands',
      title: 'Send Tasks & Review Submissions',
      areaLabel: 'Issue Command · Tracking',
      description:
        'Send weekly coding goals or hackathon tasks to one student or your whole batch, then check the proof links they submit back.',
      tip: 'Students get a notification right away on their dashboard when you send a task.',
    },
    {
      id: 'faculty-daily-report',
      title: 'Daily 10:00 PM Report in Your Bell',
      areaLabel: 'Top Notification Bell',
      description:
        'Every night at 10:00 PM, Elite Track updates student coding numbers and sends you a neat LeetCode and Codeforces summary right inside your notification bell.',
      tip: 'Click "Mark all read" in the bell menu once checked so old alerts stay cleared.',
    },
    {
      id: 'faculty-assessments-opps',
      title: 'Approve Events & Upload Test Marks',
      areaLabel: 'Opportunities · Assessments',
      description:
        'Check and approve upcoming hackathons for students, create class tests, and upload HackerRank Excel or CSV score sheets easily.',
      tip: 'Uploaded sheets match students automatically using Email, Roll No, or HackerRank ID.',
    },
  ],
  hod: [
    {
      id: 'hod-overview',
      title: 'See Your Department at a Glance',
      areaLabel: 'Overview · Cohort',
      description:
        'Check coding practice and readiness for students in your own branch, filtered neatly by Year Batch and Class Section.',
      tip: 'Only students from your department appear here so your view stays clean and focused.',
    },
    {
      id: 'hod-faculty',
      title: 'Department Teachers & Common Tasks',
      areaLabel: 'Faculty Oversight · Directives',
      description:
        'See the active faculty mentors assigned to your branch alongside the tasks given to students in your department.',
      tip: 'Check the mentor count here whenever a new faculty member is added to your branch.',
    },
    {
      id: 'hod-assessments',
      title: 'All-Department Test Results & Top Coders',
      areaLabel: 'Leaderboard · Assessments',
      description:
        'View conducted tests, test dates, and student leaderboards across all departments (read-only view — faculty handle creating tests and uploading marks).',
      tip: 'Use the Department filter in Assessments to switch between All Departments and your own branch.',
    },
    {
      id: 'hod-reports',
      title: 'Download Branch Excel Reports',
      areaLabel: 'Reports',
      description:
        'Save ready-to-use Excel files of student progress, tasks, and test scores for department meetings or NAAC/NBA reviews.',
      tip: 'Every exported sheet uses real student activity numbers with no placeholder data.',
    },
  ],
  principal: [
    {
      id: 'principal-overview',
      title: 'Whole-College Coding Snapshot',
      areaLabel: 'Overview',
      description:
        'See total students practicing, overall problems solved, and active participation across every department on one screen.',
      tip: 'Gives you the big college picture clearly without everyday setup clutter.',
    },
    {
      id: 'principal-departments',
      title: 'Compare Every Department',
      areaLabel: 'Departments · Readiness',
      description:
        'Compare coding averages, test scores, and task completion side by side across CSE, IT, AI&DS, and other branches.',
      tip: 'Spot branches or batches that need extra placement training early.',
    },
    {
      id: 'principal-assessments',
      title: 'Campus Hackathons & Test Leaderboards',
      areaLabel: 'Contests · Assessments',
      description:
        'View which assessments happened, when they were conducted, and student leaderboards across all branches in read-only mode while faculty handle score uploads.',
      tip: 'Switch between Individual Test Podiums and the Overall Cumulative Leaderboard anytime.',
    },
    {
      id: 'principal-reports',
      title: 'Download Full College Excel Sheets',
      areaLabel: 'Reports',
      description:
        'Download full college placement readiness reports in one click for management meetings or accreditation visits.',
      tip: 'Need to add new staff accounts or update roles? Your Super Admin can handle that.',
    },
  ],
  super_admin: [
    {
      id: 'admin-overview',
      title: 'Campus Numbers & System Status',
      areaLabel: 'Overview',
      description:
        'Check total Students, Faculty, HODs, and Principal accounts along with live database and backend server health.',
      tip: 'Only your Super Admin account has access to manage staff roles and system tools.',
    },
    {
      id: 'admin-users',
      title: 'Manage Staff Approvals & Accounts',
      areaLabel: 'Users · Allowlist · Batches',
      description:
        'Approve faculty or HOD emails before signup, manage student batches, update roles, or turn off inactive accounts safely.',
      tip: 'Turning off an account blocks that person from signing in right away.',
    },
    {
      id: 'admin-discovery-cron',
      title: 'Event Websites & 10:00 PM Daily Report',
      areaLabel: 'Opportunities · System Health',
      description:
        'Turn contest websites on or off and check or run the 10:00 PM student coding summary sent to teachers.',
      tip: 'Use "Run 10 PM Faculty Report Now" inside System Health anytime you want to send a summary right away.',
    },
    {
      id: 'admin-security-notifs',
      title: 'Change Log & Notification Status',
      areaLabel: 'Security & Audit · Notifications',
      description:
        'Look through recent admin changes and check which bell or message alerts succeeded or failed.',
      tip: 'Automatic WhatsApp sending stays off until college message templates are approved.',
    },
  ],
};

export function getTourStepsForRole(role: UserRole): GuidedTourStep[] {
  return ROLE_TOUR_STEPS[role] || ROLE_TOUR_STEPS.student;
}

export function getTourStorageKey(role: UserRole): string {
  return `elite_track_tour_dismissed_${role}`;
}

interface RoleGuidedTourProps {
  role: UserRole;
  displayTitle?: string;
  isOpen: boolean;
  onClose: (markCompleted?: boolean) => void;
  onNavigateStudentTab?: (tab: StudentTab) => void;
}

export const RoleGuidedTour: React.FC<RoleGuidedTourProps> = ({
  role,
  displayTitle,
  isOpen,
  onClose,
  onNavigateStudentTab,
}) => {
  const steps = getTourStepsForRole(role);
  const tourLabel =
    displayTitle === 'Dean'
      ? 'Quick Guide for the Dean'
      : displayTitle === 'Elite Squad Overview'
        ? 'Quick Guide for Elite Squad Overview'
        : ROLE_TOUR_LABELS[role];
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    setStepIndex(0);
  }, [role, isOpen]);

  if (!isOpen || steps.length === 0) return null;

  const safeIndex = Math.min(stepIndex, steps.length - 1);
  const currentStep = steps[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tourLabel}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md rounded-[26px] bg-white/95 dark:bg-[#0B1726]/95 backdrop-blur-2xl border border-amber-500/40 shadow-[0_24px_60px_-12px_rgba(245,158,11,0.32)] p-5 sm:p-6 space-y-4">
        {/* Top pill header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Compass className="w-4 h-4" />
            </span>
            <div>
              <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                {tourLabel}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Step {safeIndex + 1} of {steps.length} · {currentStep.areaLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose(true)}
            aria-label="Skip guided tour"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress dots */}
        <div className="flex items-center gap-1.5">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Jump to tour step ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === safeIndex
                  ? 'w-7 bg-amber-500'
                  : idx < safeIndex
                  ? 'w-3 bg-amber-500/45'
                  : 'w-3 bg-slate-200 dark:bg-slate-700'
              }`}
            />
          ))}
        </div>

        {/* Smoke message content */}
        <div className="space-y-2.5">
          <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
            {currentStep.title}
          </h3>
          <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {currentStep.description}
          </p>
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25">
            <p className="text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
              <strong className="font-bold">Tip:</strong> {currentStep.tip}
            </p>
          </div>
        </div>

        {/* Optional quick jump for Student tabs */}
        {role === 'student' && currentStep.studentTab && onNavigateStudentTab && (
          <button
            type="button"
            onClick={() => onNavigateStudentTab(currentStep.studentTab!)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
          >
            <span>Open this section now</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Footer controls */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onClose(true)}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onClose(true);
                } else {
                  setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
                }
              }}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-sm cursor-pointer"
            >
              <span>{isLast ? 'Finish Tour' : 'Next'}</span>
              {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
