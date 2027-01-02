/* eslint-disable no-restricted-globals */
/**
 * worker/index.js -- CUSTOM SERVICE WORKER LOGIC
 *
 * next-pwa compiles this file to public/worker-<hash>.js at build time and
 * importScripts() it from the generated public/sw.js. That indirection matters:
 * public/sw.js is GENERATED and GITIGNORED, so hand-editing it is impossible --
 * every push handler must live here.
 *
 * SCOPE: sw.js is emitted at the site root, so this worker controls the whole
 * origin. A service worker at /api/sw.js would only control /api/* and push
 * would never fire on a page.
 *
 * DEV NOTE: next-pwa runs with `disable: !process.env.VERCEL`, so there is NO
 * service worker on localhost. Push can only be exercised on a Vercel
 * deployment (preview or production).
 *
 * BUMP THIS when changing push behaviour so devices pick up the new worker.
 */
const SP_SW_VERSION = 'sp-push-v7-club-joins';

// ---------------------------------------------------------------------------
// Activation. Claim clients so a fresh worker takes over without a reload.
// HISTORY: this file previously contained a force-navigate loop that called
// client.navigate(client.url) on every activation, which caused a ~20-second
// auto-refresh death loop on iPad because Safari re-activates aggressively.
// White-screen rescue is handled client-side instead:
//   1. _document.js  -- stale chunk error listener -> nuke SW + reload
//   2. ChunkLoadRecovery.jsx -- catches ChunkLoadError -> auto-reload
//   3. hmr-reconnect-guard.js -- dev-mode HMR death loop breaker
// ---------------------------------------------------------------------------
// Activate a new worker immediately instead of queueing behind the old one.
//
// Without this, a freshly deployed worker sits in `waiting` until every tab of
// the site is closed. Combined with navigator.serviceWorker.ready — which waits
// for a worker to CONTROL the page — that produced "Service worker startup
// timed out" when enabling push, because the worker the page was waiting on
// was never going to activate while the page itself was open.
self.addEventListener('install', () => {
    self.skipWaiting();
});

// A worker installed BEHIND an older one that predates skipWaiting will still
// sit in `waiting`, because the old worker never yields and this new one's
// skipWaiting above already ran during ITS install. The page reaches across
// and asks explicitly. Without this, the very fix for a stuck worker cannot
// deploy, because it lives inside the worker that is stuck.
self.addEventListener('message', (event) => {
    if (event?.data?.type === 'SP_ACADEMY_OFFLINE_READER') {
        event.ports[0]?.postMessage({ version: 2 });
    }
    if (event?.data?.type === 'SP_SKIP_WAITING') {
        self.skipWaiting();
    }
});

// ---------------------------------------------------------------------------
// TRIVIA ART CACHE MIGRATION (Trivia Phase 4). Trivia pictures are served
// CacheFirst from their own cache, named for the exact art set that shipped
// (next.config.js runtimeCaching, scripts/trivia-art/art-cache-name.mjs). When
// the set changes the name changes, and this deletes every older trivia-art-*
// cache plus any Trivia picture still held by the generic 'static-assets'
// cache, so an installed client cannot keep showing replaced or rejected art.
// Activation fails closed if the postcondition cannot be proved. Claiming
// clients while rejected art remains would let an installed PWA reload into a
// mixed release; keeping the previous worker active is the safe outcome.
// ---------------------------------------------------------------------------
const TRIVIA_ART_CACHE = 'trivia-art-144b606529';

async function retireStaleTriviaArt() {
    const cacheStorage = self.caches;
    if (!cacheStorage) throw new Error('Trivia art cache migration requires CacheStorage');

    const names = await cacheStorage.keys();
    await Promise.all(names
        .filter((name) => name.indexOf('trivia-art-') === 0 && name !== TRIVIA_ART_CACHE)
        .map((name) => cacheStorage.delete(name)));

    if (names.indexOf('static-assets') !== -1) {
        const shared = await cacheStorage.open('static-assets');
        const requests = await shared.keys();
        await Promise.all(requests
            .filter((request) => new URL(request.url).pathname.indexOf('/images/trivia/') === 0)
            .map((request) => shared.delete(request)));
    }

    // CacheStorage mutation can race another activation listener or an older
    // controlling worker. Verify the authoritative postcondition before this
    // worker is allowed to claim a single client.
    const remainingNames = await cacheStorage.keys();
    const staleNames = remainingNames.filter(
        (name) => name.indexOf('trivia-art-') === 0 && name !== TRIVIA_ART_CACHE
    );
    let rejectedSharedEntries = [];
    if (remainingNames.indexOf('static-assets') !== -1) {
        const shared = await cacheStorage.open('static-assets');
        rejectedSharedEntries = (await shared.keys()).filter(
            (request) => new URL(request.url).pathname.indexOf('/images/trivia/') === 0
        );
    }
    if (staleNames.length > 0 || rejectedSharedEntries.length > 0) {
        throw new Error('Trivia art cache migration postcondition failed');
    }

    return true;
}

