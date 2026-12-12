/**
 * GET /api/training/ops-funnel
 * -----------------------------------------------------------------------------
 * Authenticated telemetry summary aggregating bounded Training journey funnel
 * events (`public.training_events`) and open/recent question quality reports
 * (`public.training_question_reports`).
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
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

function percentile(sortedNums, p) {
  if (!Array.isArray(sortedNums) || sortedNums.length === 0) return null;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return Math.round(sortedNums[idx]);
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ success: false, error: 'Auth required' });
  }

  try {
    const supabase = getSupabase();
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, supabase);
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (authError || !user?.id) {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const [eventsOutcome, reportsOutcome] = await Promise.all([
      supabase
        .from('training_events')
        .select('id, session_id, event_data, created_at')
        .eq('event_type', 'training_journey')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('training_question_reports')
        .select('id, game_id, question_id, reason, created_at, resolved_at')
        .order('created_at', { ascending: false })
        .limit(250)
        .then((result) => result)
        .catch(() => ({ data: [], error: { message: 'reports_unavailable' } })),
    ]);

    if (eventsOutcome.error) {
      console.warn('[OpsFunnel] training_events query failed:', eventsOutcome.error.message);
      return res.status(503).json({ success: false, error: 'Training funnel telemetry is temporarily unavailable' });
    }

    const events = Array.isArray(eventsOutcome.data) ? eventsOutcome.data : [];
    const reports = !reportsOutcome?.error && Array.isArray(reportsOutcome?.data)
      ? reportsOutcome.data
      : [];

    const elapsedSamples = [];
    const stages = {};
    const gameStats = new Map();
    let launchFailureTotal = 0;
    const failureByStage = {};

    for (const row of events) {
      const payload = row?.event_data && typeof row.event_data === 'object' ? row.event_data : {};
      const stage = String(payload.stage || 'unknown').trim() || 'unknown';
      const gameId = String(payload.game_id || '').trim() || 'unknown';
      const elapsedMs = Number(payload.elapsed_ms);

      stages[stage] = (stages[stage] || 0) + 1;
      if (Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs <= 120_000) {
        elapsedSamples.push(elapsedMs);
      }

      if (!gameStats.has(gameId)) {
        gameStats.set(gameId, { gameId, launches: 0, completions: 0, failureCount: 0 });
      }
      const stat = gameStats.get(gameId);
      if (/launch|start|open|init/i.test(stage)) stat.launches += 1;
      if (/complete|finish|graded|first_answer|ready/i.test(stage)) stat.completions += 1;
      if (/fail|error|timeout|abort/i.test(stage)) {
        stat.failureCount += 1;
        launchFailureTotal += 1;
        failureByStage[stage] = (failureByStage[stage] || 0) + 1;
      }
    }

    elapsedSamples.sort((a, b) => a - b);
    const latency = {
      p50Ms: percentile(elapsedSamples, 50),
      p95Ms: percentile(elapsedSamples, 95),
      sampleCount: elapsedSamples.length,
    };

    const topGames = [...gameStats.values()]
      .filter((g) => g.gameId !== 'unknown')
      .sort((a, b) => (b.launches - a.launches) || (b.completions - a.completions) || a.gameId.localeCompare(b.gameId))
      .slice(0, 10);

    const spotMap = new Map();
    for (const rep of reports) {
      const gameId = String(rep?.game_id || 'unknown');
      const questionId = String(rep?.question_id || 'unknown');
      const reason = String(rep?.reason || 'unspecified');
      const key = `${gameId}|${questionId}`;
      if (!spotMap.has(key)) {
        spotMap.set(key, {
          gameId,
          questionId,
          reportCount: 0,
          openCount: 0,
          reasonCounts: {},
        });
      }
      const item = spotMap.get(key);
      item.reportCount += 1;
      if (!rep.resolved_at) item.openCount += 1;
      item.reasonCounts[reason] = (item.reasonCounts[reason] || 0) + 1;
    }

    const topReportedSpots = [...spotMap.values()]
      .sort((a, b) => (b.openCount - a.openCount) || (b.reportCount - a.reportCount))
      .slice(0, 10)
      .map((item) => {
        const topReason = Object.entries(item.reasonCounts)
          .sort((a, b) => b[1] - a[1])[0]?.[0] || 'unspecified';
        return {
          gameId: item.gameId,
          questionId: item.questionId,
          reportCount: item.reportCount,
          openCount: item.openCount,
          topReason,
        };
      });

    return res.status(200).json({
      success: true,
      latency,
      stages,
      launchFailures: {
        total: launchFailureTotal,
        byStage: failureByStage,
      },
      topGames,
      topReportedSpots,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch (_reportErr) {
      console.warn('[OpsFunnel] Error reporting failed:', _reportErr?.message || _reportErr);
    }
    console.warn('[OpsFunnel] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Ops funnel telemetry request failed' });
    }
    return undefined;
  }
}
