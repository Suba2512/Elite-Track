import { CodingPlatformProfile, StudentRecord } from '../types';
import { matchesBatchAndForum } from './batchUtils';

export type LeaderboardDimension = 'overall' | 'leetcode' | 'codeforces' | 'codechef' | 'streaks';
export type LeaderboardTimeWindow = 'all-time' | 'monthly' | 'weekly';

export interface LeaderboardEntry {
  rank: number;
  student: StudentRecord;
  overallScore: number;
  lcTotal: number;
  lcEasy: number;
  lcMedium: number;
  lcHard: number;
  cfRating: number;
  cfSolves: number;
  cfRank: string;
  ccRating: number;
  ccSolves: number;
  ccStars: string;
  streakDays: number;
  weeklySolved: number;
  totalSolved: number;
  primaryMetricLabel: string;
  primaryMetricValue: string | number;
  badge?: 'gold' | 'silver' | 'bronze';
}

/**
 * Eligible Departments for Elite Placement Cohort (Strictly CSE, IT, AI&DS - ECE Excluded)
 */
export const ELIGIBLE_DEPARTMENTS = [
  'Computer Science & Engineering',
  'Information Technology',
  'Artificial Intelligence & Data Science',
];

export function isEligibleDepartment(dept: string): boolean {
  if (!dept) return false;
  const lower = dept.toLowerCase();
  // Exclude ECE explicitly
  if (lower.includes('electronics') || lower.includes('communication') || lower.includes('ece')) {
    return false;
  }
  return (
    lower.includes('computer') ||
    lower.includes('cse') ||
    lower.includes('information') ||
    lower.includes('it') ||
    lower.includes('artificial') ||
    lower.includes('data') ||
    lower.includes('ai')
  );
}

/**
 * Transparent Weighted Scoring Formula from ARCHITECTURE.md (v3.4):
 * Higher weightage for Codeforces (4x), reduced for CodeChef (1x):
 * Score = (LC_Easy * 1) + (LC_Medium * 3) + (LC_Hard * 5) + (CF_Solves * 4) + (CC_Solves * 1) + (Streak * 5)
/**
 * Only server-verified platforms may contribute to official rankings and overall scores.
 * Self-reported or pending-verification counts must never inflate leaderboard positions.
 */
export function isVerifiedCodingPlatform(plat?: CodingPlatformProfile | null): boolean {
  return Boolean(plat && plat.verificationType === 'Auto-verified');
}

/**
 * Computes transparent Weighted Score based strictly on server-verified metrics:
 * (LeetCode Easy * 1) + (LeetCode Medium * 3) + (LeetCode Hard * 5) +
 * (Codeforces * 4) + (CodeChef * 1) + (Streak Days * 5)
 */
export function calculateStudentOverallScore(student: StudentRecord): number {
  const verifiedPlatforms = (student.platforms || []).filter(isVerifiedCodingPlatform);
  const lcPlat = verifiedPlatforms.find((p) => p.platform === 'LeetCode');
  const cfPlat = verifiedPlatforms.find((p) => p.platform === 'Codeforces');
  const ccPlat = verifiedPlatforms.find((p) => p.platform === 'CodeChef');

  const lcEasy = lcPlat?.easySolved ?? 0;
  const lcMedium = lcPlat?.mediumSolved ?? 0;
  const lcHard = lcPlat?.hardSolved ?? 0;

  const cfSolves = cfPlat?.solvedCount ?? 0;
  const ccSolves = ccPlat?.solvedCount ?? 0;
  const streak = student.streakDays ?? 0;

  const rawScore =
    lcEasy * 1 +
    lcMedium * 3 +
    lcHard * 5 +
    cfSolves * 4 +
    ccSolves * 1 +
    streak * 5;

  return Math.round(rawScore);
}

/**
 * Parses numeric rating from secondaryValue string or rating number
 */
export function extractRatingNumber(rating?: number, secondaryValue?: string): number {
  if (typeof rating === 'number' && rating > 0) return rating;
  if (!secondaryValue) return 0;
  const match = secondaryValue.match(/(\d[\d,]+)/);
  if (match) {
    return parseInt(match[1].replace(/,/g, ''), 10) || 0;
  }
  return 0;
}

/**
 * Computes multi-dimensional leaderboard standings with time window & department filtering
 */