// ---------------------------------------------------------------------------
// API CACHES FROM BEFORE 2026-12-08 (security review F6.5). The worker used to
// keep API answers by URL whatever account had asked for them, so a signed-in
// player's venue-manager view and private leaderboard rank could be replayed
// to the next account on the device. The rules in next.config.js now cache
// only public answers, under new names (src/lib/pwa/apiCachePolicy.js); the
// old caches are deleted here so an installed app drops what it already holds.
// A cache that cannot be deleted is never read again, so this does not hold
// activation.
// ---------------------------------------------------------------------------
const LEGACY_API_CACHES = ['public-api', 'venues-api', 'pnm-offline-catalog', 'apis'];

async function retireLegacyApiCaches() {
    const cacheStorage = self.caches;
    if (!cacheStorage) return false;
    await Promise.all(LEGACY_API_CACHES.map((name) => cacheStorage.delete(name).catch(() => false)));
    return true;
}

/**
 * The page that was open when this worker arrived was loaded without it, so it was never kept:
 * a player's first room page was the one page that did not open with no signal (2027-01-01).
 * Same pages and same cache as the document rule in next.config.js.
 */
const POKER_PAGES = /^\/hub\/(?:poker-near-me|venues|daily-tournaments|events-calendar)(?:\/|$)/;
async function keepOpenPokerPages(clients) {
    const open = [...new Set(clients.map((client) => client.url.split('#')[0]))]
        .filter((url) => new URL(url).origin === self.location.origin && POKER_PAGES.test(new URL(url).pathname));
    if (!open.length) return;
    const cache = await caches.open('pnm-offline-pages-v1');
    await Promise.all(open.map(async (url) => {
        try {
            const page = await fetch(url, { headers: { Accept: 'text/html' } });
            if (page.ok && !page.redirected) await cache.put(url, page);
        } catch (_) { /* no signal already; the next page opened is kept */ }
    }));
}

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            await retireStaleTriviaArt();
            try {
                await retireLegacyApiCaches();
            } catch (_) {
                /* the old caches are unreachable from the new rules either way */
            }
            // This is the sole clients.claim() for the generated root worker.
            // next.config.js disables Workbox's parallel default so no page can
            // observe or reload into the new release before cleanup succeeds.
            await self.clients.claim();
            const clients = await self.clients.matchAll({ type: 'window' });
            console.log(`[SW ${SP_SW_VERSION}] Activated. Controlled clients: ${clients.length}.`);
            await keepOpenPokerPages(clients);
        })()
    );
});

