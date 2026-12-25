import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  activityEventFromSettle,
  hideCompletedOneTimeOffers,
  offerIdFromPostback,
  recordOfferwallActivity,
  recordOfferwallClickOrStart,
} from '../src/lib/offerwall/activity.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function memoryActivity() {
  const rows = [];
  return {
    rows,
    from(table) {
      assert.equal(table, 'offerwall_user_activity');
      return {
        insert: async (payload) => {
          const duplicate = payload.transaction_id && rows.some((row) => (
            row.provider === payload.provider
            && row.transaction_id === payload.transaction_id
            && row.event === payload.event
          ));
          if (duplicate) return { error: { code: '23505', message: 'duplicate key' } };
          rows.push(payload);
          return { error: null };
        },
      };
    },
  };
}

test('records click, start, credit, reversal, and screened_out with provider, offer id, and txn id', async () => {
  const supabase = memoryActivity();
  const base = { userId: USER, provider: 'ogads', offerId: '42', title: 'Install' };
  assert.equal((await recordOfferwallClickOrStart(supabase, { ...base, event: 'click' })).ok, true);
  assert.equal((await recordOfferwallClickOrStart(supabase, { ...base, event: 'start' })).ok, true);
  assert.equal((await recordOfferwallActivity(supabase, {
    ...base, event: 'credit', transactionId: 'tx-1', diamonds: 80,
  })).ok, true);
  assert.equal((await recordOfferwallActivity(supabase, {
    ...base, event: 'reversal', transactionId: 'tx-1', diamonds: -80,
  })).ok, true);
  assert.equal((await recordOfferwallActivity(supabase, {
    ...base, event: 'screened_out', transactionId: 'tx-2', diamonds: 20,
  })).ok, true);
  assert.equal((await recordOfferwallActivity(supabase, {
    ...base, event: 'credit', transactionId: 'tx-1', diamonds: 80,
  })).duplicate, true);

  assert.deepEqual(supabase.rows.map((row) => row.event), [
    'click', 'start', 'credit', 'reversal', 'screened_out',
  ]);
  for (const row of supabase.rows) {
    assert.equal(row.user_id, USER);
    assert.equal(row.provider, 'ogads');
    assert.equal(row.offer_id, '42');
  }
  assert.equal(supabase.rows[2].transaction_id, 'tx-1');
  assert.equal(supabase.rows[4].transaction_id, 'tx-2');
});

test('hides a finished one-time offer and keeps repeatable items visible', () => {
  const offers = [
    { id: 'ogads:42', provider: 'ogads', title: 'Install', repeatable: false },
    { id: 'bitlabs:wall', provider: 'bitlabs', title: 'Surveys', repeatable: true, kind: 'wall' },
    { id: 'cpx:9', provider: 'cpx', title: 'Daily survey', repeatable: true },
    { id: 'ogads:77', provider: 'ogads', title: 'Still open', repeatable: false },
  ];
  const activity = [
    { user_id: USER, provider: 'ogads', offer_id: '42', event: 'credit' },
    { user_id: USER, provider: 'bitlabs', offer_id: 'wall', event: 'credit' },
    { user_id: USER, provider: 'cpx', offer_id: '9', event: 'credit' },
    { user_id: 'someone-else', provider: 'ogads', offer_id: '77', event: 'credit' },
  ];
  const visible = hideCompletedOneTimeOffers(offers, activity, USER);
  assert.deepEqual(visible.map((offer) => offer.id), ['bitlabs:wall', 'cpx:9', 'ogads:77']);
});

test('a reversal puts a one-time offer back, and a screen-out does not hide it', () => {
  const offers = [{ id: 'ogads:42', provider: 'ogads', title: 'Install', repeatable: false }];
  const reversed = hideCompletedOneTimeOffers(offers, [
    { user_id: USER, provider: 'ogads', offer_id: '42', event: 'credit' },
    { user_id: USER, provider: 'ogads', offer_id: '42', event: 'reversal' },
  ], USER);
  assert.equal(reversed.length, 1);

  const screened = hideCompletedOneTimeOffers(offers, [
    { user_id: USER, provider: 'ogads', offer_id: '42', event: 'screened_out' },
  ], USER);
  assert.equal(screened.length, 1);
});

test('postback helpers read offer id and settle status', () => {
  assert.equal(offerIdFromPostback('admantum', { of_id: '88' }, {}), '88');
  assert.equal(offerIdFromPostback('ogads', {}, {}, 'tx-9'), 'tx-9');
  assert.equal(activityEventFromSettle({ kind: 'credit' }, { status: 'credited' }), 'credit');
  assert.equal(activityEventFromSettle({ kind: 'credit' }, { status: 'held' }), 'credit', 'the player finished it');
  assert.equal(activityEventFromSettle({ kind: 'reversal' }, { status: 'reversed' }), 'reversal');
  assert.equal(activityEventFromSettle({ kind: 'screenout' }, { status: 'screened_out' }), 'screened_out');
  assert.equal(activityEventFromSettle({ kind: 'credit', test: true }, { status: 'test' }), '');
});

test('activity helper stays off adapters, the feed registry, and the earn panel', () => {
  const helper = readFileSync(join(root, 'src/lib/offerwall/activity.mjs'), 'utf8');
  const postback = readFileSync(join(root, 'src/lib/offerwall/postbackInbox.mjs'), 'utf8');
  const start = readFileSync(join(root, 'pages/api/offerwall/activity.js'), 'utf8');
  assert.equal(helper.includes('adapters/'), false);
  assert.equal(postback.includes('recordOfferwallActivity'), true);
  assert.equal(start.includes('recordOfferwallClickOrStart'), true);
  assert.equal(start.includes('requireAuth'), true);
});
