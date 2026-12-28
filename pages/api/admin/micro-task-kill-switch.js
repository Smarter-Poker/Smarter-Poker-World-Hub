/**
 * GET/POST /api/admin/micro-task-kill-switch
 * Per-partner kill switch. POST hides or restores one network. History and
 * pending credits are not rewritten.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { MICRO_TASK_PROVIDERS } from '../../../src/lib/offerwall/engine/registry.mjs';
import {
  KILL_AUDIT_SELECT,
  KILL_SELECT,
  killStateFromRows,
  parseKillInput,
} from '../../../src/lib/offerwall/partnerKillSwitch.mjs';
import { clearSharedFeedCaches } from '../../../src/lib/offerwall/feedIntelligence.mjs';
import { clearOfferFeedCache } from '../../../src/lib/offerwall/feed/aggregate.mjs';

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-kill-switch'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  if (req.method === 'POST') {
    const parsed = parseKillInput(req.body && typeof req.body === 'object' ? req.body : {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const actor = req.adminSecondFactor?.userId || null;
    const { data, error } = await supabase.rpc('fn_micro_task_set_partner_kill', {
      p_provider: parsed.provider,
      p_killed: parsed.killed,
      p_reason: parsed.reason,
      p_actor: actor,
    });
    if (error) throw error;
    clearSharedFeedCaches();
    clearOfferFeedCache();
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ saved: data });
  }

  const [{ data: killRows, error: killError }, { data: auditRows, error: auditError }] = await Promise.all([
    supabase.from('micro_task_partner_kills').select(KILL_SELECT).order('provider'),
    supabase.from('micro_task_partner_kill_audit').select(KILL_AUDIT_SELECT).order('created_at', { ascending: false }).limit(100),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  if (killError) return res.status(503).json({ error: 'Kill Switch Could Not Be Read', partners: null });
  const state = killStateFromRows(killRows || []);
  return res.status(200).json({
    partners: MICRO_TASK_PROVIDERS.map((provider) => {
      const row = (killRows || []).find((item) => item.provider === provider.id) || null;
      return {
        id: provider.id,
        name: provider.name,
        killed: state.killed.has(provider.id),
        reason: row?.reason || '',
        killedAt: row?.killed_at || null,
        restoredAt: row?.restored_at || null,
      };
    }),
    audit: auditError ? null : (auditRows || []),
    auditReadable: !auditError,
  });
}

export default withAdminSecondFactor(handler);
