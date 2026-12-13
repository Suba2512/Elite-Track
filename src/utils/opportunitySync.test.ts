import test from 'node:test';
import assert from 'node:assert/strict';
import { Opportunity } from '../types';
import {
  computeOpportunityDaysLeft,
  isDirectPublishContest,
  isFacultyReviewableOpportunity,
  isOpportunityExpired,
  loadUnifiedOpportunities,
  normalizeOpportunityUrl,
  reconcileOpportunities,
} from './opportunitySync';
import { filterOpportunities } from './logic';

const NOW_MS = new Date('2026-12-08T12:00:00Z').getTime();

function makeOpp(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: 'opp-1',
    title: 'Google Solution Challenge 2026',
    company: 'Google',
    category: 'Hackathon',
    deadline: 'Dec 20, 2026',
    daysLeft: 12,
    source: 'Devpost',
    pipelineStage: 'Approved',
    eventStatus: 'Registration Open',
    eligibility: 'All Engineering Students',
    prizeOrPerk: 'Mentorship & Prizes',
    dates: 'Dec 20, 2026',
    registrationUrl: 'https://devpost.com/google-solution-2026',
    description: 'Build real AI solutions.',
    saved: false,
    remindMe: false,
    tags: ['AI'],
    ...overrides,
  };
}

test('direct platform contests bypass faculty opportunity review without changing other review items', () => {
  for (const platform of ['Codeforces', 'LeetCode', 'CodeChef']) {
    assert.equal(isDirectPublishContest(makeOpp({ category: 'Contest', source: platform })), true);
  }

  assert.equal(isDirectPublishContest(makeOpp({ category: 'Hackathon', source: 'Codeforces' })), false);
  assert.equal(isDirectPublishContest(makeOpp({ category: 'Contest', source: 'Unstop' })), false);
});

test('faculty review only includes live opportunities with exact event links', () => {
  const exactEvent = makeOpp({
    id: 'opp-exact',
    officialEventUrl: 'https://unstop.com/hackathons/nec-ai-challenge',
  });
  const genericPortal = makeOpp({
    id: 'opp-generic',
    officialEventUrl: 'https://unstop.com',
    registrationUrl: 'https://unstop.com',
  });
  const expiredExactEvent = makeOpp({
    id: 'opp-expired',
    officialEventUrl: 'https://devpost.com/software/nec-ai-challenge',
    deadline: 'Dec 01, 2026',
  });

  assert.equal(isFacultyReviewableOpportunity(exactEvent), true);
  assert.equal(isFacultyReviewableOpportunity(genericPortal), false);
  assert.equal(isFacultyReviewableOpportunity(expiredExactEvent), false);
});

test('loadUnifiedOpportunities returns Obj3 opportunities when Supabase table is empty', async () => {
  const obj3Opp = makeOpp({ id: 'opp-google', pipelineStage: 'Approved' });
  const result = await loadUnifiedOpportunities({
    role: 'student',
    isSupabaseConfigured: true,
    fetchSupabase: async () => ({ opportunities: [], error: null }),
    fetchObj3: async () => ({ opportunities: [obj3Opp], error: null }),
  });

  assert.equal(result.error, null);
  assert.equal(result.opportunities.length, 1);
  assert.equal(result.opportunities[0].id, 'opp-google');
  assert.equal(result.sources.supabaseCount, 0);
  assert.equal(result.sources.obj3Count, 1);
});

test('loadUnifiedOpportunities surfaces error without injecting fake sample records when both fail', async () => {
  const result = await loadUnifiedOpportunities({
    role: 'student',
    isSupabaseConfigured: true,
    fetchSupabase: async () => ({ opportunities: [], error: 'Supabase offline' }),
    fetchObj3: async () => ({ opportunities: [], error: 'Backend unreachable', unreachable: true }),
  });

  assert.equal(result.opportunities.length, 0);
  assert.ok(result.error && result.error.length > 0);
});

test('loadUnifiedOpportunities preserves Supabase data when Obj3 backend fails', async () => {
  const supaOpp = makeOpp({ id: 'supa-uuid-1', title: 'Microsoft Imagine Cup' });
  const result = await loadUnifiedOpportunities({
    role: 'student',
    isSupabaseConfigured: true,
    fetchSupabase: async () => ({ opportunities: [supaOpp], error: null }),
    fetchObj3: async () => ({ opportunities: [], error: 'Backend offline', unreachable: true }),
  });

  assert.equal(result.error, null);
  assert.equal(result.opportunities.length, 1);
  assert.equal(result.opportunities[0].id, 'supa-uuid-1');
});

test('reconcileOpportunities deduplicates across Supabase and Obj3 cleanly with Supabase precedence', () => {
  assert.equal(
    normalizeOpportunityUrl('https://www.Devpost.com/hackathons/google/?utm_source=email&ref=x/'),
    'devpost.com/hackathons/google'
  );

  const supaOpp = makeOpp({
    id: 'supa-1',
    title: 'Google Solution Challenge 2026',
    registrationUrl: 'https://www.devpost.com/google-solution-2026/',
    saved: false,
  });
  const obj3Dup = makeOpp({
    id: 'opp-google',
    title: 'Google Solution Challenge 2026',
    registrationUrl: 'https://devpost.com/google-solution-2026?utm_medium=social',
    saved: true,
  });
  const obj3Unique = makeOpp({
    id: 'opp-sih',
    title: 'Smart India Hackathon 2026',
    company: 'MIC',
    registrationUrl: 'https://sih.gov.in',
  });

  const merged = reconcileOpportunities({
    supabaseOpps: [supaOpp],
    obj3Opps: [obj3Dup, obj3Unique],
    userRole: 'student',
    nowMs: NOW_MS,
  });

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'supa-1');
  assert.equal(merged[0].saved, true);
  assert.equal(merged[1].id, 'opp-sih');
});

