// RECURRENCE ESCALATION ROLLUP (2026-12-26).
//
// Tracks `recurrence_count_7d` (unverified self-recoveries in the last 7 days
// per alert type) so chronic flapping cannot hide behind "recovered on its own."
// Any alert type with >= 3 unverified self-recoveries in 7 days is escalated
// into Needs Your Attention as a critical item.

export const RECURRENCE_WINDOW_DAYS = 7;
export const RECURRENCE_ESCALATION_THRESHOLD = 3;
const DAY_MS = 86_400_000;
const CLOSED_STATUSES = new Set(['verified_fixed', 'historical', 'test', 'informational']);
const MIRROR_PREFIX_RE = /^(?:drift_incident:|financial_alerts:)+/;

function isDrillRow(row) {
  return row?.payload?.drill === true || row?.payload?.drill === 'true';
}

function parseTs(value) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function isLiveVerifiedRecoveryTwin(twin) {
  const vr = twin?.payload?.verified_recovery;
  return Boolean(
    vr
    && vr.health_verified === true
    && vr.health_commit_match === true
    && vr.health_status === 'ok'
    && typeof vr.commit_sha === 'string'
    && /^[0-9a-f]{7,40}$/i.test(vr.commit_sha.trim()),
  );
}

/**
 * Pure rollup over `operational_alert_events` rows from the last `windowDays`.
 *
 * Counts distinct unverified self-recoveries per alert type:
 * - An alert with `investigation_status` in `['verified_fixed', 'historical']`
 *   is NEVER counted.
 * - A `:resolved` twin carrying a valid live-verified deploy recovery proof
 *   (`payload.verified_recovery.health_verified === true`) is NEVER counted.
 * - Either a firing alert that has a matching unverified `:resolved` twin, or a
 *   standalone unverified `status === 'resolved'` event (without a verified
 *   parent), counts once per distinct incident key (`event_key` base).
 *
 * @returns {{ window_days: number, threshold: number, by_alert_type: Array, escalated: Array }}
 */
export function computeAlertRecurrenceRollup(
  rows = [],
  { nowMs = Date.now(), windowDays = RECURRENCE_WINDOW_DAYS, threshold = RECURRENCE_ESCALATION_THRESHOLD } = {},
) {
  const cutoffMs = nowMs - Math.max(1, windowDays) * DAY_MS;
  const recent = (Array.isArray(rows) ? rows : []).filter((r) => {
    if (!r || typeof r !== 'object') return false;
    const ts = parseTs(r.last_received_at) ?? parseTs(r.received_at);
    return ts !== null && ts >= cutoffMs && ts <= nowMs + DAY_MS;
  });

  // Index firing parents by (source, event_key) so resolved twins inherit their
  // parent's investigation_status and do not double-count.
  const parentsByKey = new Map();
  for (const r of recent) {
    if (r.status === 'firing' && r.event_key) {
      parentsByKey.set(`${r.source || ''}\0${r.event_key}`, r);
    }
  }

  // Group distinct unverified self-recovered incidents by alert type.
  const incidentsByType = new Map();

  for (const r of recent) {
    if (r.status !== 'resolved') continue;
    if (CLOSED_STATUSES.has(String(r.investigation_status || ''))) continue;
    if (isDrillRow(r)) continue;
    if (isLiveVerifiedRecoveryTwin(r)) continue;

    const alertType = String(r.alertname || r.alert_type || '').trim();
    if (!alertType) continue;

    const rawKey = String(r.event_key || '').trim();
    const resolvesKey = String(r.payload?.resolves || '').trim()
      || (rawKey.endsWith(':resolved') ? rawKey.slice(0, -':resolved'.length) : rawKey);
    const parent = resolvesKey ? parentsByKey.get(`${r.source || ''}\0${resolvesKey}`) : null;
    if (parent && (CLOSED_STATUSES.has(String(parent.investigation_status || '')) || isDrillRow(parent))) continue;

    const incidentKey = resolvesKey || `id:${r.id}`;
    if (!incidentsByType.has(alertType)) {
      incidentsByType.set(alertType, {
        alertname: alertType,
        alert_type: alertType,
        keys: new Set(),
        latest_at: null,
      });
    }
    const bucket = incidentsByType.get(alertType);
    bucket.keys.add(incidentKey);
    const ts = r.last_received_at || r.received_at || null;
    if (ts && (!bucket.latest_at || ts > bucket.latest_at)) bucket.latest_at = ts;
  }

  // A financial_alerts: or drift_incident: row is a mirror of an alert already
  // counted under its canonical base name (matching fn_sp_digest_attention).
  // Preserve standalone mirrors if no base row exists so nothing is dropped.
  const byAlertType = [...incidentsByType.values()]
    .filter((b) => {
      if (!MIRROR_PREFIX_RE.test(b.alertname)) return true;
      const base = b.alertname.replace(MIRROR_PREFIX_RE, '');
      return !base || !incidentsByType.has(base);
    })
    .map((b) => ({
      alertname: b.alertname,
      alert_type: b.alert_type,
      recurrence_count_7d: b.keys.size,
      escalated: b.keys.size >= threshold,
      latest_at: b.latest_at,
    }))
    .sort((a, b) => b.recurrence_count_7d - a.recurrence_count_7d || a.alertname.localeCompare(b.alertname));

  return {
    window_days: windowDays,
    threshold,
    by_alert_type: byAlertType,
    escalated: byAlertType.filter((entry) => entry.escalated),
  };
}

