/**
 * POST /api/trivia/study-leak-drill
 *
 * Zero-reward targeted 10-question leak drill generator.
 * Combines the authenticated player's due Leitner SRS cards (Boxes 1-4 from
 * `trivia_user_study_srs`) with verified serving questions from their weakest
 * 1-2 categories in `trivia_category_mastery` (or an explicit category override).
 *
 * Security invariants:
 * - Authenticated user required via getServerUserWithFallback.
 * - Strict service-role key (HTTP 503 if missing; NEVER anon fallback).
 * - `Cache-Control: private, no-store, max-age=0`.
 * - Serves ONLY verified questions (`trivia_eligible_questions_serving_v1` +
 *   `audit_verified = true`). Zero diamonds awarded; pure Study practice.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { ELIGIBLE_SERVING_SOURCE } from '../../../src/lib/trivia/phase3Engine.mjs';
import {
    getTrainingSpotForCategory,
    TRIVIA_STUDY_CATEGORIES,
} from '../../../src/lib/trivia/trainingSpotMap.mjs';

const VALID_CATEGORIES = new Set(TRIVIA_STUDY_CATEGORIES);
const DEFAULT_DRILL_COUNT = 10;
const MAX_DRILL_COUNT = 15;
const FALLBACK_TARGET_CATEGORIES = ['gto_scenarios', 'icm_chip_ev'];

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/study-leak-drill');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function shuffleArray(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
    }
    return copy;
}

function pickWeakestCategories(masteryRows) {
    const ranked = (Array.isArray(masteryRows) ? masteryRows : [])
        .filter((row) => VALID_CATEGORIES.has(row?.category) && Number(row?.total_answered) > 0)
        .map((row) => {
            const total = Math.max(1, Number(row.total_answered) || 1);
            const correct = Math.max(0, Number(row.correct_count) || 0);
            return {
                category: row.category,
                accuracy: correct / total,
                total,
            };
        })
        .sort((left, right) => (
            (left.accuracy - right.accuracy)
            || (right.total - left.total)
            || left.category.localeCompare(right.category)
        ));

    if (ranked.length === 0) return [...FALLBACK_TARGET_CATEGORIES];
    return ranked.slice(0, 2).map((entry) => entry.category);
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

function buildDrillTitle(targetCategories) {
    const labels = targetCategories
        .map((cat) => getTrainingSpotForCategory(cat).categoryLabel)
        .filter(Boolean);
    if (labels.length === 0) return 'Targeted Poker Leak Drill';
    if (labels.length === 1) return `Targeted Leak Drill: ${labels[0]}`;
    return `Targeted Leak Drill: ${labels[0]} & ${labels[1]}`;
}

function formatDrillQuestionRow(row, { fromSrs = false, source = 'serving_fill', srsBox = null } = {}) {
    const spot = getTrainingSpotForCategory(row.category);
    return {
        id: row.id,
        questionId: row.id,
        question: row.question,
        options: row.options,
        correct_index: row.correct_index,
        correctIndex: row.correct_index,
        explanation: typeof row.explanation === 'string' ? row.explanation : '',
        category: row.category,
        categoryLabel: spot.categoryLabel,
        difficulty: row.difficulty || 'medium',
        subcategory: row.subcategory || null,
        fromSrs,
        source,
        srsBox,
        trainingSpot: {
            label: spot.label,
            href: spot.href,
            specialty: spot.specialty,
        },
    };
}

function isValidDrillRow(row) {
    return Boolean(
        row
        && Array.isArray(row.options)
        && row.options.length >= 2
        && Number.isInteger(row.correct_index)
        && row.correct_index >= 0
        && row.correct_index < row.options.length,
    );
}

function deriveCategoriesFromRows(rows, categoryOverride) {
    if (categoryOverride) return [categoryOverride];
    const cats = [];
    for (const row of rows) {
        if (VALID_CATEGORIES.has(row?.category) && !cats.includes(row.category)) {
            cats.push(row.category);
            if (cats.length >= 2) break;
        }
    }
    return cats.length > 0 ? cats : [...FALLBACK_TARGET_CATEGORIES];
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'POST');

    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    if (!applyRateLimit(req, res, { ...LIMITS.write, scope: 'trivia-study-leak-drill' })) {
        return undefined;
    }

    const sb = getServiceClient();
    if (!sb) {
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            success: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    let userId = null;
    try {
        const { user, error: authErr } = await getServerUserWithFallback(req, sb);
        if (authErr || !user?.id) {
            return res.status(401).json({ ok: false, success: false, error: 'authentication_required' });
        }
        userId = user.id;

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const rawCategory = typeof body.category === 'string' ? body.category.trim() : '';
        let categoryOverride = null;
        if (rawCategory && rawCategory !== 'all') {
            if (!VALID_CATEGORIES.has(rawCategory)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_category' });
            }
            categoryOverride = rawCategory;
        }

        const rawCount = Number.parseInt(String(body.count ?? DEFAULT_DRILL_COUNT), 10);
        const targetCount = Number.isFinite(rawCount)
            ? Math.min(MAX_DRILL_COUNT, Math.max(1, rawCount))
            : DEFAULT_DRILL_COUNT;

        // Primary path: single-query indexed RPC `trivia_study_leak_drill_v1`
        if (typeof sb.rpc === 'function') {
            let rpcMissing = false;
            try {
                const { data: rpcRows, error: rpcErr } = await sb.rpc('trivia_study_leak_drill_v1', {
                    p_user_id: userId,
                    p_category: categoryOverride || null,
                    p_count: targetCount,
                });
                if (!rpcErr && Array.isArray(rpcRows)) {
                    const validRows = rpcRows.filter(isValidDrillRow);
                    const targetCategories = deriveCategoriesFromRows(validRows, categoryOverride);
                    const sourceCounts = { srsDue: 0, categoryFill: 0, servingFill: 0 };
                    const questions = validRows.map((row) => {
                        const src = row.source === 'srs_due'
                            ? 'srs_due'
                            : (row.source === 'category_fill' ? 'category_fill' : 'serving_fill');
                        if (src === 'srs_due') sourceCounts.srsDue += 1;
                        else if (src === 'category_fill') sourceCounts.categoryFill += 1;
                        else sourceCounts.servingFill += 1;
                        const srsBox = Number.isFinite(Number(row.srs_box))
                            ? Math.trunc(Number(row.srs_box))
                            : null;
                        return formatDrillQuestionRow(row, {
                            fromSrs: src === 'srs_due',
                            source: src,
                            srsBox,
                        });
                    });
                    return res.status(200).json({
                        ok: true,
                        success: true,
                        drillTitle: buildDrillTitle(targetCategories),
                        targetCategories,
                        sourceCounts,
                        questions,
                    });
                }
                if (rpcErr && isMissingRpcError(rpcErr)) {
                    rpcMissing = true;
                } else if (rpcErr) {
                    try { reportApiError(rpcErr, { route: 'trivia/study-leak-drill', operation: 'rpc_v1', userId }); } catch (_) {}
                    return res.status(503).json({ ok: false, success: false, error: 'leak_drill_unavailable' });
                }
            } catch (rpcThrown) {
                if (isMissingRpcError(rpcThrown)) {
                    rpcMissing = true;
                } else {
                    throw rpcThrown;
                }
            }
            if (!rpcMissing) {
                return res.status(503).json({ ok: false, success: false, error: 'leak_drill_unavailable' });
            }
        }

        // Legacy multi-query fallback (only when `trivia_study_leak_drill_v1` is absent in unit-test mocks)
        const nowMs = Date.now();
        const [srsRes, masteryRes] = await Promise.all([
            sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at')
                .eq('user_id', userId)
                .order('due_at', { ascending: true })
                .limit(500),
            categoryOverride
                ? Promise.resolve({ data: [], error: null })
                : sb
                    .from('trivia_category_mastery')
                    .select('category, total_answered, correct_count, mastery_level')
                    .eq('user_id', userId),
        ]);

        if (srsRes.error) {
            try { reportApiError(srsRes.error, { route: 'trivia/study-leak-drill', operation: 'srs_lookup', userId }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'leak_drill_unavailable' });
        }

        const targetCategories = categoryOverride
            ? [categoryOverride]
            : pickWeakestCategories(masteryRes.error ? [] : masteryRes.data);

        const allSrsRows = Array.isArray(srsRes.data) ? srsRes.data : [];
        const srsIds = [];
        const masteredIdSet = new Set();
        for (const row of allSrsRows) {
            if (!row?.question_id) continue;
            const normId = String(row.question_id).toLowerCase();
            const box = Math.trunc(Number(row.box) || 1);
            const dueMs = row.due_at ? Date.parse(row.due_at) : 0;
            if (box >= 5 && Number.isFinite(dueMs) && dueMs > nowMs) {
                masteredIdSet.add(normId);
                continue;
            }
            if (box < 5 && (box <= 1 || !Number.isFinite(dueMs) || dueMs <= nowMs)) {
                if (srsIds.length < 40) {
                    srsIds.push(row.question_id);
                }
            }
        }
        const srsIdSet = new Set(srsIds.map((id) => String(id).toLowerCase()));

        const selectedIds = [];
        const seenIds = new Set();

        const [eligibleSrsRes, categoryServingRes] = await Promise.all([
            srsIds.length > 0
                ? (() => {
                    let q = sb
                        .from(ELIGIBLE_SERVING_SOURCE)
                        .select('id, category')
                        // in-list: bounded by the 40-card SRS candidate cap above.
                        .in('id', srsIds);
                    if (categoryOverride) q = q.eq('category', categoryOverride);
                    return q.limit(targetCount);
                })()
                : Promise.resolve({ data: [], error: null }),
            sb
                .from(ELIGIBLE_SERVING_SOURCE)
                .select('id, category')
                // in-list: bounded to one override or at most two weakest/fallback categories.
                .in('category', targetCategories)
                .limit(180),
        ]);

        if (eligibleSrsRes.error || categoryServingRes.error) {
            try {
                reportApiError(eligibleSrsRes.error || categoryServingRes.error, {
                    route: 'trivia/study-leak-drill',
                    operation: 'serving_lookup',
                    userId,
                });
            } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'leak_drill_unavailable' });
        }

        // Prioritize due SRS items first, preserving due order.
        const eligibleSrsSet = new Set(
            (Array.isArray(eligibleSrsRes.data) ? eligibleSrsRes.data : []).map((row) => String(row.id).toLowerCase()),
        );
        for (const srsId of srsIds) {
            const norm = String(srsId).toLowerCase();
            if (eligibleSrsSet.has(norm) && !seenIds.has(norm)) {
                seenIds.add(norm);
                selectedIds.push(srsId);
                if (selectedIds.length >= targetCount) break;
            }
        }

        // Fill remaining slots with randomized verified questions from target leak categories,
        // excluding Box-5 mastered cards so drills stay fresh and focused.
        if (selectedIds.length < targetCount && Array.isArray(categoryServingRes.data)) {
            for (const row of shuffleArray(categoryServingRes.data)) {
                const norm = String(row?.id || '').toLowerCase();
                if (!norm || seenIds.has(norm) || masteredIdSet.has(norm)) continue;
                seenIds.add(norm);
                selectedIds.push(row.id);
                if (selectedIds.length >= targetCount) break;
            }
        }

        // Last-resort fill from any verified serving question if target category pool was small.
        if (selectedIds.length < targetCount) {
            const { data: fallbackServing, error: fallbackErr } = await sb
                .from(ELIGIBLE_SERVING_SOURCE)
                .select('id')
                .limit(180);
            if (fallbackErr) {
                try { reportApiError(fallbackErr, { route: 'trivia/study-leak-drill', operation: 'fallback_serving', userId }); } catch (_) {}
                return res.status(503).json({ ok: false, success: false, error: 'leak_drill_unavailable' });
            }
            for (const row of shuffleArray(Array.isArray(fallbackServing) ? fallbackServing : [])) {
                const norm = String(row?.id || '').toLowerCase();
                if (!norm || seenIds.has(norm) || masteredIdSet.has(norm)) continue;
                seenIds.add(norm);
                selectedIds.push(row.id);
                if (selectedIds.length >= targetCount) break;
            }
        }

        if (selectedIds.length === 0) {
            return res.status(200).json({
                ok: true,
                success: true,
                drillTitle: buildDrillTitle(targetCategories),
                targetCategories,
                sourceCounts: { srsDue: 0, categoryFill: 0, servingFill: 0 },
                questions: [],
            });
        }

        const { data: fullRows, error: hydrateErr } = await sb
            .from('trivia_questions')
            .select('id, question, options, correct_index, explanation, category, difficulty, subcategory, audit_verified')
            // in-list: bounded by targetCount <= MAX_DRILL_COUNT (15) in every fill loop.
            .in('id', selectedIds)
            .eq('audit_verified', true);

        if (hydrateErr) {
            try { reportApiError(hydrateErr, { route: 'trivia/study-leak-drill', userId }); } catch (_) {}
            return res.status(500).json({ ok: false, success: false, error: 'leak_drill_lookup_failed' });
        }

        const rowById = new Map(
            (Array.isArray(fullRows) ? fullRows : []).map((row) => [String(row.id).toLowerCase(), row]),
        );

        const sourceCounts = { srsDue: 0, categoryFill: 0, servingFill: 0 };
        const questions = selectedIds
            .map((id) => rowById.get(String(id).toLowerCase()))
            .filter(isValidDrillRow)
            .map((row) => {
                const isSrs = srsIdSet.has(String(row.id).toLowerCase());
                const src = isSrs
                    ? 'srs_due'
                    : (categoryOverride && row.category === categoryOverride ? 'category_fill' : 'serving_fill');
                if (src === 'srs_due') sourceCounts.srsDue += 1;
                else if (src === 'category_fill') sourceCounts.categoryFill += 1;
                else sourceCounts.servingFill += 1;
                return formatDrillQuestionRow(row, { fromSrs: isSrs, source: src, srsBox: null });
            });

        return res.status(200).json({
            ok: true,
            success: true,
            drillTitle: buildDrillTitle(targetCategories),
            targetCategories,
            sourceCounts,
            questions,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/study-leak-drill', userId }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
