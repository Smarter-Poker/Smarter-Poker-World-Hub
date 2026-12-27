// Law (2026-12-22): a Diamond purchase is never marked failed without a reason.
//
// Why it broke: `pages/api/store/webhooks/stripe.js` closed an expired Stripe
// Checkout Session with `patch: { status: 'failed' }` and nothing else, and
// `create-checkout-session.js` did the same in two more places. By 2026-12-22
// production held 26 such rows from 17 people. They read as 26 broken card
// checkouts; every one was a buyer who opened the Stripe page and left, closed
// by `checkout.session.expired` 24 hours later. Nobody could tell an abandoned
// page from a declined card from a fault of ours, because the code never asked
// Stripe and never wrote the answer down.
//
// What holds it now:
//   - src/lib/store/purchaseFailure.mjs is the only builder of the failed
//     patch, and it throws without a category, a code and a message;
//   - no route writes `status: 'failed'` to diamond_purchases by hand;
//   - the database refuses the row too (diamond_purchases_failed_has_reason).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  PURCHASE_FAILURE_CATEGORIES,
  buildPurchaseFailure,
  classifyCheckoutCreateFailure,
  classifyMissingCheckoutSession,
  classifyUnpaidCheckout,
  describeUnpaidCheckout,
  failedPurchasePatch,
  findCheckoutPaymentAttempt,
  isPurchaseFailure,
} from '../src/lib/store/purchaseFailure.mjs';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const AT = '2026-12-22T04:11:57.000Z';
const SESSION = Object.freeze({
  id: 'cs_live_expired',
  status: 'expired',
  payment_status: 'unpaid',
  customer: 'cus_1',
  created: 1797912716,
  amount_total: 100,
  payment_intent: null,
});
const DECLINED_INTENT = Object.freeze({
  id: 'pi_declined',
  status: 'requires_payment_method',
  amount: 100,
  last_payment_error: {
    type: 'card_error',
    code: 'card_declined',
    decline_code: 'insufficient_funds',
    message: 'Your card has insufficient funds.',
    payment_method: { type: 'card', card: { brand: 'visa', funding: 'debit', country: 'US' } },
  },
});

function fakeStripe({ intents = {}, listed = [], owners = {}, fail = null } = {}) {
  const calls = [];
  const guard = (name) => {
    calls.push(name);
    if (fail) throw fail;
  };
  return {
    calls,
    paymentIntents: {
      retrieve: async (id) => {
        guard(`retrieve:${id}`);
        return intents[id];
      },
      list: async (params) => {
        guard(`list:${params.customer}:${params.created.gte}`);
        return { data: listed };
      },
    },
    checkout: {
      sessions: {
        list: async ({ payment_intent: id }) => {
          guard(`owner:${id}`);
          return { data: owners[id] ? [{ id: owners[id] }] : [] };
        },
      },
    },
  };
}

test('a purchase cannot be marked failed without a reason', () => {
  for (const reason of [
    undefined,
    null,
    {},
    'failed',
    { category: 'abandoned' },
    { code: 'checkout_session_expired', message: 'x' },
    { category: 'unknown', code: 'checkout_session_expired', message: 'x' },
    { category: 'declined', code: '', message: 'x' },
    { category: 'declined', code: 'card_declined', message: '   ' },
  ]) {
    assert.throws(
      () => failedPurchasePatch({ cart_snapshot: [] }, reason),
      /cannot be marked failed without a reason/,
      `accepted ${JSON.stringify(reason)}`
    );
  }
  for (const input of [
    {},
    { category: 'abandoned', message: 'm', source: 's1' },
    { category: 'abandoned', code: 'checkout_session_expired', source: 's1' },
    { category: 'abandoned', code: 'checkout_session_expired', message: 'm' },
    { category: 'timeout', code: 'checkout_session_expired', message: 'm', source: 's1' },
  ]) {
    assert.throws(() => buildPurchaseFailure(input), /purchase failure needs/);
  }
});