/**
 * Read-only loader for the 7-day alert recurrence rollup. Never throws.
 */
export async function loadAlertRecurrenceRollup(
  sb,
  day,
  { nowMs, windowDays = RECURRENCE_WINDOW_DAYS, threshold = RECURRENCE_ESCALATION_THRESHOLD } = {},
) {
  if (!sb || typeof sb.from !== 'function') return null;
  const anchorMs = Number.isFinite(nowMs)
    ? nowMs
    : (day ? (Date.parse(`${day}T23:59:59.999Z`) || Date.now()) : Date.now());
  const cutoffIso = new Date(anchorMs - Math.max(1, windowDays) * DAY_MS).toISOString();
  try {
    const { data, error } = await sb
      .from('operational_alert_events')
      .select('id, source, alertname, event_key, status, investigation_status, payload, received_at, last_received_at')
      .gte('received_at', cutoffIso)
      .limit(2000);
    if (error || !Array.isArray(data)) return null;
    return computeAlertRecurrenceRollup(data, { nowMs: anchorMs, windowDays, threshold });
  } catch {
    return null;
  }
}

/**
 * Attach the recurrence rollup to `digest`, annotate matching `fixes` entries
 * with `recurrence_count_7d`, and escalate any alert type with
 * `recurrence_count_7d >= threshold` into Needs Your Attention as critical.
 */
export function applyAlertRecurrenceEscalation(digest, rollup, pushAttention) {
  if (!digest || !rollup || typeof rollup !== 'object') return;
  const byType = Array.isArray(rollup.by_alert_type) ? rollup.by_alert_type : [];
  if (!byType.length) return;

  digest.alert_recurrence_7d = rollup;

  const countByName = new Map(byType.map((entry) => [entry.alertname, entry.recurrence_count_7d]));
  for (const item of Array.isArray(digest.attention) ? digest.attention : []) {
    if (!Array.isArray(item?.fixes)) continue;
    for (const fix of item.fixes) {
      const count = countByName.get(fix?.alertname);
      if (Number.isFinite(count) && count > 0) {
        fix.recurrence_count_7d = count;
      }
    }
  }

  const escalated = Array.isArray(rollup.escalated) ? rollup.escalated : [];
  if (!escalated.length || typeof pushAttention !== 'function') return;

  const summary = escalated
    .slice(0, 4)
    .map((e) => `${e.alertname} (${e.recurrence_count_7d}x in ${rollup.window_days || RECURRENCE_WINDOW_DAYS}d)`)
    .join(', ');
  const more = escalated.length > 4 ? ` and ${escalated.length - 4} more` : '';

  pushAttention(digest, {
    rule: 'chronic_alert_recurrence',
    severity: 'critical',
    status: 'not_picked_up',
    title: `${escalated.length} alert type${escalated.length === 1 ? '' : 's'} recurred ${rollup.threshold || RECURRENCE_ESCALATION_THRESHOLD}+ times in ${rollup.window_days || RECURRENCE_WINDOW_DAYS} days without a verified fix: ${summary}${more}`,
    detail: {
      window_days: rollup.window_days || RECURRENCE_WINDOW_DAYS,
      threshold: rollup.threshold || RECURRENCE_ESCALATION_THRESHOLD,
      escalated,
    },
    dispatch: false,
  });
}
