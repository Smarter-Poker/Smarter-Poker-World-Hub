import { useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import OperatorGlyph from './OperatorGlyph';
import { operatorConsoleLabel } from './operatorConsoleRoutes';
import { LAST_ROUTE_KEY, recordLastRoute } from '../../lib/resumeRoute';
import styles from './OperatorConsoleShell.module.css';

const TRAPPED_OPERATOR_RE = /^\/(?:admin|hub\/admin|horses)(\/|$)/i;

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

  useEffect(() => {
    clearTrappedAdminLastRoute();
  }, [router.asPath]);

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
        router.events?.off?.('routeChangeStart', cleanup);
      };
      window.addEventListener('pagehide', cleanup, { once: true });
      window.addEventListener('beforeunload', cleanup, { once: true });
      router.events?.on?.('routeChangeStart', cleanup);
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

  return (
    <>
      <Head>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <div className={styles.shell} data-admin-console="club-arena">
        <div className={styles.topChrome}>
          <div className={styles.frameRail} aria-hidden="true">
            <span className={styles.fastener} />
            <span className={styles.trace} />
            <span className={styles.emblem}><OperatorGlyph kind="shield" size={18} /></span>
            <span className={styles.trace} />
            <span className={styles.fastener} />
          </div>
          <div className={styles.identityRail}>
            <nav className={styles.navActions} aria-label="Operator Console Navigation">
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
            </nav>
            <span className={styles.systemName}>Club Arena Console</span>
            <span className={styles.routeName}>{label}</span>
            <span className={styles.liveState}><i aria-hidden="true" /> Operator Workspace</span>
          </div>
        </div>
        <div className={styles.stage}>{children}</div>
      </div>
    </>
  );
}
