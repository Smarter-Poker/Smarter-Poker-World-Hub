/**
 * LAW: a report about a task says what is wrong (2026-12-31).
 *
 * Why it broke: "Problem With This Offer?" filed a ticket on one tap and asked
 * nothing, so staff got our own filler sentence. Its "Click Time" was the moment
 * of the report, sent by the page. A second report while one was open was answered
 * and thrown away, and the answer was written above the list, out of sight.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mountEarnFeed } from './helpers/earn-feed-page.mjs';
import { openTaskHelpTicket, TICKET_WORDS_MAX } from '../src/lib/offerwall/helpTicket.mjs';
import { openOfferProblemTicket } from '../src/lib/offerwall/offerProblemTicket.mjs';
import { OFFER_PROBLEMS, SAY_IT_IN_WORDS, SAY_WHAT_WENT_WRONG, problemMissing, reportedFrom } from '../src/lib/offerwall/offerProblems.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const TASK = { id: 'offerwallgg:605', provider: 'offerwallgg', offer_id: '605', title: 'Blast it!', category: 'games', payout_diamonds: 4757 };

function world({ tickets = [], activity = [] } = {}) {
  const rows = { live_help_tickets: tickets, offerwall_user_activity: activity, micro_task_offers: [TASK], offerwall_ledger: [] };
  return { tickets, db: { from(table) {
    const tests = [];
    let patch = null;
    let added = null;
    const run = () => {
      if (added) { rows[table].push({ ...added }); return [added]; }
      const hit = rows[table].filter((row) => tests.every((ok) => ok(row)));
      if (patch) hit.forEach((row) => Object.assign(row, patch));
      return hit;
    };
    const q = {
      select: () => q, order: () => q, limit: () => q, range: () => q, gte: () => q,
      eq: (k, v) => { tests.push((row) => row[k] === v); return q; },
      in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
      like: (k, v) => { tests.push((row) => String(row[k]).startsWith(v.replace(/%$/, ''))); return q; },
      update: (next) => { patch = next; return q; },
      insert: (row) => { added = row; return q; },
      maybeSingle: async () => ({ data: run()[0] || null, error: null }),
      then: (ok, bad) => Promise.resolve({ data: run(), error: null }).then(ok, bad),
    };
    return q;
  } } };
}
const report = (w, extra) => openOfferProblemTicket(w.db, { userId: USER, provider: 'offerwallgg', offerId: 'offerwallgg:605', ...extra });

test('a report with nothing in it never becomes a ticket', async () => {
  const w = world();
  for (const extra of [{}, { reason: 'made_up' }, { reason: 'other' }, { reason: 'other', note: '   ' }]) {
    const res = await report(w, extra);
    assert.deepEqual([res.statusCode, res.body.code], [400, 'reason_needed'], JSON.stringify(extra));
  }
  assert.equal(w.tickets.length, 0);
  assert.deepEqual([problemMissing({}), problemMissing({ reason: 'other' }), problemMissing({ reason: 'wont_open' })], [SAY_WHAT_WENT_WRONG, SAY_IT_IN_WORDS, '']);
});

test('the ticket says what is wrong, when, from where, and whether the task ever opened', async () => {
  const click = (minute, opens) => ({ user_id: USER, provider: 'offerwallgg', offer_id: '605', event: 'click', transaction_id: `clk_a${minute}.android.${opens}`, created_at: `2027-01-01T02:${minute}:00Z`, diamonds: 0 });
  const w = world({ activity: [click(47, 'tab'), click(30, 'frame')] });
  const res = await report(w, { reason: 'wont_open', note: 'Says choose another task', referer: 'https://smarter.poker/hub/smarter-rewards?x=1', now: Date.parse('2027-01-01T02:50:00Z') });
  assert.equal(res.statusCode, 200);
  const words = w.tickets[0].description;
  for (const line of ["What Went Wrong: It Won't Open", "In The Player's Words: Says choose another task", 'Reported: Dec 31, 2026, 8:50 PM Central',
    'Reported From: World Hub Earn Diamonds', 'Started: Dec 31, 2026, 8:30 PM Central', 'Times Opened: 2. Starts On Record: 0. Last Opened As: Its Own Tab.']) assert.ok(words.includes(line), `${line}\n---\n${words}`);
  assert.doesNotMatch(words, /Click Time|The Player Reported A Problem/);
  assert.deepEqual(['https://smarter.poker/hub/club-arena/clubs/x', 'https://smarter.poker/evil', '', undefined].map(reportedFrom), ['Club Arena Micro Tasks', 'Not Known', 'Not Known', 'Not Known']);
});

test('a second report is added to the open ticket, once, and a full ticket says so', async () => {
  const w = world();
  await report(w, { reason: 'wont_open' });
  const again = await report(w, { reason: 'not_paid', note: 'Level 5 done' });
  assert.deepEqual([again.body.duplicate, again.body.added, w.tickets.length], [true, true, 1]);
  assert.match(w.tickets[0].description, /Added .*\nWhat Went Wrong: I Did It And Wasn't Paid\nIn The Player's Words: Level 5 done/);
  const held = w.tickets[0].description;
  await report(w, { reason: 'not_paid', note: 'Level 5 done', now: Date.now() + 600_000 });
  assert.equal(w.tickets[0].description, held, 'the same words again add nothing');
  w.tickets[0].description = 'x'.repeat(TICKET_WORDS_MAX);
  assert.equal((await report(w, { reason: 'wrong_reward' })).body.added, false);
  const plain = await openTaskHelpTicket(w.db, { userId: USER, provider: 'offerwallgg', offerId: '605' });
  assert.equal('added' in plain.body, false);
});

test('only a not-paid report joins an open missing-credit ticket', async () => {
  const missing = { id: '11111111-2222-4333-8444-555555555555', user_id: USER, subject: 'Missing Credit: Blast it! [offerwallgg:605]', status: 'open' };
  const w = world({ tickets: [missing] });
  assert.equal((await report(w, { reason: 'not_paid' })).body.linkedMissingCredit, true);
  assert.equal(w.tickets.length, 1);
  await report(w, { reason: 'wont_open' });
  assert.equal(w.tickets.length, 2, 'a task that will not open is not a payment question');
  missing.status = 'resolved';
  assert.notEqual((await report(w, { reason: 'not_paid', note: 'again' })).body.linkedMissingCredit, true);
});

test('the page asks first, sends the answer once, and replies where the player is looking', async () => {
  const offer = { id: 'offerwallgg:605', provider: 'offerwallgg', offerId: '605', title: 'Blast it!', category: 'games', payoutDiamonds: 4757, clickUrl: 'https://offerwall.gg/x', devices: [], milestones: [] };
  const page = await mountEarnFeed({ feed: { userId: 'a', offers: [offer], inProgress: [], completed: [], failures: [] } });
  try {
    const sent = () => page.posts.filter((row) => row.name === 'offer-problem');
    await page.press('Problem With This Offer?');
    assert.equal(sent().length, 0, 'opening the question sends nothing');
    for (const { label } of OFFER_PROBLEMS) assert.ok(page.text().includes(label), label);
    await page.press('Send Report');
    assert.equal(sent().length, 0);
    assert.ok(page.text().includes(SAY_WHAT_WENT_WRONG));
    page.answer('offer-problem', 200, { ok: true, ticket: 'HELP-ABCD1234' });
    await page.press("It Won't Open");
    await page.press('Send Report');
    assert.deepEqual(sent().map((row) => row.body), [{ provider: 'offerwallgg', offerId: '605', reason: 'wont_open', note: '' }]);
    assert.ok(page.text().includes('We Have Your Report. Your Ticket Is HELP-ABCD1234.'));
    await page.press('Done');
    assert.ok(!page.text().includes('HELP-ABCD1234'));
  } finally {
    page.close();
  }
  assert.doesNotMatch(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /clickTime/);
});