export function computeLeaderboard(
  students: StudentRecord[],
  options: {
    dimension?: LeaderboardDimension;
    timeWindow?: LeaderboardTimeWindow;
    department?: string;
    batchYear?: string;
    forumName?: string;
    searchQuery?: string;
  } = {}
): LeaderboardEntry[] {
  const {
    dimension = 'overall',
    timeWindow = 'all-time',
    department = 'All',
    batchYear = 'All',
    forumName = 'All',
    searchQuery = '',
  } = options;

  const q = searchQuery.trim().toLowerCase();

  // 1. Filter students (Only CSE, IT, AI&DS are eligible - ECE excluded) + Batch & Forum
  const filtered = students.filter((s) => {
    if (!isEligibleDepartment(s.department)) {
      return false;
    }
    if (department !== 'All' && s.department !== department) {
      return false;
    }
    if (!matchesBatchAndForum(s, batchYear, forumName)) {
      return false;
    }
    if (q) {
      const matchName = s.name.toLowerCase().includes(q);
      const matchRoll = s.rollNo.toLowerCase().includes(q);
      const matchDept = s.department.toLowerCase().includes(q);
      if (!matchName && !matchRoll && !matchDept) return false;
    }
    return true;
  });

  // 2. Map enriched entries strictly from server-verified coding platforms
  const entries: Omit<LeaderboardEntry, 'rank' | 'badge'>[] = filtered.map((student) => {
    const verifiedPlatforms = (student.platforms || []).filter(isVerifiedCodingPlatform);
    const lcPlat = verifiedPlatforms.find((p) => p.platform === 'LeetCode');
    const cfPlat = verifiedPlatforms.find((p) => p.platform === 'Codeforces');
    const ccPlat = verifiedPlatforms.find((p) => p.platform === 'CodeChef');

    const lcEasy = lcPlat?.easySolved ?? 0;
    const lcMedium = lcPlat?.mediumSolved ?? 0;
    const lcHard = lcPlat?.hardSolved ?? 0;
    const lcTotal = lcPlat?.solvedCount ?? lcEasy + lcMedium + lcHard;

    const cfSolves = cfPlat?.solvedCount ?? 0;
    const cfRating = extractRatingNumber(cfPlat?.rating, cfPlat?.secondaryValue);
    const cfRank = String(
      cfPlat?.rank || (cfRating >= 1600 ? 'Expert' : cfRating >= 1400 ? 'Specialist' : cfRating >= 1200 ? 'Pupil' : 'Newbie')
    );

    const ccSolves = ccPlat?.solvedCount ?? 0;
    const ccRating = extractRatingNumber(ccPlat?.rating, ccPlat?.secondaryValue);
    const ccStars = String(
      ccPlat?.rank || (ccRating >= 2000 ? '5★' : ccRating >= 1800 ? '4★' : ccRating >= 1600 ? '3★' : '2★')
    );

    const streakDays = student.streakDays ?? 0;
    const weeklySolved = student.weeklyCurrentSolved ?? 0;
    const totalSolved = lcTotal + cfSolves + ccSolves;

    let overallScore = calculateStudentOverallScore(student);

    // Time window scaling
    if (timeWindow === 'weekly') {
      overallScore = Math.round(weeklySolved * 10 + streakDays * 5);
    } else if (timeWindow === 'monthly') {
      overallScore = Math.round(overallScore * 0.35 + weeklySolved * 5);
    }

    let primaryMetricLabel = 'Overall Score';
    let primaryMetricValue: string | number = overallScore.toLocaleString();

    if (dimension === 'leetcode') {
      primaryMetricLabel = 'LeetCode Solved';
      primaryMetricValue = lcTotal;
    } else if (dimension === 'codeforces') {
      primaryMetricLabel = 'CF Peak Rating';
      primaryMetricValue = `${cfRating} (${cfRank})`;
    } else if (dimension === 'codechef') {
      primaryMetricLabel = 'CodeChef Rating';
      primaryMetricValue = `${ccRating} (${ccStars})`;
    } else if (dimension === 'streaks') {
      primaryMetricLabel = 'Active Streak';
      primaryMetricValue = `${streakDays} Days`;
    }

    return {
      student,
      overallScore,
      lcTotal,
      lcEasy,
      lcMedium,
      lcHard,
      cfRating,
      cfSolves,
      cfRank,
      ccRating,
      ccSolves,
      ccStars,
      streakDays,
      weeklySolved,
      totalSolved,
      primaryMetricLabel,
      primaryMetricValue,
    };
  });

  // 3. Sort according to dimension
  entries.sort((a, b) => {
    if (dimension === 'overall') {
      if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
      return b.totalSolved - a.totalSolved;
    }
    if (dimension === 'leetcode') {
      if (b.lcTotal !== a.lcTotal) return b.lcTotal - a.lcTotal;
      if (b.lcHard !== a.lcHard) return b.lcHard - a.lcHard;
      return b.lcMedium - a.lcMedium;
    }
    if (dimension === 'codeforces') {
      if (b.cfRating !== a.cfRating) return b.cfRating - a.cfRating;
      return b.cfSolves - a.cfSolves;
    }
    if (dimension === 'codechef') {
      if (b.ccRating !== a.ccRating) return b.ccRating - a.ccRating;
      return b.ccSolves - a.ccSolves;
    }
    if (dimension === 'streaks') {
      if (b.streakDays !== a.streakDays) return b.streakDays - a.streakDays;
      return b.weeklySolved - a.weeklySolved;
    }
    return 0;
  });

  // 4. Assign ranks & podium badges
  return entries.map((item, index) => {
    const rank = index + 1;
    let badge: 'gold' | 'silver' | 'bronze' | undefined;
    if (rank === 1) badge = 'gold';
    else if (rank === 2) badge = 'silver';
    else if (rank === 3) badge = 'bronze';

    return {
      ...item,
      rank,
      badge,
    };
  });
}
