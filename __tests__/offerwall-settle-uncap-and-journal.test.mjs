import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import test from 'node:test';

import {
  DEFAULT_SCREENOUT_CONSOLATION_CAP,
  readDailyCap,
  readScreenoutConsolationCap,
} from '../src/lib/offerwall/money.mjs';
import {
  createMemoryLedger,
  settleWithDatabase,
} from '../src/lib/offerwall/settle.mjs';
import {
  SETTLEMENT_ALERT_NAME,
  SETTLEMENT_ALERT_SOURCE,
  reportSettlement,
} from '../src/lib/offerwall/settlementAlert.mjs';
import { ALERT_TASK_ID, withDestination } from '../src/lib/operationalAlerts.mjs';
import {
  recordOfferwallActivity as recordActivitySimple,
  recordOfferwallClickOrStart,
} from '../src/lib/offerwall/activity.mjs';
import {
  recordOfferwallActivity as recordQualityActivity,
} from '../src/lib/offerwall/qualityActivity.mjs';
import {
  settlePendingSurveyReferrals,
  settleSurveyReferralChips,
} from '../src/lib/playerSurvey/referralChips.mjs';
import {
  KINGS_CLUB_UUID,
  REFERRAL_CHIP_AMOUNT,
} from '../src/lib/playerSurvey/constants.mjs';
import { postgresEnv } from './helpers/postgres-scratch.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ACTIVITY_MIGRATION_REL = 'supabase/migrations/20261223143500_offerwall_activity_listed_diamonds_and_missing_claim.sql';
const SETTLE_MIGRATION_REL = 'supabase/migrations/20261223143501_offerwall_settle_journal_first_uncap_and_screenout_lookup.sql';
const LABEL_MIGRATION_REL = 'supabase/migrations/20261224200749_offerwall_settle_names_a_payout_below_one_diamond.sql';
const PRE_MIGRATION_REL = 'supabase/migrations/20261223012501_offerwall_screenout_consolation.sql';
const USER_A = '8cc877ee-af19-488d-b28d-216fb866b996';
const USER_B = '11111111-2222-4333-8444-555555555555';
const USER_C = '22222222-3333-4444-8555-666666666666';

