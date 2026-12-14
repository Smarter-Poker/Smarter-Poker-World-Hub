/**
 * GET/POST /api/trivia/coach-decks
 *
 * Persistent shareable Coach & Study-Group Trivia Decks backed by
 * `public.trivia_coach_decks` and `public.trivia_coach_deck_attempts`.
 *
 * GET:
 *   - ?slug=<slug>  -> Public deck + answer-free questions (NEVER correct_index
 *                      or explanation!) + top 20 leaderboard attempts.
 *   - ?mine=1       -> Authenticated creator's own decks (`private, no-store`).
 *
 * POST:
 *   - action: 'create' -> Authenticated creator builds a 3–25 question deck from
 *                         verified serving questions (by filters/count or explicit
 *                         verified questionIds). Returns 201 { ok, deck, shareUrl }.
 *   - action: 'submit' -> Signed-in user or named guest submits answers; graded
 *                         strictly server-side against `trivia_questions`, records
 *                         attempt, increments `plays_count`, returns full review
 *                         + refreshed top 20 leaderboard.
 *
 * Security invariants:
 * - Strict service-role key via serviceRoleKeyOrNull (HTTP 503 if missing; NEVER anon fallback).
 * - NEVER selects `profiles.full_name` (uses `username, display_name` only).
 * - Unsubmitted GET NEVER leaks `correct_index` or `explanation`.
 */

import crypto from 'node:crypto';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { ELIGIBLE_SERVING_SOURCE } from '../../../src/lib/trivia/phase3Engine.mjs';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { TRIVIA_STUDY_CATEGORIES } from '../../../src/lib/trivia/trainingSpotMap.mjs';

const SLUG_RE = /^[a-z0-9-]{4,64}$/;
const VALID_CATEGORIES = new Set(TRIVIA_STUDY_CATEGORIES);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const MIN_DECK_QUESTIONS = 3;
const MAX_DECK_QUESTIONS = 25;
const DEFAULT_DECK_QUESTIONS = 10;
const MAX_TITLE_LENGTH = 100;
const MIN_TITLE_LENGTH = 3;
const MAX_DESCRIPTION_LENGTH = 240;
const MAX_DISPLAY_NAME_LENGTH = 32;
const LEADERBOARD_LIMIT = 20;

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/coach-decks');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function sanitizeDisplayName(raw, fallback = 'Player') {
    const cleaned = String(raw ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_DISPLAY_NAME_LENGTH);
    return cleaned || fallback;
}

function generateDeckSlug(title) {
    const base = String(title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
    const suffix = crypto.randomBytes(3).toString('hex');
    const combined = base ? `${base}-${suffix}` : `deck-${suffix}`;
    return combined.slice(0, 64);
}

function shuffleArray(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
    }
    return copy;
}

function formatDeckSummary(row) {
    return {
        id: row.id,
        slug: row.slug,
        creatorId: row.creator_id,
        creatorName: row.creator_name || 'Coach',
        title: row.title,
        description: row.description || '',
        category: row.category || null,
        difficulty: row.difficulty || null,
        questionCount: Array.isArray(row.question_ids) ? row.question_ids.length : 0,
        isPublic: row.is_public !== false,
        playsCount: Math.max(0, Math.trunc(Number(row.plays_count) || 0)),
        createdAt: row.created_at || null,
        updatedAt: row.updated_at || null,
        shareUrl: `/hub/trivia/group-quiz?deck=${encodeURIComponent(row.slug)}`,
    };
}

function formatLeaderboardRows(rows) {
    return (Array.isArray(rows) ? rows : []).map((row, idx) => ({
        rank: idx + 1,
        displayName: sanitizeDisplayName(row.display_name, 'Player'),
        correctCount: Math.max(0, Math.trunc(Number(row.correct_count) || 0)),
        totalQuestions: Math.max(1, Math.trunc(Number(row.total_questions) || 1)),
        elapsedMs: Number.isFinite(Number(row.elapsed_ms)) ? Math.max(0, Math.trunc(Number(row.elapsed_ms))) : null,
        createdAt: row.created_at || null,
    }));
}

