/**
 * POST /api/training/academy/felt-champion-run
 * ═══════════════════════════════════════════════════════════════════════════
 * Server-graded Felt Lab Champion Run.
 *
 *   { action: 'start' }
 *     Picks fifteen Felt Lab spots from a fresh seed and returns them without
 *     their answers, together with a signed run token. The token is an HMAC
 *     over the account, run id, seed, a digest of the spot set, the pool
 *     version and the expiry (30 minutes).
 *
 *   { action: 'submit', token, answers: [action, ...] }
 *     Verifies the token, refuses another account's run and an expired run,
 *     rebuilds the spots from the seed and grades the actions itself. Each run
 *     id has one graded receipt (academy_lab_runs, lab_id 'felt-lab-champion',
 *     written only here): a replay returns that receipt and is never regraded.
 *     Three graded runs per America/Chicago day.
 *
 * A pass (12 of 15) records the felt-lab-champion badge through the
 * service-role receipt record_academy_felt_lab_champion, which re-checks the
 * stored graded run, then pays academy_felt_lab_champion through
 * award_diamonds_v2. The amount comes from diamond_reward_catalog, the
 * reference pays once, ever. If the receipt function or the catalog row is
 * not installed yet the badge is still recorded and the Diamonds stay
 * pending: the next champion pass pays them.
 *
 * Client-scored Felt Lab runs (/api/training/academy/lab-run) still pay 0.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { withTiming, withTrainingQueryTimeout } from '../../../../src/utils/trainingApiUtils.js';
import { reportApiError } from '../../../../src/lib/apiErrorHandler.js';
import { safeAward } from '../../../../src/lib/rewards/awardGuard.js';
import { ACADEMY_BONUS_REWARDS } from '../../../../src/content/academy/curriculum.js';
import {
  FELT_CHAMPION_RUN,
  championRunSpotKeys,
  gradeChampionRun,
  publicChampionRun,
  validChampionSeed,
} from '../../../../src/components/training/academy/labs/feltLabChampionSpots.js';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  return _supabase;
}

const TOKEN_PREFIX = 'academy-felt-champion-v1:';
const REWARD = ACADEMY_BONUS_REWARDS.feltLabChampion;
const MILESTONE_KEY = REWARD.actionKey;
const RUN_COLUMNS = 'id, user_id, lab_id, mode, tier, correct_count, total_count, accuracy_pct, best_streak, metadata, created_at';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function championRunSecret(env = process.env) {
  const value = env.TRAINING_RECEIPT_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || '';
  return typeof value === 'string' && value.length >= 16 ? value : '';
}

function sign(payload, secret) {
  return createHmac('sha256', secret).update(TOKEN_PREFIX + payload).digest();
}

export function championSetDigest(seed) {
  return createHash('sha256').update(championRunSpotKeys(seed).join('|')).digest('hex').slice(0, 32);
}

export function signChampionRun(claims, secret) {
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  return `${payload}.${sign(payload, secret).toString('base64url')}`;
}

/** The claims of a genuine token, or null for anything altered or malformed. */
export function readChampionRunToken(token, secret) {
  if (!secret || typeof token !== 'string' || token.length > 2048) return null;
  const [payload, encodedSig, extra] = token.split('.');
  if (!payload || !encodedSig || extra !== undefined) return null;
  try {
    const expected = sign(payload, secret);
    const received = Buffer.from(encodedSig, 'base64url');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (claims?.v !== 1 || !UUID_RE.test(String(claims.rid)) || !validChampionSeed(claims.seed)
      || typeof claims.uid !== 'string' || !Number.isFinite(claims.exp) || !Number.isFinite(claims.iat)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function chicagoDate(at) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(at);
}

async function gradedRunsToday(supabase, userId, now) {
  const since = new Date(now.getTime() - 36 * 3600 * 1000).toISOString();
  const { data, error } = await supabase.from('academy_lab_runs').select('id, created_at')
    .eq('user_id', userId).eq('lab_id', FELT_CHAMPION_RUN.labId).gte('created_at', since);
  if (error) throw error;
  const today = chicagoDate(now);
  return (data || []).filter((row) => chicagoDate(new Date(row.created_at)) === today).length;
}

function missingFunction(error) {
  const code = String(error?.code || '');
  return code === '42883' || code === 'PGRST202' || /could not find the function/i.test(String(error?.message || ''));
}

/**
 * Record the badge and pay the lifetime reward for a passed, stored run.
 * Safe to repeat: the badge row is unique per account and the ledger
 * reference pays once, ever.
 */
export async function settleChampionReward(supabase, { userId, runId, deps = {}, nowIso }) {
  const readHeld = async () => {
    const { data, error } = await supabase.from('academy_milestones')
      .select('id, diamonds_awarded, award_reason').eq('user_id', userId).eq('milestone_key', MILESTONE_KEY).maybeSingle();
    if (error) throw error;
    return data;
  };
  const base = { milestoneKey: MILESTONE_KEY, badgeSlug: REWARD.badgeSlug, badgeName: REWARD.label };
  let held = await readHeld();
  if (held && Number(held.diamonds_awarded) > 0) {
    return { ...base, diamondsAwarded: 0, awardReason: 'already_awarded', firstTime: false };
  }

  let firstTime = false;
  if (!held) {
    const { data, error } = await supabase.rpc('record_academy_felt_lab_champion', {
      p_user_id: userId, p_run_id: runId,
    });
    if (error) {
      if (!missingFunction(error)) throw error;
      // The receipt function is not installed yet. The run was graded here,
      // so the badge is earned; the Diamonds wait for the next champion pass.
      const { error: writeErr } = await supabase.from('academy_milestones').upsert({
        user_id: userId, milestone_key: MILESTONE_KEY, badge_slug: REWARD.badgeSlug,
        diamonds_awarded: 0, award_reason: 'pending', awarded_at: nowIso,
      }, { onConflict: 'user_id,milestone_key', ignoreDuplicates: true });
      if (writeErr) throw writeErr;
      held = await readHeld();
      if (!held) throw new Error('Missing Felt Lab Champion receipt');
      return { ...base, diamondsAwarded: 0, awardReason: 'pending', firstTime: true };
    }
    if (typeof data !== 'boolean') throw new Error('Missing Felt Lab Champion receipt');
    firstTime = data;
    held = await readHeld();
    if (!held) throw new Error('Missing Felt Lab Champion receipt');
    if (Number(held.diamonds_awarded) > 0) {
      return { ...base, diamondsAwarded: 0, awardReason: 'already_awarded', firstTime: false };
    }
  }

  let awarded = 0;
  let reason = 'pending';
  const canAward = deps.serviceRoleConfigured !== undefined
    ? Boolean(deps.serviceRoleConfigured) : Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (canAward) {
    const awardRes = await (deps.safeAwardFn || safeAward)(supabase, {
      p_user_id: userId,
      p_action_key: REWARD.actionKey,
      p_reference_id: `${REWARD.actionKey}:${userId}`,
      p_target_id: runId,
      p_metadata: { source: 'zero_to_hero_academy', lab_run_id: runId, graded: 'server' },
    });
    if (awardRes.ok && awardRes.data) {
      awarded = Math.max(0, Number(awardRes.data.awarded) || 0);
      reason = String(awardRes.data.reason || 'ok');
    } else {
      reason = awardRes.migrationMissing ? 'catalog_pending' : 'unavailable';
    }
  }
  if (awarded > 0) {
    const { error } = await supabase.from('academy_milestones')
      .update({ diamonds_awarded: awarded, award_reason: reason }).eq('id', held.id).eq('diamonds_awarded', 0);
    if (error) throw error;
  } else if (reason !== 'pending' && reason !== held.award_reason) {
    const { error } = await supabase.from('academy_milestones')
      .update({ award_reason: reason }).eq('id', held.id).eq('diamonds_awarded', 0);
    if (error) throw error;
  }
  return { ...base, diamondsAwarded: awarded, awardReason: awarded > 0 ? reason : (reason === 'ok' ? 'pending' : reason), firstTime };
}

function receiptBody(row, attemptsLeft) {
  const meta = row.metadata || {};
  return {
    runId: row.id,
    correctCount: row.correct_count,
    totalCount: row.total_count,
    accuracyPct: row.accuracy_pct,
    passed: meta.passed === true,
    passMark: { correct: FELT_CHAMPION_RUN.passCorrect, total: FELT_CHAMPION_RUN.spotCount },
    review: Array.isArray(meta.review) ? meta.review : [],
    attemptsLeft,
  };
}

export function createFeltChampionRunHandler(deps = {}) {
  return async function handler(req, res) {
    try {
      withTiming(res);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vary', 'Authorization');
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
      }
      if (deps.rateLimitFn ? !deps.rateLimitFn(req, res, LIMITS.write) : !applyRateLimit(req, res, LIMITS.write)) return;

      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });
      const supabase = deps.supabase || getSupabase();
      const { user, error: authError } = await (deps.getUser || getServerUserWithFallback)(req, supabase);
      if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Invalid token' });

      const secret = deps.secret !== undefined ? deps.secret : championRunSecret();
      if (!secret) {
        return res.status(503).json({ success: false, code: 'CHAMPION_RUN_UNAVAILABLE',
          error: 'Champion Runs are unavailable right now.' });
      }
      const now = deps.now ? new Date(typeof deps.now === 'function' ? deps.now() : deps.now) : new Date();
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

      if (body.action === 'start') {
        const used = await withTrainingQueryTimeout(
        gradedRunsToday(supabase, user.id, now),
        6_500,
        'ACADEMY_FELT_CHAMPION_TIMEOUT',
      );
        const attemptsLeft = Math.max(0, FELT_CHAMPION_RUN.dailyAttempts - used);
        if (attemptsLeft === 0) {
          return res.status(429).json({ success: false, code: 'CHAMPION_RUN_DAILY_LIMIT', attemptsLeft: 0,
            error: 'You have used today\'s Champion Runs. Come back tomorrow.' });
        }
        const seed = deps.seedFn ? deps.seedFn() : randomBytes(12).toString('hex');
        const runId = deps.runIdFn ? deps.runIdFn() : randomUUID();
        const iat = now.getTime();
        const exp = iat + FELT_CHAMPION_RUN.expiryMinutes * 60 * 1000;
        const runToken = signChampionRun({
          v: 1, uid: user.id, rid: runId, seed, set: championSetDigest(seed),
          pool: FELT_CHAMPION_RUN.poolVersion, iat, exp,
        }, secret);
        return res.status(200).json({
          success: true, runId, token: runToken, expiresAt: new Date(exp).toISOString(),
          spots: publicChampionRun(seed), attemptsLeft,
          passMark: { correct: FELT_CHAMPION_RUN.passCorrect, total: FELT_CHAMPION_RUN.spotCount },
        });
      }

      if (body.action !== 'submit') {
        return res.status(400).json({ success: false, error: 'action must be start or submit' });
      }
      const claims = readChampionRunToken(body.token, secret);
      if (!claims) return res.status(400).json({ success: false, code: 'CHAMPION_RUN_INVALID', error: 'This run could not be verified.' });
      if (claims.uid !== user.id) {
        return res.status(403).json({ success: false, code: 'CHAMPION_RUN_OTHER_ACCOUNT', error: 'This run belongs to another account.' });
      }

      // One graded receipt per run id: a replay returns it and is never regraded.
      const { data: prior, error: priorErr } = await supabase.from('academy_lab_runs').select(RUN_COLUMNS)
        .eq('id', claims.rid).eq('user_id', user.id).maybeSingle();
      if (priorErr) throw priorErr;
      let row = prior && prior.lab_id === FELT_CHAMPION_RUN.labId ? prior : null;
      if (prior && !row) return res.status(409).json({ success: false, error: 'Run ID already used' });

      if (!row) {
        if (now.getTime() > claims.exp) {
          return res.status(410).json({ success: false, code: 'CHAMPION_RUN_EXPIRED', error: 'This run has expired. Start a new one.' });
        }
        if (claims.pool !== FELT_CHAMPION_RUN.poolVersion || claims.set !== championSetDigest(claims.seed)) {
          return res.status(409).json({ success: false, code: 'CHAMPION_RUN_STALE', error: 'The spots changed. Start a new run.' });
        }
        const used = await withTrainingQueryTimeout(
        gradedRunsToday(supabase, user.id, now),
        6_500,
        'ACADEMY_FELT_CHAMPION_TIMEOUT',
      );
        if (used >= FELT_CHAMPION_RUN.dailyAttempts) {
          return res.status(429).json({ success: false, code: 'CHAMPION_RUN_DAILY_LIMIT', attemptsLeft: 0,
            error: 'You have used today\'s Champion Runs. Come back tomorrow.' });
        }
        const graded = gradeChampionRun(claims.seed, body.answers);
        const values = {
          id: claims.rid,
          user_id: user.id,
          lab_id: FELT_CHAMPION_RUN.labId,
          mode: FELT_CHAMPION_RUN.mode,
          tier: FELT_CHAMPION_RUN.tier,
          correct_count: graded.correctCount,
          total_count: graded.totalCount,
          accuracy_pct: graded.accuracyPct,
          best_streak: graded.bestStreak,
          duration_sec: Math.max(0, Math.min(7200, Math.round((now.getTime() - claims.iat) / 1000))),
          metadata: {
            graded: 'server', passed: graded.passed, seed: claims.seed, set: claims.set, pool: claims.pool,
            passCorrect: FELT_CHAMPION_RUN.passCorrect, review: graded.review,
          },
          created_at: now.toISOString(),
        };
        const inserted = await supabase.from('academy_lab_runs').insert(values).select(RUN_COLUMNS).maybeSingle();
        if (inserted.error) {
          if (inserted.error.code !== '23505') throw inserted.error;
          const raced = await supabase.from('academy_lab_runs').select(RUN_COLUMNS)
            .eq('id', claims.rid).eq('user_id', user.id).maybeSingle();
          if (raced.error) throw raced.error;
          if (!raced.data || raced.data.lab_id !== FELT_CHAMPION_RUN.labId) {
            return res.status(409).json({ success: false, error: 'Run ID already used' });
          }
          row = raced.data;
        } else {
          row = inserted.data;
        }
        if (!row?.id) throw new Error('Missing Champion Run receipt');
      }

      const used = await withTrainingQueryTimeout(
        gradedRunsToday(supabase, user.id, now),
        6_500,
        'ACADEMY_FELT_CHAMPION_TIMEOUT',
      );
      const result = receiptBody(row, Math.max(0, FELT_CHAMPION_RUN.dailyAttempts - used));
      let badgeAwarded = null;
      if (result.passed) {
        badgeAwarded = await settleChampionReward(supabase, { userId: user.id, runId: row.id, deps, nowIso: now.toISOString() });
      }
      return res.status(200).json({
        success: true, replay: Boolean(prior), ...result,
        badgeAwarded, rewardsAwarded: badgeAwarded ? [badgeAwarded] : [],
      });
    } catch (error) {
      if (error?.code === 'ACADEMY_FELT_CHAMPION_TIMEOUT') {
        return res.status(503).json({
          success: false,
          code: 'ACADEMY_FELT_CHAMPION_TIMEOUT',
          error: 'Academy Champion Run lookup timed out. Please retry shortly.',
        });
      }
      try { reportApiError(error, req); } catch (_) {}
      console.warn('[AcademyFeltChampionRun] Error:', error?.message || error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  };
}

export default createFeltChampionRunHandler();
