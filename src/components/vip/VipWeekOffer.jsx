import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useAvatar } from '../../contexts/AvatarContext';
import { hasOpenModalDialog } from '../../lib/academy/readerShortcuts.mjs';
import { getVerifiedCheckoutAuthorization } from '../../lib/store/checkoutAuthorization';
import { VIP_MONTHLY_PURCHASE_PATH } from '../../lib/store/vipIntroPrompt.mjs';
import { VIP_WEEK_OFFER_SHOWS, parseVipWeekOffer, vipWeekOfferCopy, vipWeekOfferMayOpen } from '../../lib/store/vipWeekOffer.mjs';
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
    headers: { Authorization: `Bearer ${authorization.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ shows: VIP_WEEK_OFFER_SHOWS }),
    cache: 'no-store',
  });
  return parseVipWeekOffer(response.ok, await response.json().catch(() => null));
}

export function VipWeekOfferDialog({ offer, onClose, now, timeZone }) {
  const copy = vipWeekOfferCopy(offer, { now, timeZone });
  const intro = offer.price === 'intro';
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
        {copy.terms && <p className={styles.terms}>{copy.terms}</p>}
        {offer.recap && <Recap recap={offer.recap} label={copy.recapTitle} />}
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
  const heldRef = useRef({ accountId: null, at: 0, offer: null });

  // Asked once a page load, and again an hour or more later. The showing is
  // recorded when it is answered, so an answer waits here until the page is quiet.
  useEffect(() => {
    if (!accountId || !calm) return undefined;
    let busy = false;
    let live = true;
    const timer = window.setInterval(() => {
      if (busy || !quiet()) return;
      const held = heldRef.current;
      if (held.accountId !== accountId) heldRef.current = { accountId, at: 0, offer: null };
      const mine = heldRef.current;
      if (!mine.offer && Date.now() - mine.at < ASK_AGAIN_MS) return;
      busy = true;
      const answer = mine.offer ? Promise.resolve(mine.offer) : (mine.at = Date.now(), askForOffer(accountId));
      answer.catch(() => null).then((offer) => {
        busy = false;
        mine.offer = offer;
        if (!live || !offer || !quiet()) return;
        mine.offer = null;
        setShown({ accountId, offer });
      });
    }, SETTLE_MS);
    return () => { live = false; window.clearInterval(timer); };
  }, [accountId, calm]);

  if (!shown || shown.accountId !== accountId || !calm) return null;
  return <VipWeekOfferDialog offer={shown.offer} onClose={() => setShown(null)} />;
}
