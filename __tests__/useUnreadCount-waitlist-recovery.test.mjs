import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const HOOK_PATH = new URL('../src/hooks/useUnreadCount.jsx', import.meta.url);
const HOOK_SOURCE = readFileSync(HOOK_PATH, 'utf8');

function createMemoryStorage() {
    const store = new Map();
    return {
        getItem(k) { return store.has(k) ? store.get(k) : null; },
        setItem(k, v) { store.set(k, String(v)); },
        removeItem(k) { store.delete(k); },
        clear() { store.clear(); },
    };
}

function createSupabaseMock({ rows = [], error = null, applyFilters = false } = {}) {
    const queries = [];
    const realtimeHandlers = [];
    let currentRows = rows;
    let currentError = error;

    const channelObj = {
        on(type, filter, cb) {
            realtimeHandlers.push({ type, filter, cb });
            return channelObj;
        },
        subscribe() {
            return channelObj;
        },
    };

    const evaluateRows = (q) => {
        if (!applyFilters || !Array.isArray(currentRows)) return currentRows;
        let result = currentRows.filter((row) => {
            for (const f of q.filters) {
                const [op, col, a, b] = f;
                if (op === 'eq' && row[col] !== a) return false;
                if (op === 'not' && a === 'is' && row[col] === b) return false;
                if (op === 'gte' && !(String(row[col] || '') >= String(a))) return false;
            }
            return true;
        });
        if (q.orderBy) {
            const { col, opts } = q.orderBy;
            const asc = opts?.ascending !== false;
            result = [...result].sort((x, y) => {
                const cmp = String(x[col] || '').localeCompare(String(y[col] || ''));
                return asc ? cmp : -cmp;
            });
        }
        if (typeof q.limitVal === 'number') {
            result = result.slice(0, q.limitVal);
        }
        return result;
    };

    const client = {
        auth: {
            onAuthStateChange() {
                return { data: { subscription: { unsubscribe() {} } } };
            },
        },
        channel() {
            return channelObj;
        },
        removeChannel() {},
        from(table) {
            const q = { table, selectCols: null, filters: [], orderBy: null, limitVal: null };
            queries.push(q);
            const builder = {
                select(cols) { q.selectCols = cols; return builder; },
                eq(col, val) { q.filters.push(['eq', col, val]); return builder; },
                not(col, op, val) { q.filters.push(['not', col, op, val]); return builder; },
                or(expr) { q.filters.push(['or', expr]); return builder; },
                gte(col, val) { q.filters.push(['gte', col, val]); return builder; },
                order(col, opts) { q.orderBy = { col, opts }; return builder; },
                limit(n) {
                    q.limitVal = n;
                    return Promise.resolve({ data: evaluateRows(q), error: currentError });
                },
            };
            return builder;
        },
    };

    return {
        client,
        queries,
        realtimeHandlers,
        setResult(nextRows, nextError = null) {
            currentRows = nextRows;
            currentError = nextError;
        },
    };
}

function loadHookModule(mocks = {}) {
    const compiled = ts.transpileModule(HOOK_SOURCE, {
        fileName: 'useUnreadCount.jsx',
        compilerOptions: {
            jsx: ts.JsxEmit.React,
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: true,
            target: ts.ScriptTarget.ES2022,
        },
    }).outputText;

    const reactImpl = mocks.react || require('react');
    const fakeModules = {
        react: reactImpl,
        '../lib/messenger/liveInvite.mjs': { isLiveInvite: () => false, liveInviteHref: () => '' },
        '../lib/supabase': { supabase: mocks.supabase || createSupabaseMock().client },
        '../lib/authUtils': { getAuthUser: mocks.getAuthUser || (() => null) },
        '../lib/broadcastSync': { listenBroadcast: () => () => {}, broadcastSync: () => {}, BROADCAST_TAB_ID: 'tab-1' },
        '../lib/headerStats': { getHeaderStats: async () => ({ success: true, unreadMessages: 0, notificationCount: 0 }), headerStatsDelay: (own) => own, invalidateHeaderStats: () => {} },
        '../stores/toastStore': { default: { action: () => {} } },
        '../lib/push/enrollment-nudge.mjs': { requestPushNudge: () => {} },
    };

    const customRequire = (id) => {
        if (Object.prototype.hasOwnProperty.call(fakeModules, id)) return fakeModules[id];
        return require(id);
    };

    const mod = { exports: {} };
    new Function('require', 'module', 'exports', 'React', compiled)(customRequire, mod, mod.exports, reactImpl);
    return mod.exports;
}

