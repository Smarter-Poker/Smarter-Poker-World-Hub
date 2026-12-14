/**
 * POST /api/admin/trivia-question-edit
 *
 * Inline Trivia question editor with live deterministic validation
 * (`validateQuestion`, `auditTriviaQuestionStructure`, `evaluatePokerQuestionTruth`),
 * MFA enforcement on save, and immutable revision + human/1 review + receipt
 * persistence via `trivia_operator_edit_question_v2`.
 *
 * Actions:
 *   - action: 'preview' -> Runs all 3 live evaluators and returns
 *                          { ok: true, valid, errors, warnings, truthReport }
 *                          without mutating the database.
 *   - action: 'save'    -> Enforces MFA, rejects 422 if any blocking validation /
 *                          structural / poker hand-truth errors exist, otherwise
 *                          commits via `trivia_operator_edit_question_v2`.
 *
 * Protected by withAdminSecondFactor(handler, { adminSession: 'handler' }) AND
 * requireTriviaQuestionEditor inside the handler. Never falls back to anon key.
 */

import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { requireMfaEnrolled } from '../../../src/lib/mfaGate';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, SERVICE_ROLE_KEY_MISSING } from '../../../src/lib/server/serviceRoleKey.js';
import { normalizeOperatorContext } from '../../../src/lib/trivia/operationsSnapshot.mjs';
import { evaluatePokerQuestionTruth } from '../../../src/lib/trivia/pokerHandTruthEvaluator.mjs';
import { auditTriviaQuestionStructure } from '../../../src/lib/trivia/questionQualityAudit.mjs';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';
import { validateQuestion } from '../../../src/lib/triviaValidator.js';

const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const HARD_VALIDATION_RE = /^(?:STRUCT|SYNC|MATH|LOGIC|QUAL-06|QUAL-07|QUAL-08)-/;

