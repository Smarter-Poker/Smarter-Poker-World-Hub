/**
 * One partner transaction is paid once, whatever kind it is called and however
 * many messages arrive at the same instant, and no player can read the ledger.
 * Real PostgreSQL, over the function production runs (2026-12-26).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { HOLD_MIGRATION, HOLD_SCHEMA_MIGRATION, ONCE_MIGRATION, POSTGRES_READY, readMigration, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';

const PLAYER = '8cc877ee-af19-488d-b28d-216fb866b996';

test('one transaction pays once on PostgreSQL', { timeout: 180000, skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here' }, async (t) => {
  const { sql, session } = await startOfferwallPostgres(t);
  sql(`ALTER TABLE public.profiles DISABLE TRIGGER USER;
    INSERT INTO public.profiles VALUES ('${PLAYER}', 100, 100, now());
    ALTER TABLE public.profiles ENABLE TRIGGER USER;`);
  sql(readMigration(HOLD_SCHEMA_MIGRATION));
  sql(readMigration(HOLD_MIGRATION));
  // The table as production had it.
  sql(`ALTER TABLE public.offerwall_ledger ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.offerwall_ledger FROM anon, authenticated, service_role;
    GRANT SELECT ON public.offerwall_ledger TO authenticated, service_role;
    CREATE POLICY offerwall_ledger_owner_read ON public.offerwall_ledger FOR SELECT TO authenticated USING (true);`);
  const call = (tx, kind, diamonds, provider = 'offerwallgg', raw = '{}') => `SELECT public.fn_offerwall_settle('${provider}','${tx}','${tx}','${PLAYER}','${kind}',${diamonds},1,NULL,'[]','${raw}')`;
  const settle = (...args) => JSON.parse(sql(call(...args)));
  const balance = () => Number(sql(`SELECT diamonds FROM public.profiles WHERE id = '${PLAYER}'`));
  const both = async (tx) => {
    const before = balance();
    await Promise.all(['credit', 'screenout', 'credit', 'screenout'].map((kind) => session(call(tx, kind, 50))));
    return balance() - before;
  };

  // The faults, on the function before the change.
  assert.equal(await both('before'), 100, 'BEFORE: one transaction was paid under each kind');
  settle('before-2', 'reversal', 0);
  assert.equal(settle('before-2', 'credit', 50).status, 'credited', 'BEFORE: a credit already taken back was paid');
  assert.equal(sql(`SET ROLE authenticated; SELECT count(*) > 0 FROM public.offerwall_ledger`), 't', 'BEFORE: a player could read it');

  const migration = readMigration(ONCE_MIGRATION);
  sql(migration);
  assert.throws(() => sql(migration), /changed since it was read/);

  await t.test('credit and screen-out at the same instant pay once', async () => {
    assert.equal(await both('after'), 50);
    assert.equal(sql(`SELECT count(*) FROM public.offerwall_ledger WHERE transaction_id = 'after'`), '1');
  });
  await t.test('the second kind later is a duplicate, also of a held reward', () => {
    assert.equal(settle('held', 'credit', 6000).status, 'held');
    assert.deepEqual(settle('held', 'screenout', 3000), { ok: true, status: 'duplicate', diamonds: 0, duplicate: true });
    assert.equal(settle('out', 'screenout', 5).status, 'screened_out');
    assert.equal(settle('out', 'credit', 50).status, 'duplicate');
  });
  await t.test('a credit whose reversal came first is refused, except from MyLead', () => {
    settle('late', 'reversal', 0);
    const before = balance();
    assert.equal(settle('late', 'credit', 50).status, 'already_reversed');
    assert.equal(balance(), before);
    settle('late', 'reversal', 0, 'mylead');
    assert.equal(settle('late', 'credit', 50, 'mylead').status, 'credited');
  });
  await t.test('ordinary payments and reversals are unchanged', () => {
    const before = balance();
    assert.equal(settle('plain', 'credit', 70).status, 'credited');
    assert.equal(settle('plain', 'credit', 70).status, 'duplicate');
    assert.equal(settle('plain', 'reversal', 0).status, 'reversed');
    assert.equal(settle('wait', 'pending', 0).status, 'pending');
    assert.equal(settle('wait', 'credit', 20).status, 'credited');
    assert.equal(balance(), before + 20);
  });
  await t.test('only the server reads the ledger, and nobody writes it directly', () => {
    for (const role of ['anon', 'authenticated']) assert.throws(() => sql(`SET ROLE ${role}; SELECT count(*) FROM public.offerwall_ledger`), /permission denied/);
    assert.throws(() => sql(`SET ROLE service_role; DELETE FROM public.offerwall_ledger`), /permission denied/);
    assert.equal(sql(`SELECT has_table_privilege('service_role', 'public.offerwall_ledger', 'SELECT')`), 't');
  });
});
