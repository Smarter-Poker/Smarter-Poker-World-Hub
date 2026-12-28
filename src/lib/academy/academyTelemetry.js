/**
 * ZERO-TO-HERO POKER ACADEMY - ZERO-PII CLIENT FUNNEL TELEMETRY
 * ===========================================================================
 * Lightweight non-blocking funnel event recorder for Poker Academy learning
 * interactions. Strictly allowlists event types and safe structural IDs;
 * never collects or transmits PII, emails, tokens, or personal names.
 * ===========================================================================
 */

export const ACADEMY_TELEMETRY_SESSION_KEY = 'sp_academy_funnel_session_v1';

export const ACADEMY_TELEMETRY_EVENT_TYPES = Object.freeze([
  'lesson_view',
  'lesson_complete',
  'lab_complete',
  'exam_submit',
  'offline_pack_save',
  'seo_micro_try',
  'placement_start',
  'placement_complete',
  // Academy entry first-screen A/B test (entryExperiment.mjs): result
  // entry-<a|b>[-paid], once per visitor each.
  'academy_entry_exposure',
  'academy_entry_start',
  // Reader page views and first answers (readerTelemetry.mjs), for the admin
  // Most Confusing Pages report. The page number rides in result.
  'reader_page_view',
  'reader_answer',
  // The First Seat card for Course 1 graduates (firstSeatTracking.mjs), once
  // per browser, for the admin graduate funnel.
  'first_seat_seen',
  'first_seat_pressed',
  // Academy clip completions (videoProgress.js), routed through the same paced
  // queue so clip watches never collide with reader/lesson telemetry.
  'video_watched',
]);

const ALLOWED_EVENT_SET = new Set(ACADEMY_TELEMETRY_EVENT_TYPES);

const QUEUE_KEY = 'sp_academy_funnel_queue_v1';
const SHARED_NEXT_AT_KEY = 'sp_academy_funnel_next_at_v1';
const MAX_PENDING = 256;
const MAX_BATCH_EVENTS = 20;
const MAX_BATCH_BYTES = 1800;
// The anonymous collector allows 30 writes/minute. 3000 ms yields at most 21
// POSTs per rolling 60 s window (70% of 30), staying below the 80% near-miss
// threshold (24/30), and shared across tabs via localStorage.
const SEND_INTERVAL_MS = 3000;
const MAX_ATTEMPTS = 3;
const LAB_IDS = new Set([
  'showdown-judge', 'table-flow', 'position-radar', 'lingo-decoder', 'floor-ruling',
  'hand-matrix', 'pot-odds-outs', 'board-texture', 'chip-stack-speed', 'felt-lab',
  'plo-variant-trap', 'villain-story', 'felt-lab-orbit',
]);
const STRUCTURAL_FIELDS = {
  phaseId: /^(?:phase-[1-5]|placement|tier_[1-6]|full_orbit|endless_tier6|pack_(?:nine-max|multiway|plo|bubble|live-rules))$/,
  courseId: /^course-[1-5]-[1-4]$/,
  lessonId: /^(?:lesson-[1-5]-[1-4]-[1-5]|lesson-c2-[a-d]-[1-5])$/,
  questionId: /^(?:phase-[1-5]|course-[1-5]-[1-4]|capstone|placement)$/,
  result: /^(?:pass|fail|complete|offline_queued|(?:story_reading_|plo_|variants_)?(?:100|[1-9]?\d)pct|page-[1-9]\d?(?:-(?:correct|incorrect))?|entry-[ab](?:-paid)?)$/,
};

const VIDEO_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function safePayload(input) {
  if (!ALLOWED_EVENT_SET.has(input?.eventType)) return null;
  const payload = { eventType: input.eventType };
  for (const [key, pattern] of Object.entries(STRUCTURAL_FIELDS)) {
    if (typeof input[key] === 'string' && pattern.test(input[key])) payload[key] = input[key];
  }
  if (input.eventType === 'video_watched' && !payload.phaseId && typeof input.phaseId === 'string' && VIDEO_SLUG_RE.test(input.phaseId.trim())) {
    payload.phaseId = input.phaseId.trim();
  }
  if (LAB_IDS.has(input.labId)) payload.labId = input.labId;
  const duration = sanitizeDuration(input.durationSec);
  if (duration !== undefined) payload.durationSec = duration;
  return payload;
}

function sanitizeDuration(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.min(86400, Math.round(num * 10) / 10);
}

function updateLocalSessionSummary(eventType, ts) {
  try {
    if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return;
    const raw = window.sessionStorage.getItem(ACADEMY_TELEMETRY_SESSION_KEY);
    let summary = {
      startedAt: ts,
      totalEvents: 0,
      counts: {},
      lastEventType: null,
      lastEventAt: null,
    };
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        summary = {
          startedAt: Number.isFinite(Number(parsed.startedAt)) ? Number(parsed.startedAt) : ts,
          totalEvents: Number.isFinite(Number(parsed.totalEvents)) ? Number(parsed.totalEvents) : 0,
          counts: Object.fromEntries(ACADEMY_TELEMETRY_EVENT_TYPES
            .filter((key) => Number.isSafeInteger(parsed.counts?.[key]) && parsed.counts[key] >= 0)
            .map((key) => [key, parsed.counts[key]])),
        };
      }
    }
    summary.totalEvents += 1;
    summary.counts[eventType] = (Number(summary.counts[eventType]) || 0) + 1;
    summary.lastEventType = eventType;
    summary.lastEventAt = ts;
    window.sessionStorage.setItem(ACADEMY_TELEMETRY_SESSION_KEY, JSON.stringify(summary));
  } catch {
    /* ignore sessionStorage unavailability or quota errors */
  }
}

