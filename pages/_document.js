/**
 * GLOBAL DOCUMENT — Applies to ALL pages automatically
 * Sets viewport meta tag for proper mobile scaling across all devices
 */

import Document, { Html, Head, Main, NextScript } from 'next/document';
import { getWorldFromPath } from '../src/components/WorldThemeProvider';
import { getSupabaseOrigin, getStorageCdnBaseUrl } from '../src/lib/storageUrl';
import { isMagazineCriticalCssRoute, fullCssLoaderScript } from '../src/lib/magazine/magazineCriticalCssRoutes.mjs';

export default class MyDocument extends Document {
    // WORLD CLASS IN THE SERVER HTML (2026-10-16). WorldThemeProvider adds
    // `world-<id>` to <body> in an effect, so every `body.world-*` rule (the
    // training hero size, world fonts, footer and header art) applied only
    // after hydration, repainting each world page at that moment and pushing
    // its Largest Contentful Paint there. Render the same class from the
    // route's pathname here; the provider's effect then finds it already set
    // and keeps owning it across client navigation.
    static async getInitialProps(ctx) {
        const initialProps = await Document.getInitialProps(ctx);
        const worldId = getWorldFromPath(ctx.pathname || '');
        const worldBodyClass = worldId ? `world-${worldId}` : undefined;
        // MAGAZINE ROUTE-SCOPED STYLESHEET (2026-12-10). Only the magazine
        // routes: collect what the rendered page uses so <Head> can inline the
        // matching rules and load the 1.2 MB site-wide sheet without blocking
        // first paint. Server-only module, loaded only on these routes. Any
        // failure leaves the page exactly as before. See
        // src/lib/magazine/magazineCriticalCss.mjs.
        let magazineCss = null;
        if (typeof window === 'undefined' && isMagazineCriticalCssRoute(ctx.pathname)) {
            try {
                const mod = await import('../src/lib/magazine/magazineCriticalCss.mjs');
                magazineCss = await mod.prepareMagazineCriticalCss({
                    html: initialProps.html,
                    extraClasses: [worldBodyClass],
                    req: ctx.req,
                });
            } catch {
                magazineCss = null;
            }
        }
        return { ...initialProps, worldBodyClass, magazineCss };
    }

