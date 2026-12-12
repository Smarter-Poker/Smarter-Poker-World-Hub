import { createHash } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getAllHands, sanitizeIdentifier, sanitizeParam, VALID_STREETS, withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { v2ToAppMatrix } from '../../../src/utils/v2Matrix';
import {
    parseSolverScenarioHash,
    SOLVER_POSITIONS,
    validateSolverRowIdentity,
} from '../../../src/lib/training/solverRowIdentity.mjs';

/**
 * Browse only provenance-complete PioSOLVER v2 artifacts.
 *
 * The historical implementation silently fell back to `strategy_matrix` and
 * displayed unaudited rows as GTO truth. It also derived a made-up equity
 * percentage from hand EV. Both behaviours are forbidden: a row is visible
 * only when its relational identity, embedded v2 identity, source artifact,
 * machine, pipeline, manifest, quality status, and solve geometry all pass.
 */

const TRAINING_SOLVER_CONTRACTS = new Map(Object.entries({
    hu_cash: [40, 100, 200],
    mtt_3max_chipev: [20],
    mtt_6max_chipev: [10, 20, 40, 100],
    mtt_9max_chipev: [20, 40, 80, 100],
    mtt_hu_chipev: [40],
    postflop_complete: [100],
    spin_3max_chipev: [20, 25],
    spin_hu_chipev: [10, 20],
}).map(([family, stacks]) => [family, new Set(stacks)]));
const POSITION_SET = new Set(SOLVER_POSITIONS);
const FAMILY_STACK_PAIRS = [...TRAINING_SOLVER_CONTRACTS.entries()].flatMap(
    ([gameType, stacks]) => [...stacks].map((stackDepth) => ({
        game_type: gameType,
        stack_depth: stackDepth,
    })),
);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SOLVER_QUERY_TIMEOUT_MS = 8_000;
// A verified library page is identical for every viewer, so a successful read
// may be shared briefly by the CDN. Every other path stays private, no-store.
const PUBLIC_LIBRARY_CACHE = 'public, s-maxage=60, stale-while-revalidate=300';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
            throw new Error('Solver service is not configured');
        }
        _supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY,
        );
    }
    return _supabase;
}

function verifiedIdentity(row) {
    const validation = validateSolverRowIdentity(row);
    return validation.ok ? validation.identity : null;
}

function listSpot(row, { compact = false } = {}) {
    const identity = verifiedIdentity(row);
    if (!identity) return null;
    const v2 = row.strategy_matrix_v2;
    const base = {
        id: row.id,
        scenarioHash: row.scenario_hash,
        gameType: row.game_type,
        stackDepth: row.stack_depth,
        street: row.street,
        board: identity.boardCards,
        heroPosition: identity.heroPosition,
        actorRole: v2.hero,
        node: v2.node,
        source: 'PioSOLVER',
        auditedAt: row.audited_at,
    };
    if (!compact) return base;
    const actions = Array.isArray(v2?.actions) ? v2.actions : [];
    return {
        ...base,
        scenario_hash: row.scenario_hash,
        game_type: row.game_type,
        stack_depth: row.stack_depth,
        actions,
        strategy_summary: summarizeV2Strategy(v2, actions),
    };
}

function summarizeV2Strategy(v2, actions) {
    if (!v2 || !Array.isArray(actions) || actions.length === 0) return {};
    const matrix = v2ToAppMatrix(v2);
    if (!matrix || !matrix.frequencies) return {};
    const gridData = buildGridData(matrix);
    return summarizeGridStrategy(actions, gridData);
}

function summarizeGridStrategy(actions, gridData) {
    if (!Array.isArray(actions) || actions.length === 0 || !gridData) return {};
    const totals = {};
    for (const action of actions) totals[action] = 0;
    let counted = 0;
    for (const cell of Object.values(gridData)) {
        if (!cell) continue;
        counted += 1;
        for (const action of actions) {
            totals[action] += Number(cell[action] || 0);
        }
    }
    if (counted === 0) return {};
    const summary = {};
    for (const action of actions) {
        summary[action] = Math.round((totals[action] / counted) * 10) / 10;
    }
    return summary;
}

function computeWeakEtag(payload) {
    const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
    return `W/"${digest}"`;
}

function stripWeakEtagPrefix(tag) {
    const trimmed = String(tag || '').trim();
    return trimmed.startsWith('W/') || trimmed.startsWith('w/') ? trimmed.slice(2).trim() : trimmed;
}

function matchesIfNoneMatch(req, etag) {
    const header = req?.headers?.['if-none-match'];
    if (!header || typeof header !== 'string') return false;
    if (header.trim() === '*') return true;
    const target = stripWeakEtagPrefix(etag);
    if (!target) return false;
    return header.split(',').some((candidate) => stripWeakEtagPrefix(candidate) === target);
}