function findPgTool(name) {
  const candidates = [
    process.env.PG17_BINDIR && join(process.env.PG17_BINDIR, name),
    join('/opt/homebrew/opt/postgresql@17/bin', name),
    join('/usr/lib/postgresql/17/bin', name),
    join('/opt/homebrew/bin', name),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || null;
}

async function freePort() {
  const server = net.createServer();
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

function extractCreateFunction(sql) {
  const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.fn_offerwall_settle');
  const end = sql.indexOf('$fn$;', start);
  assert.ok(start >= 0 && end > start, 'fn_offerwall_settle definition must exist in predecessor SQL');
  return sql.slice(start, end + '$fn$;'.length);
}

const LIVE_DIAMOND_GUARD_SQL = `
CREATE OR REPLACE FUNCTION public.fn_ca_audit_diamond_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_old bigint; v_new bigint := COALESCE(NEW.diamonds, 0); v_delta bigint;
  v_stack text; v_writer text; v_path text; v_journaled boolean := false;
  v_cert boolean; v_fixture boolean; v_sanctioned boolean; v_refuse boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.diamonds IS NOT DISTINCT FROM OLD.diamonds THEN RETURN NEW; END IF;
    v_old := COALESCE(OLD.diamonds, 0);
  ELSE
    IF v_new = 0 THEN RETURN NEW; END IF;
    v_old := 0;
  END IF;
  v_delta := v_new - v_old;

  BEGIN
    GET DIAGNOSTICS v_stack = PG_CONTEXT;
    SELECT (regexp_match(t.ln, 'function (?:public\\.)?([A-Za-z0-9_]+)\\('))[1] INTO v_writer
      FROM regexp_split_to_table(COALESCE(v_stack, ''), E'\\n') WITH ORDINALITY AS t(ln, ord)
     WHERE t.ln ~ 'function (?:public\\.)?[A-Za-z0-9_]+\\('
       AND (regexp_match(t.ln, 'function (?:public\\.)?([A-Za-z0-9_]+)\\('))[1] <> 'fn_ca_audit_diamond_change'
     ORDER BY t.ord LIMIT 1;

    v_path := NULLIF(btrim(COALESCE(current_setting('app.money_path', true), '')), '');
    v_journaled := EXISTS (SELECT 1 FROM public.diamond_transactions dt
                            WHERE dt.user_id = NEW.id AND dt.created_at >= now() - interval '2 seconds');
    v_cert    := public.fn_ca_is_cert_account(NEW.id);
    v_fixture := public.fn_ca_is_fixture_account(NEW.id);

    -- DR6. Every writer here journals in the same transaction; most of them AFTER the balance
    -- write, which is why v_journaled is false at trigger time for a correct credit (2026-09-07
    -- review D4-D6). Gate by name, and by prefix for the daily-challenge family whose body name
    -- has drifted twice.
    v_sanctioned :=
         COALESCE(v_writer, '') IN ('add_diamonds_to_balance', 'deduct_diamonds', 'fn_ca_mint', 'fn_ca_burn',
                                    'send_wallet_diamond_transfer', 'send_stream_gift', 'handle_new_user',
                                    'fn_ca_diamond_born_with_balance', 'award_diamonds_v2',
                                    'fn_purchase_time_banks_v2', 'reconcile_diamond_purchase_refund',
                                    'fn_diamond_purchase_refund', 'fn_ca_journal_profile_deletion')
      OR COALESCE(v_writer, '') LIKE 'claim_daily_challenge%'
      OR COALESCE(v_path, '') IN ('add_diamonds_to_balance', 'deduct_diamonds', 'fn_ca_mint', 'fn_ca_burn',
                                  'send_wallet_diamond_transfer', 'send_stream_gift',
                                  'claim_daily_challenge', 'claim_daily_challenges');

    INSERT INTO public.ca_diamond_balance_audit
      (user_id, old_diamonds, new_diamonds, delta, is_cert, db_role, app_name, journaled, writer, money_path)
    VALUES (NEW.id, v_old, v_new, v_delta, v_cert, current_user,
            COALESCE(current_setting('application_name', true), ''), v_journaled, v_writer, v_path);

    IF v_delta <> 0 AND NOT v_journaled AND NOT v_sanctioned THEN
      -- DR6 (DIAMOND-RULINGS 17): once flipped, an unsanctioned balance write on a player
      -- account is refused; fixtures are never refused, only filed at info.
      v_refuse := NOT v_fixture
                  AND public.fn_ca_diamond_rule_mode('DR6:balance_changed_without_journal') = 'refuse';
      PERFORM public.fn_ca_diamond_incident(
        CASE WHEN v_fixture THEN 'DR6:fixture_harness_unjournaled' ELSE 'DR6:balance_changed_without_journal' END,
        CASE WHEN v_fixture THEN 'info' ELSE 'warning' END,
        NEW.id, v_delta, COALESCE(v_writer, v_path, '(no function frame)'),
        jsonb_build_object('money_path', v_path, 'is_cert', v_cert, 'is_fixture', v_fixture, 'tg_op', TG_OP,
                           'writer', v_writer, 'old_diamonds', v_old, 'new_diamonds', v_new,
                           'db_role', current_user,
                           'app_name', COALESCE(current_setting('application_name', true), ''),
                           'journaled_at_trigger_time', v_journaled, 'sanctioned_money_path', v_sanctioned));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      INSERT INTO public.ca_ledger_write_failures (user_id, delta, sqlstate, message)
      VALUES (NEW.id, v_delta, SQLSTATE, 'diamond audit insert failed: ' || SQLERRM);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END;
  IF v_refuse THEN
    RAISE EXCEPTION 'DR6: profiles.diamonds may only change through a sanctioned money path (writer %, delta %)',
      COALESCE(v_writer, v_path, '(no function frame)'), v_delta
      USING ERRCODE = 'P0406', HINT = 'Use add_diamonds_to_balance, deduct_diamonds, fn_ca_mint or fn_ca_burn.';
  END IF;
  RETURN NEW;
END;
$function$;
`;

test('readDailyCap defaults to null (unlimited) while out-of-pocket consolation defaults to 500/day', () => {
  assert.equal(readDailyCap({}), null);
  assert.equal(readDailyCap({ OFFERWALL_DAILY_DIAMOND_CAP: '' }), null);
  assert.equal(readDailyCap({ OFFERWALL_DAILY_DIAMOND_CAP: '0' }), null);
  assert.equal(readDailyCap({ OFFERWALL_DAILY_DIAMOND_CAP: '-50' }), null);
  assert.equal(readDailyCap({ OFFERWALL_DAILY_DIAMOND_CAP: '25000' }), 25000);

  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
  assert.equal(readScreenoutConsolationCap({}), 500);
  assert.equal(readScreenoutConsolationCap({ OFFERWALL_SCREENOUT_CONSOLATION_DAILY_CAP: '300' }), 300);
  assert.equal(readScreenoutConsolationCap({ OFFERWALL_SCREENOUT_CONSOLATION_DAILY_CAP: '0' }), 0);
});

test('migration SQL pins installed md5, journals before every balance write, and includes Tier 3 rollback', () => {
  const activitySql = readFileSync(join(ROOT, ACTIVITY_MIGRATION_REL), 'utf8');
  const sql = readFileSync(join(ROOT, SETTLE_MIGRATION_REL), 'utf8');
  assert.doesNotMatch(activitySql, /profiles/i);
  assert.match(activitySql, /ADD COLUMN IF NOT EXISTS listed_diamonds integer/);
  assert.match(activitySql, /'missing_claim'::text/);
  assert.match(sql, /f5dd25a2411cb89ecf6395cdfc28aec6/);
  assert.match(sql, /SET search_path = public, extensions/);
  assert.doesNotMatch(sql, /ALTER\s+TABLE/i);
  assert.match(sql, /ROLLBACK/);

  const fnStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.fn_offerwall_settle');
  const fnEnd = sql.indexOf('$fn$;', fnStart);
  const fnBody = sql.slice(fnStart, fnEnd);
  const parts = fnBody.split(/UPDATE\s+public\.profiles/i);
  assert.equal(parts.length, 4, 'fn_offerwall_settle must contain exactly 3 UPDATE public.profiles branches');
  for (let i = 0; i < 3; i += 1) {
    assert.match(parts[i], /INSERT\s+INTO\s+public\.diamond_transactions/i, `branch ${i + 1} must journal before updating profiles`);
  }
  assert.doesNotMatch(parts[3], /INSERT\s+INTO\s+public\.diamond_transactions/i);
});

test('memory ledger settles uncapped 130,080-Diamond credits, caps $0-revenue screen-out consolations at 500/day, leaves partner-paid screen-outs uncapped, and looks up listed_diamonds', async () => {
  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER_A]);

  // 130,080-Diamond multi-milestone game completion pays 100% when dailyCap is null.
  const mega = await ledger.settle({
    provider: 'offery',
    transactionId: 'mega-130080',
    userId: USER_A,
    kind: 'credit',
    diamonds: 130080,
    payoutUsd: 1300.80,
    day: '2026-12-23',
    dailyCap: null,
    knownUsers,
  });
  assert.equal(mega.ok, true);
  assert.equal(mega.status, 'credited');
  assert.equal(mega.diamonds, 130080);
  assert.equal(ledger.balances.get(USER_A), 130080);

  // Start recorded with listedDiamonds=600 -> payout=0 screen-out falls back to 50% = 300.
  ledger.recordStart({
    userId: USER_A,
    provider: 'bitlabs',
    offerId: 'sv-600',
    listedDiamonds: 600,
    category: 'surveys',
    claimedMinutes: 10,
    title: 'High Value Survey',
  });
  const so1 = await ledger.settle({
    provider: 'bitlabs',
    transactionId: 'so-fallback-1',
    userId: USER_A,
    kind: 'screenout',
    diamonds: 0,
    payoutUsd: 0,
    raw: { query: { offer_id: 'sv-600' } },
    day: '2026-12-23',
    dailyCap: null,
    knownUsers,
  });
  assert.equal(so1.diamonds, 300);
  assert.equal(so1.consolation, 300);

  // Catalog fallback when player has no start row: 500 listed -> 250 want, clamped to remaining 200 of 500/day consolation cap!
  ledger.catalogOffers.set('offerwallgg:cat-500', { payoutDiamonds: 500 });
  const so2 = await ledger.settle({
    provider: 'offerwallgg',
    transactionId: 'so-fallback-2',
    userId: USER_A,
    kind: 'screenout',
    diamonds: 0,
    payoutUsd: 0,
    raw: { query: { offerId: 'cat-500' } },
    day: '2026-12-23',
    dailyCap: null,
    knownUsers,
  });
  assert.equal(so2.diamonds, 200);
  assert.equal(so2.consolation, 200);

  // 3rd $0-revenue screen-out on the same day hits the 500/day consolation cap -> 0 Diamonds.
  const so3 = await ledger.settle({
    provider: 'offerwallgg',
    transactionId: 'so-fallback-3',
    userId: USER_A,
    kind: 'screenout',
    diamonds: 0,
    payoutUsd: 0,
    listedDiamonds: 400,
    day: '2026-12-23',
    dailyCap: null,
    knownUsers,
  });
  assert.equal(so3.diamonds, 0);

  // Partner-paid screen-out on the same day STILL pays full partner-paid Diamonds uncapped!
  const soPaid = await ledger.settle({
    provider: 'rapidoreach',
    transactionId: 'so-partner-paid',
    userId: USER_A,
    kind: 'screenout',
    diamonds: 45,
    payoutUsd: 0.45,
    listedDiamonds: 400,
    day: '2026-12-23',
    dailyCap: null,
    knownUsers,
  });
  assert.equal(soPaid.diamonds, 45);
  assert.equal(soPaid.consolation, 0);
  assert.equal(soPaid.provider_diamonds, 45);
  assert.equal(ledger.balances.get(USER_A), 130080 + 300 + 200 + 45);
});