    render() {
        const supabaseOrigin = getSupabaseOrigin();
        const storageCdnBaseUrl = getStorageCdnBaseUrl();
        return (
            <Html lang="en">
                <DocumentHead magazineCss={this.props.magazineCss}>
                    {/* ═══ RESOURCE HINTS — reduce connection latency ═══ */}
                    {/* Supabase: DB + storage requests start pre-connecting immediately */}
                    <link rel="preconnect" href="https://auth.smarter.poker" crossOrigin="anonymous" />
                    <link rel="dns-prefetch" href="https://auth.smarter.poker" />
                    {/* Supabase project API — every page's first DB/auth call goes here */}
                    <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
                    <link rel="dns-prefetch" href={supabaseOrigin} />
                    {storageCdnBaseUrl && (
                        <link rel="preconnect" href={storageCdnBaseUrl} crossOrigin="anonymous" />
                    )}
                    {/* No preconnect to Google Fonts: _app.js loads every font
                        through next/font, which self-hosts them under
                        /_next/static/media, so the two connections were opened
                        on every page for nothing (AEO phase 1, 2026-09-17). */}
                    {/* The dns-prefetch to cdn.onesignal.com is gone. Its comment
                        claimed the SDK was "loaded on every page"; it had not been
                        loaded by any hub page since OneSignal was retired on
                        2026-08-19, so this was warming DNS for a host nothing
                        contacted. Club Arena's index.html was still injecting the
                        real SDK until 2026-08-29 — that is removed too. */}
                    {/* iOS PWA support */}
                    {/* Route-specific icon links are owned by _app.js.
                        Let iOS derive status-bar presentation from the opaque page
                        and header backgrounds. WebKit recommends removing the legacy
                        status-bar style override: https://bugs.webkit.org/show_bug.cgi?id=317153#c2
                        Forcing "black" did not resolve the owner's Home Screen blur.
                        Native appearance still needs device verification. Guarded by
                        __tests__/mobile-header-never-faded.law.test.mjs. */}
                    <meta name="apple-mobile-web-app-capable" content="yes" />
                    <meta name="apple-mobile-web-app-title" content="Smarter.Poker" />
                    <meta name="mobile-web-app-capable" content="yes" />
                    {/* Supabase storage CDN (avatars, uploads, media) */}
                    <link rel="preconnect" href="https://storage.googleapis.com" crossOrigin="anonymous" />

                    {/* GLOBAL VIEWPORT MOVED TO _app.js per Next.js requirements */}

                    {/* ═══ GLOBAL SEO DEFAULTS ═══

                        The global <meta name="robots"> that used to live here is
                        GONE, deliberately (audit 2026-08-14). _document renders
                        outside next/head's dedupe, so every page carried TWO
                        robots tags: this one plus SEOHead's. A runtime probe
                        found duplicated `index, follow` on public pages — and,
                        far worse, on PRIVATE home-game pages this tag sat in
                        direct conflict with SEOHead's `noindex`, re-inviting
                        crawlers to the exact pages the noindex work (audit C-3)
                        exists to hide.

                        Removing it is semantically free: no robots meta at all
                        means index,follow — the default. SEOHead remains the
                        single owner of robots directives. Do not re-add one
                        here. */}
                    <meta name="author" content="Smarter.Poker" />
                    <meta name="publisher" content="Smarter Software Inc." />

                    {/* SEARCH ENGINE OWNERSHIP (AEO phase 1, 2026-09-17). These two
                        tokens are how Google Search Console and Bing Webmaster
                        Tools know smarter.poker is ours; the sitemap, index
                        coverage and Core Web Vitals reports hang off them. They
                        are public by design (every visitor's HTML carries them)
                        and they are read on every page, so removing them
                        un-verifies the property. Google also accepts the file
                        public/google4a08a61d13d67e09.html; keep both. */}
                    <meta name="google-site-verification" content="uPsE17EgFSxEEZwMy8_v87NvDJVLqnGdL4c5z2B3roE" />
                    <meta name="msvalidate.01" content="6A4ECB27751F6F74E131B598604D6175" />

                    {/* Open Graph and Twitter defaults live in _app.js. Unlike
                        _document, next/head can deduplicate and replace those
                        defaults when a route supplies its own SEOHead values. */}

                    {/* PWA settings — manifest/icons are in _app.js for route-based switching */}

                    {/* Theme color for mobile browsers */}
                    <meta name="theme-color" content="#0a0a15" />

                    {/* OpenSearch Browser Omnibox link is owned by SEOHead (next/head dedupe) to prevent duplicate rel="search" tags. */}

                    {/* Speculation Rules API: prefetches public SEO & tool routes on hover/pointerdown
                        (eagerness: moderate) for near-0ms LCP/INP in Chrome CrUX Core Web Vitals. */}
                    <script
                        type="speculationrules"
                        dangerouslySetInnerHTML={{
                            __html: JSON.stringify({
                                prefetch: [
                                    {
                                        source: 'document',
                                        where: {
                                            and: [
                                                {
                                                    or: [
                                                        { href_matches: '/tools/*' },
                                                        { href_matches: '/learn/*' },
                                                        { href_matches: '/glossary/*' },
                                                        { href_matches: '/compare/*' },
                                                        { href_matches: '/rules/*' },
                                                        { href_matches: '/games/*' },
                                                        { href_matches: '/poker-rooms/*' },
                                                        { href_matches: '/poker-series/*' },
                                                        { href_matches: '/research/*' },
                                                        { href_matches: '/hub/poker-near-me/*' },
                                                        { href_matches: '/hub/training*' },
                                                    ],
                                                },
                                                { not: { href_matches: '/api/*' } },
                                                { not: { href_matches: '/auth/*' } },
                                                { not: { href_matches: '/admin/*' } },
                                                { not: { href_matches: '/*\\?*' } },
                                            ],
                                        },
                                        eagerness: 'moderate',
                                    },
                                ],
                            }),
                        }}
                    />

                    {/* OpenCV removed from _document.js — load lazily in the specific component that needs it (Toke Tracker). See: pages/hub/bankroll-manager.js or wherever the receipt scanner lives. */}

                    {/* ═══ THE APP REOPENS WHERE YOU LEFT IT (Dan 2026-09-13) ═══════
                         Dan, verbatim: "Smarter.poker app should ALWAYS open back up
                         from exactly where you left off and inside of on the page you
                         left off on. Not just back to the world hub."

                         WHY /hub: public/manifest.json declares start_url /hub with
                         display standalone. iOS relaunches a standalone web app at
                         start_url whenever it has discarded the page (a call, memory
                         pressure, a day in the background). Nothing recorded where the
                         player was, so every relaunch landed on the World Hub.

                         WHAT RECORDS IT: pages/_app.js (installLastRouteRecorder) and
                         Club Arena, on the same origin, both write
                         localStorage['sp:last-route'] = {path, at} on every route
                         change and on pagehide, and sessionStorage['sp:session-alive']
                         = '1'. Never for /auth, error pages or the root. The
                         Hub IS recorded (Dan 2026-10-24): it is the default, and a
                         player who closes the app on the Hub reopens on the Hub.
                         Leaving it out is what pinned every launch to Settings,
                         the page players install from. No age limit: "ANYTIME".

                         LAUNCH vs NAVIGATION: sessionStorage survives in-app
                         navigation and dies with a killed PWA, so an empty
                         'sp:session-alive' means this is a fresh launch. A same-origin
                         referrer means the player tapped their way to /hub on purpose
                         (or a page reloaded), and is left alone. Both must agree.

                         location.replace, not assign: /hub never enters history, so
                         Back from the restored page does not bounce through it.

                         AUTH: an expired session is fine. The destination's own auth
                         guard redirects to /auth/login with a redirect param, which is
                         still "where you left off" once the player signs back in.

                         Runs before React on purpose: the point is to leave /hub
                         before it paints. Every step is wrapped, storage can be
                         absent or refused, and any failure simply shows /hub.
                    ═══════════════════════════════════════════════════════════════ */}
                    <script dangerouslySetInnerHTML={{
                        __html: `
                            (function () {
                                try {
                                    var LAST_ROUTE_KEY = 'sp:last-route';
                                    var SESSION_ALIVE_KEY = 'sp:session-alive';
                                    var here = location.pathname.replace(/\\/+$/, '');
                                    if (here !== '/hub' || location.search || location.hash) return;
                                    var standalone = navigator.standalone === true ||
                                        (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
                                    if (!standalone) return;
                                    if (sessionStorage.getItem(SESSION_ALIVE_KEY)) return;
                                    var ref = document.referrer || '';
                                    if (ref && ref.indexOf(location.origin + '/') === 0) return;
                                    var raw = localStorage.getItem(LAST_ROUTE_KEY);
                                    if (!raw) return;
                                    var rec = JSON.parse(raw);
                                    if (!rec || typeof rec.path !== 'string') return;
                                    var path = rec.path;
                                    if (path.charAt(0) !== '/' || path.charAt(1) === '/') return;
                                    if (path.indexOf('authError=') !== -1) return;
                                    var pathname = path.split(/[?#]/)[0].replace(/\\/+$/, '') || '/';
                                    if (pathname === '/' || pathname === '/hub') return;
                                    if (/^\\/auth(\\/|$)/.test(pathname)) return;
                                    if (/^\\/(404|500|_error)(\\/|$)/.test(pathname)) return;
                                    sessionStorage.setItem(SESSION_ALIVE_KEY, '1');
                                    location.replace(path);
                                } catch (err) { /* storage unavailable or refused: show /hub */ }
                            })();
                        `
                    }} />

                    {/* ═══ PWA STALE CACHE BUSTER ═════════════════════════════════
                         If Vercel deployed a new build, old PWA service workers
                         will try to request obsolete Next.js chunk files, getting 404s
                         and causing a blank white screen. This interceptor catches
                         script load failures, clears caches, and hard-reloads.

                         ONLY A MISSING CHUNK IS STALE (2026-11-27). A chunk also fails
                         when the connection drops - a route prefetch, a lazy panel -
                         and this used to treat that as a stale build: it deleted every
                         cache (the offline copy the PWA needs most right then) and
                         reloaded into the browser's offline page. Found by the Bankroll
                         Export offline spec: going offline on /hub/bankroll-manager/export
                         prefetched the dashboard chunk, it failed, and the page was
                         replaced by ERR_INTERNET_DISCONNECTED. Now: offline does
                         nothing, and online the chunk URL is asked directly; only a
                         404 or 410 (the build really is gone) busts the cache.
                    ═══════════════════════════════════════════════════════════════ */}
                    <script dangerouslySetInnerHTML={{
                        __html: `
                            window.addEventListener('error', function(e) {
                                if (e.target && e.target.tagName === 'SCRIPT') {
                                    var src = e.target.src || '';
                                    if (src.includes('_next/static/chunks')) {
                                        if (navigator.onLine === false) return;
                                        var bust = function() {
                                        try {
                                            if (sessionStorage.getItem('reloaded_stale_chunk')) {
                                                console.warn('Already attempted reload. Halting to prevent infinite loop.');
                                                return;
                                            }
                                            sessionStorage.setItem('reloaded_stale_chunk', '1');
                                        } catch (err) { return; }
                                        console.warn('Stale chunk failed. Clearing caches and reloading...');

                                        // PUSH FIX (2026-08-19): this used to unregister EVERY service
                                        // worker, which destroys the PushSubscription the PWA worker owns.
                                        // Stale chunks are fixed by clearing CACHES, not by unregistering
                                        // the worker, so we now delete caches and leave /sw.js alone.
                                        // Foreign workers (legacy OneSignal, old scopes) are still removed.
                                        var done = function() { window.location.reload(true); };
                                        var work = [];
                                        try {
                                            if (window.caches && caches.keys) {
                                                work.push(caches.keys().then(function(keys) {
                                                    return Promise.all(keys.map(function(k) { return caches.delete(k); }));
                                                }));
                                            }
                                        } catch (err) { /* caches unavailable */ }
                                        if ('serviceWorker' in navigator) {
                                            work.push(navigator.serviceWorker.getRegistrations().then(function(regs) {
                                                var promises = [];
                                                for (var i = 0; i < regs.length; i++) {
                                                    var r = regs[i];
                                                    var w = r.active || r.waiting || r.installing;
                                                    var u = (w && w.scriptURL) || '';
                                                    // Unknown state: leave it alone rather than fail open.
                                                    if (!u || /\\/sw\\.js(\\?|$)/.test(u)) continue;
                                                    promises.push(r.unregister());
                                                }
                                                return Promise.all(promises);
                                            }));
                                        }
                                        Promise.all(work).then(done, done);
                                        };
                                        // A network failure is not a stale build: only the
                                        // server saying the chunk is gone is.
                                        try {
                                            fetch(src, { method: 'HEAD', cache: 'no-store' }).then(function(res) {
                                                if (res.status === 404 || res.status === 410) bust();
                                            }, function() { /* no connection: keep the page and its caches */ });
                                        } catch (err) { /* fetch unavailable: keep the page */ }
                                    }
                                }
                            }, true);
                        `
                    }} />
                </DocumentHead>
                <body className={this.props.worldBodyClass}>
                    {/* ═══ NUCLEAR CSS FAILSAFE ═══════════════════════════════════
                         next/font/google wraps content in visibility:hidden during SSR.
                         Client JS is supposed to swap it to visible during hydration.
                         If JS fails (stale PWA cache, chunk error, JS crash), the page
                         stays PERMANENTLY INVISIBLE — producing blank white screens.
                         
                         This pure-CSS animation forces visibility after 2 seconds,
                         guaranteeing content shows even if JavaScript completely fails.
                         The 2s delay avoids FOUC during normal fast hydration.
                    ═══════════════════════════════════════════════════════════════ */}
                    <style dangerouslySetInnerHTML={{
                        __html: `
                        @keyframes forceVisible {
                            /* Priority declarations are invalid inside CSS
                               keyframes and WebKit discards them entirely. */
                            to { visibility: visible; opacity: 1; }
                        }
                        #__next > div:not([class])[style*="visibility:hidden"],
                        #__next > div:not([class])[style*="visibility: hidden"],
                        #__next > div > div:not([class])[style*="visibility:hidden"],
                        #__next > div > div:not([class])[style*="visibility: hidden"] {
                            animation: forceVisible 0s forwards;
                            animation-delay: 2s;
                        }
                        /* Also override the data-next-hide-fouc body display:none */
                        @keyframes forceDisplay {
                            to { display: block; }
                        }
                        body[style*="display:none"],
                        body[style*="display: none"] {
                            animation: forceDisplay 0s forwards;
                            animation-delay: 2s;
                        }
                    `}} />
                    <Main />
                    <NextScript />
                </body>
            </Html>
        );
    }
}

