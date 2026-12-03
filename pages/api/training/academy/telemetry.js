/**
 * POST /api/training/academy/telemetry
 * ===========================================================================
 * Lightweight zero-PII funnel telemetry endpoint for Zero-To-Hero Poker Academy.
 *
 * - POST-only (405 on all other HTTP methods)
 * - Allowlist-validated eventType only
 * - Enforces <= 2KB payload size cap
 * - Strips and forbids PII fields; logs structured zero-PII metric line
 * - Never fails if optional database tables are absent
 * ===========================================================================
 */

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

const MAX_PAYLOAD_BYTES = 2048;

const ALLOWED_EVENT_TYPES = new Set([
  'lesson_view',
  'lesson_complete',
  'lab_complete',
  'exam_submit',
  'offline_pack_save',
  'seo_micro_try',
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

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.write || LIMITS.read)) return;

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

    const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
    if (!ALLOWED_EVENT_TYPES.has(eventType)) {
      return res.status(400).json({ success: false, error: 'Unsupported telemetry eventType' });
    }

    for (const key of Object.keys(body)) {
      if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
        return res.status(400).json({ success: false, error: 'PII fields are not permitted' });
      }
    }

    const metric = {
      eventType,
      phaseId: sanitizeSafeToken(body.phaseId, 32),
      courseId: sanitizeSafeToken(body.courseId, 32),
      lessonId: sanitizeSafeToken(body.lessonId, 40),
      labId: sanitizeSafeToken(body.labId, 40),
      questionId: sanitizeSafeToken(body.questionId, 48),
      result: sanitizeSafeToken(body.result, 32),
      durationSec: sanitizeDuration(body.durationSec),
      ts: new Date().toISOString(),
    };

    const compactMetric = Object.fromEntries(
      Object.entries(metric).filter(([, v]) => v !== undefined)
    );

    console.info('[AcademyTelemetry]', JSON.stringify(compactMetric));

    return res.status(200).json({
      success: true,
      recorded: true,
    });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyTelemetry] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
