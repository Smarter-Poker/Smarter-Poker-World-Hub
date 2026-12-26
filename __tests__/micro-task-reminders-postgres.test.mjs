/**
 * Micro Task reminders on a real PostgreSQL: who is told, what they are told,
 * and that two runs at the same moment tell them once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { REMINDER_TYPE, runTaskReminders } from '../src/lib/offerwall/taskReminders.mjs';
import { LEGACY_PREF_COLUMNS } from '../src/lib/push/push-prefs.js';
import { HOLD_SCHEMA_MIGRATION, POSTGRES_READY, readMigration, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';
import { connectAsService } from './helpers/pg-supabase.mjs';

// 5:30 PM Central on December 26, 2026.
const NOW = new Date('2026-12-26T23:30:00Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const later = (days) => new Date(NOW.getTime() + days * 86_400_000);
const ENV = { OFFERWALLGG_PUBLIC_KEY: 'k', OFFERWALLGG_SECRET_KEY: 's', OFFERWALLGG_PLACEMENT_ID: 'p' };
const quote = (value) => (value === null ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`);

test('micro task reminders on PostgreSQL', { timeout: 180000, skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here' }, async (t) => {
  const { sql, port } = await startOfferwallPostgres(t);
  sql(readMigration(HOLD_SCHEMA_MIGRATION));
  sql(`
    CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.notification_preferences (user_id uuid PRIMARY KEY, push_enabled boolean, mute_all boolean, push_type_prefs jsonb,
      quiet_hours_start integer, quiet_hours_end integer, quiet_hours_tz text, daily_push_cap integer, preferences jsonb);
    CREATE TABLE public.user_notification_preferences (user_id uuid PRIMARY KEY, ${LEGACY_PREF_COLUMNS.map((name) => `${name} boolean`).join(', ')});
    CREATE TABLE public.push_subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, is_active boolean DEFAULT true);
    ALTER TABLE public.micro_task_offers
      ADD title text, ADD description text DEFAULT '', ADD category text DEFAULT 'games', ADD devices text[] DEFAULT '{android}', ADD geo text[] DEFAULT '{US}',
      ADD payout_usd numeric, ADD estimated_minutes numeric, ADD claimed_minutes numeric, ADD requirements text DEFAULT '', ADD milestones jsonb,
      ADD tracking_url text, ADD hero_image text DEFAULT '', ADD rating numeric, ADD conversion numeric, ADD status text DEFAULT 'live', ADD hidden_reason text,
      ADD measured_success_rate numeric, ADD first_seen_at timestamptz DEFAULT now();`);
  sql(readMigration('20261226001416_micro_task_reminders.sql'));

  const task = (id, title, extra = {}) => {
    const row = { id: `offerwallgg:${id}`, provider: 'offerwallgg', offer_id: id, title, payout_diamonds: 125, tracking_url: `https://offerwall.gg/click/${id}?userId={USER_ID}`, ...extra };
    sql(`INSERT INTO public.micro_task_offers (${Object.keys(row)}) VALUES (${Object.values(row).map((value) => quote(typeof value === 'object' && value ? JSON.stringify(value) : value))})`);
  };
  const player = ({ device = true, prefs = null } = {}) => {
    const id = randomUUID();
    sql(`INSERT INTO auth.users VALUES ('${id}'); ${device ? `INSERT INTO public.push_subscriptions (user_id) VALUES ('${id}');` : ''}
      ${prefs ? `INSERT INTO public.notification_preferences (user_id, ${Object.keys(prefs)}) VALUES ('${id}', ${Object.values(prefs).map(quote)});` : ''}`);
    return id;
  };
  const start = (user, offerId, days) => sql(`INSERT INTO public.offerwall_user_activity (user_id, provider, offer_id, event, created_at) VALUES ('${user}', 'offerwallgg', '${offerId}', 'start', '${daysAgo(days)}')`);
  const paid = (user, offerId, tx, { status = 'credited', step = '', diamonds = 10 } = {}) => sql(`
    INSERT INTO public.offerwall_ledger (provider, transaction_id, user_id, kind, status, diamonds, release_at, raw_payload)
    VALUES ('offerwallgg', '${tx}', '${user}', 'credit', '${status}', ${diamonds}, ${status === 'held' ? 'now()' : 'NULL'}, '${JSON.stringify({ query: { offerId, goalId: step } })}');`);

  task('screwdom', 'Screwdom', { milestones: [
    { id: 'g1', title: 'Install the game', payoutDiamonds: 1 }, { id: 'g5', title: 'Reach Level 5', payoutDiamonds: 29 }, { id: 'g9', title: 'Reach Level 9', payoutDiamonds: 400 },
  ] });
  task('bank', 'Coin Bank', { category: 'app-installs', description: 'Install the app and verify your email.' });
  task('gone', 'Gone Game', { status: 'expired' });

  const db = await connectAsService(t, port);
  const other = await connectAsService(t, port);
  const sent = [];
  const notify = async (_db, notice) => { sent.push(notice); return { ok: true, push: { sent: true } }; };
  const run = (options = {}, client = db) => runTaskReminders(client, { notify, now: NOW, env: ENV, ...options });
  const reset = () => { sent.length = 0; sql('TRUNCATE public.offerwall_user_activity, public.offerwall_ledger, public.micro_task_reminders'); };

  await t.test('names the next unpaid step and its real reward, once a day', async () => {
    const user = player();
    start(user, 'screwdom', 2);
    paid(user, 'screwdom', 's1', { step: 'g1', diamonds: 1 });
    const counted = await run({ dryRun: true, now: new Date('2026-12-26T15:00:00Z') });
    assert.deepEqual([counted.due, counted.sent, sent.length], [1, 0, 0]);
    assert.equal(sql('SELECT count(*) FROM public.micro_task_reminders'), '0', 'a count writes nothing');

    // Two runs at the same moment.
    const [a, b] = await Promise.all([run(), run({}, other)]);
    assert.equal(a.sent + b.sent, 1);
    assert.deepEqual(sent, [{
      userId: user, type: REMINDER_TYPE, title: 'You Are 1 Step From 29 Diamonds', body: 'Reach Level 5 In Screwdom.',
      url: '/hub/club-arena/promotions?view=micro&task=offerwallgg%3Ascrewdom', tag: 'micro-task-reminder',
      data: { source: 'micro_tasks', kind: 'reminder', offer_key: 'offerwallgg:screwdom' },
    }]);
    assert.equal((await run()).sent, 0);

    // The step is paid: the next one is named. Two for a task, ever.
    paid(user, 'screwdom', 's5', { step: 'g5', diamonds: 29 });
    await run({ now: later(1) });
    assert.equal(sent[1].title, 'You Are 1 Step From 400 Diamonds');
    assert.equal(sent[1].body, 'Reach Level 9 In Screwdom.');
    assert.equal((await run({ now: later(2) })).sent, 0);
    assert.throws(() => sql(`INSERT INTO public.micro_task_reminders (user_id, day, offer_key, nth) VALUES ('${user}', '2027-01-05', 'offerwallgg:screwdom', 3)`), /violates check/);
  });

  await t.test('a task with one payment says what finishing it pays, and another task may follow the next day', async () => {
    reset();
    const user = player();
    start(user, 'bank', 3);
    start(user, 'screwdom', 5);
    await run();
    await run({ now: later(1) });
    assert.deepEqual(sent.map((notice) => [notice.title, notice.body]), [
      ['Finish Your Task For 125 Diamonds', 'Coin Bank: Verify Your Email.'],
      ['You Are 1 Step From 29 Diamonds', 'Reach Level 5 In Screwdom.'],
    ]);
  });

  await t.test('never after payment, never while it is held or checked, never for a task that is gone, new or old', async () => {
    reset();
    const cases = {
      paid: (user) => { start(user, 'bank', 2); paid(user, 'bank', 'p1'); },
      held: (user) => { start(user, 'bank', 2); paid(user, 'bank', 'p2', { status: 'held', diamonds: 6000 }); },
      checking: (user) => { start(user, 'bank', 2); paid(user, 'bank', 'p3', { status: 'pending', diamonds: 0 }); },
      'every step paid': (user) => { start(user, 'screwdom', 2); for (const step of ['g1', 'g5', 'g9']) paid(user, 'screwdom', `p4${step}`, { step }); },
      'reported missing': (user) => { start(user, 'bank', 2); sql(`INSERT INTO public.offerwall_user_activity (user_id, provider, offer_id, event) VALUES ('${user}', 'offerwallgg', 'bank', 'missing_claim')`); },
      'not listed': (user) => start(user, 'gone', 2),
      'started today': (user) => start(user, 'bank', 0.5),
      'started long ago': (user) => start(user, 'bank', 15),
      'opened again, started long ago': (user) => { start(user, 'bank', 15); start(user, 'bank', 2); },
    };
    for (const make of Object.values(cases)) make(player());
    assert.deepEqual([(await run()).failed, sent.length], [0, 0]);
  });

  await t.test('never to a player who said no, and only in the evening', async () => {
    reset();
    for (const [prefs, device] of [
      [{ push_type_prefs: '{"micro_task_reminder": false}' }], [{ push_type_prefs: '{"phone:micro_task_reminder": false}' }], [{ mute_all: true }], [{ push_enabled: false }],
      [{ quiet_hours_start: 16, quiet_hours_end: 20, quiet_hours_tz: 'America/Chicago' }], [null, false],
    ]) start(player({ prefs, device: device !== false }), 'bank', 2);
    const answer = await run();
    assert.deepEqual([answer.players, answer.sent, answer.due, answer.failed], [6, 0, 0, 0]);
    assert.equal(sql('SELECT count(*) FROM public.micro_task_reminders'), '0');

    start(player(), 'bank', 2);
    for (const hour of ['2026-12-26T22:59:00Z', '2026-12-27T02:00:00Z']) assert.equal((await run({ now: new Date(hour) })).outsideHours, true);
    assert.equal((await run()).sent, 1);
  });

  await t.test('a payment list that cannot be read sends nothing and fails the run', async () => {
    reset();
    start(player(), 'bank', 2);
    sql('REVOKE SELECT ON public.offerwall_ledger FROM service_role');
    const answer = await run();
    sql('GRANT SELECT ON public.offerwall_ledger TO service_role');
    assert.deepEqual([answer.ok, answer.failed, sent.length], [false, 1, 0]);
    assert.equal(sql('SELECT count(*) FROM public.micro_task_reminders'), '0', 'the day is not used up');
  });

  await t.test('only the server can read or write a reminder', () => {
    for (const role of ['anon', 'authenticated']) assert.equal(sql(`SELECT has_table_privilege('${role}', 'public.micro_task_reminders', 'SELECT,INSERT,UPDATE,DELETE')`), 'f');
    assert.equal(sql(`SELECT relrowsecurity FROM pg_class WHERE relname = 'micro_task_reminders'`), 't');
  });
});
