/**
 * First-Party Trivia Real-User Monitoring (RUM) Telemetry Collector.
 *
 * Zero third-party SaaS, zero PII, 100% SSR-safe.
 * Captures Core Web Vitals (LCP, INP, CLS) via native PerformanceObserver plus
 * bounded API latency samples. Each collector (one `initTriviaRumTelemetry`
 * call) flushes at most one compact beacon via
 * navigator.sendBeacon('/api/trivia/rum-beacon', ...), and one tab sends at
 * most RUM_BEACON_TAB_MAX_PER_WINDOW beacons in any window
 * (TRIVIA-RUM-BEACON-BUDGET-1, src/lib/trivia/rumBeaconBudget.mjs).
 */

import { RUM_BEACON_SENT_TIMES_KEY, claimRumBeaconSlot } from './rumBeaconBudget.mjs';

export const RUM_BEACON_ENDPOINT = '/api/trivia/rum-beacon';
const MAX_API_SAMPLES = 20;
const MAX_LCP_MS = 120_000;
const MAX_INP_MS = 60_000;
const MAX_CLS = 50;
const CLS_SESSION_GAP_MS = 1000;
const CLS_SESSION_WINDOW_MS = 5000;

const apiTimingBuffer = [];
let activeRumSurface = null;
let activeRumInstanceId = 0;

// When this tab sent its beacons. Kept in sessionStorage so a reload does not
// start a new count; held here when the browser refuses storage.
let memorySentTimes = [];

function tabStorage(options) {
    if (options && 'storage' in options) return options.storage || null;
    try {
        return typeof window !== 'undefined' ? window.sessionStorage || null : null;
    } catch {
        return null;
    }
}

function readSentTimes(storage) {
    if (!storage) return memorySentTimes;
    try {
        const parsed = JSON.parse(storage.getItem(RUM_BEACON_SENT_TIMES_KEY) || '[]');
        // A write the browser refused leaves storage behind the in-memory copy.
        return Array.isArray(parsed) && parsed.length >= memorySentTimes.length ? parsed : memorySentTimes;
    } catch {
        return memorySentTimes;
    }
}

function writeSentTimes(storage, sentTimes) {
    memorySentTimes = sentTimes;
    if (!storage) return;
    try {
        storage.setItem(RUM_BEACON_SENT_TIMES_KEY, JSON.stringify(sentTimes));
    } catch {
        // Storage full or refused: the in-memory copy still counts this tab.
    }
}