test('extractWaitlistOfferTableId reads table_id from data or metadata', () => {
    const mod = loadHookModule();
    assert.equal(mod.extractWaitlistOfferTableId({ type: 'waitlist_seat_open', data: { table_id: 'tbl-1' } }), 'tbl-1');
    assert.equal(mod.extractWaitlistOfferTableId({ type: 'waitlist_seat_open', data: { tableId: 'tbl-2' } }), 'tbl-2');
    assert.equal(mod.extractWaitlistOfferTableId({ type: 'waitlist_seat_open', metadata: { table_id: 'tbl-3' } }), 'tbl-3');
    assert.equal(mod.extractWaitlistOfferTableId({ type: 'waitlist_seat_open', metadata: { tableId: 'tbl-4' } }), 'tbl-4');
    assert.equal(mod.extractWaitlistOfferTableId({ type: 'new_message', data: { table_id: 'tbl-5' } }), null);
    assert.equal(mod.extractWaitlistOfferTableId({ type: 'waitlist_seat_open', data: {}, metadata: {} }), null);
});

test('tryNavigateToWaitlistOffer navigates outside /hub/club-arena and deduplicates by id and table_id', () => {
    const mod = loadHookModule();
    const storage = createMemoryStorage();
    const seenRef = { current: new Map() };
    const navigated = [];
    const windowObj = {
        location: { pathname: '/hub/social', assign: (u) => navigated.push(u) },
        sessionStorage: storage,
    };

    const offer = { id: 'notif-1', type: 'waitlist_seat_open', data: { table_id: 'table/42' }, read: false };
    assert.equal(mod.tryNavigateToWaitlistOffer(offer, { windowObj, storage, seenRef, now: 1_000_000 }), true);
    assert.deepEqual(navigated, ['/hub/club-arena/table/table%2F42?buyin=1']);

    // Same notification id must never re-trigger (even with a fresh in-memory ref, simulating Back navigation).
    assert.equal(mod.tryNavigateToWaitlistOffer(offer, { windowObj, storage, seenRef: { current: new Map() }, now: 1_010_000 }), false);
    assert.equal(navigated.length, 1);

    // Same table_id within the 60s offer window (even with a different/missing id) must not double-redirect.
    assert.equal(
        mod.tryNavigateToWaitlistOffer(
            { id: 'notif-2', type: 'waitlist_seat_open', metadata: { table_id: 'table/42' }, read: false },
            { windowObj, storage, seenRef, now: 1_020_000 }
        ),
        false
    );
    assert.equal(navigated.length, 1);

    // After the 60s offer window expires, a brand-new offer id for the same table is allowed.
    assert.equal(
        mod.tryNavigateToWaitlistOffer(
            { id: 'notif-3', type: 'waitlist_seat_open', metadata: { table_id: 'table/42' }, read: false },
            { windowObj, storage, seenRef, now: 1_000_000 + mod.WAITLIST_OFFER_WINDOW_MS + 1000 }
        ),
        true
    );
    assert.equal(navigated.length, 2);
});

test('tryNavigateToWaitlistOffer ignores /hub/club-arena paths and already-read rows', () => {
    const mod = loadHookModule();
    const navigated = [];
    const inClubArena = {
        location: { pathname: '/hub/club-arena/table/abc', assign: (u) => navigated.push(u) },
        sessionStorage: createMemoryStorage(),
    };
    const inHub = {
        location: { pathname: '/hub/training', assign: (u) => navigated.push(u) },
        sessionStorage: createMemoryStorage(),
    };

    assert.equal(
        mod.tryNavigateToWaitlistOffer(
            { id: 'n-1', type: 'waitlist_seat_open', data: { table_id: 't-1' }, read: false },
            { windowObj: inClubArena, now: 1_000_000 }
        ),
        false
    );
    assert.equal(
        mod.tryNavigateToWaitlistOffer(
            { id: 'n-2', type: 'waitlist_seat_open', data: { table_id: 't-1' }, read: true },
            { windowObj: inHub, now: 1_000_000 }
        ),
        false
    );
    assert.equal(
        mod.tryNavigateToWaitlistOffer(
            { id: 'n-3', type: 'waitlist_seat_open', data: { table_id: 't-1' }, is_read: true },
            { windowObj: inHub, now: 1_000_000 }
        ),
        false
    );
    assert.deepEqual(navigated, []);
});