test('the failed patch keeps the purchase metadata and adds exactly the reason', () => {
  const failure = classifyUnpaidCheckout({ session: SESSION, source: 'stripe_webhook', at: AT });
  const metadata = { cart_snapshot: [{ id: 'micro' }], checkout_request_id: 'req_123456789012' };
  const patch = failedPurchasePatch(metadata, failure);
  assert.deepEqual(Object.keys(patch).sort(), ['metadata', 'status']);
  assert.equal(patch.status, 'failed');
  assert.deepEqual(patch.metadata.cart_snapshot, metadata.cart_snapshot);
  assert.equal(patch.metadata.checkout_request_id, 'req_123456789012');
  assert.equal(patch.metadata.failure, failure);
  assert.ok(isPurchaseFailure(patch.metadata.failure));
  assert.deepEqual(failedPurchasePatch(null, failure).metadata, { failure });
  assert.deepEqual(metadata, {
    cart_snapshot: [{ id: 'micro' }],
    checkout_request_id: 'req_123456789012',
  });
});

test('an expired page with no payment attempt is abandoned, not declined', () => {
  const failure = classifyUnpaidCheckout({ session: SESSION, source: 'stripe_webhook', at: AT });
  assert.equal(failure.category, 'abandoned');
  assert.equal(failure.code, 'checkout_session_expired');
  assert.match(failure.message, /No payment was attempted/);
  assert.equal(failure.source, 'stripe_webhook');
  assert.equal(failure.recorded_at, AT);
  assert.equal(failure.stripe.checkout_session, 'cs_live_expired');
  assert.equal(failure.stripe.attempt_lookup, 'verified');
  assert.equal(failure.stripe.payment_intent, undefined);
});

test('a refused card is declined and carries the code Stripe gave', () => {
  const failure = classifyUnpaidCheckout({
    session: SESSION,
    paymentIntent: DECLINED_INTENT,
    source: 'stripe_webhook',
    at: AT,
  });
  assert.equal(failure.category, 'declined');
  assert.equal(failure.code, 'insufficient_funds');
  assert.equal(failure.message, 'Your card has insufficient funds.');
  assert.equal(failure.stripe.error_code, 'card_declined');
  assert.equal(failure.stripe.decline_code, 'insufficient_funds');
  assert.equal(failure.stripe.payment_intent, 'pi_declined');
  assert.equal(failure.stripe.card_brand, 'visa');
  assert.equal(failure.stripe.card_funding, 'debit');

  const noDeclineCode = classifyUnpaidCheckout({
    session: SESSION,
    paymentIntent: {
      id: 'pi_x',
      status: 'requires_payment_method',
      last_payment_error: { code: 'expired_card', message: 'Your card has expired.' },
    },
    source: 'stripe_webhook',
  });
  assert.equal(noDeclineCode.category, 'declined');
  assert.equal(noDeclineCode.code, 'expired_card');
});

test('an unfinished bank verification and a failed delayed payment are told apart', () => {
  const threeDs = classifyUnpaidCheckout({
    session: SESSION,
    paymentIntent: { id: 'pi_3ds', status: 'requires_action', last_payment_error: null },
    source: 'stripe_webhook',
  });
  assert.equal(threeDs.category, 'abandoned');
  assert.equal(threeDs.code, 'authentication_not_completed');

  const delayed = classifyUnpaidCheckout({
    session: { ...SESSION, status: 'complete' },
    eventType: 'checkout.session.async_payment_failed',
    source: 'stripe_webhook',
  });
  assert.equal(delayed.category, 'declined');
  assert.equal(delayed.code, 'async_payment_failed');
});

test('a session creation refusal and a missing session are our errors', () => {
  const refused = classifyCheckoutCreateFailure(
    {
      type: 'StripeInvalidRequestError',
      code: 'amount_too_small',
      message: 'Amount must be at least $0.50 usd',
      statusCode: 400,
      requestId: 'req_abc',
    },
    { source: 'checkout_create', at: AT }
  );
  assert.equal(refused.category, 'our_error');
  assert.equal(refused.code, 'checkout_create_failed:amount_too_small');
  assert.equal(refused.message, 'Amount must be at least $0.50 usd');
  assert.equal(refused.stripe.status_code, 400);

  const bare = classifyCheckoutCreateFailure(new Error(''), { source: 'checkout_create' });
  assert.equal(bare.code, 'checkout_create_failed:unknown');
  assert.ok(isPurchaseFailure(bare));

  const missing = classifyMissingCheckoutSession('cs_live_gone', { source: 'checkout_reuse' });
  assert.equal(missing.category, 'our_error');
  assert.equal(missing.code, 'checkout_session_missing');
  assert.equal(missing.stripe.checkout_session, 'cs_live_gone');
});