async function fetchDeckLeaderboard(sb, deckId) {
    const { data, error } = await sb
        .from('trivia_coach_deck_attempts')
        .select('display_name, correct_count, total_questions, elapsed_ms, created_at')
        .eq('deck_id', deckId)
        .order('correct_count', { ascending: false })
        .order('elapsed_ms', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true })
        .limit(LEADERBOARD_LIMIT);

    if (error) {
        try { reportApiError(error, { route: 'trivia/coach-decks', operation: 'leaderboard', deckId }); } catch (_) {}
        return [];
    }
    return formatLeaderboardRows(data);
}

async function resolveSafeProfileName(sb, userId, fallback = 'Coach') {
    try {
        const { data: profile } = await sb
            .from('profiles')
            .select('username, display_name')
            .eq('id', userId)
            .maybeSingle();
        if (profile) {
            return sanitizeDisplayName(profile.display_name || profile.username, fallback);
        }
    } catch (_) {
        // Best-effort profile lookup.
    }
    return fallback;
}

async function handleGet(req, res, sb) {
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-coach-decks' })) {
        return undefined;
    }

    const mineParam = typeof req.query?.mine === 'string' ? req.query.mine.trim() : '';
    const rawSlug = typeof req.query?.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';

    if (mineParam === '1' || mineParam === 'true') {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        const { user, error: authErr } = await getServerUserWithFallback(req, sb);
        if (authErr || !user?.id) {
            return res.status(401).json({ ok: false, success: false, error: 'authentication_required' });
        }

        const { data: decks, error: listErr } = await sb
            .from('trivia_coach_decks')
            .select('id, slug, creator_id, creator_name, title, description, category, difficulty, question_ids, is_public, plays_count, created_at, updated_at')
            .eq('creator_id', user.id)
            .order('created_at', { ascending: false })
            .limit(50);

        if (listErr) {
            try { reportApiError(listErr, { route: 'trivia/coach-decks', operation: 'list_mine', userId: user.id }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'coach_decks_unavailable' });
        }

        return res.status(200).json({
            ok: true,
            success: true,
            decks: (Array.isArray(decks) ? decks : []).map(formatDeckSummary),
        });
    }

    if (!rawSlug) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ ok: false, success: false, error: 'slug_required' });
    }
    if (!SLUG_RE.test(rawSlug)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ ok: false, success: false, error: 'invalid_slug' });
    }

    const { data: deck, error: deckErr } = await sb
        .from('trivia_coach_decks')
        .select('id, slug, creator_id, creator_name, title, description, category, difficulty, question_ids, is_public, plays_count, created_at, updated_at')
        .eq('slug', rawSlug)
        .eq('is_public', true)
        .maybeSingle();

    if (deckErr) {
        try { reportApiError(deckErr, { route: 'trivia/coach-decks', operation: 'get_slug', slug: rawSlug }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, success: false, error: 'coach_deck_unavailable' });
    }

    if (!deck) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({ ok: false, success: false, error: 'deck_not_found' });
    }

    if (Array.isArray(deck.question_ids) && deck.question_ids.length > MAX_DECK_QUESTIONS) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(409).json({ ok: false, success: false, error: 'invalid_question_count' });
    }
    const questionIds = Array.isArray(deck.question_ids)
        ? deck.question_ids.filter((id) => isValidTriviaUuid(id))
        : [];

    // Answer-free projection ONLY — NEVER select correct_index or explanation on unsubmitted GET.
    const [questionsRes, leaderboard] = await Promise.all([
        questionIds.length > 0
            ? sb
                .from('trivia_questions')
                .select('id, category, difficulty, question, options')
                // in-list: bounded by MAX_DECK_QUESTIONS (25); oversized stored decks rejected above.
                .in('id', questionIds)
            : Promise.resolve({ data: [], error: null }),
        fetchDeckLeaderboard(sb, deck.id),
    ]);

    if (questionsRes.error) {
        try { reportApiError(questionsRes.error, { route: 'trivia/coach-decks', operation: 'hydrate_questions', deckId: deck.id }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ ok: false, success: false, error: 'coach_deck_unavailable' });
    }

    const byId = new Map(
        (Array.isArray(questionsRes.data) ? questionsRes.data : [])
            .map((row) => [String(row.id).toLowerCase(), row]),
    );
    const questions = questionIds
        .map((id) => byId.get(String(id).toLowerCase()))
        .filter((row) => row && Array.isArray(row.options) && row.options.length >= 2)
        .map((row) => ({
            id: row.id,
            category: row.category || 'general',
            difficulty: row.difficulty || 'medium',
            question: row.question,
            options: row.options,
        }));

    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
    return res.status(200).json({
        ok: true,
        success: true,
        deck: formatDeckSummary(deck),
        questions,
        leaderboard,
    });
}

