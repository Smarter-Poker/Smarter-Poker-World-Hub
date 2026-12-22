import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';
import { isSignInStorageEvent, pendingChipOfferReader } from '../../lib/seo/pendingChipOfferRead.mjs';

const DISMISS_KEY = 'sp_kings_club_offer_banner_dismissed_v1';
const EXCLUDED_PREFIXES = ['/auth', '/admin'];

function readAccessToken() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem('smarter-poker-auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.access_token) return parsed.access_token;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const val = window.localStorage.getItem(key);
        if (val) {
          const parsed = JSON.parse(val);
          if (parsed?.access_token) return parsed.access_token;
        }
      }
    }
  } catch (_) {
    return null;
  }
  return null;
}

export default function KingsClubOfferBanner() {
  const router = useRouter();
  const [offer, setOffer] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const pathname = router?.pathname || '';
  const isExcluded = EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) || pathname === '/hub/verify-phone';

  useEffect(() => {
    if (typeof window === 'undefined' || isExcluded) return;
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === '1') {
        setDismissed(true);
        return;
      }
    } catch (_) {
      /* ignore */
    }

    let cancelled = false;
    // CHIP-OFFER-READ-IS-PACED-1: a `storage` event arrives for every key any
    // other page of the site saves. Only a change of the sign-in keys can
    // change the answer, and the shared reader never asks the server more
    // often than its gap or inside a refused minute.
    const checkOffer = (event) => {
      if (!isSignInStorageEvent(event)) return;
      const token = readAccessToken();
      if (!token && !cancelled) setOffer(null);
      if (!token) return;
      pendingChipOfferReader.read(token).then((json) => {
        if (cancelled) return;
        setOffer(json || null);
      });
    };

    checkOffer();
    window.addEventListener('storage', checkOffer);
    window.addEventListener('smarter-auth-changed', checkOffer);

    return () => {
      cancelled = true;
      window.removeEventListener('storage', checkOffer);
      window.removeEventListener('smarter-auth-changed', checkOffer);
    };
  }, [isExcluded, router?.asPath]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const active = !isExcluded && !dismissed && Boolean(offer);
    document.documentElement.dataset.kingsClubBanner = active ? '1' : '';
    window.dispatchEvent(new Event('smarter-kings-club-banner-change'));
    return () => {
      document.documentElement.dataset.kingsClubBanner = '';
      window.dispatchEvent(new Event('smarter-kings-club-banner-change'));
    };
  }, [isExcluded, dismissed, offer]);

  if (isExcluded || dismissed || !offer) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch (_) {
      /* ignore */
    }
  };

  const handleOneTapClaim = async () => {
    if (claiming) return;
    if (offer.requiresPhoneVerify) {
      trackSeoFunnelEvent('kings_club_banner_claim_click', { chips: offer.chips, mode: 'verify_phone_unlock' });
      router.push(offer.claimUrl || '/hub/verify-phone');
      return;
    }
    trackSeoFunnelEvent('kings_club_banner_claim_click', { chips: offer.chips, mode: 'one_tap_join' });
    const token = readAccessToken();
    const fallbackUrl = offer.claimUrl || '/i/ZG9YGMZ';
    if (!token) {
      router.push(fallbackUrl);
      return;
    }
    setClaiming(true);
    try {
      const resp = await fetch('/api/club-arena/join-club', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clubCode: offer.clubCode || 25450 }),
      });
      if (resp.ok || resp.status === 409) {
        pendingChipOfferReader.forget();
        setOffer(null);
        const dest = (offer.clubLobbyUrl || '/hub/club-arena/clubs/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?welcome=chips')
          .replace(/^\/hub\/club-arena\/club\//, '/hub/club-arena/clubs/');
        if (dest.startsWith('/hub/club-arena')) {
          window.location.assign(dest);
        } else {
          router.push(dest);
        }
        return;
      }
    } catch (_) {
      /* fall through to invite link */
    } finally {
      setClaiming(false);
    }
    router.push(fallbackUrl);
  };

  return (
    <aside
      aria-label="KINGS CLUB Free Chips Offer"
      data-testid="kings-club-offer-banner"
      style={{
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: 'calc(var(--sp-bottom-nav-height, 0px) + env(safe-area-inset-bottom, 0px) + 14px)',
        maxWidth: 680,
        margin: '0 auto',
        zIndex: 9990,
        background: '#081828',
        border: '1px solid #00d4ff',
        borderRadius: 0,
        padding: '12px 16px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.55)',
      }}
    >
      <div style={{ flex: '1 1 260px' }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: '#00d4ff', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          {offer.requiresPhoneVerify ? 'Verify Phone To Unlock' : 'Personal Club Invite Waiting'}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>
          {offer.requiresPhoneVerify
            ? (offer.offerType === 'ticket35'
              ? `Verify Your Phone In 15 Seconds To Unlock Your 35 Free ${offer.clubName} Ticket`
              : `Verify Your Phone In 15 Seconds To Unlock Your ${offer.chips} Free ${offer.clubName} Chips`)
            : `You Have ${offer.chips} Free ${offer.clubName} Chips Ready To Claim`}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          data-testid="kings-club-banner-one-tap-claim"
          disabled={claiming}
          onClick={handleOneTapClaim}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 44,
            padding: '10px 14px',
            fontSize: 13,
            fontWeight: 800,
            background: '#00d4ff',
            color: '#06101f',
            border: 'none',
            cursor: claiming ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {offer.requiresPhoneVerify
            ? 'Verify Phone & Unlock'
            : (claiming ? 'Joining Club...' : `Join & Claim ${offer.chips} Free Chips`)}
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss KINGS CLUB Offer Banner"
          style={{
            minHeight: 44,
            padding: '10px 12px',
            fontSize: 12,
            fontWeight: 700,
            background: 'transparent',
            color: '#94a3b8',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            borderRadius: 0,
            cursor: 'pointer',
          }}
        >
          Dismiss
        </button>
      </div>
    </aside>
  );
}