test('settleWithDatabase passes null p_daily_cap, 500 consolationDailyCap, and resolves listedDiamonds fallback', async () => {
  const rpcCalls = [];
  const supabase = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        gt() { return this; },
        order() { return this; },
        limit() { return this; },
        async maybeSingle() {
          if (table === 'offerwall_user_activity') return { data: null, error: null };
          if (table === 'micro_task_offers') return { data: { payout_diamonds: 160 }, error: null };
          return { data: null, error: null };
        },
      };
    },
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      return { data: { ok: true, status: 'screened_out', diamonds: 80 }, error: null };
    },
  };

  const res = await settleWithDatabase(supabase, {
    provider: 'bitlabs',
    transactionId: 'tx-db-so',
    userId: USER_A,
    kind: 'screenout',
    diamonds: 0,
    payoutUsd: 0,
    raw: { query: { survey_id: 'sv-160' } },
  }, {});

  assert.equal(res.ok, true);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].fn, 'fn_offerwall_settle');
  assert.equal(rpcCalls[0].args.p_daily_cap, null);
  assert.equal(rpcCalls[0].args.p_raw.consolationDailyCap, 500);
  assert.equal(rpcCalls[0].args.p_raw.listedDiamonds, 160);
  assert.equal(rpcCalls[0].args.p_raw.offerId, 'sv-160');
});

