/**
 * GET / POST /api/training/academy/duel
 * ===========================================================================
 * Server-signed Friend Duel Challenge receipts for Zero-to-Hero Poker Academy.
 *
 * - GET  ?code=SP-D-XXXXXXXX : Public read (Cache-Control: public, max-age=30),
 *   verifies HMAC-SHA256 receipt signature and returns { success: true, duel }
 *   or clean 404.
 * - POST { action: 'create', mode, seed, score, total, creatorName } :
 *   Validates payload, generates short unique duel_code (SP-D-...), signs
 *   HMAC receipt, persists to public.academy_duel_challenges (with graceful
 *   signed-payload fallback if DB table is not yet migrated).
 * - POST { action: 'rematch', duelCode, challengerScore, challengerName } :
 *   Increments rematch_count and updates best_challenger_score /
 *   best_challenger_name when improved.
 * ===========================================================================
 */

import crypto from 'crypto';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import {
  DUEL_CODE_RE,
  gradeDuelChallengerAnswers,
  normalizeDuelCode,
} from '../../../../src/lib/academy/duelContract.mjs';

export { DUEL_CODE_RE, normalizeDuelCode };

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

const VALID_MODES = new Set(['showdown', 'floor']);
const DUEL_SELECT_COLUMNS =
  'duel_code, creator_name, mode, seed, score, total, signature, rematch_count, best_challenger_score, best_challenger_name, created_at, updated_at';

const DUEL_HMAC_SECRET_ENV_KEYS = [
  'ACADEMY_DUEL_SECRET',
  'TRAINING_RECEIPT_SECRET',
  'SUPABASE_JWT_SECRET',
  'CRON_SECRET',
  'NEXTAUTH_SECRET',
];

const RECENT_REMATCH_RECEIPTS = new Map();
const MAX_RECENT_REMATCH_RECEIPTS = 2000;

export function resolveDuelHmacSecret(env = process.env) {
  for (const key of DUEL_HMAC_SECRET_ENV_KEYS) {
    const val = typeof env?.[key] === 'string' ? env[key].trim() : '';
    if (val && val.length >= 16) {
      return val;
    }
  }
  return null;
}

export function hasDuelSigningSecret(env = process.env) {
  return Boolean(resolveDuelHmacSecret(env));
}