// ---------------------------------------------------------------------------
// PUSH. This is the handler that puts a banner on a locked phone.
// ---------------------------------------------------------------------------
/**
 * TITLE CASE, APPLIED WHERE THE NOTIFICATION IS ACTUALLY RENDERED.
 *
 * Dan, 2026-08-30: "the first letter of every word should be capitalized
 * inside the push notifications."
 *
 * This is the same house rule Club Arena already applies to popups
 * (club-arena src/utils/popupStyle.ts, Dan 2026-08-20), and it is enforced the
 * same way: in the render path, not as a convention call sites are asked to
 * remember. Push copy is written by BOTH repos plus a dozen crons and database
 * triggers — the seat offers from the engine, the money notifications from
 * Postgres, the health alerts from /api/cron/push-health. Every one of those
 * would have to remember, forever. This function is the single place all of
 * them pass through.
 *
 * Interior capitals are preserved, so the acronyms this platform is made of
 * survive: NLH, PLO4, VIP, BBJ, MTT, 6-Max come through untouched rather than
 * being flattened to Nlh / Plo4 / Vip.
 *
 * THE `(s)` CARVE-OUT. A plural suffix is not a word. Dan's own screenshot had
 * "3 zombie subscription(s) across 1 user(s)", and a naive rule that treats
 * "(" as a word boundary renders that "Subscription(S) ... User(S)", which is
 * worse than the lowercase it replaced. So an opening bracket only starts a
 * word when a space starts it too.
 *
 * DELIBERATELY NO LOOKBEHIND. `(?<!...)` would express the carve-out in one
 * regex, and it is supported on Dan's iOS 18.7 — but a regex literal is parsed
 * when the SERVICE WORKER SCRIPT IS EVALUATED, so on any engine that lacks it
 * the whole worker fails to install. That is precisely the outage this file
 * spent 2026-08-29 recovering from: a worker that cannot install takes web push
 * down for the entire origin, silently. Two plain regexes cost nothing and
 * cannot do that. (Negative LOOKAHEAD, added below, is not the same hazard —
 * `(?!...)` has been in the language since ES3 and is supported everywhere a
 * service worker runs at all.)
 *
 * ── A WORD WITH A DIGIT IN IT IS A NAME, NOT A WORD (2026-09-07) ───────────
 * The Estate Digest of 2026-09-07 arrived as:
 *
 *     "Production Serves Main Exactly (A224b68ae). | Club Arena: 100+ Commits
 *      To Main, 3270 Workflow Runs..."
 *
 * `a224b68ae` is a git commit. Capitalising it does not style the sentence, it
 * CHANGES AN IDENTIFIER — the reader cannot paste it into `git show`, and the
 * only reason it was reachable is that the `(s)` carve-out requires a space
 * before "(", which " (a224b68ae)" happens to have.
 *
 * The general rule underneath it: if a run of characters contains a digit it is
 * a name — a SHA, a version, a table id, a hand number — and names are not
 * title cased. Ordinary copy is unaffected, because ordinary English words do
 * not contain digits, and tokens that START with a digit (`100+`, `3270`) were
 * already untouched since the rules only fire on `[a-z]`.
 *
 * ── AND IT IS APPLIED IN BOTH WORKERS ─────────────────────────────────────
 * This origin has TWO push-capable service workers: this one, registered at
 * `/sw.js` by Club Arena's pushClient, and `public/push/sw.js`, registered at
 * `/push/sw.js` by the World Hub. `public/push/sw.js` was forked out on
 * 2026-08-25 to escape a next-pwa precache hang, and this rule — added five
 * days later — was never applied to the fork. On 2026-09-07 one device holding
 * a live subscription for each of them received the SAME digest twice, one
 * copy title cased and one not, and the mismatch is what proved there were two
 * registrations rather than a double send. (The duplicate itself is fixed in
 * `pages/api/push/rotate.js`; this half is the divergence.)
 *
 * The block below is byte-identical in both files and pinned that way by
 * `__tests__/push-title-case.test.mjs`, which now reads BOTH. Two copies that
 * a test compares are honest; two copies nothing compares is how this happened.
 */
/* TITLE_CASE_SHARED_BEGIN — byte-identical in public/push/sw.js.
   `__tests__/push-title-case.test.mjs` extracts this block from BOTH files and
   fails if they differ. See the note about the fork below. */
