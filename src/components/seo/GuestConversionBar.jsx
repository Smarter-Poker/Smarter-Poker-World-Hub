import { useEffect, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { openQuickSignup } from './quickSignup';
import { getAiWelcomeContext } from '../../lib/seo/seoExperiment';
import {
  announceGuestOfferAction,
  dismissGuestOffers,
  getActiveGuestOffer,
  getGuestOfferSpot,
  getGuestOfferSpotlight,
  guestOfferForPath,
  isGuestOfferCheckoutRoute,
  isPokerNearMePath,
  readGuestOffersDismissed,
  setGuestOfferReady,
  subscribeGuestOffers,
} from '../../lib/seo/guestOffers.mjs';

const SmarterGoogleOneTap = dynamic(() => import('./SmarterGoogleOneTap'), {
  ssr: false,
});

const ReturningGuestSyncPill = dynamic(() => import('./ReturningGuestSyncPill'), {
  ssr: false,
});

const serverNull = () => null;

/** Opens the signup sheet for the offer on screen, saving the calculator's hand first. */
export function acceptGuestOffer({ offer, spot, currentPath, unlockKey, source, title, eyebrow }) {
  announceGuestOfferAction('clicked');
  if (spot) {
    import('./SmarterCalculatorSaveBar')
      .then((m) => m.persistCalculatorSpotToGuestStorage(spot))
      .catch(() => {});
  }
  openQuickSignup({
    unlockKey: offer.id === 'home-game' ? offer.unlockKey : unlockKey,
    benefits: offer.benefits,
    eyebrow: eyebrow || 'Free Smarter.Poker Account',
    title: title || offer.line,
    subtitle: offer.subtitle || 'Free To Join. Verify Your Phone For 500 Free Diamonds.',
    redirectPath: spot?.redirectPath || offer.redirectPath || currentPath,
    source,
  });
}

function normalizePath(rawPath) {
  const base = String(rawPath || '').split(/[?#]/, 1)[0].trim();
  if (!base || !base.startsWith('/')) return '/';
  if (base === '/') return '/';
  return base.replace(/\/+$/, '') || '/';
}

export function isEmbedRequest(rawPath, queryObj) {
  const qEmbed = String(queryObj?.embed || '').trim().toLowerCase();
  if (qEmbed === '1' || qEmbed === 'true') return true;
  return /[?&]embed=(?:1|true)(?:&|$)/i.test(String(rawPath || ''));
}

export function isGuestBarHiddenRoute(rawPath) {
  if (isEmbedRequest(rawPath)) return true;
  const path = normalizePath(rawPath);
  if (path === '/') return true;
  if (path === '/404' || path === '/500' || path === '/_error') return true;
  if (path === '/jurisdiction-blocked' || path.startsWith('/jurisdiction-blocked/')) return true;
  if (path.startsWith('/i/') || path.startsWith('/r/') || path.startsWith('/join/')) return true;
  if (path === '/auth' || path.startsWith('/auth/')) return true;
  if (isPokerNearMePath(path)) return true;
  if (path === '/hub/club-arena' || path.startsWith('/hub/club-arena/')) return true;
  if (path === '/hub/poker-academy' || path === '/hub/training/academy' || path.startsWith('/hub/training/academy/')) return true;
  if (path === '/commander' || path.startsWith('/commander/')) return true;
  if (path === '/admin' || path.startsWith('/admin/')) return true;
  if (path === '/hub/admin' || path.startsWith('/hub/admin/')) return true;
  if (path === '/hub/magazine/print' || path.startsWith('/hub/magazine/print/')) return true;
  if (path === '/hub/magazine/table-tent' || path.startsWith('/hub/magazine/table-tent/')) return true;
  return false;
}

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

const STATIC_HEADER_PREFIXES = [
  '/hub',
  '/authors',
  '/facts',
  '/freerolls',
  '/games',
  '/poker-rooms',
  '/poker-series',
  '/press',
  '/rules',
  '/search',
  '/sitemap',
  '/learn/best-poker-players-of-all-time',
  '/learn/board-textures',
  '/learn/cheat-sheets',
  '/learn/famous-hands',
  '/learn/format-migration-guide',
  '/learn/formulas',
  '/learn/hud-stats',
  '/learn/leaks',
  '/learn/live-poker-tells',
  '/learn/matchups',
  '/learn/mental-game',
  '/learn/online-vs-live-poker',
  '/learn/player-types',
  '/learn/poker-as-a-business',
  '/learn/poker-hand-rankings',
  '/learn/poker-math',
  '/learn/poker-myths-debunked',
  '/learn/positions',
  '/learn/roadmaps',
  '/learn/stakes',
  '/learn/tournament-stages',
];

const STATIC_HEADER_EXACT = [
  '/compare',
  '/compare/decision-matrix',
];

function routeMountsApprovedHeader(path) {
  if (STATIC_HEADER_EXACT.includes(path)) return true;
  return STATIC_HEADER_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function shouldMountGoogleOneTapOnHiddenRoute(rawPath, queryObj) {
  if (isEmbedRequest(rawPath, queryObj)) return { mount: false, authFast: false };
  const currentPath = normalizePath(rawPath);
  if (
    currentPath === '/' ||
    currentPath === '/hub/poker-academy' ||
    currentPath === '/hub/training/academy' ||
    currentPath.startsWith('/hub/training/academy/')
  ) {
    return { mount: true, authFast: false };
  }
  if (currentPath === '/auth/signup' || currentPath === '/auth/login') {
    const profileParam = String(queryObj?.profile || '').trim().toLowerCase();
    if (profileParam === 'social' || /[?&]profile=social(?:&|$)/i.test(String(rawPath || ''))) {
      return { mount: false, authFast: false };
    }
    return { mount: true, authFast: true };
  }
  return { mount: false, authFast: false };
}

export default function GuestConversionBar() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [detectedHeader, setDetectedHeader] = useState(false);
  const [aiWelcome, setAiWelcome] = useState(null);
  const active = useSyncExternalStore(subscribeGuestOffers, getActiveGuestOffer, serverNull);
  const spotlight = useSyncExternalStore(subscribeGuestOffers, getGuestOfferSpotlight, serverNull);
  const spot = useSyncExternalStore(subscribeGuestOffers, getGuestOfferSpot, serverNull);

  const rawPath = router?.asPath || router?.pathname || '/';
  const currentPath = normalizePath(rawPath);
  const routeHidden =
    isEmbedRequest(rawPath, router?.query) ||
    isGuestBarHiddenRoute(currentPath) ||
    isGuestBarHiddenRoute(router?.pathname || '/') ||
    isGuestOfferCheckoutRoute(currentPath);
  const barReady = !routeHidden && !signedIn && !dismissed;

  // Tell the coordinator the bar is on this page. It is on screen unless a
  // surface with priority takes over, and then this bar steps aside.
  useEffect(() => {
    setGuestOfferReady('guest-bar', barReady);
    return () => setGuestOfferReady('guest-bar', false);
  }, [barReady]);

  useEffect(() => {
    const syncState = () => {
      setSignedIn(hasStoredAuthSession());
      setDismissed(readGuestOffersDismissed());
      setAiWelcome(getAiWelcomeContext());
      if (typeof document !== 'undefined') {
        setDetectedHeader(Boolean(document.querySelector('.approved-global-header')));
      }
    };
    syncState();
    const timer = window.setTimeout(syncState, 250);
    window.addEventListener('storage', syncState);
    // Closing the phone bar or the returning-visitor row closes this one too.
    const syncDismissed = () => setDismissed(readGuestOffersDismissed());
    const unsubscribe = subscribeGuestOffers(syncDismissed);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.removeEventListener('storage', syncState);
    };
  }, [currentPath]);

  if (routeHidden || signedIn || dismissed) {
    if (!signedIn) {
      if (dismissed && !routeHidden) {
        return (
          <SmarterGoogleOneTap
            currentPath={currentPath}
            signedIn={signedIn}
          />
        );
      }
      const oneTapPlan = shouldMountGoogleOneTapOnHiddenRoute(rawPath, router?.query);
      // On a sign-in page One Tap is a way to sign in, not an offer, so a
      // dismissal elsewhere does not remove it.
      if (oneTapPlan.mount && (oneTapPlan.authFast || !dismissed)) {
        return (
          <SmarterGoogleOneTap
            currentPath={oneTapPlan.authFast ? rawPath : currentPath}
            signedIn={signedIn}
            delayMs={oneTapPlan.authFast ? 400 : undefined}
          />
        );
      }
    }
    return null;
  }

  const offer = guestOfferForPath(currentPath, spot);
  const landing = spot?.redirectPath || offer.redirectPath || currentPath;
  const signupHref = `/auth/signup?redirect=${encodeURIComponent(landing)}&src=guest-bar`;
  const loginHref = `/auth/login?redirect=${encodeURIComponent(currentPath)}`;
  const belowHeader = routeMountsApprovedHeader(currentPath) || detectedHeader;
  // The phone bar is on screen: this one scrolls away with the page instead of
  // sticking, so a phone never shows both. Same box in flow, so nothing moves.
  const yielded = active === 'mobile-sticky';
  const showReturning = active === 'returning-guest';

  const handleDismiss = () => {
    dismissGuestOffers();
    setDismissed(true);
  };

  const contextualCopy = aiWelcome && offer.id === 'default'
    ? `From ${aiWelcome.label}? Run Live GTO Solvers & Save Ranges Free`
    : offer.line;

  const handleSignupClick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    acceptGuestOffer({
      offer,
      spot,
      currentPath,
      title: contextualCopy,
      unlockKey: spotlight ? offer.unlockKey : 'guest-bar',
      source: spotlight ? `engaged-prompt-${spotlight}` : 'guest-bar',
    });
  };

  return (
    <aside
      className={`sd-guest-bar${belowHeader ? ' sd-guest-bar--below-header' : ''}${yielded ? ' sd-guest-bar--yielded' : ''}${spotlight ? ' sd-guest-bar--spotlight' : ''}`}
      aria-label="Free Smarter.Poker Account Bar"
      data-testid="guest-conversion-bar"
      data-guest-only="bar"
    >
      {!showReturning ? (
      <div className="sd-guest-bar__inner">
        <div className="sd-guest-bar__copy">
          <span className="sd-guest-bar__brand">SMARTER.POKER</span>
          <span
            className="sd-guest-bar__text"
            data-testid={aiWelcome ? 'guest-bar-ai-copy' : 'guest-bar-copy'}
          >
            {contextualCopy}
          </span>
          {!aiWelcome && offer.id !== 'home-game' ? (
            <span className="sd-guest-bar__vip" data-testid="guest-bar-vip-hook">
              + 500 Free Diamonds On Phone Verify
            </span>
          ) : null}
        </div>

        <div className="sd-guest-bar__actions">
          <a href={signupHref} rel="nofollow" onClick={handleSignupClick} className="sd-guest-bar__signup" data-testid={spotlight ? 'engaged-conversion-prompt' : 'guest-bar-signup'}>
            {offer.cta}
          </a>
          <Link href={loginHref} rel="nofollow" prefetch={false} className="sd-guest-bar__login">
            Sign In
          </Link>
          <button
            type="button"
            className="sd-guest-bar__dismiss"
            onClick={handleDismiss}
            aria-label="Dismiss Account Banner"
            title="Dismiss Account Banner"
          >
            &times;
          </button>
        </div>
      </div>
      ) : null}

      <ReturningGuestSyncPill currentPath={currentPath} signedIn={signedIn} active={showReturning} />
      <style jsx>{`
        .sd-guest-bar {
          position: sticky;
          top: 0;
          z-index: 850;
          box-sizing: border-box;
          padding-top: env(safe-area-inset-top, 0px);
          width: 100%;
          max-width: 100%;
          min-width: 0;
          background: linear-gradient(180deg, #10243a 0%, #071322 100%);
          border-top: 1px solid rgba(134, 218, 255, 0.28);
          border-bottom: 2px solid #2b4d70;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.58);
          color: #f2f7ff;
          font-family: var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          font-variant-numeric: tabular-nums;
        }

        .sd-guest-bar--below-header {
          top: var(--sp-header-height, var(--sp-hub-header-reserve, 68px));
          margin-top: var(
            --sp-header-height,
            var(--sp-hub-header-reserve, 68px)
          );
          padding-top: 0;
        }

        .sd-guest-bar--yielded {
          position: static;
        }

        .sd-guest-bar--spotlight {
          border-bottom-color: #86daff;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.58), 0 0 16px rgba(45, 157, 255, 0.45);
        }

        :global(body:has(.sd-guest-bar--below-header) .approved-global-header__clearance) {
          display: none;
        }

        .sd-guest-bar__inner {
          box-sizing: border-box;
          width: 100%;
          max-width: 1280px;
          margin: 0 auto;
          padding: 5px 12px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px 14px;
          min-width: 0;
        }

        .sd-guest-bar__copy {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px 10px;
          min-width: 0;
          flex: 1 1 240px;
        }

        .sd-guest-bar__brand {
          display: inline-flex;
          align-items: center;
          padding: 3px 9px;
          border-radius: 0;
          border: 1px solid #3a7fbd;
          background: linear-gradient(180deg, #12406f 0%, #082341 100%);
          box-shadow: inset 0 1px 0 rgba(134, 218, 255, 0.42);
          color: #86daff;
          font-family: var(--font-roboto-condensed, 'Arial Narrow'), Arial, sans-serif;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.08em;
          line-height: 1.2;
          white-space: nowrap;
        }

        .sd-guest-bar__text {
          font-size: 13px;
          font-weight: 600;
          line-height: 1.35;
          color: #bdd0e2;
          min-width: 0;
          overflow-wrap: break-word;
        }

        .sd-guest-bar__vip {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          border-radius: 0;
          border: 1px solid #3a7fbd;
          background: rgba(16, 56, 102, 0.85);
          color: #86daff;
          font-family: var(--font-roboto-condensed, 'Arial Narrow'), Arial, sans-serif;
          font-size: 11.5px;
          font-weight: 800;
          letter-spacing: 0.05em;
          line-height: 1.2;
          white-space: nowrap;
          flex-shrink: 0;
        }

        @media (min-width: 1024px) {
          .sd-guest-bar__inner {
            flex-wrap: nowrap;
          }

          .sd-guest-bar__copy {
            flex-wrap: nowrap;
            overflow: hidden;
          }

          .sd-guest-bar__text {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
        }

        .sd-guest-bar__actions {
          display: flex;
          flex-wrap: nowrap;
          align-items: center;
          gap: 0;
          border: 1px solid #355270;
          background: #06101c;
          flex-shrink: 0;
        }

        .sd-guest-bar :global(.sd-guest-bar__signup),
        .sd-guest-bar :global(.sd-guest-bar__login) {
          box-sizing: border-box;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 44px;
          padding: 8px 16px;
          border-radius: 0;
          font-family: var(--font-roboto-condensed, 'Arial Narrow'), Arial, sans-serif;
          font-size: 14px;
          font-weight: 800;
          letter-spacing: 0.05em;
          line-height: 1.1;
          text-decoration: none;
          white-space: nowrap;
          transition: background-color 140ms ease, border-color 140ms ease, filter 140ms ease;
        }

        .sd-guest-bar :global(.sd-guest-bar__signup) {
          background: linear-gradient(180deg, #1f6feb 0%, #11449e 100%);
          border: 0;
          border-right: 1px solid #4895d9;
          box-shadow: inset 0 1px 0 rgba(186, 234, 255, 0.55);
          color: #ffffff;
        }

        .sd-guest-bar :global(.sd-guest-bar__signup:hover) {
          filter: brightness(1.1);
        }

        .sd-guest-bar :global(.sd-guest-bar__login) {
          background: linear-gradient(180deg, #14273c 0%, #091524 100%);
          border: 0;
          border-right: 1px solid #2b4560;
          color: #86daff;
        }

        .sd-guest-bar :global(.sd-guest-bar__login:hover) {
          color: #ffffff;
          background: linear-gradient(180deg, #1b3450 0%, #0e2034 100%);
        }

        .sd-guest-bar__dismiss {
          box-sizing: border-box;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 44px;
          min-height: 44px;
          width: 44px;
          height: 44px;
          padding: 0;
          border-radius: 0;
          border: 0;
          background: #071321;
          color: #bdd0e2;
          font-size: 20px;
          font-weight: 600;
          line-height: 1;
          cursor: pointer;
          flex: 0 0 auto;
          transition: color 140ms ease, background-color 140ms ease;
        }

        .sd-guest-bar__dismiss:hover {
          color: #ffffff;
          background: #10243a;
        }

        .sd-guest-bar :global(.sd-guest-bar__signup:focus-visible),
        .sd-guest-bar :global(.sd-guest-bar__login:focus-visible),
        .sd-guest-bar__dismiss:focus-visible {
          outline: 2px solid #86daff;
          outline-offset: -2px;
        }

        @media (max-width: 640px) {
          .sd-guest-bar__inner {
            padding: 4px 8px;
            gap: 6px;
          }

          .sd-guest-bar__copy {
            display: none;
          }

          .sd-guest-bar__actions {
            width: 100%;
          }

          .sd-guest-bar :global(.sd-guest-bar__signup) {
            flex: 1 1 auto;
            min-width: 0;
            padding: 8px 10px;
            font-size: 13px;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .sd-guest-bar :global(.sd-guest-bar__login) {
            flex: 0 1 auto;
            padding: 8px 10px;
            font-size: 13px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .sd-guest-bar :global(.sd-guest-bar__signup),
          .sd-guest-bar :global(.sd-guest-bar__login),
          .sd-guest-bar__dismiss {
            transition: none;
          }
        }
      `}</style>
    </aside>
  );
}
