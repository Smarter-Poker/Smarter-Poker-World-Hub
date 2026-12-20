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
