/**
 * Paid training traffic lands in the Poker Academy, and the Academy entry
 * first-screen A/B test (2026-12-11).
 *
 * Pins: which landings are redirected and that the query string (every UTM
 * tag and click id) survives byte for byte; that the signup rule and the
 * landing rule agree; the middleware wiring before the jurisdiction gate;
 * the sticky variant, once-per-visitor exposure and start events, and the
 * report math; and the desk and admin wiring.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {
  ACADEMY_ENTRY_PATH, PAID_ACADEMY_ENTRY_PATHS, firstTouchIsPaidTraining, isPaidTrainingTouch, paidAcademyRedirect,
} from '../src/lib/academy/paidAcademyEntry.mjs';
import {
  ACADEMY_SIGNUP_NEXT, CLUB_LOBBY_NEXT, PAID_SIGNUP_NEXT, defaultSignupNext, firstTouchIsPaidTraining as signupRule,
  isBrandNewAccount, signupCameFromReferral,
} from '../src/lib/signupExperience.mjs';
import {
  ENTRY_EXPERIMENT_KEY, ENTRY_EXPOSURE_EVENT, ENTRY_START_EVENT, assignEntryVariant, buildEntryExperimentReport,
  entryAudience, entryFacts, entryResult, recordEntryStep,
} from '../src/lib/academy/entryExperiment.mjs';

const read = (p) => fs.readFileSync(p, 'utf8');

test('a paid training or learn campaign on a general entry is sent to the Academy with its query untouched', () => {
  const q = '?utm_source=google&utm_medium=cpc&utm_campaign=Learn_Poker_Beginners&utm_content=ad%201&gclid=AbC-123';
  for (const path of ['/', '/hub', '/hub/training', '/hub/training/', '/learn']) {
    assert.equal(paidAcademyRedirect(path, q), `${ACADEMY_ENTRY_PATH}${q}`, path);
  }
  assert.equal(paidAcademyRedirect('/hub/training', q.slice(1)), `${ACADEMY_ENTRY_PATH}${q}`, 'a search without ? is accepted');
  assert.equal(paidAcademyRedirect('/', '?utm_medium=paid_social&utm_campaign=academy_q4'), `${ACADEMY_ENTRY_PATH}?utm_medium=paid_social&utm_campaign=academy_q4`);
  assert.equal(paidAcademyRedirect('/', '?gclid=x&utm_campaign=poker_course'), `${ACADEMY_ENTRY_PATH}?gclid=x&utm_campaign=poker_course`, 'a Google Ads click id is paid');
  assert.equal(paidAcademyRedirect('/', q, 'HEAD'), `${ACADEMY_ENTRY_PATH}${q}`);
});

test('organic, non-training, referral, non-GET and specific pages are left alone', () => {
  assert.equal(paidAcademyRedirect('/', '?utm_medium=organic&utm_campaign=learn'), null);
  assert.equal(paidAcademyRedirect('/', '?utm_medium=cpc&utm_campaign=chips_traffic'), null, 'a paid chips campaign keeps its landing');
  assert.equal(paidAcademyRedirect('/', '?fbclid=x&utm_campaign=learn'), null, 'fbclid alone is not paid');
  assert.equal(paidAcademyRedirect('/', '?utm_medium=cpc&utm_campaign=learn&ref=123'), null, 'a referral keeps its signup route');
  assert.equal(paidAcademyRedirect('/', '?utm_medium=cpc&utm_campaign=learn', 'POST'), null);
  assert.equal(paidAcademyRedirect('/learn/poker-math', '?utm_medium=cpc&utm_campaign=learn'), null, 'an ad that names an article keeps it');
  assert.equal(paidAcademyRedirect('/hub/training/academy', '?utm_medium=cpc&utm_campaign=learn'), null, 'never a loop');
  assert.equal(paidAcademyRedirect('/start', '?utm_medium=paid&utm_campaign=learn'), null, 'the Reddit landing is its own page');
  assert.equal(paidAcademyRedirect('/', ''), null);
  assert.deepEqual([...PAID_ACADEMY_ENTRY_PATHS], ['/', '/hub', '/hub/training', '/learn']);
});

test('the signup rule and the landing rule agree, and other paid traffic keeps the Training hub', () => {
  const cases = [
    { utm_medium: 'cpc', utm_campaign: 'learn_poker' },
    { acquisition_utm_medium: 'paid', acquisition_utm_campaign: 'Academy-Launch' },
    { acquisition_gclid: 'x', acquisition_utm_campaign: 'beginner_course' },
    { utm_medium: 'paid', utm_campaign: 'chips_traffic' },
    { utm_medium: 'organic', utm_campaign: 'learn' },
    { fbclid: 'x', utm_campaign: 'learn' },
    {},
  ];
  for (const ft of cases) assert.equal(signupRule(ft), firstTouchIsPaidTraining(ft), JSON.stringify(ft));
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'cpc', utm_campaign: 'learn_poker' } }), ACADEMY_SIGNUP_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'paid' } }), PAID_SIGNUP_NEXT, 'unchanged for other paid traffic');
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'paid', utm_campaign: 'chips_traffic' } }), PAID_SIGNUP_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'cpc', utm_campaign: 'learn' }, invitePath: '/hub/club-arena/invite/x' }), '/hub/club-arena/invite/x');
  assert.equal(isPaidTrainingTouch({ medium: 'cpc', campaign: 'x'.repeat(200) + 'learn' }), false, 'an absurd campaign value is ignored');
  // A referral flow is never moved by the paid training rule: it goes where it went before.
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'cpc', utm_campaign: 'learn_poker' }, referral: true }), CLUB_LOBBY_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { gclid: 'x', utm_campaign: 'academy' }, referral: true }), CLUB_LOBBY_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'paid', utm_campaign: 'learn_poker' }, referral: true }), PAID_SIGNUP_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'cpc', utm_campaign: 'learn' }, redirect: '/hub/series/1' }), '/hub/series/1', 'a shared link keeps its page');
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'organic', utm_campaign: 'learn' }, referral: true }), CLUB_LOBBY_NEXT);
  assert.equal(read('public/start/lib/signupExperience.mjs'), read('src/lib/signupExperience.mjs'));
});

test('middleware redirects paid training landings before the jurisdiction gate, as a 307 with the same query', () => {
  const mw = read('middleware.ts');
  assert.match(mw, /import \{ paidAcademyRedirect \} from '.\/src\/lib\/academy\/paidAcademyEntry\.mjs';/);
  const at = mw.indexOf('paidAcademyRedirect(pathname, search, request.method)');
  assert.ok(at > 0 && at < mw.indexOf('// ── 2. Jurisdiction gate'), 'the Academy is always reachable, so the redirect runs first');
  assert.ok(at > mw.indexOf("hostname.startsWith('www.')"), 'after the www redirect');
  assert.match(mw, /NextResponse\.redirect\(target, 307\)/);
  assert.match(mw, /target\.search = queryAt >= 0 \? paidAcademy\.slice\(queryAt\) : '';/);
  const src = read('src/lib/academy/paidAcademyEntry.mjs');
  assert.doesNotMatch(src, /^import /m, 'zero imports: it runs at the edge');
});

test('a provider sign-in sends only a brand-new, unreferred paid training signup to the Academy', () => {
  const callback = read('pages/auth/callback.js');
  const start = callback.indexOf('const brandNewAcademyStart =');
  const end = callback.indexOf('try {\n                    if (typeof window', start);
  assert.ok(start > 0 && end > start);
  const block = callback.slice(start, end);
  const now = Date.now();
  const fresh = { created_at: new Date(now - 60_000).toISOString(), user_metadata: {}, app_metadata: {} };
  const old = { created_at: new Date(now - 90 * 86_400_000).toISOString(), user_metadata: {}, app_metadata: {} };
  const referred = { ...fresh, user_metadata: { referral_player_number: '1001' } };
  const run = ({ user, firstTouch, nextPath = null, inviteDest = null }) => vm.runInNewContext(`${block}\ndest`, {
    user, nextPath, inviteDest, newPlayerNeedsPhone: false, isCommanderOrigin: false, encodeURIComponent,
    router: { query: {} },
    ACADEMY_SIGNUP_NEXT, isBrandNewAccount, signupCameFromReferral, defaultSignupNext, firstTouchIsPaidTraining: signupRule,
    firstTouchMetadata: () => firstTouch,
    isSafeRelativePath: (p) => typeof p === 'string' && p.startsWith('/') && !p.startsWith('//'),
    safeClubArenaPath: (p) => (p?.startsWith('/hub/club-arena/') ? p : null),
  });
  const paidLearn = { acquisition_utm_medium: 'paid', acquisition_utm_campaign: 'learn_poker' };
  const cpcLearn = { acquisition_utm_medium: 'cpc', acquisition_utm_campaign: 'learn_poker' };
  assert.equal(run({ user: fresh, firstTouch: paidLearn }), ACADEMY_SIGNUP_NEXT);
  assert.equal(run({ user: fresh, firstTouch: cpcLearn }), ACADEMY_SIGNUP_NEXT);
  assert.equal(run({ user: fresh, firstTouch: { acquisition_utm_medium: 'paid', acquisition_utm_campaign: 'chips_traffic' } }), PAID_SIGNUP_NEXT, 'other paid traffic keeps the Training hub');
  assert.equal(run({ user: referred, firstTouch: paidLearn }), PAID_SIGNUP_NEXT, 'a referral signup goes where it went before');
  assert.equal(run({ user: referred, firstTouch: cpcLearn }), '/hub', 'a referral signup goes where it went before');
  assert.equal(run({ user: old, firstTouch: paidLearn }), PAID_SIGNUP_NEXT, 'a returning player goes where they went before');
  assert.equal(run({ user: old, firstTouch: cpcLearn }), '/hub');
  assert.equal(run({ user: fresh, firstTouch: paidLearn, inviteDest: '/hub/club-arena/invite/x' }), '/hub/club-arena/invite/x', 'an invite wins');
  assert.equal(run({ user: fresh, firstTouch: paidLearn, nextPath: '/hub/series/1' }), '/hub/series/1', 'a shared link wins');
});

test('the real middleware answers a paid training landing with a 307 to the Academy and the same query', async () => {
  const { loadMiddleware } = await import('./helpers/admin-second-factor-harness.mjs');
  const { call } = await loadMiddleware();
  const q = '?utm_source=google&utm_medium=cpc&utm_campaign=Learn_Poker&utm_content=ad%201&gclid=AbC-123';
  for (const path of ['/', '/hub', '/hub/training', '/learn']) {
    const res = await call({ path: `${path}${q}` });
    assert.equal(res.status, 307, path);
    assert.equal(res.headers.get('location'), `https://smarter.poker${ACADEMY_ENTRY_PATH}${q}`, path);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  }
  // A restricted region is still sent on: the Academy is on the jurisdiction allow list.
  const gated = await call({ path: `/hub/training${q}`, geo: { country: 'US', region: 'WA' } });
  assert.equal(gated.status, 307);
  // An API path is never redirected, whatever its query says.
  const api = await call({ path: `/api/admin/health${q}` });
  assert.notEqual(api.status, 307);
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('the variant is drawn fairly once and kept; exposure and start are recorded once each', () => {
  const storage = memoryStorage();
  const first = assignEntryVariant({ storage, random: () => 0.7 });
  assert.equal(first.variant, 'b');
  assert.equal(first.persisted, true);
  assert.equal(assignEntryVariant({ storage, random: () => 0.1 }).variant, 'b', 'sticky');
  assert.equal(assignEntryVariant({ storage: memoryStorage(), random: () => 0.1 }).variant, 'a');
  const sent = [];
  const record = (e) => sent.push(e);
  assert.equal(recordEntryStep(ENTRY_START_EVENT, { record, storage, audience: 'paid' }), false, 'no start before an exposure');
  assert.equal(recordEntryStep(ENTRY_EXPOSURE_EVENT, { record, storage, audience: 'paid' }), true);
  assert.equal(recordEntryStep(ENTRY_EXPOSURE_EVENT, { record, storage, audience: 'paid' }), false);
  assert.equal(recordEntryStep(ENTRY_START_EVENT, { record, storage, audience: 'paid' }), true);
  assert.equal(recordEntryStep(ENTRY_START_EVENT, { record, storage, audience: 'paid' }), false);
  assert.deepEqual(sent, [{ eventType: 'academy_entry_exposure', result: 'entry-b-paid' }, { eventType: 'academy_entry_start', result: 'entry-b-paid' }]);
  assert.deepEqual(JSON.parse(storage.getItem(ENTRY_EXPERIMENT_KEY)), { variant: 'b', exposed: true, started: true });
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  const unstable = assignEntryVariant({ storage: blocked, random: () => 0.2 });
  assert.equal(unstable.persisted, false);
  assert.equal(recordEntryStep(ENTRY_EXPOSURE_EVENT, { record, storage: blocked }), false, 'an unstable visitor is never counted');
  assert.equal(entryAudience({ acquisition_utm_medium: 'cpc' }), 'paid');
  assert.equal(entryAudience({ gclid: 'x' }), 'paid');
  assert.equal(entryAudience({ utm_medium: 'social' }), 'organic');
  assert.equal(entryAudience(null), 'organic');
  assert.equal(entryResult('a', 'organic'), 'entry-a');
  assert.equal(entryResult('c', 'paid'), null);
});

test('the report counts each variant and audience and never invents a rate', () => {
  const ev = (type, result) => ({ event_type: type, result });
  const r = buildEntryExperimentReport([
    ev('academy_entry_exposure', 'entry-a'), ev('academy_entry_exposure', 'entry-a'), ev('academy_entry_start', 'entry-a'),
    ev('academy_entry_exposure', 'entry-a-paid'), ev('academy_entry_start', 'entry-a-paid'),
    ev('academy_entry_exposure', 'entry-b'), ev('academy_entry_exposure', 'entry-b-paid'),
    ev('academy_entry_start', 'entry-z'), ev('lesson_view', 'entry-a'),
  ]);
  const [a, b] = r.variants;
  assert.equal(a.name, 'Lesson');
  assert.deepEqual([a.exposures, a.starts, a.startRatePct], [3, 2, 66.7]);
  assert.deepEqual([a.organic.exposures, a.organic.starts, a.paid.exposures, a.paid.starts], [2, 1, 1, 1]);
  assert.equal(b.name, 'Promise');
  assert.deepEqual([b.exposures, b.starts, b.startRatePct], [2, 0, 0]);
  assert.equal(r.totalExposures, 5);
  assert.deepEqual(buildEntryExperimentReport([]).variants.map((v) => v.startRatePct), [0, 0]);
});

test('both first screens use only curriculum facts', () => {
  assert.deepEqual(entryFacts({ lessons: [1, 2, 3], chapters: 5, firstLessonMinutes: 4.4 }), { lessonCount: 3, chapterCount: 5, firstLessonMinutes: 4 });
  assert.equal(entryFacts({}).firstLessonMinutes, 4);
  const desk = read('src/components/training/academy/AcademyCourseDesk.jsx');
  assert.match(desk, /entryFacts\(\{ lessons: ALL_LESSONS, chapters: ACADEMY_PHASES\.length, firstLessonMinutes: lesson\?\.durationMin \}\)/);
  assert.match(desk, /\{facts\.lessonCount\} Short Lessons In \{facts\.chapterCount\} Chapters\. Lesson 1 Takes About \{facts\.firstLessonMinutes\} Minutes\./);
  assert.doesNotMatch(desk, /only \d|spots left|hurry|limited time|today only|\d+,\d{3} (players|learners)/i, 'no urgency, no invented numbers');
});

test('the desk enrolls only a visitor with no progress, stacks both screens and records through telemetry', () => {
  const desk = read('src/components/training/academy/AcademyCourseDesk.jsx');
  assert.match(desk, /const enrolled = Boolean\(lesson\) && isFirstLesson && !unknownProgress;/);
  assert.match(desk, /recordEntryStep\(ENTRY_EXPOSURE_EVENT, \{ record: recordAcademyFunnelEvent, audience \}\)/);
  assert.match(desk, /recordEntryStep\(ENTRY_START_EVENT, \{ record: recordAcademyFunnelEvent, audience \}\)/);
  assert.match(desk, /setEntry\(\{ variant: assigned\.variant \}\);/, 'the screen never waits on the audience read');
  assert.match(desk, /onClick=\{startPressed\}/);
  assert.match(desk, /import\('..\/..\/..\/lib\/acquisition\/firstTouch\.mjs'\)/, 'first touch loads after the page');
  const css = read('src/components/training/academy/AcademyCourseDesk.module.css');
  assert.match(css, /\.entryVariant \{\n  grid-area: 1 \/ 1;/, 'both screens share one cell: no layout shift');
  assert.match(css, /\.entryVariant\[data-entry-active='false'\] \{ visibility: hidden; opacity: 0; \}/);
  for (const r of css.matchAll(/border-radius:\s*(\d+)px/g)) assert.ok(Number(r[1]) <= 8, r[0]);
  for (const f of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(f[1]) >= 12, f[0]);
  for (const file of ['src/lib/academy/academyTelemetry.js', 'pages/api/training/academy/telemetry.js']) {
    const src = read(file);
    for (const e of ['academy_entry_exposure', 'academy_entry_start']) assert.match(src, new RegExp(`'${e}',`), `${file} ${e}`);
  }
  assert.match(read('src/lib/academy/academyTelemetry.js'), /entry-\[ab\]\(\?:-paid\)\?\)\$\//);
});

test('the admin route and page report the test per variant and audience', () => {
  const api = read('pages/api/admin/academy-analytics.js');
  assert.match(api, /\.in\('event_type', ENTRY_EVENTS\)/);
  assert.match(api, /\/\/ in-list: bounded to the two entry experiment event types\./);
  assert.match(api, /entryExperiment,\n/);
  const page = read('pages/admin/academy-analytics.js');
  assert.match(page, /aria-label="Academy Entry A\/B Test"/);
  assert.match(page, /data-entry-variant=\{row\.variant\}/);
});
