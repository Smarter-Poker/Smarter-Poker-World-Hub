/**
 * Owner-approved Trivia content policy (2026-12-14).
 *
 * Preview, immutable question edits and human approval require a verified
 * session plus the existing handler/RPC curation authority, without a second
 * factor. Other curation actions and every other admin route stay unchanged.
 * This classifies operations only; it never authenticates or authorizes a user.
 */
const EDIT_PATH = '/api/admin/trivia-question-edit';
const CURATE_PATH = '/api/admin/trivia-pool-curate';

// The edge defers these two POST paths to the Node wrapper, where the parsed
// action and verified session are available. It does not consume request bodies
// or forward a trusted-header claim. Non-content actions still require MFA there.
export function isTriviaContentPost(pathname, method) {
    return method === 'POST' && (pathname === EDIT_PATH || pathname === CURATE_PATH);
}

export function triviaContentOperation(pathname, method, body) {
    if (!isTriviaContentPost(pathname, method)) return null;
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') return null;

    // Match each existing handler's action semantics; never infer from query
    // parameters, headers, a prefix, an encoded lookalike or an absent action.
    const action = body.action.trim();
    if (pathname === EDIT_PATH) {
        const normalized = action.toLowerCase();
        return normalized === 'preview' || normalized === 'save' ? normalized : null;
    }
    return action === 'approve' ? action : null;
}