test('OfferwallSettlementRefused operational alert fires on db_error and resolves on settled retry', async () => {
  const event = { provider: 'offerwallgg', transactionId: 'tx-alert-1', kind: 'credit', userId: USER_A, diamonds: 10 };
  const recorded = [];
  const first = await reportSettlement(
    event,
    { ok: false, status: 'db_error', error: 'DR6: refused' },
    { record: async (items) => { recorded.push(...items); }, openIds: async () => [] },
  );
  assert.equal(first, 'firing');
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].source, SETTLEMENT_ALERT_SOURCE);
  assert.equal(recorded[0].alertname, SETTLEMENT_ALERT_NAME);
  assert.equal(recorded[0].severity, 'critical');
  assert.equal(withDestination(recorded[0].payload).target_task_id, ALERT_TASK_ID);

  const resolvedBatch = [];
  const second = await reportSettlement(
    event,
    { ok: true, status: 'credited', diamonds: 10 },
    { record: async (items) => { resolvedBatch.push(...items); }, openIds: async () => [42] },
  );
  assert.equal(second, 'resolved');
  assert.equal(resolvedBatch[0].status, 'resolved');
  assert.deepEqual(resolvedBatch[0].payload.resolves_event_ids, [42]);

  const routeSource = readFileSync(join(ROOT, 'pages/api/offerwall/[provider].js'), 'utf8');
  const producers = JSON.parse(readFileSync(join(ROOT, 'docs/reliability-controller/worldhub-alert-producers.json'), 'utf8'));
  assert.ok(producers.sources[SETTLEMENT_ALERT_SOURCE]);
  assert.equal(producers.sources[SETTLEMENT_ALERT_SOURCE].kind, 'twin-event');
  assert.ok(routeSource.indexOf('await reportSettlement(') > routeSource.indexOf('await settleWithDatabase('));
});

test('unified start and activity recorders persist category, claimed_minutes, listed_diamonds, title, repeatable, and missing_claim', async () => {
  const inserted = [];
  const mockDb = {
    from(table) {
      assert.equal(table, 'offerwall_user_activity');
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        limit() { return this; },
        async maybeSingle() { return { data: null, error: null }; },
        async insert(payload) {
          inserted.push(payload);
          return { error: null };
        },
      };
    },
  };

  const r1 = await recordQualityActivity(mockDb, {
    userId: USER_A,
    provider: 'offery',
    offerId: 'game-99',
    event: 'start',
    title: 'Monopoly Milestones',
    category: 'games',
    claimedMinutes: 25,
    payoutDiamonds: 14500,
    repeatable: false,
  });
  const r2 = await recordOfferwallClickOrStart(mockDb, {
    userId: USER_A,
    provider: 'bitlabs',
    offerId: 'sv-77',
    event: 'start',
    title: 'Poker Habits Survey',
    category: 'surveys',
    claimedMinutes: 8,
    listedDiamonds: 240,
    repeatable: true,
  });
  const r3 = await recordActivitySimple(mockDb, {
    userId: USER_A,
    provider: 'offery',
    offerId: 'game-99',
    event: 'missing_claim',
    title: 'Missing Claim Ticket',
    listedDiamonds: 14500,
  });

  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, true);
  assert.equal(inserted.length, 3);

  assert.equal(inserted[0].category, 'games');
  assert.equal(inserted[0].claimed_minutes, 25);
  assert.equal(inserted[0].listed_diamonds, 14500);
  assert.equal(inserted[0].title, 'Monopoly Milestones');
  assert.equal(inserted[0].repeatable, false);

  assert.equal(inserted[1].category, 'surveys');
  assert.equal(inserted[1].claimed_minutes, 8);
  assert.equal(inserted[1].listed_diamonds, 240);
  assert.equal(inserted[1].title, 'Poker Habits Survey');
  assert.equal(inserted[1].repeatable, true);

  assert.equal(inserted[2].event, 'missing_claim');
  assert.equal(inserted[2].listed_diamonds, 14500);

  const startRoute = readFileSync(join(ROOT, 'pages/api/offerwall/start.js'), 'utf8');
  const activityRoute = readFileSync(join(ROOT, 'pages/api/offerwall/activity.js'), 'utf8');
  for (const src of [startRoute, activityRoute]) {
    assert.match(src, /listedDiamonds/);
    assert.match(src, /claimedMinutes/);
    assert.match(src, /category/);
  }
});

