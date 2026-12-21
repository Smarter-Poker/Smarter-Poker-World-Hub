/**
 * GET / POST /api/trivia/study-srs
 *
 * Cross-device Leitner 5-box Spaced Repetition persistence backed by
 * `public.trivia_user_study_srs`.
 *
 * Security invariants:
 * - Authenticated user required via getServerUserWithFallback (Bearer or cookie).
 * - Strictly requires server-side service role key via serviceRoleKeyOrNull;
 *   returns HTTP 503 if missing; NEVER falls back to anon key.
 * - Strictly `Cache-Control: private, no-store, max-age=0`.
 * - Zero diamonds moved; pure study scheduling state.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { STUDY_SRS_POST_LIMIT } from '../../../src/lib/trivia/requestBudget.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import {
    SPACED_REPETITION_INTERVAL_DAYS,
    SPACED_REPETITION_MAX_BOX,
    SPACED_REPETITION_MIN_BOX,
    SPACED_REPETITION_MS_PER_DAY,
} from '../../../src/lib/trivia/spacedRepetition.mjs';

const MAX_CARDS_READ = 500;
const MAX_SEED_MISSES = 100;
const MAX_MERGE_LOCAL = 100;
const MAX_HYDRATE_BOOKMARKED = 100;
const QUERY_CHUNK_SIZE = 50;
const MIN_VALID_EPOCH_MS = Date.UTC(2020, 0, 1);
const MAX_VALID_EPOCH_MS = Date.UTC(2100, 0, 1);

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

async function filterExistingQuestionIds(sb, ids) {
    const validSet = new Set();
    if (!Array.isArray(ids) || ids.length === 0) return { validSet, error: null };
    const chunks = [];
    for (let start = 0; start < ids.length; start += QUERY_CHUNK_SIZE) {
        chunks.push(ids.slice(start, start + QUERY_CHUNK_SIZE));
    }
    const results = await Promise.all(
        chunks.map((chunk) => sb.from('trivia_questions').select('id').in('id', chunk)),
    );
    for (const res of results) {
        if (res.error) return { validSet, error: res.error };
        for (const row of Array.isArray(res.data) ? res.data : []) {
            if (row?.id) validSet.add(String(row.id).toLowerCase());
        }
    }
    return { validSet, error: null };
}

async function hydrateBookmarkedQuestions(sb, questionIds) {
    const ids = (Array.isArray(questionIds) ? questionIds : []).slice(0, MAX_HYDRATE_BOOKMARKED);
    if (ids.length === 0) return { questions: [], error: null };
    const chunks = [];
    for (let start = 0; start < ids.length; start += QUERY_CHUNK_SIZE) {
        chunks.push(ids.slice(start, start + QUERY_CHUNK_SIZE));
    }
    const results = await Promise.all(
        chunks.map((chunk) => sb
            .from('trivia_questions')
            .select('id, category, difficulty, question, options, correct_index, explanation')
            .in('id', chunk)),
    );
    const byId = new Map();
    for (const res of results) {
        if (res.error) return { questions: [], error: res.error };
        for (const row of Array.isArray(res.data) ? res.data : []) {
            if (!row?.id || !Array.isArray(row.options) || row.options.length < 2) continue;
            if (!Number.isInteger(row.correct_index) || row.correct_index < 0 || row.correct_index >= row.options.length) {
                continue;
            }
            byId.set(String(row.id).toLowerCase(), {
                id: row.id,
                category: row.category || 'general',
                difficulty: row.difficulty || 'medium',
                question: row.question || '',
                options: row.options,
                correct_index: row.correct_index,
                explanation: typeof row.explanation === 'string' ? row.explanation : '',
            });
        }
    }
    const questions = ids.map((id) => byId.get(String(id).toLowerCase())).filter(Boolean);
    return { questions, error: null };
}

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/study-srs');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function clampBox(value) {
    const num = Math.trunc(Number(value));
    if (!Number.isFinite(num) || num < SPACED_REPETITION_MIN_BOX) return SPACED_REPETITION_MIN_BOX;
    if (num > SPACED_REPETITION_MAX_BOX) return SPACED_REPETITION_MAX_BOX;
    return num;
}

function intervalDaysForBox(box) {
    return SPACED_REPETITION_INTERVAL_DAYS[clampBox(box) - 1] ?? SPACED_REPETITION_INTERVAL_DAYS[0];
}

function formatCardDto(row) {
    if (!row || typeof row !== 'object') return null;
    return {
        questionId: row.question_id,
        box: clampBox(row.box),
        dueAt: row.due_at || null,
        correctStreak: Math.max(0, Math.trunc(Number(row.correct_streak) || 0)),
        totalReviews: Math.max(0, Math.trunc(Number(row.total_reviews) || 0)),
        totalMisses: Math.max(0, Math.trunc(Number(row.total_misses) || 0)),
        bookmarked: row.bookmarked === true,
        lastReviewedAt: row.last_reviewed_at || null,
        updatedAt: row.updated_at || null,
    };
}

function clampEpochMs(ms, fallbackMs) {
    if (!Number.isFinite(ms)) return fallbackMs;
    const truncated = Math.trunc(ms);
    if (truncated < MIN_VALID_EPOCH_MS || truncated > MAX_VALID_EPOCH_MS) return fallbackMs;
    return truncated;
}

function parseOptionalIsoMs(value, fallbackMs) {
    if (value === null || value === undefined || value === '') return fallbackMs;
    if (typeof value === 'number' && Number.isFinite(value)) {
        return clampEpochMs(value, fallbackMs);
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return fallbackMs;
        const asNum = Number(trimmed);
        if (Number.isFinite(asNum) && asNum > 1_000_000_000_000) {
            return clampEpochMs(asNum, fallbackMs);
        }
        const parsed = Date.parse(trimmed);
        if (Number.isFinite(parsed)) return clampEpochMs(parsed, fallbackMs);
    }
    return fallbackMs;
}

function mapSrsRpcErrorStatus(code) {
    if (code === 'question_not_found') return 404;
    if (code === 'invalid_question_id' || code === 'unsupported_action' || code === 'user_required') return 400;
    return 400;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    // TRIVIA-REQUEST-BUDGET-2: the write cap is computed from what the Study page and
    // the game pages are built to send (src/lib/trivia/requestBudget.mjs), not the
    // generic 30 a minute that a two-second drill pace reaches on its own.
    const limitConfig = req.method === 'POST' ? STUDY_SRS_POST_LIMIT : LIMITS.read;
    if (!applyRateLimit(req, res, { ...limitConfig, scope: 'trivia-study-srs' })) {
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

        if (req.method === 'GET') {
            const { data, error } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .eq('user_id', userId)
                .order('due_at', { ascending: true })
                .limit(MAX_CARDS_READ);

            if (error) {
                try { reportApiError(error, { route: 'trivia/study-srs', operation: 'get', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_lookup_failed' });
            }

            const nowMs = Date.now();
            const cards = (Array.isArray(data) ? data : []).map(formatCardDto).filter(Boolean);
            let dueCount = 0;
            let bookmarkedCount = 0;

            for (const card of cards) {
                if (card.bookmarked) bookmarkedCount += 1;
                if (card.box < SPACED_REPETITION_MAX_BOX) {
                    const dueMs = card.dueAt ? Date.parse(card.dueAt) : 0;
                    if (card.box <= SPACED_REPETITION_MIN_BOX || !Number.isFinite(dueMs) || dueMs <= nowMs) {
                        dueCount += 1;
                    }
                }
            }

            const hydrateFlag = String(req.query?.hydrateBookmarked ?? '').trim().toLowerCase();
            const shouldHydrateBookmarked = hydrateFlag === '1' || hydrateFlag === 'true';
            let bookmarkedQuestions;
            if (shouldHydrateBookmarked) {
                const bookmarkedIds = cards
                    .filter((card) => card.bookmarked === true && card.questionId)
                    .map((card) => card.questionId);
                const hydrated = await hydrateBookmarkedQuestions(sb, bookmarkedIds);
                if (hydrated.error) {
                    try { reportApiError(hydrated.error, { route: 'trivia/study-srs', operation: 'hydrate_bookmarked', userId }); } catch (_) {}
                    return res.status(503).json({ ok: false, success: false, error: 'study_srs_hydrate_failed' });
                }
                bookmarkedQuestions = hydrated.questions;
            }

            return res.status(200).json({
                ok: true,
                success: true,
                cards,
                dueCount,
                bookmarkedCount,
                totalTracked: cards.length,
                ...(shouldHydrateBookmarked ? { bookmarkedQuestions } : {}),
            });
        }

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        if (!['review', 'seed_misses', 'bookmark', 'reset', 'merge_local'].includes(action)) {
            return res.status(400).json({ ok: false, success: false, error: 'unsupported_action' });
        }

        // Validate inputs and build normalized RPC payload upfront.
        let rpcPayload = null;
        let singleQuestionId = null;
        let uniqueSeedIds = null;
        let dedupMergeEntries = null;

        if (action === 'review') {
            const rawQid = typeof body.questionId === 'string' ? body.questionId.trim() : '';
            if (!isValidTriviaUuid(rawQid)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
            }
            if (typeof body.wasCorrect !== 'boolean') {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_was_correct' });
            }
            singleQuestionId = rawQid.toLowerCase();
            rpcPayload = { questionId: singleQuestionId, wasCorrect: body.wasCorrect };
        } else if (action === 'bookmark') {
            const rawQid = typeof body.questionId === 'string' ? body.questionId.trim() : '';
            if (!isValidTriviaUuid(rawQid)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
            }
            if (typeof body.bookmarked !== 'boolean') {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_bookmarked_flag' });
            }
            singleQuestionId = rawQid.toLowerCase();
            rpcPayload = { questionId: singleQuestionId, bookmarked: body.bookmarked };
        } else if (action === 'reset') {
            const rawQid = typeof body.questionId === 'string' ? body.questionId.trim() : '';
            if (!isValidTriviaUuid(rawQid)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
            }
            singleQuestionId = rawQid.toLowerCase();
            rpcPayload = { questionId: singleQuestionId };
        } else if (action === 'seed_misses') {
            const rawIds = Array.isArray(body.questionIds) ? body.questionIds : null;
            if (!rawIds || rawIds.length === 0) {
                return res.status(400).json({ ok: false, success: false, error: 'question_ids_required' });
            }
            uniqueSeedIds = [];
            const seen = new Set();
            for (const rawId of rawIds) {
                if (typeof rawId !== 'string' || !isValidTriviaUuid(rawId)) {
                    return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
                }
                const norm = rawId.trim().toLowerCase();
                if (!seen.has(norm)) {
                    seen.add(norm);
                    uniqueSeedIds.push(norm);
                    if (uniqueSeedIds.length >= MAX_SEED_MISSES) break;
                }
            }
            rpcPayload = { questionIds: uniqueSeedIds };
        } else if (action === 'merge_local') {
            const rawEntries = Array.isArray(body.entries) ? body.entries : null;
            if (!rawEntries) {
                return res.status(400).json({ ok: false, success: false, error: 'entries_required' });
            }
            if (rawEntries.length > MAX_MERGE_LOCAL) {
                return res.status(400).json({ ok: false, success: false, error: 'merge_limit_exceeded' });
            }
            dedupMergeEntries = new Map();
            const normalizedEntries = [];
            for (const entry of rawEntries) {
                if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
                const rawQid = typeof entry.questionId === 'string' ? entry.questionId.trim() : '';
                if (!isValidTriviaUuid(rawQid)) continue;
                const qid = rawQid.toLowerCase();
                dedupMergeEntries.set(qid, entry);
            }
            if (dedupMergeEntries.size === 0) {
                return res.status(200).json({ ok: true, success: true, mergedCount: 0, merged: 0, skippedInvalid: 0, skippedCount: 0 });
            }
            for (const [qid, entry] of dedupMergeEntries.entries()) {
                const dueMs = parseOptionalIsoMs(entry.dueAt ?? entry.nextDueAt, nowMs);
                const lastRevMs = parseOptionalIsoMs(entry.lastReviewedAt, 0);
                const incomingUpdMs = parseOptionalIsoMs(entry.updatedAt ?? entry.lastReviewedAt, nowMs);
                const effectiveUpdMs = Math.min(incomingUpdMs, nowMs);
                normalizedEntries.push({
                    questionId: qid,
                    box: clampBox(entry.box),
                    dueAt: new Date(dueMs).toISOString(),
                    correctStreak: Math.max(0, Math.trunc(Number(entry.correctStreak ?? entry.streak) || 0)),
                    totalReviews: Math.max(0, Math.trunc(Number(entry.totalReviews ?? entry.reviews) || 0)),
                    totalMisses: Math.max(0, Math.trunc(Number(entry.totalMisses ?? entry.misses) || 0)),
                    bookmarked: entry.bookmarked === true,
                    lastReviewedAt: lastRevMs > 0 ? new Date(lastRevMs).toISOString() : null,
                    updatedAt: new Date(effectiveUpdMs).toISOString(),
                });
            }
            rpcPayload = { entries: normalizedEntries };
        }

        // Primary atomic SQL path: trivia_study_srs_upsert_v1
        if (typeof sb.rpc === 'function') {
            try {
                const { data: rpcData, error: rpcErr } = await sb.rpc('trivia_study_srs_upsert_v1', {
                    p_user_id: userId,
                    p_action: action,
                    p_payload: rpcPayload,
                });
                if (!rpcErr && rpcData && typeof rpcData === 'object') {
                    if (rpcData.ok !== true) {
                        const code = rpcData.error || 'study_srs_update_failed';
                        return res.status(mapSrsRpcErrorStatus(code)).json({
                            ok: false,
                            success: false,
                            error: code,
                        });
                    }
                    if (action === 'review' || action === 'bookmark' || action === 'reset') {
                        return res.status(200).json({
                            ok: true,
                            success: true,
                            action,
                            card: rpcData.entry || null,
                            entry: rpcData.entry || null,
                        });
                    }
                    if (action === 'seed_misses') {
                        const seeded = Math.max(0, Math.trunc(Number(rpcData.seeded) || 0));
                        const skippedInvalid = Math.max(0, Math.trunc(Number(rpcData.skippedInvalid) || 0));
                        return res.status(200).json({
                            ok: true,
                            success: true,
                            action,
                            seeded,
                            seededCount: seeded,
                            skippedInvalid,
                        });
                    }
                    const merged = Math.max(0, Math.trunc(Number(rpcData.merged) || 0));
                    const skippedInvalid = Math.max(0, Math.trunc(Number(rpcData.skippedInvalid) || 0));
                    return res.status(200).json({
                        ok: true,
                        success: true,
                        action,
                        merged,
                        mergedCount: merged,
                        skippedInvalid,
                        skippedCount: skippedInvalid,
                    });
                }
                if (rpcErr && !isMissingRpcError(rpcErr)) {
                    try { reportApiError(rpcErr, { route: 'trivia/study-srs', operation: action, userId }); } catch (_) {}
                    return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
                }
            } catch (rpcThrown) {
                if (!isMissingRpcError(rpcThrown)) {
                    throw rpcThrown;
                }
            }
        }

        // Resilient fallback when RPC is absent in unit test mocks (pre-filters against trivia_questions).
        if (action === 'review') {
            const questionId = singleQuestionId;
            const { validSet, error: validErr } = await filterExistingQuestionIds(sb, [questionId]);
            if (validErr) {
                try { reportApiError(validErr, { route: 'trivia/study-srs', operation: 'review_validate', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
            }
            if (!validSet.has(questionId)) {
                return res.status(404).json({ ok: false, success: false, error: 'question_not_found' });
            }

            const { data: existing, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .eq('user_id', userId)
                .eq('question_id', questionId)
                .maybeSingle();

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'review_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
            }

            let nextBox;
            let nextDueIso;
            let correctStreak;
            let totalMisses = Math.max(0, Math.trunc(Number(existing?.total_misses) || 0));

            if (body.wasCorrect) {
                nextBox = existing
                    ? Math.min(SPACED_REPETITION_MAX_BOX, clampBox(existing.box) + 1)
                    : 2;
                const intervalMs = intervalDaysForBox(nextBox) * SPACED_REPETITION_MS_PER_DAY;
                nextDueIso = new Date(nowMs + intervalMs).toISOString();
                correctStreak = Math.max(0, Math.trunc(Number(existing?.correct_streak) || 0)) + 1;
            } else {
                nextBox = SPACED_REPETITION_MIN_BOX;
                nextDueIso = nowIso;
                correctStreak = 0;
                totalMisses += 1;
            }

            const upsertPayload = {
                user_id: userId,
                question_id: questionId,
                box: nextBox,
                due_at: nextDueIso,
                correct_streak: correctStreak,
                total_reviews: Math.max(0, Math.trunc(Number(existing?.total_reviews) || 0)) + 1,
                total_misses: totalMisses,
                bookmarked: existing?.bookmarked === true,
                last_reviewed_at: nowIso,
                updated_at: nowIso,
            };

            const { data: saved, error: upsertErr } = await sb
                .from('trivia_user_study_srs')
                .upsert(upsertPayload, { onConflict: 'user_id,question_id' })
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .maybeSingle();

            if (upsertErr) {
                try { reportApiError(upsertErr, { route: 'trivia/study-srs', operation: 'review_upsert', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
            }

            const formatted = formatCardDto(saved || upsertPayload);
            return res.status(200).json({
                ok: true,
                success: true,
                action,
                card: formatted,
                entry: formatted,
            });
        }

        if (action === 'reset') {
            const questionId = singleQuestionId;
            const { validSet, error: validErr } = await filterExistingQuestionIds(sb, [questionId]);
            if (validErr) {
                try { reportApiError(validErr, { route: 'trivia/study-srs', operation: 'reset_validate', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
            }
            if (!validSet.has(questionId)) {
                return res.status(404).json({ ok: false, success: false, error: 'question_not_found' });
            }

            const { data: existing, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at')
                .eq('user_id', userId)
                .eq('question_id', questionId)
                .maybeSingle();

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'reset_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
            }

            const upsertPayload = {
                user_id: userId,
                question_id: questionId,
                box: SPACED_REPETITION_MIN_BOX,
                due_at: nowIso,
                correct_streak: 0,
                total_reviews: Math.max(0, Math.trunc(Number(existing?.total_reviews) || 0)),
                total_misses: Math.max(0, Math.trunc(Number(existing?.total_misses) || 0)),
                bookmarked: existing?.bookmarked === true,
                last_reviewed_at: existing?.last_reviewed_at || null,
                updated_at: nowIso,
            };

            const { data: saved, error: upsertErr } = await sb
                .from('trivia_user_study_srs')
                .upsert(upsertPayload, { onConflict: 'user_id,question_id' })
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .maybeSingle();

            if (upsertErr) {
                try { reportApiError(upsertErr, { route: 'trivia/study-srs', operation: 'reset_upsert', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_update_failed' });
            }

            const formatted = formatCardDto(saved || upsertPayload);
            return res.status(200).json({
                ok: true,
                success: true,
                action,
                card: formatted,
                entry: formatted,
            });
        }

        if (action === 'seed_misses') {
            const { validSet, error: validErr } = await filterExistingQuestionIds(sb, uniqueSeedIds);
            if (validErr) {
                try { reportApiError(validErr, { route: 'trivia/study-srs', operation: 'seed_validate', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_seed_failed' });
            }
            const validIds = uniqueSeedIds.filter((id) => validSet.has(id));
            const skippedInvalid = uniqueSeedIds.length - validIds.length;
            if (validIds.length === 0) {
                return res.status(200).json({
                    ok: true,
                    success: true,
                    action,
                    seeded: 0,
                    seededCount: 0,
                    skippedInvalid,
                    cards: [],
                });
            }

            const { data: existingRows, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at')
                .eq('user_id', userId)
                // in-list: bounded by MAX_SEED_MISSES (100) before existing-ID filtering.
                .in('question_id', validIds);

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'seed_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_seed_failed' });
            }

            const existingById = new Map(
                (Array.isArray(existingRows) ? existingRows : []).map((r) => [String(r.question_id).toLowerCase(), r]),
            );

            const rowsToUpsert = validIds.map((qid) => {
                const prev = existingById.get(qid);
                return {
                    user_id: userId,
                    question_id: qid,
                    box: SPACED_REPETITION_MIN_BOX,
                    due_at: nowIso,
                    correct_streak: 0,
                    total_reviews: Math.max(0, Math.trunc(Number(prev?.total_reviews) || 0)),
                    total_misses: Math.max(0, Math.trunc(Number(prev?.total_misses) || 0)) + 1,
                    bookmarked: prev?.bookmarked === true,
                    last_reviewed_at: prev?.last_reviewed_at || null,
                    updated_at: nowIso,
                };
            });

            const { data: savedRows, error: upsertErr } = await sb
                .from('trivia_user_study_srs')
                .upsert(rowsToUpsert, { onConflict: 'user_id,question_id' })
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at');

            if (upsertErr) {
                try { reportApiError(upsertErr, { route: 'trivia/study-srs', operation: 'seed_upsert', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_seed_failed' });
            }

            const cards = (Array.isArray(savedRows) ? savedRows : rowsToUpsert).map(formatCardDto).filter(Boolean);
            return res.status(200).json({
                ok: true,
                success: true,
                action,
                seeded: cards.length,
                seededCount: cards.length,
                skippedInvalid,
                cards,
            });
        }

        if (action === 'bookmark') {
            const questionId = singleQuestionId;
            const { validSet, error: validErr } = await filterExistingQuestionIds(sb, [questionId]);
            if (validErr) {
                try { reportApiError(validErr, { route: 'trivia/study-srs', operation: 'bookmark_validate', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_bookmark_failed' });
            }
            if (!validSet.has(questionId)) {
                return res.status(404).json({ ok: false, success: false, error: 'question_not_found' });
            }

            const { data: existing, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at')
                .eq('user_id', userId)
                .eq('question_id', questionId)
                .maybeSingle();

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'bookmark_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_bookmark_failed' });
            }

            const upsertPayload = {
                user_id: userId,
                question_id: questionId,
                box: existing ? clampBox(existing.box) : SPACED_REPETITION_MIN_BOX,
                due_at: existing?.due_at || nowIso,
                correct_streak: Math.max(0, Math.trunc(Number(existing?.correct_streak) || 0)),
                total_reviews: Math.max(0, Math.trunc(Number(existing?.total_reviews) || 0)),
                total_misses: Math.max(0, Math.trunc(Number(existing?.total_misses) || 0)),
                bookmarked: body.bookmarked,
                last_reviewed_at: existing?.last_reviewed_at || null,
                updated_at: nowIso,
            };

            const { data: saved, error: upsertErr } = await sb
                .from('trivia_user_study_srs')
                .upsert(upsertPayload, { onConflict: 'user_id,question_id' })
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .maybeSingle();

            if (upsertErr) {
                try { reportApiError(upsertErr, { route: 'trivia/study-srs', operation: 'bookmark_upsert', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_bookmark_failed' });
            }

            const formatted = formatCardDto(saved || upsertPayload);
            return res.status(200).json({
                ok: true,
                success: true,
                action,
                card: formatted,
                entry: formatted,
            });
        }

        if (action === 'merge_local') {
            const candidateIds = Array.from(dedupMergeEntries.keys());
            const { validSet, error: validErr } = await filterExistingQuestionIds(sb, candidateIds);
            if (validErr) {
                try { reportApiError(validErr, { route: 'trivia/study-srs', operation: 'merge_validate', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_merge_failed' });
            }
            const validIds = candidateIds.filter((id) => validSet.has(id));
            const skippedInvalid = candidateIds.length - validIds.length;
            if (validIds.length === 0) {
                return res.status(200).json({
                    ok: true,
                    success: true,
                    action,
                    merged: 0,
                    mergedCount: 0,
                    skippedInvalid,
                    skippedCount: skippedInvalid,
                });
            }

            const { data: existingRows, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .eq('user_id', userId)
                // in-list: bounded by MAX_MERGE_LOCAL (100) before deduplication/filtering.
                .in('question_id', validIds);

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'merge_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_merge_failed' });
            }

            const existingById = new Map(
                (Array.isArray(existingRows) ? existingRows : []).map((r) => [String(r.question_id).toLowerCase(), r]),
            );

            const rowsToUpsert = [];
            let skippedCount = skippedInvalid;

            for (const qid of validIds) {
                const entry = dedupMergeEntries.get(qid);
                const prev = existingById.get(qid) || null;
                const incomingUpdatedMs = parseOptionalIsoMs(
                    entry.updatedAt ?? entry.lastReviewedAt,
                    0,
                );
                const existingUpdatedMs = prev?.updated_at ? Date.parse(prev.updated_at) : 0;
                const incomingIsNewer = !prev
                    || !Number.isFinite(existingUpdatedMs)
                    || existingUpdatedMs <= 0
                    || incomingUpdatedMs > existingUpdatedMs;
                const mergedBookmark = prev?.bookmarked === true || entry.bookmarked === true;

                if (prev && !incomingIsNewer && mergedBookmark === (prev.bookmarked === true)) {
                    skippedCount += 1;
                    continue;
                }

                const dueMs = parseOptionalIsoMs(entry.dueAt ?? entry.nextDueAt, nowMs);
                const lastRevMs = parseOptionalIsoMs(entry.lastReviewedAt, 0);
                const effectiveUpdatedMs = incomingUpdatedMs > 0 ? Math.min(incomingUpdatedMs, nowMs) : nowMs;
                const finalUpdatedMs = prev && Number.isFinite(existingUpdatedMs)
                    ? Math.max(existingUpdatedMs, effectiveUpdatedMs)
                    : effectiveUpdatedMs;

                rowsToUpsert.push({
                    user_id: userId,
                    question_id: qid,
                    box: incomingIsNewer ? clampBox(entry.box) : clampBox(prev.box),
                    due_at: incomingIsNewer ? new Date(dueMs).toISOString() : (prev.due_at || nowIso),
                    correct_streak: incomingIsNewer
                        ? Math.max(0, Math.trunc(Number(entry.correctStreak ?? entry.streak) || 0))
                        : Math.max(0, Math.trunc(Number(prev.correct_streak) || 0)),
                    total_reviews: Math.max(
                        Math.trunc(Number(prev?.total_reviews) || 0),
                        Math.max(0, Math.trunc(Number(entry.totalReviews ?? entry.reviews) || 0)),
                    ),
                    total_misses: Math.max(
                        Math.trunc(Number(prev?.total_misses) || 0),
                        Math.max(0, Math.trunc(Number(entry.totalMisses ?? entry.misses) || 0)),
                    ),
                    bookmarked: mergedBookmark,
                    last_reviewed_at: lastRevMs > 0
                        ? new Date(Math.max(lastRevMs, prev?.last_reviewed_at ? (Date.parse(prev.last_reviewed_at) || 0) : 0)).toISOString()
                        : (prev?.last_reviewed_at || null),
                    updated_at: new Date(finalUpdatedMs).toISOString(),
                });
            }

            if (rowsToUpsert.length > 0) {
                const { error: upsertErr } = await sb
                    .from('trivia_user_study_srs')
                    .upsert(rowsToUpsert, { onConflict: 'user_id,question_id' });
                if (upsertErr) {
                    try { reportApiError(upsertErr, { route: 'trivia/study-srs', operation: 'merge_upsert', userId }); } catch (_) {}
                    return res.status(500).json({ ok: false, success: false, error: 'study_srs_merge_failed' });
                }
            }

            return res.status(200).json({
                ok: true,
                success: true,
                action,
                merged: rowsToUpsert.length,
                mergedCount: rowsToUpsert.length,
                skippedInvalid,
                skippedCount,
            });
        }

        return res.status(400).json({ ok: false, success: false, error: 'unsupported_action' });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/study-srs', userId }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
