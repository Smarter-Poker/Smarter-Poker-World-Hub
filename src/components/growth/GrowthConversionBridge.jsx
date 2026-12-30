/**
 * GrowthConversionBridge
 * ============================================================================
 * Lightweight client bridge that checks once per signed-in browser session
 * (sessionStorage guard, zero setInterval / setTimeout polling loops) if the
 * visitor holds an active session token and posts `action: 'link_conversion'`
 * (forwarding any stored `DEALER-XXXXXX` referral code) to
 * `/api/growth/dealer-ambassador` so captured leads link to `converted_user_id`.
 */

import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { getAccessToken, getAuthUserId } from '../../lib/authUtils';
import {
  GROWTH_PENDING_PLAYER_KEY,
  GROWTH_PENDING_REF_KEY,
  GROWTH_PENDING_TABLE_KEY,
  buildGrowthTableReturnHref,
  capturePendingGrowthFromQuery,
  clearPendingGrowthContext,
  persistPendingGrowthContext,
  readPendingGrowthContext,
} from '../../lib/auth/pendingSignupCodes.mjs';

export {
  GROWTH_PENDING_PLAYER_KEY,
  GROWTH_PENDING_REF_KEY,
  GROWTH_PENDING_TABLE_KEY,
  buildGrowthTableReturnHref,
  capturePendingGrowthFromQuery,
  clearPendingGrowthContext,
  persistPendingGrowthContext,
  readPendingGrowthContext,
};

const DEALER_STORAGE_KEY = 'sp_growth_dealer_code';
const CONVERSION_GUARD_PREFIX = 'sp_growth_conversion_linked_v1';
const PARTNER_CODE_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;

export function readStoredDealerCode() {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search || '');
    const fromDealer = String(params.get('dealer') || '').trim().toUpperCase();
    const fromCreator = String(params.get('creator') || '').trim().toUpperCase();
    const fromQuery = PARTNER_CODE_RE.test(fromDealer)
      ? fromDealer
      : PARTNER_CODE_RE.test(fromCreator)
        ? fromCreator
        : '';
    if (fromQuery) {
      try {
        window.sessionStorage.setItem(DEALER_STORAGE_KEY, fromQuery);
        window.localStorage.setItem(DEALER_STORAGE_KEY, fromQuery);
      } catch {
        /* ignore storage quota restrictions */
      }
      return fromQuery;
    }
  } catch {
    /* ignore URL parse issues */
  }

  for (const storeName of ['sessionStorage', 'localStorage']) {
    try {
      const store = window[storeName];
      if (!store) continue;
      for (const key of [
        DEALER_STORAGE_KEY,
        'sp_growth_creator_code',
        'sp_dealer_code',
        'sp_dealer_ref',
        'sp_creator_code',
      ]) {
        const val = String(store.getItem(key) || '').trim().toUpperCase();
        if (PARTNER_CODE_RE.test(val)) return val;
      }
    } catch {
      /* ignore restricted storage */
    }
  }
  return '';
}

function resolveSessionBearerToken() {
  if (typeof window === 'undefined') return '';
  try {
    const viaUtil = getAccessToken();
    if (typeof viaUtil === 'string' && viaUtil.trim().length > 10) {
      return viaUtil.trim();
    }
  } catch {
    /* fallback to localStorage scan */
  }
  try {
    const rawDirect = window.localStorage.getItem('smarter-poker-auth');
    if (rawDirect) {
      const parsed = JSON.parse(rawDirect);
      const tok =
        parsed?.access_token ||
        parsed?.session?.access_token ||
        parsed?.currentSession?.access_token ||
        '';
      if (typeof tok === 'string' && tok.trim().length > 10) return tok.trim();
    }
    const keys = Object.keys(window.localStorage || {});
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        if (raw.startsWith('eyJ')) return raw;
        const parsed = JSON.parse(raw);
        const item = Array.isArray(parsed) ? parsed[0] : parsed;
        const tok =
          item?.access_token ||
          item?.session?.access_token ||
          item?.currentSession?.access_token ||
          '';
        if (typeof tok === 'string' && tok.trim().length > 10) return tok.trim();
      }
    }
  } catch {
    /* ignore malformed auth storage */
  }
  return '';
}

export default function GrowthConversionBridge() {
  const router = useRouter();
  const routeKey = router?.asPath || '';

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const growthCtx = capturePendingGrowthFromQuery(router?.query || window.location.search);
    const dealerCode = readStoredDealerCode();
    const token = resolveSessionBearerToken();
    if (!token) return undefined;

    let userScope = 'session';
    try {
      const uid = getAuthUserId();
      if (uid) userScope = String(uid).slice(0, 36);
    } catch {
      /* keep default scope */
    }
    const guardKey = `${CONVERSION_GUARD_PREFIX}:${userScope}:${dealerCode || 'direct'}:${growthCtx.tableCode || '-'}:${growthCtx.sourceRefCode || '-'}:${growthCtx.playerName || '-'}`;

    try {
      if (window.sessionStorage.getItem(guardKey) === '1') {
        return undefined;
      }
      window.sessionStorage.setItem(guardKey, '1');
    } catch {
      /* continue single attempt if sessionStorage is unavailable */
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

    fetch('/api/growth/dealer-ambassador', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'link_conversion',
        ...(dealerCode
          ? {
              dealer: dealerCode,
              dealerCode,
              dealer_code: dealerCode,
              ...(dealerCode.startsWith('CREATOR-')
                ? {
                    creator: dealerCode,
                    creatorCode: dealerCode,
                    creator_code: dealerCode,
                  }
                : {}),
            }
          : {}),
        ...(growthCtx.tableCode ? { tableCode: growthCtx.tableCode } : {}),
        ...(growthCtx.sourceRefCode ? { sourceRefCode: growthCtx.sourceRefCode } : {}),
        ...(growthCtx.playerName ? { playerName: growthCtx.playerName } : {}),
      }),
      ...(controller ? { signal: controller.signal } : {}),
    })
      .then((res) => {
        if (res && res.ok) {
          clearPendingGrowthContext();
        }
      })
      .catch(() => {
        /* silent non-blocking conversion telemetry */
      });

    return () => {
      if (controller) {
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
      }
    };
  }, [routeKey]);

  return null;
}
