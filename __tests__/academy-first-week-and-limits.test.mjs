/**
 * POKER ACADEMY: PLAY WITHIN YOUR LIMITS, FIRST WEEK AT THE TABLES AND
 * SESSION COACHING (2026-12-11)
 * ═══════════════════════════════════════════════════════════════════════════
 * - The responsible-play page comes before the First Seat card: a graduate
 *   saves a time limit and a stop-loss after the tilt check.
 * - The 7-day graduate plan: days in order, at most one a calendar day, 5
 *   Diamonds per day through award_diamonds_v2 under a per-day reference,
 *   so the plan pays at most 35 Diamonds and never twice.
 * - Session coaching names the costliest of three simple mistakes in recent
 *   Club Arena Hold'em hands and links the lesson behind it.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createFirstWeekHandler, createPlayLimitsHandler, firstWeekMilestoneKey, firstWeekState,
} from '../src/lib/academy/firstWeekPlan.server.mjs';
import { FIRST_WEEK_PLAN, FIRST_WEEK_DAYS, FIRST_WEEK_DAY_DIAMONDS, FIRST_WEEK_REWARD_ACTION_KEY, firstWeekDiamondRewardTotal } from '../src/content/academy/firstWeekPlan.mjs';
import { FIRST_WEEK_HANDS } from '../src/content/academy/firstWeekHands.server.mjs';
import { PLAY_LIMITS_PAGES, TILT_CHECK, validatePlayLimits, playLimitsLabel } from '../src/content/academy/playWithinLimits.mjs';
import { chipsPutIn, coachRecentHands, readHandForPlayer, leakForHand, MIN_HANDS } from '../src/lib/academy/sessionCoaching.mjs';
import { FIRST_WEEK_REWARD_KEY, academyRewardSource, academyRewardReference } from '../src/lib/academy/academyRewardCatalog.mjs';
import { REWARDS } from '../src/config/diamondRewards.js';
import { course2DiamondRewardTotal } from '../src/content/academy/course2/course2Curriculum.mjs';
import { lessonIdForTopic } from '../src/content/academy/lessonRegistry.mjs';
import { phraseKey } from '../src/lib/academy/narrationScript.mjs';
import { phraseVoiceUrl } from '../src/lib/academy/phraseVoice.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const UID = '00000000-0000-4000-8000-000000000202';
const OTHER = '00000000-0000-4000-8000-000000000303';

function createDb(initial = {}, { handRows = [], rpcError = null } = {}) {
  const state = {};
  for (const t of ['academy_enrollments', 'academy_play_limits', 'academy_first_week_days', 'academy_milestones', 'diamond_transactions'])
    state[t] = (initial[t] || []).map((r) => ({ ...r }));
  const uniques = {
    academy_first_week_days: [['user_id', 'day_number'], ['user_id', 'completed_on']],
    academy_play_limits: [['user_id']],
    academy_milestones: [['user_id', 'milestone_key']],
  };
  let id = 1;
  function builder(table) {
    const rows = state[table];
    const filters = [];
    let action = 'select', payload = null, options = {};
    async function run(single) {
      if (action === 'insert' || action === 'upsert') {
        for (const item of Array.isArray(payload) ? payload : [payload]) {
          const keys = action === 'upsert' ? [String(options.onConflict).split(',')] : uniques[table] || [];
          const clash = keys.map((cols) => rows.find((r) => cols.every((c) => r[c] === item[c]))).find(Boolean);
          if (clash) {
            if (action === 'insert') return { data: null, error: { code: '23505' } };
            if (!options.ignoreDuplicates) Object.assign(clash, item);
            continue;
          }
          if (action === 'upsert' && (uniques[table] || []).some((cols) => rows.some((r) => cols.every((c) => r[c] === item[c])))) continue;
          rows.push({ id: `${table}-${id++}`, ...item });
        }
        return { data: null, error: null };
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (action === 'update') { for (const r of matched) Object.assign(r, payload); return { data: null, error: null }; }
      const out = matched.map((r) => ({ ...r }));
      return { data: single ? out[0] ?? null : out, error: null };
    }
    const b = {
      select() { return b; }, insert(p) { action = 'insert'; payload = p; return b; },
      upsert(p, o = {}) { action = 'upsert'; payload = p; options = o; return b; },
      update(p) { action = 'update'; payload = p; return b; },
      eq(c, v) { filters.push((r) => r[c] === v); return b; },
      in(c, v) { filters.push((r) => v.includes(r[c])); return b; },
      maybeSingle() { return run(true); }, then(ok, fail) { return run(false).then(ok, fail); },
    };
    return b;
  }
  const calls = [];
  return {
    state, calls, from: builder,
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === 'academy_recent_holdem_hands') return rpcError ? { data: null, error: rpcError } : { data: handRows, error: null };
      throw new Error(`unexpected rpc ${name}`);
    },
  };
}

function ledgerAward() {
  const ledger = [];
  const fn = async (_db, args) => {
    if (ledger.some((row) => row.p_reference_id === args.p_reference_id)) return { ok: true, data: { awarded: 0, reason: 'duplicate' } };
    ledger.push(args);
    return { ok: true, data: { awarded: FIRST_WEEK_DAY_DIAMONDS, reason: 'ok' } };
  };
  return { ledger, fn };
}

const res = () => ({ statusCode: 200, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });
const KEY = new Map(FIRST_WEEK_HANDS.map((h) => [h.day, h.correctOptionId]));
const graduate = (over = {}) => createDb({
  academy_enrollments: [{ user_id: UID, graduated_at: '2026-12-01T00:00:00Z' }],
  academy_play_limits: [{ user_id: UID, session_minutes: 60, stop_loss_buyins: 2, updated_at: '2026-12-01T00:00:00Z' }],
  ...over,
});
// Noon in Chicago on consecutive days.
const dayAt = (n) => Date.parse(`2026-12-${String(10 + n).padStart(2, '0')}T18:00:00Z`);
async function call(db, { method = 'GET', body, now = dayAt(1), award } = {}) {
  const out = res();
  await createFirstWeekHandler({ supabase: db, getUser: async () => ({ user: { id: UID }, error: null }), now: () => now,
    serviceRoleConfigured: true, awardFn: award?.fn })({ method, headers: { authorization: 'Bearer t' }, body }, out);
  return out;
}

test('the plan: seven days, one goal and one reviewed hand each, each linked to a real lesson', () => {
  assert.equal(FIRST_WEEK_PLAN.length, FIRST_WEEK_DAYS);
  assert.equal(FIRST_WEEK_HANDS.length, FIRST_WEEK_DAYS);
  for (const day of FIRST_WEEK_PLAN) {
    assert.ok(lessonIdForTopic(day.topic), `day ${day.day} lesson topic ${day.topic}`);
    const hand = FIRST_WEEK_HANDS.find((h) => h.day === day.day);
    assert.ok(hand.options.some((o) => o.id === hand.correctOptionId));
    assert.ok(hand.explanation.length > 60);
  }
});

test('the plan opens only for a graduate with saved limits', async () => {
  const notGrad = createDb({ academy_enrollments: [{ user_id: UID, graduated_at: null }] });
  assert.equal((await call(notGrad)).body.code, 'ACADEMY_NOT_GRADUATED');
  const noLimits = createDb({ academy_enrollments: [{ user_id: UID, graduated_at: '2026-12-01T00:00:00Z' }] });
  assert.equal((await call(noLimits)).body.code, 'ACADEMY_LIMITS_REQUIRED');
  const ok = await call(graduate());
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.nextDay, 1);
  assert.doesNotMatch(JSON.stringify(ok.body.todayHand), /correctOptionId|explanation/, 'the hand arrives without its answer');
});

test('a day pays 5 Diamonds once, through the per-day reference; days go in order, one a calendar day', async () => {
  const db = graduate();
  const award = ledgerAward();
  const day1 = await call(db, { method: 'POST', body: { day: 1, selectedOptionId: KEY.get(1), goalDone: true }, award });
  assert.equal(day1.statusCode, 200);
  assert.equal(day1.body.completion.reward.diamondsAwarded, 5);
  assert.equal(day1.body.completion.handCorrect, true);
  assert.ok(day1.body.completion.explanation);
  assert.equal(award.ledger[0].p_reference_id, `academy_first_week_day:day-1:${UID}`);
  assert.equal(award.ledger[0].p_action_key, 'academy_first_week_day');
  const receipt = db.state.academy_milestones.find((r) => r.milestone_key === firstWeekMilestoneKey(1));
  assert.equal(receipt.diamonds_awarded, 5);

  const replay = await call(db, { method: 'POST', body: { day: 1, selectedOptionId: KEY.get(1), goalDone: true }, award });
  assert.equal(replay.statusCode, 200);
  assert.equal(replay.body.completion.reward.diamondsAwarded, 0, 'a replayed day pays nothing');
  assert.equal(award.ledger.length, 1);

  const sameDay = await call(db, { method: 'POST', body: { day: 2, selectedOptionId: KEY.get(2), goalDone: true }, award });
  assert.equal(sameDay.body.code, 'ACADEMY_FIRST_WEEK_TOMORROW', 'one day per calendar day');
  const skip = await call(db, { method: 'POST', now: dayAt(2), body: { day: 3, selectedOptionId: KEY.get(3), goalDone: true }, award });
  assert.equal(skip.body.code, 'ACADEMY_FIRST_WEEK_ORDER');
  const noGoal = await call(db, { method: 'POST', now: dayAt(2), body: { day: 2, selectedOptionId: KEY.get(2) }, award });
  assert.equal(noGoal.body.code, 'ACADEMY_FIRST_WEEK_GOAL');

  for (let day = 2; day <= 7; day += 1) {
    const wrong = FIRST_WEEK_HANDS[day - 1].options.find((o) => o.id !== KEY.get(day)).id;
    const out = await call(db, { method: 'POST', now: dayAt(day), body: { day, selectedOptionId: wrong, goalDone: true }, award });
    assert.equal(out.statusCode, 200, `day ${day}`);
    assert.equal(out.body.completion.handCorrect, false);
    assert.equal(out.body.completion.reward.diamondsAwarded, 5, 'the day pays for doing it, not for the right answer');
  }
  const total = award.ledger.length * FIRST_WEEK_DAY_DIAMONDS;
  assert.equal(total, 35, 'the whole plan pays at most 35 Diamonds');
  const after = await call(db, { now: dayAt(9), award });
  assert.equal(after.body.finished, true);
  const extra = await call(db, { method: 'POST', now: dayAt(9), body: { day: 8, selectedOptionId: 'a', goalDone: true }, award });
  assert.equal(extra.statusCode, 400);
});

test('a refused award leaves the day earned and collectible under the same reference', async () => {
  const db = graduate();
  const out = await call(db, { method: 'POST', body: { day: 1, selectedOptionId: 'a', goalDone: true },
    award: { fn: async () => ({ ok: false, migrationMissing: true }) } });
  assert.equal(out.body.completion.reward.diamondsAwarded, 0);
  const receipt = db.state.academy_milestones.find((r) => r.milestone_key === firstWeekMilestoneKey(1));
  assert.equal(receipt.diamonds_awarded, 0);
  assert.equal(receipt.award_reason, 'catalog_pending');
  const source = academyRewardSource(firstWeekMilestoneKey(1));
  assert.deepEqual([source.actionKey, source.diamonds], ['academy_first_week_day', 5]);
  assert.equal(academyRewardReference(firstWeekMilestoneKey(1), UID), `academy_first_week_day:day-1:${UID}`);
  assert.equal(academyRewardSource('academy_first_week_day:day-8'), null);
});

test('state: completed days are counted in order and today is closed once a day is done', () => {
  const s = firstWeekState({ rows: [{ day_number: 1, completed_on: '2026-12-11', hand_correct: true }], today: '2026-12-11' });
  assert.equal(s.completedDays, 1);
  assert.equal(s.nextDay, 2);
  assert.equal(s.availableToday, false);
  assert.equal(firstWeekState({ rows: [], today: '2026-12-11' }).availableToday, true);
});

test('limits: saved only with a valid time limit, stop-loss and the tilt check right', async () => {
  assert.equal(validatePlayLimits({ sessionMinutes: 60, stopLossBuyins: 2, tiltAnswer: 'raise' }).ok, false);
  assert.equal(validatePlayLimits({ sessionMinutes: 61, stopLossBuyins: 2, tiltAnswer: TILT_CHECK.answerId }).ok, false);
  assert.equal(validatePlayLimits({ sessionMinutes: 60, stopLossBuyins: 4, tiltAnswer: TILT_CHECK.answerId }).ok, false);
  const db = createDb();
  const out = res();
  await createPlayLimitsHandler({ supabase: db, getUser: async () => ({ user: { id: UID }, error: null }) })(
    { method: 'POST', headers: { authorization: 'Bearer t' }, body: { sessionMinutes: 45, stopLossBuyins: 1, tiltAnswer: TILT_CHECK.answerId } }, out);
  assert.equal(out.statusCode, 200);
  assert.deepEqual([out.body.limits.sessionMinutes, out.body.limits.stopLossBuyins], [45, 1]);
  assert.equal(playLimitsLabel(out.body.limits), '45 Minutes · 1 Buy-In');
  const bad = res();
  await createPlayLimitsHandler({ supabase: db, getUser: async () => ({ user: { id: UID }, error: null }) })(
    { method: 'POST', headers: { authorization: 'Bearer t' }, body: { sessionMinutes: 45, stopLossBuyins: 1, tiltAnswer: 'raise' } }, bad);
  assert.equal(bad.statusCode, 422);
});

test('the responsible-play page covers bankroll, time and loss limits, tilt and when to stop, with recorded voice', () => {
  const ids = PLAY_LIMITS_PAGES.map((p) => p.id);
  assert.deepEqual(ids, ['why-limits', 'bankroll', 'time-and-loss', 'tilt', 'when-to-stop']);
  const text = JSON.stringify(PLAY_LIMITS_PAGES);
  for (const phrase of [/afford to lose/, /stop time/, /stop-loss/, /Tilt/, /1-800-MY-RESET/]) assert.match(text, phrase);
  const manifest = JSON.parse(read('public/academy/voice/phrases.json'));
  for (const id of ids) {
    const key = phraseKey('limits', id);
    assert.ok(key, id);
    assert.ok(phraseVoiceUrl(manifest, key, 'en'), `${key} has a recording in phrases.json`);
  }
  const page = read('pages/hub/poker-academy/play-within-your-limits.js');
  assert.match(page, /playPhrase\(\{ key: `limits:\$\{page\.id\}`/);
});

test('the First Seat card waits for saved limits, and the plan shows only after it', () => {
  const card = read('src/components/training/academy/AcademyFirstSeatCard.jsx');
  assert.match(card, /if \(!limits\) return <AcademyPlayLimitsCard \/>;/);
  // The funnel's "seat seen" step counts the seat card, not the limits card in front of it.
  assert.match(card, /const offered = Boolean\(graduated && limits\);/);
  assert.match(card, /if \(offered\) recordFirstSeatStep\(FIRST_SEAT_SEEN_EVENT/);
  const home = read('pages/hub/training/academy/index.js');
  assert.match(home, /progress\?\.enrollment\?\.graduatedAt && progress\?\.playLimits && \(/);
  assert.match(home, /<AcademyFirstWeekPlan key=\{authUser\.id\} \/>/);
  const progress = read('pages/api/training/academy/progress.js');
  assert.match(progress, /loadPlayLimits\(supabase, userId\)/);
  const plan = read('src/components/training/academy/AcademyFirstWeekPlan.jsx');
  assert.doesNotMatch(plan, /firstWeekHands\.server|academyEngine\.server/);
});

// ─── Coaching ────────────────────────────────────────────────────────────────

const hand = (actions, winners = [], bb = 2) => ({ big_blind: bb, actions, winners });
const blinds = [
  { userId: OTHER, stage: 'preflop', action: 'sb', amount: 1, origin: 'forced' },
  { userId: 'third', stage: 'preflop', action: 'bb', amount: 2, origin: 'forced' },
];
const limpLoss = () => hand([...blinds, { userId: UID, stage: 'preflop', action: 'call', amount: 2 },
  { userId: 'third', stage: 'preflop', action: 'check', amount: 0 }, { userId: UID, stage: 'flop', action: 'fold', amount: 0 }],
  [{ userId: 'third', amount: 5 }]);
const lateCallLoss = () => hand([...blinds, { userId: 'third', stage: 'preflop', action: 'raise', amount: 4 },
  { userId: UID, stage: 'preflop', action: 'call', amount: 6 }, { userId: UID, stage: 'river', action: 'call', amount: 20 }],
  [{ userId: 'third', amount: 60 }]);
const folded = () => hand([...blinds, { userId: UID, stage: 'preflop', action: 'fold', amount: 0 }]);
const won = () => hand([...blinds, { userId: UID, stage: 'preflop', action: 'raise', amount: 6 }, { userId: UID, stage: 'preflop', action: 'return', amount: 4 }],
  [{ userId: UID, amount: 5 }]);

test('coaching reads net big blinds from actions and winners, never counting a posted blind as a choice', () => {
  const r = readHandForPlayer(lateCallLoss(), UID);
  assert.equal(r.netBb, -13);
  assert.equal(r.calledLate, true);
  assert.equal(leakForHand(r), 'called-late');
  const l = readHandForPlayer(limpLoss(), UID);
  assert.equal(l.limped, true);
  assert.equal(leakForHand(l), 'limped');
  const blind = readHandForPlayer(hand([{ userId: UID, stage: 'preflop', action: 'bb', amount: 2, origin: 'forced' },
    { userId: UID, stage: 'flop', action: 'fold', amount: 0 }], [{ userId: OTHER, amount: 4 }]), UID);
  assert.equal(blind.voluntary, false);
  assert.equal(leakForHand(blind), null, 'losing a posted blind is not a mistake');
  assert.equal(readHandForPlayer(won(), UID).netBb, 1.5);
  assert.equal(readHandForPlayer(folded(), 'nobody'), null);
});

test('coaching names the costliest pattern and links its lesson, or says there is not enough yet', () => {
  assert.equal(coachRecentHands([limpLoss()], UID).status, 'not_enough_hands');
  const hands = [
    ...Array.from({ length: 4 }, lateCallLoss),
    ...Array.from({ length: 6 }, limpLoss),
    ...Array.from({ length: MIN_HANDS }, folded),
  ];
  const out = coachRecentHands(hands, UID);
  assert.equal(out.status, 'ready');
  assert.equal(out.leak.id, 'called-late', '4 x 13 big blinds beats 6 x 1');
  assert.equal(out.leak.costBb, 52);
  assert.equal(out.leak.hands, 4);
  assert.match(out.leak.lessonHref, /\?lesson=/);
  assert.equal(out.leak.lessonHref.endsWith(lessonIdForTopic('price-of-a-call')), true);
  const quiet = coachRecentHands([...Array.from({ length: MIN_HANDS }, folded), ...Array.from({ length: 5 }, won)], UID);
  assert.equal(quiet.status, 'no_clear_leak');
});

test('chips put in: a raise, bet or all-in is the street total; calls and blinds add; antes and dead posts go to the pot', () => {
  // Shapes read from production hand_history on 2026-12-11 (seat:stage:action:amount).
  // The small blind posts 1, raises to 11, everyone folds, 9 comes back: 2 put in.
  const sbRaise = [
    { userId: UID, stage: 'preflop', action: 'sb', amount: 1, origin: 'forced', dead: false },
    { userId: UID, stage: 'preflop', action: 'raise', amount: 11 },
    { userId: UID, stage: 'preflop', action: 'return', amount: 9 },
  ];
  assert.equal(chipsPutIn(sbRaise), 2);
  // The big blind posts 2 and re-raises to 41 over a raise to 7 and a call; 34 comes back: 7 put in.
  assert.equal(chipsPutIn([
    { userId: UID, stage: 'preflop', action: 'bb', amount: 2, origin: 'forced', dead: false },
    { userId: UID, stage: 'preflop', action: 'raise', amount: 41 },
    { userId: UID, stage: 'preflop', action: 'return', amount: 34 },
  ]), 7);
  // A returning player posts a live 2 and a dead 1, then raises to 8: 8 live plus the dead 1.
  assert.equal(chipsPutIn([
    { userId: UID, stage: 'preflop', action: 'post', amount: 2, origin: 'forced', dead: false },
    { userId: UID, stage: 'preflop', action: 'post', amount: 1, origin: 'forced', dead: true },
    { userId: UID, stage: 'preflop', action: 'raise', amount: 8 },
  ]), 9);
  // An ante, a call that adds, a flop bet of 10 and then all in for a street total of 40.
  assert.equal(chipsPutIn([
    { userId: UID, stage: 'preflop', action: 'ante', amount: 1, origin: 'forced' },
    { userId: UID, stage: 'preflop', action: 'call', amount: 6 },
    { userId: UID, stage: 'flop', action: 'bet', amount: 10 },
    { userId: UID, stage: 'flop', action: 'all_in', amount: 40 },
  ]), 47);
  // The whole table adds up to the pot: 1:bb 2, 9:sb 1, two calls of 2, sb raises to 11, 9 back = pot 8.
  const table = [
    { userId: 'bb', stage: 'preflop', action: 'bb', amount: 2, origin: 'forced' },
    { userId: UID, stage: 'preflop', action: 'sb', amount: 1, origin: 'forced' },
    { userId: 'a', stage: 'preflop', action: 'call', amount: 2 },
    { userId: 'b', stage: 'preflop', action: 'call', amount: 2 },
    { userId: UID, stage: 'preflop', action: 'raise', amount: 11 },
    { userId: 'bb', stage: 'preflop', action: 'fold', amount: 0 },
    { userId: UID, stage: 'preflop', action: 'return', amount: 9 },
  ];
  const pot = ['bb', UID, 'a', 'b'].reduce((sum, id) => sum + chipsPutIn(table.filter((x) => x.userId === id)), 0);
  assert.equal(pot, 8);
  const read = readHandForPlayer(hand(table, [{ userId: UID, amount: 8 }]), UID);
  assert.equal(read.netBb, 3, 'won 8, put in 2, big blind 2');
  assert.equal(read.limped, false);
});

test('coaching has its own read of the caller\'s hands, and no hands or an unreadable read is never an error', async () => {
  const hands = [...Array.from({ length: 4 }, lateCallLoss), ...Array.from({ length: MIN_HANDS }, folded)];
  const state = graduate({}).state;
  const seed = { academy_enrollments: state.academy_enrollments, academy_play_limits: state.academy_play_limits };
  const coachingOf = async (db) => {
    const out = res();
    await createFirstWeekHandler({ supabase: db, getUser: async () => ({ user: { id: UID }, error: null }), now: () => dayAt(1) })(
      // A user id in the query is ignored: identity is the token's.
      { method: 'GET', headers: { authorization: 'Bearer t' }, query: { part: 'coaching', userId: OTHER } }, out);
    return out;
  };
  const db = createDb(seed, { handRows: hands });
  const ok = await coachingOf(db);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.coaching.status, 'ready');
  assert.equal(db.calls[0].name, 'academy_recent_holdem_hands');
  assert.equal(db.calls[0].args.p_user_id, UID, 'the hands read are the signed-in graduate\'s own');
  // The plan itself never waits for, or carries, the coaching read.
  const plan = await call(createDb(seed, { handRows: hands }));
  assert.equal(plan.statusCode, 200);
  assert.equal('coaching' in plan.body, false);

  const none = await coachingOf(createDb(seed, { handRows: [] }));
  assert.equal(none.statusCode, 200);
  assert.equal(none.body.coaching.status, 'not_enough_hands');
  assert.equal(none.body.coaching.handsAnalyzed, 0);
  const odd = await coachingOf(createDb(seed, { handRows: [{ big_blind: null, actions: 'x', winners: null }, null, {}] }));
  assert.equal(odd.statusCode, 200);
  assert.equal(odd.body.coaching.status, 'not_enough_hands');
  const broken = await coachingOf(createDb(seed, { rpcError: { code: 'PGRST202' } }));
  assert.equal(broken.statusCode, 200);
  assert.equal(broken.body.coaching.status, 'unavailable');
  // Not a graduate, or no saved limits: no hands are read at all.
  const outsider = createDb({ academy_enrollments: [{ user_id: UID, graduated_at: null }] }, { handRows: hands });
  assert.equal((await coachingOf(outsider)).statusCode, 403);
  assert.equal(outsider.calls.length, 0);

  const widget = read('src/components/training/academy/AcademyFirstWeekPlan.jsx');
  assert.match(widget, /\/api\/training\/academy\/first-week\?part=coaching/);
  assert.match(widget, /<Coaching coaching=\{coaching\} \/>/);
});

test('the hands function returns no cards, is service-role only, and the reward row is 5 a day, never chips', () => {
  const sql = read('supabase/migrations/20261211160100_academy_first_week_at_the_tables.sql');
  const hands = read('supabase/migrations/20261211160200_academy_recent_holdem_hands.sql');
  // The live-table DDL guard refuses table DDL in a message that names a live table:
  // the table file names none, and the function file holds no table statement.
  assert.doesNotMatch(sql, /hand_history/);
  assert.doesNotMatch(hands, /^\s*(CREATE|ALTER|DROP)\s+(TABLE|INDEX|POLICY|TRIGGER)/im);
  assert.match(hands, /REVOKE ALL ON FUNCTION public\.academy_recent_holdem_hands\(uuid, timestamptz, integer\)\s+FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(hands, /GRANT EXECUTE ON FUNCTION public\.academy_recent_holdem_hands\(uuid, timestamptz, integer\)\s+TO service_role;/);
  assert.match(hands, /SECURITY INVOKER\s+SET search_path = ''/);
  const body = hands.slice(hands.indexOf('CREATE FUNCTION public.academy_recent_holdem_hands'), hands.indexOf('REVOKE ALL ON FUNCTION'));
  assert.doesNotMatch(body, /hole_cards|community_cards|board|showdown|cards|username/i, 'no card and no name leaves the database');
  assert.match(body, /'dead', COALESCE\(a\.item -> 'dead'/);
  assert.match(sql, /UNIQUE \(user_id, completed_on\)/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.academy_first_week_days FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE public\.academy_first_week_days TO service_role;/);
  assert.match(sql, /\('academy_first_week_day', 5, 1, false, false, 'training', true\);/);
  assert.doesNotMatch(sql + hands, /is_horse|has_human/, 'horses are players: no hand is filtered out');
  const statements = sql.split('\n').filter((line) => !line.trimStart().startsWith('--')).join('\n');
  assert.doesNotMatch(statements, /chip|wallet|balance/i, 'the plan pays Diamonds through the catalog, never chips');
  const limits = read('supabase/migrations/20261211160000_academy_play_within_limits.sql');
  assert.match(limits, /REVOKE ALL ON TABLE public\.academy_play_limits FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(limits, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.academy_play_limits TO service_role;/);
  assert.equal(FIRST_WEEK_DAYS * FIRST_WEEK_DAY_DIAMONDS, 35, 'the whole plan pays at most 35 Diamonds');
});

test('rewards math: the first week adds 35 Diamonds at most, 590 from signup through Course 2 and the first week', async () => {
  const { academyDiamondRewardTotal } = await import('../src/content/academy/curriculum.js');
  assert.deepEqual(firstWeekDiamondRewardTotal(), { days: 7, perDay: 5, total: 35 });
  // Course 1 (485) + Course 2 (70) = 555 (.agent/audits/2026-12-10-academy-rewards-math.md), plus the first week.
  assert.equal(academyDiamondRewardTotal().total + course2DiamondRewardTotal().total, 555);
  assert.equal(academyDiamondRewardTotal().total + course2DiamondRewardTotal().total + firstWeekDiamondRewardTotal().total, 590);
  // One amount in the plan, the reward map, the display catalog and the migration row.
  const entry = REWARDS[FIRST_WEEK_REWARD_ACTION_KEY];
  assert.equal(FIRST_WEEK_REWARD_KEY.actionKey, FIRST_WEEK_REWARD_ACTION_KEY);
  assert.equal(FIRST_WEEK_REWARD_KEY.diamonds, FIRST_WEEK_DAY_DIAMONDS);
  assert.equal(entry.diamonds, FIRST_WEEK_DAY_DIAMONDS);
  assert.equal(entry.maxPerDay, 1);
  assert.equal(entry.lifetime, false);
  assert.equal(entry.serverOnly, true);
  assert.equal(entry.countsTowardDailyCap, false, 'off the wallet cap like every Academy row; the DR7 engine cap still applies');
  // Exactly seven paying targets, and nothing else under this key can be collected.
  const paying = Array.from({ length: 12 }, (_, i) => `${FIRST_WEEK_REWARD_ACTION_KEY}:day-${i}`).filter((key) => academyRewardSource(key));
  assert.deepEqual(paying, [1, 2, 3, 4, 5, 6, 7].map((n) => `${FIRST_WEEK_REWARD_ACTION_KEY}:day-${n}`));
  for (const key of [`${FIRST_WEEK_REWARD_ACTION_KEY}`, `${FIRST_WEEK_REWARD_ACTION_KEY}:day-1b`, `${FIRST_WEEK_REWARD_ACTION_KEY}:week`]) {
    assert.equal(academyRewardSource(key), null, key);
  }
  assert.equal(academyRewardReference(firstWeekMilestoneKey(3), UID), `academy_first_week_day:day-3:${UID}`);
  const audit = read('.agent/audits/2026-12-10-academy-rewards-math.md');
  assert.match(audit, /First Week At The Tables[\s\S]*\*\*35 Diamonds = \$0\.35\*\*/);
  assert.match(audit, /maximum 590\s+Diamonds \(\$5\.90\)/);
});


