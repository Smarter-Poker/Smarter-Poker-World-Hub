/**
 * Watches for the moment a guest is engaged (exit intent, deep scroll, tool
 * use) and spotlights the signup offer that is already on the page.
 *
 * It used to open its own floating card over the bottom right corner while the
 * top bar was still showing, so a guest saw two offers and the card covered
 * the page. It renders nothing now; the coordinator's surface does the asking,
 * and the same three events are still recorded here.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';
import { isGuestBarHiddenRoute } from './GuestConversionBar';
import { QUICK_SIGNUP_STATE_EVENT } from './quickSignup';
import {
  getActiveGuestOffer,
  isGuestOfferCheckoutRoute,
  onGuestOfferAction,
  setGuestOfferSpotlight,
} from '../../lib/seo/guestOffers.mjs';

function trackFunnelEvent(event, props) {
  trackSeoFunnelEvent(event, props);
}

export const ENGAGED_PROMPT_SHOWN_KEY = 'sp_engaged_prompt_shown_v1';
export const SEO_TOOL_ENGAGED_EVENT = 'sp:seo-tool-engaged';

function hasStoredAuthSession() {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.localStorage;
    if (!storage) return false;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        if (parsed && (parsed.access_token || parsed.user)) return true;
      } catch (_) {
        if (explicit.length > 10) return true;
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') return true;
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export default function SmarterEngagedConversionPrompt() {
  const router = useRouter();

  const rawPath = router?.asPath || router?.pathname || '/';
  const currentPath = String(rawPath).split(/[?#]/, 1)[0].trim() || '/';
  const routeHidden =
    isGuestBarHiddenRoute(currentPath) ||
    isGuestBarHiddenRoute(router?.pathname || '/') ||
    currentPath.startsWith('/hub/vip-membership') ||
    isGuestOfferCheckoutRoute(currentPath);

  useEffect(() => {
    if (typeof window === 'undefined' || routeHidden) return undefined;
    if (hasStoredAuthSession()) return undefined;
    try {
      if (window.sessionStorage.getItem(ENGAGED_PROMPT_SHOWN_KEY) === '1') return undefined;
    } catch (_) {
      /* ignore */
    }

    const mountedAt = Date.now();
    let fired = false;
    let currentSheetOpen = false;
    let trigger = '';

    const triggerOnce = (kind) => {
      if (fired || currentSheetOpen || hasStoredAuthSession()) return;
      // Nothing on screen to spotlight: the guest closed the offer, or this
      // page has none. Do not spend the once-per-visit trigger on it.
      if (!getActiveGuestOffer()) return;
      try {
        if (window.sessionStorage.getItem(ENGAGED_PROMPT_SHOWN_KEY) === '1') return;
        window.sessionStorage.setItem(ENGAGED_PROMPT_SHOWN_KEY, '1');
      } catch (_) {
        /* ignore */
      }
      fired = true;
      trigger = kind;
      setGuestOfferSpotlight(kind);
      try {
        trackFunnelEvent('seo_engaged_prompt_shown', {
          trigger: kind,
          path: currentPath,
        });
      } catch (_) {
        /* non-blocking */
      }
    };

    const onSheetState = (ev) => {
      currentSheetOpen = Boolean(ev?.detail?.open);
      if (currentSheetOpen) setGuestOfferSpotlight(null);
    };

    const offAction = onGuestOfferAction((action) => {
      if (!trigger) return;
      const props = { trigger, path: currentPath };
      if (action === 'clicked') trackFunnelEvent('seo_engaged_prompt_clicked', props);
      else trackFunnelEvent('seo_engaged_prompt_dismissed', props);
      trigger = '';
    });

    const onMouseLeave = (ev) => {
      if (ev.clientY > 6) return;
      if (Date.now() - mountedAt < 10000) return;
      triggerOnce('exit-intent');
    };

    let maxScrollY = 0;
    const onScroll = () => {
      if (Date.now() - mountedAt < 15000) return;
      const docHeight = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1
      );
      const y = window.scrollY;
      if (y > maxScrollY) maxScrollY = y;
      const ratio = y / docHeight;
      if (ratio >= 0.72) {
        triggerOnce('deep-scroll');
        return;
      }
      if (maxScrollY / docHeight >= 0.45 && maxScrollY - y >= 140) {
        triggerOnce('scroll-reversal');
      }
    };

    const onToolEngaged = () => {
      if (Date.now() - mountedAt < 8000) return;
      triggerOnce('tool-engaged');
    };

    window.addEventListener(QUICK_SIGNUP_STATE_EVENT, onSheetState);
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener(SEO_TOOL_ENGAGED_EVENT, onToolEngaged);

    return () => {
      offAction();
      setGuestOfferSpotlight(null);
      window.removeEventListener(QUICK_SIGNUP_STATE_EVENT, onSheetState);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener(SEO_TOOL_ENGAGED_EVENT, onToolEngaged);
    };
  }, [currentPath, routeHidden]);

  return null;
}
