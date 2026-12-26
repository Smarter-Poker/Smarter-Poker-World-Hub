/**
 * GET /api/admin/micro-task-health
 * Provider health, last sync, catalog counts, and what each partner paid us
 * against the Diamonds given, for operators.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { MICRO_TASK_PROVIDERS, providerEnabled } from '../../../src/lib/offerwall/engine/registry.mjs';
import { PNL_LEDGER_STATUSES, buildMicroTaskPnlScorecard } from '../../../src/lib/offerwall/engine/pnlScorecard.mjs';
import { detectPartnerAnomalies } from '../../../src/lib/offerwall/engine/sync.mjs';
import { buildPartnerLeaderboard, consolationMarginFlag } from '../../../src/lib/offerwall/feedIntelligence.mjs';

export { buildMicroTaskPnlScorecard };

async function safeSelect(promise) {
  try {
    const res = await promise;
    return !res?.error && Array.isArray(res?.data) ? res.data : [];
  } catch {
    return [];
  }
}

// null means the read was refused. A P&L of zeros is a claim, not an unknown.
async function selectOrNull(promise) {
  try {
    const res = await promise;
    return !res?.error && Array.isArray(res?.data) ? res.data : null;
  } catch {
    return null;
  }
}

/**
 * Every row, page after page until one is empty. One request stops at the
 * database's own row limit without saying so, and a cut list adds up wrong.
 */
async function readAllOrNull(query) {
  const rows = [];
  for (;;) {
    const page = await selectOrNull(query().range(rows.length, rows.length + 999));
    if (page === null || rows.length > 200_000) return null;
    if (page.length === 0) return rows;
    rows.push(...page);
  }
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-health'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const [providers, logs, offerRows, ledgerRows, surveyRows, referralChipRows, missingClaims, activityRows, resolvedClaims] = await Promise.all([
    safeSelect(supabase.from('micro_task_providers').select('*').order('id')),
    safeSelect(supabase.from('micro_task_sync_log').select('*').order('started_at', { ascending: false }).limit(10)),
    safeSelect(supabase.from('micro_task_offers').select('id,provider,status,featured,payout_diamonds,hidden_reason')),
    readAllOrNull(() => supabase
      .from('offerwall_ledger')
      .select('provider,transaction_id,reference_id,kind,status,payout_usd,diamonds,unrecovered_diamonds,awarded_consolation:raw_payload->>awardedConsolation,created_at')
      // in-list: bounded the seven ledger statuses named in pnlScorecard.mjs
      .in('status', PNL_LEDGER_STATUSES)
      .order('created_at')
      .order('id')),
    readAllOrNull(() => supabase.from('player_profile_survey').select('status,completed_at,rewarded_at').order('user_id')),
    readAllOrNull(() => supabase.from('player_survey_referral_chip_awards').select('chips').order('referee_id')),
    safeSelect(
      supabase
        .from('offerwall_user_activity')
        .select('id,user_id,provider,offer_id,title,category,diamonds,created_at')
        .eq('event', 'missing_claim')
        .order('created_at', { ascending: false })
        .limit(100),
    ),
    safeSelect(
      supabase
        .from('offerwall_user_activity')
        .select('provider,event,diamonds')
        .in('event', ['start', 'click', 'credit', 'completion', 'screened_out'])
        .limit(10000),
    ),
    safeSelect(
      supabase
        .from('offerwall_user_activity')
        .select('user_id,provider,offer_id,transaction_id')
        .in('event', ['payout', 'screened_out'])
        .like('transaction_id', 'claim_resolved:%')
        .limit(1000),
    ),
  ]);
  const resolvedKeys = new Set(resolvedClaims.map((row) => `${row.user_id}:${row.provider}:${row.offer_id}`));
  const openClaims = missingClaims.filter((row) => !resolvedKeys.has(`${row.user_id}:${row.provider}:${row.offer_id}`));
  const leaderboard = buildPartnerLeaderboard(activityRows);
  const marginGuardrail = consolationMarginFlag({
    consolationDiamonds: leaderboard.reduce((sum, row) => sum + row.consolationDiamonds, 0),
    creditedDiamonds: leaderboard.reduce((sum, row) => sum + row.creditedDiamonds, 0),
  });

  const registry = MICRO_TASK_PROVIDERS.map((provider) => {
    const live = providers.find((row) => row.id === provider.id) || null;
    return {
      id: provider.id,
      name: provider.name,
      adapter: provider.adapter,
      credentialEnv: provider.credentialEnv,
      postbackSecretEnv: provider.postbackSecretEnv,
      currencyRate: provider.currencyRate,
      enabled: providerEnabled(provider, process.env),
      health: live?.health || (providerEnabled(provider, process.env) ? 'unknown' : 'disabled'),
      lastSyncAt: live?.last_sync_at || null,
      lastError: live?.last_error || null,
      lastRawCount: live?.last_raw_count ?? 0,
      lastGatedCount: live?.last_gated_count ?? 0,
      keptLastGood: Boolean(live?.kept_last_good),
    };
  });

  const counts = {
    total: offerRows.length,
    featured: offerRows.filter((row) => row.featured || row.status === 'featured').length,
    probation: offerRows.filter((row) => row.status === 'probation').length,
    hidden: offerRows.filter((row) => row.status === 'hidden').length,
    frameBlocked: offerRows.filter((row) => row.hidden_reason === 'x_frame_blocked').length,
    expired: offerRows.filter((row) => row.status === 'expired').length,
    live: offerRows.filter((row) => row.status === 'live' || row.status === 'featured').length,
  };

  const anomalies = detectPartnerAnomalies({
    providers: registry,
    recentSyncs: logs,
    ledgerRows,
  });
  const providersWithAnomalies = registry.map((row) => ({
    ...row,
    anomalies: anomalies.filter((item) => item.provider === row.id),
  }));

  const pnl = ledgerRows === null ? null : buildMicroTaskPnlScorecard({
    ledgerRows,
    surveyRows,
    referralChipRows,
    env: process.env,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    providers: providersWithAnomalies,
    anomalies,
    missingClaims: openClaims,
    leaderboard,
    marginGuardrail,
    counts,
    pnl,
    lastSync: logs[0] || null,
    recentSyncs: logs,
    currencyLabel: 'Diamonds',
  });
}

export default withAdminSecondFactor(handler);