test('recoverPendingWaitlistOffer queries unread 60s window with limit(1), respects throttle, hidden tabs, and /hub/club-arena exclusion', async () => {
    const sb = createSupabaseMock({
        rows: [
            {
                id: 'offer-99',
                type: 'waitlist_seat_open',
                data: null,
                metadata: { table_id: 'tbl-99' },
                created_at: new Date(2_000_000 - 10_000).toISOString(),
                read: false,
                is_read: false,
            },
        ],
    });
    const mod = loadHookModule({ supabase: sb.client });
    const storage = createMemoryStorage();
    const seenRef = { current: new Map() };
    const lastCheckRef = { current: 0 };
    const identityRef = { current: 'user-1' };
    const navigated = [];
    const windowObj = {
        location: { pathname: '/hub/feed', assign: (u) => navigated.push(u) },
        sessionStorage: storage,
    };
    const visibleDoc = { visibilityState: 'visible' };
    const hiddenDoc = { visibilityState: 'hidden' };

    // Hidden tab does not query.
    assert.equal(
        await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-1',
            identityRef,
            seenRef,
            lastCheckRef,
            windowObj,
            documentObj: hiddenDoc,
            storage,
            now: 2_000_000,
        }),
        false
    );
    assert.equal(sb.queries.length, 0);

    // /hub/club-arena path does not query.
    assert.equal(
        await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-1',
            identityRef,
            seenRef,
            lastCheckRef,
            windowObj: { location: { pathname: '/hub/club-arena', assign: (u) => navigated.push(u) } },
            documentObj: visibleDoc,
            storage,
            now: 2_000_000,
        }),
        false
    );
    assert.equal(sb.queries.length, 0);

    // Visible tab outside /hub/club-arena queries and navigates.
    assert.equal(
        await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-1',
            identityRef,
            seenRef,
            lastCheckRef,
            windowObj,
            documentObj: visibleDoc,
            storage,
            now: 2_000_000,
        }),
        true
    );
    assert.equal(sb.queries.length, 1);
    assert.equal(sb.queries[0].table, 'notifications');
    assert.equal(sb.queries[0].limitVal, 1);
    assert.deepEqual(sb.queries[0].orderBy, { col: 'created_at', opts: { ascending: false } });
    assert.ok(sb.queries[0].filters.some(([op, col, val]) => op === 'eq' && col === 'user_id' && val === 'user-1'));
    assert.ok(sb.queries[0].filters.some(([op, col, val]) => op === 'eq' && col === 'type' && val === 'waitlist_seat_open'));
    assert.ok(sb.queries[0].filters.some(([op, col, cmp, val]) => op === 'not' && col === 'read' && cmp === 'is' && val === true));
    assert.ok(sb.queries[0].filters.some(([op, col, cmp, val]) => op === 'not' && col === 'is_read' && cmp === 'is' && val === true));
    assert.ok(sb.queries[0].filters.some(([op, col, val]) => op === 'gte' && col === 'created_at' && val === new Date(2_000_000 - 60_000).toISOString()));
    assert.deepEqual(navigated, ['/hub/club-arena/table/tbl-99?buyin=1']);

    // Second call within 5s throttle window does not query again.
    assert.equal(
        await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-1',
            identityRef,
            seenRef,
            lastCheckRef,
            windowObj,
            documentObj: visibleDoc,
            storage,
            now: 2_000_000 + 2_000,
        }),
        false
    );
    assert.equal(sb.queries.length, 1);

    // After >= 5s throttle window, it queries again, but dedup prevents re-navigating for the same offer id.
    assert.equal(
        await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-1',
            identityRef,
            seenRef,
            lastCheckRef,
            windowObj,
            documentObj: visibleDoc,
            storage,
            now: 2_000_000 + 6_000,
        }),
        false
    );
    assert.equal(sb.queries.length, 2);
    assert.equal(navigated.length, 1);

    // Account switch while in flight aborts navigation.
    sb.setResult([{ id: 'offer-100', type: 'waitlist_seat_open', data: { table_id: 'tbl-100' }, read: false }]);
    identityRef.current = 'user-2';
    assert.equal(
        await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-1',
            identityRef,
            seenRef,
            lastCheckRef,
            windowObj,
            documentObj: visibleDoc,
            storage,
            now: 2_000_000 + 15_000,
        }),
        false
    );
    assert.equal(navigated.length, 1);
});

