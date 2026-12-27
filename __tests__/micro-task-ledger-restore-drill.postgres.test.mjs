/**
 * Backup and restore drill on a non-production PostgreSQL copy.
 * Never touches production. A restore must not lose or double a Diamond.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { POSTGRES_READY, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';
import { runLedgerRestoreDrill } from '../src/lib/offerwall/ledgerRestoreDrill.mjs';

test('ledger and offer history restore on a local PostgreSQL copy', {
  timeout: 180000,
  skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here',
}, async (t) => {
  const { sql } = await startOfferwallPostgres(t);
  const user = randomUUID();
  sql(`
    CREATE TABLE IF NOT EXISTS public.drill_ledger_backup (LIKE public.offerwall_ledger INCLUDING ALL);
    CREATE TABLE IF NOT EXISTS public.drill_activity_backup (LIKE public.offerwall_user_activity INCLUDING ALL);
  `);
  sql(`
    INSERT INTO public.offerwall_ledger (provider, transaction_id, user_id, kind, status, diamonds, payout_usd)
    VALUES
      ('offerwallgg', 'drill-a', '${user}', 'credit', 'credited', 100, 1.00),
      ('offerwallgg', 'drill-b', '${user}', 'credit', 'credited', 50, 0.50);
    INSERT INTO public.offerwall_user_activity (user_id, provider, offer_id, event, diamonds)
    VALUES ('${user}', 'offerwallgg', '206', 'credit', 100);
  `);

  const before = sql(`SELECT COALESCE(SUM(diamonds),0) FROM public.offerwall_ledger WHERE user_id = '${user}'`);
  assert.equal(before, '150');

  sql(`
    INSERT INTO public.drill_ledger_backup SELECT * FROM public.offerwall_ledger WHERE user_id = '${user}';
    INSERT INTO public.drill_activity_backup SELECT * FROM public.offerwall_user_activity WHERE user_id = '${user}';
    DELETE FROM public.offerwall_ledger WHERE user_id = '${user}';
    DELETE FROM public.offerwall_user_activity WHERE user_id = '${user}';
  `);
  assert.equal(sql(`SELECT COALESCE(SUM(diamonds),0) FROM public.offerwall_ledger WHERE user_id = '${user}'`), '0');

  sql(`
    INSERT INTO public.offerwall_ledger SELECT * FROM public.drill_ledger_backup
    ON CONFLICT (provider, transaction_id, kind) DO NOTHING;
    INSERT INTO public.offerwall_user_activity SELECT * FROM public.drill_activity_backup;
  `);
  assert.equal(sql(`SELECT COALESCE(SUM(diamonds),0) FROM public.offerwall_ledger WHERE user_id = '${user}'`), '150');

  sql(`
    INSERT INTO public.offerwall_ledger SELECT * FROM public.drill_ledger_backup
    ON CONFLICT (provider, transaction_id, kind) DO NOTHING;
  `);
  assert.equal(sql(`SELECT COALESCE(SUM(diamonds),0) FROM public.offerwall_ledger WHERE user_id = '${user}'`), '150');
  assert.equal(sql(`SELECT COUNT(*) FROM public.offerwall_ledger WHERE user_id = '${user}'`), '2');

  const ledgerRows = [
    { provider: 'offerwallgg', transaction_id: 'drill-a', kind: 'credit', user_id: user, diamonds: 100 },
    { provider: 'offerwallgg', transaction_id: 'drill-b', kind: 'credit', user_id: user, diamonds: 50 },
  ];
  const drill = runLedgerRestoreDrill({
    ledgerRows,
    activityRows: [{ id: '1', user_id: user, provider: 'offerwallgg', offer_id: '206', event: 'credit' }],
    offerRows: [{ id: 'offerwallgg:206', provider: 'offerwallgg', offer_id: '206' }],
  });
  assert.equal(drill.ok, true);
});
