import {
  authorizedAlert,
  recordOperationalAlerts,
} from '../operationalAlerts.mjs';

export const DRIFT_AUDIT_JOB_PATH = '/api/cron/training-cache-drift-audit';
export const DRIFT_AUDIT_ALERT_SOURCE = 'openclaw';
export const DRIFT_AUDIT_ALERT_NAME = 'OpenClawOperationalAlert';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_VERIFY_CLEAR_AGE_MS = 26 * 60 * 60 * 1000;

export function isHealthyAuditResult(audit) {
  if (!audit || typeof audit !== 'object') return false;
  if (audit.status !== 'healthy') return false;
  if (Array.isArray(audit.findings) && audit.findings.length > 0) return false;
  return true;
}

export function isVerifyClearRequest(req) {
  const queryMode = String(req?.query?.mode || '').trim().toLowerCase();
  const headerMode = String(
    req?.headers?.['x-audit-mode'] || req?.headers?.['X-Audit-Mode'] || '',
  ).trim().toLowerCase();
  return queryMode === 'verify-clear' || headerMode === 'verify-clear';
}

export function parseAuditRunDate(rawDate) {
  if (rawDate === undefined || rawDate === null || rawDate === '') return null;
  const trimmed = String(rawDate).trim();
  if (!ISO_DATE_RE.test(trimmed)) {
    throw new TypeError('Invalid date parameter; expected YYYY-MM-DD');
  }
  return trimmed;
}

export async function findOpenDriftAuditAlerts(supabase) {
  const { data, error } = await supabase
    .from('operational_alert_events')
    .select('id, event_key, received_at')
    .eq('source', DRIFT_AUDIT_ALERT_SOURCE)
    .eq('alertname', DRIFT_AUDIT_ALERT_NAME)
    .eq('status', 'firing')
    .in('investigation_status', ['new', 'investigating'])
    .eq('payload->>jobname', DRIFT_AUDIT_JOB_PATH)
    .order('received_at', { ascending: false })
    .limit(50);
  if (error) {
    throw new Error(`Open drift alert lookup failed: ${error.message || 'unknown error'}`);
  }
  return Array.isArray(data) ? data.filter((row) => row && row.event_key) : [];
}

export async function resolveOpenDriftAuditAlerts({
  supabase,
  audit,
  mode = 'audit',
  nowMs = Date.now(),
  findOpen = findOpenDriftAuditAlerts,
  record = recordOperationalAlerts,
}) {
  if (!isHealthyAuditResult(audit)) {
    return { checked: false, openCount: 0, resolvedAlertIds: [] };
  }
  const openRows = await findOpen(supabase);
  if (!openRows.length) {
    return { checked: true, openCount: 0, resolvedAlertIds: [] };
  }

  let eligibleRows = openRows;
  if (mode === 'verify-clear') {
    const completedRaw = audit?.completedAt ?? audit?.completed_at ?? null;
    const completedMs = completedRaw ? Date.parse(String(completedRaw)) : NaN;
    if (!Number.isFinite(completedMs)) {
      return {
        checked: true,
        openCount: openRows.length,
        resolvedAlertIds: [],
        skippedStaleCount: openRows.length,
        skippedReason: 'missing_completed_at',
      };
    }
    if (nowMs - completedMs > MAX_VERIFY_CLEAR_AGE_MS) {
      return {
        checked: true,
        openCount: openRows.length,
        resolvedAlertIds: [],
        skippedStaleCount: openRows.length,
        skippedReason: 'audit_older_than_26h',
      };
    }
    eligibleRows = openRows.filter((row) => {
      const receivedRaw = row?.received_at ?? row?.receivedAt ?? null;
      const receivedMs = receivedRaw ? Date.parse(String(receivedRaw)) : NaN;
      return Number.isFinite(receivedMs) && completedMs > receivedMs;
    });
    if (!eligibleRows.length) {
      return {
        checked: true,
        openCount: openRows.length,
        resolvedAlertIds: [],
        skippedStaleCount: openRows.length,
        skippedReason: 'audit_older_than_open_alert',
      };
    }
  }

  const runDate = audit.runDate || audit.run_date || null;
  const events = eligibleRows.map((row) => {
    const baseKey = String(row.event_key).trim();
    const resolvedKey = baseKey.endsWith(':resolved') ? baseKey : `${baseKey}:resolved`;
    return {
      source: DRIFT_AUDIT_ALERT_SOURCE,
      event_key: resolvedKey,
      alertname: DRIFT_AUDIT_ALERT_NAME,
      status: 'resolved',
      severity: 'info',
      payload: {
        jobname: DRIFT_AUDIT_JOB_PATH,
        labels: {
          job: DRIFT_AUDIT_JOB_PATH,
          jobname: DRIFT_AUDIT_JOB_PATH,
        },
        resolves: baseKey,
        resolvesAlertId: row.id ?? null,
        runDate,
        auditStatus: 'healthy',
        verificationMode: mode,
        message: `✅ RECOVERED ${DRIFT_AUDIT_JOB_PATH} - drift audit healthy (0 findings, mode=${mode}${runDate ? `, runDate=${runDate}` : ''})`,
      },
    };
  });
  const resolvedAlertIds = await record(events);
  return {
    checked: true,
    openCount: openRows.length,
    resolvedAlertIds,
    ...(eligibleRows.length < openRows.length
      ? { skippedStaleCount: openRows.length - eligibleRows.length }
      : {}),
  };
}

