/**
 * The payout SQL on a real PostgreSQL: holds, releases, reversals and the
 * stored partner message, over the function production runs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/payoutHold.mjs';
import { HOLD_MIGRATION, HOLD_SCHEMA_MIGRATION, POSTGRES_READY, readMigration, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';

const PLAYER = '8cc877ee-af19-488d-b28d-216fb866b996';
const SECOND = '11111111-2222-4333-8444-555555555555';

test('held rewards on PostgreSQL', { timeout: 180000, skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here' }, async (t) => {
  const { sql, session } = await startOfferwallPostgres(t);
  const addPlayer = (id) => sql(`
    ALTER TABLE public.profiles DISABLE TRIGGER USER;
    INSERT INTO public.profiles VALUES ('${id}', 100, 100, now());
    ALTER TABLE public.profiles ENABLE TRIGGER USER;`);
  const start = (offerId, ago, user = PLAYER) => sql(`INSERT INTO public.offerwall_user_activity (user_id, provider, offer_id, event, created_at)
    VALUES ('${user}', 'offerwallgg', '${offerId}', 'start', now() - interval '${ago}')`);
  const call = (tx, kind, diamonds, { ref = tx, offerId = null, user = PLAYER, provider = 'offerwallgg', cap = 'NULL', query = {} } = {}) => (
    `SELECT public.fn_offerwall_settle('${provider}','${tx}','${ref}','${user}','${kind}',${diamonds},1,${cap},'[]','${JSON.stringify({ query, ...(offerId ? { offerId } : {}) })}')`);
  const settle = (...args) => JSON.parse(sql(call(...args)));
  const release = (user = PLAYER) => JSON.parse(sql(`SELECT public.fn_offerwall_release_due_holds('${user}')`));
  const balance = (user = PLAYER) => Number(sql(`SELECT diamonds FROM public.profiles WHERE id = '${user}'`));
  const row = (tx, kind = 'credit') => sql(`SELECT status || ' ' || diamonds || ' ' || unrecovered_diamonds FROM public.offerwall_ledger WHERE transaction_id = '${tx}' AND kind = '${kind}'`);
  const makeDue = (tx) => sql(`UPDATE public.offerwall_ledger SET release_at = now() - interval '1 minute' WHERE transaction_id = '${tx}' AND kind = 'credit'`);
  addPlayer(PLAYER);
  addPlayer(SECOND);

  // Rows as production stores them: with and without the provider prefix.
  start('offerwallgg:318884', '1 day');
  start('20449', '1 day');
  assert.equal(settle('before-install', 'credit', 9000).status, 'credited');
  assert.equal(balance(), 9100);

  const grants = `SELECT proacl::text FROM pg_proc WHERE proname = 'fn_offerwall_settle'`;
  const grantsBefore = sql(grants);
  const migration = readMigration(HOLD_MIGRATION);
  const schema = readMigration(HOLD_SCHEMA_MIGRATION);
  sql(schema);
  sql(migration);
  assert.throws(() => sql(schema), /already exists/);
  assert.equal(sql(grants), grantsBefore);
  assert.throws(() => sql(migration), /already exists|changed since it was read/);
  assert.equal(row('before-install'), 'credited 9000 0', 'credited rows are left alone');

  await t.test('only the server can touch the inbox, the policy and the release', () => {
    for (const role of ['anon', 'authenticated']) {
      for (const table of ['offerwall_postback_inbox', 'offerwall_hold_policy']) {
        assert.equal(sql(`SELECT has_table_privilege('${role}', 'public.${table}', 'SELECT,INSERT,UPDATE,DELETE')`), 'f');
      }
      assert.equal(sql(`SELECT has_function_privilege('${role}', 'public.fn_offerwall_release_due_holds(uuid)', 'EXECUTE')`), 'f');
      assert.equal(sql(`SELECT has_function_privilege('${role}', 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)', 'EXECUTE')`), 'f');
    }
    assert.equal(sql(`SELECT bool_and(relrowsecurity) FROM pg_class WHERE relname IN ('offerwall_postback_inbox', 'offerwall_hold_policy')`), 't');
    assert.equal(sql(`SET ROLE service_role; SELECT public.fn_offerwall_release_due_holds('${PLAYER}')->>'ok'`), 'true');
    assert.equal(sql(`SELECT has_table_privilege('service_role', 'public.offerwall_postback_inbox', 'DELETE')`), 'f');
  });

  await t.test('under the threshold is credited at once', () => {
    const before = balance();
    assert.deepEqual(settle('small', 'credit', HOLD_THRESHOLD_DIAMONDS - 1, { offerId: 'new' }), { ok: true, status: 'credited', diamonds: HOLD_THRESHOLD_DIAMONDS - 1 });
    assert.equal(balance(), before + HOLD_THRESHOLD_DIAMONDS - 1);
  });

  await t.test('at the threshold is held for the promised days, with no balance change', () => {
    const before = balance();
    const held = settle('held-1', 'credit', HOLD_THRESHOLD_DIAMONDS, { offerId: 'new' });
    assert.equal(held.status, 'held');
    assert.equal(held.diamonds, HOLD_THRESHOLD_DIAMONDS);
    assert.equal(sql(`SELECT release_at = created_at + interval '${HOLD_DAYS} days' FROM public.offerwall_ledger WHERE transaction_id = 'held-1'`), 't');
    assert.equal(balance(), before);
    assert.equal(sql(`SELECT count(*) FROM public.diamond_transactions WHERE reference_id = 'offerwall:offerwallgg:held-1:credit'`), '0');
    assert.equal(settle('held-1', 'credit', HOLD_THRESHOLD_DIAMONDS).status, 'duplicate');
    assert.deepEqual(release().released, [], 'not due yet');
    assert.equal(settle('held-unknown-offer', 'credit', 6000).status, 'held', 'an unknown offer is held');
  });

  await t.test('two sessions racing to release pay it once', async () => {
    const before = balance();
    makeDue('held-1');
    const slow = `BEGIN; SELECT public.fn_offerwall_release_due_holds('${PLAYER}'); SELECT pg_sleep(1); COMMIT;`;
    const answers = await Promise.all([session(slow), session(slow), session(slow)]);
    const paid = answers.flatMap((text) => JSON.parse(text.split('\n')[0]).released);
    assert.deepEqual(paid, [{ provider: 'offerwallgg', transaction_id: 'held-1', offer_id: 'new', diamonds: HOLD_THRESHOLD_DIAMONDS }]);
    assert.equal(balance(), before + HOLD_THRESHOLD_DIAMONDS);
    assert.equal(row('held-1'), `credited ${HOLD_THRESHOLD_DIAMONDS} 0`);
    assert.equal(sql(`SELECT count(*) FROM public.diamond_transactions WHERE reference_id = 'offerwall:offerwallgg:held-1:credit'`), '1');
    assert.equal(settle('held-1', 'credit', HOLD_THRESHOLD_DIAMONDS).status, 'duplicate');
  });

  await t.test('a reversal while held cancels it and takes nothing', () => {
    const before = balance();
    settle('held-2', 'credit', 8000, { offerId: 'new' });
    assert.deepEqual(settle('back-2', 'reversal', 0, { ref: 'held-2' }), { ok: true, status: 'reversed', diamonds: 0, unrecovered: 0 });
    assert.equal(row('held-2'), 'reversed 8000 0');
    assert.equal(row('back-2', 'reversal'), 'reversed 0 0');
    makeDue('held-2');
    assert.deepEqual(release().released, []);
    assert.equal(balance(), before);
  });

  await t.test('an AdMantum reversal under a new id finds the held reward', () => {
    settle('adm-1', 'credit', 7000, { provider: 'admantum', query: { offer_id: '5', amount: '7000' } });
    assert.equal(settle('adm-2', 'reversal', 0, { provider: 'admantum', query: { offer_id: '5', amount: '7000' } }).status, 'reversed');
    assert.equal(row('adm-1'), 'reversed 7000 0');
  });

  await t.test('a reversal racing a release leaves one outcome and no lost Diamonds', async () => {
    const before = balance(SECOND);
    settle('held-race', 'credit', 5500, { user: SECOND, offerId: 'new' });
    makeDue('held-race');
    await Promise.all([
      session(`SELECT public.fn_offerwall_release_due_holds('${SECOND}')`),
      session(call('back-race', 'reversal', 0, { ref: 'held-race', user: SECOND })),
    ]);
    assert.equal(row('held-race'), 'reversed 5500 0');
    assert.equal(balance(SECOND), before);
  });

  await t.test('an offer opened before holds began is paid without one', () => {
    const before = balance();
    assert.equal(settle('old-prefixed', 'credit', 19032, { offerId: '318884' }).status, 'credited');
    assert.equal(settle('old-bare', 'credit', 19530, { offerId: '20449' }).status, 'credited');
    assert.equal(balance(), before + 19032 + 19530);
    assert.equal(settle('old-other-player', 'credit', 19530, { offerId: '20449', user: SECOND }).status, 'held');
    start('77', '0 seconds');
    assert.equal(settle('new-start', 'credit', 6000, { offerId: '77' }).status, 'held');
  });

  await t.test('a reversal after the release debits as before', () => {
    const before = balance();
    assert.deepEqual(settle('back-1', 'reversal', 0, { ref: 'held-1' }), { ok: true, status: 'reversed', diamonds: -HOLD_THRESHOLD_DIAMONDS, unrecovered: 0 });
    assert.equal(balance(), before - HOLD_THRESHOLD_DIAMONDS);
  });

  await t.test('a held reward counts toward a daily cap, once', () => {
    const third = '33333333-2222-4333-8444-555555555555';
    addPlayer(third);
    assert.equal(settle('cap-1', 'credit', 9000, { user: third, cap: 6000 }).diamonds, 6000);
    assert.equal(settle('cap-2', 'credit', 50, { user: third, cap: 6000 }).status, 'daily_cap');
  });

  await t.test('a refused settlement stays in the inbox and the retry pays it once', () => {
    const before = balance();
    sql(`INSERT INTO public.offerwall_postback_inbox (provider, transaction_id, kind, user_id, event) VALUES ('offerwallgg', 'lost', 'credit', '${PLAYER}', '{}')`);
    assert.throws(() => sql(`INSERT INTO public.offerwall_postback_inbox (provider, transaction_id, kind, user_id, event) VALUES ('offerwallgg', 'lost', 'credit', '${PLAYER}', '{}')`), /duplicate key/);
    sql(`CREATE FUNCTION public.refuse_all() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'refused'; END$$;
      CREATE TRIGGER refuse_all BEFORE INSERT ON public.diamond_transactions FOR EACH ROW EXECUTE FUNCTION public.refuse_all();`);
    assert.throws(() => settle('lost', 'credit', 10), /refused/);
    assert.equal(balance(), before);
    assert.equal(row('lost'), '', 'nothing half written');
    sql('DROP TRIGGER refuse_all ON public.diamond_transactions');
    assert.equal(settle('lost', 'credit', 10).status, 'credited');
    assert.equal(settle('lost', 'credit', 10).status, 'duplicate');
    assert.equal(balance(), before + 10);
  });

  await t.test('every balance change was journaled first and the journal explains the balance', () => {
    assert.equal(sql('SELECT count(*) FROM public.ca_diamond_balance_audit WHERE NOT journaled'), '0');
    assert.equal(sql('SELECT count(*) FROM public.ca_ledger_write_failures'), '0');
    assert.equal(sql(`SELECT count(*) FROM public.profiles p WHERE p.diamonds <> 100 + coalesce((SELECT sum(amount) FROM public.diamond_transactions d WHERE d.user_id = p.id), 0)`), '0');
    // Each payment starts from the balance another one left. created_at is when a
    // payment began, so two that race can carry times in the other order: no sorting.
    assert.equal(sql(`SELECT count(*) FROM (
      SELECT user_id, balance_after - amount FROM public.diamond_transactions
      EXCEPT ALL
      (SELECT user_id, balance_after FROM public.diamond_transactions UNION ALL SELECT id, 100 FROM public.profiles)) x`), '0');
  });

  await t.test('the written rollback pays what is held and stops holding', () => {
    settle('held-at-rollback', 'credit', 6000, { offerId: 'new' });
    const before = balance();
    const heldNow = Number(sql(`SELECT sum(diamonds) FROM public.offerwall_ledger WHERE status = 'held' AND user_id = '${PLAYER}'`));
    const rollback = migration.slice(migration.indexOf('-- ROLLBACK')).split('\n').map((line) => line.replace(/^-- ?/, '')).join('\n');
    sql(rollback.slice(rollback.indexOf('BEGIN;')));
    assert.equal(balance(), before + heldNow);
    assert.equal(settle('after-rollback', 'credit', 6000, { offerId: 'new' }).status, 'credited');
  });
});
