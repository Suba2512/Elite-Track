import { StudentRecord } from '../types';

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
 * Transparent Weighted Scoring Formula from ARCHITECTURE.md:
 * Score = (LC_Easy * 1) + (LC_Medium * 3) + (LC_Hard * 5) + (CF_Solves * 2) + (CC_Solves * 1.5) + (Streak * 5)
 */
export function calculateStudentOverallScore(student: StudentRecord): number {
  const lcPlat = student.platforms.find((p) => p.platform === 'LeetCode');
  const cfPlat = student.platforms.find((p) => p.platform === 'Codeforces');
  const ccPlat = student.platforms.find((p) => p.platform === 'CodeChef');

  const lcEasy = lcPlat?.easySolved ?? student.problemsEasy ?? 0;
  const lcMedium = lcPlat?.mediumSolved ?? student.problemsMedium ?? 0;
  const lcHard = lcPlat?.hardSolved ?? student.problemsHard ?? 0;

  const cfSolves = cfPlat?.solvedCount ?? 0;
  const ccSolves = ccPlat?.solvedCount ?? 0;
  const streak = student.streakDays ?? 0;

  const rawScore =
    lcEasy * 1 +
    lcMedium * 3 +
    lcHard * 5 +
    cfSolves * 2 +
    ccSolves * 1.5 +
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
    searchQuery?: string;
  } = {}
): LeaderboardEntry[] {
  const {
    dimension = 'overall',
    timeWindow = 'all-time',
    department = 'All',
    searchQuery = '',
  } = options;

  const q = searchQuery.trim().toLowerCase();

  // 1. Filter students
  const filtered = students.filter((s) => {
    if (department !== 'All' && s.department !== department) {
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

  // 2. Map enriched entries
  const entries: Omit<LeaderboardEntry, 'rank' | 'badge'>[] = filtered.map((student) => {
    const lcPlat = student.platforms.find((p) => p.platform === 'LeetCode');
    const cfPlat = student.platforms.find((p) => p.platform === 'Codeforces');
    const ccPlat = student.platforms.find((p) => p.platform === 'CodeChef');

    const lcEasy = lcPlat?.easySolved ?? student.problemsEasy ?? 0;
    const lcMedium = lcPlat?.mediumSolved ?? student.problemsMedium ?? 0;
    const lcHard = lcPlat?.hardSolved ?? student.problemsHard ?? 0;
    const lcTotal = lcPlat?.solvedCount ?? lcEasy + lcMedium + lcHard;

    const cfSolves = cfPlat?.solvedCount ?? 0;
    const cfRating = extractRatingNumber(cfPlat?.rating, cfPlat?.secondaryValue);
    const cfRank = cfPlat?.rank || (cfRating >= 1600 ? 'Expert' : cfRating >= 1400 ? 'Specialist' : cfRating >= 1200 ? 'Pupil' : 'Newbie');

    const ccSolves = ccPlat?.solvedCount ?? 0;
    const ccRating = extractRatingNumber(ccPlat?.rating, ccPlat?.secondaryValue);
    const ccStars = ccPlat?.rank || (ccRating >= 2000 ? '5★' : ccRating >= 1800 ? '4★' : ccRating >= 1600 ? '3★' : '2★');

    const streakDays = student.streakDays ?? 0;
    const weeklySolved = student.weeklyCurrentSolved ?? 0;
    const totalSolved = student.totalSolved ?? (lcTotal + cfSolves + ccSolves);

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
