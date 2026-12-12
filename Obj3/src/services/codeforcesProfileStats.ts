export interface CodeforcesSubmission {
  verdict?: string;
  problem?: {
    contestId?: number;
    index?: string;
    name?: string;
    rating?: number;
  };
}

export interface CodeforcesProfileStats {
  solvedCount: number;
  problemRatingRanges?: Record<string, number>;
}

const PROBLEM_RATING_RANGES = [
  { label: '<1200', matches: (rating: number) => rating < 1200 },
  { label: '1200–1599', matches: (rating: number) => rating < 1600 },
  { label: '1600–1999', matches: (rating: number) => rating < 2000 },
  { label: '2000–2399', matches: (rating: number) => rating < 2400 },
  { label: '2400+', matches: () => true },
];

export function summarizeCodeforcesSolvedSubmissions(
  submissions: CodeforcesSubmission[]
): CodeforcesProfileStats {
  const solvedProblems = new Map<string, number | undefined>();

  for (const submission of submissions) {
    const problem = submission.problem;
    if (submission.verdict !== 'OK' || !problem) continue;

    const problemId = `${problem.contestId ?? 'p'}-${problem.index || problem.name || 'unknown'}`;
    if (!solvedProblems.has(problemId) || solvedProblems.get(problemId) === undefined) {
      solvedProblems.set(problemId, Number.isFinite(problem.rating) ? problem.rating : undefined);
    }
  }

  const problemRatingRanges: Record<string, number> = Object.fromEntries(
    PROBLEM_RATING_RANGES.map(({ label }) => [label, 0])
  );
  let ratedSolvedCount = 0;

  for (const rating of solvedProblems.values()) {
    if (typeof rating !== 'number' || !Number.isFinite(rating)) continue;
    const range = PROBLEM_RATING_RANGES.find(({ matches }) => matches(rating));
    if (range) {
      problemRatingRanges[range.label] += 1;
      ratedSolvedCount += 1;
    }
  }

  return {
    solvedCount: solvedProblems.size,
    problemRatingRanges: ratedSolvedCount > 0 ? problemRatingRanges : undefined,
  };
}
