export const SIGNUP_ALIAS_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
export const SIGNUP_ALIAS_HINT = 'Use 3 To 20 Letters, Numbers, Or Underscores.';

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
