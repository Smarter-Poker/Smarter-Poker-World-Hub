/**
 * GET / POST /api/training/admin-inventory
 * -----------------------------------------------------------------------------
 * Admin-only endpoint exposing:
 *   - GET ?view=coverage : 107-game reviewed question coverage & report counts
 *   - GET ?view=search   : searchable review ledger metadata + artifactChecksum lookup
 *   - GET ?view=reports  : bounded question dispute queue (zero reporter PII)
 *   - GET ?view=impact   : bounded affected-attempt & shared-artifact impact counts
 *   - GET ?view=export   : downloadable CSV/JSON 107-game coverage certification report
 *   - POST               : auditable dispute triage (resolve / dismiss / quarantine_recommended)
 *
 * Never exposes answer choices, solution payloads, or player PII. Fails closed
 * (401/403) for unauthenticated or non-admin callers.
 */

import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeIdentifier, sanitizeParam, withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../../../src/lib/training/approvedQuestionReviews.mjs';
import {
  buildReportResolutionRecord,
  buildTrainingAdminCoverageSummary,
  formatTrainingAdminCoverageCsv,
  searchTrainingReviewInventory,
  summarizeQuestionConfusionFlags,
} from '../../../src/lib/training/adminReviewInventory.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ADMIN_INVENTORY_TIMEOUT_MS = 6_500;

