import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Sparkles,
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
  student: 'Student Workspace Guide',
  faculty: 'Faculty Mentor Guide',
  hod: 'HOD Oversight Guide',
  principal: 'Principal Executive Guide',
  super_admin: 'Super Admin Control Guide',
};

export const ROLE_TOUR_STEPS: Record<UserRole, GuidedTourStep[]> = {
  student: [
    {
      id: 'student-home',
      title: 'Dashboard & Live Submission Heatmap',
      areaLabel: 'Home · Analytics',
      description:
        'Track your verified coding total, active streak, and daily submission calendar. Use the top period filter to inspect a single month or full rolling year.',
      tip: 'Notice the pill beside your total: "Live Calendar Sync" means real LeetCode/Codeforces daily logs are loaded.',
      studentTab: 'home',
    },
    {
      id: 'student-coding-profiles',
      title: 'Link & Verify Coding Handles',
      areaLabel: 'Coding Profiles',
      description:
        'Connect your LeetCode, Codeforces, CodeChef, and GitHub handles and click Sync to pull official verified problem counts directly from platform APIs.',
      tip: 'Verified scores automatically update your rank in the Department Leaderboard and nightly institutional sync.',
      studentTab: 'coding-profiles',
    },
    {
      id: 'student-opportunities',
      title: 'Upcoming Opportunities & Contest Calendar',
      areaLabel: 'Opportunities · Calendar',
      description:
        'Browse approved hackathons and live programming contests automatically filtered to active and upcoming deadlines—never outdated events.',
      tip: 'Mark Interested or Participating and set contest reminders before registration closes.',
      studentTab: 'opportunities',
    },
    {
      id: 'student-assessments',
      title: 'Mentor Directives & Elite Squad Assessments',
      areaLabel: 'Commands · Assessments · Bell',
      description:
        'Reply to faculty commands with submission proofs, view your published Elite Squad assessment ranks, and track alerts in the notification bell.',
      tip: 'Keep your profile WhatsApp number and Skills updated so placement shortlists reflect your latest work.',
      studentTab: 'assessments',
    },
  ],
  faculty: [
    {
      id: 'faculty-students',
      title: 'Mentee Coding Progress & Profiles',
      areaLabel: 'Dashboard · Students · Leaderboards',
      description:
        'Monitor verified LeetCode, Codeforces, and streak totals for your assigned students. Filter by batch or search individual student dossiers.',
      tip: 'Export clean student dossiers anytime for placement cell check-ins without exposing private phone data across roles.',
    },
    {
      id: 'faculty-commands',
      title: 'Issue Directives & Verify Submissions',
      areaLabel: 'Issue Command · Command Tracking',
      description:
        'Assign weekly problem targets or hackathon deliverables to individual students or entire batches and verify their submitted proof links.',
      tip: 'Students receive instant in-app alerts when you publish a new directive.',
    },
    {
      id: 'faculty-daily-report',
      title: '10:00 PM IST Automated Daily Coding Report',
      areaLabel: 'Header Notification Bell',
      description:
        'Every night at 10:00 PM IST, Elite Track refreshes verified coding handles and sends a consolidated LeetCode & Codeforces count summary straight to your bell.',
      tip: 'Click "Mark all read" in the bell dropdown once reviewed—read status now saves directly to Supabase.',
    },
    {
      id: 'faculty-assessments-opps',
      title: 'Assessments & Opportunity Approval Pipeline',
      areaLabel: 'Opportunities · Assessments',
      description:
        'Approve discovered opportunities for students, create Elite Squad tests, and upload HackerRank/external Excel or CSV score sheets via the Import Wizard.',
      tip: 'Rows match automatically by Student Email, Roll No, or HackerRank Handle.',
    },
  ],
  hod: [
    {
      id: 'hod-overview',
      title: 'Department Cohort & Batch Scope',
      areaLabel: 'Overview · Cohort',
      description:
        'Monitor placement readiness strictly within your department, sliced dynamically by Academic Batch (e.g., 2024-2028) and Forum/Section.',
      tip: 'Department isolation prevents cross-department student leakage while keeping your entire branch visible.',
    },
    {
      id: 'hod-faculty',
      title: 'Live Department Faculty & Directives',
      areaLabel: 'Faculty Oversight · Directives',
      description:
        'View active faculty mentors assigned to your branch synced straight from Supabase profiles alongside department-wide mentor commands.',
      tip: 'Check the active mentor count to verify all placement advisors in your branch are provisioned.',
    },
    {
      id: 'hod-assessments',
      title: 'Department Leaderboard & Assessments',
      areaLabel: 'Leaderboard · Assessments',
      description:
        'Evaluate top coders, department-level Elite Squad assessment analytics, and tie-break rankings across batches.',
      tip: 'Only verified platform metrics contribute to branch leaderboard standings.',
    },
    {
      id: 'hod-reports',
      title: 'NAAC / NBA Departmental Workbooks',
      areaLabel: 'Accreditation & Reports',
      description:
        'Download audit-ready multi-sheet Excel reports covering your department cohorts, directives, and platform activity.',
      tip: 'Exports compute metrics directly from verified student logs with zero placeholder numbers.',
    },
  ],
  principal: [
    {
      id: 'principal-overview',
      title: 'Institution-Wide Executive KPIs',
      areaLabel: 'Institutional Overview',
      description:
        'View aggregated placement readiness, overall coding volume, and active cohort participation across every engineering department.',
      tip: 'Designed for college leadership oversight—read-only executive visibility separated cleanly from operational admin controls.',
    },
    {
      id: 'principal-departments',
      title: 'Cross-Department Performance Comparison',
      areaLabel: 'Departments · Placement Readiness',
      description:
        'Compare coding averages, assessment participation, and command completion percentages across CSE, IT, AI&DS, and other branches.',
      tip: 'Spot departments needing placement intervention early in the semester.',
    },
    {
      id: 'principal-assessments',
      title: 'Campus Contests, Hackathons & Assessments',
      areaLabel: 'Contests & Hackathons · Assessments',
      description:
        'Track institution-wide hackathon momentum and Elite Squad assessment benchmarks across all academic years.',
      tip: 'Data aggregates only verified coding syncs and faculty-verified records.',
    },
    {
      id: 'principal-reports',
      title: 'Consolidated Institutional Reports',
      areaLabel: 'Institutional Reports',
      description:
        'Export whole-college readiness sheets for governing body meetings, accreditation audits, and placement cell reviews.',
      tip: 'Need user provisioning or system configuration? Request your Super Admin for governance actions.',
    },
  ],
  super_admin: [
    {
      id: 'admin-overview',
      title: 'Platform Governance & Role Metrics',
      areaLabel: 'Overview',
      description:
        'Monitor institution-wide user counts across Students, Faculty, HODs, and Principal along with live Supabase and Obj3 backend status.',
      tip: 'All Super Admin endpoints require server-verified Supabase JWT and Super Admin database role.',
    },
    {
      id: 'admin-users',
      title: 'Users, Allowlist & Account Status',
      areaLabel: 'Users · Allowlist · Cohorts',
      description:
        'Pre-approve faculty/HOD emails, inspect user profiles, manage batch cohorts, adjust roles with audit logs, or safely deactivate/reactivate accounts.',
      tip: 'Deactivated accounts are immediately blocked at JWT verification in the backend.',
    },
    {
      id: 'admin-discovery-cron',
      title: 'Discovery APIs & Nightly 10 PM Report',
      areaLabel: 'Opportunities · System Health',
      description:
        'Enable or trigger Devpost/Codeforces/CodeChef/LeetCode discovery runs and run or verify the 10:00 PM IST automated faculty coding summary.',
      tip: 'Use "Run 10 PM Faculty Report Now" inside System Health to test faculty daily notifications anytime.',
    },
    {
      id: 'admin-security-notifs',
      title: 'Audit Trail & Notification Delivery',
      areaLabel: 'Security & Audit · Notifications',
      description:
        'Review immutable admin audit logs and notification status. Automated WhatsApp sending remains safely disabled by server guardrails.',
      tip: 'No secret keys, passwords, or unrecorded metrics are exposed in the console.',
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
  isOpen: boolean;
  onClose: (markCompleted?: boolean) => void;
  onNavigateStudentTab?: (tab: StudentTab) => void;
}

export const RoleGuidedTour: React.FC<RoleGuidedTourProps> = ({
  role,
  isOpen,
  onClose,
  onNavigateStudentTab,
}) => {
  const steps = getTourStepsForRole(role);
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
      aria-label={ROLE_TOUR_LABELS[role]}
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
                {ROLE_TOUR_LABELS[role]}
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
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
              {currentStep.tip}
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
