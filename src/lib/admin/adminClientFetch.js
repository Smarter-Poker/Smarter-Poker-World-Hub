/**
 * Shared client-side auth + fetch utility for all /admin/* and /hub/admin/*
 * operator consoles.
 *
 * Prevents expired-JWT /auth/login redirect loops by:
 *   1. Checking JWT `exp` (60s margin) before sending requests.
 *   2. Dynamically refreshing via Supabase `getSession()` / `refreshSession()`.
 *   3. Retrying once on HTTP 401 with a forced session refresh.
 *   4. Clearing stale local auth storage and passing `authError=no_session`
 *      if the session is genuinely expired/revoked.
 *   5. Applying an explicit `AbortController` timeout and `credentials: 'include'`
 *      so mobile operator pages never hang indefinitely and always carry MFA cookies.
 */

export function decodeJwtExpMs(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? atob(base64) : '';
    const payload = JSON.parse(json || '{}');
    return Number.isFinite(payload?.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function decodeJwtSub(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? atob(base64) : '';
    const payload = JSON.parse(json || '{}');
    return typeof payload?.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export function readLocalAccessToken() {
  try {
    return JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || null;
  } catch {
    return null;
  }
}

export async function resolveFreshAccessToken(forceRefresh = false) {
  const localToken = readLocalAccessToken();
  const expMs = localToken ? decodeJwtExpMs(localToken) : null;
  const isFresh = Boolean(localToken && (!expMs || expMs - Date.now() > 60_000));
  if (!forceRefresh && isFresh) return localToken;

  try {
    const mod = await import('../supabase');
    const sb = mod?.supabase;
    if (sb?.auth) {
      if (forceRefresh && typeof sb.auth.refreshSession === 'function') {
        const { data } = await sb.auth.refreshSession();
        if (data?.session?.access_token) return data.session.access_token;
      }
      if (typeof sb.auth.getSession === 'function') {
        const { data } = await sb.auth.getSession();
        const tok = data?.session?.access_token || null;
        const tokExp = tok ? decodeJwtExpMs(tok) : null;
        if (tok && (!tokExp || tokExp - Date.now() > 30_000)) return tok;
      }
      if (typeof sb.auth.refreshSession === 'function') {
        const { data } = await sb.auth.refreshSession();
        if (data?.session?.access_token) return data.session.access_token;
      }
    }
  } catch {
    /* fallback below */
  }
  return forceRefresh ? null : localToken;
}

export async function clearStaleAdminAuthAndRedirect(targetPath) {
  try {
    const mod = await import('../supabase');
    if (mod?.supabase?.auth?.signOut) {
      await mod.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  } catch {
    /* non-blocking */
  }
  try {
    localStorage.removeItem('smarter-poker-auth');
    localStorage.removeItem('sp-cached-header-user');
  } catch {
    /* non-blocking */
  }
  if (typeof window === 'undefined') return;
  const currentSearch = window.location?.search || '';
  const fallbackPath = targetPath || `${window.location.pathname || '/admin/signup-health'}${currentSearch}`;
  const hash = window.location?.hash && !fallbackPath.includes('#') ? window.location.hash : '';
  window.location.replace(
    '/auth/login?authError=no_session&redirect=' + encodeURIComponent(`${fallbackPath}${hash}`)
  );
}

export function buildAdminMfaHref(requiresEnrollment, nextPath) {
  const safeNext =
    nextPath ||
    (typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search || ''}${window.location.hash || ''}`
      : '/admin/signup-health');
  const encoded = encodeURIComponent(safeNext);
  if (requiresEnrollment) {
    return `/hub/settings?section=account&enroll=2fa&next=${encoded}`;
  }
  return `/auth/mfa?stepUp=1&next=${encoded}`;
}

export async function adminFetch(url, options = {}) {
  const {
    timeoutMs = 20_000,
    redirectOn401 = true,
    redirectPath = null,
    headers: rawHeaders = {},
    signal: externalSignal,
    ...rest
  } = options;

  let token = await resolveFreshAccessToken(false);
  if (!token) {
    if (redirectOn401) {
      await clearStaleAdminAuthAndRedirect(redirectPath);
    }
    return { response: null, redirected: redirectOn401, tokenMissing: true };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let onExternalAbort = null;
  if (controller && externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else if (typeof externalSignal.addEventListener === 'function') {
      onExternalAbort = () => controller.abort();
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const signal = controller ? controller.signal : externalSignal;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;

  const exec = (bearer) => fetch(url, {
    ...rest,
    credentials: 'include',
    headers: {
      ...rawHeaders,
      Authorization: `Bearer ${bearer}`,
    },
    ...(signal ? { signal } : {}),
  });

  try {
    let response = await exec(token);
    if (response.status === 401) {
      const refreshed = await resolveFreshAccessToken(true);
      if (refreshed && refreshed !== token) {
        token = refreshed;
        response = await exec(token);
      }
    }
    if (response.status === 401 && redirectOn401) {
      await clearStaleAdminAuthAndRedirect(redirectPath);
      return { response, redirected: true, tokenMissing: false };
    }
    return { response, redirected: false, tokenMissing: false };
  } finally {
    if (timer) clearTimeout(timer);
    if (onExternalAbort && externalSignal && typeof externalSignal.removeEventListener === 'function') {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function copyTextWithFallback(value) {
  const text = String(value ?? '');
  const domFallback = () => {
    if (typeof document === 'undefined' || !document.body) return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    let copied = false;
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      copied = typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      ta.remove();
    }
    return copied;
  };

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => domFallback());
  }
  return Promise.resolve(domFallback());
}
