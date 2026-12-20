// A route and an overlay can be open together. Share their simultaneous GETs,
// never their credentials across sessions, and never a result across a write.
const pendingPages = new Map();
export function invalidateFeedReads(userId) {
    for (const [key, request] of pendingPages) {
        if (request.userId === userId) pendingPages.delete(key);
    }
}

export function requestFeedPage(userId, token, url, request = fetch) {
    const key = userId + ':' + url;
    const existing = pendingPages.get(key);
    if (existing?.token === token) return existing.pending;
    const pending = request(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' })
        .then(response => {
            if (!response.ok) throw new Error('Notification Feed Unavailable (' + response.status + ')');
            return response.json();
        })
        .finally(() => {
            if (pendingPages.get(key)?.pending === pending) pendingPages.delete(key);
        });
    pendingPages.set(key, { userId, token, pending });
    return pending;
}

// Events received while a page was loading take precedence over its older snapshot.
// A null change is a dismissal. A read may predate loading the affected row.
export function mergeFeedPage(previous, page, append, changes) {
    const rows = new Map((append ? previous : []).map(row => [row.id, row]));
    for (const row of page) rows.set(row.id, row);
    const inserts = new Map();
    for (const [id, change] of changes) {
        if (!change) rows.delete(id);
        else if (change.insert) {
            inserts.set(id, change.insert);
            rows.delete(id);
        } else if (rows.has(id)) rows.set(id, { ...rows.get(id), ...change });
    }
    return [...[...inserts.values()].reverse(), ...rows.values()];
}

export function rememberFeedChange(changes, id, patch, insert = false) {
    if (!changes || changes.get(id) === null) return;
    const old = changes.get(id);
    if (!patch) changes.set(id, null);
    else if (insert || old?.insert) changes.set(id, { insert: { ...old?.insert, ...patch } });
    else changes.set(id, { ...old, ...patch });
}

// The API validates ownership, visibility and current privileges. A burst of
// INSERTs or ticket updates needs a bounded batched read, not one full feed
// per event. A newer version while fetching takes a single trailing read.
export function createJoinRefresh({ request, apply, failed, batchMs = 80 }) {
    const waiting = new Set();
    let active = false, timer, closed = false;
    function schedule() {
        if (!closed && !active && !timer && waiting.size) timer = setTimeout(flush, batchMs);
    }
    async function flush() {
        timer = null;
        if (closed || !waiting.size) return;
        const ids = Array.from(waiting).slice(0, 30);
        ids.forEach(id => waiting.delete(id));
        active = true;
        try {
            const result = await request(ids);
            if (!result?.success || !Array.isArray(result.notifications)) throw new Error('Join Details Unavailable');
            if (!closed) {
                const rows = new Map(result.notifications.map(row => [row.id, row]));
                for (const id of ids) if (!waiting.has(id)) apply(id, rows.get(id));
            }
        } catch (error) {
            if (!closed) failed(error);
        } finally {
            active = false;
            schedule();
        }
    }
    return {
        queue(id) { if (!closed) { waiting.add(id); schedule(); } },
        close() { closed = true; clearTimeout(timer); waiting.clear(); },
    };
}

// A route, its overlay and another foreground window may observe the same
// rows together. Only the lock holder writes. The peer stays unread until
// the actual receipt arrives via BroadcastChannel or the database.
export async function saveObservedReads(actor, ids, persist, locks = globalThis.navigator?.locks) {
    if (!locks?.request) return persist();
    const key = 'sp:notification-read:' + actor + ':' + [...ids].sort().join(',');
    let started = false;
    try {
        return await locks.request(key, { ifAvailable: true }, lock => {
            if (!lock) return null;
            started = true;
            return persist();
        });
    } catch (error) {
        // Restricted browser context: only fall back if no write was begun.
        if (started) throw error;
        return persist();
    }
}
