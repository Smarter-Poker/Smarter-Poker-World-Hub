/**
 * GET/POST /api/admin/trivia-pool-curate
 *
 * Protected by Trivia operator authority (requireTriviaOperator).
 * - GET: returns empirical difficulty calibration outliers, per-category
 *   eligible pool depth & 90-day supply alerts, and sample rows from either
 *   review_queue or unaudited backlog. A curator can also retrieve one exact
 *   questionId, including an audited or quarantined question, without changing it.
 * - POST: executes bounded, reason-required batch curation via
 *   trivia_pool_batch_curate_v2 (approve, quarantine, set_difficulty_*).
 *   Only approval uses the owner-approved session-only content policy;
 *   quarantine and difficulty changes retain their second-factor requirement.
 */

import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { requireMfaEnrolled } from '../../../src/lib/mfaGate';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { normalizeOperatorContext } from '../../../src/lib/trivia/operationsSnapshot.mjs';
import { TRIVIA_STUDY_CATEGORIES } from '../../../src/lib/trivia/trainingSpotMap.mjs';
import {
    auditTriviaQuestionStructure,
    buildEligiblePromptHashSet,
    isThinCategory,
    rankCurationCandidates,
    THIN_CATEGORY_PRIORITY,
} from '../../../src/lib/trivia/questionQualityAudit.mjs';
import { validateQuestion } from '../../../src/lib/triviaValidator.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_CATEGORIES = new Set(TRIVIA_STUDY_CATEGORIES);
const ALLOWED_PRIORITIES = new Set(['default', 'thin_categories']);
const FALLBACK_THIN_CATEGORIES = ['rule_knowledge', 'cash_game_situations', 'mtt_situations', 'icm_chip_ev'];
const ALLOWED_ACTIONS = new Set([
    'approve',
    'quarantine',
    'set_difficulty_easy',
    'set_difficulty_medium',
    'set_difficulty_hard',
]);
const MAX_BATCH_IDS = 100;
const APPROVAL_FETCH_CHUNK_SIZE = 50;
const HARD_APPROVAL_VALIDATION_RE = /^(?:STRUCT|SYNC|MATH|LOGIC|QUAL-06|QUAL-07|QUAL-08)-/;

function normalizePromptText(text) {
    if (typeof text !== 'string') return '';
    return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Fetch candidate trivia_questions rows in 50-id chunks and validate each row
 * with auditTriviaQuestionStructure + validateQuestion before approving into
 * the live serving pool.
 */
async function validateApprovalCandidates(client, questionIds) {
    const fetchedRows = [];
    for (let start = 0; start < questionIds.length; start += APPROVAL_FETCH_CHUNK_SIZE) {
        const chunkIds = questionIds.slice(start, start + APPROVAL_FETCH_CHUNK_SIZE);
        const { data, error } = await client
            .from('trivia_questions')
            .select('id, category, difficulty, question, options, correct_index, explanation, audit_verified, quality_score, source, engine_metadata')
            .in('id', chunkIds);
        if (error) {
            return { ok: false, fetchError: error, failedQuestions: [] };
        }
        if (Array.isArray(data)) fetchedRows.push(...data);
    }

    const failedQuestions = [];
    for (const row of fetchedRows) {
        const structuralAudit = typeof auditTriviaQuestionStructure === 'function'
            ? auditTriviaQuestionStructure(row)
            : null;
        const structuralIssues = structuralAudit && structuralAudit.pass === false && Array.isArray(structuralAudit.issues)
            ? structuralAudit.issues.filter((i) => typeof i === 'string' && i.length > 0)
            : [];

        const validatorResult = typeof validateQuestion === 'function'
            ? validateQuestion(row)
            : null;
        const hardValidationErrors = Array.isArray(validatorResult?.errors)
            ? validatorResult.errors.filter((e) => typeof e === 'string' && HARD_APPROVAL_VALIDATION_RE.test(e))
            : [];

        if (structuralIssues.length > 0 || hardValidationErrors.length > 0) {
            const failureCodes = Array.from(new Set([
                ...structuralIssues,
                ...hardValidationErrors.map((err) => err.split(':')[0].trim()),
            ]));
            failedQuestions.push({
                questionId: row.id,
                structuralIssues,
                validationErrors: hardValidationErrors,
                failureCodes,
            });
        }
    }

    return { ok: failedQuestions.length === 0, fetchError: null, failedQuestions };
}

let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/admin/trivia-pool-curate');
    if (!url || !key) return null;
    if (!cachedClient) {
        cachedClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedClient;
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

export async function requireTriviaOperator(req, res, client) {
    const hasBearer = Boolean(req.headers?.authorization?.startsWith('Bearer '));
    const hasCookie = Boolean(req.headers?.cookie);
    if (!hasBearer && !hasCookie) {
        res.status(401).json({ success: false, error: 'authorization_required' });
        return null;
    }

    const { user, error } = await getServerUserWithFallback(req, client);
    if (error || !user?.id) {
        res.status(401).json({ success: false, error: 'invalid_session' });
        return null;
    }

    let isAdminProfile = false;
    const { data: profile } = await client
        .from('profiles')
        .select('is_admin, role')
        .eq('id', user.id)
        .maybeSingle();
    if (profile && (profile.is_admin === true || ['admin', 'superadmin', 'god'].includes(profile.role))) {
        isAdminProfile = true;
    }

    const { data, error: contextError } = await client.rpc('trivia_operator_context_v1', {
        p_operator_id: user.id,
    });
    if (contextError && !isAdminProfile) {
        console.warn('[trivia-pool-curate] operator context unavailable:', contextError.code || 'read_failed');
        res.status(503).json({ success: false, error: 'operator_context_unavailable' });
        return null;
    }

    const context = normalizeOperatorContext(contextError ? null : data);
    if (!context.allowed && !isAdminProfile) {
        res.status(403).json({ success: false, error: 'trivia_operator_required' });
        return null;
    }

    const canCurate = context.roles.includes('supervisor')
        || context.roles.includes('question_curator')
        || context.capabilities.includes('question_quarantine')
        || context.capabilities.includes('question_release')
        || isAdminProfile;

    return { user, context, canCurate };
}

function parseIntClamped(raw, fallback, min, max) {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, min), max);
}

