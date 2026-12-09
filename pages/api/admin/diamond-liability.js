/** One bounded, consistent database snapshot. Reporting never issues currency. */
import { withAdminSecondFactor, verifiedMachineCredential } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { REWARD_INTEGRITY_RPC, normalizeFinancialIntegritySnapshot, rewardIntegrityCohorts } from '../../../src/lib/rewards/financialIntegrity.mjs';

async function beforeDeadline(operation, signal) {
  if (signal.aborted) throw new Error('Financial reporting deadline exceeded');
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error('Financial reporting deadline exceeded'));
    signal.addEventListener('abort', stop, { once: true });
    Promise.resolve(operation).then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

export function createDiamondLiabilityHandler(deps = {}) {
  const env = deps.env || process.env;
  const makeClient = deps.createClient || createClient;
  const getUser = deps.getUser || getServerUserWithFallback;
  const machineCredential = deps.machineCredential || verifiedMachineCredential;
  const rateLimit = deps.rateLimit || applyRateLimit;
  const reportError = deps.reportError || reportApiError;

  return async function diamondLiability(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!rateLimit(req, res, LIMITS.read)) return;
    const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) return res.status(503).json({ error: 'Financial reporting is unavailable', code: 'server_misconfigured' });

    const deadline = AbortSignal.timeout(deps.timeoutMs ?? 10000);
    try {
      const client = makeClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const machine = await beforeDeadline(machineCredential(req, ['admin-route-secret'], env), deadline);
      if (!machine) {
        const { user, error, unavailable, status } = await beforeDeadline(getUser(req, client), deadline);
        if (!user?.id || error) {
          return res.status(unavailable || status === 503 ? 503 : 401).json({
            error: unavailable || status === 503 ? 'Authentication is unavailable' : 'A valid admin session is required',
          });
        }
        const { data: profile, error: profileError } = await beforeDeadline(client.from('profiles')
          .select('is_admin').eq('id', user.id).abortSignal(deadline).maybeSingle(), deadline);
        if (profileError) return res.status(503).json({ error: 'Admin permissions are unavailable' });
        if (profile?.is_admin !== true) return res.status(403).json({ error: 'Forbidden - admin only' });
      }
      const { data, error } = await beforeDeadline(client.rpc(REWARD_INTEGRITY_RPC, rewardIntegrityCohorts(env))
        .abortSignal(deadline), deadline);
      if (error) {
        console.warn('[diamond-liability] snapshot unavailable:', error.code || 'read_failed');
        return res.status(503).json({ error: 'Financial reporting is unavailable. No health verdict was produced.', code: 'snapshot_unavailable' });
      }
      return res.status(200).json(normalizeFinancialIntegritySnapshot(data));
    } catch (error) {
      try { reportError(error, req, { tags: { route: '/api/admin/diamond-liability' } }); } catch (_) { /* retain the original failure */ }
      if (!res.headersSent) return res.status(503).json({ error: 'Financial reporting is unavailable. No health verdict was produced.', code: 'snapshot_unavailable' });
      return undefined;
    }
  };
}

export default withAdminSecondFactor(createDiamondLiabilityHandler());