const TITLE_CASE_WORD_START = /(^|[\s[{"'‘“-])([a-z])(?![A-Za-z0-9]*[0-9])/g;
const TITLE_CASE_BRACKET_WORD = /(^|\s)\(([a-z])(?![A-Za-z0-9]*[0-9])(?![a-f]{6,39}\))/g;
const TITLE_CASE_URL_RE = /https?:\/\/[^\s)\]}"'’”>]+/gi;
const TITLE_CASE_REL_PATH_RE = /(^|[\s([{"'‘“=])(\/[A-Za-z0-9._~:/?#[\]@!$&'*+,;=%-]*[A-Za-z0-9/_-])/g;
const TITLE_CASE_UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const TITLE_CASE_DOMAIN_OR_FILE_RE = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|poker|io|net|org|dev|co|gov|edu|app|cloud|ai|sql|mjs|cjs|jsx?|tsx?|json|ya?ml|md|sh|py)\b/gi;
const TITLE_CASE_TAGGED_HEX_RE = /((?:\b(?:commit|sha)[:\s]+|\[(?:table|tournament|club|hand|commit|sha)\s+))([0-9a-f]{7,40})(?=\b|\])/gi;
const TITLE_CASE_METRIC_UNIT_RE = /(\b\d+(?:[.,]\d+)?)(\s+)(ms|us|ns|kb|mb|gb|tb|kbps|mbps|hz|khz)\b/g;

function toTitleCase(text) {
    if (typeof text !== 'string' || text === '') return text;
    try {
        const kept = [];
        const stash = (value) => {
            const idx = kept.length;
            kept.push(value);
            return '\uE000' + idx + '\uE001';
        };
        return text
            .replace(TITLE_CASE_URL_RE, (m) => stash(m))
            .replace(TITLE_CASE_REL_PATH_RE, (_m, lead, relPath) => lead + stash(relPath))
            .replace(TITLE_CASE_UUID_RE, (m) => stash(m))
            .replace(TITLE_CASE_DOMAIN_OR_FILE_RE, (m) => stash(m))
            .replace(TITLE_CASE_TAGGED_HEX_RE, (_m, pre, hex) => pre + stash(hex))
            .replace(TITLE_CASE_METRIC_UNIT_RE, (_m, num, ws, unit) => num + ws + stash(unit))
            .replace(TITLE_CASE_WORD_START, (_m, lead, letter) => lead + letter.toUpperCase())
            .replace(TITLE_CASE_BRACKET_WORD, (_m, lead, letter) => lead + '(' + letter.toUpperCase())
            .replace(/\uE000(\d+)\uE001/g, (_m, idx) => kept[Number(idx)]);
    } catch (e) {
        // If anything in here ever throws, the notification must still be
        // shown. Unstyled copy beats no notification.
        return text;
    }
}
/* TITLE_CASE_SHARED_END */

// NOTIFICATION ACTION DESTINATIONS (2026-12-11). A sender may name, per action
// id, the page that action opens (`data.actionUrls`, e.g. a request to join's
// Approve / Deny open the club's Applicants page for that request, which asks
// and decides under the operator's own session). Only a same-origin path is
// kept; a button never acts inside the worker.
function pickActionUrls(value) {
    if (!value || typeof value !== 'object') return null;
    const out = {};
    for (const key of Object.keys(value).slice(0, 2)) {
        const path = value[key];
        if (typeof key === 'string' && /^[a-z_]{1,24}$/.test(key) && typeof path === 'string' &&
            path.charAt(0) === '/' && path.charAt(1) !== '/' && path.indexOf('\\') === -1 && path.length <= 300) {
            out[key] = path;
        }
    }
    return Object.keys(out).length ? out : null;
}

function sweepExpiredNotifications() {
    return self.registration
        .getNotifications()
        .then((list) => {
            const now = Date.now();
            for (const n of list || []) {
                const expiresAt = n && n.data && n.data.expiresAt;
                if (typeof expiresAt === 'number' && expiresAt > 0 && expiresAt <= now) {
                    try {
                        n.close();
                    } catch (e) {
                        /* one stubborn banner must not stop the rest */
                    }
                }
            }
        })
        .catch(() => {});
}

// Both registration scopes share this origin. Remember only successfully
// displayed outbox IDs in a bounded ledger so retries and duplicate scopes
// cannot sound again, including after the first banner was dismissed.
async function showClubJoinOnce(title, options, checkDisplay, receipt) {
    const show = async () => {
        let ledger;
        let recent = [];
        const key = '/push/club-join-receipts';
        try {
            ledger = await self.caches.open('sp-join-display-v1');
            const state = await ledger.match(key);
            if (state) recent = (await state.json()).filter(r => Date.now() - r.at < 86400000);
        } catch { ledger = null; }
        // A confirmed viewport read shares this ledger with both workers.
        // No stale banner and no false display receipt on a suppressed push.
        if (recent.some(r => r.id === options.data.outboxId) ||
            (options.data.expiresAt && options.data.expiresAt <= Date.now())) return false;
        // A click gets a separate, one-purpose proof. The delivery token
        // never enters banner metadata. Unknown and duplicate checks fail closed.
        if (checkDisplay) {
            try {
                const res = await sendDeliveryReceipt(receipt, 'present');
                const proof = res?.ok && await res.json();
                if (proof?.stage !== 'present' || proof.result !== 'recorded' || !/^[a-f0-9]{64}$/.test(proof.click)) return false;
                options.data.joinClick = proof.click;
            } catch { return false; }
        }
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }).catch(() => []);
        const foreground = options.data.url !== '/hub/club-arena/' && windows.some(c => c.visibilityState === 'visible' && c.url?.startsWith(self.location.origin + '/hub'));
        if ((!checkDisplay && foreground) || recent.some(r => Date.now() - r.at < 3000)) options.silent = true;
        if (options.silent) delete options.vibrate;
        // The visibility check and the permission round trip can both
        // outlive this alert. Without Web Locks, a read in a different
        // window can also reach the shared ledger while we await permission.
        if (ledger && !self.navigator?.locks?.request) {
            try {
                const latest = await ledger.match(key);
                if (latest) recent = (await latest.json()).filter(r => Date.now() - r.at < 86400000);
                if (recent.some(r => r.id === options.data.outboxId)) return false;
            } catch { return false; }
        }
        const expired = () => options.data.expiresAt && options.data.expiresAt <= Date.now();
        if (expired()) return false;
        try {
            await self.registration.showNotification(title, options);
        } catch (err) {
            if (err?.name !== 'TypeError' || expired()) return false;
            // Retry only a definite options rejection while holding the lock.
            await self.registration.showNotification(title, {
                body: options.body, data: options.data, tag: options.tag, renotify: false,
                ...(options.silent ? { silent: true } : {}),
            });
        }
        if (ledger) {
            recent.push({ id: options.data.outboxId, at: Date.now() });
            try { await ledger.put(key, new Response(JSON.stringify(recent.slice(-256)))); }
            catch { /* The stable tag also replaces any visible copy silently. */ }
        }
    };
    return self.navigator?.locks?.request ? self.navigator.locks.request('sp-join-display', show) : show();
}

self.addEventListener('push', (event) => {
    let data = {};
    try {
        data = event.data ? event.data.json() : {};
    } catch (e) {
        // Non-JSON payload (some providers send plain text on test sends).
        try {
            data = { title: 'Smarter Poker', body: event.data ? event.data.text() : '' };
        } catch (e2) {
            data = { title: 'Smarter Poker', body: '' };
        }
    }

    // Same display restriction as /push/sw.js for legacy root subscriptions.
    // Old provider payloads must not restore private text through this worker.
    let details = data?.data && typeof data.data === 'object' ? data.data : {};
    const deliveryReceipt = readDeliveryReceipt(details);
    let displayed = false;
    const accounting = data?.event === 'accounting_invoice' || details.event === 'accounting_invoice' ||
        data?.accountingNotificationId != null || details.accountingNotificationId != null ||
        (typeof data?.tag === 'string' && data.tag.startsWith('accounting:'));
    if (accounting) {
        data = {
            title: 'New Accounting Notice', body: 'Open Smarter Poker To View',
            url: data.url || '/hub/messenger', tag: data.tag || undefined, renotify: false,
            icon: '/notification-icon.png', badge: '/notification-icon.png',
            event: 'accounting_invoice', outboxId: details.outboxId ?? data.outboxId,
            accountingNotificationId: details.accountingNotificationId ?? data.accountingNotificationId,
        };
        details = {};
    }

    const join = !accounting && (details.confirmedJoin === true || (details.privateJoin === true && details.privatePreview === true)) &&
        ['club_invite_joined', 'member_joined'].includes(details.event) && /^[0-9a-f-]{36}$/i.test(details.outboxId);
    const checkDisplay = join && details.checkDisplay === true;
    if (join) {
        data = {
            title: details.privatePreview === true ? 'Smarter Poker' : 'New Club Activity',
            body: details.privatePreview === true ? 'New Notification' : 'Open Smarter Poker To View Club Joins',
            url: data.url === '/hub/club-arena/' ? '/hub/club-arena/' : '/hub/notifications',
            tag: 'club-join:' + details.outboxId,
            renotify: false, silent: data.silent === true,
        };
        details = { event: details.event, outboxId: details.outboxId, expiresAt: details.expiresAt };
    }
    const title = toTitleCase(data.title || 'Smarter Poker');
    const rawPushUrl = data.url || '/hub';
    const candidateMsgId = details.message_id ?? details.messageId ?? data.message_id ?? data.messageId ?? null;
    const url = (/^\/hub\/messenger\?conversation=[0-9a-f-]{36}$/i.test(rawPushUrl) &&
        typeof candidateMsgId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidateMsgId))
        ? `${rawPushUrl}&message=${encodeURIComponent(candidateMsgId)}`
        : rawPushUrl;

    const options = {
        body: toTitleCase(data.body || ''),
        icon: data.icon || '/notification-icon.png',
        badge: data.badge || '/notification-icon.png',
        // Large hero image. Chrome/Android only; every other platform ignores
        // the field, and the showNotification fallback below already covers an
        // OS that rejects an option it does not understand.
        image: data.image || undefined,
        // WHERE CLICK NAVIGATION COMES FROM. notificationclick reads this back.
        data: {
            url,
            event: data.event ?? details.event ?? null,
            outboxId: data.outboxId ?? details.outboxId ?? null,
            accountingNotificationId: data.accountingNotificationId || null,
            expiresAt: typeof data.expiresAt === 'number'
                ? data.expiresAt
                : (typeof details.expiresAt === 'number' ? details.expiresAt : null),
            actionUrls: pickActionUrls(details.actionUrls ?? data.actionUrls),
        },
        ...(join && data.silent ? { silent: true } : { vibrate: data.vibrate || [120, 60, 120] }),
        requireInteraction: data.requireInteraction === true,
        // CHROME TRAP: showNotification throws TypeError and displays NOTHING
        // when renotify is true without a tag. Never set renotify unconditionally.
        tag: data.tag || undefined,
        renotify: data.renotify === false ? false : data.tag ? true : false,
        // Max 2 actions render on most platforms.
        actions: Array.isArray(data.actions) ? data.actions.slice(0, 2) : undefined,
        timestamp: data.sentAt || Date.now(),
    };

    event.waitUntil(
        sweepExpiredNotifications()
            .then(() => join ? showClubJoinOnce(title, options, checkDisplay, deliveryReceipt).catch(() => false) : self.registration.showNotification(title, options))
            .catch(() => {
                // An older OS may reject an option it does not understand
                // (actions, renotify, timestamp). Degrade rather than show nothing,
                // then still badge the icon and notify open tabs below.
                return self.registration.showNotification(title, {
                    body: options.body, data: options.data, tag: options.tag, renotify: false,
                    ...(join && options.silent ? { silent: true } : {}),
                });
            })
            .then(shown => {
                if (join && shown === false) return;
                displayed = true;
                // App-icon badge (installed PWA). Best-effort: unsupported on
                // several platforms, and a badge failure must never swallow the
                // notification that already displayed.
                try {
                    if (typeof data.badgeCount === 'number' && self.navigator && self.navigator.setAppBadge) {
                        self.navigator.setAppBadge(data.badgeCount).catch(() => {});
                    } else if (self.navigator && self.navigator.setAppBadge) {
                        self.navigator.setAppBadge().catch(() => {});
                    }
                } catch (e) { /* ignore */ }

                // Tell any open tab a notification landed so the header bell and
                // unread badge update instantly instead of waiting for their
                // polling interval.
                return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
                    .then((cs) => {
                        for (const c of cs) {
                            try {
                                c.postMessage({
                                    type: 'SP_PUSH_RECEIVED',
                                    event: data.event ?? details.event ?? null,
                                    url: url,
                                });
                            } catch (e) { /* ignore */ }
                        }
                    })
                    .catch(() => {});
            })
            .catch(() => {})
            .then(() => sendReceipt())
            .catch(() => { /* never let a receipt failure surface */ })
            .then(() => sendDeliveryReceipt(deliveryReceipt, displayed ? 'displayed' : 'received'))
            .catch(() => {})
    );
});

/**
 * PER-PUSH DEVICE RECEIPT (2026-11-11). A reliability escalation carries
 * data.receipt = { id, token }: the push_outbox id and a token minted for THIS
 * device at send time (src/lib/push/device-receipt.js). Posting it back is the
 * only proof that this push reached this device; provider acceptance is not.
 * One attempt, no retry, every failure swallowed: an acknowledgement must
 * never delay, block or repeat a notification. 'displayed' when the OS accepted
 * the banner, 'received' when the worker ran but the banner was refused.
 */
function readDeliveryReceipt(details) {
    const r = details && typeof details === 'object' ? details.receipt : null;
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || typeof r.token !== 'string') return null;
    if (!/^[0-9a-f]{64}$/.test(r.token)) return null;
    return { id: r.id, token: r.token, ...(r.scope === 'home' ? { scope: 'home' } : {}) };
}

function sendDeliveryReceipt(receipt, stage) {
    if (!receipt) return Promise.resolve(null);
    try {
        return fetch('/api/push/delivery-receipt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: receipt.id, token: receipt.token, stage, ...(receipt.scope === 'home' ? { scope: 'home' } : {}) }),
            credentials: 'same-origin',
            keepalive: true,
        }).catch(() => null);
    } catch (e) {
        return Promise.resolve(null);
    }
}


/**
 * Best-effort worker acknowledgment after showNotification resolves. This is
 * endpoint telemetry, not actor-bound receipt or proof a human saw the banner.
 */
function sendReceipt() {
    return self.registration.pushManager
        .getSubscription()
        .then((sub) => {
            if (!sub) return null;
            return fetch('/api/push/receipt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ endpoint: sub.endpoint }),
                credentials: 'same-origin',
                keepalive: true,
            });
        })
        .catch(() => null);
}

