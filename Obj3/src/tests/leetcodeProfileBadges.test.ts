import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLeetCodeBadges } from '../services/leetcodeProfileBadges.js';

test('prefers official LeetCode badge names and preserves an empty official result', () => {
  assert.deepEqual(
    resolveLeetCodeBadges([{ displayName: '50 Days Badge' }], ['Self-reported badge']),
    { badges: ['50 Days Badge'], badgesSource: 'leetcode' }
  );
  assert.deepEqual(resolveLeetCodeBadges([], ['Self-reported badge']), {
    badges: [],
    badgesSource: 'leetcode',
  });
});

test('uses sanitized self-reported badges only when official badge data is unavailable', () => {
  assert.deepEqual(
    resolveLeetCodeBadges(undefined, ['  Annual Badge  ', 'annual badge', '', 'Streak Badge']),
    { badges: ['Annual Badge', 'Streak Badge'], badgesSource: 'self-reported' }
  );
  assert.deepEqual(resolveLeetCodeBadges(undefined, []), {});
});

test('limits self-reported badge names and their length', () => {
  const result = resolveLeetCodeBadges(
    undefined,
    Array.from({ length: 22 }, (_, index) => `Badge ${index} ${'x'.repeat(100)}`)
  );

  assert.equal(result.badges?.length, 20);
  assert.ok(result.badges?.every((badge) => badge.length <= 80));
});