test('every limits chapter pairs a unique film and poster with its current narration', async () => {
  const { masterUrl } = await import('../src/components/training/academy/masterUrl.mjs');
  const films = JSON.parse(read('src/content/academy/limitsFilms.json'));
  const manifest = JSON.parse(read('public/academy/voice/phrases.json'));
  assert.equal(films.length, PLAY_LIMITS_PAGES.length);
  const urls = new Set();
  PLAY_LIMITS_PAGES.forEach(({id}, i) => {
    const voice = phraseVoiceUrl(manifest, phraseKey('limits', id), 'en');
    const url = masterUrl(films, i, 'en', voice);
    assert.match(url, /academy-films\/b\d+\/[a-f0-9]{64}\.mp4$/);
    urls.add(url);
    // RIFF length is binary. UTF-8 decoding can collapse two length
    // bytes into one character and shift the WEBP signature.
    const poster = fs.readFileSync(path.join(ROOT, 'public/academy/limits/limit' + i + '.webp'));
    assert.equal(poster.toString('latin1', 0, 4), 'RIFF');
    assert.equal(poster.readUInt32LE(4), poster.length - 8);
    assert.equal(poster.toString('latin1', 8, 12), 'WEBP');
  });
  assert.equal(urls.size, 5);
  const page = read('pages/hub/poker-academy/play-within-your-limits.js');
  assert.match(page, /controls\s+playsInline\s+preload="none"/);
  assert.match(page, /currentFilm\.current\?\.pause\(\)/);
});

test('live table rulings use current TDA rules and preflop raises account for the blind', () => {
  const dealer = read('src/content/academy/dealerCallouts.mjs');
  for (const rule of [17, 44, 46, 71]) assert.ok(dealer.includes('TDA Rule ' + rule));
  assert.match(dealer, /checking behind here carries no automatic penalty/);
  const lab = read('src/components/training/academy/labs/FloorRulingLab.jsx');
  assert.match(lab, /nine-high flush with 9♥ 8♥ 7♥ 6♥ 2♥/);
  const widget = read('src/components/training/academy/AcademyInlineWidgets.jsx');
  assert.ok(widget.includes('minLegalRaiseTo = facingBet + (facingBet - blinds.bb)'));
});

test('the button keeps position after limping and a turn draw has 46 unseen cards', () => {
  const day = n => FIRST_WEEK_HANDS.find(h => h.day === n);
  assert.match(day(3).explanation, /Limping keeps your position/);
  assert.match(day(4).explanation, /46 unseen cards win, about 19\.6%/);
});