function sanitizeEndpoint(endpoint) {
    const raw = String(endpoint ?? '').trim();
    if (!raw) return '';
    const withoutQuery = raw.split(/[?#]/)[0];
    if (!withoutQuery.startsWith('/')) return '';
    const clean = withoutQuery.slice(0, 120);
    return /^\/[a-z0-9/_.-]{1,120}$/i.test(clean) ? clean : '';
}

function sanitizeSurface(surface) {
    const clean = String(surface ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return clean.slice(0, 40) || 'trivia';
}

/**
 * Record a compact first-party Trivia API timing sample.
 * Strips query parameters and never stores user identifiers or payload data.
 */
export function recordTriviaApiTiming(endpoint, durationMs, status = 200) {
    const cleanEndpoint = sanitizeEndpoint(endpoint);
    const dur = Number(durationMs);
    const code = Number(status);
    if (!cleanEndpoint) return false;
    if (!Number.isFinite(dur) || dur < 0 || dur > 120_000) return false;
    const safeStatus = Number.isInteger(code) && code >= 0 && code <= 599 ? code : 0;

    if (apiTimingBuffer.length >= MAX_API_SAMPLES) {
        apiTimingBuffer.shift();
    }
    apiTimingBuffer.push({
        endpoint: cleanEndpoint,
        durationMs: Math.round(dur),
        status: safeStatus,
    });
    return true;
}

/**
 * Inspect currently buffered API latency samples (primarily for unit tests).
 */
export function getRecordedTriviaApiTimings() {
    return apiTimingBuffer.map((entry) => ({ ...entry }));
}

/**
 * Clear buffered API latency samples (primarily for unit tests).
 */
export function resetTriviaApiTimings() {
    apiTimingBuffer.length = 0;
    activeRumSurface = null;
    memorySentTimes = [];
}

/**
 * Initialize first-party Core Web Vitals + API latency telemetry for a Trivia
 * surface. Returns a cleanup function that disconnects observers and listeners.
 */
export function initTriviaRumTelemetry(surface = 'trivia', options = {}) {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return () => {};
    }

    const cleanSurface = sanitizeSurface(surface);
    // Scope buffered API timings to the active surface: drop stale timings when switching surfaces.
    if (activeRumSurface !== null && activeRumSurface !== cleanSurface) {
        apiTimingBuffer.length = 0;
    }
    activeRumSurface = cleanSurface;
    activeRumInstanceId += 1;
    const instanceId = activeRumInstanceId;

    const sendBeaconImpl = typeof options.sendBeacon === 'function'
        ? options.sendBeacon
        : (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
            ? (url, body) => navigator.sendBeacon(url, body)
            : null);

    const metrics = {
        lcpMs: null,
        inpMs: null,
        cls: 0,
        hasClsSample: false,
    };
    let clsSessionValue = 0;
    let clsSessionStart = 0;
    let clsSessionPrev = 0;

    const observers = [];
    let sent = false;

    if (typeof PerformanceObserver !== 'undefined') {
        const supportedTypes = Array.isArray(PerformanceObserver.supportedEntryTypes)
            ? PerformanceObserver.supportedEntryTypes
            : null;

        const attachObserver = (type, observeOpts, handler) => {
            if (supportedTypes && !supportedTypes.includes(type)) return;
            try {
                const observer = new PerformanceObserver((list) => {
                    const entries = typeof list?.getEntries === 'function' ? list.getEntries() : [];
                    handler(entries);
                });
                observer.observe({ type, buffered: true, ...observeOpts });
                observers.push(observer);
            } catch {
                // Browser does not support this PerformanceObserver entry type.
            }
        };

        attachObserver('largest-contentful-paint', {}, (entries) => {
            const last = entries[entries.length - 1];
            if (last && Number.isFinite(last.startTime) && last.startTime >= 0 && last.startTime <= MAX_LCP_MS) {
                metrics.lcpMs = Math.round(last.startTime);
            }
        });

        // Standard Core Web Vitals max 5s session-window CLS (1s max gap, 5s max window).
        attachObserver('layout-shift', {}, (entries) => {
            for (const entry of entries) {
                if (entry && !entry.hadRecentInput && Number.isFinite(entry.value) && entry.value >= 0) {
                    const startTime = Number.isFinite(entry.startTime) ? entry.startTime : 0;
                    const withinGap = clsSessionValue > 0 && (startTime - clsSessionPrev) < CLS_SESSION_GAP_MS;
                    const withinWindow = clsSessionValue > 0 && (startTime - clsSessionStart) < CLS_SESSION_WINDOW_MS;
                    if (withinGap && withinWindow) {
                        clsSessionValue += entry.value;
                        clsSessionPrev = startTime;
                    } else {
                        clsSessionValue = entry.value;
                        clsSessionStart = startTime;
                        clsSessionPrev = startTime;
                    }
                    if (clsSessionValue > metrics.cls) {
                        metrics.cls = clsSessionValue;
                    }
                    metrics.hasClsSample = true;
                }
            }
        });

        attachObserver('event', { durationThreshold: 16 }, (entries) => {
            for (const entry of entries) {
                if (entry && Number(entry.interactionId) > 0 && Number.isFinite(entry.duration) && entry.duration >= 0) {
                    const rounded = Math.round(entry.duration);
                    if (rounded <= MAX_INP_MS && (metrics.inpMs === null || rounded > metrics.inpMs)) {
                        metrics.inpMs = rounded;
                    }
                }
            }
        });
    }

    const flush = () => {
        if (sent) return false;
        const apiLatencies = activeRumInstanceId === instanceId
            ? apiTimingBuffer.splice(0, MAX_API_SAMPLES)
            : [];
        const safeLcpMs = metrics.lcpMs !== null && metrics.lcpMs >= 0 && metrics.lcpMs <= MAX_LCP_MS
            ? metrics.lcpMs
            : null;
        const safeInpMs = metrics.inpMs !== null && metrics.inpMs >= 0 && metrics.inpMs <= MAX_INP_MS
            ? metrics.inpMs
            : null;
        const safeCls = metrics.hasClsSample && Number.isFinite(metrics.cls) && metrics.cls >= 0 && metrics.cls <= MAX_CLS
            ? Number(metrics.cls.toFixed(4))
            : null;
        const hasVitals = safeLcpMs !== null || safeInpMs !== null || safeCls !== null;
        if (!hasVitals && apiLatencies.length === 0) return false;

        sent = true;
        if (!sendBeaconImpl) return false;

        // The tab's own ceiling: a beacon over it is not sent, so the route's
        // cap is never reached by the tabs it budgets for.
        const storage = tabStorage(options);
        const now = typeof options.now === 'function' ? options.now() : Date.now();
        const slot = claimRumBeaconSlot(readSentTimes(storage), now);
        if (!slot.allowed) return false;
        writeSentTimes(storage, slot.sentTimes);

        const payload = {
            surface: cleanSurface,
            lcpMs: safeLcpMs,
            inpMs: safeInpMs,
            cls: safeCls,
            apiLatencies,
        };

        try {
            const serialized = JSON.stringify(payload);
            const body = typeof Blob !== 'undefined'
                ? new Blob([serialized], { type: 'application/json' })
                : serialized;
            return Boolean(sendBeaconImpl(RUM_BEACON_ENDPOINT, body));
        } catch {
            return false;
        }
    };

    const handlePageHide = () => {
        flush();
    };

    const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
            flush();
        }
    };

    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
        flush();
        if (activeRumInstanceId === instanceId) {
            apiTimingBuffer.length = 0;
            activeRumSurface = null;
        }
        for (const observer of observers) {
            try {
                observer.disconnect();
            } catch {
                // Ignore disconnect errors during teardown.
            }
        }
        observers.length = 0;
        window.removeEventListener('pagehide', handlePageHide);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
}
