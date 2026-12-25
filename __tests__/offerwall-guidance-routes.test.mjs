/** Paid notice, saved tasks, task help, the operator funnel and the survey's reading prompt. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';
import { buildPaidNotice, notifyTaskPaid } from '../src/lib/offerwall/paidNotice.mjs';
import { MAX_SAVED_TASKS, savedOfferKey, setTaskSaved } from '../src/lib/offerwall/savedTasks.mjs';
import { openTaskHelpTicket } from '../src/lib/offerwall/helpTicket.mjs';
import { readFunnel, shapeFunnel } from '../src/lib/offerwall/funnel.mjs';
import { SLOW_DOWN_PROMPT, answeredTooFast, minReadMs } from '../src/lib/playerSurvey/readingFloor.mjs';
import * as quality from '../src/lib/playerSurvey/quality.mjs';
import { ATTENTION_QUESTIONS, QUESTION_BY_ID } from '../src/lib/playerSurvey/questions.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const migration = read('supabase/migrations/20261225184200_micro_task_funnel.sql');
const savedMigration = read('supabase/migrations/20261225184159_offerwall_saved_tasks_and_notices.sql');

/** Tables in memory, with the unique rules the migration installs. */
function memoryDb(tables = {}) {
  const rows = { offerwall_saved_tasks: [], live_help_tickets: [], micro_task_offers: [], offerwall_ledger: [], offerwall_user_activity: [], ...tables };
  let next = 0;
  return {
    rows,
    from(table) {
      const tests = [];
      let write = null;
      const matching = () => rows[table].filter((item) => tests.every((ok) => ok(item)));
      const run = () => {
        if (write?.kind === 'delete') {
          const gone = new Set(matching());
          rows[table] = rows[table].filter((item) => !gone.has(item));
          return { data: null, error: null };
        }
        if (write) {
          const row = { id: `${(next += 1)}`.padStart(8, 'a') + '-0000', created_at: new Date(1e12 + next).toISOString(), ...write.row };
          if (table === 'live_help_tickets') {
            const key = (item) => `${item.user_id}|${/\[([^[\]]+)\]$/.exec(item.subject)?.[1]}`;
            if (rows[table].some((item) => item.status === 'open' && key(item) === key(row))) return { data: null, error: { code: '23505', message: 'duplicate' } };
          }
          if (!(write.kind === 'upsert' && rows[table].some((item) => item.offer_key === row.offer_key && item.user_id === row.user_id))) rows[table].push(row);
          return { data: [row], error: null };
        }
        return { data: [...matching()].reverse(), error: null };
      };
      const q = {
        select: () => q, order: () => q, limit: () => q,
        eq: (column, value) => { tests.push((item) => item[column] === value); return q; },
        in: (column, values) => { tests.push((item) => values.includes(item[column])); return q; },
        like: (column, value) => { tests.push((item) => String(item[column]).startsWith(value.replace('%', ''))); return q; },
        insert: (row) => { write = { kind: 'insert', row }; return q; },
        upsert: (row) => { write = { kind: 'upsert', row }; return q; },
        delete: () => { write = { kind: 'delete' }; return q; },
        maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] || null, error }; },
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
      };
      return q;
    },
  };
}

test('You Got Paid names the task and the amount, once for each payment', async () => {
  const paid = { userId: USER, title: 'Pin Jam: Puzzle Game - Android - CPE - US', diamonds: 1234, provider: 'offerwallgg', transactionId: 'T1' };
  const sent = [];
  const notify = async (_db, args) => { sent.push(args); return { ok: true }; };
  assert.deepEqual(await notifyTaskPaid({}, paid, { notify }), { ok: true });
  assert.equal(sent[0].title, 'You Got Paid');
  assert.equal(sent[0].body, 'Pin Jam: Puzzle Game Paid You 1,234 Diamonds.');
  // A registered type, so the player's own switch governs it; push is on by default.
  assert.equal(sent[0].type, 'diamond_received');
  assert.notEqual(sent[0].withPush, false);
  assert.equal(sent[0].data.task_paid_key, 'offerwallgg:T1');
  // The gateway answers that index by sending no push.
  assert.match(read('src/lib/notify.js'), /'23505'\) \{\s+duplicateConflict = true/);

  assert.equal(buildPaidNotice({ userId: USER, title: '', diamonds: 1 }).body, 'Your Micro Task Paid You 1 Diamond.');
  assert.doesNotMatch(buildPaidNotice({ ...paid, title: 'Win \u2014 Big' }).body, /[\u2013\u2014]/);
  for (const nothing of [{ diamonds: 0 }, { diamonds: 0.6 }, { userId: '' }]) assert.equal(buildPaidNotice({ ...paid, ...nothing }), null);
});

test('a notice that cannot be sent never fails the payment', async () => {
  assert.deepEqual(await notifyTaskPaid({}, { userId: USER, title: 'A', diamonds: 5 }, { notify: async () => { throw new Error('push down'); } }), { ok: false });
  assert.deepEqual(await notifyTaskPaid(null, null), { ok: false });
});