function parseBatchBody(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { ok: false, error: 'invalid_request_body' };
    }
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    if (!ALLOWED_ACTIONS.has(action)) {
        return { ok: false, error: 'unsupported_action' };
    }
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 8 || reason.length > 500) {
        return { ok: false, error: 'reason_required' };
    }
    const rawIds = Array.isArray(body.questionIds) ? body.questionIds : null;
    if (!rawIds || rawIds.length === 0) {
        return { ok: false, error: 'question_ids_required' };
    }
    const uniqueIds = [];
    const seen = new Set();
    for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !UUID_RE.test(rawId.trim())) {
            return { ok: false, error: 'invalid_question_id' };
        }
        const normalized = rawId.trim().toLowerCase();
        if (!seen.has(normalized)) {
            seen.add(normalized);
            uniqueIds.push(normalized);
        }
    }
    if (uniqueIds.length > MAX_BATCH_IDS) {
        return { ok: false, error: 'batch_limit_exceeded' };
    }
    return {
        ok: true,
        value: {
            questionIds: uniqueIds,
            action,
            reason,
        },
    };
}

async function fetchOptionalEligibilityContext(client, items) {
    const ids = items.map((item) => item.questionId).filter(Boolean);
    const idSet = new Set(ids);
    const questions = Array.from(new Set(items.map((item) => item.question).filter((q) => typeof q === 'string' && q.trim().length > 0)));
    const candidateNormalizedPrompts = new Set(questions.map((q) => normalizePromptText(q)).filter(Boolean));
    const categories = Array.from(new Set(items.map((item) => item.category).filter((c) => typeof c === 'string' && c.trim().length > 0)));
    const eligibilityById = new Map();
    const eligiblePrompts = [];

    if (ids.length > 0) {
        try {
            const { data, error } = await client
                .from('trivia_question_eligibility_v1')
                .select('question_id, open_valid_reports, reject_reasons')
                .in('question_id', ids.slice(0, 100));
            if (!error && Array.isArray(data)) {
                for (const row of data) {
                    if (row?.question_id) eligibilityById.set(row.question_id, row);
                }
            }
        } catch (_err) {
            // Optional read-only enrichment; gracefully degrades when view is unstubbed in unit tests.
        }
    }

    if (candidateNormalizedPrompts.size > 0) {
        try {
            const servingQuery = client
                .from('trivia_eligible_questions_serving_v1')
                .select('id, question');
            let data = null;
            let error = null;
            // Fetch serving prompts by category (bounded) rather than brittle case-sensitive
            // exact prompt equality, then compare using normalized lowercase trimmed text.
            if (categories.length > 0 && typeof servingQuery.in === 'function') {
                const byCategory = servingQuery.in('category', categories.slice(0, 20));
                if (typeof byCategory?.limit === 'function') {
                    ({ data, error } = await byCategory.limit(5000));
                } else {
                    ({ data, error } = await byCategory);
                }
            } else if (typeof servingQuery.limit === 'function') {
                ({ data, error } = await servingQuery.limit(5000));
            }
            if (!error && Array.isArray(data)) {
                for (const row of data) {
                    if (typeof row?.question !== 'string') continue;
                    if (row.id && idSet.has(row.id)) continue;
                    const normalized = normalizePromptText(row.question);
                    if (normalized && candidateNormalizedPrompts.has(normalized)) {
                        eligiblePrompts.push(row.question);
                    }
                }
            }
        } catch (_err) {
            // Optional read-only duplicate lookup; gracefully degrades when view is unstubbed in unit tests.
        }
    }

    const builtHashes = typeof buildEligiblePromptHashSet === 'function'
        ? buildEligiblePromptHashSet(eligiblePrompts)
        : null;
    const eligiblePromptHashes = builtHashes instanceof Set ? builtHashes : new Set();
    for (const prompt of eligiblePrompts) {
        const normalized = normalizePromptText(prompt);
        if (normalized) eligiblePromptHashes.add(normalized);
    }

    return { eligibilityById, eligiblePromptHashes };
}