export function signDuelReceipt({ duelCode, mode, seed, score, total }, env = process.env) {
  const canonical = `v1|${String(duelCode)}|${String(mode)}|${String(seed)}|${Number(score)}|${Number(total)}`;
  const secret = resolveDuelHmacSecret(env);
  if (!secret) {
    const unsignedDigest = crypto.createHash('sha256').update(canonical).digest('hex');
    return `unverified:${unsignedDigest}`;
  }
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

export function verifyDuelSignature(row, env = process.env) {
  if (!row || typeof row.signature !== 'string' || !row.signature) return false;
  if (row.signature.startsWith('unverified:')) return false;
  const secret = resolveDuelHmacSecret(env);
  if (!secret) return false;
  const canonical = `v1|${String(row.duel_code ?? row.duelCode)}|${String(row.mode)}|${String(row.seed)}|${Number(row.score)}|${Number(row.total)}`;
  const expected = crypto.createHmac('sha256', secret).update(canonical).digest('hex');
  try {
    const a = Buffer.from(row.signature, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function sanitizeDuelCode(raw) {
  return normalizeDuelCode(raw);
}

function sanitizeClientRematchId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64);
  return cleaned.length >= 3 ? cleaned : '';
}

function sanitizeSeed(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : '';
}

function sanitizeDisplayName(raw, fallback = 'Academy Challenger') {
  const cleaned = String(raw || '')
    .replace(/[<>"'`\u2013\u2014]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);
  return cleaned || fallback;
}

function generateDuelCode() {
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `SP-D-${suffix}`;
}

function parseStrictInt(val) {
  if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
    return null;
  }
  const n = Number(val);
  if (!Number.isInteger(n)) return null;
  return n;
}

function formatDuelReceipt(row, verified = true) {
  return {
    duelCode: row.duel_code,
    creatorName: row.creator_name,
    mode: row.mode,
    seed: row.seed,
    score: Number(row.score),
    total: Number(row.total),
    signature: row.signature,
    verified: Boolean(verified),
    rematchCount: Number(row.rematch_count || 0),
    bestChallengerScore:
      row.best_challenger_score !== null && row.best_challenger_score !== undefined
        ? Number(row.best_challenger_score)
        : null,
    bestChallengerName: row.best_challenger_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseRequestBody(req) {
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body;
  }
  return {};
}

async function handleGet(req, res, deps = {}) {
  if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.read) : !applyRateLimit(req, res, LIMITS.read)) return;
  res.setHeader('Cache-Control', 'public, max-age=30');

  const duelCode = sanitizeDuelCode(req.query?.code);
  if (!duelCode) {
    return res.status(400).json({ success: false, error: 'Valid duel code is required' });
  }

  const supabase = deps.supabase !== undefined ? deps.supabase : getSupabase();
  if (!supabase) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const { data: row, error } = await withTrainingQueryTimeout(
    supabase
      .from('academy_duel_challenges')
      .select(DUEL_SELECT_COLUMNS)
      .eq('duel_code', duelCode)
      .maybeSingle(),
    6_500,
    'ACADEMY_DUEL_TIMEOUT',
  );

  if (error) {
    console.warn('[AcademyDuel] GET lookup error:', error.message || error.code);
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  if (!row) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const verified = verifyDuelSignature(row, deps.env || process.env);
  return res.status(200).json({
    success: true,
    duel: formatDuelReceipt(row, verified),
  });
}

async function handleCreate(req, res, body, deps = {}) {
  const env = deps.env || process.env;
  const mode = typeof body.mode === 'string' ? body.mode.trim().toLowerCase() : '';
  if (!VALID_MODES.has(mode)) {
    return res.status(400).json({ success: false, error: 'Mode must be showdown or floor' });
  }

  const seed = sanitizeSeed(body.seed);
  if (!seed) {
    return res.status(400).json({ success: false, error: 'Valid duel seed is required' });
  }

  const total = body.total === undefined ? 5 : parseStrictInt(body.total);
  if (total === null || total < 1 || total > 10) {
    return res.status(400).json({ success: false, error: 'Total must be an integer from 1 to 10' });
  }

  const score = parseStrictInt(body.score);
  if (score === null || score < 0 || score > total) {
    return res
      .status(400)
      .json({ success: false, error: `Score must be an integer from 0 to ${total}` });
  }

  const creatorName = sanitizeDisplayName(body.creatorName, 'Academy Challenger');
  const supabase = deps.supabase !== undefined ? deps.supabase : getSupabase();
  let creatorUserId = null;

  if (supabase && req.headers?.authorization?.match(/^Bearer\s+/i)) {
    try {
      const resolveUser = deps.getUser || getServerUserWithFallback;
      const { user } = await resolveUser(req, supabase);
      if (user?.id) creatorUserId = user.id;
    } catch {
      // Guest or expired token falls back gracefully to anonymous creator
    }
  }

  const nowIso = new Date().toISOString();
  let lastCode = generateDuelCode();
  let lastSignature = signDuelReceipt({ duelCode: lastCode, mode, seed, score, total }, env);
  const signedVerified = hasDuelSigningSecret(env);

  if (supabase) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) {
        lastCode = generateDuelCode();
        lastSignature = signDuelReceipt({ duelCode: lastCode, mode, seed, score, total }, env);
      }
      try {
        const { data: inserted, error: insertErr } = await supabase
          .from('academy_duel_challenges')
          .insert({
            duel_code: lastCode,
            creator_user_id: creatorUserId,
            creator_name: creatorName,
            mode,
            seed,
            score,
            total,
            signature: lastSignature,
            rematch_count: 0,
            created_at: nowIso,
            updated_at: nowIso,
          })
          .select(DUEL_SELECT_COLUMNS)
          .maybeSingle();

        if (!insertErr && inserted) {
          return res.status(200).json({
            success: true,
            persisted: true,
            duel: formatDuelReceipt(inserted, verifyDuelSignature(inserted, env)),
          });
        }

        if (insertErr?.code === '23505') {
          continue;
        }

        console.warn('[AcademyDuel] DB insert skipped:', insertErr?.message || insertErr?.code);
        break;
      } catch (dbErr) {
        console.warn('[AcademyDuel] DB insert fallback:', dbErr?.message || dbErr);
        break;
      }
    }
  }

  // Graceful payload fallback if DB table is not yet migrated or transiently unavailable
  return res.status(200).json({
    success: true,
    persisted: false,
    duel: {
      duelCode: lastCode,
      creatorName,
      mode,
      seed,
      score,
      total,
      signature: lastSignature,
      verified: signedVerified,
      rematchCount: 0,
      bestChallengerScore: null,
      bestChallengerName: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  });
}

async function handleRematch(req, res, body, deps = {}) {
  const env = deps.env || process.env;
  const duelCode = sanitizeDuelCode(body.duelCode || body.code);
  if (!duelCode) {
    return res.status(400).json({ success: false, error: 'Valid duelCode is required' });
  }

  const hasChallengerAnswers = Array.isArray(body.challengerAnswers);
  if (hasChallengerAnswers && body.challengerAnswers.length > 20) {
    return res.status(400).json({ success: false, error: 'Too many challengerAnswers' });
  }

  const rawChallengerScore = parseStrictInt(body.challengerScore);
  if (!hasChallengerAnswers && (rawChallengerScore === null || rawChallengerScore < 0 || rawChallengerScore > 10)) {
    return res
      .status(400)
      .json({ success: false, error: 'challengerScore must be an integer from 0 to 10' });
  }

  const challengerName = sanitizeDisplayName(body.challengerName, 'Academy Challenger');
  const clientRematchId = sanitizeClientRematchId(
    body.clientRematchId || body.metadata?.clientRematchId
  );

  const supabase = deps.supabase !== undefined ? deps.supabase : getSupabase();
  if (!supabase) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  let { data: existing, error: fetchErr } = await supabase
    .from('academy_duel_challenges')
    .select(DUEL_SELECT_COLUMNS)
    .eq('duel_code', duelCode)
    .maybeSingle();

  if (fetchErr || !existing) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const duelTotal = Math.max(1, Math.min(10, Number(existing.total || 5)));
  const verifiedGrading = hasChallengerAnswers
    ? gradeDuelChallengerAnswers({
        mode: existing.mode,
        seed: existing.seed,
        total: duelTotal,
        challengerAnswers: body.challengerAnswers,
      })
    : null;
  const boundedScore = verifiedGrading
    ? Math.min(duelTotal, verifiedGrading.score)
    : Math.min(duelTotal, rawChallengerScore);

  const receiptStore = deps.rematchReceipts || RECENT_REMATCH_RECEIPTS;
  const receiptKey = clientRematchId ? `${duelCode}:${clientRematchId}` : '';

  if (receiptKey && receiptStore.has(receiptKey)) {
    const prior = receiptStore.get(receiptKey);
    const nowIso = new Date().toISOString();
    const canUpdateBestName =
      challengerName !== prior.challengerName &&
      existing.best_challenger_score !== null &&
      existing.best_challenger_score !== undefined &&
      Number(existing.best_challenger_score) === prior.score &&
      existing.best_challenger_name === prior.challengerName;

    prior.challengerName = challengerName;

    if (canUpdateBestName) {
      const { data: nameUpdated, error: nameUpdateErr } = await supabase
        .from('academy_duel_challenges')
        .update({
          best_challenger_name: challengerName,
          updated_at: nowIso,
        })
        .eq('duel_code', duelCode)
        .eq('rematch_count', Number(existing.rematch_count || 0))
        .select(DUEL_SELECT_COLUMNS)
        .maybeSingle();

      if (!nameUpdateErr && nameUpdated) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          duel: formatDuelReceipt(nameUpdated, verifyDuelSignature(nameUpdated, env)),
        });
      }
    }

    return res.status(200).json({
      success: true,
      idempotent: true,
      duel: formatDuelReceipt(existing, verifyDuelSignature(existing, env)),
    });
  }

  let updated = null;
  let lastErr = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      const refetch = await supabase
        .from('academy_duel_challenges')
        .select(DUEL_SELECT_COLUMNS)
        .eq('duel_code', duelCode)
        .maybeSingle();
      if (refetch.error || !refetch.data) {
        return res.status(404).json({ success: false, error: 'Duel challenge not found' });
      }
      existing = refetch.data;
    }

    const expectedRematchCount = Number(existing.rematch_count || 0);
    const nextRematchCount = expectedRematchCount + 1;
    const hasPreviousBest =
      existing.best_challenger_score !== null && existing.best_challenger_score !== undefined;
    const prevBest = hasPreviousBest ? Number(existing.best_challenger_score) : -1;
    const nextBestScore = hasPreviousBest ? Math.max(prevBest, boundedScore) : boundedScore;
    const improved = !hasPreviousBest || boundedScore > prevBest;
    const nextBestName = improved ? challengerName : existing.best_challenger_name;
    const nowIso = new Date().toISOString();

    const { data: casUpdated, error: updateErr } = await supabase
      .from('academy_duel_challenges')
      .update({
        rematch_count: nextRematchCount,
        best_challenger_score: nextBestScore,
        best_challenger_name: nextBestName,
        updated_at: nowIso,
      })
      .eq('duel_code', duelCode)
      .eq('rematch_count', expectedRematchCount)
      .select(DUEL_SELECT_COLUMNS)
      .maybeSingle();

    if (updateErr) {
      lastErr = updateErr;
      break;
    }
    if (casUpdated) {
      updated = casUpdated;
      break;
    }
  }

  if (!updated) {
    throw lastErr || new Error('Failed to record duel rematch after CAS retries');
  }

  if (receiptKey) {
    if (receiptStore.size >= MAX_RECENT_REMATCH_RECEIPTS) {
      const oldestKey = receiptStore.keys().next().value;
      if (oldestKey) receiptStore.delete(oldestKey);
    }
    receiptStore.set(receiptKey, {
      score: boundedScore,
      challengerName,
    });
  }

  return res.status(200).json({
    success: true,
    duel: formatDuelReceipt(updated, verifyDuelSignature(updated, env)),
  });
}

export function createAcademyDuelHandler(deps = {}) {
  return async function handler(req, res) {
  try {
    withTiming(res);

    if (req.method === 'GET') {
      return await handleGet(req, res, deps);
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.write || LIMITS.read) : !applyRateLimit(req, res, LIMITS.write || LIMITS.read)) return;

    const body = parseRequestBody(req);
    if (!body) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
    if (action === 'create') {
      return await handleCreate(req, res, body, deps);
    }
    if (action === 'rematch') {
      return await handleRematch(req, res, body, deps);
    }

    return res.status(400).json({ success: false, error: 'Unsupported duel action' });
  } catch (error) {
    if (error?.code === 'ACADEMY_DUEL_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'ACADEMY_DUEL_TIMEOUT',
        error: 'Academy duel lookup timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyDuel] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
  };
}

export default createAcademyDuelHandler();
