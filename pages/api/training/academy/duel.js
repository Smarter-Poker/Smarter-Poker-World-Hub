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
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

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

function getDuelSecret() {
  return (
    process.env.ACADEMY_DUEL_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'sp-academy-duel-v1'
  );
}

export function signDuelReceipt({ duelCode, mode, seed, score, total }) {
  const canonical = `v1|${String(duelCode)}|${String(mode)}|${String(seed)}|${Number(score)}|${Number(total)}`;
  return crypto.createHmac('sha256', getDuelSecret()).update(canonical).digest('hex');
}

export function verifyDuelSignature(row) {
  if (!row || typeof row.signature !== 'string' || !row.signature) return false;
  const expected = signDuelReceipt({
    duelCode: row.duel_code ?? row.duelCode,
    mode: row.mode,
    seed: row.seed,
    score: row.score,
    total: row.total,
  });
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
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 32) return '';
  return cleaned;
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

async function handleGet(req, res) {
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  res.setHeader('Cache-Control', 'public, max-age=30');

  const duelCode = sanitizeDuelCode(req.query?.code);
  if (!duelCode) {
    return res.status(400).json({ success: false, error: 'Valid duel code is required' });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const { data: row, error } = await supabase
    .from('academy_duel_challenges')
    .select(DUEL_SELECT_COLUMNS)
    .eq('duel_code', duelCode)
    .maybeSingle();

  if (error) {
    console.warn('[AcademyDuel] GET lookup error:', error.message || error.code);
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  if (!row) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const verified = verifyDuelSignature(row);
  return res.status(200).json({
    success: true,
    duel: formatDuelReceipt(row, verified),
  });
}

async function handleCreate(req, res, body) {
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
  const supabase = getSupabase();
  let creatorUserId = null;

  if (supabase && req.headers.authorization?.match(/^Bearer\s+/i)) {
    try {
      const { user } = await getServerUserWithFallback(req, supabase);
      if (user?.id) creatorUserId = user.id;
    } catch {
      // Guest or expired token falls back gracefully to anonymous creator
    }
  }

  const nowIso = new Date().toISOString();
  let lastCode = generateDuelCode();
  let lastSignature = signDuelReceipt({ duelCode: lastCode, mode, seed, score, total });

  if (supabase) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) {
        lastCode = generateDuelCode();
        lastSignature = signDuelReceipt({ duelCode: lastCode, mode, seed, score, total });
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
            duel: formatDuelReceipt(inserted, true),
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

  // Graceful signed-payload fallback if DB table is not yet migrated or transiently unavailable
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
      verified: true,
      rematchCount: 0,
      bestChallengerScore: null,
      bestChallengerName: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  });
}

async function handleRematch(req, res, body) {
  const duelCode = sanitizeDuelCode(body.duelCode || body.code);
  if (!duelCode) {
    return res.status(400).json({ success: false, error: 'Valid duelCode is required' });
  }

  const challengerScore = parseStrictInt(body.challengerScore);
  if (challengerScore === null || challengerScore < 0 || challengerScore > 10) {
    return res
      .status(400)
      .json({ success: false, error: 'challengerScore must be an integer from 0 to 10' });
  }

  const challengerName = sanitizeDisplayName(body.challengerName, 'Academy Challenger');
  const supabase = getSupabase();
  if (!supabase) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('academy_duel_challenges')
    .select(DUEL_SELECT_COLUMNS)
    .eq('duel_code', duelCode)
    .maybeSingle();

  if (fetchErr || !existing) {
    return res.status(404).json({ success: false, error: 'Duel challenge not found' });
  }

  const boundedScore = Math.min(Number(existing.total || 5), challengerScore);
  const nextRematchCount = Number(existing.rematch_count || 0) + 1;
  const hasPreviousBest =
    existing.best_challenger_score !== null && existing.best_challenger_score !== undefined;
  const improved = !hasPreviousBest || boundedScore > Number(existing.best_challenger_score);
  const nextBestScore = improved ? boundedScore : Number(existing.best_challenger_score);
  const nextBestName = improved ? challengerName : existing.best_challenger_name;
  const nowIso = new Date().toISOString();

  const { data: updated, error: updateErr } = await supabase
    .from('academy_duel_challenges')
    .update({
      rematch_count: nextRematchCount,
      best_challenger_score: nextBestScore,
      best_challenger_name: nextBestName,
      updated_at: nowIso,
    })
    .eq('duel_code', duelCode)
    .select(DUEL_SELECT_COLUMNS)
    .maybeSingle();

  if (updateErr || !updated) {
    throw updateErr || new Error('Failed to record duel rematch');
  }

  return res.status(200).json({
    success: true,
    duel: formatDuelReceipt(updated, verifyDuelSignature(updated)),
  });
}

export default async function handler(req, res) {
  try {
    withTiming(res);

    if (req.method === 'GET') {
      return await handleGet(req, res);
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    if (!applyRateLimit(req, res, LIMITS.write || LIMITS.read)) return;

    const body = parseRequestBody(req);
    if (!body) {
      return res.status(400).json({ success: false, error: 'Invalid JSON payload' });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
    if (action === 'create') {
      return await handleCreate(req, res, body);
    }
    if (action === 'rematch') {
      return await handleRematch(req, res, body);
    }

    return res.status(400).json({ success: false, error: 'Unsupported duel action' });
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_) {}
    console.warn('[AcademyDuel] Error:', error?.message || error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