test('the payment attempt is found from the session, or proven to belong to it', async () => {
  const linked = fakeStripe({ intents: { pi_declined: DECLINED_INTENT } });
  assert.equal(
    await findCheckoutPaymentAttempt(linked, { ...SESSION, payment_intent: 'pi_declined' }),
    DECLINED_INTENT
  );
  assert.deepEqual(linked.calls, ['retrieve:pi_declined']);

  // An unlinked session: only an intent Stripe says belongs to THIS session
  // counts. A VIP invoice intent for the same customer must not.
  const other = { id: 'pi_other_session', status: 'requires_payment_method', amount: 100 };
  const paid = { id: 'pi_paid', status: 'succeeded', amount: 100 };
  const wrongAmount = { id: 'pi_vip', status: 'requires_payment_method', amount: 2000 };
  const searched = fakeStripe({
    listed: [paid, wrongAmount, other, DECLINED_INTENT],
    owners: { pi_other_session: 'cs_live_other', pi_declined: 'cs_live_expired' },
  });
  assert.equal(await findCheckoutPaymentAttempt(searched, SESSION), DECLINED_INTENT);
  assert.deepEqual(searched.calls, [
    'list:cus_1:1797912716',
    'owner:pi_other_session',
    'owner:pi_declined',
  ]);

  const none = fakeStripe({ listed: [other], owners: { pi_other_session: 'cs_live_other' } });
  assert.equal(await findCheckoutPaymentAttempt(none, SESSION), null);
  await assert.rejects(() => findCheckoutPaymentAttempt(null, SESSION), /Stripe is not configured/);
});

test('the webhook retries a Stripe outage; a waiting buyer gets an honest record', async () => {
  const outage = fakeStripe({ fail: Object.assign(new Error('down'), { type: 'StripeConnectionError' }) });
  await assert.rejects(
    () => describeUnpaidCheckout(outage, SESSION, { source: 'stripe_webhook', strict: true }),
    /down/
  );
  const recorded = await describeUnpaidCheckout(outage, SESSION, {
    source: 'checkout_reuse',
    strict: false,
  });
  assert.equal(recorded.category, 'abandoned');
  assert.equal(recorded.code, 'checkout_session_expired');
  assert.equal(recorded.stripe.attempt_lookup, 'unavailable');
  assert.equal(recorded.stripe.attempt_lookup_error, 'stripeconnectionerror');
  assert.match(recorded.message, /could not be asked/);

  // A permanent refusal (a key that may not read PaymentIntents) must not
  // keep the webhook failing forever: the purchase closes with what is known.
  const forbidden = fakeStripe({
    fail: Object.assign(new Error('no'), { type: 'StripePermissionError', statusCode: 403 }),
  });
  const closed = await describeUnpaidCheckout(forbidden, SESSION, {
    source: 'stripe_webhook',
    strict: true,
  });
  assert.equal(closed.category, 'abandoned');
  assert.equal(closed.stripe.attempt_lookup, 'unavailable');
  assert.equal(closed.stripe.attempt_lookup_error, 'stripepermissionerror');
  assert.ok(isPurchaseFailure(closed));
  await assert.rejects(
    () => describeUnpaidCheckout(null, SESSION, { source: 'stripe_webhook', strict: true }),
    /Stripe is not configured/
  );

  const declined = await describeUnpaidCheckout(
    fakeStripe({ listed: [DECLINED_INTENT], owners: { pi_declined: SESSION.id } }),
    SESSION,
    { source: 'stripe_webhook' }
  );
  assert.equal(declined.category, 'declined');
  assert.equal(declined.code, 'insufficient_funds');
});

