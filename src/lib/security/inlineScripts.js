/**
 * THE INLINE SCRIPTS THE SITE SERVES, IN ONE PLACE (2026-12-10).
 *
 * Every executable inline <script> this site renders is defined here, and
 * nowhere else, because two things must agree on its exact bytes:
 *
 *   - pages/_document.js, which renders it;
 *   - next.config.js, whose Content-Security-Policy names each one by its
 *     sha256 hash instead of allowing every inline script ('unsafe-inline').
 *
 * A hash is of the exact text. Written twice, the first edit to one copy would
 * make the policy refuse the script (or, in report-only, report it on every
 * page). Written once, an edit here changes the rendered script and its hash
 * together. __tests__/inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs
 * pins that _document renders only these and that the policy lists their
 * hashes.
 *
 * The magazine stylesheet loader used to build its script around the list of
 * stylesheet URLs, so its text (and hash) changed with every build. It now
 * reads the list from the trimmed sheet's data-full-css attribute, and its
 * text is constant.
 *
 * CommonJS on purpose: next.config.js requires it.
 */

const crypto = require('crypto');

// Speculation Rules (type="speculationrules"): an inline script for CSP
// purposes, so it is hashed like the others. Prefetches public SEO and tool
// routes on hover/pointerdown. Rationale in _document.js.
const SPECULATION_RULES_SCRIPT = JSON.stringify({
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
                            });

// THE APP REOPENS WHERE YOU LEFT IT (Dan 2026-09-13). Rationale in _document.js.
const LAST_ROUTE_RESTORE_SCRIPT = `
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
                                    if (path.charAt(0) !== '/' || path.charAt(1) === '/' || path.indexOf('\\\\') !== -1) return;
                                    if (path.indexOf('authError=') !== -1) return;
                                    var pathname = path.split(/[?#]/)[0].replace(/\\/{2,}/g, '/').replace(/\\/+$/, '').toLowerCase() || '/';
                                    if (pathname === '/' || pathname === '/hub') return;
                                    if (/^\\/auth(\\/|$)/i.test(pathname)) return;
                                    if (/^\\/(?:admin|hub\\/admin|horses)(\\/|$)/i.test(pathname)) {
                                        try { localStorage.removeItem(LAST_ROUTE_KEY); } catch (_e) {}
                                        return;
                                    }
                                    if (/^\\/(404|500|_error)(\\/|$)/i.test(pathname)) return;
                                    sessionStorage.setItem(SESSION_ALIVE_KEY, '1');
                                    location.replace(path);
                                } catch (err) { /* storage unavailable or refused: show /hub */ }
                            })();
                        `;

// PWA STALE CACHE BUSTER. Rationale in _document.js.
const STALE_CHUNK_BUSTER_SCRIPT = `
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
                        `;

// MAGAZINE ROUTE-SCOPED STYLESHEET loader (2026-12-10). The full sheet waits
// until the cover photo (the page's largest paint) has loaded, the page has
// loaded, or the reader touches the page, whichever comes first. Started any
// earlier, its ~180 KB shares a phone's bandwidth with the cover photo and
// pushes Largest Contentful Paint back. The stylesheet URLs are read from the
// trimmed sheet's data-full-css attribute so this text never changes.
const MAGAZINE_FULL_CSS_LOADER_SCRIPT =
    "(function(){try{var s=document.getElementById('magazine-critical-css');if(!s)return;" +
    "var h=JSON.parse(s.getAttribute('data-full-css')||'[]');" +
    "var done=false;function go(){if(done)return;done=true;" +
    "for(var i=h.length-1;i>=0;i--){var l=document.createElement('link');l.rel='stylesheet';l.href=h[i];" +
    "l.media='print';l.onload=function(){this.media='all';};" +
    "l.setAttribute('data-n-g','');s.parentNode.insertBefore(l,s.nextSibling);}}" +
    "function soon(){if(window.requestAnimationFrame){window.requestAnimationFrame(function(){setTimeout(go,0);});}else{setTimeout(go,0);}}" +
    "window.addEventListener('load',go);" +
    "['pointerdown','keydown','touchstart'].forEach(function(e){window.addEventListener(e,go,{once:true,passive:true});});" +
    "function cover(){var img=document.querySelector('img[fetchpriority=high]');if(!img){return;}" +
    "if(img.complete){soon();}else{img.addEventListener('load',soon);img.addEventListener('error',go);}}" +
    "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',cover);}else{cover();}" +
    "}catch(e){}})();";

