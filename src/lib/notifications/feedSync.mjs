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
    const pending = request(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: globalThis.AbortSignal?.timeout?.(15000) })
        .then(response => {
            if (!response.ok) throw Object.assign(new Error('Notification Feed Unavailable (' + response.status + ')'), { status: response.status });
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
// Stable sort keeps source/UUID tie ordering from the API and puts a restored
// join back near its original time, even when inserted by a realtime update.
export function orderFeedRows(rows) {
    // PostgreSQL can return microseconds. Millisecond sorting can move a
    // tie across the next cursor, especially when a socket insert arrives.
    const stamp = row => Date.parse(row.created_at) * 1000 +
        Number((String(row.created_at).match(/\.(\d+)/)?.[1] || '').padEnd(6, '0').slice(3,6));
    return rows.sort((a,b)=>{
        const time = stamp(b)-stamp(a);
        if (time || !Number.isFinite(time)) return time || 0;
        if (a._source !== b._source) return a._source==='social' ? -1 : 1;
        return String(b.id).localeCompare(String(a.id));
    });
}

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
    return orderFeedRows([...[...inserts.values()].reverse(), ...rows.values()]);
}

export function rememberFeedChange(changes, id, patch, insert = false) {
    // Only an authenticated fresh insert (e.g. Undo) can supersede a tombstone.
    if (!changes || (!insert && changes.get(id) === null)) return;
    const old = changes.get(id);
    if (!patch) changes.set(id, null);
    else if (insert || old?.insert) changes.set(id, { insert: { ...old?.insert, ...patch } });
    else changes.set(id, { ...old, ...patch });
}

// The API validates ownership, visibility and current privileges. A burst of
// INSERTs or ticket updates needs a bounded batched read, not one full feed
// per event. A newer version while fetching takes a single trailing read.
export function createJoinRefresh({ request, apply, failed, overflow, batchMs = 80 }) {
    const waiting = new Set();
    const cancelled = new Set();
    // Two pages of distinct changes between full snapshots is the point
    // where one bounded page refresh is cheaper than retaining more IDs.
    const touched = new Set();
    let catchUp = false;
    let active = false, timer, closed = false, generation = 0;
    function schedule() {
        if (!closed && !active && !timer && (catchUp || waiting.size)) timer = setTimeout(flush, batchMs);
    }
    async function flush() {
        timer = null;
        if (!closed && catchUp) {
            catchUp = false;
            touched.clear();
            overflow();
            return;
        }
        if (closed || !waiting.size) return;
        const ids = Array.from(waiting).slice(0, 30);
        ids.forEach(id => waiting.delete(id));
        const current = generation;
        active = true;
        cancelled.clear();
        try {
            const result = await request(ids);
            if (!result?.success || !Array.isArray(result.notifications)) throw new Error('Join Details Unavailable');
            if (!closed && !catchUp && generation === current) {
                const rows = new Map(result.notifications.map(row => [row.id, row]));
                for (const id of ids) if (!waiting.has(id) && !cancelled.has(id)) apply(id, rows.get(id));
            }
        } catch (error) {
            const failedIds = ids.filter(id => !waiting.has(id) && !cancelled.has(id));
            if (!closed && !catchUp && generation === current && failedIds.length) failed(error, failedIds);
        } finally {
            if (generation === current) { active = false; schedule(); }
        }
    }
    return {
        queue(id) {
            if (closed || catchUp) return false;
            if (overflow && touched.add(id).size > 120) {
                catchUp = true;
                waiting.clear();
            } else waiting.add(id);
            schedule();
            return !catchUp;
        },
        cancel(id) { waiting.delete(id); if (active) cancelled.add(id); },
        // A full catch-up supersedes any outstanding partial hydration. The
        // prior network response must not restore revoked privileges or rows.
        reset() {
            generation++;
            catchUp = false;
            touched.clear();
            waiting.clear();
            cancelled.clear();
            clearTimeout(timer);
            timer = null;
            active = false;
        },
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