function toCompactFullSpot(spot) {
    if (!spot) return null;
    const strategySummary = summarizeGridStrategy(spot.actions, spot.gridData);
    return {
        id: spot.id,
        scenario_hash: spot.scenarioHash,
        scenarioHash: spot.scenarioHash,
        game_type: spot.gameType,
        gameType: spot.gameType,
        stack_depth: spot.stackDepth,
        stackDepth: spot.stackDepth,
        street: spot.street,
        board: spot.board,
        heroPosition: spot.heroPosition,
        actorRole: spot.actorRole,
        node: spot.node,
        source: spot.source,
        auditedAt: spot.auditedAt,
        actions: spot.actions,
        handCount: spot.handCount,
        strategy_summary: strategySummary,
        decisionNode: spot.decisionNode,
        provenance: spot.provenance,
    };
}

function buildGridData(matrix) {
    const actions = Array.isArray(matrix?.actions) ? matrix.actions : [];
    const frequencies = matrix?.frequencies || {};
    const gridData = {};

    for (const hand of getAllHands()) {
        const values = actions.map((action) => Number(frequencies[action]?.[hand]));
        if (values.some((value) => !Number.isFinite(value) || value < 0)) {
            gridData[hand] = null;
            continue;
        }
        const total = values.reduce((sum, value) => sum + value, 0);
        if (total <= 0) {
            gridData[hand] = null;
            continue;
        }
        gridData[hand] = {};
        actions.forEach((action, index) => {
            gridData[hand][action] = Math.round((values[index] / total) * 1000) / 10;
        });
    }

    return gridData;
}

function fullSpot(row) {
    const summary = listSpot(row);
    if (!summary) return null;
    const matrix = v2ToAppMatrix(row.strategy_matrix_v2);
    if (!matrix) return null;
    const actions = Array.isArray(matrix.actions) ? matrix.actions : [];
    if (actions.length < 2) return null;
    const gridData = buildGridData(matrix);
    const handCount = Object.values(gridData).filter(Boolean).length;
    if (handCount === 0) return null;

    return {
        ...summary,
        actions,
        gridData,
        handEVs: matrix.hand_evs || {},
        rawFrequencies: matrix.frequencies || {},
        handCount,
        decisionNode: {
            node: matrix.node,
            actorRole: matrix.hero,
            oopPosition: matrix.oop_player,
            ipPosition: matrix.ip_player,
            potBb: matrix.pot_bb,
            effectiveStackBb: matrix.eff_stack_bb,
        },
        provenance: {
            verified: true,
            source: 'PioSOLVER',
            solverVersion: row.solver_version,
            machineId: row.machine_id,
            pipelineCommit: row.pipeline_commit,
            manifestVersion: row.manifest_version,
            qualityStatus: row.quality_status,
            auditedAt: row.audited_at,
        },
    };
}

