import { PAYMENT_SAFETY, paymentWordingWarning } from '../../lib/home-games/paymentSafety.mjs';

const box = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, textAlign: 'left',
  border: '1px solid #456582', background: '#091a31', color: '#e1f1ff', fontSize: 14, lineHeight: 1.45 };

// Shown to players beside Join, Message Host and Request A Seat.
export default function PaymentSafetyNotice() {
  return <aside style={box} aria-label={PAYMENT_SAFETY.title}>
    <strong style={{ color: '#fff' }}>{PAYMENT_SAFETY.title}</strong>
    <span style={{ display: 'block' }}>{PAYMENT_SAFETY.body} {PAYMENT_SAFETY.report}</span>
  </aside>;
}

// Shown to a host while they write listing text. A warning, never a block.
export function PaymentWordingWarning({ texts }) {
  const warning = paymentWordingWarning(...texts);
  return warning ? <p role="status" style={box}>{warning}</p> : null;
}
