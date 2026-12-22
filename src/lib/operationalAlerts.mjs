import { createHash, timingSafeEqual } from 'node:crypto';

export const ALERT_TASK_ID = '01a09b86-5ba8-7290-8657-1041f13dd3ca';
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!object(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
}
export function alertEventKey(value) {
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}
// One shared secret against one presented value, in constant time. For a value
// that does not arrive in a header authorizedAlert can read by name (a body
// field, a header already read into a variable). Anything that is not a
// non-empty string refuses, and so does an unset or empty secret.
export function secretMatches(supplied, expected) {
  if (typeof supplied !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(expected.trim());
  const b = Buffer.from(supplied.trim());
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
export function authorizedAlert(req, expected, header = 'authorization') {
  const supplied = header === 'authorization'
    ? String(req.headers?.authorization || req.headers?.Authorization || '').replace(/^Bearer\s+/i, '')
    : String(req.headers?.[header] || '');
  const a = Buffer.from(String(expected || '').trim());
  const b = Buffer.from(supplied.trim());
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
// One row per alert episode. Alertmanager identifies an alert by its label set
// and an episode of it by startsAt; a repeat delivery of a still-firing alert
// carries the same pair. Annotations are evidence, not identity: a rule whose
// summary prints a live value ("silent for 20.47k minutes") changes them on
// every repeat, and hashing them made OpenClawFleetLongSilence open a new row
// every four hours (57 rows for one episode that started 2026-09-17 19:01 UTC).
// The destination task id is stored beside the evidence, never inside the hash.
export function alertmanagerEpisodeKey({ alert, receiver = null, externalURL = null }) {
  return alertEventKey({
    alert: { labels: alert.labels, startsAt: alert.startsAt ?? null, status: alert.status },
    receiver, externalURL,
  });
}
export function alertmanagerEvents(payload, source = 'alertmanager') {
  if (!object(payload) || !Array.isArray(payload.alerts) || payload.alerts.length > 200) {
    throw new TypeError('Expected at most 200 Alertmanager alerts');
  }
  if (payload.truncatedAlerts > 0) throw new TypeError('Truncated alerts must be replayed in full');
  return payload.alerts.map((alert) => {
    if (!object(alert) || !object(alert.labels) || typeof alert.labels.alertname !== 'string'
        || !alert.labels.alertname.trim() || !['firing', 'resolved'].includes(alert.status)) {
      throw new TypeError('Malformed alert');
    }
    // Preserve every label, annotation and timestamp. Do not truncate evidence
    // to the old SMS character limit or combine unrelated alerts into one row.
    const evidence = { alert, receiver: payload.receiver || null, externalURL: payload.externalURL || null };
    return { source, event_key: alertmanagerEpisodeKey(evidence), alertname: alert.labels.alertname,
      status: alert.status, severity: alert.labels.severity || 'unknown',
      payload: withDestination(evidence) };
  });
}
// Every row this writer records names the production-alerts fleet. Rows without
// payload.target_task_id were indistinguishable from mis-routed ones (A2 board,
// 2026-09-20: 13/13 alertmanager arrivals carried none), so the writer fills it
// in for any caller that names no destination (absent, null or blank). A caller
// that names any other destination is refused, never re-addressed: the owner's
// routing rule has one destination, the fleet triages by this field, and the
// hourly addressing check counts such a row as unaddressed. The writer used to
// keep it, which recorded exactly that row. scripts/operational_alerts.py
// applies this rule to the Python senders; smarter-poker-workers refuses
// another destination too.
export class AlertDestinationError extends TypeError {
  constructor() {
    super('payload.target_task_id names a task other than the production-alerts fleet');
    this.name = 'AlertDestinationError';
  }
}
export function withDestination(payload) {
  if (!object(payload)) return payload;
  const requested = payload.target_task_id;
  if (requested === undefined || requested === null || (typeof requested === 'string' && !requested.trim())) {
    return { ...payload, target_task_id: ALERT_TASK_ID };
  }
  if (requested === ALERT_TASK_ID) return payload;
  throw new AlertDestinationError();
}
// Ids of still-open firing rows of one writer whose payload[field] equals value.
// Recovery evidence is only worth an inbox row when it answers one of these;
// otherwise every healthy deploy would enter the inbox as a new incident.
// Throws on any lookup failure so callers keep the delivery retryable.
export async function openFiringAlertIds({ source, alertname, field, value }) {
  if (![source, alertname, field, value].every((v) => typeof v === 'string' && v.trim())
      || !/^[A-Za-z0-9_]+$/.test(field)) {
    throw new TypeError('source, alertname, payload field and value are required');
  }
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) throw new Error('Operational inbox is not configured');
  const query = new URLSearchParams({ select: 'id', source: `eq.${source}`, alertname: `eq.${alertname}`,
    status: 'eq.firing', investigation_status: 'in.(new,investigating)',
    [`payload->>${field}`]: `eq.${value}`, limit: '50' });
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/operational_alert_events?${query}`, {
    method: 'GET', headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Operational inbox lookup refused (${response.status})`);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.some((row) => !Number.isSafeInteger(row?.id) || row.id <= 0)) {
    throw new Error('Operational inbox lookup returned an invalid result');
  }
  return rows.map((row) => row.id);
}