async function withAdminTimeout(promise) {
  if (typeof setTimeout !== 'function') return promise;
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('TRAINING_ADMIN_INVENTORY_TIMEOUT');
      err.code = 'TRAINING_ADMIN_INVENTORY_TIMEOUT';
      reject(err);
    }, ADMIN_INVENTORY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
  }
}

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

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const rateLimitBucket = req.method === 'POST' ? LIMITS.write : LIMITS.read;
  if (!applyRateLimit(req, res, rateLimitBucket)) return;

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

    const isAdmin = Boolean(
      user?.app_metadata?.role === 'admin'
      || user?.app_metadata?.is_admin === true
      || user?.role === 'service_role',
    );
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'Admin access required' });
    }

    // ── POST: Dispute triage (resolve / dismiss / quarantine_recommended) ──
    if (req.method === 'POST') {
      const record = buildReportResolutionRecord({
        action: req.body?.action,
        note: req.body?.note,
        adminUserId: user.id,
      });
      if (!record) {
        return res.status(400).json({ success: false, error: 'Invalid triage action' });
      }
      const reportId = typeof req.body?.reportId === 'string' && UUID_RE.test(req.body.reportId.trim())
        ? req.body.reportId.trim()
        : null;
      const gameId = sanitizeParam(req.body?.gameId, 100);
      const questionId = sanitizeIdentifier(req.body?.questionId, 180);

      if (!reportId && (!gameId || !questionId)) {
        return res.status(400).json({ success: false, error: 'Provide reportId or both gameId and questionId' });
      }

      let updateQuery = supabase
        .from('training_question_reports')
        .update({
          resolved_at: record.resolved_at,
          resolution: record.resolution,
        });
      if (reportId) {
        updateQuery = updateQuery.eq('id', reportId);
      } else {
        updateQuery = updateQuery.eq('game_id', gameId).eq('question_id', questionId).is('resolved_at', null);
      }
      const { data: updatedRows, error: updateError } = await updateQuery.select('id, game_id, question_id, resolved_at, resolution');
      if (updateError) {
        console.warn('[AdminInventory] Report triage failed:', updateError.message);
        return res.status(500).json({ success: false, error: 'Could not update report triage state' });
      }
      const updated = Array.isArray(updatedRows) ? updatedRows : [];
      return res.status(200).json({
        success: true,
        action: record.action,
        updatedCount: updated.length,
        resolvedAt: record.resolved_at,
        resolution: record.resolution,
      });
    }

    // ── GET views ──────────────────────────────────────────────────────────
    const view = String(req.query?.view || 'coverage').trim().toLowerCase();

    if (view === 'search') {
      const result = searchTrainingReviewInventory({
        ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
        gameId: req.query?.gameId,
        status: req.query?.status,
        sourceKind: req.query?.sourceKind,
        artifactChecksum: req.query?.artifactChecksum,
        query: req.query?.q,
        limit: req.query?.limit,
        offset: req.query?.offset,
      });
      return res.status(200).json({
        success: true,
        view: 'search',
        ...result,
      });
    }

    if (view === 'reports') {
      const statusFilter = String(req.query?.status || 'open').trim().toLowerCase();
      const gameFilter = sanitizeParam(req.query?.gameId, 100);
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query?.limit, 10) || 50));
      let query = supabase
        .from('training_question_reports')
        .select('id, game_id, question_id, reason, note, created_at, resolved_at, resolution')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (statusFilter === 'open') query = query.is('resolved_at', null);
      else if (statusFilter === 'resolved') query = query.not('resolved_at', 'is', null);
      if (gameFilter) query = query.eq('game_id', gameFilter);

      const { data, error } = await withAdminTimeout(query);
      if (error) {
        return res.status(503).json({ success: false, error: 'Question reports are temporarily unavailable' });
      }
      const items = (Array.isArray(data) ? data : []).map((row) => ({
        id: row.id,
        gameId: row.game_id,
        questionId: row.question_id,
        reason: row.reason,
        note: row.note || null,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at || null,
        resolution: row.resolution || null,
      }));
      return res.status(200).json({
        success: true,
        view: 'reports',
        status: statusFilter,
        count: items.length,
        items,
      });
    }

    if (view === 'impact') {
      const questionId = sanitizeIdentifier(req.query?.questionId, 180);
      const gameId = sanitizeParam(req.query?.gameId, 100);
      if (!questionId) {
        return res.status(400).json({ success: false, error: 'questionId required' });
      }
      const ledgerMatches = searchTrainingReviewInventory({
        ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
        gameId,
        query: questionId,
        limit: 20,
      }).items.filter((item) => item.questionId === questionId);
      const artifactChecksum = ledgerMatches.find((item) => item.artifactChecksum)?.artifactChecksum || null;
      const sharedArtifactMatches = artifactChecksum
        ? searchTrainingReviewInventory({
            ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
            artifactChecksum,
            limit: 100,
          }).totalMatches
        : 0;

      const [answersRes, reportsRes, openReportsRes] = await withAdminTimeout(Promise.all([
        supabase
          .from('training_answers')
          .select('id', { count: 'exact', head: true })
          .eq('question_id', questionId)
          .then((r) => r)
          .catch(() => ({ count: null, error: { message: 'answers_unavailable' } })),
        supabase
          .from('training_question_reports')
          .select('id', { count: 'exact', head: true })
          .eq('question_id', questionId)
          .then((r) => r)
          .catch(() => ({ count: null, error: { message: 'reports_unavailable' } })),
        supabase
          .from('training_question_reports')
          .select('id', { count: 'exact', head: true })
          .eq('question_id', questionId)
          .is('resolved_at', null)
          .then((r) => r)
          .catch(() => ({ count: null, error: { message: 'reports_unavailable' } })),
      ]));

      return res.status(200).json({
        success: true,
        view: 'impact',
        questionId,
        gameId: gameId || ledgerMatches[0]?.gameId || null,
        artifactChecksum,
        sharedArtifactQuestionsCount: sharedArtifactMatches,
        affectedAnswersCount: !answersRes?.error && Number.isFinite(answersRes?.count) ? answersRes.count : null,
        totalReportsCount: !reportsRes?.error && Number.isFinite(reportsRes?.count) ? reportsRes.count : null,
        openReportsCount: !openReportsRes?.error && Number.isFinite(openReportsRes?.count) ? openReportsRes.count : null,
        reviewRecords: ledgerMatches,
      });
    }

    if (view === 'confusion') {
      const gameFilter = sanitizeParam(req.query?.gameId, 100);
      const minAttempts = Number.parseInt(req.query?.minAttempts, 10) || 5;
      const limit = Number.parseInt(req.query?.limit, 10) || 50;
      let query = supabase
        .from('training_answers')
        .select('game_id, question_id, answer_id, is_correct, answered_at')
        .order('answered_at', { ascending: false })
        .limit(1000);
      if (gameFilter) query = query.eq('game_id', gameFilter);

      const { data, error } = await withAdminTimeout(query);
      if (error) {
        return res.status(503).json({ success: false, error: 'Confusion telemetry is temporarily unavailable' });
      }
      const confusion = summarizeQuestionConfusionFlags(data || [], { minAttempts, limit });
      return res.status(200).json({
        success: true,
        view: 'confusion',
        gameId: gameFilter || null,
        ...confusion,
      });
    }

    if (view === 'health') {
      const summary = buildTrainingAdminCoverageSummary({
        library: TRAINING_LIBRARY,
        ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
        reportRows: [],
      });
      const [cacheCountsOutcome, livenessOutcome] = await withAdminTimeout(
        Promise.all([
          supabase
            .rpc('training_solver_cache_game_counts_v1')
            .then((result) => result)
            .catch(() => ({ data: null, error: { message: 'cache_counts_unavailable' } })),
          supabase
            .from('solver_worker_liveness')
            .select('machine_id, worker_state, phase_id, received_at, rows_planned, rows_done, rows_written, invalid_rows')
            .order('machine_id', { ascending: true })
            .limit(10)
            .then((result) => result)
            .catch(() => ({ data: null, error: { message: 'liveness_unavailable' } })),
        ]),
      );
      const livenessAvailable = !livenessOutcome?.error && Array.isArray(livenessOutcome?.data);
      const nowMs = Date.now();
      const solverLiveness = livenessAvailable
        ? livenessOutcome.data.map((row) => {
            const receivedMs = row?.received_at ? Date.parse(row.received_at) : NaN;
            const heartbeatAgeSeconds = Number.isFinite(receivedMs) ? Math.max(0, Math.round((nowMs - receivedMs) / 1000)) : null;
            return {
              machineId: row.machine_id || null,
              workerState: row.worker_state || null,
              phaseId: row.phase_id || null,
              receivedAt: row.received_at || null,
              heartbeatAgeSeconds,
              isIdleOver24h: heartbeatAgeSeconds !== null ? heartbeatAgeSeconds > 86_400 : null,
              rowsPlanned: Number(row.rows_planned) || 0,
              rowsDone: Number(row.rows_done) || 0,
              rowsWritten: Number(row.rows_written) || 0,
              invalidRows: Number(row.invalid_rows) || 0,
            };
          })
        : null;
      const cacheAvailable = !cacheCountsOutcome?.error && Array.isArray(cacheCountsOutcome?.data);
      const cacheRows = cacheAvailable ? cacheCountsOutcome.data : [];
      const cacheBelowFloorCount = cacheAvailable
        ? cacheRows.filter((row) => Number(row.active_count ?? row.question_count ?? row.count ?? 0) < 20).length
        : null;

      const ledgerEntries = Array.isArray(APPROVED_TRAINING_QUESTION_REVIEWS)
        ? APPROVED_TRAINING_QUESTION_REVIEWS
        : (Array.isArray(APPROVED_TRAINING_QUESTION_REVIEWS?.reviews) ? APPROVED_TRAINING_QUESTION_REVIEWS.reviews : []);
      const seenActiveKeys = new Set();
      let duplicateActiveApprovals = 0;
      for (const entry of ledgerEntries) {
        if (!entry || entry.status !== 'approved') continue;
        const key = `${entry.gameId || ''}::${entry.questionId || ''}`;
        if (seenActiveKeys.has(key)) duplicateActiveApprovals += 1;
        seenActiveKeys.add(key);
      }

      const healthy = Boolean(
        summary.totals.playableGames === summary.totals.totalGames
        && summary.totals.gamesBelowMinimum === 0
        && summary.totals.projectionMismatchCount === 0
        && duplicateActiveApprovals === 0
        && (cacheBelowFloorCount === null || cacheBelowFloorCount === 0),
      );

      return res.status(200).json({
        success: true,
        view: 'health',
        checkedAt: new Date().toISOString(),
        healthy,
        totalGames: summary.totals.totalGames,
        playableGames: summary.totals.playableGames,
        totalApproved: summary.totals.totalApproved,
        totalRevoked: summary.totals.totalRevoked,
        gamesBelowMinimum: summary.totals.gamesBelowMinimum,
        projectionMismatchCount: summary.totals.projectionMismatchCount,
        duplicateActiveApprovals,
        cacheAvailable,
        cacheBelowFloorCount,
        solverLiveness,
      });
    }

    const reportLimit = 500;
    const reportsOutcome = await withAdminTimeout(
      supabase
        .from('training_question_reports')
        .select('game_id, resolved_at')
        .order('created_at', { ascending: false })
        .limit(reportLimit)
        .then((result) => result)
        .catch(() => ({ data: null, error: { message: 'reports_unavailable' } })),
    );

    const reportsAvailable = !reportsOutcome?.error && Array.isArray(reportsOutcome?.data);
    const reportRows = reportsAvailable ? reportsOutcome.data : [];

    const summary = buildTrainingAdminCoverageSummary({
      library: TRAINING_LIBRARY,
      ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
      reportRows,
    });

    if (view === 'export') {
      const format = String(req.query?.format || 'json').trim().toLowerCase();
      if (format === 'csv') {
        const csv = formatTrainingAdminCoverageCsv(summary);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="training-coverage-107.csv"');
        return res.status(200).send(csv);
      }
      res.setHeader('Content-Disposition', 'attachment; filename="training-coverage-107.json"');
      return res.status(200).json({
        success: true,
        view: 'export',
        exportedAt: new Date().toISOString(),
        ...summary,
      });
    }

    return res.status(200).json({
      success: true,
      view: 'coverage',
      ...summary,
      reportCoverage: {
        available: reportsAvailable,
        sampleCount: reportsAvailable ? reportRows.length : null,
        limit: reportLimit,
      },
    });
  } catch (err) {
    if (err?.code === 'TRAINING_ADMIN_INVENTORY_TIMEOUT') {
      console.warn('[AdminInventory] Query exceeded timeout budget:', ADMIN_INVENTORY_TIMEOUT_MS);
      return res.status(503).json({
        success: false,
        code: 'TRAINING_ADMIN_INVENTORY_TIMEOUT',
        error: 'Training admin inventory query timed out. Please retry.',
      });
    }
    try { reportApiError(err, req); } catch (_reportErr) {
      console.warn('[AdminInventory] Error reporting failed:', _reportErr?.message || _reportErr);
    }
    console.warn('[AdminInventory] Unhandled error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Admin inventory request failed' });
    }
    return undefined;
  }
}
