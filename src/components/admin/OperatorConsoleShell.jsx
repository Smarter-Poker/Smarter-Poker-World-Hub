import Head from 'next/head';
import { useRouter } from 'next/router';
import OperatorGlyph from './OperatorGlyph';
import { operatorConsoleLabel } from './operatorConsoleRoutes';
import { LAST_ROUTE_KEY } from '../../lib/resumeRoute';
import styles from './OperatorConsoleShell.module.css';

function clearTrappedAdminLastRoute() {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LAST_ROUTE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const savedPath = typeof parsed?.path === 'string' ? parsed.path : '';
    const pathname = savedPath.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
    if (/^\/(?:admin|hub\/admin)(\/|$)/.test(pathname)) {
      window.localStorage.removeItem(LAST_ROUTE_KEY);
    }
  } catch (_err) {
    /* storage unavailable */
  }
}

export default function OperatorConsoleShell({ children }) {
  const router = useRouter();
  const label = operatorConsoleLabel(router.pathname);

  const handleBack = () => {
    clearTrappedAdminLastRoute();
    if (typeof window === 'undefined') return;
    let sameOriginOtherPage = false;
    try {
      if (document.referrer && document.referrer.startsWith(window.location.origin + '/')) {
        const refPath = new URL(document.referrer).pathname.replace(/\/+$/, '') || '/';
        const curPath = window.location.pathname.replace(/\/+$/, '') || '/';
        sameOriginOtherPage = refPath !== curPath;
      }
    } catch (_err) {
      sameOriginOtherPage = false;
    }
    const historyIdx = Number(window.history.state?.idx);
    const hasInAppHistory =
      window.history.length > 1 &&
      ((Number.isFinite(historyIdx) && historyIdx > 0) || sameOriginOtherPage);
    if (hasInAppHistory) {
      window.history.back();
      return;
    }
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
                onClick={clearTrappedAdminLastRoute}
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
