/**
 * PageErrorBoundary — Global Site-Wide Crash Safeguard
 *
 * Wraps <Component> in _app.js so NO single page crash can kill the entire site.
 * If any page throws during render, this boundary catches it and shows a
 * graceful fallback with navigation options — keeping the provider tree alive.
 *
 * CRITICAL: its key decides when the whole page is thrown away and built again,
 * with everything the player typed, opened or scrolled to. Take the key from
 * usePageInstanceKey below, never straight from router.asPath.
 *
 * Usage in _app.js:
 *   const pageInstanceKey = usePageInstanceKey(pageErrorBoundaryKey, router.asPath);
 *   <PageErrorBoundary key={pageInstanceKey} resetOn={router.asPath}>
 *     <Component {...pageProps} />
 *   </PageErrorBoundary>
 */
import React from 'react';
import Router from 'next/router';
import { reportClientCrash } from '../../lib/reportClientCrash';
import { isChunkError, canAutoReload, tryStaleBundleTdzReload } from '../../lib/chunkRecovery';

/**
 * WHEN A PAGE IS BUILT AGAIN (2026-12-22).
 *
 * The key used to be the full URL, query included. So a page that tidied its own
 * address (?compose=1 removed after the composer opened, a filter written to the
 * URL) was destroyed and rebuilt under the player's hands. The post composer lost
 * what was typed in that half second, and pages were exempted one at a time as
 * each was reported.
 *
 * `shallow` is Next's own word for "the same page, only its address changed". A
 * shallow change, or a change of #hash alone, keeps the page. A real navigation
 * builds a new one, as before, even back to an address this page had earlier.
 */