test('a saved task is kept on the account, up to 200, and an unread list is never an empty one', async () => {
  const db = memoryDb();
  const set = (offerId, saved) => setTaskSaved(db, { userId: USER, offerId, saved });
  assert.deepEqual((await set('offery:9', true)).body, { ok: true, saved: ['offery:9'] });
  assert.deepEqual((await set('offery:9', true)).body.saved, ['offery:9']);
  assert.deepEqual((await set('ogads:4', true)).body.saved, ['ogads:4', 'offery:9']);
  assert.deepEqual((await set('offery:9', false)).body.saved, ['ogads:4']);
  assert.equal(db.rows.offerwall_saved_tasks.length, 1);

  for (const bad of ['', 'no-provider', ':1', 'a:', 'a: b', null, { id: 1 }]) assert.equal((await set(bad, true)).statusCode, 400);
  assert.equal((await set('offery:9', 'yes')).statusCode, 400);
  assert.equal(savedOfferKey('OfferY:AbC'), 'offery:AbC');

  db.rows.offerwall_saved_tasks = Array.from({ length: MAX_SAVED_TASKS }, (_, i) => ({ user_id: USER, offer_key: `p:${i}` }));
  assert.equal((await set('p:new', true)).statusCode, 409);
  assert.equal((await set('p:3', false)).body.saved.length, MAX_SAVED_TASKS - 1);
  assert.equal((await setTaskSaved({ from: () => { throw new Error('down'); } }, { userId: USER, offerId: 'a:1', saved: true })).statusCode, 503);
});

test('the saved route takes the player from the session, never from the request', async () => {
  const db = memoryDb();
  const route = await loadRoute('pages/api/offerwall/saved.js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/rewards/auth': { requireAuth: async (req, res) => { if (req.headers.authorization) return USER; res.status(401).json({}); return null; } },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
    },
    real: ['../../../src/lib/offerwall/providers.mjs', '../../../src/lib/offerwall/savedTasks.mjs'],
  });
  const ask = async (extra) => { const res = fakeRes(); await route.default({ ...fakeReq({ method: 'POST', ...extra }), body: { offerId: 'offery:1', saved: true, userId: 'someone-else' } }, res); return res; };
  assert.equal((await ask({ headers: {} })).statusCode, 401);
  assert.deepEqual((await ask({ headers: { authorization: 'Bearer x' } })).body, { ok: true, saved: ['offery:1'] });
  assert.equal(db.rows.offerwall_saved_tasks[0].user_id, USER);
});

test('help opens one ticket for a task, filled in from our own records', async () => {
  const db = memoryDb({
    micro_task_offers: [{ id: 'offery:77', provider: 'offery', offer_id: '77', title: 'Match [3] Game', category: 'games', payout_diamonds: 400 }],
    offerwall_user_activity: [{ user_id: USER, provider: 'offery', offer_id: '77', event: 'start', title: 'Match [3] Game', diamonds: 400, created_at: '2026-12-01T18:00:00Z' }],
  });
  let counted = 0;
  const open = (input, mayOpen = async () => { counted += 1; return true; }) => openTaskHelpTicket(db, { userId: USER, ...input }, { mayOpen });
  const first = await open({ provider: 'offery', offerId: 'offery:77', note: 'It never paid' });
  assert.equal(first.statusCode, 200);
  assert.match(first.body.ticket, /^HELP-[0-9A-Z]{8}$/);
  const [ticket] = db.rows.live_help_tickets;
  assert.equal(ticket.subject, 'Micro Task Help: Match [3] Game [offery:77]');
  for (const line of ['It never paid', 'Partner: offery', 'Listed Reward: 400 Diamonds', 'Started: Dec 1, 2026, 12:00 PM Central', 'Stage: Waiting For The Partner (The Partner Has Not Reported This Task Yet)', `Player: ${USER}`]) {
    assert.ok(ticket.description.includes(line), line);
  }

  const again = await open({ provider: 'offery', offerId: '77' });
  assert.deepEqual(again.body, { ok: true, ticket: first.body.ticket, duplicate: true });
  assert.deepEqual([db.rows.live_help_tickets.length, counted], [1, 1], 'a repeat press opens nothing and is not counted');

  assert.equal((await open({ provider: 'offery', offerId: 'nobody-knows' })).statusCode, 404);
  assert.equal((await open({ provider: '', offerId: '77' })).statusCode, 400);
  ticket.status = 'closed';
  assert.equal(await open({ provider: 'offery', offerId: '77' }, async () => false), null, 'over the limit writes nothing');
  assert.equal(db.rows.live_help_tickets.length, 1);
  await Promise.all([open({ provider: 'offery', offerId: '77' }), open({ provider: 'offery', offerId: '77' })]);
  assert.equal(db.rows.live_help_tickets.filter((row) => row.status === 'open').length, 1, 'two presses at once are one ticket');
  assert.match(read('pages/api/offerwall/help.js'), /applyDurableRateLimit\(supabase, res, bugReportLimit\(\{ userId: stableId \}\)\)/);
});

