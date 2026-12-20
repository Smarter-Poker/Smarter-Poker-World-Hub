import test from 'node:test';

// The aggregate law suite imports unrelated tests into this same process.
// Scope the fake provider environment to one serial payment test and always
// restore the original object, including when the assertion throws.
export function paymentTest(name, run) {
  return test(name, async context => {
    const previous = process.env;
    try {
      process.env = {
        NODE_ENV: 'test',
        NEXT_PUBLIC_SUPABASE_URL: 'https://vip-fixture.invalid',
        SUPABASE_URL: 'https://vip-fixture.invalid',
      };
      return await run(context);
    } finally {
      process.env = previous;
    }
  });
}

// Pinned 2023-10-16 invoice with its actual captured charge expanded.
export function paidCharge(invoiceId, amount, customer = 'cus_exact') {
  return {
    livemode: false, id: 'ch_captured', currency: 'usd', status: 'succeeded', paid: true, captured: true,
    refunded: false, amount_refunded: 0, disputed: false, amount, amount_captured: amount,
    customer, invoice: invoiceId, payment_intent: 'pi_exact',
  };
}

export function vipItem(cents = 2000) {
  const year = cents > 10000;
  return {
    quantity: 1, price: { id: year ? 'price_yearly' : 'price_monthly', currency: 'usd',
      unit_amount: cents, recurring: { interval: year ? 'year' : 'month', interval_count: 1 } },
  };
}
export function vipLine(subscription, cents = 2000, start = 1_800_000_000, end = 1_802_592_000) {
  return { has_more: false, data: [{
    ...vipItem(cents), subscription, amount: cents, type: 'subscription', proration: false,
    period: { start, end },
  }] };
}