export async function openFiringAlertIdsBySource({ source, alertname }) {
  if (![source, alertname].every((v) => typeof v === 'string' && v.trim())) {
    throw new TypeError('source and alertname are required');
  }
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) throw new Error('Operational inbox is not configured');
  const query = new URLSearchParams({
    select: 'id',
    source: `eq.${source}`,
    alertname: `eq.${alertname}`,
    status: 'eq.firing',
    investigation_status: 'in.(new,investigating)',
    limit: '50',
  });
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/operational_alert_events?${query}`, {
    method: 'GET', headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Operational inbox lookup refused (${response.status})`);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.some((row) => !Number.isSafeInteger(row?.id) || row.id <= 0)) {
    throw new Error('Operational inbox lookup returned an invalid result');
  }
  return rows.map((row) => row.id);
}
const RETRYABLE_INBOX_STATUSES = new Set([429, 502, 503, 504]);
const DEFAULT_RECORD_RETRY_DELAYS_MS = Object.freeze([350, 900]);
const RECORD_TOTAL_BUDGET_MS = 7500;
const RECORD_ATTEMPT_TIMEOUT_MS = 4000;

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export async function recordOperationalAlerts(rawEvents, options = {}) {
  if (!rawEvents.length) return [];
  const events = rawEvents.map((event) => (object(event) ? { ...event, payload: withDestination(event.payload) } : event));
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) throw new Error('Operational inbox is not configured');

  // fn_record_operational_alerts is idempotent by (source, event_key).
  // Absorb brief PostgREST/Postgres blips (e.g. connection-pool rollover or
  // restart edge) inside one bounded budget well under Alertmanager's webhook
  // timeout while keeping persistent outages and 4xx refusals fail-closed.
  const retryDelays = Array.isArray(options.retryDelaysMs) ? options.retryDelaysMs : DEFAULT_RECORD_RETRY_DELAYS_MS;
  const maxAttempts = 1 + retryDelays.length;
  const endpoint = `${url.replace(/\/$/, '')}/rest/v1/rpc/fn_record_operational_alerts`;
  const payloadBody = JSON.stringify({ p_events: events });
  const deadline = Date.now() + RECORD_TOTAL_BUDGET_MS;

  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const remainingMs = deadline - Date.now();
    if (attempt > 0 && remainingMs <= 0) break;
    const attemptTimeoutMs = Math.max(500, Math.min(RECORD_ATTEMPT_TIMEOUT_MS, remainingMs));

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: payloadBody,
        signal: AbortSignal.timeout(attemptTimeoutMs),
      });
    } catch (err) {
      lastError = err;
      const delay = retryDelays[attempt];
      if (attempt + 1 < maxAttempts && deadline - Date.now() > delay) {
        await sleepMs(delay);
        continue;
      }
      throw err;
    }

    if (!response.ok) {
      const err = new Error(`Operational inbox refused delivery (${response.status})`);
      lastError = err;
      const delay = retryDelays[attempt];
      if (RETRYABLE_INBOX_STATUSES.has(response.status) && attempt + 1 < maxAttempts && deadline - Date.now() > delay) {
        await sleepMs(delay);
        continue;
      }
      throw err;
    }

    const ids = await response.json();
    if (!Array.isArray(ids) || ids.length !== events.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      throw new Error('Operational inbox returned an invalid receipt');
    }
    return ids;
  }
  throw lastError || new Error('Operational inbox delivery failed');
}
