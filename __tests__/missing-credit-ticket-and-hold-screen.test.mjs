/**
 * Missing-credit tickets and the hold screen, from the real claim and ledger
 * helpers. A claim never credits Diamonds.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { submitMissingDiamondsClaim } from '../src/lib/offerwall/missingClaim.mjs';
import { holdRowsFromLedger } from '../src/lib/offerwall/holdLedger.mjs';
import { providerSupportOf, routeMissingCreditTicket } from '../src/lib/offerwall/providerSupport.mjs';
import { buildUserOfferHistory } from '../src/lib/offerwall/feed/aggregate.mjs';
import { readFeedPayload } from '../src/lib/offerwall/unifiedEarnFeed.mjs';

const USER = '11111111-1111-4111-8111-111111111111';

function store({ activity = [], tickets = [] } = {}) {
  const inserts = [];
  const credits = [];
  const from = (table) => {
    let rows = table === 'offerwall_user_activity' ? [...activity]
      : table === 'live_help_tickets' ? [...tickets]
        : [];
    const chain = {
      select: () => chain,
      eq: (key, value) => { rows = rows.filter((row) => row[key] === value || row[key] === undefined); return chain; },
      in: (key, values) => { rows = rows.filter((row) => values.includes(row[key]) || row[key] === undefined); return chain; },
      like: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      insert: (row) => {
        inserts.push({ table, row });
        if (table === 'offerwall_user_activity') activity.push({ ...row, created_at: row.created_at || '2026-12-23T03:00:00.000Z' });
        if (table === 'live_help_tickets') tickets.push({ ...row, status: row.status || 'open' });
        if (table === 'offerwall_ledger' || table === 'diamond_transactions') credits.push({ table, row });
        const written = { data: { id: row.id || 'ticket-1', status: row.status || 'open' }, error: null };
        return {
          select: () => ({ maybeSingle: async () => written }),
          then: (done) => done({ error: null }),
        };
      },
      then: (done) => done({ data: rows, error: null }),
    };
    return chain;
  };
  return { from, inserts, credits, activity, tickets };
}

test('a late started offer opens a ticket with click, offer, partner and times, and credits nothing', async () => {
  const db = store({
    activity: [
      {
        user_id: USER, provider: 'offerwallgg', offer_id: '501', event: 'click',
        transaction_id: 'clk_abc123.ios', diamonds: 0, title: 'Kingdom Builder',
        created_at: '2026-12-22T00:00:00.000Z',
      },
      {
        user_id: USER, provider: 'offerwallgg', offer_id: '501', event: 'start',
        transaction_id: 'start-501', diamonds: 450, title: 'Kingdom Builder',
        created_at: '2026-12-22T00:00:01.000Z',
      },
    ],
  });
  const result = await submitMissingDiamondsClaim(db, {
    userId: USER,
    provider: 'offerwallgg',
    offerId: '501',
    now: Date.parse('2026-12-23T03:00:00.000Z'),
    env: {},
    fetchImpl: async () => ({ ok: false, status: 503 }),
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.duplicate, false);
  assert.match(result.body.ticket, /^CREDIT-/);
  assert.equal(result.body.ticketStatus, 'open');
  assert.equal(db.credits.length, 0);
  const ticket = db.inserts.find((row) => row.table === 'live_help_tickets')?.row;
  assert.ok(ticket);
  assert.match(ticket.subject, /^Missing Credit:/);
  assert.match(ticket.description, /Click ID: abc123/);
  assert.match(ticket.description, /Partner: offerwallgg/);
  assert.match(ticket.description, /Task Reference: offerwallgg:501/);
  assert.match(ticket.description, /This Ticket Does Not Credit Diamonds/);
  assert.doesNotMatch(JSON.stringify(db.inserts), /award_diamonds|fn_offerwall_settle/);
});

test('a second press reuses the same ticket and still credits nothing', async () => {
  const db = store({
    activity: [
      {
        user_id: USER, provider: 'ogads', offer_id: '44', event: 'start',
        diamonds: 240, title: 'Real Title', created_at: '2026-12-20T00:00:00.000Z',
      },
    ],
  });
  const first = await submitMissingDiamondsClaim(db, {
    userId: USER, provider: 'ogads', offerId: '44', now: Date.parse('2026-12-23T00:00:00.000Z'), env: {},
  });
  const second = await submitMissingDiamondsClaim(db, {
    userId: USER, provider: 'ogads', offerId: '44', now: Date.parse('2026-12-23T01:00:00.000Z'), env: {},
  });
  assert.equal(first.body.duplicate, false);
  assert.equal(second.body.duplicate, true);
  assert.equal(second.body.ticket, first.body.ticket);
  assert.equal(db.tickets.length, 1);
  assert.equal(db.credits.length, 0);
});

test('every approved partner has a documented support route, and none of them pays', async () => {
  for (const id of ['offerwallgg', 'admantum', 'ogads', 'torox', 'cpx', 'offery', 'rewardtym']) {
    const support = providerSupportOf(id);
    assert.equal(support.id, id);
    assert.equal(support.ticketApi, null);
    assert.ok(support.note.length > 20);
  }
  const routed = await routeMissingCreditTicket({
    provider: 'admantum', userId: USER, offerId: '1', env: {},
  });
  assert.equal(routed.routedTo, 'owner');
  assert.equal(routed.lookup, null);
});

test('Offerwall.GG lookup is read-only and a found conversion still does not credit', async () => {
  let called = '';
  const lookup = await routeMissingCreditTicket({
    provider: 'offerwallgg',
    userId: USER,
    offerId: '501',
    env: { OFFERWALLGG_PUBLIC_KEY: 'pub', OFFERWALLGG_SECRET_KEY: 'secret' },
    fetchImpl: async (url, init) => {
      called = String(url);
      assert.equal(init.method, 'GET');
      assert.equal(init.headers['X-Api-Key'], 'secret');
      return {
        ok: true,
        json: async () => ({ conversions: [{ offerId: '501', transactionId: 'tx-9', status: 'credited' }] }),
      };
    },
  });
  assert.match(called, /\/api\/v1\/conversions/);
  assert.equal(lookup.lookup.found, true);
  assert.equal(lookup.routedTo, 'owner');
});

test('the hold screen lists held, pending and reversed ledger rows with unlock dates', () => {
  const holds = holdRowsFromLedger([
    {
      provider: 'offerwallgg', transaction_id: 'tx-hold', status: 'held', diamonds: 6200,
      release_at: '2026-12-30T12:00:00.000Z', created_at: '2026-12-23T12:00:00.000Z',
      raw_payload: { offer_id: '501', offerName: 'Kingdom Builder' },
    },
    {
      provider: 'ogads', transaction_id: 'tx-pend', status: 'pending', diamonds: 180,
      created_at: '2026-12-24T12:00:00.000Z', raw_payload: { offer_id: '44', offerName: 'Real Title' },
    },
    {
      provider: 'admantum', transaction_id: 'tx-back', status: 'reversed', diamonds: 900,
      created_at: '2026-12-25T12:00:00.000Z', raw_payload: { offer_id: '9', offerName: 'Taken Back' },
    },
    {
      provider: 'offerwallgg', transaction_id: 'tx-paid', status: 'credited', diamonds: 50,
      created_at: '2026-12-22T12:00:00.000Z', raw_payload: { offer_id: '2' },
    },
  ], [
    { provider: 'offerwallgg', offer_id: '501', title: 'Kingdom Builder' },
  ]);
  assert.deepEqual(holds.map((row) => [row.status, row.diamonds, row.title, row.releaseAt]), [
    ['held', 6200, 'Kingdom Builder', '2026-12-30T12:00:00.000Z'],
    ['pending', 180, 'Real Title', null],
    ['reversed', 900, 'Taken Back', null],
  ]);
});

test('the feed payload keeps hold rows and ticket status for the player', () => {
  const feed = readFeedPayload({
    offers: [],
    inProgress: [{
      id: 'ogads:44', offerId: '44', provider: 'ogads', title: 'Real Title',
      claimSubmitted: true, ticket: 'CREDIT-ABCD1234', ticketStatus: 'open', ticketStatusWords: 'Open',
    }],
    holds: [{
      id: 'offerwallgg:tx-hold', provider: 'offerwallgg', offerId: '501', title: 'Kingdom Builder',
      diamonds: 6200, status: 'held', releaseAt: '2026-12-30T12:00:00.000Z',
    }],
  });
  assert.equal(feed.inProgress[0].ticket, 'CREDIT-ABCD1234');
  assert.equal(feed.inProgress[0].ticketStatusWords, 'Open');
  assert.equal(feed.holds[0].diamonds, 6200);
  assert.equal(feed.holds[0].releaseAt, '2026-12-30T12:00:00.000Z');
});

test('history still treats a held ledger row as held, not paid', () => {
  const history = buildUserOfferHistory({
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 'tx-hold', status: 'held', diamonds: 6200,
      release_at: '2026-12-30T12:00:00.000Z', created_at: '2026-12-23T12:00:00.000Z',
      raw_payload: { offer_id: '501' },
    }],
    activityRows: [{
      provider: 'offerwallgg', offer_id: '501', event: 'start', diamonds: 6200,
      title: 'Kingdom Builder', created_at: '2026-12-20T00:00:00.000Z',
    }],
    catalogRows: [{ provider: 'offerwallgg', offer_id: '501', title: 'Kingdom Builder', payout_diamonds: 6200 }],
  });
  assert.equal(history.inProgress[0].stage, 'held');
  assert.equal(history.inProgress[0].canClaimMissing, false);
});