// ---------------------------------------------------------------------------
// CLICK. This is what makes notifications deep-linkable.
// ---------------------------------------------------------------------------
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const opened = event.notification.data;
    if (opened?.joinClick && /^[a-f0-9]{64}$/.test(opened.joinClick)) {
        event.waitUntil(sendDeliveryReceipt({ id: opened.outboxId, token: opened.joinClick }, 'opened'));
    }
    event.waitUntil(sweepExpiredNotifications());

    // Opening a notification means the user has seen it -- clear the app badge.
    try {
        if (self.navigator && self.navigator.clearAppBadge) {
            self.navigator.clearAppBadge().catch(() => {});
        }
    } catch (e) { /* ignore */ }

    const baseUrl = (event.notification.data && event.notification.data.url) || '/hub';
    // Tapping Accept on a ringing call answers it as the page opens
    // (CallProvider reads ?incomingCall=<room>&answer=1). Tapping the banner
    // itself opens the ringing screen so the user can still choose.
    const actionUrls = event.notification.data && pickActionUrls(event.notification.data.actionUrls);
    const actionUrl = event.action && actionUrls ? actionUrls[event.action] : null;
    // Declining a call (no explicit actionUrl) must dismiss without yanking the user into the app.
    if (event.action === 'decline' && !actionUrl) return;
    const url = actionUrl
        ? actionUrl
        : event.action === 'accept' && baseUrl.indexOf('incomingCall=') !== -1
            ? `${baseUrl}${baseUrl.indexOf('?') === -1 ? '?' : '&'}answer=1`
            : baseUrl;

    event.waitUntil(
        self.clients
            .matchAll({ type: 'window', includeUncontrolled: true })
            .then(async (clientList) => {
                // 1. Prefer any open window already at the exact destination.
                if (url) {
                    const exact = clientList.find((c) => 'focus' in c && sameDestination(c.url, url));
                    if (exact) return exact.focus();
                }
                // 2. Otherwise navigate an existing window without opening duplicates.
                for (const client of clientList) {
                    if ('focus' in client) {
                        if (url && !sameDestination(client.url, url)) {
                            if ('navigate' in client) {
                                try {
                                    const navigated = await client.navigate(url);
                                    return (navigated || client).focus();
                                } catch (e) { /* open the exact destination below */ }
                            }
                            return self.clients.openWindow ? self.clients.openWindow(url) : null;
                        }
                        return client.focus();
                    }
                }
                if (self.clients.openWindow) return self.clients.openWindow(url);
                return null;
            })
            .catch(() => null)
    );
});