export async function handleTrainingCacheDriftAudit(req, res, {
  cronSecret = process.env.CRON_SECRET,
  getSupabase,
  nowMs = Date.now(),
  findOpen = findOpenDriftAuditAlerts,
  record = recordOperationalAlerts,
} = {}) {
  if (typeof res?.setHeader === 'function') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Allow', 'GET, POST');
  }
  if (!['GET', 'POST'].includes(req?.method)) {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  let runDate = null;
  try {
    runDate = parseAuditRunDate(req?.query?.date);
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }

  const verifyClear = isVerifyClearRequest(req);
  const mode = verifyClear ? 'verify-clear' : 'audit';
  const supabase = getSupabase();

  let audit = null;
  if (verifyClear) {
    let query = supabase
      .from('training_cache_audit_runs')
      .select('run_date, status, metrics, findings, run_count, started_at, completed_at')
      .order('run_date', { ascending: false })
      .limit(1);
    if (runDate) {
      query = query.eq('run_date', runDate);
    }
    const { data, error } = await query.maybeSingle();
    if (error) {
      return res.status(503).json({
        ok: false,
        mode,
        healthy: false,
        error: `Failed to read latest audit run: ${error.message || 'unknown error'}`,
      });
    }
    audit = data
      ? {
          runDate: data.run_date,
          status: data.status,
          metrics: data.metrics,
          findings: data.findings || [],
          runCount: data.run_count,
          startedAt: data.started_at,
          completedAt: data.completed_at,
        }
      : null;
  } else {
    const rpcArgs = runDate ? { p_run_date: runDate } : {};
    const { data, error } = await supabase.rpc('fn_training_cache_run_drift_audit', rpcArgs);
    if (error) {
      return res.status(503).json({
        ok: false,
        mode,
        healthy: false,
        error: `Drift audit RPC failed: ${error.message || 'unknown error'}`,
      });
    }
    audit = data;
  }

  const healthy = isHealthyAuditResult(audit);
  if (!healthy) {
    return res.status(503).json({
      ok: false,
      mode,
      healthy: false,
      audit,
      resolvedAlertIds: [],
    });
  }

  let resolution = { checked: false, openCount: 0, resolvedAlertIds: [] };
  let alertResolutionError = null;
  try {
    resolution = await resolveOpenDriftAuditAlerts({
      supabase,
      audit,
      mode,
      nowMs,
      findOpen,
      record,
    });
  } catch (err) {
    alertResolutionError = String(err?.message || err).slice(0, 200);
  }

  return res.status(200).json({
    ok: true,
    mode,
    healthy: true,
    audit,
    openFiringAlertsFound: resolution.openCount,
    resolvedAlertIds: resolution.resolvedAlertIds,
    ...(resolution.skippedStaleCount ? { skippedStaleCount: resolution.skippedStaleCount } : {}),
    ...(resolution.skippedReason ? { skippedReason: resolution.skippedReason } : {}),
    ...(alertResolutionError ? { alertResolutionError } : {}),
  });
}