test('UnreadProvider mounts recovery, handles Realtime + visibilitychange + focus, and cleans up listeners', async () => {
    const sb = createSupabaseMock({ rows: [] });
    const docListeners = new Map();
    const winListeners = new Map();
    const navigated = [];
    const storage = createMemoryStorage();

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.document = {
        visibilityState: 'visible',
        addEventListener(type, fn) { docListeners.set(type, fn); },
        removeEventListener(type, fn) { if (docListeners.get(type) === fn) docListeners.delete(type); },
    };
    globalThis.window = {
        location: { pathname: '/hub/feed', assign: (u) => navigated.push(u) },
        sessionStorage: storage,
        addEventListener(type, fn) { winListeners.set(type, fn); },
        removeEventListener(type, fn) { if (winListeners.get(type) === fn) winListeners.delete(type); },
    };

    try {
        // Minimal synchronous React hooks harness to mount UnreadProvider and run its effects.
        const states = [];
        const refs = [];
        const effects = [];
        let stateIdx = 0;
        let refIdx = 0;

        const fakeReact = {
            createContext: (def) => ({ Provider: ({ children }) => children, _default: def }),
            useContext: (ctx) => ctx._default,
            useState: (init) => {
                const idx = stateIdx++;
                if (states.length <= idx) states.push(init);
                return [states[idx], (v) => { states[idx] = typeof v === 'function' ? v(states[idx]) : v; }];
            },
            useRef: (init) => {
                const idx = refIdx++;
                if (refs.length <= idx) refs.push({ current: init });
                return refs[idx];
            },
            useEffect: (fn) => { effects.push(fn); },
            useCallback: (fn) => fn,
            createElement: (_type, _props, children) => children,
        };

        const mod = loadHookModule({
            react: fakeReact,
            supabase: sb.client,
            getAuthUser: () => ({ id: 'user-live' }),
        });

        // Pass 1: mount runs auth effect which sets userId = 'user-live'.
        mod.UnreadProvider({ children: null });
        const cleanups1 = effects.splice(0).map((fn) => fn()).filter((c) => typeof c === 'function');

        // Pass 2: re-render with userId = 'user-live' runs subscription + recovery effect.
        stateIdx = 0;
        refIdx = 0;
        mod.UnreadProvider({ children: null });
        const cleanups2 = effects.splice(0).map((fn) => fn()).filter((c) => typeof c === 'function');

        // Mount immediately triggered an offer recovery query.
        assert.equal(sb.queries.length, 1);

        // Live Realtime INSERT for waitlist_seat_open navigates immediately.
        const insertHandler = sb.realtimeHandlers.find(
            (h) => h.type === 'postgres_changes' && h.filter.table === 'notifications' && h.filter.event === 'INSERT'
        );
        assert.ok(insertHandler, 'notifications INSERT realtime handler must be registered');
        insertHandler.cb({
            new: { id: 'rt-1', type: 'waitlist_seat_open', data: { table_id: 'tbl-rt' }, read: false },
        });
        assert.deepEqual(navigated, ['/hub/club-arena/table/tbl-rt?buyin=1']);

        // Duplicate Realtime event for same id does not re-navigate.
        insertHandler.cb({
            new: { id: 'rt-1', type: 'waitlist_seat_open', data: { table_id: 'tbl-rt' }, read: false },
        });
        assert.equal(navigated.length, 1);

        // visibilitychange and focus listeners are registered.
        assert.equal(typeof docListeners.get('visibilitychange'), 'function');
        assert.equal(typeof winListeners.get('focus'), 'function');

        // Back-to-back visibilitychange + focus within throttle window do not issue extra queries.
        docListeners.get('visibilitychange')();
        winListeners.get('focus')();
        assert.equal(sb.queries.length, 1);

        // Once throttle window elapses, visibilitychange triggers a recovery check and navigates.
        const origNow = Date.now;
        try {
            Date.now = () => origNow() + mod.WAITLIST_OFFER_CHECK_THROTTLE_MS + 1000;
            sb.setResult([{ id: 'vis-1', type: 'waitlist_seat_open', data: { table_id: 'tbl-vis' }, read: false }]);
            docListeners.get('visibilitychange')();
            await new Promise((r) => setImmediate(r));
            assert.equal(sb.queries.length, 2);
            assert.deepEqual(navigated, [
                '/hub/club-arena/table/tbl-rt?buyin=1',
                '/hub/club-arena/table/tbl-vis?buyin=1',
            ]);
        } finally {
            Date.now = origNow;
        }

        // Cleanup removes both listeners.
        for (const c of [...cleanups2, ...cleanups1]) c();
        assert.equal(docListeners.has('visibilitychange'), false);
        assert.equal(winListeners.has('focus'), false);
    } finally {
        globalThis.window = prevWindow;
        globalThis.document = prevDocument;
    }
});