// ---------------------------------------------------------------------------
// SUBSCRIPTION SELF-HEAL.
//
// Local subscription recovery does not authenticate an account. The rotation
// route now refuses sessionless requests without writes. Foreground enrollment
// remains recovery; client-held binding is required before background rotation
// can safely become automatic again. Never describe a refused request as healed.
self.addEventListener('pushsubscriptionchange', (event) => {
    event.waitUntil(
        (async () => {
            try {
                const res = await fetch('/api/push/vapid-public-key', { credentials: 'same-origin' });
                if (!res.ok) return;
                const { key } = await res.json();
                if (!key) return;

                const sub = await self.registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(key),
                });

                const json = sub.toJSON();
                // Old keys prove subscription possession, not the current account.
                // No bearer is persisted in the worker. A 401 is a real refusal.
                let oldKeys = null;
                try {
                    if (event.oldSubscription && typeof event.oldSubscription.toJSON === 'function') {
                        oldKeys = event.oldSubscription.toJSON().keys || null;
                    }
                } catch (e) { /* Safari may not populate oldSubscription */ }

                const oldEndpoint = (event.oldSubscription && event.oldSubscription.endpoint) || null;
                const rotationResponse = await fetch('/api/push/rotate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        oldEndpoint,
                        endpoint: sub.endpoint,
                        keys: json.keys,
                        oldKeys,
                    }),
                });
                if (!rotationResponse.ok) {
                    console.warn('[push] Rotation unconfirmed; authenticated enrollment is required.');
                    return;
                }
                const outcome = await rotationResponse.json();
                const receipt = outcome && outcome.receipt;
                if (outcome.ok !== true || outcome.rotated !== true || !receipt ||
                    receipt.schema_version !== 1 || receipt.success !== true ||
                    (receipt.old_endpoint || null) !== oldEndpoint ||
                    receipt.endpoint !== sub.endpoint || receipt.transport !== 'webpush') {
                    console.warn('[push] Rotation receipt unconfirmed; authenticated enrollment is required.');
                    return;
                }
                console.log('[push] Server confirmed subscription rotation.');
            } catch (e) {
                console.warn(`[SW ${SP_SW_VERSION}] Self-heal failed:`, e && e.message);
            }
        })()
    );
});

