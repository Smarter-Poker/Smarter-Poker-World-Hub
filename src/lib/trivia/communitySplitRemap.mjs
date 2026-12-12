/**
 * Shared post-answer Community Split remapping helpers.
 *
 * Security invariant:
 * - Public GET /api/trivia/community-split strips `optionPcts` so canonical
 *   option distributions can never leak `correct_index` before answering.
 * - Authenticated post-answer endpoints (`session-answer.js`, `session-review.js`)
 *   call `trivia_question_community_split_v1` AFTER the answer is irreversibly
 *   bound and remap canonical `option_pcts` into the session's shuffled display
 *   order using `session.permutations[questionId]` (which maps
 *   `displayIndex -> originalIndex`).
 */

import { isValidTriviaUuid } from './socialGrowthHelpers.mjs';

export const MIN_COMMUNITY_ANSWERS = 25;
const COMMUNITY_SPLIT_BATCH_SIZE = 25;

function clampPct(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

/**
 * Remap canonical `option_pcts` (indexed by `originalIndex`) into the session's
 * shuffled display order using `permutation` (`displayIndex -> originalIndex`).
 */
export function remapCanonicalOptionPctsToDisplayOrder(canonicalOptionPcts, permutation, optionCount = null) {
    const raw = Array.isArray(canonicalOptionPcts) ? canonicalOptionPcts : [];
    const safeCanonical = raw.map(clampPct);

    if (Array.isArray(permutation) && permutation.length > 0 && safeCanonical.length > 0) {
        const validPerm = new Set(permutation).size === permutation.length
            && permutation.every(
                (origIdx) => Number.isInteger(origIdx) && origIdx >= 0 && origIdx < safeCanonical.length,
            );
        if (validPerm) {
            return permutation.map((origIdx) => clampPct(safeCanonical[origIdx]));
        }
    }

    const limit = Number.isInteger(optionCount) && optionCount > 0
        ? Math.min(optionCount, safeCanonical.length)
        : safeCanonical.length;
    return safeCanonical.slice(0, limit);
}

/**
 * Lookup the permutation array for a questionId inside `session.permutations`.
 */
export function resolveSessionPermutation(permutations, questionId) {
    if (!permutations || typeof permutations !== 'object' || Array.isArray(permutations)) {
        return null;
    }
    if (typeof questionId !== 'string' || !questionId.trim()) return null;
    const direct = permutations[questionId];
    if (Array.isArray(direct)) return direct;
    const lower = permutations[questionId.trim().toLowerCase()];
    if (Array.isArray(lower)) return lower;
    return null;
}

function isMissingRpcError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || err || '');
    return code === '42883'
        || code === 'PGRST202'
        || /Could not find the function|Unexpected rpc|does not exist/i.test(msg);
}

async function callCommunitySplitRpc(sb, questionIds) {
    const v2Res = await Promise.resolve()
        .then(() => sb.rpc('trivia_question_community_split_v2', { p_question_ids: questionIds }))
        .catch((err) => ({ data: null, error: err || { message: 'rpc_threw' } }));

    if (!v2Res?.error) {
        return v2Res;
    }

    if (isMissingRpcError(v2Res.error)) {
        return Promise.resolve()
            .then(() => sb.rpc('trivia_question_community_split_v1', { p_question_ids: questionIds }))
            .catch((err) => ({ data: null, error: err || { message: 'rpc_threw' } }));
    }

    return v2Res;
}

/**
 * Normalize one raw row from `trivia_question_community_split_v2` (or `v1`)
 * into a post-answer DTO with display-order `displayOptionPcts` and optional
 * human-only split stats (`humanAnswers`, `humanCorrectPct`).
 */