export function getAcademyFunnelSessionSummary() {
  try {
    if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return null;
    const raw = window.sessionStorage.getItem(ACADEMY_TELEMETRY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

let queue = { pending: [], nextAt: 0 };
let storageAvailable = true;
let timer = null;
let sending = false;
let paused = false;

function refreshQueue() {
  if (!storageAvailable) return;
  try {
    const raw = window.sessionStorage.getItem(QUEUE_KEY);
    if (!raw) return;
    const stored = JSON.parse(raw);
    if (!Array.isArray(stored?.pending)) return;
    const pending = [];
    for (const item of stored.pending.slice(0, MAX_PENDING)) {
      const payload = safePayload(item?.payload);
      if (payload && Number.isInteger(item.attempts) && item.attempts >= 0 && item.attempts < MAX_ATTEMPTS) {
        pending.push({ payload, attempts: item.attempts });
      }
    }
    queue = { pending, nextAt: Number.isFinite(stored.nextAt) ? stored.nextAt : 0 };
  } catch {
    // Blocked storage and malformed data cannot interfere with the learning UI.
  }
}

function saveQueue() {
  if (!storageAvailable) return;
  try {
    window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // A stale stored snapshot must never overwrite subsequent in-memory events.
    storageAvailable = false;
    try {
      window.sessionStorage.removeItem(QUEUE_KEY);
    } catch {
      /* storage may be disabled entirely */
    }
  }
}

function retryTime(response) {
  const now = Date.now();
  const header = response.headers?.get('Retry-After')?.trim();
  if (header && /^\d+$/.test(header)) {
    const ms = Number(header) * 1000;
    if (Number.isSafeInteger(now + ms)) return now + ms;
  } else if (header) {
    const date = Date.parse(header);
    if (Number.isFinite(date)) return date;
  }
  return now + 60000;
}

function readSharedNextAt() {
  try {
    const raw = window.localStorage?.getItem?.(SHARED_NEXT_AT_KEY);
    const val = Number(raw);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

function writeSharedNextAt(ts) {
  try {
    const prev = readSharedNextAt();
    if (ts > prev) window.localStorage?.setItem?.(SHARED_NEXT_AT_KEY, String(ts));
  } catch {
    /* ignore storage restrictions */
  }
}

function takeNextBatch(pending) {
  const batch = [];
  let bytes = 12; // {"events":[]}
  while (pending.length > 0 && batch.length < MAX_BATCH_EVENTS) {
    const nextBytes = JSON.stringify(pending[0].payload).length + 1;
    if (batch.length > 0 && bytes + nextBytes > MAX_BATCH_BYTES) break;
    batch.push(pending.shift());
    bytes += nextBytes;
  }
  return batch;
}

async function drainQueue() {
  if (sending || timer !== null || paused || typeof window === 'undefined' || typeof window.fetch !== 'function' || window.navigator?.onLine === false) return;
  refreshQueue();
  if (!queue.pending.length) return;
  const effectiveNextAt = Math.max(queue.nextAt, readSharedNextAt());
  const delay = effectiveNextAt - Date.now();
  if (delay > 0) {
    timer = window.setTimeout(() => {
      timer = null;
      void drainQueue();
    }, Math.min(delay, 2147483647));
    return;
  }

  sending = true;
  // Commit the dispatch before fetch so navigating away cannot replay an uncertain POST.
  const batch = takeNextBatch(queue.pending);
  queue.nextAt = Math.max(Date.now() + SEND_INTERVAL_MS, readSharedNextAt());
  writeSharedNextAt(queue.nextAt);
  saveQueue();
  const bodyObj = batch.length === 1 ? batch[0].payload : { events: batch.map((b) => b.payload) };
  try {
    const response = await window.fetch('/api/training/academy/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
      keepalive: true,
    });
    if (response.status === 429) {
      refreshQueue();
      const nextRetry = Math.max(queue.nextAt, retryTime(response));
      queue.nextAt = nextRetry;
      writeSharedNextAt(nextRetry);
      const retryable = [];
      for (const item of batch) {
        item.attempts++;
        if (item.attempts < MAX_ATTEMPTS) retryable.push(item);
      }
      if (retryable.length > 0) {
        queue.pending.unshift(...retryable.slice(0, Math.max(0, MAX_PENDING - queue.pending.length)));
      }
      saveQueue();
    }
  } catch {
    // Only an explicit rate-limit rejection proves the server did not record the event.
  } finally {
    sending = false;
    void drainQueue();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener?.('pagehide', () => {
    paused = true;
    window.clearTimeout(timer);
    timer = null;
  });
  window.addEventListener?.('pageshow', () => {
    paused = false;
    void drainQueue();
  });
  window.addEventListener?.('online', () => { void drainQueue(); });
  void drainQueue();
}

/** Record a logical event once. Network delivery is independent of React renders. */
export function recordAcademyFunnelEvent(input = {}, meta = undefined) {
  try {
    const normalizedInput =
      typeof input === 'string'
        ? { ...(meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {}), eventType: input }
        : input;
    const payload = safePayload(normalizedInput);
    if (!payload) return false;
    if (typeof window === 'undefined') return true;
    updateLocalSessionSummary(payload.eventType, Date.now());
    refreshQueue();
    if (queue.pending.length >= MAX_PENDING) return false;
    queue.pending.push({ payload, attempts: 0 });
    saveQueue();
    void drainQueue();
    return true;
  } catch {
    return false;
  }
}

export default recordAcademyFunnelEvent;