function getThinCategoryList() {
    return Array.isArray(THIN_CATEGORY_PRIORITY) && THIN_CATEGORY_PRIORITY.length > 0
        ? [...THIN_CATEGORY_PRIORITY]
        : FALLBACK_THIN_CATEGORIES;
}

async function fetchRawQueueItems(client, { queueMode, category, priorityMode, limit }) {
    const thinCats = getThinCategoryList();
    const prioritizeThin = priorityMode === 'thin_categories' && !category;

    if (queueMode === 'unaudited') {
        const mapRow = (row) => ({
            questionId: row.id,
            category: row.category,
            difficulty: row.difficulty,
            question: row.question,
            options: Array.isArray(row.options) ? row.options : [],
            correctIndex: row.correct_index,
            explanation: typeof row.explanation === 'string' ? row.explanation : '',
            qualityScore: row.quality_score,
            auditVerified: row.audit_verified,
            source: row.source || 'unset',
            createdAt: row.created_at || null,
            priority: null,
        });

        const selectCols = 'id, category, difficulty, question, options, correct_index, explanation, quality_score, audit_verified, source, created_at';

        if (prioritizeThin) {
            const thinQuery = client
                .from('trivia_questions')
                .select(selectCols)
                .is('audit_verified', null);
            if (typeof thinQuery.in === 'function') {
                const { data: thinData, error: thinError } = await thinQuery
                    .in('category', thinCats.slice(0, 10))
                    .order('created_at', { ascending: false })
                    .limit(limit);
                if (thinError) throw thinError;
                const collected = (thinData || []).map(mapRow);
                if (collected.length >= limit) return collected.slice(0, limit);

                const seen = new Set(collected.map((item) => item.questionId));
                const { data: fallbackData, error: fallbackError } = await client
                    .from('trivia_questions')
                    .select(selectCols)
                    .is('audit_verified', null)
                    .order('created_at', { ascending: false })
                    .limit(limit);
                if (fallbackError) throw fallbackError;
                for (const row of fallbackData || []) {
                    if (!seen.has(row.id) && collected.length < limit) {
                        seen.add(row.id);
                        collected.push(mapRow(row));
                    }
                }
                return collected;
            }
        }

        let query = client
            .from('trivia_questions')
            .select(selectCols)
            .is('audit_verified', null)
            .order('created_at', { ascending: false })
            .limit(limit);
        if (category) query = query.eq('category', category);
        const { data, error } = await query;
        if (error) throw error;
        return (data || []).map(mapRow);
    }

    let queueRows = [];
    const reviewSelect = 'question_id, category, difficulty, quality_score, priority, inconclusive_attempts, created_at';

    if (prioritizeThin) {
        const thinReviewQuery = client
            .from('trivia_review_queue_v1')
            .select(reviewSelect);
        if (typeof thinReviewQuery.in === 'function') {
            const { data: thinRows, error: thinError } = await thinReviewQuery
                .in('category', thinCats.slice(0, 10))
                .order('priority', { ascending: true })
                .order('created_at', { ascending: true })
                .limit(limit);
            if (thinError) throw thinError;
            queueRows = Array.isArray(thinRows) ? [...thinRows] : [];
            if (queueRows.length < limit) {
                const seen = new Set(queueRows.map((r) => r.question_id));
                const { data: moreRows, error: moreError } = await client
                    .from('trivia_review_queue_v1')
                    .select(reviewSelect)
                    .order('priority', { ascending: true })
                    .order('created_at', { ascending: true })
                    .limit(limit);
                if (moreError) throw moreError;
                for (const row of moreRows || []) {
                    if (!seen.has(row.question_id) && queueRows.length < limit) {
                        seen.add(row.question_id);
                        queueRows.push(row);
                    }
                }
            }
        } else {
            const { data: fallbackRows, error: fallbackError } = await thinReviewQuery
                .order('priority', { ascending: true })
                .order('created_at', { ascending: true })
                .limit(limit);
            if (fallbackError) throw fallbackError;
            queueRows = fallbackRows || [];
        }
    } else {
        let reviewQuery = client
            .from('trivia_review_queue_v1')
            .select(reviewSelect)
            .order('priority', { ascending: true })
            .order('created_at', { ascending: true })
            .limit(limit);
        if (category) reviewQuery = reviewQuery.eq('category', category);
        const { data: rows, error: queueError } = await reviewQuery;
        if (queueError) throw queueError;
        queueRows = rows || [];
    }

    const ids = queueRows.map((r) => r.question_id).filter(Boolean);
    if (ids.length === 0) return [];

    const { data: questions, error: qError } = await client
        .from('trivia_questions')
        .select('id, question, options, correct_index, explanation, audit_verified, source')
        .in('id', ids.slice(0, 100));
    if (qError) throw qError;

    const byId = new Map((questions || []).map((q) => [q.id, q]));
    return queueRows.map((row) => {
        const q = byId.get(row.question_id);
        return {
            questionId: row.question_id,
            category: row.category,
            difficulty: row.difficulty,
            question: q?.question || '',
            options: Array.isArray(q?.options) ? q.options : [],
            correctIndex: q?.correct_index ?? null,
            explanation: typeof q?.explanation === 'string' ? q.explanation : '',
            qualityScore: row.quality_score,
            auditVerified: q?.audit_verified ?? null,
            source: q?.source || 'unset',
            createdAt: row.created_at || null,
            priority: row.priority ?? null,
            inconclusiveAttempts: row.inconclusive_attempts ?? 0,
        };
    });
}

