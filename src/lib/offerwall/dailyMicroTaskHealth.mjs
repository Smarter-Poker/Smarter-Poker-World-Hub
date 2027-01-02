/**
 * Morning Micro Task health: each live partner's postback path, feed load,
 * and the Diamond ledger. The owner is alerted only when something is wrong.
 */
import { MICRO_TASK_PROVIDERS, providerEnabled } from './engine/registry.mjs';
import { fetchProviderCatalog } from './engine/fetchCatalog.mjs';
import { loadRegisteredAdapters } from './engine/loadAdapters.mjs';
import { runLivePostbackCanary } from './postbackCanary.mjs';
import { enabledProviders } from './providers.mjs';
import { checkLedgerReadable } from './ledgerReadAlert.mjs';
import { runPostbackHealthCheck } from './runPostbackHealthCheck.mjs';
import { buildPostbackLatency } from './postbackLatency.mjs';
import { launchesThatOpened } from './launchesThatOpened.mjs';
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';
import { readAllOrNull } from './ownerOpsRead.mjs';

export const DAILY_HEALTH_SOURCE = 'worldhub.offerwall-daily-health';
export const POSTBACK_PATH_ALERT = 'OfferwallDailyPostbackPath';
export const FEED_LOAD_ALERT = 'OfferwallDailyFeedLoad';
export const LEDGER_BALANCE_ALERT = 'OfferwallDailyLedgerBalance';
export const LATENCY_ALERT = 'OfferwallCreditLatencySlow';
export const CREDITS_STOPPED_ALERT = 'OfferwallCreditsStopped';
export const LAUNCH_OPENS_NOTHING_ALERT = 'OfferwallLaunchOpensNothing';

const FIRST_PARTY = new Set(['smarter', 'smarterpoker']);

async function closeIfOpen({ source, alertname, field, value, summary, record, openIds }) {
  const ids = await openIds({ source, alertname, field, value });
  if (!ids.length) return;
  await record([{
    source,
    alertname,
    event_key: `${alertname}:${value}:resolved:${ids.join(',')}`,
    status: 'resolved',
    severity: 'info',
    payload: { [field]: value, summary, resolves_event_ids: ids },
  }]);
}

export function ledgerBalanceFromRows({ ledgerRows = [], diamondRows = [] } = {}) {
  let credited = 0;
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (row?.kind === 'credit' && row?.status === 'credited') {
      credited += Math.max(0, Math.trunc(Number(row.diamonds) || 0));
    }
    if (row?.kind === 'screenout' && row?.status === 'screened_out') {
      credited += Math.max(0, Math.trunc(Number(row.diamonds) || 0));
    }
  }
  let paid = 0;
  for (const row of Array.isArray(diamondRows) ? diamondRows : []) {
    const type = String(row?.transaction_type || '');
    if (type === 'offerwall_reward' || type === 'offerwall_screenout') {
      paid += Math.trunc(Number(row.amount) || 0);
    }
  }
  return {
    ledgerDiamonds: credited,
    walletDiamonds: paid,
    delta: paid - credited,
    balanced: credited === paid,
  };
}

export async function probePartnerFeeds({ env = process.env, fetchImpl = fetch } = {}) {
  const adapters = await loadRegisteredAdapters();
  const adapterById = new Map(adapters.map((row) => [row.provider.id, row.adapter]));
  const reports = [];
  for (const provider of MICRO_TASK_PROVIDERS) {
    if (FIRST_PARTY.has(provider.id)) continue;
    if (!providerEnabled(provider, env)) {
      reports.push({ provider: provider.id, enabled: false, ok: true, skipped: true, count: 0 });
      continue;
    }
    if (provider.wallOnly || provider.perPlayer) {
      reports.push({ provider: provider.id, enabled: true, ok: true, skipped: true, count: 0, reason: 'no_shared_catalog' });
      continue;
    }
    try {
      const adapter = adapterById.get(provider.id);
      const missing = new Set();
      const rows = await fetchProviderCatalog({
        provider, adapter, env, fetchImpl, onIncomplete: (reason) => missing.add(reason),
      });
      const count = Array.isArray(rows) ? rows.length : 0;
      reports.push({
        provider: provider.id,
        enabled: true,
        ok: count > 0,
        count,
        error: count > 0 ? null : [...missing].join(', ') || 'empty_feed',
      });
    } catch (error) {
      reports.push({
        provider: provider.id,
        enabled: true,
        ok: false,
        count: 0,
        error: error?.message || 'feed_load_failed',
      });
    }
  }
  return reports;
}

