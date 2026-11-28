/**
 * Viral Result Card & Auto-Referral Share Helper (Phase 10C)
 * ==========================================================
 * Pure zero-dependency helper for dark-social sharing of Smarter.Poker
 * interactive scorecards (Preflop GTO Quiz, Hand Matchups, Leak Finder).
 *
 * Automatically appends ?ref=<player_number> when the active browser holds
 * a signed-in Smarter.Poker session (supporting both smarter-poker-auth and
 * Supabase sb-*-auth-token keys) so organic shares compound member referrals.
 * Zero PII is ever attached to URLs (only public numeric player_number).
 */

const SITE_ORIGIN = 'https://smarter.poker';

function extractPlayerNumber(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  const candidates = [
    parsed?.user?.user_metadata?.player_number,
    parsed?.currentSession?.user?.user_metadata?.player_number,
    parsed?.session?.user?.user_metadata?.player_number,
    parsed?.player_number,
  ];
  for (const val of candidates) {
    const clean = String(val ?? '').trim();
    if (/^[A-Za-z0-9_-]{2,24}$/.test(clean)) {
      return clean;
    }
  }
  return null;
}

export function readStoredReferralCode(storageRef = null) {
  const storage =
    storageRef || (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
  if (!storage || typeof storage.getItem !== 'function') return null;

  try {
    const primary = storage.getItem('smarter-poker-auth');
    if (primary) {
      const code = extractPlayerNumber(JSON.parse(primary));
      if (code) return code;
    }
  } catch (_) {
    /* continue to sb-*-auth-token fallback */
  }

  try {
    const len = typeof storage.length === 'number' ? storage.length : 0;
    for (let i = 0; i < len; i += 1) {
      const key = typeof storage.key === 'function' ? storage.key(i) : null;
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') {
          const code = extractPlayerNumber(JSON.parse(raw));
          if (code) return code;
        }
      }
    }
  } catch (_) {
    /* ignore storage parse errors */
  }

  return null;
}

export function buildCanonicalShareUrl(pathname, params = {}, refCode = null) {
  const cleanPath = String(pathname || '/').trim();
  const normalizedPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  const url = new URL(`${SITE_ORIGIN}${normalizedPath}`);
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        url.searchParams.set(k, String(v).trim());
      }
    }
  }
  const cleanRef = String(refCode || '').trim();
  if (/^[A-Za-z0-9_-]{2,24}$/.test(cleanRef)) {
    url.searchParams.set('ref', cleanRef);
  }
  return url.toString();
}

export async function shareOrCopyCard({ url, title = 'Smarter.Poker', text = '' } = {}) {
  const safeUrl = String(url || SITE_ORIGIN).trim();
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url: safeUrl });
      return { ok: true, method: 'web-share', url: safeUrl };
    } catch (_) {
      /* user cancelled or share unavailable - fall back to clipboard */
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(safeUrl);
      return { ok: true, method: 'clipboard', url: safeUrl };
    } catch (_) {
      /* ignore clipboard refusal */
    }
  }
  return { ok: false, method: 'none', url: safeUrl };
}
