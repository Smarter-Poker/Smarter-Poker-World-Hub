import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';
import { fixtureId as uid, syntheticCohorts } from './helpers/reward-integrity-fixture.mjs';
import { normalizeFinancialIntegritySnapshot } from '../src/lib/rewards/financialIntegrity.mjs';

const root = resolve(import.meta.dirname, '..');
const migration = join(root, 'supabase/migrations/20261209165352_reward_integrity_snapshot.sql');
const planMigration = join(root, 'supabase/migrations/20261209173628_reward_integrity_bounded_receipt_plan.sql');
const fixtures = join(root, 'scripts/ci/fixtures/reward-integrity');
const NOW = '2026-12-09T18:00:00Z';
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
const array = values => values ? `ARRAY[${values.map(quote).join(',')}]::text[]` : 'NULL::text[]';
const privateSnapshot = (now = NOW, cohorts = syntheticCohorts) =>
  `smarter_private.reward_integrity_snapshot_at_v1(${quote(now)}::timestamptz,${array(cohorts?.p_streak_hashes)},${array(cohorts?.p_mission_hashes)})`;

function pgTool(name) {
  const dirs = [process.env.PG17_BINDIR, process.env.PHASE6_POSTGRES_BIN,
    '/opt/homebrew/opt/postgresql@17/bin', '/usr/local/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'];
  const path = dirs.filter(Boolean).map(dir => join(dir, name)).find(existsSync);
  if (!path) throw new Error(`PostgreSQL 17 ${name} is required; this financial test cannot be skipped`);
  return path;
}