async function catalogCandidates(args) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SOLVER_QUERY_TIMEOUT_MS);
    try {
        const query = getSupabase().rpc('training_solver_spot_candidates_v1', args);
        if (typeof query?.abortSignal !== 'function') {
            throw new Error('Solver catalog query does not support cancellation');
        }
        return await query.abortSignal(controller.signal);
    } finally {
        clearTimeout(timeout);
    }
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Vary', 'Authorization');

    try {
        withTiming(res);
        if (!applyRateLimit(req, res, LIMITS.read)) return;
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        // The shared solution library is open to everyone (Dan, 2026-10-12:
        // "THEY SHOULD OPEN TO EVERYONE"). No sign-in is required to read it
        // and no identity is consulted: responses carry no per-user fields,
        // and bookmarks stay behind the signed-in bookmark-solution endpoint.
        // The read rate limit above still bounds every caller.

        const spotId = req.query.spotId ? sanitizeParam(req.query.spotId, 180) : null;
        const scenarioHash = req.query.scenarioHash ? sanitizeIdentifier(req.query.scenarioHash, 200) : null;
        const compact = String(req.query.compact || '') === '1' || String(req.query.compact || '').toLowerCase() === 'true';

        if (spotId || scenarioHash) {
            const parsedScenario = scenarioHash ? parseSolverScenarioHash(scenarioHash) : null;
            if (scenarioHash && !parsedScenario.ok) {
                return res.status(400).json({
                    success: false,
                    code: 'SOLVER_SCENARIO_IDENTITY_INVALID',
                    error: 'scenarioHash is not a canonical solver identity',
                });
            }
            if (spotId && !UUID.test(spotId)) {
                return res.status(400).json({
                    success: false,
                    code: 'SOLVER_ARTIFACT_ID_INVALID',
                    error: 'spotId is not a canonical artifact identifier',
                });
            }

            const familyStacks = parsedScenario?.ok
                ? [{
                    game_type: parsedScenario.identity.gameType,
                    stack_depth: parsedScenario.identity.stackDepth,
                }]
                : FAMILY_STACK_PAIRS;
            const { data, error } = await catalogCandidates({
                p_family_stacks: familyStacks,
                p_position: null,
                p_lower_inclusive: null,
                p_lower_exclusive: null,
                p_upper_exclusive: null,
                p_limit: 3,
                p_artifact_id: spotId,
                p_scenario_hash: scenarioHash,
                p_street: parsedScenario?.identity?.street || null,
                p_offset: 0,
            });
            if (error) {
                console.warn('[BrowseSolutions] Exact lookup failed:', error.message);
                return res.status(503).json({
                    success: false,
                    code: 'SOLVER_LOOKUP_UNAVAILABLE',
                    error: 'Audited solver lookup is temporarily unavailable',
                    retryable: true,
                });
            }

            const matches = (data || []).map(fullSpot).filter(Boolean);
            if (matches.length > 1) {
                return res.status(503).json({
                    success: false,
                    code: 'SOLVER_IDENTITY_AMBIGUOUS',
                    error: 'Multiple audited artifacts claim this solver identity',
                });
            }
            if (matches.length === 0) {
                return res.status(404).json({
                    success: false,
                    code: 'AUDITED_SOLVER_ARTIFACT_NOT_FOUND',
                    error: 'No provenance-complete solver artifact exists for this exact identity',
                });
            }
            res.setHeader('Cache-Control', PUBLIC_LIBRARY_CACHE);
            if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
            const detailPayload = {
                success: true,
                spot: compact ? toCompactFullSpot(matches[0]) : matches[0],
                ...(compact ? { compact: true } : {}),
            };
            const detailEtag = computeWeakEtag(detailPayload);
            res.setHeader('ETag', detailEtag);
            if (matchesIfNoneMatch(req, detailEtag)) {
                return res.status(304).end();
            }
            return res.status(200).json(detailPayload);
        }

        const gameType = sanitizeParam(req.query.gameType || 'hu_cash', 40);
        const stackDepth = Number(req.query.stackDepth || 100);
        const street = sanitizeParam(req.query.street || 'flop', 10);
        const position = req.query.position ? sanitizeParam(req.query.position, 10).toUpperCase() : null;
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
        const offset = (page - 1) * limit;

        if (!TRAINING_SOLVER_CONTRACTS.has(gameType)
            || !Number.isSafeInteger(stackDepth)
            || stackDepth <= 0
            || stackDepth > 1000
            || !TRAINING_SOLVER_CONTRACTS.get(gameType)?.has(stackDepth)
            || !VALID_STREETS.includes(street)
            || (position && !POSITION_SET.has(position))
            || offset > 4096) {
            return res.status(400).json({
                success: false,
                code: 'SOLVER_BROWSE_FILTER_INVALID',
                error: 'One or more solver browse filters are invalid',
            });
        }

        const { data, error } = await catalogCandidates({
            p_family_stacks: [{ game_type: gameType, stack_depth: stackDepth }],
            p_position: position,
            p_lower_inclusive: null,
            p_lower_exclusive: null,
            p_upper_exclusive: null,
            p_limit: limit + 1,
            p_artifact_id: null,
            p_scenario_hash: null,
            p_street: street,
            p_offset: offset,
        });

        if (error) {
            console.warn('[BrowseSolutions] Catalog lookup failed:', error.message);
            return res.status(503).json({
                success: false,
                code: 'SOLVER_LOOKUP_UNAVAILABLE',
                error: 'Audited solver catalog is temporarily unavailable',
                retryable: true,
            });
        }

        const queried = data || [];
        const hasMore = queried.length > limit;
        const spots = queried.slice(0, limit).map((row) => listSpot(row, { compact })).filter(Boolean);
        res.setHeader('Cache-Control', PUBLIC_LIBRARY_CACHE);
        if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
        const listPayload = {
            success: true,
            spots,
            page,
            limit,
            returnedCount: spots.length,
            hasMore,
            total: null,
            totalIsExact: false,
            totalPages: hasMore ? page + 1 : page,
            authority: 'provenance_complete_piosolver_v2_only',
            ...(compact ? { compact: true } : {}),
        };
        const listEtag = computeWeakEtag(listPayload);
        res.setHeader('ETag', listEtag);
        if (matchesIfNoneMatch(req, listEtag)) {
            return res.status(304).end();
        }
        return res.status(200).json(listPayload);
    } catch (error) {
        try { reportApiError(error, req); } catch (reportError) {
            console.warn('[BrowseSolutions] Error reporting failed:', reportError?.message || reportError);
        }
        console.warn('[BrowseSolutions] Unhandled error:', error?.message || error);
        if (!res.headersSent) {
            return res.status(503).json({
                success: false,
                code: 'SOLVER_LOOKUP_UNAVAILABLE',
                error: 'Audited solver lookup is temporarily unavailable',
                retryable: true,
            });
        }
        return undefined;
    }
}