export function buildPostAnswerCommunitySplit(row, permutation = null, { optionCount = null, includeCanonical = false } = {}) {
    if (!row || typeof row !== 'object') return null;
    const totalAnswers = Math.trunc(Number(row.total_answers) || 0);
    if (totalAnswers < MIN_COMMUNITY_ANSWERS) return null;

    const correctPct = clampPct(row.correct_pct);
    const hasHumanAnswers = row.human_answers !== undefined
        && row.human_answers !== null
        && Number.isFinite(Number(row.human_answers));
    const humanAnswers = hasHumanAnswers ? Math.max(0, Math.trunc(Number(row.human_answers))) : undefined;
    const hasHumanCorrectPct = row.human_correct_pct !== undefined
        && row.human_correct_pct !== null
        && Number.isFinite(Number(row.human_correct_pct));
    const humanCorrectPct = hasHumanCorrectPct ? clampPct(row.human_correct_pct) : undefined;

    const rawPcts = Array.isArray(row.option_pcts) ? row.option_pcts : [];
    const canonicalLen = Number.isInteger(optionCount) && optionCount > 0
        ? Math.min(optionCount, rawPcts.length)
        : (Array.isArray(permutation) && permutation.length > 0
            ? Math.min(permutation.length, rawPcts.length)
            : Math.min(4, rawPcts.length));
    const canonicalOptionPcts = rawPcts.slice(0, canonicalLen).map(clampPct);
    const displayOptionPcts = remapCanonicalOptionPctsToDisplayOrder(rawPcts, permutation, optionCount);

    return {
        totalAnswers,
        totalResponses: totalAnswers,
        correctPct,
        ...(humanAnswers !== undefined ? { humanAnswers } : {}),
        ...(humanCorrectPct !== undefined ? { humanCorrectPct } : {}),
        displayOptionPcts,
        ...(includeCanonical ? { optionPcts: canonicalOptionPcts } : {}),
    };
}

/**
 * Best-effort, non-blocking fetch of post-answer community split for a single
 * questionId. Prefers O(1) `trivia_question_community_split_v2` with clean
 * fallback to `v1` when absent in unit-test mocks. Never throws.
 */
export async function fetchPostAnswerCommunitySplit(sb, questionId, permutation = null, options = {}) {
    if (!sb || typeof sb.rpc !== 'function' || !isValidTriviaUuid(questionId)) return null;
    try {
        const normalizedId = questionId.trim().toLowerCase();
        const { data, error } = await callCommunitySplitRpc(sb, [normalizedId]);
        if (error || !Array.isArray(data) || data.length === 0) return null;
        const row = data.find((r) => String(r?.question_id || '').trim().toLowerCase() === normalizedId) || data[0];
        return buildPostAnswerCommunitySplit(row, permutation, options);
    } catch {
        return null;
    }
}

/**
 * Best-effort, non-blocking batched fetch of post-answer community splits for
 * a list of questionIds (chunks of 25 executed in parallel via Promise.all).
 * Prefers O(1) `trivia_question_community_split_v2` with clean fallback to `v1`
 * only if `v2` reports a missing function in unit-test mocks.
 * Returns Map<lowercaseQuestionId, rawRpcRow>.
 */
export async function fetchCommunitySplitRowsBatched(sb, questionIds) {
    const map = new Map();
    if (!sb || typeof sb.rpc !== 'function' || !Array.isArray(questionIds)) return map;

    const uniqueIds = Array.from(
        new Set(
            questionIds
                .map((id) => (typeof id === 'string' ? id.trim().toLowerCase() : ''))
                .filter((id) => isValidTriviaUuid(id)),
        ),
    );
    if (uniqueIds.length === 0) return map;

    const chunks = [];
    for (let start = 0; start < uniqueIds.length; start += COMMUNITY_SPLIT_BATCH_SIZE) {
        chunks.push(uniqueIds.slice(start, start + COMMUNITY_SPLIT_BATCH_SIZE));
    }

    try {
        const results = await Promise.all(
            chunks.map((chunk) => callCommunitySplitRpc(sb, chunk)),
        );
        for (const res of results) {
            if (!res || res.error || !Array.isArray(res.data)) continue;
            for (const row of res.data) {
                const qid = typeof row?.question_id === 'string' ? row.question_id.trim().toLowerCase() : '';
                if (qid && isValidTriviaUuid(qid)) {
                    map.set(qid, row);
                }
            }
        }
    } catch {
        // Best-effort enrichment only.
    }
    return map;
}