async function reservePort() {
  const server = net.createServer();
  await new Promise((done, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', done); });
  const port = server.address().port;
  await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
  return port;
}

test('receipt reporting runs read-only on real PostgreSQL 17 with hostile and incomplete evidence', { timeout: 120000 }, async t => {
  const initdb = pgTool('initdb'), pgCtl = pgTool('pg_ctl'), psql = pgTool('psql');
  assert.match(execFileSync(pgTool('postgres'), ['--version'], { encoding: 'utf8' }), /\b17\./);
  const scratch = makeScratchDir('reward-integrity-', 'REWARD_INTEGRITY_POSTGRES_ROOT');
  const data = join(scratch, 'data');
  const env = postgresEnv();
  let started = false;
  let port;
  const run = sql => execFileSync(psql, ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres',
    '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', sql], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const load = path => run(readFileSync(path, 'utf8'));
  const snapshot = (now = NOW, cohorts = syntheticCohorts) => JSON.parse(run(`BEGIN READ ONLY; SELECT ${privateSnapshot(now, cohorts)}; COMMIT;`));
  const subtotal = s => ({ cases: s.integrity.outstandingEarned.cases, diamonds: s.integrity.outstandingEarned.diamonds });
  const check = (s, key) => s.integrity.checks.find(item => item.key === key);
  const insertWallet = (user, kind, amount, reference, when = '2026-12-09T12:00:00Z', issuance = 'earned', source = null, metadata = {}) => {
    run(`INSERT INTO public.diamond_transactions(user_id,type,transaction_type,amount,reference_id,created_at,issuance_class,source,metadata)
      VALUES(${quote(uid(user))},${quote(kind)},${quote(kind)},${amount},${reference === null ? 'NULL' : quote(reference)},${quote(when)},${quote(issuance)},${source === null ? 'NULL' : quote(source)},${quote(JSON.stringify(metadata))}::jsonb);`);
  };
  const answer = (user, date, count = 2, owner = 'daily_v1') => run(`INSERT INTO smarter_private.daily_v1_answers(user_id,reward_date,objective,owner)
    SELECT ${quote(uid(user))},${quote(date)}::date,n,${quote(owner)} FROM generate_series(1,${count}) n;`);
  const day = (user, date, reason = 'funded', diamonds = 4, items = ['mission-seal', 'mission-diamonds']) =>
    run(`INSERT INTO smarter_private.daily_v1_days VALUES(${quote(uid(user))},'missions',${quote(date)},${diamonds},${quote(reason)},${array(items)});`);
  const nativeRef = (user, date) => `challenge_claim:daily_v1_mission:${uid(user)}:${date}`;
  const seed = () => {
    run(`DROP TABLE IF EXISTS smarter_private.daily_v1_recovery_cases;
      TRUNCATE profiles,diamond_transactions,diamond_reward_catalog,diamond_reward_budgets,ca_diamond_engine_spend,
        training_user_achievements,smarter_private.daily_v1_answers,smarter_private.daily_v1_days,
        ca_diamond_adjustment_receipts,ca_mint_ledger,supabase_migrations.schema_migrations RESTART IDENTITY;
      INSERT INTO profiles(id,username) VALUES ${[1, 2, 3, 4, 101, 102, 103, 104, 105, 106, 107, 108, 201].map(n => `(${quote(uid(n))},'synthetic-${n}')`).join(',')};
      INSERT INTO training_user_achievements(user_id,achievement_id,achievement_key,progress,target,unlocked)
        VALUES ${[1, 2, 3, 4].map(n => `(${quote(uid(n))},'streak_30','streak_30',30,30,true)`).join(',')};`);
    for (const n of [1, 2, 3, 4]) insertWallet(n, 'achievement', 100, `achievement:streak_30:${uid(n)}`, '2026-12-08T02:00:00Z');
    for (const n of [101, 102, 103]) answer(n, '2026-12-06', 1);
    answer(104, '2026-12-07'); day(104, '2026-12-07');
    insertWallet(104, 'daily_v1_mission', 4, nativeRef(104, '2026-12-07'), '2026-12-08T01:08:44Z');
  };
  const installCases = () => run(`CREATE TABLE smarter_private.daily_v1_recovery_cases(
    case_id text PRIMARY KEY,user_id uuid,reward_date date,adjustment_id uuid UNIQUE,
    UNIQUE(user_id,reward_date));`);
  const staff = (user, adjustment = 301, { amount = 4, asset = 'diamonds', wallet = true, journal = true, settled = true } = {}) => {
    const ref = `diamond-adjustment:${uid(adjustment)}:mint:player`;
    run(`INSERT INTO smarter_private.daily_v1_recovery_cases VALUES('fixture-${user}',${quote(uid(user))},'2026-12-06',${quote(uid(adjustment))});
      INSERT INTO ca_diamond_adjustment_receipts VALUES(${quote(uid(adjustment))},'diamond_wallet',${quote(uid(user))},${amount},'2026-12-09T12:00:00Z',
        jsonb_build_object('asset',${quote(asset)},'direction','credit','status',${quote(settled ? 'settled' : 'proposed')},'ok',true,
          'amount',${amount},'target_kind','diamond_wallet','target_id',${quote(uid(user))}));`);
    if (wallet) {
      insertWallet(user, 'mint', amount, ref, '2026-12-09T12:00:00Z', 'admin', 'the_mint');
      run(`INSERT INTO ca_mint_ledger(op_id,asset,action,holder_type,holder_id,amount,diamond_tx_id)
        SELECT ${quote(ref)},'diamonds','mint','player',${quote(uid(user))},${amount},id FROM diamond_transactions WHERE reference_id=${quote(ref)};`);
    }
    if (journal) day(user, '2026-12-06', 'staff_correction');
  };

  try {
    const initArgs = ['-D', data, '-U', 'postgres', '--auth=trust', '--no-locale', '--encoding=UTF8'];
    if (process.env.PG17_SHAREDIR) initArgs.push('-L', process.env.PG17_SHAREDIR);
    execFileSync(initdb, initArgs, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    port = await reservePort();
    execFileSync(pgCtl, ['-D', data, '-l', join(scratch, 'postgres.log'), '-o',
      `-F -p ${port} -h 127.0.0.1 -c unix_socket_directories='' -c track_functions=all`, '-w', 'start'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    started = true;
    load(join(fixtures, 'schema.sql'));
    load(join(fixtures, 'native-classifiers.sql'));
    load(migration);
    seed();

    await t.test('forward plan preserves every result, caches exact native classifier inputs and avoids a full spend-journal rescan', () => {
      run(`INSERT INTO diamond_transactions(user_id,type,transaction_type,amount,reference_id,created_at,issuance_class,metadata)
        SELECT ${quote(uid(201))},'transfer','transfer',1,'volume-'||n,'2026-12-09T17:00:00Z','transferred',
          jsonb_build_object('is_vip',false,'unrelated_payload',repeat('x',180))
        FROM generate_series(1,100001) n;
        INSERT INTO ca_diamond_engine_spend(period,engine,user_id,amount,journal_id,at)
        SELECT '2026-12','fixture-engine',user_id,amount,id,created_at FROM diamond_transactions
        WHERE reference_id LIKE 'volume-%' ORDER BY id LIMIT 20000;
        ANALYZE diamond_transactions; ANALYZE ca_diamond_engine_spend;`);
      // The spend check must retain exact coverage when a receipt is outside
      // the bounded wallet sample. This one requires the primary-key fallback.
      insertWallet(201, 'training_reward', 7, 'outside-wallet-window', '2025-12-09T12:00:00Z');
      run(`INSERT INTO ca_diamond_engine_spend(period,engine,user_id,amount,journal_id,at)
        SELECT '2026-12','fixture-engine',user_id,amount,id,'2026-12-09T12:00:00Z'
        FROM diamond_transactions WHERE reference_id='outside-wallet-window'`);
      const originCalls = () => Number(run(`SELECT coalesce(sum(calls),0) FROM pg_stat_user_functions
        WHERE schemaname='public' AND funcname='fn_ca_diamond_journal_origin'`));
      const oldCalls = originCalls();
      const before = snapshot();
      assert.ok(originCalls() - oldCalls >= 100001, 'reproduces redundant per-receipt native evaluation');
      load(planMigration);
      const newCalls = originCalls();
      const after = snapshot();
      const actualCalls = originCalls() - newCalls;
      assert.equal(actualCalls, 1, '100,001 identical exact inputs invoke the native origin function once');
      assert.deepEqual(after, before, 'optimization cannot change accounting, cap, truncation or historical results');
      assert.equal(after.budgets.engines[0].spentDiamonds, 20007);
      assert.equal(check(after, 'budget_receipts').count, 0, 'out-of-window receipt remains checked');

      let firstQuery = run(`SELECT prosrc FROM pg_proc WHERE oid='smarter_private.reward_integrity_snapshot_at_v1(timestamptz,text[],text[])'::regprocedure`);
      firstQuery = firstQuery.slice(firstQuery.indexOf('WITH profile_sample AS MATERIALIZED'), firstQuery.indexOf('  -- Optional recovery'))
        .replace(' INTO v_result FROM', ' FROM');
      const replacements = {
        v_month_start: "'2026-12-01T06:00:00Z'::timestamptz", v_since: "'2026-11-09T18:00:00Z'::timestamptz",
        v_period: "'2026-12'::text", v_now: "'2026-12-09T18:00:00Z'::timestamptz",
      };
      for (const [name, value] of Object.entries(replacements)) firstQuery = firstQuery.replace(new RegExp(`\\b${name}\\b`, 'g'), value);
      const plan = JSON.parse(run(`EXPLAIN (FORMAT JSON) ${firstQuery}`))[0].Plan;
      const nodes = [];
      const visit = n => { nodes.push(n); n.Plans?.forEach(visit); };
      visit(plan);
      const spend = nodes.find(n => n['Subplan Name'] === 'CTE spend');
      assert.ok(spend, 'plan includes the native spend proof');
      const spendNodes = [];
      const visitSpend = n => { spendNodes.push(n); n.Plans?.forEach(visitSpend); };
      visitSpend(spend);
      assert.ok(spendNodes.some(n => n['Index Name'] === 'diamond_transactions_pkey'), 'uncached receipts use the native primary key');
      assert.ok(!spendNodes.some(n => n['Node Type'] === 'Seq Scan' && n['Relation Name'] === 'diamond_transactions'),
        'spend proof must not scan the entire wallet journal');
      assert.throws(() => load(planMigration), /installed reward integrity functions changed/, 'replay cannot overwrite an already changed body');
      seed();
    });

    await t.test('one consistent read-only snapshot preserves the baseline and admits no client DB writes', () => {
      const s = snapshot();
      assert.equal(s.integrity.historical.streakPaid, 4);
      assert.equal(s.integrity.historical.streakInconsistent, 0);
      assert.equal(s.integrity.historical.missionPaid, 1);
      assert.equal(s.integrity.historical.missionUnresolved, 3);
      assert.deepEqual(subtotal(s), { cases: 3, diamonds: 12 });
      assert.equal(check(s, 'historical_duplicates').count, 0);
      assert.equal(check(s, 'mission_pending').count, 0);
      assert.equal(s.integrity.historical.recoveryTableExists, false);
      assert.equal(s.integrity.historical.recoveryMigrationRegistered, false);
      assert.equal(normalizeFinancialIntegritySnapshot(s).integrity.status, 'attention');
      assert.equal(run('SELECT count(*) FROM diamond_transactions'), '5');
      assert.equal(run("SELECT provolatile::text || ':' || prosecdef::text FROM pg_proc WHERE oid='public.reward_integrity_snapshot_v1(text[],text[])'::regprocedure"), 's:true');
      for (const role of ['anon', 'authenticated']) {
        assert.throws(() => run(`SET ROLE ${role}; SELECT public.reward_integrity_snapshot_v1();`), /permission denied/);
      }
      assert.throws(() => run(`SET ROLE service_role; SELECT ${privateSnapshot()};`), /permission denied/);
      assert.equal(JSON.parse(run('SET ROLE service_role; SELECT public.reward_integrity_snapshot_v1();')).integrity.historical.missionCases, null);
      assert.throws(() => load(migration), /already exists/);
    });

    await t.test('missing private configuration and missing registry are unknown, never healthy zero cases', () => {
      seed();
      const s = snapshot(NOW, null);
      assert.equal(s.integrity.historical.missionCases, null);
      assert.equal(s.integrity.historical.streakPaid, null);
      assert.deepEqual(subtotal(s), { cases: null, diamonds: null });
      assert.equal(check(s, 'historical_streak').status, 'unknown');
      assert.equal(check(s, 'historical_missions').count, null);
      run('ALTER TABLE supabase_migrations.schema_migrations RENAME TO fixture_missing_registry');
      try {
        const absent = snapshot();
        assert.equal(absent.integrity.historical.recoveryMigrationRegistered, null);
        assert.equal(check(absent, 'recovery_installation').status, 'unknown');
      } finally { run('ALTER TABLE supabase_migrations.fixture_missing_registry RENAME TO schema_migrations'); }
      assert.throws(() => snapshot(NOW, { ...syntheticCohorts, p_mission_hashes: [] }), /invalid internal/);
    });

    await t.test('installation and case registration do not pay; an exact settled Mint receipt closes one case', () => {
      seed(); installCases();
      let s = snapshot();
      assert.equal(s.integrity.historical.recoveryInstalled, false);
      assert.equal(check(s, 'recovery_installation').status, 'attention');
      run("INSERT INTO supabase_migrations.schema_migrations VALUES('20261207235143')");
      run(`INSERT INTO smarter_private.daily_v1_recovery_cases VALUES('registered-only',${quote(uid(102))},'2026-12-06',NULL)`);
      s = snapshot();
      assert.equal(s.integrity.historical.recoveryInstalled, true);
      assert.deepEqual(subtotal(s), { cases: 3, diamonds: 12 });
      staff(101);
      s = snapshot();
      assert.equal(s.integrity.historical.missionPaid, 2);
      assert.equal(s.integrity.historical.missionUnresolved, 2);
      assert.deepEqual(subtotal(s), { cases: 2, diamonds: 8 });
      assert.equal(check(s, 'historical_mismatch').count, 0);
      assert.equal(check(s, 'mission_receipts').count, 0);
    });

    await t.test('proposals, wrong currency, wrong amounts and missing Mint wallet evidence never close cases', () => {
      for (const options of [{ settled: false }, { asset: 'chips' }, { amount: 5 }, { wallet: false }]) {
        seed(); installCases(); staff(101, 301, options);
        const s = snapshot();
        assert.equal(s.integrity.historical.missionPaid, 1, JSON.stringify(options));
        assert.equal(check(s, 'historical_mismatch').count, 1);
        assert.equal(s.integrity.outstandingEarned.reviewCases, 1);
        assert.equal(s.integrity.outstandingEarned.totalComplete, false);
        // Ambiguous payment evidence needs review, not another four-diamond debt.
        assert.deepEqual(subtotal(s), { cases: 2, diamonds: 8 });
      }
    });

    await t.test('duplicate credits and progress defects remain review cases without inflating unpaid currency', () => {
      seed();
      insertWallet(104, 'daily_v1_mission', 4, 'alternate-reference', '2026-12-08T01:09:00Z');
      let s = snapshot();
      assert.equal(check(s, 'historical_duplicates').count, 1);
      assert.equal(check(s, 'mission_receipts').status, 'attention');
      assert.deepEqual(subtotal(s), { cases: 3, diamonds: 12 });
      seed();
      run(`UPDATE smarter_private.daily_v1_days SET items=ARRAY['mission-diamonds'] WHERE user_id=${quote(uid(104))}`);
      s = snapshot();
      assert.equal(s.integrity.historical.missionPaid, 0);
      assert.equal(s.integrity.historical.missionUnresolved, 4);
      assert.equal(s.integrity.historical.missionUnpaid, 3);
      assert.equal(check(s, 'historical_mismatch').count, 1);
      seed(); installCases(); staff(101);
      insertWallet(101, 'daily_v1_mission', 4, nativeRef(101, '2026-12-06'), '2026-12-09T12:00:00Z');
      s = snapshot();
      assert.equal(check(s, 'historical_duplicates').count, 1);
      assert.equal(s.integrity.historical.missionPaid, 1);
      assert.deepEqual(subtotal(s), { cases: 2, diamonds: 8 });
    });

    await t.test('streak progress drift, wrong receipt amounts and duplicates are inconsistent', () => {
      seed();
      run(`UPDATE training_user_achievements SET progress=29 WHERE user_id=${quote(uid(1))}`);
      run(`UPDATE diamond_transactions SET amount=99 WHERE reference_id=${quote(`achievement:streak_30:${uid(2)}`)}`);
      insertWallet(3, 'achievement', 100, `achievement:streak_30:${uid(3)}`);
      const s = snapshot();
      assert.equal(s.integrity.historical.streakInconsistent, 3);
      assert.equal(check(s, 'historical_streak').status, 'attention');
    });

    await t.test('persisted native completion without a journal is visible; bridge answers and policy refusals are not new debt', () => {
      seed(); answer(105, '2026-12-08'); answer(106, '2026-12-08', 2, 'bridge');
      answer(107, '2026-12-08'); day(107, '2026-12-08', 'issuer_unavailable', 0, ['mission-seal']);
      answer(108, '2026-12-08'); day(108, '2026-12-08', 'monthly_cap', 0, ['mission-seal']);
      let s = snapshot();
      assert.equal(check(s, 'mission_pending').count, 2);
      assert.equal(s.integrity.missionPolicyRefusals, 1);
      assert.deepEqual(subtotal(s), { cases: 3, diamonds: 12 });
      insertWallet(107, 'daily_v1_mission', 4, nativeRef(107, '2026-12-08'), '2026-12-09T02:00:00Z');
      s = snapshot();
      assert.equal(check(s, 'mission_pending').count, 1);
      assert.equal(check(s, 'mission_receipts').count, 1);
    });

    await t.test('native classifications distinguish issuance, purchase, refund, transfer, custody, retirement and backfill', () => {
      seed();
      insertWallet(201, 'transfer', 1000, 'transfer-in', undefined, 'transferred');
      insertWallet(201, 'transfer', -1000, 'transfer-out', undefined, 'transferred');
      insertWallet(201, 'refund', 50, 'refund', undefined, 'refund');
      insertWallet(201, 'purchase', 200, 'purchase', undefined, 'purchased');
      insertWallet(201, 'training_reward', 10, 'reward', undefined, 'earned', null, { awarded: 10.0 });
      insertWallet(201, 'arena_withdraw', 30, 'custody-in', undefined, 'arena');
      insertWallet(201, 'arena_deposit', -30, 'custody-out', undefined, 'arena');
      insertWallet(201, 'mint', 20, 'mint', undefined, 'admin', 'the_mint');
      insertWallet(201, 'legacy', 9, 'backfill', undefined, 'earned', 'journal_backfill');
      insertWallet(201, 'store_purchase', -7, 'spend', undefined, 'spend');
      insertWallet(201, 'mystery', 11, 'unknown', undefined, 'unknown');
      const s = snapshot();
      assert.equal(s.flow.issued24h, 230);
      assert.equal(s.flow.purchased24h, 200);
      assert.equal(s.flow.rewardIssued24h, 10);
      assert.equal(s.flow.refundCredits24h, 50);
      assert.equal(s.flow.transferCredits24h, 1000);
      assert.equal(s.flow.credits24h, 1330);
      assert.equal(s.flow.debits24h, 1037);
      assert.equal(s.flow.redeemed24h, 7);
      assert.equal(s.flow.netFlow24h, 293);
      assert.equal(s.recirculation.transfers, 1030);
      assert.equal(check(s, 'classification').count, 1);
      assert.equal(check(s, 'receipt_amount').count, 0);
    });

    await t.test('retired Daily Pass wallet debits remain exact historical redemption and outflow evidence', () => {
      seed();
      insertWallet(201, 'vip_daily', -37, 'retired-daily-pass-receipt', '2026-12-08T12:00:00Z', 'spend');
      const s = snapshot();
      assert.equal(s.flow.debits30d, 37);
      assert.equal(s.flow.redeemed30d, 37);
      assert.equal(s.flow.redeemed24h, 0, 'historical receipt is outside the current 24-hour window');
      assert.equal(s.recirculation.leaked, 37);
      assert.equal(s.recirculation.unclassified, 0);
      assert.deepEqual(s.recirculation.byType, [{ type: 'vip_daily', bucket: 'leaked', diamonds: 37 }]);
      const normalized = normalizeFinancialIntegritySnapshot(s);
      assert.equal(normalized.flow.redeemed30dUsd, 0.37);
      assert.deepEqual(normalized.recirculation.byType,
        [{ type: 'vip_daily', bucket: 'leaked', diamonds: 37, usd: 0.37 }]);
    });

    await t.test('calendar caps use Central boundaries, capped catalog actions and receipt VIP evidence', () => {
      seed();
      // Nullable current profile decoration must not make the whole reader fail;
      // cap evidence comes from receipts, not this display-only current flag.
      run(`UPDATE profiles SET is_vip=true,vip_tier=NULL,vip_expires_at=NULL WHERE id=${quote(uid(201))}`);
      run("INSERT INTO diamond_reward_catalog VALUES('training_reward',true),('uncapped_reward',false)");
      insertWallet(201, 'training_reward', 3200, 'prior-month', '2026-12-01T05:59:59Z', 'earned', null, { is_vip: false });
      insertWallet(201, 'training_reward', 200, 'current-month', '2026-12-01T06:00:00Z', 'earned', null, { is_vip: false });
      insertWallet(201, 'uncapped_reward', 5000, 'uncapped', undefined, 'earned');
      let s = snapshot();
      let top = s.topEarners.find(row => row.userId === uid(201));
      assert.equal(top.cappedDiamonds, 200);
      assert.equal(top.periodDiamonds, 5200);
      assert.equal(top.capStatus, 'within');
      assert.equal(top.isVip, false);
      assert.equal(normalizeFinancialIntegritySnapshot(s).topEarners.find(row => row.userId === uid(201)).isVip, false);
      insertWallet(201, 'training_reward', 3200, 'vip-award', undefined, 'earned', null, { is_vip: true });
      s = snapshot(); top = s.topEarners.find(row => row.userId === uid(201));
      assert.equal(top.monthlyCap, 4500);
      assert.equal(top.capStatus, 'within');
      run(`UPDATE diamond_transactions SET metadata='{}' WHERE reference_id='vip-award'`);
      s = snapshot();
      assert.equal(check(s, 'monthly_caps').status, 'unknown');
      insertWallet(201, 'training_reward', 1200, 'exceeds-any-tier', undefined, 'earned', null, { is_vip: false });
      s = snapshot();
      assert.equal(check(s, 'monthly_caps').status, 'attention');
    });

    await t.test('engine budgets read immutable spend links as forecasts; stale cached spend cannot stop rewards', () => {
      seed(); insertWallet(201, 'training_reward', 10, 'engine-receipt');
      run(`INSERT INTO diamond_reward_budgets VALUES('2026-12','training',5,99999);
        INSERT INTO ca_diamond_engine_spend(period,engine,user_id,amount,journal_id,at)
        SELECT '2026-12','training',user_id,amount,id,created_at FROM diamond_transactions WHERE reference_id='engine-receipt'`);
      let s = snapshot();
      assert.equal(s.budgets.mode, 'forecast');
      assert.deepEqual(s.budgets.engines[0], { engine: 'training', budgetDiamonds: 5, spentDiamonds: 10,
        remainingDiamonds: -5, percentUsed: 200, planStatus: 'above_plan' });
      assert.equal(check(s, 'budget_receipts').count, 0);
      run('UPDATE ca_diamond_engine_spend SET amount=11');
      s = snapshot();
      assert.equal(check(s, 'budget_receipts').count, 1);
    });

    await t.test('bounded reads report truncation and never manufacture a verified state', () => {
      seed();
      run(`INSERT INTO diamond_transactions(user_id,type,transaction_type,amount,reference_id,created_at,issuance_class)
        SELECT ${quote(uid(201))},'transfer','transfer',1,'volume-'||n,'2026-12-09T17:00:00Z','transferred'
        FROM generate_series(1,100001) n; ANALYZE diamond_transactions;`);
      const s = snapshot();
      assert.equal(s.flow.ledgerRows, 100001);
      assert.equal(s.flow.truncated, true);
      assert.equal(check(s, 'coverage').status, 'unknown');
      assert.notEqual(normalizeFinancialIntegritySnapshot(s).integrity.status, 'verified');
    });
  } finally {
    if (started) execFileSync(pgCtl, ['-D', data, '-m', 'immediate', '-w', 'stop'], { env, stdio: 'ignore' });
    rmSync(scratch, { recursive: true, force: true });
  }
});
