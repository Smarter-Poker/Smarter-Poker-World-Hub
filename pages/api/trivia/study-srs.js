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
const MAX_SEED_MISSES = 25;
const MAX_MERGE_LOCAL = 100;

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

function parseOptionalIsoMs(value, fallbackMs) {
    if (value === null || value === undefined || value === '') return fallbackMs;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        return Math.trunc(value);
    }
    if (typeof value === 'string') {
        const asNum = Number(value);
        if (Number.isFinite(asNum) && asNum > 1_000_000_000_000) return Math.trunc(asNum);
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return fallbackMs;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    const limitConfig = req.method === 'POST' ? LIMITS.write : LIMITS.read;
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

            return res.status(200).json({
                ok: true,
                success: true,
                cards,
                dueCount,
                bookmarkedCount,
                totalTracked: cards.length,
            });
        }

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        if (action === 'review') {
            const rawQid = typeof body.questionId === 'string' ? body.questionId.trim() : '';
            if (!isValidTriviaUuid(rawQid)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
            }
            if (typeof body.wasCorrect !== 'boolean') {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_was_correct' });
            }
            const questionId = rawQid.toLowerCase();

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

            return res.status(200).json({
                ok: true,
                success: true,
                card: formatCardDto(saved || upsertPayload),
            });
        }

        if (action === 'seed_misses') {
            const rawIds = Array.isArray(body.questionIds) ? body.questionIds : null;
            if (!rawIds || rawIds.length === 0) {
                return res.status(400).json({ ok: false, success: false, error: 'question_ids_required' });
            }
            const uniqueIds = [];
            const seen = new Set();
            for (const rawId of rawIds) {
                if (typeof rawId !== 'string' || !isValidTriviaUuid(rawId)) {
                    return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
                }
                const norm = rawId.trim().toLowerCase();
                if (!seen.has(norm)) {
                    seen.add(norm);
                    uniqueIds.push(norm);
                    if (uniqueIds.length >= MAX_SEED_MISSES) break;
                }
            }

            const { data: existingRows, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at')
                .eq('user_id', userId)
                .in('question_id', uniqueIds);

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'seed_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_seed_failed' });
            }

            const existingById = new Map(
                (Array.isArray(existingRows) ? existingRows : []).map((r) => [String(r.question_id).toLowerCase(), r]),
            );

            const rowsToUpsert = uniqueIds.map((qid) => {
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
                seededCount: cards.length,
                cards,
            });
        }

        if (action === 'bookmark') {
            const rawQid = typeof body.questionId === 'string' ? body.questionId.trim() : '';
            if (!isValidTriviaUuid(rawQid)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
            }
            if (typeof body.bookmarked !== 'boolean') {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_bookmarked_flag' });
            }
            const questionId = rawQid.toLowerCase();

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

            return res.status(200).json({
                ok: true,
                success: true,
                card: formatCardDto(saved || upsertPayload),
            });
        }

        if (action === 'merge_local') {
            const rawEntries = Array.isArray(body.entries) ? body.entries : null;
            if (!rawEntries) {
                return res.status(400).json({ ok: false, success: false, error: 'entries_required' });
            }
            if (rawEntries.length > MAX_MERGE_LOCAL) {
                return res.status(400).json({ ok: false, success: false, error: 'merge_limit_exceeded' });
            }

            const dedupEntries = new Map();
            for (const entry of rawEntries) {
                if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
                const rawQid = typeof entry.questionId === 'string' ? entry.questionId.trim() : '';
                if (!isValidTriviaUuid(rawQid)) continue;
                const qid = rawQid.toLowerCase();
                dedupEntries.set(qid, entry);
            }

            const candidateIds = Array.from(dedupEntries.keys());
            if (candidateIds.length === 0) {
                return res.status(200).json({ ok: true, success: true, mergedCount: 0, skippedCount: 0 });
            }

            const { data: existingRows, error: readErr } = await sb
                .from('trivia_user_study_srs')
                .select('question_id, box, due_at, correct_streak, total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at')
                .eq('user_id', userId)
                .in('question_id', candidateIds);

            if (readErr) {
                try { reportApiError(readErr, { route: 'trivia/study-srs', operation: 'merge_read', userId }); } catch (_) {}
                return res.status(500).json({ ok: false, success: false, error: 'study_srs_merge_failed' });
            }

            const existingById = new Map(
                (Array.isArray(existingRows) ? existingRows : []).map((r) => [String(r.question_id).toLowerCase(), r]),
            );

            const rowsToUpsert = [];
            let skippedCount = 0;

            for (const [qid, entry] of dedupEntries.entries()) {
                const prev = existingById.get(qid) || null;
                const incomingUpdatedMs = parseOptionalIsoMs(
                    entry.updatedAt ?? entry.lastReviewedAt,
                    0,
                );
                const existingUpdatedMs = prev?.updated_at ? Date.parse(prev.updated_at) : 0;

                if (prev && Number.isFinite(existingUpdatedMs) && existingUpdatedMs > 0 && existingUpdatedMs >= incomingUpdatedMs) {
                    skippedCount += 1;
                    continue;
                }

                const dueMs = parseOptionalIsoMs(entry.dueAt ?? entry.nextDueAt, nowMs);
                const lastRevMs = parseOptionalIsoMs(entry.lastReviewedAt, 0);
                const effectiveUpdatedMs = incomingUpdatedMs > 0 ? Math.min(incomingUpdatedMs, nowMs) : nowMs;

                rowsToUpsert.push({
                    user_id: userId,
                    question_id: qid,
                    box: clampBox(entry.box),
                    due_at: new Date(dueMs).toISOString(),
                    correct_streak: Math.max(0, Math.trunc(Number(entry.correctStreak ?? entry.streak) || 0)),
                    total_reviews: Math.max(
                        Math.trunc(Number(prev?.total_reviews) || 0),
                        Math.max(0, Math.trunc(Number(entry.totalReviews ?? entry.reviews) || 0)),
                    ),
                    total_misses: Math.max(
                        Math.trunc(Number(prev?.total_misses) || 0),
                        Math.max(0, Math.trunc(Number(entry.totalMisses ?? entry.misses) || 0)),
                    ),
                    bookmarked: prev?.bookmarked === true || entry.bookmarked === true,
                    last_reviewed_at: lastRevMs > 0 ? new Date(lastRevMs).toISOString() : (prev?.last_reviewed_at || null),
                    updated_at: new Date(effectiveUpdatedMs).toISOString(),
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
                mergedCount: rowsToUpsert.length,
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
