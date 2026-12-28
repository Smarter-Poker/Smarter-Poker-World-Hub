/**
 * POST /api/training/academy/telemetry
 * ===========================================================================
 * Lightweight zero-PII funnel telemetry endpoint for Zero-To-Hero Poker Academy.
 *
 * - POST-only (405 on all other HTTP methods)
 * - Allowlist-validated eventType only
 * - Enforces <= 2KB payload size cap
 * - Strips and forbids PII fields; logs structured zero-PII metric line
 * - Persists validated zero-PII rows to public.academy_funnel_events via
 *   service_role with graceful fallback if table is not yet migrated
 * ===========================================================================
 */

import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { isSyntheticAnalyticsRequest } from '../../../../src/lib/academy/isSyntheticAnalyticsRequest.mjs';
import { isProductionRuntime } from '../../../../src/lib/isProductionRuntime.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return null;
    }
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return _supabase;
}

const MAX_PAYLOAD_BYTES = 2048;
const MAX_BATCH_EVENTS = 25;

export const ALLOWED_EVENT_TYPES = new Set([
  'lesson_view',
  'lesson_complete',
  'lab_complete',
  'exam_submit',
  'offline_pack_save',
  'seo_micro_try',
  'placement_start',
  'placement_complete',
  'video_watched',
  // Academy entry first-screen A/B test (src/lib/academy/entryExperiment.mjs):
  // result entry-<a|b>[-paid] only.
  'academy_entry_exposure',
  'academy_entry_start',
  // Reader page views and first answers (src/lib/academy/readerTelemetry.mjs):
  // result 'page-<n>' or 'page-<n>-correct|incorrect', lessonId only.
  'reader_page_view',
  'reader_answer',
  // First Seat card shown / pressed by a Course 1 graduate
  // (src/lib/academy/firstSeatTracking.mjs), no other fields.
  'first_seat_seen',
  'first_seat_pressed',
]);

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'phone',
  'phonenumber',
  'token',
  'accesstoken',
  'password',
  'authorization',
  'name',
  'fullname',
  'username',
  'ip',
  'ipaddress',
  'address',
  'user',
  'userid',
]);

function sanitizeSafeToken(value, maxLen = 64) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('@') || /bearer\s+/i.test(trimmed)) return undefined;
  const clean = trimmed.replace(/[^A-Za-z0-9._:/-]/g, '').slice(0, maxLen);
  return clean.length > 0 ? clean : undefined;
}

function sanitizeDuration(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.min(86400, Math.round(num * 10) / 10);
}

export function createAcademyTelemetryHandler(deps = {}) {
  return async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.write || LIMITS.read) : !applyRateLimit(req, res, LIMITS.write || LIMITS.read)) return;

    const rawBody =
      typeof req.body === 'string'
        ? req.body
        : req.body && typeof req.body === 'object'
          ? JSON.stringify(req.body)
          : '';

    if (Buffer.byteLength(rawBody, 'utf8') > MAX_PAYLOAD_BYTES) {
      return res.status(413).json({ success: false, error: 'Telemetry payload exceeds 2KB limit' });
    }

    let body = {};
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
      }
    } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      body = req.body;
    }

    const isBatch = Array.isArray(body.events);
    const rawEvents = isBatch
      ? body.events
      : [body];
    if (rawEvents.length === 0 || rawEvents.length > MAX_BATCH_EVENTS) {
      return res.status(400).json({ success: false, error: 'Telemetry batch must contain 1 to 25 events' });
    }

    const validatedMetrics = [];
    const nowIso = new Date().toISOString();
    for (const item of rawEvents) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return res.status(400).json({ success: false, error: 'Invalid telemetry event object' });
      }
      const eventType = typeof item.eventType === 'string' ? item.eventType.trim() : '';
      if (!ALLOWED_EVENT_TYPES.has(eventType)) {
        return res.status(400).json({ success: false, error: 'Unsupported telemetry eventType' });
      }
      for (const key of Object.keys(item)) {
        if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
          return res.status(400).json({ success: false, error: 'PII fields are not permitted' });
        }
      }
      validatedMetrics.push({
        eventType,
        phaseId: sanitizeSafeToken(item.phaseId, eventType === 'video_watched' ? 64 : 32),
        courseId: sanitizeSafeToken(item.courseId, 32),
        lessonId: sanitizeSafeToken(item.lessonId, 40),
        labId: sanitizeSafeToken(item.labId, 40),
        questionId: sanitizeSafeToken(item.questionId, 48),
        result: sanitizeSafeToken(item.result, 32),
        durationSec: sanitizeDuration(item.durationSec),
        ts: nowIso,
      });
    }

    const syntheticEnv =
      deps.env !== undefined ? deps.env : deps.supabase === undefined ? process.env : {};
    const checkSynthetic =
      typeof deps.isSyntheticAnalyticsRequest === 'function'
        ? deps.isSyntheticAnalyticsRequest
        : isSyntheticAnalyticsRequest;
    if (checkSynthetic(req, syntheticEnv)) {
      return res.status(200).json({
        success: true,
        skipped: 'synthetic',
        ...(isBatch ? { count: validatedMetrics.length } : {}),
      });
    }

    for (const metric of validatedMetrics) {
      const compactMetric = Object.fromEntries(
        Object.entries(metric).filter(([, v]) => v !== undefined)
      );
      console.info('[AcademyTelemetry]', JSON.stringify(compactMetric));
    }

    let persisted = false;
    try {
      // Only the production site keeps funnel rows. The synthetic check above
      // knows CI and loopback; a Vercel preview is neither and holds the same
      // database key. `deps.env` is the test seam; a route run for real reads
      // its own environment.
      const live = isProductionRuntime(deps.env !== undefined ? deps.env : process.env);
      const supabase = !live ? null : deps.supabase !== undefined ? deps.supabase : getSupabase();
      if (supabase) {
        const dbRows = validatedMetrics.map((metric) => ({
          event_type: metric.eventType,
          phase_id: metric.phaseId ?? null,
          course_id: metric.courseId ?? null,
          lesson_id: metric.lessonId ?? null,
          lab_id: metric.labId ?? null,
          result: metric.result ?? null,
          duration_sec:
            metric.durationSec !== undefined ? Math.max(0, Math.round(metric.durationSec)) : 0,
        }));
        const { error: insertErr } = await withTrainingQueryTimeout(
          supabase.from('academy_funnel_events').insert(dbRows.length === 1 ? dbRows[0] : dbRows),
          4_000,
          'ACADEMY_TELEMETRY_TIMEOUT',
        );
        if (!insertErr) {
          persisted = true;
        } else {
          console.warn('[AcademyTelemetry] DB insert skipped:', insertErr.message || insertErr.code);
        }
      }
    } catch (dbErr) {
      console.warn('[AcademyTelemetry] DB insert fallback:', dbErr?.message || dbErr);
    }

    return res.status(200).json({
      success: true,
      recorded: true,
      ...(isBatch ? { count: validatedMetrics.length } : {}),
      persisted,
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyTelemetry] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createAcademyTelemetryHandler();