/**
 * True when an open client is already at the full notification destination.
 * Falls back to false (i.e. navigate) if either URL cannot be parsed -- taking
 * the user somewhere is better than a tap that appears to do nothing.
 */
function sameDestination(clientUrl, targetUrl) {
    try {
        const a = new URL(clientUrl, self.location.origin);
        const b = new URL(targetUrl, self.location.origin);
        return a.origin === b.origin && a.pathname.replace(/\/+$/, '') === b.pathname.replace(/\/+$/, '') &&
            a.search === b.search && a.hash === b.hash;
    } catch (e) {
        return false;
    }
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = self.atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
    return output;
}

// ---------------------------------------------------------------------------
// OFFLINE-FIRST PERSONAL ASSISTANT & CLUB ARENA ASSET CACHING.
// Serves Club Arena table skins, room backdrops, 4-color card sprites, and
// Personal Assistant chrome/artwork reliably in low-signal poker rooms without
// touching document navigation, API responses, or push handlers.
// ---------------------------------------------------------------------------
const PA_ARENA_ASSET_CACHE = 'pa-club-arena-assets-v1';
const PA_ARENA_CACHE_FIRST_PREFIXES = [
    '/hub/table-theme/tables/',
    '/hub/table-theme/backgrounds/',
    '/hub/club-arena/cards/',
    '/cards/optimized/',
];
const PA_ARENA_SWR_PREFIXES = [
    '/images/personal-assistant/',
];

