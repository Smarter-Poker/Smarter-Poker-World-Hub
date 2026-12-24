import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthUser } from '../authUtils';
import { getVerifiedCheckoutAuthorization } from './checkoutAuthorization';

const EMPTY = { accountId: null, statusLoaded: false, status: null, wall: null };

async function readJson(url, headers) {
  try {
    const response = await fetch(url, { headers, cache: 'no-store' });
    const body = await response.json().catch(() => null);
    return response.ok && body?.success === true ? body : null;
  } catch (_) {
    return null;
  }
}

/**
 * The two server answers the VIP wall is drawn from, for one account. An
 * answer is kept only while its account is still the signed-in one.
 */
export function useVipWall(accountId, { enabled = true } = {}) {
  const [answer, setAnswer] = useState(EMPTY);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const request = ++requestRef.current;
    let headers = { Accept: 'application/json' };
    if (accountId) {
      const authorization = await getVerifiedCheckoutAuthorization(accountId).catch(() => null);
      if (requestRef.current !== request) return;
      if (!authorization) {
        setAnswer({ accountId, statusLoaded: true, status: null, wall: null });
        return;
      }
      headers = { ...headers, Authorization: `Bearer ${authorization.accessToken}` };
    }
    const [status, wall] = await Promise.all([
      accountId ? readJson('/api/store/vip-membership-status', headers) : null,
      readJson('/api/store/vip-wall', headers),
    ]);
    if (requestRef.current !== request) return;
    if (accountId && getAuthUser()?.id !== accountId) return;
    setAnswer({ accountId: accountId || null, statusLoaded: Boolean(accountId), status, wall });
  }, [accountId, enabled]);

  useEffect(() => {
    refresh();
    // Verified payments announce themselves with this event.
    window.addEventListener('vip-status-changed', refresh);
    return () => {
      requestRef.current += 1;
      window.removeEventListener('vip-status-changed', refresh);
    };
  }, [refresh]);

  const current = answer.accountId === (accountId || null) ? answer : EMPTY;
  return { ...current, refresh };
}
