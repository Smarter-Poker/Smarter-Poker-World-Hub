/**
 * GET /api/training/roi-correlation
 * -----------------------------------------------------------------------------
 * Authenticated weekly correlation between GTO Training volume/EV-loss
 * (`public.training_answers`) and real poker results (`public.bankroll_ledger`)
 * across the last 8 weeks.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function mondayUtcIso(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayOffset = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - dayOffset);
  return utc.toISOString().slice(0, 10);
}

function buildEightWeekSkeleton(now = new Date()) {
  const currentMonday = new Date(`${mondayUtcIso(now)}T00:00:00.000Z`);
  const weeks = [];
  const byWeek = new Map();
  for (let i = 7; i >= 0; i -= 1) {
    const d = new Date(currentMonday);
    d.setUTCDate(d.getUTCDate() - i * 7);
    const weekStart = d.toISOString().slice(0, 10);
    const bucket = {
      weekStart,
      handsTrained: 0,
      correctCount: 0,
      measuredEvCount: 0,
      evLossSum: 0,
      bankrollNetUsd: 0,
      bankrollSessions: 0,
    };
    weeks.push(bucket);
    byWeek.set(weekStart, bucket);
  }
  return { weeks, byWeek, windowStartDate: weeks[0].weekStart };
}

function computeCorrelationDirection(formattedWeeks) {
  const overlapAll = formattedWeeks.filter(
    (w) => w.handsTrained > 0 && w.bankrollSessions > 0 && w.accuracyPct !== null,
  );
  if (overlapAll.length < 2) return 'insufficient_data';

  const evOverlap = overlapAll.filter(
    (w) => w.avgEvLossBb !== null && Number.isFinite(Number(w.avgEvLossBb)),
  );
  const useEvMetric = evOverlap.length >= 2;
  const sample = useEvMetric ? evOverlap : overlapAll;

  // Never mix -avgEvLossBb and accuracyPct in the same Pearson r vector.
  const xs = sample.map((w) => (useEvMetric ? -Number(w.avgEvLossBb) : Number(w.accuracyPct)));
  const ys = sample.map((w) => Number(w.bankrollNetUsd));
  const meanX = xs.reduce((s, v) => s + v, 0) / xs.length;
  const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX <= 0 || varY <= 0) return 'neutral';
  const r = cov / Math.sqrt(varX * varY);
  if (r >= 0.15) return 'positive';
  if (r <= -0.15) return 'negative';
  return 'neutral';
}

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    withTiming(res);

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const supabase = getSupabase();
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const { weeks, byWeek, windowStartDate } = buildEightWeekSkeleton(new Date());
    const windowStartIso = `${windowStartDate}T00:00:00.000Z`;

    const [answersRes, ledgerRes] = await withTrainingQueryTimeout(
      Promise.all([
        supabase
          .from('training_answers')
          .select('answered_at, ev_loss, ev_loss_measured, solver_verified, is_correct')
          .eq('user_id', user.id)
          .gte('answered_at', windowStartIso)
          .order('answered_at', { ascending: true })
          .limit(2500),
        supabase
          .from('bankroll_ledger')
          .select('gross_in, gross_out, entry_date, category, is_revision')
          .eq('user_id', user.id)
          .eq('is_revision', false)
          .in('category', ['poker_cash', 'poker_mtt'])
          .gte('entry_date', windowStartDate)
          .order('entry_date', { ascending: true })
          .limit(500),
      ]),
      6_500,
      'TRAINING_ROI_TIMEOUT',
    );

    if (answersRes.error) {
      console.warn('[RoiCorrelation] training_answers query failed:', answersRes.error.message);
      return res.status(503).json({ success: false, error: 'Training correlation data is temporarily unavailable' });
    }
    if (ledgerRes.error) {
      console.warn('[RoiCorrelation] bankroll_ledger query failed:', ledgerRes.error.message);
      return res.status(503).json({ success: false, error: 'Bankroll correlation data is temporarily unavailable' });
    }

    for (const row of answersRes.data || []) {
      const weekKey = mondayUtcIso(row.answered_at);
      const bucket = weekKey ? byWeek.get(weekKey) : null;
      if (!bucket) continue;
      bucket.handsTrained += 1;
      if (row.is_correct === true) bucket.correctCount += 1;
      if (
        row.solver_verified === true
        && row.ev_loss_measured === true
        && row.ev_loss !== null
        && row.ev_loss !== undefined
        && row.ev_loss !== ''
        && Number.isFinite(Number(row.ev_loss))
      ) {
        bucket.measuredEvCount += 1;
        bucket.evLossSum += Math.max(0, Number(row.ev_loss));
      }
    }

    for (const entry of ledgerRes.data || []) {
      const weekKey = mondayUtcIso(entry.entry_date);
      const bucket = weekKey ? byWeek.get(weekKey) : null;
      if (!bucket) continue;
      const net = (Number(entry.gross_out) || 0) - (Number(entry.gross_in) || 0);
      bucket.bankrollNetUsd += net;
      bucket.bankrollSessions += 1;
    }

    const formattedWeeks = weeks.map((b) => ({
      weekStart: b.weekStart,
      handsTrained: b.handsTrained,
      avgEvLossBb: b.measuredEvCount > 0
        ? Math.round((b.evLossSum / b.measuredEvCount) * 1000) / 1000
        : null,
      accuracyPct: b.handsTrained > 0
        ? Math.round((b.correctCount / b.handsTrained) * 1000) / 10
        : null,
      bankrollNetUsd: Math.round(b.bankrollNetUsd * 100) / 100,
      bankrollSessions: b.bankrollSessions,
    }));

    const totalHandsTrained = formattedWeeks.reduce((s, w) => s + w.handsTrained, 0);
    const totalBankrollNetUsd = Math.round(
      formattedWeeks.reduce((s, w) => s + w.bankrollNetUsd, 0) * 100,
    ) / 100;

    const firstHalfMeasured = weeks.slice(0, 4).reduce((s, b) => s + b.measuredEvCount, 0);
    const secondHalfMeasured = weeks.slice(4, 8).reduce((s, b) => s + b.measuredEvCount, 0);
    let evLossDeltaPct = null;
    if (firstHalfMeasured > 0 && secondHalfMeasured > 0) {
      const firstAvg = weeks.slice(0, 4).reduce((s, b) => s + b.evLossSum, 0) / firstHalfMeasured;
      const secondAvg = weeks.slice(4, 8).reduce((s, b) => s + b.evLossSum, 0) / secondHalfMeasured;
      if (firstAvg > 0) {
        evLossDeltaPct = Math.round(((secondAvg - firstAvg) / firstAvg) * 1000) / 10;
      }
    }

    const correlationDirection = computeCorrelationDirection(formattedWeeks);

    return res.status(200).json({
      success: true,
      weeks: formattedWeeks,
      summary: {
        totalHandsTrained,
        evLossDeltaPct,
        totalBankrollNetUsd,
        correlationDirection,
      },
    });
  } catch (err) {
    if (err?.code === 'TRAINING_ROI_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_ROI_TIMEOUT',
        error: 'Training ROI correlation lookup timed out. Please retry shortly.',
      });
    }
    try {
      reportApiError(err, req);
    } catch (_reportError) {
      const msg = _reportError?.message || String(_reportError);
      console.warn('[RoiCorrelation] Error reporting failed:', msg);
    }
    console.warn('[RoiCorrelation] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }
}