function classifyArenaOfflineAsset(requestUrl) {
    try {
        const origin = (typeof self !== 'undefined' && self.location && self.location.origin)
            ? self.location.origin
            : 'https://smarter.poker';
        const parsed = new URL(requestUrl, origin);
        if (typeof self !== 'undefined' && self.location && self.location.origin && parsed.origin !== self.location.origin) {
            return null;
        }
        const pathname = parsed.pathname || '';
        for (let i = 0; i < PA_ARENA_CACHE_FIRST_PREFIXES.length; i++) {
            if (pathname.indexOf(PA_ARENA_CACHE_FIRST_PREFIXES[i]) === 0) return 'cache-first';
        }
        for (let i = 0; i < PA_ARENA_SWR_PREFIXES.length; i++) {
            if (pathname.indexOf(PA_ARENA_SWR_PREFIXES[i]) === 0) return 'stale-while-revalidate';
        }
        return null;
    } catch (e) {
        return null;
    }
}

function isCacheableAssetResponse(response) {
    return !!(response && response.ok && (response.type === 'basic' || response.type === 'cors'));
}

async function handleArenaCacheFirst(request) {
    const cacheStorage = typeof self !== 'undefined' ? self.caches : null;
    if (!cacheStorage) return fetch(request);
    const cache = await cacheStorage.open(PA_ARENA_ASSET_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    let response;
    try {
        response = await fetch(request);
    } catch (error) {
        if (new URL(request.url).pathname.startsWith('/hub/club-arena/cards/')) {
            for (const name of await cacheStorage.keys()) {
                if (!name.startsWith('sp-academy-reader-v2:')) continue;
                const pack = await cacheStorage.open(name);
                if (!await pack.match('/__academy_offline_ready__')) continue;
                const card = await pack.match(request);
                if (card) return card;
            }
        }
        throw error;
    }
    if (isCacheableAssetResponse(response)) {
        try {
            await cache.put(request, response.clone());
        } catch (e) { /* quota exceeded or read-only storage */ }
    }
    return response;
}

async function handleArenaStaleWhileRevalidate(request, event) {
    const cacheStorage = typeof self !== 'undefined' ? self.caches : null;
    if (!cacheStorage) return fetch(request);
    const cache = await cacheStorage.open(PA_ARENA_ASSET_CACHE);
    const cached = await cache.match(request);
    const networkFetch = fetch(request)
        .then(async (response) => {
            if (isCacheableAssetResponse(response)) {
                try {
                    await cache.put(request, response.clone());
                } catch (e) { /* ignore storage quota failure */ }
            }
            return response;
        })
        .catch((err) => {
            if (cached) return cached;
            throw err;
        });

    if (cached) {
        if (event && typeof event.waitUntil === 'function') {
            event.waitUntil(networkFetch.catch(() => null));
        }
        return cached;
    }
    return networkFetch;
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
    self.addEventListener('fetch', (event) => {
        const request = event && event.request;
        if (!request || request.method !== 'GET' || !self.caches) return;
        const strategy = classifyArenaOfflineAsset(request.url);
        if (!strategy) return;

        if (strategy === 'cache-first') {
            event.respondWith(handleArenaCacheFirst(request));
        } else if (strategy === 'stale-while-revalidate') {
            event.respondWith(handleArenaStaleWhileRevalidate(request, event));
        }
    });
}
