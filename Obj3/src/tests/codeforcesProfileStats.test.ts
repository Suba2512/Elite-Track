import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCodeforcesSolvedSubmissions } from '../services/codeforcesProfileStats.js';

test('Codeforces solved summary deduplicates accepted problems and groups their ratings', () => {
  const result = summarizeCodeforcesSolvedSubmissions([
    { verdict: 'OK', problem: { contestId: 1, index: 'A', rating: 800 } },
    { verdict: 'OK', problem: { contestId: 1, index: 'A', rating: 800 } },
    { verdict: 'OK', problem: { contestId: 1, index: 'B', rating: 1500 } },
    { verdict: 'OK', problem: { contestId: 1, index: 'C', rating: 2200 } },
    { verdict: 'OK', problem: { contestId: 1, index: 'D' } },
    { verdict: 'WRONG_ANSWER', problem: { contestId: 1, index: 'E', rating: 1200 } },
  ]);

  assert.equal(result.solvedCount, 4);
  assert.deepEqual(result.problemRatingRanges, {
    '<1200': 1,
    '1200–1599': 1,
    '1600–1999': 0,
    '2000–2399': 1,
    '2400+': 0,
  });
});

test('Codeforces solved summary omits problem-rating ranges when no ratings are available', () => {
  const result = summarizeCodeforcesSolvedSubmissions([
    { verdict: 'OK', problem: { contestId: 1, index: 'A' } },
  ]);

  assert.equal(result.solvedCount, 1);
  assert.equal(result.problemRatingRanges, undefined);
});
