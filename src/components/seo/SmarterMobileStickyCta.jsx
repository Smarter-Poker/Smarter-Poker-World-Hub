import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/router';
import { acceptGuestOffer } from './GuestConversionBar';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';
import {
  dismissGuestOffers,
  getActiveGuestOffer,
  getGuestOfferSpot,
  getGuestOfferSpotlight,
  guestOfferForPath,
  isGuestOfferCheckoutRoute,
  setGuestOfferReady,
  subscribeGuestOffers,
} from '../../lib/seo/guestOffers.mjs';
import styles from './SmarterMobileStickyCta.module.css';

const serverNull = () => null;
const ELIGIBLE_PREFIXES = [
  '/tools',
  '/learn',
  '/daily-tournaments',
  '/poker-series',
  '/poker-rooms',
  '/compare',
  '/features',
  '/daily-spot',
  '/rules',
  '/glossary',
  '/games',
  '/research',
  '/freerolls',
  '/guides',
  '/club-commander',
  '/hub/venues',
  '/hub/series',
];

function hasLocalSession() {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('smarter-poker-auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.access_token || parsed?.user) return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && /^sb-.*-auth-token$/.test(k)) {
        const val = window.localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (parsed?.access_token || parsed?.user) return true;
        }
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export default function SmarterMobileStickyCta() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const active = useSyncExternalStore(subscribeGuestOffers, getActiveGuestOffer, serverNull);
  const spotlight = useSyncExternalStore(subscribeGuestOffers, getGuestOfferSpotlight, serverNull);
  const spot = useSyncExternalStore(subscribeGuestOffers, getGuestOfferSpot, serverNull);

  const pathname = router?.pathname || '';
  const currentPath = String(router?.asPath || pathname || '/hub').split(/[?#]/, 1)[0];
  // A room page draws this offer as a button in its own action bar: two bars hid a sixth of
  // the phone. It still takes its turn here, so the top bar gives way as on every page.
  const inActionBar = pathname === '/hub/venues/[id]';
  const isEligible = !isGuestOfferCheckoutRoute(currentPath) && ELIGIBLE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (typeof window === 'undefined' || !isEligible) return;
    if (hasLocalSession()) return;

    const onScroll = () => {
      const isMobile = window.innerWidth <= 768;
      // Below 480px of scroll the top bar is still in view and is the offer.
      if (isMobile && window.scrollY >= 480) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    };

    const syncAuth = () => {
      if (hasLocalSession()) {
        setVisible(false);
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    window.addEventListener('storage', syncAuth);
    window.addEventListener('smarter-auth-changed', syncAuth);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('storage', syncAuth);
      window.removeEventListener('smarter-auth-changed', syncAuth);
    };
  }, [isEligible]);

  const wanted = isEligible && visible;
  useEffect(() => {
    setGuestOfferReady('mobile-sticky', wanted);
    return () => setGuestOfferReady('mobile-sticky', false);
  }, [wanted]);

  const showing = wanted && !inActionBar && active === 'mobile-sticky';
  // Room at the end of the page, so the last line is never under the bar.
  useEffect(() => {
    if (!showing || typeof document === 'undefined') return undefined;
    const { body } = document;
    const before = body.style.paddingBottom;
    body.style.paddingBottom = '72px';
    return () => {
      body.style.paddingBottom = before;
    };
  }, [showing]);

  if (!showing) return null;

  const offer = guestOfferForPath(currentPath, spot);

  const handleOpen = () => {
    trackSeoFunnelEvent('mobile_sticky_cta_click', { path: pathname });
    acceptGuestOffer({
      offer,
      spot,
      currentPath,
      unlockKey: spotlight ? offer.unlockKey : 'mobile-sticky-vip',
      source: spotlight ? `engaged-prompt-${spotlight}` : 'mobile-sticky-cta',
    });
  };

  const handleDismiss = () => dismissGuestOffers();

  // Presentation: ./SmarterMobileStickyCta.module.css. A fixed
  // steel bar whose bottom edge sits on top of the fixed footer's dock height
  // (never over the footer, never moving it: CLAUDE.md rule 15), with the
  // cobalt primary action and a labelled 44px dismiss.
  return (
    <div
      role="region"
      aria-label="Free Account Signup Bar"
      data-sp-signup-dock=""
      data-testid="smarter-mobile-sticky-cta"
      className={'smarterdesign sd-panel ' + styles.bar}
    >
      <button
        type="button"
        onClick={handleOpen}
        className={'sd-button sd-primary ' + styles.action}
      >
        {offer.cta}
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss Mobile Signup Bar"
        className={'sd-button ' + styles.dismiss}
        style={{
          minWidth: 44,
          minHeight: 44,
        }}
      >
        X
      </button>
    </div>
  );
}
