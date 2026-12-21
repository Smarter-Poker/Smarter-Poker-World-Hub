/**
 * Is this caller our own backend?
 *
 * The workers VM and this site keep separate CRON_SECRET values on purpose
 * (one shared value took 58 jobs down on 2026-08-31), so a worker can never be
 * recognised by that secret. It does hold database service authority, so the
 * database's own grants decide: this RPC is read-only, may be run only by the
 * service role, and reads nothing for an empty list.
 *
 * Returns a client that acts with the caller's verified authority, or null
 * when the caller has none. Throws when the database could not say.
 */
import { createClient } from '../supabaseServerClient';

export async function databaseServiceClient(req) {
  const authorization = req.headers?.authorization;
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return null;
  const key = authorization.slice(7).trim();
  if (!key) return null;
  const client = createClient(undefined, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error, status } = await client
    .rpc('get_tournament_reminder_delivery', { p_outbox_ids: [] })
    .abortSignal(AbortSignal.timeout(5000));
  if (status === 401 || status === 403) return null;
  if (error || !Array.isArray(data) || data.length !== 0) throw new Error('Service Authority Unavailable');
  return client;
}
