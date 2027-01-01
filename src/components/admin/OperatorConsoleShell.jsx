import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import OperatorGlyph from './OperatorGlyph';
import { operatorConsoleLabel } from './operatorConsoleRoutes';
import { LAST_ROUTE_KEY, recordLastRoute } from '../../lib/resumeRoute';
import { buildAdminMfaHref, decodeJwtSub, resolveFreshAccessToken } from '../../lib/admin/adminClientFetch';
import styles from './OperatorConsoleShell.module.css';

const TRAPPED_OPERATOR_RE = /^\/(?:admin|hub\/admin|horses)(\/|$)/i;
const MFA_CACHE_KEY = 'sp:admin-mfa-pill';
const MFA_CACHE_TTL_MS = 5 * 60 * 1000;

const CONSOLE_NAV_ITEMS = [
  { href: '/admin/signup-health', label: 'Signup Health' },
  { href: '/admin/signup-attribution', label: 'Where Signups Come From' },
  { href: '/admin/arena-onboarding', label: 'Arena Onboarding' },
  { href: '/admin/hub-navigation', label: 'Where Players Go' },
  { href: '/admin/auth-health', label: 'Auth Health' },
  { href: '/admin/vip-operations', label: 'VIP Operations' },
  { href: '/admin/leads', label: 'Facebook Leads CRM' },
  { href: '/admin/push-health', label: 'Push Health' },
  { href: '/admin/notification-health', label: 'Notification Health' },
  { href: '/admin/favorite-reminders', label: 'Favorite Reminders' },
  { href: '/admin/newsletter', label: 'Newsletter' },
  { href: '/admin/academy-analytics', label: 'Academy Analytics' },
  { href: '/admin/trivia-pool', label: 'Trivia Pool' },
  { href: '/admin/trivia-operations', label: 'Trivia Operations' },
  { href: '/admin/venue-integrity', label: 'Venue Integrity' },
  { href: '/admin/venue-reports', label: 'Venue Reports' },
  { href: '/hub/admin/diamond-liability', label: 'Diamond Liability' },
  { href: '/hub/admin/daily-content', label: 'Daily Content' },
  { href: '/hub/admin/home-game-operations', label: 'Home Game Ops' },
  { href: '/hub/admin/pnm-search-gaps', label: 'PNM Search Gaps' },
  { href: '/hub/admin/video-operations', label: 'Video Operations' },
  { href: '/hub/admin/video-editorial', label: 'Video Editorial' },
  { href: '/hub/admin/video-sources', label: 'Video Sources' },
  { href: '/hub/admin/video-native-studio', label: 'Video Native Studio' },
  { href: '/hub/admin/video-rights-moderation', label: 'Video Rights' },
  { href: '/admin', label: 'Stable Admin' },
  { href: '/hub', label: 'World Hub', isExit: true },
];

