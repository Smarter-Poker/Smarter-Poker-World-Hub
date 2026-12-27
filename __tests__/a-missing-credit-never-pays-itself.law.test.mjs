/**
 * LAW: a missing-credit report opens a ticket and never pays.
 *
 * The earlier claim wrote an activity row and stopped. Players could not see a
 * ticket, staff had no click id on a Help Ticket, and a later change could have
 * "fixed" a claim by crediting it. This law keeps the ticket, the owner queue,
 * the durable cap, and the hold screen on the ledger.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('the claim route never settles, awards, or reads a Diamond amount from the browser', () => {
  const route = read('pages/api/offerwall/missing-claim.js');
  const claim = read('src/lib/offerwall/missingClaim.mjs');
  const ticket = read('src/lib/offerwall/missingCreditTicket.mjs');
  assert.match(route, /applyDurableRateLimit\(supabase, res, missingCreditClaimLimit/);
  assert.doesNotMatch(route, /body\.(diamonds|payoutDiamonds)/);
  assert.doesNotMatch(claim, /settleWithDatabase|award_diamonds|fn_offerwall_settle/);
  assert.doesNotMatch(ticket, /settleWithDatabase|award_diamonds|fn_offerwall_settle/);
  assert.match(ticket, /This Ticket Does Not Credit Diamonds/);
  assert.match(ticket, /Click ID:/);
  assert.match(ticket, /Transaction ID:/);
});

test('the player sees the ticket and the hold list from the feed, not from a guess', () => {
  const feed = read('pages/api/offerwall/feed.js');
  const page = read('src/components/diamond-store/UnifiedEarnFeed.jsx');
  const progress = read('src/components/diamond-store/TaskProgress.jsx');
  const sheet = read('src/components/diamond-store/TaskSheet.jsx');
  assert.match(feed, /holds: Array.isArray\(feed.holds\)/);
  assert.match(feed, /readMissingCreditTickets/);
  assert.match(page, /Holds/);
  assert.match(page, /HoldScreen/);
  assert.match(progress, /I Finished It But Didn't Get Paid/);
  assert.match(progress, /Unlocks/);
  assert.match(sheet, /I Finished It But Didn't Get Paid/);
  assert.match(read('src/lib/offerwall/holdLedger.mjs'), /status === 'held'/);
  assert.match(read('src/lib/offerwall/providerSupport.mjs'), /offerwallgg/);
  assert.match(read('src/lib/offerwall/providerSupport.mjs'), /admantum/);
  assert.match(read('src/lib/offerwall/providerSupport.mjs'), /rewardtym/);
});