test('pages/api/offerwall/walls.js never builds third-party wallUrl iframes and marks hostedWallsDisabled', () => {
  const wallsSource = readFileSync(join(ROOT, 'pages/api/offerwall/walls.js'), 'utf8');
  assert.doesNotMatch(wallsSource, /buildWallUrl/);
  assert.doesNotMatch(wallsSource, /\bwallUrl\b/);
  assert.match(wallsSource, /hostedWallsDisabled:\s*true/);
});

test('settlePendingSurveyReferrals settles eligible 10-Chip survey referrals idempotently and verify-otp hooks settleSurveyReferralChips', async () => {
  const awards = [];
  const rpcCalls = [];

  const surveys = [{ user_id: USER_A, rewarded_at: '2026-12-23T01:00:00Z', quality_passed: true }];
  const referrals = [
    { referrer_id: USER_A, referee_id: USER_B, status: 'completed' },
    { referrer_id: USER_A, referee_id: USER_C, status: 'pending' },
  ];
  const profiles = [
    { id: USER_A, email: 'referrer@example.com', phone: '+13125550101', phone_verified: true, email_verified: true },
    { id: USER_B, email: 'referee-b@example.com', phone: '+13125550102', phone_verified: true, email_verified: true },
    { id: USER_C, email: 'referee-c@example.com', phone: '+13125550103', phone_verified: false, email_verified: true },
  ];
  const members = [
    { club_id: KINGS_CLUB_UUID, user_id: USER_B, status: 'active', is_active: true },
  ];

  function createQuery(table) {
    const filters = [];
    const builder = {
      select() { return builder; },
      not(col, op, val) {
        filters.push((row) => (op === 'is' && val === null ? row[col] !== null && row[col] !== undefined : true));
        return builder;
      },
      eq(col, val) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      in(col, vals) {
        const set = new Set(vals);
        filters.push((row) => set.has(row[col]));
        return builder;
      },
      order() { return builder; },
      limit() { return builder; },
      async insert(payload) {
        if (table === 'player_survey_referral_chip_awards') {
          if (awards.some((a) => a.referee_id === payload.referee_id)) {
            return { error: { code: '23505', message: 'duplicate' } };
          }
          awards.push(payload);
        }
        return { error: null };
      },
      async maybeSingle() {
        const rows = runRows();
        return { data: rows[0] || null, error: null };
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve({ data: runRows(), error: null }).then(onFulfilled, onRejected);
      },
    };
    function runRows() {
      let source = [];
      if (table === 'player_profile_survey') source = surveys;
      else if (table === 'referrals') source = referrals;
      else if (table === 'profiles') source = profiles;
      else if (table === 'club_members') source = members;
      else if (table === 'club_invite_attributions') source = [];
      else if (table === 'player_survey_referral_chip_awards') source = awards;
      return source.filter((row) => filters.every((fn) => fn(row)));
    }
    return builder;
  }

  const db = {
    from: (table) => createQuery(table),
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      return { data: { success: true }, error: null };
    },
  };

  const firstRun = await settlePendingSurveyReferrals(db, { limit: 50 });
  assert.equal(firstRun.ok, true);
  assert.equal(firstRun.checked, 2);
  assert.equal(firstRun.paid, 1);
  assert.equal(awards.length, 1);
  assert.equal(awards[0].referee_id, USER_B);
  assert.equal(awards[0].referrer_id, USER_A);
  assert.equal(awards[0].chips, REFERRAL_CHIP_AMOUNT);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].fn, 'fn_promo_disburse');
  assert.equal(rpcCalls[0].args.p_amount, 10);

  // Re-running skips already-awarded USER_B and leaves unverified USER_C unpaid.
  const secondRun = await settlePendingSurveyReferrals(db, { limit: 50 });
  assert.equal(secondRun.ok, true);
  assert.equal(secondRun.checked, 1);
  assert.equal(secondRun.paid, 0);
  assert.equal(rpcCalls.length, 1);

  // Direct call on already-paid USER_B returns already_paid.
  const direct = await settleSurveyReferralChips(db, USER_B);
  assert.equal(direct.reason, 'already_paid');

  const verifyOtpSource = readFileSync(join(ROOT, 'pages/api/sms/verify-otp.js'), 'utf8');
  assert.match(verifyOtpSource, /settleSurveyReferralChips\(supabase,\s*authedUserId\)/);
});

