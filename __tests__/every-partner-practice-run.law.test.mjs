/**
 * LAW: every partner is practised before it can pay a player.
 *
 * Each partner sends its own signed call to the real postback route, and the
 * real settlement runs on a real PostgreSQL. The only things replaced are what
 * leaves the server: the alert, the phone notice and the streak bonus.
 *
 * To add a partner, add its call to helpers/offerwall-practice-calls.mjs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { OFFERWALL_PROVIDERS, getProvider } from '../src/lib/offerwall/providers.mjs';
import { releaseDueHolds } from '../src/lib/offerwall/payoutHold.mjs';
import { receivePartnerMessage } from '../src/lib/offerwall/postbackInbox.mjs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { HOLD_MIGRATION, HOLD_SCHEMA_MIGRATION, POSTGRES_READY, readMigration, startOfferwallPostgres } from './helpers/offerwall-ledger-postgres.mjs';
import { PRACTICE, STRANGER_IP } from './helpers/offerwall-practice-calls.mjs';
import { connectAsService } from './helpers/pg-supabase.mjs';

test('every partner has a practice case, and none is left over', () => {
  assert.deepEqual(Object.keys(PRACTICE).sort(), OFFERWALL_PROVIDERS.map((provider) => provider.id).sort(),
    'add the new partner to __tests__/helpers/offerwall-practice-calls.mjs');
  for (const [id, practice] of Object.entries(PRACTICE)) {
    for (const name of getProvider(id).requiredEnv) assert.ok(practice.env[name], `${id} practises with ${name}`);
  }
});

test('every partner pays once, holds, gives back and refuses forgeries', { timeout: 300000, skip: !POSTGRES_READY && 'PostgreSQL binaries are not available here' }, async (t) => {
  const { sql, port } = await startOfferwallPostgres(t);
  sql(readMigration(HOLD_SCHEMA_MIGRATION));
  sql(readMigration(HOLD_MIGRATION));
  sql(`GRANT USAGE ON SCHEMA public TO service_role;
    ALTER TABLE public.micro_task_offers ADD COLUMN title text, ADD COLUMN external_offer_id text, ADD COLUMN last_seen_at timestamptz DEFAULT now();
    CREATE UNIQUE INDEX ON public.offerwall_user_activity (provider, transaction_id, event) WHERE transaction_id IS NOT NULL;`);
  const db = await connectAsService(t, port);

  const notices = [];
  const refused = [];
  const deps = {
    report: async (event, result) => { if (result.status === 'db_error') refused.push(`${event.provider} ${event.transactionId}: ${result.error}`); },
    reportHeld: async () => {},
    payStreak: async () => [],
    notify: async (_db, notice) => { notices.push(notice); },
  };
  const shared = await loadRoute('pages/api/offerwall/[provider].js', {
    doubles: {
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/offerwall/postbackInbox.mjs': { receivePartnerMessage: (client, event, env) => receivePartnerMessage(client, event, env, { deps }) },
    },
    real: ['crypto', 'providers', 'settle'].map((name) => `../../../src/lib/offerwall/${name}.mjs`),
  });
  const routes = { 'pages/api/offerwall/mylead.js': await loadRoute('pages/api/offerwall/mylead.js', {
    doubles: { '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } }, './[provider]': { default: shared.default } },
  }) };

  for (const [id, practice] of Object.entries(PRACTICE)) {
    await t.test(id, () => withEnv({ ...practice.env, SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789' }, async () => {
      const user = randomUUID();
      sql(`ALTER TABLE public.profiles DISABLE TRIGGER USER;
        INSERT INTO public.profiles VALUES ('${user}', 100, 100, now());
        ALTER TABLE public.profiles ENABLE TRIGGER USER;`);
      const provider = getProvider(id);
      const balance = () => Number(sql(`SELECT diamonds FROM public.profiles WHERE id = '${user}'`)) - 100;
      const status = (tx) => sql(`SELECT status FROM public.offerwall_ledger WHERE user_id = '${user}' AND kind = 'credit' AND transaction_id LIKE '%${tx}%'`);
      const rows = () => Number(sql(`SELECT count(*) FROM public.offerwall_ledger WHERE user_id = '${user}' AND diamonds <> 0`));
      const told = () => notices.filter((notice) => notice.userId === user).length;
      const payment = (tx, usd, extra = {}) => ({ user, offerId: '7001', tx: `${id}-${tx}`, usd, ...extra });
      const send = async (call) => {
        const url = new URL(call.path, 'https://smarter.poker');
        const res = fakeRes();
        const req = fakeReq({
          method: call.method, url: call.path, body: call.body, query: { ...Object.fromEntries(url.searchParams), provider: id },
          headers: { host: 'smarter.poker', 'x-forwarded-proto': 'https', 'x-vercel-forwarded-for': call.ip, ...call.headers },
        });
        await (routes[practice.route] || shared).default(req, res);
        return res;
      };
      const accepted = async (pay) => {
        const res = await send(practice.call(pay));
        assert.equal(res.statusCode, 200, `${id} ${pay.tx}: ${res.body}`);
        if (provider.successBody) assert.equal(res.body, provider.successBody, 'the partner reads the answer it documents');
      };
      const release = () => {
        sql(`UPDATE public.offerwall_ledger SET release_at = now() - interval '1 minute' WHERE user_id = '${user}' AND status = 'held'`);
        return releaseDueHolds(db, { userId: user }, { report: async () => {}, notify: deps.notify });
      };

      // A payment, and the same payment again.
      const first = payment('first', '1.25');
      await accepted(first);
      assert.equal(balance(), 125);
      await accepted(first);
      await accepted(first);
      assert.equal(balance(), 125, 'the same payment twice pays once');
      assert.equal(told(), 1, 'and tells the player once');

      // Nothing without proof. Nobody else can sign for the partner.
      const before = rows();
      const forgery = practice.call(payment('forged', '2.00'));
      for (const attempt of [practice.forge(forgery), practice.bare(forgery), ...(practice.fromOwnLink ? [practice.fromOwnLink(user)] : [])]) {
        assert.notDeepEqual(attempt, forgery, 'the practice changes the call');
        await send(attempt);
      }
      assert.equal(balance(), 125, 'a changed or unsigned call pays nothing');
      assert.equal(rows(), before);
      await accepted(payment('forged', '2.00'));
      assert.equal(balance(), 325, 'and it does not block the genuine payment');

      // Parts of a cent. Below one Diamond pays nothing and says so.
      await accepted(payment('part', '0.994'));
      assert.equal(balance(), 424);
      await accepted(payment('tiny', '0.004'));
      assert.equal(balance(), 424);
      assert.equal(status(`${id}-tiny`), 'below_one_diamond');

      // Every whole cent is a Diamond, also where a computer holds it as 28.999999999999996.
      await accepted(payment('cents', '0.29'));
      assert.equal(balance(), 453);
      await accepted({ ...payment('cents', '0.29'), back: true });
      assert.equal(balance(), 424);

      // Two steps of one task are two payments.
      const steps = ['Reach Level 5', 'Reach Level 9'].map((step, i) => ({ ...payment(practice.sameTxForSteps ? 'steps' : `step-${i}`, i ? '0.75' : '0.25'), offerId: '7002', step }));
      for (const step of [...steps, ...steps]) await accepted(step);
      assert.equal(balance(), 524, 'each step pays once');

      // Taken back, twice.
      await accepted({ ...first, back: true });
      await accepted({ ...first, back: true });
      assert.equal(balance(), 399);
      await accepted(first);
      assert.equal(balance(), 399, 'a payment that was taken back is not paid again');

      // A large reward waits, then arrives once, then can be taken back.
      const large = { ...payment('large', '60.00'), offerId: '7003' };
      await accepted(large);
      await accepted(large);
      assert.equal(status(`${id}-large`), 'held');
      assert.equal(balance(), 399);
      const toldBefore = told();
      assert.equal((await release()).released.length, 1);
      assert.equal((await release()).released.length, 0);
      await accepted(large);
      assert.equal(balance(), 6399);
      assert.equal(told(), toldBefore + 1);
      await accepted({ ...large, back: true });
      assert.equal(balance(), 399);

      // Taken back while it waits: nothing to release, nothing to take.
      const gone = { ...payment('gone', '70.00'), offerId: '7004' };
      await accepted(gone);
      await accepted({ ...gone, back: true });
      assert.equal(status(`${id}-gone`), 'reversed');
      assert.equal((await release()).released.length, 0);
      assert.equal(balance(), 399);

      // A practice partner must not be trusted for its address alone.
      if (!provider.parse({ query: {}, body: {}, headers: {}, env: practice.env, requestUrl: '', ip: STRANGER_IP }).ipAllowlist) {
        assert.notEqual((await send({ method: 'GET', path: `/api/offerwall/${id}?user_id=${user}`, ip: STRANGER_IP, headers: {} })).statusCode, 200);
      }
      assert.deepEqual(refused, [], 'no settlement was refused by the database');
    }));
  }

  await t.test('every balance is explained by its journal', () => {
    assert.equal(sql(`SELECT count(*) FROM public.profiles p WHERE p.diamonds <> 100 + coalesce((SELECT sum(amount) FROM public.diamond_transactions d WHERE d.user_id = p.id), 0)`), '0');
    assert.equal(sql('SELECT count(*) > 0 AND bool_and(settled_at IS NOT NULL) FROM public.offerwall_postback_inbox'), 't', 'every message was stored and settled');
  });
});