// SHARED THEME BOOTSTRAP (2026-12-13). Reads the cross-subdomain sp_theme
// cookie first (synced with Club Commander, including the sp_theme=reset
// sentinel that purges stale sibling-origin localStorage), falls back to
// smarter-poker-theme localStorage, honors ?theme=reset, and defaults unset
// visitors to dark so existing World Hub pages paint with zero FOUC and zero
// dark-mode regressions.
const THEME_BOOTSTRAP_SCRIPT =
    "(function(){try{var sp=new URLSearchParams(location.search);var q=(sp.get('theme')||'').toLowerCase();" +
    "if(q==='reset'){try{localStorage.removeItem('smarter-poker-theme');}catch(e){}" +
    "try{var h=location.hostname||'',sd=h==='smarter.poker'||h.slice(-14)==='.smarter.poker',sc=location.protocol==='https:'?'; Secure':'';" +
    "if(sd)document.cookie='sp_theme=; Path=/; Max-Age=0; SameSite=Lax'+sc;" +
    "document.cookie='sp_theme=reset; Path=/; Max-Age=86400; SameSite=Lax'+(sd?'; Domain=.smarter.poker':'')+sc;}catch(e){}" +
    "try{sp.delete('theme');var ns=sp.toString();history.replaceState(null,'',location.pathname+(ns?'?'+ns:'')+(location.hash||''));}catch(e){}q='';}" +
    "var m=null,cr=false;var c=document.cookie.match(/(?:^|;\\s*)sp_theme=(light|dark|auto|reset)(?:;|$)/);" +
    "if(c){if(c[1]==='reset'){cr=true;try{localStorage.removeItem('smarter-poker-theme');}catch(e){}}else{m=c[1];try{if(localStorage.getItem('smarter-poker-theme')!==m)localStorage.setItem('smarter-poker-theme',m);}catch(e){}}}" +
    "if(!m&&!cr){try{var ls=localStorage.getItem('smarter-poker-theme');if(ls==='light'||ls==='dark'||ls==='auto')m=ls;}catch(e){}}" +
    "var os=false;try{os=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches;}catch(e){}" +
    "var t='dark';if(q==='light'||q==='dark'){t=q;}else if(m==='light'||m==='dark'){t=m;}else if(m==='auto'){t=os?'light':'dark';}" +
    "var r=document.documentElement;r.dataset.sdTheme=t;r.dataset.sdThemeMode=m||t;r.style.colorScheme=t;" +
    "var mt=document.querySelector('meta[name=\"theme-color\"]');if(mt)mt.setAttribute('content',t==='light'?'#E6EDF5':'#0a0a15');" +
    "}catch(e){}})();";

// A SIGNED-IN PLAYER IS NEVER SHOWN A GUEST'S OFFER (2026-12-31). The server
// cannot see the browser's session, so its HTML is the guest's page: "Create Free
// Account" and "Join VIP". Until the bundle ran, seconds on a slow phone, a paying
// member read that. This marks the document before first paint; the rule in
// pages/_document.js holds `data-guest-only` back, and AvatarContext clears the
// mark when the session turns out not to be real. It opens nothing.
const SESSION_HINT_SCRIPT =
    "(function(){try{var a=JSON.parse(localStorage.getItem('smarter-poker-auth')||'null');" +
    "if(a&&a.user&&a.user.id)document.documentElement.setAttribute('data-sp-session','1');}catch(e){}})();";

// Remove the one-time proof before hydration, route persistence and analytics.
// Only the invitation ID survives in login/signup URLs. A missing or blocked
// session store leaves the server to reject unproven invitations.
const ORGANIZER_PROOF_SCRIPT = String.raw`(function(){
    if(!/^\/hub\/poker-near-me\/claim-venue\/?$/.test(location.pathname)||!location.hash.startsWith('#proof='))return;
    var proof=location.hash.slice(7),clean=location.pathname+location.search;
    try{history.replaceState(history.state,'',clean)}catch(e){location.replace(clean);return}
    var ids=new URLSearchParams(location.search).getAll('organizer');
    if(ids.length!==1||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ids[0]))return;
    try{
        var key='pnm:organizer:'+ids[0].toLowerCase();
        sessionStorage.removeItem(key);
        if(/^[a-f0-9]{64}$/.test(proof))sessionStorage.setItem(key,proof);
    }catch(e){}
})();`;

const INLINE_SCRIPTS = Object.freeze({
    SPECULATION_RULES_SCRIPT,
    LAST_ROUTE_RESTORE_SCRIPT,
    STALE_CHUNK_BUSTER_SCRIPT,
    MAGAZINE_FULL_CSS_LOADER_SCRIPT,
    THEME_BOOTSTRAP_SCRIPT,
    ORGANIZER_PROOF_SCRIPT,
    SESSION_HINT_SCRIPT,
});

/** The CSP source expression for one script: 'sha256-<base64>'. */
function cspHash(script) {
    return `'sha256-${crypto.createHash('sha256').update(script, 'utf8').digest('base64')}'`;
}

/** Every inline script's CSP hash, in a stable order. */
function inlineScriptHashes() {
    return Object.values(INLINE_SCRIPTS).map(cspHash);
}

module.exports = {
    SPECULATION_RULES_SCRIPT,
    LAST_ROUTE_RESTORE_SCRIPT,
    STALE_CHUNK_BUSTER_SCRIPT,
    MAGAZINE_FULL_CSS_LOADER_SCRIPT,
    THEME_BOOTSTRAP_SCRIPT,
    ORGANIZER_PROOF_SCRIPT,
    SESSION_HINT_SCRIPT,
    INLINE_SCRIPTS,
    cspHash,
    inlineScriptHashes,
};