test('reconcileOpportunities enforces strict student approval & expiration filtering while preserving faculty review queue', () => {
  const approvedUpcoming = makeOpp({
    id: 'opp-ok',
    title: 'Approved Hackathon',
    registrationUrl: 'https://example.com/ok',
    pipelineStage: 'Approved',
    deadline: 'Dec 15, 2026',
  });
  const pendingApproval = makeOpp({
    id: 'opp-pending',
    title: 'Pending Hackathon',
    registrationUrl: 'https://example.com/pending',
    pipelineStage: 'Fetched',
    deadline: 'Dec 15, 2026',
  });
  const verifiedNotApproved = makeOpp({
    id: 'opp-ver',
    title: 'Verified Hackathon',
    registrationUrl: 'https://example.com/ver',
    pipelineStage: 'Verified',
    deadline: 'Dec 15, 2026',
  });
  const rejected = makeOpp({
    id: 'opp-rej',
    title: 'Rejected Hackathon',
    registrationUrl: 'https://example.com/rej',
    pipelineStage: 'Rejected',
    deadline: 'Dec 15, 2026',
  });
  const expiredDateWithStaleDaysLeft = makeOpp({
    id: 'opp-expired',
    title: 'Expired Hackathon',
    registrationUrl: 'https://example.com/expired',
    pipelineStage: 'Approved',
    eventStatus: 'Registration Open',
    deadline: 'Dec 01, 2026',
    daysLeft: 5,
  });

  assert.equal(isOpportunityExpired(expiredDateWithStaleDaysLeft, NOW_MS), true);

  const studentFeed = reconcileOpportunities({
    supabaseOpps: [approvedUpcoming, pendingApproval],
    obj3Opps: [verifiedNotApproved, rejected, expiredDateWithStaleDaysLeft],
    userRole: 'student',
    nowMs: NOW_MS,
  });

  assert.equal(studentFeed.length, 1);
  assert.equal(studentFeed[0].id, 'opp-ok');

  // By default, expired items are also excluded from faculty/leadership feeds so finished years-ago events never clutter views
  const facultyUpcomingFeed = reconcileOpportunities({
    supabaseOpps: [approvedUpcoming, pendingApproval],
    obj3Opps: [verifiedNotApproved, rejected, expiredDateWithStaleDaysLeft],
    userRole: 'faculty',
    nowMs: NOW_MS,
  });

  assert.equal(facultyUpcomingFeed.length, 4);
  assert.equal(facultyUpcomingFeed.some((o) => o.id === 'opp-expired'), false);

  // History view explicitly includes expired records with normalized Expired status & daysLeft=0
  const facultyHistoryFeed = reconcileOpportunities({
    supabaseOpps: [approvedUpcoming, pendingApproval],
    obj3Opps: [verifiedNotApproved, rejected, expiredDateWithStaleDaysLeft],
    userRole: 'faculty',
    includeExpired: true,
    nowMs: NOW_MS,
  });
  assert.equal(facultyHistoryFeed.length, 5);
  const expiredInFaculty = facultyHistoryFeed.find((o) => o.id === 'opp-expired');
  assert.equal(expiredInFaculty?.eventStatus, 'Expired');
  assert.equal(expiredInFaculty?.daysLeft, 0);

  // Also ensure filterOpportunities excludes past deadlines even without daysLeft === 0
  const uiFiltered = filterOpportunities([approvedUpcoming, expiredDateWithStaleDaysLeft], {});
  assert.equal(uiFiltered.length, 1);
  assert.equal(uiFiltered[0].id, 'opp-ok');
});

test('isOpportunityExpired expires Ongoing contests whose eventEnd passed and preserves consistent ISO daysLeft', () => {
  const localNow = new Date('2026-12-09T11:00:00Z').getTime();

  // Previously ended event still marked Ongoing must expire instead of staying alive with stale daysLeft
  const staleOngoing = makeOpp({
    id: 'opp-stale-ongoing',
    eventStatus: 'Ongoing',
    eventStart: '2026-11-21T14:35:00Z',
    eventEnd: '2026-11-21T16:35:00Z',
    registrationDeadline: '2026-11-21T14:35:00Z',
    deadline: 'Nov 21, 2026',
    daysLeft: 7,
  });
  assert.equal(isOpportunityExpired(staleOngoing, localNow), true);
  assert.equal(computeOpportunityDaysLeft(staleOngoing, localNow), 0);

  // Upcoming event with ISO registrationDeadline + formatted display deadline computes exact unified daysLeft
  const upcomingIso = makeOpp({
    id: 'opp-exact-days',
    eventStatus: 'Registration Open',
    registrationDeadline: '2026-12-16T23:59:59Z',
    deadline: 'Dec 16, 2026',
    daysLeft: 25, // stale seeded count should be corrected cleanly
  });
  assert.equal(isOpportunityExpired(upcomingIso, localNow), false);
  const reconciled = reconcileOpportunities({
    supabaseOpps: [upcomingIso, staleOngoing],
    obj3Opps: [],
    userRole: 'student',
    nowMs: localNow,
  });
  assert.equal(reconciled.length, 1);
  assert.equal(reconciled[0].id, 'opp-exact-days');
  assert.equal(reconciled[0].daysLeft, 8);
});
