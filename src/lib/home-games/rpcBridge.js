/**
 * ══════════════════════════════════════════════════════════════════════════
 *  HOME-GAMES RPC BRIDGE  (phase 41)
 *  Shared thin layer for the seat-reservation API routes.
 * ══════════════════════════════════════════════════════════════════════════
 */
import { requireServiceRoleKey } from '../server/serviceRoleKey';
import { createClient } from '@supabase/supabase-js';
import { applyRateLimit, LIMITS } from '../apiRateLimit';
import { getServerUserWithFallback } from '../serverAuth';

let _serviceClient = null;
function getServiceClient() {
  if (!_serviceClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('src/lib/home-games/rpcBridge');
    _serviceClient = createClient(url, key, { auth: { persistSession: false } });
  }
  return _serviceClient;
}

export function getUserScopedClient(token) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(url, anon, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
}

export { mapRpcError } from './rpcErrors.mjs';

export async function bridgeRequest(req, res, { method = 'POST', limit } = {}) {
  const allowed = Array.isArray(method) ? method : [method];
  if (!allowed.includes(req.method)) {
    res.setHeader('Allow', allowed);
    return { ok: false, status: 405, body: { success: false, error: 'METHOD_NOT_ALLOWED' } };
  }
  if (limit && !applyRateLimit(req, res, limit)) {
    return { ok: false, status: 429, body: null, _alreadyResponded: true };
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, body: { success: false, error: 'AUTH_REQUIRED' } };
  }
  const token = authHeader.slice(7);

  const serviceClient = getServiceClient();
  const { user } = await getServerUserWithFallback(req, serviceClient);
  if (!user || !user.id) {
    return { ok: false, status: 401, body: { success: false, error: 'INVALID_TOKEN' } };
  }

  const supabase = getUserScopedClient(token);
  return { ok: true, user, supabase, token };
}
// Only the server can record failures. Never persist seat, group, player or error text.
export async function countClaimFailure(status) {
  const p_category=status===409?'conflict':status>=500?'internal':'rejected';
  try {
    const {error}=await getServiceClient().rpc('hg_claim_failure',{p_category});
    if(error)throw error;
  }catch{console.warn('Home game claim counter unavailable');}
}
export { LIMITS };
