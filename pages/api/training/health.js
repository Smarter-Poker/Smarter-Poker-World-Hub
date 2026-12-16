/**
 * GET /api/training/health
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Health check endpoint — pings Supabase and returns system status.
 * No auth required. Rate-limited.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import { PIO_V31_CATALOG_GAME_IDS } from '../../../src/lib/training/pioV31GameIds.mjs';

// ●● Lazy Supabase getter (SSG-safe) ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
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
// ●● One probe per instance per window (2026-12-10, WH-E2) ●●●●●●●●●●●●●●●
// This route is public and each probe runs eight count queries, three of
// them over solved_spots_gold. The limiter above is in-memory per instance,
// so on its own it never bounded the database: every new caller address, and
// every new instance, started at zero. The answer is now computed at most
// once per instance per PROBE_TTL_MS and shared by every caller in that
// window (concurrent callers wait on the same probe), so the database cost of
// this route no longer grows with the number of callers. The answer itself
// still says when it was measured (`timestamp`) and how old it is (`ageMs`).
export const PROBE_TTL_MS = 30_000;
export const NEGATIVE_PROBE_TTL_MS = 2_000;
export const CACHE_TTL_MS = PROBE_TTL_MS;
export const HEALTH_QUERY_TIMEOUT_MS = 3_200;
export const HEALTH_TELEMETRY_SOFT_TIMEOUT_MS = 2_400;
const MIN_FRESH_BYPASS_MS = 5_000;
let _probe = null; // { at, status, body }
let _probeInFlight = null;

async function sharedProbe({ forceFresh = false } = {}) {
    const now = Date.now();
    const canBypass = forceFresh && (!_probe || (now - _probe.at) >= MIN_FRESH_BYPASS_MS);
    const activeTtl = _probe?.status === 200 ? PROBE_TTL_MS : NEGATIVE_PROBE_TTL_MS;
    if (!canBypass && _probe && now - _probe.at < activeTtl) {
        return { probe: _probe, cacheHit: true };
    }
    if (!_probeInFlight) {
        _probeInFlight = runProbe()
            .then((result) => {
                // Never clobber a recent healthy probe with a transient timeout unless forced.
                if (result.status !== 200 && !forceFresh && _probe?.status === 200 && (Date.now() - _probe.at) < PROBE_TTL_MS * 2) {
                    return _probe;
                }
                _probe = { at: Date.now(), ...result };
                return _probe;
            })
            .finally(() => { _probeInFlight = null; });
    }
    const probe = await _probeInFlight;
    return { probe, cacheHit: false };
}

export default async function handler(req, res) {
    // Health responses, including failures and method errors, must stay live.
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    try {
      withTiming(res);
        if (!applyRateLimit(req, res, LIMITS.read)) return;

        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return res.status(405).json({ status: 'error', error: 'Method not allowed' });
        }

        const forceFresh = String(req.query?.fresh || '') === '1';
        const { probe, cacheHit } = await sharedProbe({ forceFresh });
        res.setHeader('X-Health-Cache', cacheHit ? 'HIT' : 'MISS');
        return res.status(probe.status).json({ ...probe.body, ageMs: Math.max(0, Date.now() - probe.at) });

    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Health] Error:', err);
        if (!res.headersSent) return res.status(500).json({
            status: 'error',
            latencyMs: 0,
            timestamp: new Date().toISOString(),
        });
    }
}

async function runProbe() {
        const start = Date.now();
        const checks = {};
        const solverCatalogIds = [...PIO_V31_CATALOG_GAME_IDS];
        const slo = {
            catalogGames: Array.isArray(TRAINING_LIBRARY) ? TRAINING_LIBRARY.length : 107,
            solverCatalogGames: solverCatalogIds.length,
            solvedSpotsValidated: null,
            activeSolverExactQuestions: null,
            chartFamiliesAvailable: null,
            icmPostflopSpots: null,
            multistreetChainSpots: null,
            cacheFloorTargetPerGame: 20,
            minQuestionsPerSolverGame: null,
            gamesBelowFloor: [],
            customSolveQueueStalled: null,
            maxExploitabilityPct: 0.5,
        };

        let coverageGaps = {
            totalSpots: 0,
            bucketCounts: {
                validated: 0,
                icmPostflop: 0,
                multistreetChains: 0,
            },
            sparseGames: [],
        };

        // 1. Supabase connectivity & exact Training SLO telemetry (critical vs soft-bounded telemetry)
        try {
            const supabase = getSupabase();
            const stalledCutoffIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
            const softSettle = (promise, ms) => {
                let t = null;
                return Promise.race([
                    Promise.resolve(promise).catch((error) => ({ error })),
                    new Promise((resolve) => {
                        t = setTimeout(() => resolve({ error: { code: 'SOFT_TIMEOUT' }, count: null }), ms);
                    }),
                ]).finally(() => {
                    if (t) clearTimeout(t);
                });
            };
            const criticalPromise = Promise.all([
                supabase.from('training_progress').select('id').limit(1),
                supabase.from('solved_spots_gold').select('id', { count: 'exact', head: true }).eq('quality_status', 'validated'),
                supabase.rpc('training_solver_cache_game_counts_v1'),
            ]);
            const telemetryPromise = Promise.all([
                softSettle(supabase.from('training_question_cache').select('id', { count: 'exact', head: true }).eq('quality_status', 'active').eq('engine_type', 'PIO').eq('source_classification', 'SOLVER_EXACT'), HEALTH_TELEMETRY_SOFT_TIMEOUT_MS),
                softSettle(supabase.from('memory_charts_gold').select('chart_id', { count: 'exact', head: true }), HEALTH_TELEMETRY_SOFT_TIMEOUT_MS),
                softSettle(supabase.from('solved_spots_gold').select('id', { count: 'exact', head: true }).eq('quality_status', 'validated').in('game_type', ['gto_v31_tourney_icm', 'gto_v31_training_mtt_icm']), HEALTH_TELEMETRY_SOFT_TIMEOUT_MS),
                softSettle(supabase.from('solved_spots_gold').select('id', { count: 'exact', head: true }).eq('quality_status', 'validated').eq('game_type', 'gto_v31_training_multistreet'), HEALTH_TELEMETRY_SOFT_TIMEOUT_MS),
                softSettle(supabase.from('training_custom_solve_queue').select('id', { count: 'exact', head: true }).in('status', ['queued', 'running']).lt('created_at', stalledCutoffIso), HEALTH_TELEMETRY_SOFT_TIMEOUT_MS),
            ]);
            let timeoutTimer = null;
            const timeoutPromise = new Promise((_, reject) => {
                timeoutTimer = setTimeout(() => {
                    const timeoutErr = new Error('TRAINING_DATABASE_TIMEOUT');
                    timeoutErr.code = 'TRAINING_DATABASE_TIMEOUT';
                    reject(timeoutErr);
                }, HEALTH_QUERY_TIMEOUT_MS);
            });
            const [[probeRes, spotsRes, perGameRes], [qCacheRes, chartsRes, icmRes, chainRes, stalledQueueRes]] = await Promise.race([
                Promise.all([criticalPromise, telemetryPromise]),
                timeoutPromise,
            ]).finally(() => {
                if (timeoutTimer) clearTimeout(timeoutTimer);
            });

            checks.supabase = probeRes.error ? 'degraded' : 'ok';
            if (!spotsRes.error && Number.isFinite(spotsRes.count)) slo.solvedSpotsValidated = spotsRes.count;
            if (!qCacheRes.error && Number.isFinite(qCacheRes.count)) slo.activeSolverExactQuestions = qCacheRes.count;
            if (!chartsRes.error && Number.isFinite(chartsRes.count)) slo.chartFamiliesAvailable = chartsRes.count;
            if (!icmRes.error && Number.isFinite(icmRes.count)) slo.icmPostflopSpots = icmRes.count;
            if (!chainRes.error && Number.isFinite(chainRes.count)) slo.multistreetChainSpots = chainRes.count;
            if (!stalledQueueRes.error && Number.isFinite(stalledQueueRes.count)) slo.customSolveQueueStalled = stalledQueueRes.count;
            coverageGaps.totalSpots = slo.solvedSpotsValidated || 0;
            coverageGaps.bucketCounts = {
                validated: slo.solvedSpotsValidated || 0,
                icmPostflop: slo.icmPostflopSpots || 0,
                multistreetChains: slo.multistreetChainSpots || 0,
            };
            if (!perGameRes.error && Array.isArray(perGameRes.data)) {
                const counts = new Map();
                let rpcTotalActive = 0;
                for (const row of perGameRes.data) {
                    if (!row?.game_id) continue;
                    const c = Number(row.active_count) || 0;
                    counts.set(row.game_id, c);
                    rpcTotalActive += c;
                }
                if (slo.activeSolverExactQuestions === null && rpcTotalActive > 0) {
                    slo.activeSolverExactQuestions = rpcTotalActive;
                }
                const targetIds = solverCatalogIds.length > 0 ? solverCatalogIds : [...counts.keys()];
                if (targetIds.length > 0) {
                    const pairs = targetIds.map((gid) => [gid, counts.get(gid) || 0]);
                    slo.minQuestionsPerSolverGame = Math.min(...pairs.map(([, cnt]) => cnt));
                    slo.gamesBelowFloor = pairs
                        .filter(([, cnt]) => cnt < slo.cacheFloorTargetPerGame)
                        .map(([gid, cnt]) => ({ gameId: gid, count: cnt }));
                    const sparseGames = [...pairs]
                        .sort((a, b) => (a[1] - b[1]) || String(a[0]).localeCompare(String(b[0])))
                        .slice(0, 10)
                        .map(([gid, cnt]) => ({
                            gameId: gid,
                            count: cnt,
                            deficit: Math.max(0, slo.cacheFloorTargetPerGame - cnt),
                        }));
                    coverageGaps.sparseGames = sparseGames;
                }
            }
            checks.solverStore = !spotsRes.error && (slo.solvedSpotsValidated || 0) > 0 ? 'ok' : 'degraded';
            const cacheFloorHealthy = !perGameRes.error
                && slo.minQuestionsPerSolverGame !== null
                && slo.gamesBelowFloor.length === 0
                && slo.minQuestionsPerSolverGame >= slo.cacheFloorTargetPerGame;
            checks.cacheFloor = cacheFloorHealthy ? 'ok' : 'degraded';
            if (probeRes.error) {
                checks.errorCode = 'TRAINING_DATABASE_UNAVAILABLE';
                console.warn('[TrainingHealth] Database probe failed:', probeRes.error.code || probeRes.error.message || probeRes.error);
            }
        } catch (err) {
            const isTimeout = err?.code === 'TRAINING_DATABASE_TIMEOUT' || err?.message === 'TRAINING_DATABASE_TIMEOUT';
            checks.supabase = isTimeout ? 'degraded' : 'down';
            checks.solverStore = isTimeout ? 'degraded' : 'down';
            checks.cacheFloor = isTimeout ? 'degraded' : 'down';
            checks.errorCode = isTimeout ? 'TRAINING_DATABASE_TIMEOUT' : 'TRAINING_DATABASE_UNAVAILABLE';
            console.warn('[TrainingHealth] Database probe threw:', err?.message || err);
        }

        const latencyMs = Date.now() - start;
        const cacheFloorOk = checks.cacheFloor === 'ok'
            && slo.minQuestionsPerSolverGame !== null
            && slo.gamesBelowFloor.length === 0
            && slo.minQuestionsPerSolverGame >= slo.cacheFloorTargetPerGame;
        const overallStatus = checks.supabase === 'ok' && checks.solverStore === 'ok' && cacheFloorOk ? 'ok' : 'degraded';

        const observability = {
            rateLimitedApiCoverage: '100%',
            serverTimingCoverage: '100%',
            sloTargets: {
                getQuestionP95Ms: 450,
                recordQuestionP95Ms: 350,
                textureAggregateCdnMs: 150,
            },
            gradingParityGuard: 'active',
        };

        return {
            status: overallStatus === 'ok' ? 200 : 503,
            body: {
                status: overallStatus,
                latencyMs,
                checks,
                slo,
                coverageGaps,
                observability,
                timestamp: new Date().toISOString(),
                version: '2.0.0',
            },
        };
}
