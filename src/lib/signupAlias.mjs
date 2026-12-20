export const SIGNUP_ALIAS_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
export const SIGNUP_ALIAS_HINT = 'Use 3 To 20 Letters, Numbers, Or Underscores.';

/** Deterministic valid fallback alias candidates when a requested alias is taken. */
export function buildAliasCandidates(baseAlias, count = 6) {
    const cleaned = String(baseAlias || '')
        .replace(/[^A-Za-z0-9_]/g, '')
        .replace(/^_+|_+$/g, '');
    const stem = (cleaned.length >= 3 ? cleaned : `${cleaned || 'Player'}Ace`).slice(0, 16);
    const suffixes = ['21', '77', '99', '_7', '88', '24', '33', '55'];
    const baseLower = String(baseAlias || '').toLowerCase();
    const out = [];
    const seen = new Set([baseLower]);
    for (const sfx of suffixes) {
        if (out.length >= count) break;
        const candidate = `${stem.slice(0, 20 - sfx.length)}${sfx}`;
        const lower = candidate.toLowerCase();
        if (!SIGNUP_ALIAS_PATTERN.test(candidate) || seen.has(lower)) continue;
        seen.add(lower);
        out.push(candidate);
    }
    return out;
}

/** Only a server-verified account may keep its own existing handle on a retry. */
export async function signupAliasAvailable(db, alias, accountId = null) {
    if (typeof alias !== 'string' || !SIGNUP_ALIAS_PATTERN.test(alias)) return false;
    const params = { p_username: alias };
    const [reserved, free] = await Promise.all([
        db.rpc('is_reserved_username', params),
        db.rpc('check_username_available', params),
    ]);
    if (reserved.error || free.error || typeof reserved.data !== 'boolean' || typeof free.data !== 'boolean') {
        throw new Error('Alias Lookup Unavailable');
    }
    if (reserved.data || free.data || !accountId) return !reserved.data && free.data;
    const { data, error } = await db.from('profiles').select('username').eq('id', accountId).maybeSingle();
    if (error) throw new Error('Alias Lookup Unavailable');
    return data?.username?.toLowerCase() === alias.toLowerCase();
}

/** Return up to `max` server-verified available fallback aliases without throwing. */
export async function findAvailableAliasSuggestions(db, baseAlias, { max = 3 } = {}) {
    const candidates = buildAliasCandidates(baseAlias, Math.max(max * 2, 6));
    if (!candidates.length || !db || typeof db.rpc !== 'function') return [];
    const checks = await Promise.all(
        candidates.map(async (candidate) => {
            try {
                const ok = await signupAliasAvailable(db, candidate, null);
                return ok ? candidate : null;
            } catch {
                return null;
            }
        }),
    );
    return checks.filter(Boolean).slice(0, max);
}
