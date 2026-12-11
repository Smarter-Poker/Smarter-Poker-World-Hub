/**
 * A SUPABASE CLIENT THAT ACTS AS THE CALLER (2026-12-10, security swarm W3-A).
 *
 * Many API routes read or change rows that belong to the signed-in caller
 * alone (their notifications, sessions, training history). They used the
 * service-role client, which bypasses row-level security, and relied on a
 * `.eq('user_id', user.id)` in every query to keep other people's rows out.
 * One missed filter would then have returned or changed every account's rows.
 *
 * This client sends the caller's own access token, with the publishable key as
 * the apikey, so PostgREST takes the role (`authenticated`) and auth.uid() from
 * the token and the database's row policies decide what the query may touch.
 * The route keeps its own user filters; RLS is the second wall, not the first.
 *
 * Use it only for tables whose policies grant the caller what the route needs
 * (read pg_policies first). Money, admin, cron and cross-account work keeps
 * the service-role client.
 */
import { createClient } from '../supabaseServerClient';
import { resolveAnonKey, SUPABASE_URL_FALLBACK } from '../supabaseKeys';

/** The bearer token of a request (Next.js req or a Fetch Request), or null. */
export function bearerTokenFrom(req) {
    const header = req?.headers?.get
        ? req.headers.get('authorization')
        : req?.headers?.authorization;
    if (typeof header !== 'string' || !/^Bearer\s+/i.test(header)) return null;
    const token = header.replace(/^Bearer\s+/i, '').trim();
    return token.length >= 20 ? token : null;
}

/**
 * The caller's client. Accepts a request or a raw token. Throws when there is
 * no token: a route reaches this only after it authenticated the caller, so a
 * missing token is a programming error, never a reason to fall back to the
 * service role.
 */
export function callerSupabase(reqOrToken) {
    const token = typeof reqOrToken === 'string' ? reqOrToken : bearerTokenFrom(reqOrToken);
    if (!token) throw new Error('callerSupabase: no caller token');
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_FALLBACK;
    const { key } = resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    return createClient(url, key, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
}
