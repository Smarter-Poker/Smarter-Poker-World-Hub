import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
// Detecting a deployment and interrupting the player have different budgets.
// Use a single timestamp across builds, routes, tabs and installed-app launches.
const NOTICE_INTERVAL_MS = 2 * 60 * 60 * 1000;
const NOTICE_KEY = 'sp:pwa-update-notice:v1';
let lastNoticeAt = 0;

function rememberNotice(now) {
  lastNoticeAt = now;
  try { window.localStorage.setItem(NOTICE_KEY, String(now)); }
  catch { /* Retain the in-memory limit when site storage is unavailable. */ }
}

function canNotify(now) {
  let saved = 0;
  try { saved = Number(window.localStorage.getItem(NOTICE_KEY)); }
  catch { /* Storage may be blocked. */ }
  return ![saved, lastNoticeAt].some(at => at > 0 && at <= now && now - at < NOTICE_INTERVAL_MS);
}

const SUPPRESSED_ROUTE_RE = /^\/(?:auth|display|i)(?:\/|$)/i;

/**
 * Non-intrusive, user-initiated PWA version update pill.
 *
 * Intentionally separate from ServiceWorkerUpdater.jsx: never auto-reloads an
 * open page. Checks on visibility resume (throttled to 5 minutes) whether the
 * live /api/health commitSha advanced beyond the SHA loaded when this tab
 * opened, and surfaces a dismissible "New Version Ready" pill so mobile PWA
 * operators and players can reload cleanly in one tap without force-quitting.
 */
export default function PwaUpdatePill() {
  const router = useRouter();
  const [updateReady, setUpdateReady] = useState(false);
  const dismissedSha = useRef(null);
  const showing = useRef(false);
  const initialShaRef = useRef(null);
  const lastCheckAtRef = useRef(0);

  const pathname = router?.pathname || '';
  const suppressed = SUPPRESSED_ROUTE_RE.test(pathname);

  // Leaving a page retires its notice. Returning must pass the same cooldown.
  const route = router?.asPath || pathname;
  useEffect(() => {
    showing.current = false;
    setUpdateReady(false);
  }, [route]);

  useEffect(() => {
    if (typeof window === 'undefined' || process.env.NODE_ENV !== 'production') return undefined;
    let active = true;

    const offer = sha => {
      if (!active || suppressed || document.visibilityState !== 'visible' ||
          showing.current || dismissedSha.current === sha || !canNotify(Date.now())) return;
      rememberNotice(Date.now());
      showing.current = true;
      setUpdateReady(sha);
    };

    const checkVersion = async (force = false) => {
      if (!active) return;
      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < CHECK_INTERVAL_MS) return;
      lastCheckAtRef.current = now;
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        const sha = typeof json?.commitSha === 'string' && json.commitSha.trim() ? json.commitSha.trim() : null;
        if (!sha || !active) return;
        if (!initialShaRef.current) {
          initialShaRef.current = sha;
          return;
        }
        if (sha !== initialShaRef.current) {
          // Two windows can resume together. Serialize the shared read and write.
          if (navigator.locks?.request) await navigator.locks.request(NOTICE_KEY, () => offer(sha));
          else offer(sha);
        }
      } catch {
        /* offline or transient error - ignore */
      }
    };

    const seedTimer = setTimeout(() => { void checkVersion(true); }, 8000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      clearTimeout(seedTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [suppressed]);

  if (!updateReady || suppressed) return null;

  const retire = () => {
    rememberNotice(Date.now());
    dismissedSha.current = updateReady;
    showing.current = false;
    setUpdateReady(false);
  };

  const handleReload = async () => {
    retire();
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistration) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SP_SKIP_WAITING' });
        }
      }
    } catch {
      /* proceed with reload */
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      data-testid="pwa-update-pill"
      style={{
        position: 'fixed',
        right: 14,
        bottom: 'calc(var(--sp-bottom-nav-height, 0px) + env(safe-area-inset-bottom, 0px) + 14px)',
        zIndex: 9998,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 14px',
        background: '#0a1a2b',
        color: '#f2f7ff',
        border: '1px solid #38bdf8',
        borderRadius: 10,
        boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      <span>New Version Ready</span>
      <button
        type="button"
        onClick={handleReload}
        style={{
          background: '#1d4ed8',
          color: '#ffffff',
          border: 'none',
          borderRadius: 6,
          padding: '6px 10px',
          fontSize: 12,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        Reload Now
      </button>
      <button
        type="button"
        aria-label="Dismiss Update Notice"
        onClick={retire}
        style={{
          background: 'transparent',
          color: '#94a3b8',
          border: 'none',
          padding: '4px 6px',
          fontSize: 12,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
