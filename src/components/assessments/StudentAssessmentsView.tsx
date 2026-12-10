import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  ClipboardCheck,
  ExternalLink,
  Info,
  Trophy,
} from 'lucide-react';
import {
  AssessmentParticipant,
  AssessmentRecord,
  AssessmentResult,
  AssessmentScoringPolicy,
  StudentRecord,
} from '../../types';
import {
  ASSESSMENT_CATEGORIES,
  buildStudentAssessmentHistory,
  computeIndividualAssessmentLeaderboard,
  computeOverallAssessmentLeaderboard,
  DEFAULT_SCORING_POLICY,
  TIE_BREAKING_POLICY_SUMMARY,
} from '../../utils/assessmentLogic';
import { EmptyState } from '../common/EmptyState';

interface StudentAssessmentsViewProps {
  student: StudentRecord;
  allStudents: StudentRecord[];
  assessments: AssessmentRecord[];
  participants: AssessmentParticipant[];
  results: AssessmentResult[];
  scoringPolicies: AssessmentScoringPolicy[];
}

export const StudentAssessmentsView: React.FC<StudentAssessmentsViewProps> = ({
  student,
  allStudents,
  assessments,
  participants,
  results,
  scoringPolicies,
}) => {
  const [subTab, setSubTab] = useState<'my' | 'individual' | 'overall'>('my');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [selectedLeaderboardAssessmentId, setSelectedLeaderboardAssessmentId] = useState<string>('');

  const activePolicy = useMemo(
    () => scoringPolicies.find((p) => p.isActive) || scoringPolicies[0] || DEFAULT_SCORING_POLICY,
    [scoringPolicies]
  );

  // Chronological history strictly filtered to what student may see (published marks only; non-Draft assigned)
  const history = useMemo(() => {
    const items = buildStudentAssessmentHistory(
      student.id,
      assessments,
      participants,
      results,
      allStudents,
      'student'
    );
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (dateFrom && item.date < dateFrom) return false;
      if (dateTo && item.date > dateTo) return false;
      return true;
    });
  }, [student.id, assessments, participants, results, allStudents, categoryFilter, dateFrom, dateTo]);

  const publishedAssessments = useMemo(
    () => assessments.filter((a) => a.resultsPublished && a.status !== 'Draft'),
    [assessments]
  );

  const activeLeaderboardAssessment = useMemo(() => {
    return (
      publishedAssessments.find((a) => a.id === selectedLeaderboardAssessmentId) ||
      publishedAssessments[0] ||
      null
    );
  }, [publishedAssessments, selectedLeaderboardAssessmentId]);

  const individualLeaderboard = useMemo(() => {
    if (!activeLeaderboardAssessment) return [];
    return computeIndividualAssessmentLeaderboard(
      activeLeaderboardAssessment,
      results,
      participants,
      allStudents,
      'student'
    );
  }, [activeLeaderboardAssessment, results, participants, allStudents]);

  const overallLeaderboard = useMemo(() => {
    return computeOverallAssessmentLeaderboard(
      assessments,
      results,
      participants,
      allStudents,
      'student',
      {
        category: categoryFilter,
        dateFrom,
        dateTo,
      }
    );
  }, [assessments, results, participants, allStudents, categoryFilter, dateFrom, dateTo]);

  const myOverallEntry = useMemo(
    () => overallLeaderboard.find((r) => r.studentId === student.id) || null,
    [overallLeaderboard, student.id]
  );

  const publishedAttempts = useMemo(
    () => history.filter((h) => h.resultsPublished && h.percentage !== null),
    [history]
  );

  return (
    <div className="space-y-6">
      {/* Header + Student Assessment KPIs */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-amber-500">
              Elite Squad Performance Ledger
            </span>
            <h2 className="text-xl font-bold font-serif-display text-[#0A192F] dark:text-white mt-0.5">
              Assessments &amp; Leaderboards
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Track scheduled coding &amp; aptitude tests, published scores, chronological percentage trends, and Elite Squad standings.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'my' as const, label: 'My Assessments & Trend', icon: ClipboardCheck },
              { id: 'individual' as const, label: 'Assessment Leaderboards', icon: Award },
              { id: 'overall' as const, label: 'Overall Elite Squad', icon: Trophy },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors border ${
                    subTab === t.id
                      ? 'bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 dark:font-bold border-[#0A192F] dark:border-amber-400 shadow-sm'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-white/20 hover:bg-slate-200 dark:hover:bg-white/15'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Real metrics computed strictly from published records */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] font-bold uppercase text-slate-400">Assigned Tests</p>
            <p className="text-xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">{history.length}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] font-bold uppercase text-slate-400">Published Results</p>
            <p className="text-xl font-bold font-mono text-teal-500 mt-1">{publishedAttempts.length}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] font-bold uppercase text-slate-400">Overall Squad Rank</p>
            <p className="text-xl font-bold font-mono text-amber-500 mt-1">
              {myOverallEntry ? `#${myOverallEntry.rank}` : '—'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] font-bold uppercase text-slate-400">Avg Published %</p>
            <p className="text-xl font-bold font-mono text-[#0A192F] dark:text-white mt-1">
              {myOverallEntry ? `${myOverallEntry.averagePercentage}%` : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
        >
          <option value="All">All Assessment Categories</option>
          {ASSESSMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
        />
      </div>

      {/* MY ASSESSMENTS & REAL PERCENTAGE TREND */}
      {subTab === 'my' && (
        <div className="space-y-5">
          {publishedAttempts.length > 0 && (
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0A192F] dark:text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-teal-500" />
                  Published Assessment Percentage Progression
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {publishedAttempts.length} published test(s)
                </span>
              </div>
              <div className="flex items-end gap-3 h-36 pt-4 overflow-x-auto pb-2">
                {publishedAttempts
                  .slice()
                  .reverse()
                  .map((item) => {
                    const pct = item.percentage ?? 0;
                    return (
                      <div
                        key={item.assessmentId}
                        className="flex flex-col items-center justify-end min-w-[72px] h-full gap-1.5"
                      >
                        <span className="text-[11px] font-mono font-bold text-teal-500">{pct}%</span>
                        <div className="w-8 bg-slate-100 dark:bg-[#081524] rounded-t-lg h-20 flex items-end overflow-hidden">
                          <div
                            style={{ height: `${Math.max(4, Math.min(100, pct))}%` }}
                            className="w-full bg-gradient-to-t from-[#0D9488] to-amber-500 rounded-t-lg transition-all"
                          />
                        </div>
                        <span className="text-[10px] text-slate-500 truncate max-w-[70px]" title={item.title}>
                          {item.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {history.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="No Assessments Assigned Yet"
              description="When Elite Squad assessments are scheduled for you or results are published, your score history, rank, and performance progression will appear here."
            />
          ) : (
            <div className="space-y-3">
              {history.map((item) => {
                const fullAssess = assessments.find((a) => a.id === item.assessmentId);
                return (
                  <div
                    key={item.assessmentId}
                    className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500">
                          {item.category}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                          {item.platform}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">{item.date}</span>
                      </div>
                      <h4 className="text-sm font-bold text-[#0A192F] dark:text-white mt-1">{item.title}</h4>
                      {fullAssess?.instructions && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{fullAssess.instructions}</p>
                      )}
                      {fullAssess?.externalUrl && !item.resultsPublished && (
                        <a
                          href={fullAssess.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-teal-500 hover:underline mt-1 font-semibold"
                        >
                          Open Assessment Link <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      {item.resultsPublished && item.obtainedMarks !== null ? (
                        <div>
                          <div className="text-sm font-bold font-mono text-teal-500">
                            {item.obtainedMarks} / {item.maxMarks} ({item.percentage}%)
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {item.rank ? `Rank #${item.rank} of ${item.totalRanked}` : item.completionStatus}
                          </div>
                        </div>
                      ) : (
                        <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                          {item.participationState === 'Exempted'
                            ? 'Exempted'
                            : item.participationState === 'Absent'
                            ? 'Absent'
                            : 'Results Pending Publication'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PUBLISHED INDIVIDUAL LEADERBOARDS */}
      {subTab === 'individual' && (
        <div className="space-y-4">
          {publishedAssessments.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No Published Assessment Leaderboards Yet"
              description="Individual assessment leaderboards appear automatically once staff publish results."
            />
          ) : (
            <>
              <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider shrink-0">
                  Select Published Assessment:
                </label>
                <select
                  value={activeLeaderboardAssessment?.id || ''}
                  onChange={(e) => setSelectedLeaderboardAssessmentId(e.target.value)}
                  className="w-full max-w-md px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {publishedAssessments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.scheduledDate})
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-500 shrink-0" />
                <span>{TIE_BREAKING_POLICY_SUMMARY}</span>
              </div>

              {individualLeaderboard.length === 0 ? (
                <EmptyState
                  icon={Trophy}
                  title="No Ranked Submissions Recorded"
                  description="No submitted entries were published for this assessment."
                />
              ) : (
                <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Dept / Batch</th>
                        <th className="px-4 py-3">Score</th>
                        <th className="px-4 py-3">Percentage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {individualLeaderboard.map((row) => (
                        <tr
                          key={row.studentId}
                          className={row.studentId === student.id ? 'bg-amber-500/10 font-semibold' : ''}
                        >
                          <td className="px-4 py-3 font-mono font-bold text-amber-500">#{row.rank}</td>
                          <td className="px-4 py-3">
                            <div>{row.studentName}</div>
                            <div className="text-[11px] font-mono text-slate-400">{row.rollNo}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {row.department} · {row.batchYear}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold">
                            {row.obtainedMarks} / {row.maxMarks}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-teal-500">{row.percentage}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* OVERALL ELITE SQUAD LEADERBOARD */}
      {subTab === 'overall' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              <strong>{activePolicy.name}:</strong> Normalized 0–{activePolicy.normalizedScale} points per published assessment multiplied by weight. Unattempted/exempted tests are never scored zero.
            </span>
          </div>

          {overallLeaderboard.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="No Cumulative Standings Published Yet"
              description="The Overall Elite Squad Assessment Leaderboard populates dynamically as assessment results are published."
            />
          ) : (
            <div className="bg-white dark:bg-[#0E2033] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Dept / Batch</th>
                    <th className="px-4 py-3">Attempted</th>
                    <th className="px-4 py-3">Normalized Points</th>
                    <th className="px-4 py-3">Avg %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overallLeaderboard.map((row) => (
                    <tr
                      key={row.studentId}
                      className={row.studentId === student.id ? 'bg-amber-500/10 font-semibold' : ''}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-amber-500">#{row.rank}</td>
                      <td className="px-4 py-3">
                        <div>{row.studentName}</div>
                        <div className="text-[11px] font-mono text-slate-400">{row.rollNo}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {row.department} · {row.batchYear}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {row.assessmentsAttempted} / {row.totalEligibleAssessments}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-amber-500">{row.weightedScore}</td>
                      <td className="px-4 py-3 font-mono font-bold text-teal-500">{row.averagePercentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