const RAW = {
  days: 30, since: '2026-11-26', opened_promotions: 302, opened_task: 0, opened_task_tracked_since: null, started: 12, finished: 8, screened_out: 0,
  held: 0, paid: 4, diamonds_paid: 3010, partners: [{ provider: 'offery', started: 2, finished: 0, paid: 0, diamonds: 0 }], top_tasks: [{ provider: 'offery', offer_id: '1', title: 'A', started: 2, paid: 0 }], never_paid_count: 1, never_paid: [{ provider: 'offery', offer_id: '1', title: 'A', started: 2, paid: 0 }],
};

test('the funnel says Not Tracked for what nobody recorded, and never shows an unread count as zero', async () => {
  const step = (raw, id) => shapeFunnel(raw).steps.find((item) => item.id === id);
  assert.deepEqual([step(RAW, 'opened_promotions').players, step(RAW, 'started').players, step(RAW, 'paid').players], [302, 12, 4]);
  assert.deepEqual([step(RAW, 'opened_task').players, step(RAW, 'opened_task').note], [null, 'Not Tracked Yet']);
  const partly = { ...RAW, opened_task: 5, opened_task_tracked_since: '2026-12-25' };
  assert.deepEqual([step(partly, 'opened_task').players, step(partly, 'opened_task').note], [5, 'Counted Since 2026-12-25']);
  assert.equal(step({ ...partly, opened_task_tracked_since: '2026-11-01' }, 'opened_task').note, '');
  assert.deepEqual(shapeFunnel(RAW).neverPaid, [{ provider: 'offery', offerId: '1', title: 'A', started: 2, paid: 0 }]);

  assert.deepEqual((await readFunnel({ rpc: async (_name, { p_days: days }) => ({ data: { ...RAW, days }, error: null }) })).map((row) => row.days), [7, 30]);
  assert.equal(await readFunnel({ rpc: async () => ({ data: null, error: { message: 'no function' } }) }), null);
  assert.match(read('pages/api/admin/micro-task-funnel.js'), /export default withAdminSecondFactor\(handler\)/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.fn_micro_task_funnel\(integer\) FROM PUBLIC, anon, authenticated/);
  assert.doesNotMatch(migration, /is_horse/, 'horses are players');
});

test('a rushed survey answer gets one gentle word, the same for every question', () => {
  assert.equal(quality.minReadMs, minReadMs, 'the screen and the score use one floor');
  for (const question of Object.values(QUESTION_BY_ID)) {
    const floor = minReadMs(question);
    const at = (ms, extra = {}) => answeredTooFast(question, { shownAt: 1000, now: 1000 + ms, ...extra });
    assert.deepEqual([at(floor - 1), at(floor), at(1, { alreadyAsked: true }), at(1, { alreadyAnswered: true })], [true, false, false, false], question.id);
  }
  assert.equal(SLOW_DOWN_PROMPT, 'Take A Moment To Read This One');
  const app = read('src/components/player-survey/PlayerSurveyApp.jsx');
  // The page never holds the list of checks or their answers.
  assert.doesNotMatch(app, /questions\.mjs|quality\.mjs|attn_|\battention\b/i);
  assert.doesNotMatch(read('src/lib/playerSurvey/readingFloor.mjs'), /questions\.mjs|attn_/);
  for (const words of ['Read Each Question', 'Some Questions Check That You Are Reading', 'Answer Honestly', 'You Wait 24 Hours']) assert.ok(app.includes(words), words);
});

test('the quality check is as strict as it was', () => {
  assert.deepEqual(ATTENTION_QUESTIONS.map((question) => question.correct), ['rarely', 'sometimes', 'often']);
  const scored = quality.scoreSurveyQuality({ answers: { attn_rarely: 'often', attn_sometimes: 'often', attn_often: 'often' }, totalSeconds: 9999 });
  assert.equal(scored.passed, false);
  assert.equal(scored.attentionMisses, 2);
});

test('saved tasks, one paid notice and one open help ticket are held by the database', () => {
  assert.match(savedMigration, /PRIMARY KEY \(user_id, offer_key\)/);
  assert.match(savedMigration, /ENABLE ROW LEVEL SECURITY/);
  for (const role of ['PUBLIC', 'anon', 'authenticated']) {
    assert.match(savedMigration, new RegExp(`REVOKE ALL ON TABLE public\\.offerwall_saved_tasks FROM ${role};`));
  }
  assert.match(savedMigration, /CREATE UNIQUE INDEX IF NOT EXISTS notifications_task_paid_once/);
  assert.match(savedMigration, /CREATE UNIQUE INDEX IF NOT EXISTS live_help_tickets_one_open_micro_task/);
});