/**
 * Next's <Head>, except on the magazine routes when a trimmed stylesheet is
 * ready: there the site-wide CSS chunk is inlined as just the rules the page
 * uses, and the full chunk loads without blocking first paint, inserted at the
 * same place in <head> so the cascade order is unchanged. Every other route,
 * and any magazine request without a ready trimmed sheet, renders Next's own
 * stylesheet links untouched.
 */
function DocumentHead({ magazineCss, children }) {
    if (!magazineCss) return <Head>{children}</Head>;
    const MagazineHead = magazineCriticalCssHead(magazineCss);
    return <MagazineHead>{children}</MagazineHead>;
}

function magazineCriticalCssHead(magazineCss) {
    return class MagazineCriticalCssHead extends Head {
        getCssLinks(files) {
            const plan = magazineCss.plan(files.sharedFiles.filter((f) => f.endsWith('.css')));
            if (!plan) return super.getCssLinks(files);
            const { assetPrefix = '', cssAssetQueryString = '' } = this.context;
            const href = (file) => `${assetPrefix}/_next/${file}${cssAssetQueryString}`;
            const deferred = new Set(plan.deferredFiles);
            const rest = super.getCssLinks({
                ...files,
                allFiles: files.allFiles.filter((f) => !deferred.has(f)),
                sharedFiles: files.sharedFiles.filter((f) => !deferred.has(f)),
            }) || [];
            const hrefs = plan.deferredFiles.map(href);
            return [
                <style
                    key="magazine-critical-css"
                    id="magazine-critical-css"
                    nonce={this.props.nonce}
                    dangerouslySetInnerHTML={{ __html: plan.css }}
                />,
                <script
                    key="magazine-full-css"
                    nonce={this.props.nonce}
                    dangerouslySetInnerHTML={{ __html: fullCssLoaderScript(hrefs) }}
                />,
                <noscript key="magazine-full-css-noscript">
                    {hrefs.map((h) => <link key={h} rel="stylesheet" href={h} />)}
                </noscript>,
                ...rest,
            ];
        }
    };
}