async function handleCreate(req, res, sb, body) {
    const { user, error: authErr } = await getServerUserWithFallback(req, sb);
    if (authErr || !user?.id) {
        return res.status(401).json({ ok: false, success: false, error: 'authentication_required' });
    }

    const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
    if (title.length < MIN_TITLE_LENGTH || title.length > MAX_TITLE_LENGTH) {
        return res.status(400).json({ ok: false, success: false, error: 'invalid_title' });
    }

    if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') {
        return res.status(400).json({ ok: false, success: false, error: 'invalid_description' });
    }
    const description = typeof body.description === 'string'
        ? body.description.trim().replace(/\s+/g, ' ')
        : '';
    if (description.length > MAX_DESCRIPTION_LENGTH) {
        return res.status(400).json({ ok: false, success: false, error: 'description_too_long' });
    }

    const rawCategory = typeof body.category === 'string' ? body.category.trim() : '';
    let category = null;
    if (rawCategory && rawCategory !== 'all') {
        if (!VALID_CATEGORIES.has(rawCategory)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_category' });
        }
        category = rawCategory;
    }

    const rawDifficulty = typeof body.difficulty === 'string' ? body.difficulty.trim().toLowerCase() : '';
    let difficulty = null;
    if (rawDifficulty && rawDifficulty !== 'all') {
        if (!VALID_DIFFICULTIES.has(rawDifficulty)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_difficulty' });
        }
        difficulty = rawDifficulty;
    }

    let selectedQuestionIds = [];
    if (Array.isArray(body.questionIds) && body.questionIds.length > 0) {
        const uniqueIds = [];
        const seen = new Set();
        for (const rawId of body.questionIds) {
            if (!isValidTriviaUuid(rawId)) {
                return res.status(400).json({ ok: false, success: false, error: 'invalid_question_ids' });
            }
            const normalized = rawId.trim().toLowerCase();
            if (!seen.has(normalized)) {
                seen.add(normalized);
                uniqueIds.push(normalized);
            }
        }
        if (uniqueIds.length < MIN_DECK_QUESTIONS || uniqueIds.length > MAX_DECK_QUESTIONS) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_question_count' });
        }

        const { data: eligibleRows, error: eligErr } = await sb
            .from(ELIGIBLE_SERVING_SOURCE)
            .select('id')
            // in-list: bounded by MAX_DECK_QUESTIONS (25); validated before lookup.
            .in('id', uniqueIds);

        if (eligErr) {
            try { reportApiError(eligErr, { route: 'trivia/coach-decks', operation: 'verify_question_ids', userId: user.id }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'question_pool_unavailable' });
        }

        const eligibleSet = new Set(
            (Array.isArray(eligibleRows) ? eligibleRows : []).map((row) => String(row.id).toLowerCase()),
        );
        if (eligibleSet.size !== uniqueIds.length) {
            return res.status(400).json({ ok: false, success: false, error: 'ineligible_question_ids' });
        }
        selectedQuestionIds = uniqueIds;
    } else {
        const rawCount = body.count === undefined || body.count === null
            ? DEFAULT_DECK_QUESTIONS
            : Number.parseInt(String(body.count), 10);
        if (!Number.isFinite(rawCount) || rawCount < MIN_DECK_QUESTIONS || rawCount > MAX_DECK_QUESTIONS) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_question_count' });
        }
        const targetCount = rawCount;

        let query = sb.from(ELIGIBLE_SERVING_SOURCE).select('id');
        if (category) query = query.eq('category', category);
        if (difficulty) query = query.eq('difficulty', difficulty);
        const { data: primaryPool, error: poolErr } = await query.limit(200);

        if (poolErr) {
            try { reportApiError(poolErr, { route: 'trivia/coach-decks', operation: 'sample_pool', userId: user.id }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'question_pool_unavailable' });
        }

        const poolIds = [];
        const seen = new Set();
        for (const row of shuffleArray(Array.isArray(primaryPool) ? primaryPool : [])) {
            const id = String(row?.id || '').toLowerCase();
            if (!isValidTriviaUuid(id) || seen.has(id)) continue;
            seen.add(id);
            poolIds.push(id);
            if (poolIds.length >= targetCount) break;
        }

        // If difficulty narrowed the pool below targetCount, top up from same category.
        if (poolIds.length < targetCount && category && difficulty) {
            const { data: catPool } = await sb
                .from(ELIGIBLE_SERVING_SOURCE)
                .select('id')
                .eq('category', category)
                .limit(200);
            for (const row of shuffleArray(Array.isArray(catPool) ? catPool : [])) {
                const id = String(row?.id || '').toLowerCase();
                if (!isValidTriviaUuid(id) || seen.has(id)) continue;
                seen.add(id);
                poolIds.push(id);
                if (poolIds.length >= targetCount) break;
            }
        }

        if (poolIds.length < MIN_DECK_QUESTIONS) {
            return res.status(409).json({ ok: false, success: false, error: 'insufficient_eligible_questions' });
        }
        selectedQuestionIds = poolIds;
    }

    const creatorName = await resolveSafeProfileName(sb, user.id, 'Coach');
    const isPublic = body.isPublic !== false;

    let inserted = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const slug = generateDeckSlug(title);
        const { data, error } = await sb
            .from('trivia_coach_decks')
            .insert({
                slug,
                creator_id: user.id,
                creator_name: creatorName,
                title,
                description,
                category,
                difficulty,
                question_ids: selectedQuestionIds,
                is_public: isPublic,
            })
            .select('id, slug, creator_id, creator_name, title, description, category, difficulty, question_ids, is_public, plays_count, created_at, updated_at')
            .maybeSingle();

        if (!error && data) {
            inserted = data;
            lastErr = null;
            break;
        }
        lastErr = error;
        if (String(error?.code || '') !== '23505') break;
    }

    if (lastErr || !inserted) {
        try { reportApiError(lastErr || new Error('deck_insert_failed'), { route: 'trivia/coach-decks', operation: 'create', userId: user.id }); } catch (_) {}
        return res.status(500).json({ ok: false, success: false, error: 'deck_create_failed' });
    }

    const deck = formatDeckSummary(inserted);
    return res.status(201).json({
        ok: true,
        success: true,
        deck,
        shareUrl: deck.shareUrl,
    });
}