test('hardening: 60s seat-hold window recovers 45s-old offers, ignores 65s-old offers, and excludes is_read=true rows', async () => {
    const now = 5_000_000;
    const sb = createSupabaseMock({ applyFilters: true });
    const mod = loadHookModule({ supabase: sb.client });
    assert.equal(mod.WAITLIST_OFFER_WINDOW_MS, 60_000);

    const visibleDoc = { visibilityState: 'visible' };
    const identityRef = { current: 'user-mobile' };

    // 1) Offer created 45s ago (inside the 60s hold, previously missed by 35s) IS recovered and auto-navigates.
    {
        const storage = createMemoryStorage();
        const navigated = [];
        const windowObj = { location: { pathname: '/hub/feed', assign: (u) => navigated.push(u) }, sessionStorage: storage };
        sb.setResult([
            {
                id: 'offer-45s',
                user_id: 'user-mobile',
                type: 'waitlist_seat_open',
                data: { table_id: 'tbl-45s' },
                metadata: null,
                created_at: new Date(now - 45_000).toISOString(),
                read: false,
                is_read: false,
            },
        ]);
        const recovered = await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-mobile',
            identityRef,
            seenRef: { current: new Map() },
            lastCheckRef: { current: 0 },
            windowObj,
            documentObj: visibleDoc,
            storage,
            now,
        });
        assert.equal(recovered, true);
        assert.deepEqual(navigated, ['/hub/club-arena/table/tbl-45s?buyin=1']);
    }

    // 2) Offer created 65s ago (outside the 60s hold) is NOT recovered.
    {
        const storage = createMemoryStorage();
        const navigated = [];
        const windowObj = { location: { pathname: '/hub/feed', assign: (u) => navigated.push(u) }, sessionStorage: storage };
        sb.setResult([
            {
                id: 'offer-65s',
                user_id: 'user-mobile',
                type: 'waitlist_seat_open',
                data: { table_id: 'tbl-65s' },
                metadata: null,
                created_at: new Date(now - 65_000).toISOString(),
                read: false,
                is_read: false,
            },
        ]);
        const recovered = await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-mobile',
            identityRef,
            seenRef: { current: new Map() },
            lastCheckRef: { current: 0 },
            windowObj,
            documentObj: visibleDoc,
            storage,
            now,
        });
        assert.equal(recovered, false);
        assert.deepEqual(navigated, []);
    }

    // 3) Row with is_read: true (even when read is false/null) is excluded from recovery by the query filter.
    {
        const storage = createMemoryStorage();
        const navigated = [];
        const windowObj = { location: { pathname: '/hub/feed', assign: (u) => navigated.push(u) }, sessionStorage: storage };
        sb.setResult([
            {
                id: 'offer-is-read',
                user_id: 'user-mobile',
                type: 'waitlist_seat_open',
                data: { table_id: 'tbl-is-read' },
                metadata: null,
                created_at: new Date(now - 10_000).toISOString(),
                read: false,
                is_read: true,
            },
        ]);
        const recovered = await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-mobile',
            identityRef,
            seenRef: { current: new Map() },
            lastCheckRef: { current: 0 },
            windowObj,
            documentObj: visibleDoc,
            storage,
            now,
        });
        assert.equal(recovered, false);
        assert.deepEqual(navigated, []);
    }

    // 4) Newer is_read: true row does not mask an older unread 45s-old offer because the DB query excludes is_read=true before limit(1).
    {
        const storage = createMemoryStorage();
        const navigated = [];
        const windowObj = { location: { pathname: '/hub/feed', assign: (u) => navigated.push(u) }, sessionStorage: storage };
        sb.setResult([
            {
                id: 'offer-newer-read',
                user_id: 'user-mobile',
                type: 'waitlist_seat_open',
                data: { table_id: 'tbl-newer-read' },
                metadata: null,
                created_at: new Date(now - 5_000).toISOString(),
                read: null,
                is_read: true,
            },
            {
                id: 'offer-older-unread',
                user_id: 'user-mobile',
                type: 'waitlist_seat_open',
                data: { table_id: 'tbl-older-unread' },
                metadata: null,
                created_at: new Date(now - 45_000).toISOString(),
                read: null,
                is_read: null,
            },
        ]);
        const recovered = await mod.recoverPendingWaitlistOffer({
            supabaseClient: sb.client,
            userId: 'user-mobile',
            identityRef,
            seenRef: { current: new Map() },
            lastCheckRef: { current: 0 },
            windowObj,
            documentObj: visibleDoc,
            storage,
            now,
        });
        assert.equal(recovered, true);
        assert.deepEqual(navigated, ['/hub/club-arena/table/tbl-older-unread?buyin=1']);
    }
});

test('source contract: useUnreadCount never uses .single() for waitlist offer recovery', () => {
    assert.doesNotMatch(HOOK_SOURCE, /\.single\s*\(/);
    assert.match(HOOK_SOURCE, /\.limit\(1\)/);
});
