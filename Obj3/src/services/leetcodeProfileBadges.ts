export type LeetCodeBadgeSource = 'leetcode' | 'self-reported';

export interface LeetCodeBadges {
  badges?: string[];
  badgesSource?: LeetCodeBadgeSource;
}

const MAX_BADGES = 20;
const MAX_BADGE_NAME_LENGTH = 80;

function normalizeBadgeNames(values: unknown[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const rawName = typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'displayName' in value
        ? value.displayName
        : undefined;
    if (typeof rawName !== 'string') continue;

    const name = rawName.trim().slice(0, MAX_BADGE_NAME_LENGTH);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;

    seen.add(key);
    names.push(name);
    if (names.length === MAX_BADGES) break;
  }

  return names;
}

export function resolveLeetCodeBadges(
  officialBadges: unknown,
  selfReportedBadges: unknown
): LeetCodeBadges {
  if (Array.isArray(officialBadges)) {
    return {
      badges: normalizeBadgeNames(officialBadges),
      badgesSource: 'leetcode',
    };
  }

  const reported = Array.isArray(selfReportedBadges)
    ? normalizeBadgeNames(selfReportedBadges)
    : [];
  return reported.length
    ? { badges: reported, badgesSource: 'self-reported' }
    : {};
}