let cachedServiceClient = null;
function getServiceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/admin/trivia-question-edit');
    if (!url || !key) return null;
    if (!cachedServiceClient) {
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

async function requireTriviaQuestionEditor(req, res, client) {
    const hasBearer = Boolean(req.headers?.authorization?.startsWith('Bearer '));
    const hasCookie = Boolean(req.headers?.cookie);
    if (!hasBearer && !hasCookie) {
        res.status(401).json({ ok: false, success: false, error: 'authorization_required' });
        return null;
    }

    const { user, error } = await getServerUserWithFallback(req, client);
    if (error || !user?.id) {
        res.status(401).json({ ok: false, success: false, error: 'invalid_session' });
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

    const { data: contextData, error: contextError } = await client.rpc('trivia_operator_context_v1', {
        p_operator_id: user.id,
    });
    if (contextError && !isAdminProfile) {
        console.warn('[trivia-question-edit] operator context unavailable:', contextError.code || 'read_failed');
        res.status(503).json({ ok: false, success: false, error: 'operator_context_unavailable' });
        return null;
    }

    const context = normalizeOperatorContext(contextError ? null : contextData);
    const hasCuratorAuthority = isAdminProfile
        || (
            context.allowed
            && (
                context.roles.includes('supervisor')
                || context.roles.includes('question_curator')
                || context.capabilities.includes('question_release')
                || context.capabilities.includes('question_quarantine')
            )
        );

    if (!hasCuratorAuthority) {
        res.status(403).json({ ok: false, success: false, error: 'operator_capability_required' });
        return null;
    }

    return { user, context, isAdminProfile };
}

function normalizeCandidatePayload(body) {
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const explanation = typeof body.explanation === 'string' ? body.explanation.trim() : '';
    const difficulty = typeof body.difficulty === 'string' ? body.difficulty.trim().toLowerCase() : 'medium';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const rawOptions = Array.isArray(body.options) ? body.options : [];
    const options = rawOptions.map((opt) => (typeof opt === 'string' ? opt.trim() : ''));
    const rawCorrect = body.correct_index !== undefined ? body.correct_index : body.correctIndex;
    const correctIndex = Number.isInteger(rawCorrect) ? rawCorrect : Number.parseInt(String(rawCorrect ?? ''), 10);

    return {
        question,
        options,
        correct_index: Number.isInteger(correctIndex) ? correctIndex : -1,
        explanation,
        difficulty,
        category,
    };
}

function evaluateCandidate(candidate) {
    const validatorResult = validateQuestion(candidate);
    const structuralAudit = auditTriviaQuestionStructure(candidate);
    const truthReport = evaluatePokerQuestionTruth(candidate);

    const errors = [];
    const warnings = [];

    if (!VALID_DIFFICULTIES.has(candidate.difficulty)) {
        errors.push('STRUCT-DIFF: difficulty must be easy, medium, or hard');
    }
    if (!Array.isArray(candidate.options) || candidate.options.length < 2 || candidate.options.length > 4) {
        errors.push('STRUCT-OPTS: options must contain between 2 and 4 answer choices');
    }

    const validatorErrors = Array.isArray(validatorResult?.errors) ? validatorResult.errors : [];
    for (const msg of validatorErrors) {
        if (typeof msg !== 'string' || !msg) continue;
        if (HARD_VALIDATION_RE.test(msg)) {
            errors.push(msg);
        } else {
            warnings.push(msg);
        }
    }

    if (structuralAudit && structuralAudit.pass === false && Array.isArray(structuralAudit.issues)) {
        for (const issue of structuralAudit.issues) {
            if (typeof issue === 'string' && issue) {
                errors.push(`AUDIT: ${issue}`);
            }
        }
    }

    if (truthReport && truthReport.valid === false && Array.isArray(truthReport.defects)) {
        for (const defect of truthReport.defects) {
            if (typeof defect === 'string' && defect) {
                errors.push(`TRUTH: ${defect}`);
            }
        }
    }

    const uniqueErrors = Array.from(new Set(errors));
    const uniqueWarnings = Array.from(new Set(warnings));

    return {
        valid: uniqueErrors.length === 0,
        errors: uniqueErrors,
        warnings: uniqueWarnings,
        truthReport: truthReport || { valid: true, defects: [], details: {} },
    };
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'POST');

    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, success: false, error: 'method_not_allowed' });
    }

    if (!applyRateLimit(req, res, { ...LIMITS.write, scope: 'admin-trivia-question-edit' })) {
        return undefined;
    }

    const client = getServiceClient();
    if (!client) {
        res.setHeader('Retry-After', '60');
        return res.status(503).json({
            ok: false,
            success: false,
            error: 'server_configuration_unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }

    try {
        const operator = await requireTriviaQuestionEditor(req, res, client);
        if (!operator) return undefined;

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
        if (action !== 'preview' && action !== 'save') {
            return res.status(400).json({ ok: false, success: false, error: 'unsupported_action' });
        }

        const candidate = normalizeCandidatePayload(body);

        // If saving and category wasn't supplied by client, load existing category for truth evaluation.
        const rawQuestionId = typeof body.questionId === 'string'
            ? body.questionId.trim()
            : (typeof body.question_id === 'string' ? body.question_id.trim() : '');

        if (action === 'preview') {
            const report = evaluateCandidate(candidate);
            return res.status(200).json({
                ok: true,
                success: true,
                valid: report.valid,
                errors: report.errors,
                warnings: report.warnings,
                truthReport: report.truthReport,
            });
        }

        // action === 'save': enforce MFA gate BEFORE any mutation RPC
        const mfaGate = await requireMfaEnrolled(req, client, operator.user);
        if (!mfaGate.ok) {
            return res.status(mfaGate.status || 403).json({
                ok: false,
                success: false,
                error: mfaGate.reason || 'MFA challenge required',
                requiresMfa: true,
                requiresEnrollment: mfaGate.requiresEnrollment === true,
            });
        }

        if (!isValidTriviaUuid(rawQuestionId)) {
            return res.status(400).json({ ok: false, success: false, error: 'invalid_question_id' });
        }
        const questionId = rawQuestionId.toLowerCase();

        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        if (reason.length < 8 || reason.length > 500) {
            return res.status(400).json({ ok: false, success: false, error: 'reason_required' });
        }

        if (!candidate.category) {
            const { data: existingRow } = await client
                .from('trivia_questions')
                .select('category')
                .eq('id', questionId)
                .maybeSingle();
            if (existingRow?.category) {
                candidate.category = existingRow.category;
            }
        }

        const report = evaluateCandidate(candidate);
        if (!report.valid) {
            return res.status(422).json({
                ok: false,
                success: false,
                error: 'validation_failed',
                valid: false,
                errors: report.errors,
                warnings: report.warnings,
                truthReport: report.truthReport,
            });
        }

        const { data: editResult, error: rpcErr } = await client.rpc('trivia_operator_edit_question_v2', {
            p_operator_id: operator.user.id,
            p_question_id: questionId,
            p_question: candidate.question,
            p_options: candidate.options,
            p_correct_index: candidate.correct_index,
            p_explanation: candidate.explanation,
            p_difficulty: candidate.difficulty,
            p_reason: reason,
        });

        if (rpcErr) {
            try { reportApiError(rpcErr, { route: 'admin/trivia-question-edit', questionId, operatorId: operator.user.id }); } catch (_) {}
            return res.status(503).json({ ok: false, success: false, error: 'question_edit_unavailable' });
        }

        if (!editResult || editResult.success !== true) {
            const code = editResult?.error || 'question_edit_rejected';
            const status = code === 'question_not_found'
                ? 404
                : code === 'operator_capability_required'
                    ? 403
                    : 400;
            return res.status(status).json({ ok: false, success: false, error: code });
        }

        if (editResult.receipt_id && mfaGate.ok === true && Number.isFinite(mfaGate.verifiedAt)) {
            try {
                const { error: proofError } = await client.rpc('trivia_record_mfa_write_proof_v1', {
                    p_operator_id: operator.user.id,
                    p_action: 'question_inline_edit',
                    p_receipt_id: editResult.receipt_id,
                    p_mfa_verified_at: new Date(mfaGate.verifiedAt).toISOString(),
                });
                if (proofError) {
                    console.warn('[trivia-question-edit] mfa proof rpc failed:', proofError.code || proofError.message);
                }
            } catch (proofException) {
                console.warn('[trivia-question-edit] mfa proof rpc failed:', proofException?.message || proofException);
            }
        }

        return res.status(200).json({
            ok: true,
            success: true,
            receiptId: editResult.receipt_id || null,
            revisionId: editResult.revision_id || null,
            revisionNo: editResult.revision_no ?? null,
            questionId: editResult.question_id || questionId,
            difficulty: editResult.difficulty || candidate.difficulty,
            reviewEffect: editResult.review_effect || null,
            warnings: report.warnings,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'admin/trivia-question-edit' }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, success: false, error: 'internal_error' });
        }
        return undefined;
    }
}

// adminSession 'handler': this route authorises its own callers. requireTriviaQuestionEditor: platform admin or trivia operator (curator/supervisor) with MFA on save.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(handler, { adminSession: 'handler' });
