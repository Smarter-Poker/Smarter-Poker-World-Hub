/**
 * One shared read of the public Nightly schedule for every promotional
 * surface (World Hub Trivia card, Trivia lobby banner). Callers on the same
 * page share a single in-flight request and a short cache, so mounting two
 * countdowns never costs two requests. The DTO is the server's; nothing here
 * invents a time, a pool or an entry state.
 */
const SCHEDULE_URL = '/api/trivia/nightly/schedule?days=2';
const DEFAULT_MAX_AGE_MS = 30_000;
const UPCOMING_STATES = Object.freeze(['registration', 'scheduled', 'held', 'live']);

const shared = new Map();

export function resetNightlyScheduleCache() {
    shared.clear();
}

/**
 * @param {{ fetchImpl?: Function, scope?: string, maxAgeMs?: number, nowMs?: number }} options
 * `scope` separates the signed-in read (which carries the viewer block) from
 * the anonymous one. A failed or refused read resolves to null and is not cached.
 */
export function loadNightlySchedule({ fetchImpl, scope = 'anon', maxAgeMs = DEFAULT_MAX_AGE_MS, nowMs = Date.now() } = {}) {
    const entry = shared.get(scope);
    if (entry && (entry.pending || nowMs - entry.at < maxAgeMs)) return entry.promise;
    const request = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
    if (typeof request !== 'function') return Promise.resolve(null);
    const record = { at: nowMs, pending: true, promise: null };
    record.promise = (async () => {
        try {
            const response = await request(SCHEDULE_URL, { method: 'GET', cache: 'no-store' });
            const payload = await response.json().catch(() => null);
            if (!response.ok || payload?.success !== true) throw new Error('schedule_unavailable');
            return { payload, receivedAtMs: Date.now() };
        } catch {
            if (shared.get(scope) === record) shared.delete(scope);
            return null;
        } finally {
            record.pending = false;
        }
    })();
    shared.set(scope, record);
    return record.promise;
}

/** The next public Nightly that is open, counting down or live; null when none. */
export function pickNextNightly(payload) {
    const instances = Array.isArray(payload?.instances) ? payload.instances : [];
    return instances.find((item) => (
        item
        && item.scheduleKind === 'public_nightly'
        && UPCOMING_STATES.includes(item.state)
    )) || null;
}

/** Server-clock offset so a wrong device clock never shifts the countdown. */
export function nightlyServerOffsetMs(payload, receivedAtMs) {
    const serverMs = Date.parse(payload?.serverTime || '');
    return Number.isFinite(serverMs) && Number.isFinite(receivedAtMs) ? serverMs - receivedAtMs : 0;
}

/**
 * What a promotional countdown shows for one event at one moment.
 * Returns null when there is nothing to show.
 */
export function nightlyCountdownModel(event, nowMs) {
    if (!event) return null;
    if (event.state === 'live') return { state: 'live', label: 'Nightly Trivia Live Now', seconds: null, tournamentId: event.tournamentId };
    const startMs = Date.parse(event.startsAt || '');
    if (!Number.isFinite(startMs) || !Number.isFinite(nowMs)) return null;
    const seconds = Math.max(0, Math.ceil((startMs - nowMs) / 1000));
    if (seconds <= 0) return { state: 'starting', label: 'Nightly Trivia Starting Now', seconds: 0, tournamentId: event.tournamentId };
    return { state: 'countdown', label: 'Nightly Trivia Starts In', seconds, tournamentId: event.tournamentId };
}

/** HH:MM:SS, or MM:SS under one hour. Tabular, never an approximation. */
export function formatNightlyClock(seconds) {
    if (!Number.isFinite(seconds)) return '';
    const whole = Math.max(0, Math.trunc(seconds));
    const two = (value) => String(value).padStart(2, '0');
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    return hours > 0 ? `${two(hours)}:${two(minutes)}:${two(secs)}` : `${two(minutes)}:${two(secs)}`;
}
