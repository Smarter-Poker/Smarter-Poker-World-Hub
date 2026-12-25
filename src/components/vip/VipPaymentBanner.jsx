import { VIP_PAYMENT_FAILED_COPY as copy } from '../../lib/store/vipPaymentFailedCopy.mjs';
import { VIP_MANAGE_PATH } from '../../lib/store/vipMenuOffer.mjs';
import { VipCrest, VipCta, vipKitStyles as k } from './VipKit';
import m from './VipPaymentBanner.module.css';

/**
 * The banner for a member whose VIP charge failed. One button. On Manage it
 * opens the card page itself (`onUpdateCard`); anywhere else it goes to Manage,
 * where the same banner is the first thing on the page. `detail` is what the
 * server knows about the next attempt; without it the line is left out.
 */
export function VipPaymentBanner({ onUpdateCard, busy = false, disabled = false, detail = null, problem = null }) {
  return (
    <section className={`${k.kit} ${k.frame} ${m.banner}`} role="status" data-vip-payment-banner="">
      <VipCrest className={m.crest} />
      <h2>{copy.title}</h2>
      <div className={m.body}>
        <p><strong>{copy.accessOff}</strong> {copy.kept}</p>
        {detail && <p>{detail}</p>}
        {problem && <p role="alert" className={m.problem}>{problem}</p>}
      </div>
      <div className={m.action}>
        {onUpdateCard
          ? <VipCta disabled={disabled || busy} aria-busy={busy} onClick={onUpdateCard}>{busy ? 'Opening…' : copy.cta}</VipCta>
          : <VipCta href={VIP_MANAGE_PATH}>{copy.cta}</VipCta>}
      </div>
    </section>
  );
}