export async function recordDailyHealthAlerts(health, {
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
} = {}) {
  const firing = [];
  for (const row of health?.postbacks || []) {
    if (row.ok) continue;
    firing.push({
      source: DAILY_HEALTH_SOURCE,
      alertname: POSTBACK_PATH_ALERT,
      event_key: alertEventKey({ alert: POSTBACK_PATH_ALERT, provider: row.provider }),
      status: 'firing',
      severity: 'error',
      payload: {
        problem_key: `${POSTBACK_PATH_ALERT}:${row.provider}`,
        provider: row.provider,
        summary: `${row.provider} postback path failed the morning check.`,
      },
    });
  }
  for (const row of health?.feeds || []) {
    if (!row.enabled || row.skipped || row.ok) continue;
    firing.push({
      source: DAILY_HEALTH_SOURCE,
      alertname: FEED_LOAD_ALERT,
      event_key: alertEventKey({ alert: FEED_LOAD_ALERT, provider: row.provider }),
      status: 'firing',
      severity: 'error',
      payload: {
        problem_key: `${FEED_LOAD_ALERT}:${row.provider}`,
        provider: row.provider,
        reason: row.error || 'unknown',
        summary: `${row.provider} offer feed did not load this morning (${row.error || 'unknown'}).`,
      },
    });
  }
  if (health?.ledger && health.ledger.readable === false) {
    firing.push({
      source: DAILY_HEALTH_SOURCE,
      alertname: LEDGER_BALANCE_ALERT,
      event_key: alertEventKey({ alert: LEDGER_BALANCE_ALERT, problem: 'unreadable' }),
      status: 'firing',
      severity: 'error',
      payload: {
        problem_key: `${LEDGER_BALANCE_ALERT}:unreadable`,
        summary: 'The Diamond ledger could not be read this morning.',
      },
    });
  } else if (health?.ledger && health.ledger.balanced === false) {
    firing.push({
      source: DAILY_HEALTH_SOURCE,
      alertname: LEDGER_BALANCE_ALERT,
      event_key: alertEventKey({ alert: LEDGER_BALANCE_ALERT, problem: 'mismatch' }),
      status: 'firing',
      severity: 'error',
      payload: {
        problem_key: `${LEDGER_BALANCE_ALERT}:mismatch`,
        ledgerDiamonds: health.ledger.ledgerDiamonds,
        walletDiamonds: health.ledger.walletDiamonds,
        summary: `Offerwall Diamonds in the ledger (${health.ledger.ledgerDiamonds}) do not match wallet credits (${health.ledger.walletDiamonds}).`,
      },
    });
  }
  for (const row of health?.latency?.byProvider || []) {
    if (row.status === 'slow') {
      firing.push({
        source: DAILY_HEALTH_SOURCE,
        alertname: LATENCY_ALERT,
        event_key: alertEventKey({ alert: LATENCY_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'warning',
        payload: {
          problem_key: `${LATENCY_ALERT}:${row.provider}`,
          provider: row.provider,
          summary: `${row.provider} credits slowed to ${row.recentMedianMinutes} minutes against a baseline of ${row.baselineMedianMinutes}.`,
        },
      });
    }
    if (row.status === 'credits_stopped') {
      firing.push({
        source: DAILY_HEALTH_SOURCE,
        alertname: CREDITS_STOPPED_ALERT,
        event_key: alertEventKey({ alert: CREDITS_STOPPED_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'error',
        payload: {
          problem_key: `${CREDITS_STOPPED_ALERT}:${row.provider}`,
          provider: row.provider,
          summary: `${row.provider} has starts in the last 24 hours and no credits, against its own recent credit pace.`,
        },
      });
    }
  }

  for (const row of health?.launches || []) {
    if (row.ok) continue;
    firing.push({
      source: DAILY_HEALTH_SOURCE,
      alertname: LAUNCH_OPENS_NOTHING_ALERT,
      event_key: alertEventKey({ alert: LAUNCH_OPENS_NOTHING_ALERT, provider: row.provider }),
      status: 'firing',
      severity: 'error',
      payload: {
        problem_key: `${LAUNCH_OPENS_NOTHING_ALERT}:${row.provider}`,
        provider: row.provider,
        summary: `${row.unopened} of ${row.launches} ${row.provider} launches by ${row.blockedPlayers} players in 24 hours opened nothing.`,
      },
    });
  }

  if (firing.length) await record(firing);

  for (const row of health?.postbacks || []) {
    if (row.ok) {
      await closeIfOpen({
        source: DAILY_HEALTH_SOURCE, alertname: POSTBACK_PATH_ALERT, field: 'provider', value: row.provider,
        summary: `${row.provider} postback path answered`, record, openIds,
      });
    }
  }
  for (const row of health?.feeds || []) {
    if (row.ok || row.skipped) {
      await closeIfOpen({
        source: DAILY_HEALTH_SOURCE, alertname: FEED_LOAD_ALERT, field: 'provider', value: row.provider,
        summary: `${row.provider} offer feed loaded`, record, openIds,
      });
    }
  }
  if (health?.ledger?.readable && health.ledger.balanced) {
    await closeIfOpen({
      source: DAILY_HEALTH_SOURCE, alertname: LEDGER_BALANCE_ALERT, field: 'problem', value: 'unreadable',
      summary: 'The Diamond ledger can be read', record, openIds,
    });
    await closeIfOpen({
      source: DAILY_HEALTH_SOURCE, alertname: LEDGER_BALANCE_ALERT, field: 'problem', value: 'mismatch',
      summary: 'Offerwall Diamonds match the wallet', record, openIds,
    });
  }
  for (const row of health?.latency?.byProvider || []) {
    if (row.status !== 'slow') {
      await closeIfOpen({
        source: DAILY_HEALTH_SOURCE, alertname: LATENCY_ALERT, field: 'provider', value: row.provider,
        summary: `${row.provider} credit latency is back within its baseline`, record, openIds,
      });
    }
    if (row.status !== 'credits_stopped') {
      await closeIfOpen({
        source: DAILY_HEALTH_SOURCE, alertname: CREDITS_STOPPED_ALERT, field: 'provider', value: row.provider,
        summary: `${row.provider} credits are arriving again`, record, openIds,
      });
    }
  }
  // A day with no launches proves nothing, so it closes nothing.
  for (const row of health?.launches || []) {
    if (!row.ok || row.unopened === row.launches) continue;
    await closeIfOpen({
      source: DAILY_HEALTH_SOURCE, alertname: LAUNCH_OPENS_NOTHING_ALERT, field: 'provider', value: row.provider,
      summary: `${row.provider} launches are opening again`, record, openIds,
    });
  }
  return { firing: firing.length };
}

export async function runDailyMicroTaskHealth(supabase, {
  env = process.env,
  fetchImpl = fetch,
  now = Date.now(),
  recordAlerts = true,
} = {}) {
  const ledgerReadable = await checkLedgerReadable(supabase);
  const [ledgerRows, diamondRows, activityRows] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select('kind,status,diamonds,provider,created_at').order('created_at').order('id')),
    readAllOrNull(() => supabase.from('diamond_transactions').select('amount,transaction_type,created_at').in('transaction_type', ['offerwall_reward', 'offerwall_screenout']).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_user_activity').select('user_id,provider,offer_id,event,diamonds,duration_seconds,created_at').order('created_at').order('id')),
  ]);

  const canary = await runLivePostbackCanary(enabledProviders(env), env);
  const postbacks = (canary?.results || []).map((row) => ({
    provider: row.id || row.provider,
    ok: row.ok === true,
    detail: row,
  }));

  const feeds = await probePartnerFeeds({ env, fetchImpl });
  const latency = activityRows === null
    ? { byProvider: [], problems: [] }
    : buildPostbackLatency({ activityRows, providers: MICRO_TASK_PROVIDERS, now });
  const launches = launchesThatOpened({ activityRows: activityRows || [], now });
  const postbackHealth = await runPostbackHealthCheck(supabase, { now, recordAlerts });

  const ledger = ledgerRows === null || diamondRows === null
    ? { readable: false, balanced: false, ledgerDiamonds: null, walletDiamonds: null, delta: null }
    : { readable: ledgerReadable !== false, ...ledgerBalanceFromRows({ ledgerRows, diamondRows }) };

  const health = {
    readAt: new Date(typeof now === 'number' ? now : Date.now()).toISOString(),
    postbacks,
    feeds,
    ledger,
    latency,
    launches,
    postbackHealth: postbackHealth.health,
    problems: [
      ...postbacks.filter((row) => !row.ok).map((row) => ({ kind: 'postback', provider: row.provider })),
      ...feeds.filter((row) => row.enabled && !row.skipped && !row.ok).map((row) => ({ kind: 'feed', provider: row.provider })),
      ...launches.filter((row) => !row.ok).map((row) => ({ kind: 'launch', provider: row.provider })),
      ...(ledger.readable && ledger.balanced ? [] : [{ kind: 'ledger' }]),
      ...(latency.problems || []).map((row) => ({ kind: 'latency', provider: row.provider, status: row.status })),
    ],
  };

  if (recordAlerts) await recordDailyHealthAlerts(health);
  return { ok: health.problems.length === 0, health };
}
