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
import { FIRST_WEEK_PLAN, FIRST_WEEK_DAYS, FIRST_WEEK_DAY_DIAMONDS } from '../src/content/academy/firstWeekPlan.mjs';
import { FIRST_WEEK_HANDS } from '../src/content/academy/firstWeekHands.server.mjs';
import { PLAY_LIMITS_PAGES, TILT_CHECK, validatePlayLimits, playLimitsLabel } from '../src/content/academy/playWithinLimits.mjs';
import { coachRecentHands, readHandForPlayer, leakForHand, MIN_HANDS } from '../src/lib/academy/sessionCoaching.mjs';
import { academyRewardSource, academyRewardReference } from '../src/lib/academy/academyRewardCatalog.mjs';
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
  for (const phrase of [/afford to lose/, /stop time/, /stop-loss/, /Tilt/, /1-800-GAMBLER/]) assert.match(text, phrase);
  const manifest = JSON.parse(read('public/academy/voice/phrases.json'));
  for (const id of ids) {
    const key = phraseKey('limits', id);
    assert.ok(key, id);
    assert.ok(phraseVoiceUrl(manifest, key, 'en'), `${key} has a recording in phrases.json`);
  }
  const page = read('pages/hub/training/academy/play-within-your-limits.js');
  assert.match(page, /playPhrase\(\{ key: `limits:\$\{page\.id\}`/);
});

test('the First Seat card waits for saved limits, and the plan shows only after it', () => {
  const card = read('src/components/training/academy/AcademyFirstSeatCard.jsx');
  assert.match(card, /if \(!limits\) return <AcademyPlayLimitsCard \/>;/);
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

test('coaching reads hands through the read-only function, and an unreadable read leaves the plan working', async () => {
  const hands = [...Array.from({ length: 4 }, lateCallLoss), ...Array.from({ length: MIN_HANDS }, folded)];
  const db = graduate({});
  Object.assign(db, createDb({ academy_enrollments: db.state.academy_enrollments, academy_play_limits: db.state.academy_play_limits }, { handRows: hands }));
  const ok = await call(db);
  assert.equal(ok.body.coaching.status, 'ready');
  assert.equal(db.calls[0].name, 'academy_recent_holdem_hands');
  assert.equal(db.calls[0].args.p_user_id, UID);
  const broken = createDb({ academy_enrollments: db.state.academy_enrollments, academy_play_limits: db.state.academy_play_limits },
    { rpcError: { code: 'PGRST202' } });
  const out = await call(broken);
  assert.equal(out.statusCode, 200);
  assert.equal(out.body.coaching.status, 'unavailable');
  const sql = read('supabase/migrations/20261211160100_academy_first_week_at_the_tables.sql');
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.academy_recent_holdem_hands\(uuid, timestamptz, integer\)\s+TO service_role;/);
  assert.match(sql, /UNIQUE \(user_id, completed_on\)/);
  assert.doesNotMatch(sql, /is_horse/, 'horses are players: no hand is filtered out');
});