async function fetchQueueItems(client, { queueMode, category, priorityMode, limit }) {
    const rawItems = await fetchRawQueueItems(client, { queueMode, category, priorityMode, limit });
    if (rawItems.length === 0) return [];

    const { eligibilityById, eligiblePromptHashes } = await fetchOptionalEligibilityContext(client, rawItems);
    const enriched = rawItems.map((item) => {
        const elig = eligibilityById.get(item.questionId);
        return {
            ...item,
            openValidReports: Number(elig?.open_valid_reports || 0),
            rejectReasons: Array.isArray(elig?.reject_reasons) ? elig.reject_reasons : [],
        };
    });

    if (priorityMode === 'thin_categories') {
        const ranked = rankCurationCandidates(enriched, {
            eligiblePromptHashes,
            thinCategories: getThinCategoryList(),
            thinFirst: true,
        });
        return Array.isArray(ranked) ? ranked : enriched;
    }

    return enriched.map((item) => {
        const qualityAudit = auditTriviaQuestionStructure(item, { eligiblePromptHashes });
        const thin = isThinCategory(item.category);
        return {
            ...item,
            isThinCategory: Boolean(thin),
            qualityAudit,
        };
    });
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

    const client = serviceClient();
    if (!client) {
        return res.status(503).json({ success: false, error: 'server_misconfigured' });
    }

    try {
        const operator = await requireTriviaOperator(req, res, client);
        if (!operator) return;

        if (req.method === 'GET') {
            if (req.query?.questionId !== undefined) {
                if (!operator.canCurate) {
                    return res.status(403).json({ success: false, error: 'operator_capability_required' });
                }
                const rawId = req.query.questionId;
                if (typeof rawId !== 'string' || !UUID_RE.test(rawId.trim())) {
                    return res.status(400).json({ success: false, error: 'invalid_question_id' });
                }
                const questionId = rawId.trim().toLowerCase();
                const { data: question, error: questionError } = await client
                    .from('trivia_questions')
                    .select('id, category, difficulty, question, options, correct_index, explanation, quality_score, audit_verified, source, created_at')
                    .eq('id', questionId)
                    .maybeSingle();
                if (questionError) {
                    try { reportApiError(questionError, { route: '/api/admin/trivia-pool-curate', op: 'question_lookup' }); } catch (_) {}
                    return res.status(503).json({ success: false, error: 'question_lookup_unavailable' });
                }
                if (!question) {
                    return res.status(404).json({ success: false, error: 'question_not_found' });
                }
                const { data: eligibility, error: eligibilityError } = await client
                    .from('trivia_question_eligibility_v1')
                    .select('question_id, open_valid_reports, reject_reasons')
                    .eq('question_id', questionId)
                    .maybeSingle();
                if (eligibilityError || !Array.isArray(eligibility?.reject_reasons)) {
                    if (eligibilityError) {
                        try { reportApiError(eligibilityError, { route: '/api/admin/trivia-pool-curate', op: 'question_lookup_eligibility' }); } catch (_) {}
                    }
                    return res.status(503).json({ success: false, error: 'question_eligibility_unavailable' });
                }
                const item = {
                    questionId: question.id,
                    category: question.category,
                    difficulty: question.difficulty,
                    question: question.question,
                    options: Array.isArray(question.options) ? question.options : [],
                    correctIndex: question.correct_index,
                    explanation: typeof question.explanation === 'string' ? question.explanation : '',
                    qualityScore: question.quality_score,
                    auditVerified: question.audit_verified,
                    source: question.source || 'unset',
                    createdAt: question.created_at || null,
                    priority: null,
                    openValidReports: Number(eligibility.open_valid_reports || 0),
                    rejectReasons: eligibility.reject_reasons,
                };
                return res.status(200).json({
                    success: true,
                    generatedAt: new Date().toISOString(),
                    operator: {
                        roles: operator.context.roles,
                        capabilities: operator.context.capabilities,
                        canCurate: operator.canCurate,
                    },
                    queue: {
                        mode: 'question_lookup', questionId, category: 'all', priority: 'default',
                        items: [{ ...item, isThinCategory: Boolean(isThinCategory(item.category)), qualityAudit: auditTriviaQuestionStructure(item) }],
                    },
                });
            }
            const queueMode = req.query?.queue === 'unaudited' ? 'unaudited' : 'review_queue';
            const rawPriority = typeof req.query?.priority === 'string' ? req.query.priority.trim() : '';
            const priorityMode = rawPriority || 'default';
            if (!ALLOWED_PRIORITIES.has(priorityMode)) {
                return res.status(400).json({ success: false, error: 'invalid_priority' });
            }
            const rawCat = typeof req.query?.category === 'string' ? req.query.category.trim() : '';
            const category = rawCat && rawCat !== 'all' ? rawCat : null;
            if (category && !VALID_CATEGORIES.has(category)) {
                return res.status(400).json({ success: false, error: 'invalid_category' });
            }
            const minShown = parseIntClamped(req.query?.minShown, 15, 1, 10000);
            const limit = parseIntClamped(req.query?.limit, 40, 1, 100);

            const [calResult, queueItems] = await Promise.all([
                client.rpc('trivia_question_calibration_report_v1', {
                    p_min_shown: minShown,
                    p_limit: 100,
                }),
                fetchQueueItems(client, { queueMode, category, priorityMode, limit }),
            ]);

            if (calResult.error || !calResult.data?.success) {
                if (calResult.error) {
                    try { reportApiError(calResult.error, { route: '/api/admin/trivia-pool-curate', op: 'calibration' }); } catch (_) {}
                }
                return res.status(503).json({ success: false, error: 'calibration_report_unavailable' });
            }

            const cal = calResult.data;
            const categoryDepth = Array.isArray(cal.category_depth) ? cal.category_depth : [];
            const categoryDepthAlerts = categoryDepth.filter((row) => row.below_90_day_supply === true);

            return res.status(200).json({
                success: true,
                generatedAt: new Date().toISOString(),
                operator: {
                    roles: operator.context.roles,
                    capabilities: operator.context.capabilities,
                    canCurate: operator.canCurate,
                },
                calibration: {
                    minShown: Number(cal.min_shown) || minShown,
                    ninetyDayTarget: Number(cal.ninety_day_target_per_category) || 1800,
                    summary: cal.summary && typeof cal.summary === 'object' ? cal.summary : {},
                    outliers: Array.isArray(cal.outliers) ? cal.outliers : [],
                },
                categoryDepth,
                categoryDepthAlerts,
                queue: {
                    mode: queueMode,
                    category: category || 'all',
                    priority: priorityMode,
                    items: queueItems,
                },
            });
        }

        if (!operator.canCurate) {
            return res.status(403).json({ success: false, error: 'operator_capability_required' });
        }

        const parsed = parseBatchBody(req.body);
        if (!parsed.ok) {
            return res.status(400).json({ success: false, error: parsed.error });
        }

        const { questionIds, action, reason } = parsed.value;

        // The exact approval operation needs verified curation authority, not
        // MFA. Every other mutation keeps its existing handler proof gate as
        // well as the wrapper's signature, session and revocation checks.
        if (action !== 'approve') {
            const mfaGate = await requireMfaEnrolled(req, client, operator.user);
            if (!mfaGate.ok) {
                return res.status(mfaGate.status || 403).json({
                    success: false,
                    error: mfaGate.reason || 'MFA challenge required',
                    requiresMfa: true,
                    requiresEnrollment: mfaGate.requiresEnrollment === true,
                });
            }
        }

        // Enforce server-side structural & hard poker-logic validation before
        // approving questions into the live serving pool. Reject/quarantine and
        // difficulty recalibrations stay unconditional so bad rows can always be removed.
        if (action === 'approve') {
            const approvalCheck = await validateApprovalCandidates(client, questionIds);
            if (approvalCheck.fetchError) {
                try {
                    reportApiError(approvalCheck.fetchError, { route: '/api/admin/trivia-pool-curate', op: 'approve_validation_fetch' });
                } catch (_) {}
                return res.status(503).json({ success: false, error: 'approval_validation_fetch_failed' });
            }
            if (!approvalCheck.ok) {
                return res.status(422).json({
                    success: false,
                    error: 'approval_validation_failed',
                    failedCount: approvalCheck.failedQuestions.length,
                    failedQuestions: approvalCheck.failedQuestions,
                });
            }
        }

        const curateRpcArgs = {
            p_operator_id: operator.user.id,
            p_question_ids: questionIds,
            p_action: action,
            p_reason: reason,
        };
        let curateRes;
        try {
            curateRes = await client.rpc('trivia_pool_batch_curate_v2', curateRpcArgs);
            if (curateRes?.error && isMissingRpcError(curateRes.error)) {
                curateRes = await client.rpc('trivia_pool_batch_curate_v1', curateRpcArgs);
            }
        } catch (rpcThrown) {
            if (isMissingRpcError(rpcThrown)) {
                curateRes = await client.rpc('trivia_pool_batch_curate_v1', curateRpcArgs);
            } else {
                throw rpcThrown;
            }
        }
        const { data, error } = curateRes || {};

        if (error) {
            try { reportApiError(error, { route: '/api/admin/trivia-pool-curate', op: 'batch_curate' }); } catch (_) {}
            return res.status(503).json({ success: false, error: 'curation_rpc_unavailable' });
        }

        if (!data || data.success !== true) {
            const code = data?.error || 'curation_failed';
            const status = code === 'operator_capability_required'
                ? 403
                : code === 'questions_not_found'
                    ? 404
                    : 400;
            return res.status(status).json({ success: false, error: code });
        }

        return res.status(200).json({
            success: true,
            receiptId: data.receipt_id || null,
            action: data.action || action,
            requestedCount: Number(data.requested_count) || questionIds.length,
            affectedCount: Number(data.affected_count) || 0,
            releasedQuarantineCount: Number(data.released_quarantine_count) || 0,
            quarantinedCount: Number(data.quarantined_count) || 0,
            // An approval records the human full review play requires
            // (20261130052617), so this is how many approved questions are now servable.
            fullReviewsRecorded: Number(data.full_reviews_recorded) || 0,
            newDifficulty: data.new_difficulty || null,
            missingIds: Array.isArray(data.missing_ids) ? data.missing_ids : [],
        });
    } catch (err) {
        try { reportApiError(err, { route: '/api/admin/trivia-pool-curate' }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'pool_curate_request_failed' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. requireTriviaOperator: platform admin or trivia operator.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler', secondFactor: 'trivia-content', triviaContentRoute: '/api/admin/trivia-pool-curate' });