test('the categories are exactly abandoned, declined and our_error', () => {
  assert.deepEqual([...PURCHASE_FAILURE_CATEGORIES], ['abandoned', 'declined', 'our_error']);
});

// ---------------------------------------------------------------------------
// Source law: nobody writes the word by hand.
// ---------------------------------------------------------------------------
function sourceFiles(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) sourceFiles(path, out);
    else if (/\.(?:js|jsx|mjs|cjs|ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** Every `.from('diamond_purchases')` statement that inserts, updates or upserts. */
function diamondPurchaseWrites(source) {
  const writes = [];
  const marker = /\.from\(\s*['"`]diamond_purchases['"`]\s*\)/g;
  for (let match = marker.exec(source); match; match = marker.exec(source)) {
    const rest = source.slice(match.index + match[0].length);
    const verb = /^\s*\.(update|insert|upsert)\(/.exec(rest);
    if (!verb) continue;
    let depth = 0;
    let end = 0;
    for (let i = verb[0].length - 1; i < rest.length; i += 1) {
      if (rest[i] === '(') depth += 1;
      else if (rest[i] === ')') {
        depth -= 1;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    writes.push(rest.slice(0, end));
  }
  return writes;
}

test('the write scanner sees a hand-written failed status', () => {
  const bad = "await db.from('diamond_purchases')\n  .update({ status: 'failed' })\n  .eq('id', id);";
  const good =
    "await db.from('diamond_purchases').update(failedPurchasePatch(row.metadata, why)).eq('status', 'pending');";
  const read1 = "await db.from('diamond_purchases').select('id').in('status', ['pending', 'failed']);";
  assert.equal(diamondPurchaseWrites(bad).length, 1);
  assert.match(diamondPurchaseWrites(bad)[0], /failed/);
  assert.equal(diamondPurchaseWrites(good).length, 1);
  assert.doesNotMatch(diamondPurchaseWrites(good)[0], /['"`]failed['"`]/);
  assert.equal(diamondPurchaseWrites(read1).length, 0);
});

test('no route writes a failed Diamond purchase by hand', () => {
  const offenders = [];
  let writes = 0;
  for (const file of [...sourceFiles('pages/api'), ...sourceFiles('src/lib')]) {
    const source = read(file);
    if (!source.includes('diamond_purchases')) continue;
    for (const write of diamondPurchaseWrites(source)) {
      writes += 1;
      if (/['"`]failed['"`]/.test(write)) offenders.push(`${file}: ${write.slice(0, 90)}`);
    }
  }
  assert.ok(writes >= 3, `the scanner found only ${writes} diamond_purchases writes; it has gone blind`);
  assert.deepEqual(offenders, [], 'use failedPurchasePatch from src/lib/store/purchaseFailure.mjs');
});

test('the webhook asks Stripe why before it closes an expired Diamond checkout', () => {
  const source = read('pages/api/store/webhooks/stripe.js');
  const handlerStart = source.indexOf('async function handleCheckoutExpired(session');
  const handlerEnd = source.indexOf('function stripeObjectId', handlerStart);
  assert.ok(handlerStart > -1 && handlerEnd > handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  const start = handler.indexOf("if (metadata.type === 'diamonds'");
  const end = handler.indexOf("if (metadata.type === 'merchandise'");
  assert.ok(start > -1 && end > start);
  const branch = handler.slice(start, end);
  assert.match(branch, /failedDiamondPurchasePatch\(session, metadata\.purchase_id, eventType\)/);
  assert.doesNotMatch(branch, /status: 'failed'/);

  const helperStart = source.indexOf('async function failedDiamondPurchasePatch(');
  assert.ok(helperStart > -1 && helperStart < handlerStart);
  const helper = source.slice(helperStart, handlerStart);
  assert.match(helper, /describeUnpaidCheckout\(stripe, session, \{/);
  assert.match(helper, /strict: true/);
  assert.match(helper, /if \(error\) throw error/);
  assert.match(helper, /return failedPurchasePatch\(purchase\.metadata, failure\)/);

  // Both events that close a purchase say which one they were.
  assert.match(
    source,
    /case 'checkout\.session\.async_payment_failed':\s*await handleCheckoutExpired\(event\.data\.object, event\.type\)/
  );
  assert.match(
    source,
    /case 'checkout\.session\.expired':\s*await handleCheckoutExpired\(event\.data\.object, event\.type\)/
  );
});

test('the checkout route records why in each place it closes a Diamond purchase', () => {
  const source = read('pages/api/store/create-checkout-session.js');
  const closeStart = source.indexOf('async function closeExpiredCheckoutRecord(');
  const closeEnd = source.indexOf('function linkedCheckoutSessionMatches', closeStart);
  assert.ok(closeStart > -1 && closeEnd > closeStart);
  const close = source.slice(closeStart, closeEnd);
  assert.match(
    close,
    /if \(type === 'diamonds'\) \{\s*patch = await failedDiamondPurchasePatch\(userId, recordId, sessionId, session\);\s*if \(!patch\) return;/
  );
  // The expired session itself is handed over, so Stripe can be asked.
  assert.match(source, /closeExpiredCheckoutRecord\(type, userId, row\.id, session\.id, session\)/);
  assert.match(source, /classifyMissingCheckoutSession\(sessionId, \{ source: 'checkout_reuse' \}\)/);
  assert.match(
    source,
    /classifyCheckoutCreateFailure\(sessionError, \{ source: 'checkout_create' \}\)/
  );
  // A resumed purchase is pending again and must not keep a current failure.
  assert.match(source, /\.\.\.resumedPurchaseMetadata\(existingCheckout\.metadata\)/);
});

// The migration lives in __tests__/fixtures until it is installed in
// production: shared-schema-lineage admits a file under supabase/migrations only
// after supabase/history/installed-after-baseline.json records its installed
// version, so SQL that has not run is never merged as if it had. Once installed
// the same bytes move to supabase/migrations with that entry. Wherever the file
// is, this law reads it.
test('the database holds the same law and no later migration lifts it', () => {
  const dirs = ['supabase/migrations', '__tests__/fixtures'];
  const files = dirs
    .flatMap((dir) =>
      readdirSync(join(root, dir))
        .filter((name) => /^\d{14}_.*\.sql$/.test(name))
        .map((name) => ({ name, path: join(root, dir, name) }))
    )
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  // A discovery that found nothing would skip the loop below and pass.
  assert.ok(files.length > 500, `expected the migration history, found ${files.length} files`);
  const code = (sql) => sql.replace(/--[^\n]*/g, '');
  const installers = files.filter((file) =>
    /ADD CONSTRAINT diamond_purchases_failed_has_reason CHECK/.test(code(readFileSync(file.path, 'utf8')))
  );
  assert.equal(installers.length, 1, 'exactly one migration installs diamond_purchases_failed_has_reason');
  const installer = installers[0];
  const raw = readFileSync(installer.path, 'utf8');
  const sql = code(raw);
  // A NULL check result passes a CHECK constraint; the COALESCE closes that.
  assert.match(sql, /status <> 'failed'\s+OR COALESCE\(/);
  assert.match(sql, /IN \('abandoned', 'declined', 'our_error'\)/);
  assert.match(sql, /,\s*false\)\s*\);/);
  assert.match(sql, /CREATE TRIGGER diamond_purchases_failed_reason_guard\s+BEFORE INSERT OR UPDATE ON public\.diamond_purchases/);
  assert.match(sql, /'source', 'db_guard'/);
  assert.match(sql, /\bSET\s+LOCAL\s+lock_timeout\b/);
  assert.match(raw, /^-- @live-proof: .+/m);

  for (const file of files.filter((candidate) => candidate.name > installer.name)) {
    assert.doesNotMatch(
      code(readFileSync(file.path, 'utf8')),
      /DROP\s+(?:CONSTRAINT|TRIGGER)\s+(?:IF\s+EXISTS\s+)?diamond_purchases_failed_(?:has_reason|reason_guard)/i,
      `${file.name} lifts the failed-purchase reason law`
    );
  }
});