export function nextPageInstance(current, key, asPath, shallow) {
    if (asPath === current.asPath && key === current.key) return current;
    const path = (value) => String(value).split(/[?#]/, 1)[0];
    const withoutHash = (value) => String(value).split('#', 1)[0];
    const samePage = path(asPath) === path(current.asPath)
        && (key === current.key || shallow || withoutHash(asPath) === withoutHash(current.asPath));
    return { key, asPath, build: samePage ? current.build : current.build + 1 };
}

const useBrowserLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

export function usePageInstanceKey(key, asPath) {
    const shallow = React.useRef(false);
    const instance = React.useRef({ key, asPath, build: 0 });
    // A layout effect, so it listens before any page effect can navigate.
    useBrowserLayoutEffect(() => {
        const started = (_url, options) => { shallow.current = options?.shallow === true; };
        Router.events.on('routeChangeStart', started);
        return () => Router.events.off('routeChangeStart', started);
    }, []);
    instance.current = nextPageInstance(instance.current, key, asPath, shallow.current);
    return `page-${instance.current.build}`;
}

export default class PageErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null, recovering: false };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({ errorInfo });

        // Durable report. reportClientCrash does the console.warn and the
        // sessionStorage mirror this method used to do inline, AND POSTs to
        // /api/client-crash, which writes public.client_crash_log.
        try {
            reportClientCrash({
                boundary: 'page',
                section: typeof window !== 'undefined' ? window.location.pathname : 'SSR',
                error,
                componentStack: errorInfo?.componentStack,
            });
        } catch (_) { console.warn('[PageErrorBoundary] crash reporting failed:', _?.message || _); }

        // Same reasoning as HubErrorBoundary: a chunk that 404s after a deploy
        // is recoverable by reloading, and a boundary-caught error never
        // reaches ChunkLoadRecovery's window listeners.
        try {
            if (isChunkError(error) && canAutoReload() && typeof window !== 'undefined') {
                this.setState({ recovering: true });
                setTimeout(() => window.location.reload(), 1200);
            } else {
                void tryStaleBundleTdzReload(error, {
                    onBeforeReload: () => this.setState({ recovering: true }),
                });
            }
        } catch (_) { console.warn('[PageErrorBoundary] chunk recovery failed:', _?.message || _); }

    }

    // A page that is kept still leaves its crash screen when its address changes.
    componentDidUpdate(previous) {
        if (this.state.hasError && previous.resetOn !== this.props.resetOn) this.handleRetry();
    }

    handleRetry = () => {
        this.setState({ hasError: false, error: null, errorInfo: null, recovering: false });
    };

    handleGoHome = () => {
        if (typeof window !== 'undefined') {
            window.top.location.href = '/hub';
        }
    };

    render() {
        if (this.state.hasError) {
            // If a custom fallback was provided, use it
            if (this.props.fallback) return this.props.fallback;

            return (
                <div style={{
                    minHeight: '100vh',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#0a0a0f',
                    color: '#e4e6eb',
                    fontFamily: 'Rajdhani, "Segoe UI", sans-serif',
                    gap: 24,
                    padding: 32,
                    textAlign: 'center',
                }}>
                    {/* Shield icon indicating crash was contained */}
                    <div style={{
                        width: 80, height: 80, borderRadius: '50%',
                        background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                        border: '2px solid #ff6b6b44',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 36,
                    }}>
                        🛡️
                    </div>

                    <div>
                        <h2 style={{ color: this.state.recovering ? '#38bdf8' : '#ff6b6b', fontSize: 20, margin: '0 0 8px', fontWeight: 700 }}>
                            {this.state.recovering ? 'Updating To Latest Version...' : 'This Page Hit A Snag'}
                        </h2>
                        <p style={{ color: '#8a8d91', fontSize: 14, maxWidth: 420, margin: '0 auto 24px', lineHeight: 1.5 }}>
                            {this.state.recovering
                                ? 'A New Release Just Landed. Refreshing Automatically...'
                                : 'Something Went Wrong On This Page, But The Rest Of The Site Is Running Normally. You Can Try Again Or Head Back To The Hub.'}
                        </p>
                    </div>

                    <div style={{ display: 'flex', gap: 12 }}>
                        <button
                            onClick={this.handleRetry}
                            style={{
                                background: '#1877f2',
                                color: '#fff',
                                border: 'none',
                                borderRadius: 8,
                                padding: '10px 24px',
                                fontSize: 14,
                                fontWeight: 600,
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                            }}
                        >
                            Try Again
                        </button>
                        <button
                            onClick={this.handleGoHome}
                            style={{
                                background: '#3a3b3c',
                                color: '#e4e6eb',
                                border: 'none',
                                borderRadius: 8,
                                padding: '10px 24px',
                                fontSize: 14,
                                fontWeight: 600,
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                            }}
                        >
                            Go To Hub
                        </button>
                    </div>

                    {/* AUDIT-11: error details now visible in PRODUCTION too. Dan
                         has been seeing this fallback on his iPhone with no idea
                         what threw, including the component stack,
                         dev-only made the actual error invisible. Show it directly
                         so the next time it fires he can read/screenshot the cause. */}
                    {this.state.error && (
                        <details open style={{
                            marginTop: 16,
                            maxWidth: 700,
                            width: '100%',
                            textAlign: 'left',
                        }}>
                            <summary style={{
                                color: '#ff6b6b',
                                cursor: 'pointer',
                                fontSize: 13,
                                fontWeight: 600,
                                marginBottom: 8,
                            }}>
                                Error Details (Tap To Copy)
                            </summary>
                            <pre
                                onClick={() => {
                                    try {
                                        const txt = String(this.state.error) + '\n\n' + (this.state.errorInfo?.componentStack || '');
                                        navigator.clipboard.writeText(txt);
                                    } catch (_) {}
                                }}
                                style={{
                                    padding: 16,
                                    background: '#1a0000',
                                    border: '1px solid #ff000044',
                                    borderRadius: 8,
                                    color: '#ff6b6b',
                                    fontSize: 11,
                                    overflowX: 'auto',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                    cursor: 'copy',
                                }}>
                                {String(this.state.error)}
                                {this.state.errorInfo?.componentStack && (
                                    '\n\nComponent Stack:\n' + this.state.errorInfo.componentStack
                                )}
                            </pre>
                        </details>
                    )}
                </div>
            );
        }

        return this.props.children;
    }
}