function clearTrappedAdminLastRoute() {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LAST_ROUTE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const savedPath = typeof parsed?.path === 'string' ? parsed.path : '';
    const pathname = savedPath.split(/[?#]/, 1)[0].replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
    if (TRAPPED_OPERATOR_RE.test(pathname)) {
      window.localStorage.removeItem(LAST_ROUTE_KEY);
    }
  } catch (_err) {
    /* storage unavailable */
  }
}

export default function OperatorConsoleShell({ children }) {
  const router = useRouter();
  const label = operatorConsoleLabel(router.pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mfaState, setMfaState] = useState(null); // 'ready' | 'verify' | 'enroll' | null
  const switcherRef = useRef(null);

  useEffect(() => {
    clearTrappedAdminLastRoute();
    setMenuOpen(false);
  }, [router.asPath]);

  useEffect(() => {
    if (!menuOpen || typeof document === 'undefined') return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const onPointerDown = (event) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    let active = true;
    if (typeof window === 'undefined') return undefined;
    (async () => {
      try {
        const token = await resolveFreshAccessToken(false);
        if (!token || !active) return;
        const currentSub = decodeJwtSub(token);
        try {
          const cachedRaw = window.sessionStorage.getItem(MFA_CACHE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            const subMatches = !currentSub || (cached.sub && cached.sub === currentSub);
            if (cached && subMatches && Number.isFinite(cached.expiresAt) && Date.now() < cached.expiresAt && cached.state) {
              setMfaState(cached.state);
              return;
            }
          }
        } catch (_err) {
          /* storage unavailable */
        }
        const res = await fetch('/api/auth/mfa/check-trusted', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        });
        if (!res.ok || !active) return;
        const json = await res.json().catch(() => null);
        if (!json || !active) return;
        const nextState = json.mfaEnabled
          ? (json.trusted ? 'ready' : 'verify')
          : 'enroll';
        setMfaState(nextState);
        try {
          window.sessionStorage.setItem(MFA_CACHE_KEY, JSON.stringify({
            sub: currentSub || null,
            state: nextState,
            expiresAt: Date.now() + MFA_CACHE_TTL_MS,
          }));
        } catch (_err) {
          /* ignore */
        }
      } catch (_err) {
        /* non-blocking */
      }
    })();
    return () => {
      active = false;
    };
  }, [router.pathname]);

  const handleHubExit = () => {
    clearTrappedAdminLastRoute();
    recordLastRoute('/hub');
  };

  const handleBack = () => {
    clearTrappedAdminLastRoute();
    if (typeof window === 'undefined') return;
    const startPath = window.location.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
    let sameOriginOtherPage = false;
    try {
      if (document.referrer && document.referrer.startsWith(window.location.origin + '/')) {
        const refPath = new URL(document.referrer).pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
        sameOriginOtherPage = refPath !== startPath && !/^\/auth(\/|$)/i.test(refPath);
      }
    } catch (_err) {
      sameOriginOtherPage = false;
    }
    const historyIdx = Number(window.history.state?.idx);
    const hasInAppHistory =
      window.history.length > 1 &&
      ((Number.isFinite(historyIdx) && historyIdx > 0) || sameOriginOtherPage);
    if (hasInAppHistory) {
      let settled = false;
      const cleanup = () => {
        settled = true;
        window.removeEventListener('pagehide', cleanup);
        window.removeEventListener('beforeunload', cleanup);
        router.events?.off?.('routeChangeStart', onRouteStart);
      };
      const onRouteStart = (nextUrl) => {
        const cleanNext = String(nextUrl || '').split(/[?#]/, 1)[0];
        if (/^\/auth(\/|$)/i.test(cleanNext)) {
          // Never bounce Back into /auth/mfa (which auto-texts a new SMS code) or /auth/login.
          cleanup();
          recordLastRoute('/hub');
          window.location.assign('/hub');
          return;
        }
        cleanup();
      };
      window.addEventListener('pagehide', cleanup, { once: true });
      window.addEventListener('beforeunload', cleanup, { once: true });
      router.events?.on?.('routeChangeStart', onRouteStart);
      window.history.back();
      window.setTimeout(() => {
        if (settled) return;
        cleanup();
        const nowPath = window.location.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
        if (nowPath === startPath || /^\/auth(\/|$)/i.test(nowPath)) {
          recordLastRoute('/hub');
          window.location.assign('/hub');
        }
      }, 350);
      return;
    }
    recordLastRoute('/hub');
    window.location.assign('/hub');
  };

  const currentPath = router.asPath || router.pathname || '/admin/signup-health';
  const hasHubHeader = /^\/hub\/admin(\/|$)/i.test(router.pathname || '');

  return (
    <>
      <Head>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <div
        className={styles.shell}
        data-admin-console="club-arena"
        data-has-hub-header={hasHubHeader ? 'true' : undefined}
      >
        <div className={styles.topChrome}>
          <div className={styles.frameRail} aria-hidden="true">
            <span className={styles.fastener} />
            <span className={styles.trace} />
            <span className={styles.emblem}><OperatorGlyph kind="shield" size={18} /></span>
            <span className={styles.trace} />
            <span className={styles.fastener} />
          </div>
          <div className={styles.identityRail}>
            <nav className={styles.navActions} aria-label="Operator Console Navigation" ref={switcherRef}>
              <button
                type="button"
                className={styles.navBtn}
                onClick={handleBack}
                aria-label="Go Back"
              >
                <OperatorGlyph kind="back" size={14} />
                <span>Back</span>
              </button>
              <a
                href="/hub"
                className={styles.hubLink}
                onClick={handleHubExit}
              >
                Hub
              </a>
              <div className={styles.switcherWrap}>
                <button
                  type="button"
                  className={styles.switcherBtn}
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-expanded={menuOpen}
                  aria-controls="operator-console-switcher"
                  aria-haspopup="menu"
                >
                  Consoles
                </button>
                {menuOpen && (
                  <div
                    id="operator-console-switcher"
                    role="menu"
                    aria-label="Operator Consoles"
                    className={styles.switcherMenu}
                  >
                    {CONSOLE_NAV_ITEMS.map((item) => {
                      const activeItem = router.pathname === item.href;
                      return (
                        <a
                          key={item.href}
                          href={item.href}
                          role="menuitem"
                          aria-current={activeItem ? 'page' : undefined}
                          className={activeItem ? `${styles.switcherItem} ${styles.switcherItemActive}` : styles.switcherItem}
                          onClick={() => {
                            setMenuOpen(false);
                            if (item.isExit) handleHubExit();
                          }}
                        >
                          {item.label}
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            </nav>
            <span className={styles.systemName}>Club Arena Console</span>
            <span className={styles.routeName}>{label}</span>
            {mfaState === 'ready' && (
              <span className={styles.mfaReady} title="Second-Factor Session Active">2FA Ready</span>
            )}
            {mfaState === 'verify' && (
              <a href={buildAdminMfaHref(false, currentPath)} className={styles.mfaAction}>Verify 2FA</a>
            )}
            {mfaState === 'enroll' && (
              <a href={buildAdminMfaHref(true, currentPath)} className={styles.mfaAction}>Enroll 2FA</a>
            )}
            <span className={styles.liveState}><i aria-hidden="true" /> Operator Workspace</span>
          </div>
        </div>
        <div className={styles.stage}>{children}</div>
      </div>
    </>
  );
}
