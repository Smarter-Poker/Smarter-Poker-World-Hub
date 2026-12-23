import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useAvatar } from '../../contexts/AvatarContext';
import { hasOpenModalDialog } from '../../lib/academy/readerShortcuts.mjs';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { VIP_MONTHLY_PURCHASE_PATH } from '../../lib/store/vipIntroPrompt.mjs';
import { VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';
import { parseVipWeekOffer, vipWeekOfferCopy, vipWeekOfferMayOpen } from '../../lib/store/vipWeekOffer.mjs';
import { VipCta, VipDialog, VipGhost, VipPricePlate, VipWallRows, vipKitStyles as kit } from './VipKit';
import { PaidToday, Recap } from './VipWall';
import styles from './VipWeekOffer.module.css';

/*
 * THE FREE WEEK RUNS OUT, AND THE CARD IS PUT IN FRONT OF THE PLAYER (#SMARTERDESIGN).
 *
 * The VIP kit's own dialog, price plate and wall rows. The server decides
 * whether, which and at what price, and has already recorded the showing when
 * it answers. This component only chooses a quiet moment to ask.
 */

/* What the week lent, at the size the card gives it. The Diamonds and chips have wells of their own. */
const ROWS = ['rabbit-hunt', 'time-bank', 'throwables'];
const SETTLE_MS = 4000;
const ASK_AGAIN_MS = 60 * 60 * 1000;

/** Nothing else is open, the tab is being looked at, and nobody is typing. */
function quiet() {
  if (document.visibilityState !== 'visible' || window.self !== window.top) return false;
  // Open on screen, not merely in the page: the closed command menu is always in it as a modal dialog.
  if (hasOpenModalDialog()) return false;
  const focused = document.activeElement;
  return !focused?.matches?.('input, textarea, select, [contenteditable="true"]');
}

async function askForOffer(accountId) {
  const authorization = await getVerifiedCheckoutAuthorization(accountId).catch(() => null);
  if (!authorization) return null;
  const response = await fetch('/api/store/vip-week-offer', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authorization.accessToken}` },
    cache: 'no-store',
  });
  return parseVipWeekOffer(response.ok, await response.json().catch(() => null));
}

export function VipWeekOfferDialog({ offer, onClose, now, timeZone }) {
  const copy = vipWeekOfferCopy(offer, { now, timeZone });
  const intro = offer.price === 'intro';
  const running = ['day_5', 'day_6', 'day_7'].includes(offer.moment);
  return (
    <VipDialog open onClose={onClose} title={copy.title} closeLabel="Close VIP Offer" className={styles.dialog}>
      <div className={styles.body} data-vip-week-offer={offer.moment} data-vip-week-price={offer.price}>
        <p className={kit.dialogLead}>{copy.line}</p>
        {/* The price, its terms and both answers come first: a phone shows them without scrolling. */}
        <VipPricePlate {...copy.plate} compact />
        {intro && <PaidToday />}
        <div className={kit.dialogActions}>
          <VipCta href={VIP_MONTHLY_PURCHASE_PATH} onClick={onClose} data-vip-week-offer-cta="">{copy.cta}</VipCta>
          <VipGhost onClick={onClose} data-vip-week-offer-later="">Not Now</VipGhost>
        </div>
        {(intro || copy.note) && (
          <p className={styles.terms}>
            {copy.note}{copy.note && intro ? ' ' : ''}
            {intro && <>{VIP_SIGNUP_PROMO_COPY.renewalDisclosure} {VIP_SIGNUP_PROMO_COPY.offerChipsNote} {VIP_SIGNUP_PROMO_COPY.paymentLimit}</>}
          </p>
        )}
        {offer.recap && <Recap recap={offer.recap} label={running ? 'Your Week So Far' : 'Your Week With VIP'} />}
        <VipWallRows ids={ROWS} onNavigate={onClose} />
      </div>
    </VipDialog>
  );
}

export default function VipWeekOffer() {
  const { user } = useAvatar();
  const router = useRouter();
  const accountId = user?.id || null;
  const calm = vipWeekOfferMayOpen(router.asPath);
  const [shown, setShown] = useState(null);
  const askedRef = useRef({ accountId: null, at: 0 });

  // Asked once a page load, and again on a page opened an hour or more later.
  useEffect(() => {
    if (!accountId || !calm) return undefined;
    const asked = askedRef.current;
    if (asked.accountId === accountId && Date.now() - asked.at < ASK_AGAIN_MS) return undefined;
    const timer = window.setInterval(() => {
      if (!quiet()) return;
      window.clearInterval(timer);
      askedRef.current = { accountId, at: Date.now() };
      askForOffer(accountId)
        // It is recorded by now, so it is kept even if the page changed meanwhile.
        .then((offer) => { if (offer) setShown({ accountId, offer }); })
        .catch(() => { /* asked again on a later visit */ });
    }, SETTLE_MS);
    return () => window.clearInterval(timer);
  }, [accountId, calm, router.asPath]);

  if (!shown || shown.accountId !== accountId || !calm) return null;
  return <VipWeekOfferDialog offer={shown.offer} onClose={() => setShown(null)} />;
}
