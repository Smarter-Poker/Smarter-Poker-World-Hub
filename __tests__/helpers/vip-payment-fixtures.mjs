// Pinned 2023-10-16 invoice with its actual captured charge expanded.
export function paidCharge(invoiceId, amount, customer = 'cus_exact') {
  return {
    id: 'ch_captured', currency: 'usd', status: 'succeeded', paid: true, captured: true,
    refunded: false, amount_refunded: 0, disputed: false, amount, amount_captured: amount,
    customer, invoice: invoiceId, payment_intent: 'pi_exact',
  };
}
