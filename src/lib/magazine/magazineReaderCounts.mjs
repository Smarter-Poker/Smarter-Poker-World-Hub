/**
 * First-party magazine reader counts (2026-12-25).
 *
 * Why this exists. Readers' Favorites (readerFavorites.mjs) ranks the New On
 * Smarter.Poker features by reader clicks over reader views. Every count came
 * from PostHog, through the site's analytics wrapper, which sends nothing
 * when NEXT_PUBLIC_POSTHOG_KEY is unset. That key has never been set on the
 * production project, so not one magazine event was ever recorded and the
 * ranking always saw zero views: it silently fell back to newest first.
 *
 * The magazine now records its own anonymous counts in
 * public.magazine_reader_events through /api/news/magazine-event, and the
 * twice-daily refresh reads them with fn_magazine_reader_counts. Nothing here
 * depends on an analytics key.
 *
 * What is sent: the event name, the issue, page, page kind, view, feature id
 * and click medium. Nothing about the reader: no account, no address, no
 * device. session_key is a random id kept in sessionStorage, so it lasts one
 * tab session and only lets the same reader count once per page per day.
 * Do Not Track is honoured.
 */

export const MAGAZINE_READER_EVENT_PATH = '/api/news/magazine-event';
export const MAGAZINE_LIVE_VIEW_EVENT = 'magazine_live_view';
/** The events the table accepts (its CHECK constraint lists the same three). */
export const MAGAZINE_READER_EVENTS = Object.freeze(['magazine_page_view', 'magazine_feature_click', MAGAZINE_LIVE_VIEW_EVENT]);
export const MAGAZINE_READER_SESSION_KEY = 'sp_magazine_reader_session_v1';
/** Rows older than this are removed by the daily refresh (the ranking reads 30 days). */
export const MAGAZINE_READER_RETENTION_DAYS = 60;

const SESSION_RE = /^[A-Za-z0-9_-]{16,64}$/;
const ISSUE_RE = /^[a-z0-9][a-z0-9._-]{0,19}$/i;
const VIEWS = new Set(['', 'reader', 'flipbook']);

const clip = (v, max) =>
    String(v ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);

/** The Central (America/Chicago) day of `at`, as YYYY-MM-DD. */
export function centralDay(at = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date(at));
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Validates one event from the browser and returns the row to store, or null.
 * Pure. Every field is bounded to what the table's CHECK constraints accept,
 * so a bad value is dropped here, never refused by the database.
 */
export function normalizeReaderEvent(body, { now = new Date() } = {}) {
    if (!body || typeof body !== 'object') return null;
    const event = String(body.event || '');
    if (!MAGAZINE_READER_EVENTS.includes(event)) return null;
    const sessionKey = String(body.session || '');
    if (!SESSION_RE.test(sessionKey)) return null;
    const props = body.properties && typeof body.properties === 'object' ? body.properties : {};
    const issueRaw = clip(props.issue, 20);
    const issue = ISSUE_RE.test(issueRaw) ? issueRaw : '';
    const pageNumber = Number(props.page_number);
    const view = VIEWS.has(String(props.view || '')) ? String(props.view || '') : '';
    const row = {
        day: centralDay(now),
        event,
        session_key: sessionKey,
        issue,
        page_number: Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 400 ? pageNumber : null,
        kind: clip(props.kind, 40),
        view,
        feature_id: clip(props.feature_id, 80),
        medium: clip(props.medium, 40),
    };
    if (event === 'magazine_feature_click' && !row.feature_id) return null;
    if (event === 'magazine_page_view' && (!row.issue || row.page_number == null)) return null;
    return row;
}

/** The identity of a row: one per (day, event, session, issue, page, feature, medium). */
export function readerEventDedupeSource(row) {
    return [row.day, row.event, row.session_key, row.issue, row.page_number ?? '', row.feature_id, row.medium].join('|');
}

/** A random per-tab session id, or '' when storage is unavailable. Browser only. */
export function magazineReaderSession(win = typeof window === 'undefined' ? null : window) {
    if (!win) return '';
    try {
        let id = win.sessionStorage?.getItem(MAGAZINE_READER_SESSION_KEY) || '';
        if (!SESSION_RE.test(id)) {
            const bytes = new Uint8Array(16);
            win.crypto.getRandomValues(bytes);
            id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
            win.sessionStorage?.setItem(MAGAZINE_READER_SESSION_KEY, id);
        }
        return SESSION_RE.test(id) ? id : '';
    } catch {
        return '';
    }
}

/**
 * Sends one count to our own endpoint. Never throws and never blocks: a
 * beacon survives the click that navigates away. Browser only.
 */
export function sendMagazineReaderCount(event, properties = {}, win = typeof window === 'undefined' ? null : window) {
    if (!win || !MAGAZINE_READER_EVENTS.includes(event)) return false;
    try {
        if (win.navigator?.doNotTrack === '1' || win.doNotTrack === '1') return false;
        const session = magazineReaderSession(win);
        if (!session) return false;
        const body = JSON.stringify({ event, session, properties });
        const blob = new Blob([body], { type: 'application/json' });
        if (typeof win.navigator?.sendBeacon === 'function' && win.navigator.sendBeacon(MAGAZINE_READER_EVENT_PATH, blob)) return true;
        if (typeof win.fetch === 'function') {
            win.fetch(MAGAZINE_READER_EVENT_PATH, {
                method: 'POST',
                credentials: 'omit',
                keepalive: true,
                headers: { 'Content-Type': 'application/json' },
                body,
            }).catch(() => null);
            return true;
        }
    } catch {
        /* a count must never disturb reading */
    }
    return false;
}
