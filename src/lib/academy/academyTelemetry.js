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
]);

const ALLOWED_EVENT_SET = new Set(ACADEMY_TELEMETRY_EVENT_TYPES);

function sanitizeToken(value, maxLen = 64) {
  if (typeof value !== 'string') return undefined;
  const clean = value
    .trim()
    .replace(/[^A-Za-z0-9._:/-]/g, '')
    .slice(0, maxLen);
  return clean.length > 0 ? clean : undefined;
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
          counts: parsed.counts && typeof parsed.counts === 'object' && !Array.isArray(parsed.counts)
            ? { ...parsed.counts }
            : {},
          lastEventType: parsed.lastEventType || null,
          lastEventAt: parsed.lastEventAt || null,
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

/**
 * Record an allowlisted, zero-PII Poker Academy funnel event.
 * Never throws and never blocks UI navigation.
 */
export function recordAcademyFunnelEvent({
  eventType,
  phaseId,
  courseId,
  lessonId,
  labId,
  questionId,
  result,
  durationSec,
} = {}) {
  try {
    if (typeof eventType !== 'string' || !ALLOWED_EVENT_SET.has(eventType)) {
      return false;
    }

    const ts = Date.now();
    const payload = { eventType };
    const safePhaseId = sanitizeToken(phaseId, 32);
    const safeCourseId = sanitizeToken(courseId, 32);
    const safeLessonId = sanitizeToken(lessonId, 40);
    const safeLabId = sanitizeToken(labId, 40);
    const safeQuestionId = sanitizeToken(questionId, 48);
    const safeResult = sanitizeToken(result, 32);
    const safeDuration = sanitizeDuration(durationSec);

    if (safePhaseId) payload.phaseId = safePhaseId;
    if (safeCourseId) payload.courseId = safeCourseId;
    if (safeLessonId) payload.lessonId = safeLessonId;
    if (safeLabId) payload.labId = safeLabId;
    if (safeQuestionId) payload.questionId = safeQuestionId;
    if (safeResult) payload.result = safeResult;
    if (safeDuration !== undefined) payload.durationSec = safeDuration;

    updateLocalSessionSummary(eventType, ts);

    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const body = JSON.stringify(payload);
      window
        .fetch('/api/training/academy/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
        })
        .catch(() => {
          /* silent non-blocking telemetry */
        });
    }

    return true;
  } catch {
    return false;
  }
}

export default recordAcademyFunnelEvent;
