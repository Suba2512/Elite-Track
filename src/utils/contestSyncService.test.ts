import test from 'node:test';
import assert from 'node:assert/strict';
import { generateExpectedContestSchedule } from './contestSyncService';

test('expected contest schedule generates future-only, explicitly estimated listing entries', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const estimates = generateExpectedContestSchedule(now, 30);

  assert.ok(estimates.length > 0);
  assert.ok(estimates.every((contest) => contest.isEstimated));
  assert.ok(estimates.every((contest) => new Date(contest.startTime).getTime() > now.getTime()));
  assert.ok(estimates.every((contest) => contest.url === contest.officialUrl));
  assert.ok(estimates.every((contest) => contest.url === (
    contest.platform === 'LeetCode'
      ? 'https://leetcode.com/contest/'
      : 'https://www.codechef.com/contests'
  )));

  const weekly = estimates.filter((contest) => contest.title.includes('Weekly Contest'));
  const biweekly = estimates.filter((contest) => contest.title.includes('Biweekly Contest'));
  const starters = estimates.filter((contest) => contest.platform === 'CodeChef');

  assert.ok(weekly.length > 0);
  assert.ok(biweekly.length > 0);
  assert.ok(starters.length > 0);
  for (const contest of weekly) {
    const start = new Date(contest.startTime);
    assert.equal(start.getUTCDay(), 0);
    assert.equal(start.getUTCHours(), 2);
    assert.equal(start.getUTCMinutes(), 30);
  }
  for (const contest of biweekly) {
    const start = new Date(contest.startTime);
    assert.equal(start.getUTCDay(), 6);
    assert.equal(start.getUTCHours(), 14);
    assert.equal(start.getUTCMinutes(), 30);
  }
  for (const contest of starters) {
    const start = new Date(contest.startTime);
    assert.equal(start.getUTCDay(), 3);
    assert.equal(start.getUTCHours(), 14);
    assert.equal(start.getUTCMinutes(), 30);
  }
});
