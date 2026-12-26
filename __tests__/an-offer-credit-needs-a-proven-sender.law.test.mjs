/**
 * LAW: a partner conversion moves Diamonds only when the sender is proven.
 *
 * OGAds does not sign its postbacks. The route once treated the player's signed
 * subid as proof of the conversion, but that subid only says who the player is.
 * A call that does not come from a proven sender is held for an operator, once
 * per player and offer, and never credits.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ogadsAffSub4 } from '../src/lib/offerwall/crypto.mjs';
import { ogadsPostbackIps } from '../src/lib/offerwall/ogads.mjs';
import { OFFERWALL_PROVIDERS, getProvider } from '../src/lib/offerwall/providers.mjs';
import { receivePartnerMessage } from '../src/lib/offerwall/postbackInbox.mjs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const USER = '8cc877ee-af19-488d-b28d-216fb866b996';
const ENV = {
  OGADS_API_KEY: 'ogads-fixture-key',
  OGADS_AFFILIATE_ID: '50752',
  OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2',
  OGADS_POSTBACK_SECRET: undefined,
  OGADS_POSTBACK_IPS: undefined,
  SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789',
};
const SENDER = '198.51.100.20';
const PLAYER_IP = '203.0.113.9';

function conversion(extra = {}) {
  return {
    provider: 'ogads',
    user_id: ogadsAffSub4(USER, ENV.OGADS_API_KEY),
    aff_id: '50752',
    offer_id: '44',
    payout: '1.25',
    ran: 'ran-1',
    ...extra,
  };
}

async function call({ ip, query = {}, opened = true, env = {} }) {
  const settled = [];
  const held = [];
  const activity = [];
  const chain = { select: () => chain, eq: () => chain, in: () => chain, limit: async () => ({ data: opened ? [{ id: 1 }] : [], error: null }) };
  const inbox = { select: () => inbox, eq: () => inbox, is: () => inbox, order: () => inbox, limit: async () => ({ data: [], error: null }), update: () => inbox, upsert: async () => ({ error: null }) };
  return withEnv({ ...ENV, ...env }, async () => {
    const route = await loadRoute('pages/api/offerwall/[provider].js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': {
          createClient: () => ({
            from: (table) => (table === 'offerwall_postback_inbox' ? inbox : chain),
            rpc: async (_name, args) => {
              settled.push(args);
              return { data: { ok: true, status: args.p_kind === 'credit' ? 'credited' : args.p_kind, diamonds: args.p_kind === 'credit' ? args.p_diamonds : 0 }, error: null };
            },
          }),
        },
        // The real settlement path. Only what leaves the server is a double.
        '../../../src/lib/offerwall/postbackInbox.mjs': {
          receivePartnerMessage: (db, event, env2) => receivePartnerMessage(db, event, env2, {
            deps: {
              report: async () => 'none',
              reportHeld: async (event2) => { held.push(event2); return 'firing'; },
              payStreak: async () => [],
              record: async (_db, row) => { activity.push(row); },
              notify: async () => {},
            },
          }),
        },
      },
      real: [
        '../../../src/lib/offerwall/crypto.mjs',
        '../../../src/lib/offerwall/providers.mjs',
        '../../../src/lib/offerwall/settle.mjs',
      ],
    });
    const res = fakeRes();
    await route.default(fakeReq({ headers: { 'x-vercel-forwarded-for': ip }, query: conversion(query) }), res);
    return { res, settled, held, activity };
  });
}

test('a signed OGAds conversion credits when no IP allowlist is configured', async () => {
  const { res, settled, held } = await call({ ip: PLAYER_IP });
  assert.equal(res.statusCode, 200);
  assert.equal(settled[0].p_kind, 'credit');
  assert.equal(settled[0].p_diamonds, 125);
  assert.equal(held.length, 0);
});

test('when OGADS_POSTBACK_IPS is set, a conversion from anywhere else never credits', async () => {
  for (const query of [{}, { payout: '500' }, { secret: 'guess' }, { status: 'credited' }]) {
    const { res, settled, held, activity } = await call({
      ip: PLAYER_IP,
      query,
      env: { OGADS_POSTBACK_IPS: SENDER },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(settled.length, 1);
    assert.equal(settled[0].p_kind, 'pending');
    assert.equal(settled[0].p_diamonds, 0);
    assert.equal(held.length, 1, 'an operator is told');
    assert.equal(activity.length, 0, 'the offer is not marked finished');
  }
  assert.deepEqual(ogadsPostbackIps({ OGADS_POSTBACK_IPS: `${SENDER}, 203.0.113.10` }), [SENDER, '203.0.113.10']);
});

test('a held conversion is one row per player and offer, so repeating it adds nothing', async () => {
  const env = { OGADS_POSTBACK_IPS: SENDER };
  const first = await call({ ip: PLAYER_IP, query: { ran: 'a' }, env });
  const second = await call({ ip: PLAYER_IP, query: { ran: 'b' }, env });
  assert.equal(first.settled[0].p_transaction_id, `held:44:${USER}`);
  assert.equal(second.settled[0].p_transaction_id, first.settled[0].p_transaction_id);
});

test('an unproven conversion for an offer the player never opened is refused', async () => {
  const { res, settled, held } = await call({ ip: PLAYER_IP, opened: false, env: { OGADS_POSTBACK_IPS: SENDER } });
  assert.equal(res.statusCode, 403);
  assert.equal(settled.length + held.length, 0);
});

test('the shared secret proves the sender from any address, and an unset secret proves nothing', async () => {
  const env = { OGADS_POSTBACK_SECRET: 'shared-fixture' };
  assert.equal((await call({ ip: PLAYER_IP, query: { secret: 'shared-fixture' }, env })).settled[0].p_kind, 'credit');
  assert.equal((await call({ ip: PLAYER_IP, query: { secret: '' }, env: { ...env, OGADS_POSTBACK_IPS: SENDER } })).settled[0].p_kind, 'pending');
});

test('a missing address still credits when the signed subid is valid and no allowlist is set', () => {
  const event = getProvider('ogads').parse({ query: conversion(), env: ENV });
  assert.equal(event.kind, 'credit');
  assert.equal(event.diamonds, 125);
});

test('every partner that moves Diamonds names a signature, secret or sender check', () => {
  // A new partner has to be added here on purpose, with what proves its sender.
  const PROOF = /Valid\(|safeEqual\(|ipAllowlist|HashMatches\(|ogadsSenderProven\(|parse(?:Offery|Gemiad|Mylead)Postback\(/;
  for (const provider of OFFERWALL_PROVIDERS) {
    assert.match(String(provider.parse), PROOF, `${provider.id} has no sender proof`);
  }
  assert.match(String(getProvider('ogads').parse), /ogadsSenderProven\(/);
});