async function handleSubmit(req, res, sb, body) {
    const rawSlug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    if (!SLUG_RE.test(rawSlug)) {
        return res.status(400).json({ ok: false, success: false, error: 'invalid_slug' });
    }

    if (!Array.isArray(body.answers) || body.answers.length === 0 || body.answers.length > MAX_DECK_QUESTIONS) {
        return res.status(400).json({ ok: false, success: false, error: 'invalid_answers' });
    }

    const answerByQuestionId = new Map();
    for (const item of body.answers) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_answers' });
        }
        const qid = typeof item.questionId === 'string' ? item.questionId.trim().toLowerCase() : '';
        if (!isValidTriviaUuid(qid)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_answers' });
        }
        const sel = Number.isInteger(item.selectedIndex) ? item.selectedIndex : -1;
        if (!answerByQuestionId.has(qid)) {
            answerByQuestionId.set(qid, sel);
        }
    }

    let elapsedMs = null;
    if (body.elapsedMs !== undefined && body.elapsedMs !== null) {
        const parsed = Number(body.elapsedMs);
        if (Number.isFinite(parsed) && parsed >= 0) {
            elapsedMs = Math.min(3_600_000, Math.trunc(parsed));
        }
    }

    const { data: deck, error: deckErr } = await sb
        .from('trivia_coach_decks')
        .select('id, slug, title, question_ids, is_public, plays_count')
        .eq('slug', rawSlug)
        .eq('is_public', true)
        .maybeSingle();

    if (deckErr) {
        try { reportApiError(deckErr, { route: 'trivia/coach-decks', operation: 'submit_lookup', slug: rawSlug }); } catch (_) {}
        return res.status(503).json({ ok: false, success: false, error: 'coach_deck_unavailable' });
    }
    if (!deck) {
        return res.status(404).json({ ok: false, success: false, error: 'deck_not_found' });
    }

    if (Array.isArray(deck.question_ids) && deck.question_ids.length > MAX_DECK_QUESTIONS) {
        return res.status(409).json({ ok: false, success: false, error: 'invalid_question_count' });
    }
    const questionIds = Array.isArray(deck.question_ids)
        ? deck.question_ids.filter((id) => isValidTriviaUuid(id))
        : [];
    if (questionIds.length === 0) {
        return res.status(409).json({ ok: false, success: false, error: 'empty_deck' });
    }

    const { data: fullQuestions, error: qErr } = await sb
        .from('trivia_questions')
        .select('id, question, options, correct_index, explanation, category, difficulty')
        // in-list: bounded by MAX_DECK_QUESTIONS (25); oversized stored decks rejected above.
        .in('id', questionIds);

    if (qErr) {
        try { reportApiError(qErr, { route: 'trivia/coach-decks', operation: 'submit_grade', deckId: deck.id }); } catch (_) {}
        return res.status(503).json({ ok: false, success: false, error: 'grading_unavailable' });
    }

    const byId = new Map(
        (Array.isArray(fullQuestions) ? fullQuestions : []).map((row) => [String(row.id).toLowerCase(), row]),
    );

    let correctCount = 0;
    const review = [];
    for (const id of questionIds) {
        const normId = String(id).toLowerCase();
        const row = byId.get(normId);
        if (!row || !Array.isArray(row.options) || !Number.isInteger(row.correct_index)) continue;
        const selectedIndex = answerByQuestionId.has(normId) ? answerByQuestionId.get(normId) : -1;
        const wasCorrect = selectedIndex >= 0 && selectedIndex < row.options.length && selectedIndex === row.correct_index;
        if (wasCorrect) correctCount += 1;
        review.push({
            questionId: row.id,
            question: row.question,
            options: row.options,
            selectedIndex,
            correctIndex: row.correct_index,
            wasCorrect,
            explanation: typeof row.explanation === 'string' ? row.explanation : '',
            category: row.category || 'general',
            difficulty: row.difficulty || 'medium',
        });
    }

    const totalQuestions = review.length;
    if (totalQuestions === 0) {
        return res.status(409).json({ ok: false, success: false, error: 'empty_deck' });
    }

    let submitterUserId = null;
    let displayName = sanitizeDisplayName(body.displayName, 'Guest');
    const hasAuth = Boolean(req.headers?.authorization?.startsWith('Bearer ') || req.headers?.cookie);
    if (hasAuth) {
        try {
            const { user } = await getServerUserWithFallback(req, sb);
            if (user?.id) {
                submitterUserId = user.id;
                displayName = await resolveSafeProfileName(sb, user.id, displayName || 'Player');
            }
        } catch (_) {
            // Treat as guest if session check fails on public submit.
        }
    }

    const { error: attemptErr } = await sb
        .from('trivia_coach_deck_attempts')
        .insert({
            deck_id: deck.id,
            user_id: submitterUserId,
            display_name: displayName,
            correct_count: correctCount,
            total_questions: totalQuestions,
            elapsed_ms: elapsedMs,
        });

    if (attemptErr) {
        try { reportApiError(attemptErr, { route: 'trivia/coach-decks', operation: 'record_attempt', deckId: deck.id }); } catch (_) {}
    }

    const nextPlaysCount = Math.max(0, Math.trunc(Number(deck.plays_count) || 0)) + 1;
    const { error: countErr } = await sb
        .from('trivia_coach_decks')
        .update({ plays_count: nextPlaysCount, updated_at: new Date().toISOString() })
        .eq('id', deck.id);

    if (countErr) {
        try { reportApiError(countErr, { route: 'trivia/coach-decks', operation: 'increment_plays', deckId: deck.id }); } catch (_) {}
    }

    const leaderboard = await fetchDeckLeaderboard(sb, deck.id);

    return res.status(200).json({
        ok: true,
        success: true,
        slug: deck.slug,
        title: deck.title,
        displayName,
        correctCount,
        totalQuestions,
        elapsedMs,
        review,
        leaderboard,
    });
}

export default async function handler(req, res) {
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    const sb = getServiceClient();
    if (!sb) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            success: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    try {
        if (req.method === 'GET') {
            return await handleGet(req, res, sb);
        }

        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        if (!applyRateLimit(req, res, { ...LIMITS.write, scope: 'trivia-coach-decks' })) {
            return undefined;
        }

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';

        if (action === 'create') {
            return await handleCreate(req, res, sb, body);
        }
        if (action === 'submit') {
            return await handleSubmit(req, res, sb, body);
        }

        return res.status(400).json({ ok: false, success: false, error: 'unsupported_action' });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/coach-decks', method: req.method }); } catch (_) {}
        if (!res.headersSent) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