test('PostgreSQL 17 integration: fn_offerwall_settle passes DR6, pays 130,080 uncapped, enforces 500/day $0 consolation cap, and looks up listed_diamonds', { timeout: 120000 }, async (t) => {
  const initdb = findPgTool('initdb');
  const pgCtl = findPgTool('pg_ctl');
  const psqlBin = findPgTool('psql');
  if (!initdb || !pgCtl || !psqlBin) {
    t.skip('PostgreSQL 17 binaries not available in this environment');
    return;
  }

  const baseTmp = process.env.TMPDIR || process.env.RUNNER_TEMP;
  assert.ok(baseTmp && existsSync(baseTmp), 'TMPDIR must point to an existing writable directory');
  const dir = mkdtempSync(join(baseTmp, 'offerwall-pg17-'));
  const port = await freePort();
  const env = postgresEnv();

  execFileSync(initdb, ['-D', join(dir, 'data'), '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { env, stdio: 'pipe' });
  // TCP-only (-c unix_socket_directories='') so long SSD2 TMPDIR paths never hit macOS 104-byte sun_path limit.
  execFileSync(pgCtl, ['-D', join(dir, 'data'), '-w', '-o', `-p ${port} -h 127.0.0.1 -c unix_socket_directories=''`, '-l', join(dir, 'pg.log'), 'start'], { env, stdio: 'pipe' });
  t.after(() => {
    try {
      execFileSync(pgCtl, ['-D', join(dir, 'data'), '-m', 'immediate', 'stop'], { env, stdio: 'pipe' });
    } catch { /* ignore shutdown errors */ }
    rmSync(dir, { recursive: true, force: true });
  });

  const psql = (input) => execFileSync(
    psqlBin,
    ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres'],
    { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();

  const preFnSql = extractCreateFunction(readFileSync(join(ROOT, PRE_MIGRATION_REL), 'utf8'));
  const activityMigrationSql = readFileSync(join(ROOT, ACTIVITY_MIGRATION_REL), 'utf8');
  const migrationSql = readFileSync(join(ROOT, SETTLE_MIGRATION_REL), 'utf8');

  psql(`
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN;
    CREATE TABLE public.profiles(
      id uuid PRIMARY KEY,
      diamonds bigint,
      diamond_balance bigint,
      updated_at timestamptz
    );
    CREATE TABLE public.diamond_transactions(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      amount bigint NOT NULL,
      type text NOT NULL,
      transaction_type text,
      description text,
      balance_after bigint,
      reference_id text UNIQUE,
      metadata jsonb,
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE public.offerwall_ledger(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      provider text NOT NULL,
      transaction_id text NOT NULL,
      reference_id text,
      user_id uuid,
      kind text NOT NULL,
      status text NOT NULL,
      payout_usd numeric NOT NULL DEFAULT 0,
      diamonds integer NOT NULL DEFAULT 0,
      unrecovered_diamonds integer NOT NULL DEFAULT 0,
      fraud_flags jsonb NOT NULL DEFAULT '[]',
      raw_payload jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(provider, transaction_id, kind)
    );
    CREATE TABLE public.offerwall_user_activity(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      provider text NOT NULL,
      offer_id text NOT NULL,
      event text NOT NULL,
      transaction_id text,
      diamonds integer NOT NULL DEFAULT 0,
      title text,
      repeatable boolean NOT NULL DEFAULT false,
      category text,
      duration_seconds integer,
      claimed_minutes numeric(8,2),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT offerwall_user_activity_event_check CHECK (
        event = ANY (ARRAY['start','click','credit','completion','reversal','screened_out','payout'])
      )
    );
    CREATE TABLE public.micro_task_offers(
      id text PRIMARY KEY,
      provider text NOT NULL,
      offer_id text NOT NULL,
      payout_diamonds integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.ca_diamond_balance_audit(
      user_id uuid,
      old_diamonds bigint,
      new_diamonds bigint,
      delta bigint,
      is_cert boolean,
      db_role text,
      app_name text,
      journaled boolean,
      writer text,
      money_path text
    );
    CREATE TABLE public.ca_ledger_write_failures(
      user_id uuid,
      delta numeric,
      sqlstate text,
      message text
    );
    CREATE FUNCTION public.fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
    CREATE FUNCTION public.fn_ca_is_fixture_account(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
    CREATE FUNCTION public.fn_ca_diamond_rule_mode(text) RETURNS text LANGUAGE sql AS $$SELECT 'refuse'$$;
    CREATE FUNCTION public.fn_ca_diamond_incident(text, text, uuid, numeric, text, jsonb) RETURNS void LANGUAGE sql AS '';
    ${LIVE_DIAMOND_GUARD_SQL}
    ${preFnSql}
    CREATE TRIGGER zz_ca_audit_diamond_change
      AFTER INSERT OR UPDATE OF diamonds ON public.profiles
      FOR EACH ROW EXECUTE FUNCTION public.fn_ca_audit_diamond_change();
    INSERT INTO public.diamond_transactions(user_id, amount, type, reference_id, created_at)
      VALUES ('${USER_A}', 100, 'seed', 'seed', now() - interval '1 day');
    ALTER TABLE public.profiles DISABLE TRIGGER USER;
    INSERT INTO public.profiles VALUES ('${USER_A}', 100, 100, now());
    ALTER TABLE public.profiles ENABLE TRIGGER USER;
  `);

  // Verify exact production MD5s of both the DR6 guard and pre-migration fn_offerwall_settle.
  assert.equal(psql(`SELECT md5(pg_get_functiondef('public.fn_ca_audit_diamond_change()'::regprocedure))`), '110b59c2fe7da5d6836c4a8b9b38d095');
  assert.equal(psql(`SELECT md5(pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure))`), 'f5dd25a2411cb89ecf6395cdfc28aec6');

  const settle = (provider, tx, kind, diamonds, { ref = tx, payoutUsd = 0.1, cap = null, raw = {} } = {}) => JSON.parse(
    psql(`SELECT public.fn_offerwall_settle('${provider}','${tx}','${ref}','${USER_A}','${kind}',${diamonds},${payoutUsd},${cap === null ? 'NULL' : cap},'[]'::jsonb,'${JSON.stringify(raw)}'::jsonb);`),
  );

  // Pre-migration settlement fails with DR6 P0406 refusal!
  assert.throws(
    () => settle('offerwallgg', 'tx-refused-10', 'credit', 10, { cap: 5000 }),
    /DR6: profiles\.diamonds may only change through a sanctioned money path \(writer fn_offerwall_settle, delta 10\)/,
  );
  assert.equal(psql('SELECT count(*) FROM public.offerwall_ledger'), '0');

  // Apply activity DDL first, then settle function migration; second apply of settle is refused by MD5 pin!
  psql(activityMigrationSql);
  psql(migrationSql);
  assert.throws(() => psql(migrationSql), /changed since it was read/);

  // 1. Retried 10-Diamond credit and uncapped 130,080-Diamond multi-milestone completion both settle!
  assert.deepEqual(settle('offerwallgg', 'tx-refused-10', 'credit', 10), { ok: true, status: 'credited', diamonds: 10 });
  assert.equal(settle('offerwallgg', 'tx-refused-10', 'credit', 10).status, 'duplicate');
  assert.deepEqual(settle('offery', 'tx-mega-130080', 'credit', 130080, { payoutUsd: 1300.80 }), { ok: true, status: 'credited', diamonds: 130080 });

  // 2. Screen-out listed_diamonds fallback from offerwall_user_activity (listed_diamonds = 600 -> 300 consolation).
  psql(`
    INSERT INTO public.offerwall_user_activity (user_id, provider, offer_id, event, listed_diamonds, category, claimed_minutes, title)
    VALUES ('${USER_A}', 'bitlabs', 'sv-act-600', 'start', 600, 'surveys', 10, 'Started Survey');
    INSERT INTO public.micro_task_offers (id, provider, offer_id, payout_diamonds)
    VALUES ('offerwallgg:cat-500', 'offerwallgg', 'cat-500', 500);
  `);

  const soAct = settle('bitlabs', 'tx-so-act', 'screenout', 0, {
    payoutUsd: 0,
    raw: { query: { survey_id: 'sv-act-600' } },
  });
  assert.equal(soAct.diamonds, 300);
  assert.equal(soAct.consolation, 300);

  // 3. Screen-out fallback from micro_task_offers (500 listed -> 250 want, clamped to remaining 200 of 500/day out-of-pocket cap!).
  const soCat = settle('offerwallgg', 'tx-so-cat', 'screenout', 0, {
    payoutUsd: 0,
    raw: { query: { offerId: 'cat-500' } },
  });
  assert.equal(soCat.diamonds, 200);
  assert.equal(soCat.consolation, 200);

  // 4. Another $0-revenue screen-out today receives 0 out-of-pocket consolation, while a partner-paid screen-out pays full 45 Diamonds!
  const soCapped = settle('offerwallgg', 'tx-so-over', 'screenout', 0, {
    payoutUsd: 0,
    raw: { listedDiamonds: 400 },
  });
  assert.equal(soCapped.diamonds, 0);

  const soPartner = settle('rapidoreach', 'tx-so-partner', 'screenout', 45, {
    payoutUsd: 0.45,
    raw: { listedDiamonds: 400 },
  });
  assert.equal(soPartner.diamonds, 45);
  assert.equal(soPartner.consolation, 0);
  assert.equal(soPartner.provider_diamonds, 45);

  // 5. Reversal journals before debiting balance and passes DR6.
  const rev = settle('offerwallgg', 'tx-rev-10', 'reversal', 0, { ref: 'tx-refused-10', payoutUsd: -0.1 });
  assert.equal(rev.status, 'reversed');
  assert.equal(rev.diamonds, -10);

  // 6. missing_claim activity event is permitted by offerwall_user_activity_event_check.
  psql(`
    INSERT INTO public.offerwall_user_activity (user_id, provider, offer_id, event, listed_diamonds, title)
    VALUES ('${USER_A}', 'offery', 'tx-mega-130080', 'missing_claim', 130080, 'Missing Claim');
  `);

  // Every single balance change was journaled BEFORE trigger execution (6/6 journaled = true) and balance === journal sum!
  const expectedBalance = 100 + 10 + 130080 + 300 + 200 + 45 - 10;
  assert.equal(Number(psql(`SELECT diamonds FROM public.profiles WHERE id = '${USER_A}'`)), expectedBalance);
  assert.equal(Number(psql(`SELECT sum(amount) FROM public.diamond_transactions WHERE user_id = '${USER_A}'`)), expectedBalance);
  assert.equal(psql(`SELECT count(*) FILTER (WHERE journaled) || '/' || count(*) FROM public.ca_diamond_balance_audit`), '6/6');
  assert.equal(psql('SELECT count(*) FROM public.ca_ledger_write_failures'), '0');

  // 7. A payout under one Diamond is named for what it is. Only a cap is called a cap.
  const last = (tx) => psql(`SELECT status || ' ' || diamonds || ' ' || payout_usd FROM public.offerwall_ledger WHERE transaction_id = '${tx}'`);
  assert.equal(settle('ogads', 'tx-small-old', 'credit', 0, { payoutUsd: 0.007 }).status, 'daily_cap');
  const grants = `SELECT coalesce(proacl::text, '') FROM pg_proc WHERE proname = 'fn_offerwall_settle'`;
  const grantsBefore = psql(grants);
  const labelSql = readFileSync(join(ROOT, LABEL_MIGRATION_REL), 'utf8');
  psql(labelSql);
  assert.equal(psql(grants), grantsBefore);
  assert.throws(() => psql(labelSql), /changed since it was read/);

  assert.deepEqual(settle('ogads', 'tx-small', 'credit', 0, { payoutUsd: 0.007 }), { ok: true, status: 'below_one_diamond', diamonds: 0 });
  assert.equal(last('tx-small'), 'below_one_diamond 0 0.007');
  assert.equal(settle('ogads', 'tx-small', 'credit', 0, { payoutUsd: 0.007 }).status, 'duplicate');
  assert.equal(settle('ogads', 'tx-small-capped', 'credit', 0, { payoutUsd: 0.007, cap: 1 }).status, 'below_one_diamond');
  assert.equal(settle('ogads', 'tx-capped', 'credit', 50, { payoutUsd: 0.5, cap: 1 }).status, 'daily_cap');
  assert.deepEqual(settle('ogads', 'tx-whole', 'credit', 50, { payoutUsd: 0.5 }), { ok: true, status: 'credited', diamonds: 50 });
  assert.equal(settle('ogads', 'tx-small-back', 'reversal', 0, { ref: 'tx-small' }).status, 'reversal_without_credit');
  assert.equal(Number(psql(`SELECT diamonds FROM public.profiles WHERE id = '${USER_A}'`)), expectedBalance + 50);
  assert.equal(psql(`SELECT status FROM public.offerwall_ledger WHERE transaction_id = 'tx-small-old'`), 'daily_cap', 'stored rows are left alone');
});

test('the in-memory ledger names a payout under one Diamond as the database does', async () => {
  const ledger = createMemoryLedger();
  const event = { provider: 'ogads', userId: USER_A, knownUsers: new Set([USER_A]), kind: 'credit', day: '2026-12-24' };
  assert.equal((await ledger.settle({ ...event, transactionId: 'a', diamonds: 0 })).status, 'below_one_diamond');
  assert.equal((await ledger.settle({ ...event, transactionId: 'b', diamonds: 5, dailyCap: 5 })).status, 'credited');
  assert.equal((await ledger.settle({ ...event, transactionId: 'c', diamonds: 5, dailyCap: 5 })).status, 'daily_cap');
});
