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
const RESOLVED_BY_ID_KEY_RE = /^(.+):resolved:(\d+)$/;
const UUID_PREFIX_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?::|$)/i;
const UUID_EXACT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIFT_CORRECTION_PROOF_RE = /(?:https?:\/\/github\.com\/[^\s]+|#[0-9]{2,6}\b|\bpr[\s#-]*[0-9]{2,6}\b|\bmigration[s]?[\s:/_-]*202[0-9]{11}\b|\b202[0-9]{11}_[a-z0-9_]+\b|\bcommit[\s:]*[0-9a-f]{7,40}\b|\bsha[\s:=]*[0-9a-f]{7,40}\b)/i;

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

function extractDriftIncidentUuid(row) {
  if (!row || typeof row !== 'object') return null;
  const source = String(row.source || '').trim();
  const alertname = String(row.alertname || row.alert_type || '').trim();
  const isDriftSource = (
    source === 'owner-operational-notifications'
    || source === 'drift-incidents-backfill'
    || source === 'drift-incidents-updates'
    || source === 'drift-incident-events-backfill'
    || alertname.startsWith('drift_incident:')
  );
  if (!isDriftSource) return null;
  const candidates = [
    row.payload?.incident_id,
    row.payload?.drift_incident_id,
    row.payload?.original_incident?.id,
    row.payload?.original_event?.incident_id,
    String(row.event_key || '').split(':')[0],
  ];
  for (const cand of candidates) {
    const str = String(cand || '').trim().toLowerCase();
    if (UUID_EXACT_RE.test(str)) return str;
  }
  return null;
}

export function isVerifiedDriftIncidentRecord(inc) {
  if (!inc || typeof inc !== 'object') return false;
  if (String(inc.status || '') !== 'resolved') return false;
  if (String(inc.closure_basis || '') === 'aged_out_unverified') return false;
  const rootCause = String(inc.root_cause || '').trim();
  const resolution = String(inc.resolution || '').trim();
  const correctionRef = String(inc.correction_ref || '').trim();
  return (
    rootCause.length >= 40
    && resolution.length > 0
    && DRIFT_CORRECTION_PROOF_RE.test(correctionRef)
  );
}

function isRowClosedOrVerified(row, verifiedDriftSet) {
  if (!row || typeof row !== 'object') return false;
  if (CLOSED_STATUSES.has(String(row.investigation_status || ''))) return true;
  if (isDrillRow(row)) return true;
  if (isLiveVerifiedRecoveryTwin(row)) return true;
  if (row.payload?.root_cause_verified === true || row.payload?.root_cause_verified === 'true') return true;
  if (verifiedDriftSet && verifiedDriftSet.size > 0) {
    const driftUuid = extractDriftIncidentUuid(row);
    if (driftUuid && verifiedDriftSet.has(driftUuid)) return true;
  }
  return false;
}

function isResolutionTwinRow(row) {
  const rawKey = String(row?.event_key || '').trim();
  if (rawKey.endsWith(':resolved') || RESOLVED_BY_ID_KEY_RE.test(rawKey)) return true;
  if (Array.isArray(row?.payload?.resolves_event_ids) && row.payload.resolves_event_ids.length > 0) return true;
  if (typeof row?.payload?.resolves === 'string' && row.payload.resolves.trim()) return true;
  return false;
}

function collectReferencedParentIds(rows) {
  const presentIds = new Set();
  const referencedIds = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r !== 'object') continue;
    if (r.id !== undefined && r.id !== null) presentIds.add(String(r.id));
    const rawKey = String(r.event_key || '').trim();
    const idMatch = RESOLVED_BY_ID_KEY_RE.exec(rawKey);
    if (idMatch) referencedIds.add(idMatch[2]);
    if (Array.isArray(r.payload?.resolves_event_ids)) {
      for (const pid of r.payload.resolves_event_ids) {
        if (pid !== undefined && pid !== null && String(pid).trim()) {
          referencedIds.add(String(pid).trim());
        }
      }
    }
  }
  return [...referencedIds].filter((id) => !presentIds.has(id));
}

/**
 * Pure rollup over `operational_alert_events` rows from the last `windowDays`.
 *
 * Counts distinct unverified self-recoveries per alert type:
 * - An alert with `investigation_status` in `['verified_fixed', 'historical', 'test', 'informational']`
 *   (or whose linked parent carries one of those statuses) is NEVER counted.
 * - A `:resolved` / `:resolved:<parent_id>` / `resolves_event_ids` / `resolved_by_twin`
 *   / `engine-alerts-backfill` resolution twin inherits its parent's closure state
 *   and canonical incident key so resolved parents and twins never double-count.
 * - A `:resolved` twin carrying a valid live-verified deploy recovery proof
 *   (`payload.verified_recovery.health_verified === true`) or verified `ca_drift_incidents`
 *   proof is NEVER counted.
 *
 * @returns {{ window_days: number, threshold: number, by_alert_type: Array, escalated: Array }}
 */
export function computeAlertRecurrenceRollup(
  rows = [],
  {
    nowMs = Date.now(),
    windowDays = RECURRENCE_WINDOW_DAYS,
    threshold = RECURRENCE_ESCALATION_THRESHOLD,
    parentRows = [],
    verifiedDriftIds = null,
  } = {},
) {
  const cutoffMs = nowMs - Math.max(1, windowDays) * DAY_MS;
  const verifiedDriftSet = verifiedDriftIds
    ? new Set([...verifiedDriftIds].map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))
    : null;
  const safeRows = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === 'object');
  const recent = safeRows.filter((r) => {
    const ts = parseTs(r.last_received_at) ?? parseTs(r.received_at);
    return ts !== null && ts >= cutoffMs && ts <= nowMs + DAY_MS;
  });

  const allKnownRows = [];
  const seenRowIds = new Set();
  for (const r of [...safeRows, ...(Array.isArray(parentRows) ? parentRows : [])]) {
    if (!r || typeof r !== 'object') continue;
    const idKey = r.id !== undefined && r.id !== null ? String(r.id) : null;
    if (idKey) {
      if (seenRowIds.has(idKey)) continue;
      seenRowIds.add(idKey);
    }
    allKnownRows.push(r);
  }

  // Index parents regardless of whether `recordOperationalAlerts` has already
  // flipped the parent's own `status` from `'firing'` to `'resolved'`.
  const rowsById = new Map();
  const parentsByKey = new Map();
  const parentsByResolvedTwinId = new Map();
  const financialBackfillByUuid = new Map();
  const engineBackfillParents = [];

  for (const r of allKnownRows) {
    if (r.id !== undefined && r.id !== null) {
      rowsById.set(String(r.id), r);
    }
    const rawKey = String(r.event_key || '').trim();
    if (rawKey && !isResolutionTwinRow(r)) {
      const compositeKey = `${r.source || ''}\0${rawKey}`;
      const existing = parentsByKey.get(compositeKey);
      // Prefer a closed/verified parent if multiple rows share (source, event_key).
      if (!existing || (!isRowClosedOrVerified(existing, verifiedDriftSet) && isRowClosedOrVerified(r, verifiedDriftSet))) {
        parentsByKey.set(compositeKey, r);
      }
    }
    for (const twinField of ['resolved_by_twin', 'resolved_by_event']) {
      const twinId = r.payload?.[twinField];
      if (twinId !== undefined && twinId !== null && String(twinId).trim()) {
        parentsByResolvedTwinId.set(String(twinId).trim(), r);
      }
    }
    if (r.source === 'financial-alerts-backfill' && UUID_EXACT_RE.test(rawKey)) {
      const alertType = String(r.alertname || r.alert_type || '').trim();
      financialBackfillByUuid.set(`${alertType}\0${rawKey.toLowerCase()}`, r);
    }
    if (
      r.source === 'engine-alerts-backfill'
      && !r.payload?.original_event?.labels?.resolution
      && r.payload?.resolved_at
    ) {
      engineBackfillParents.push(r);
    }
  }

  // Group distinct unverified self-recovered incidents by alert type.
  const incidentsByType = new Map();

  for (const r of recent) {
    if (r.status !== 'resolved') continue;
    if (isRowClosedOrVerified(r, verifiedDriftSet)) continue;

    const alertType = String(r.alertname || r.alert_type || '').trim();
    if (!alertType) continue;

    const rawKey = String(r.event_key || '').trim();
    const linkedParents = [];
    const addParent = (p) => {
      if (p && p !== r && !linkedParents.includes(p)) linkedParents.push(p);
    };

    if (Array.isArray(r.payload?.resolves_event_ids)) {
      for (const pid of r.payload.resolves_event_ids) {
        addParent(rowsById.get(String(pid)));
      }
    }
    const resolvedByIdMatch = RESOLVED_BY_ID_KEY_RE.exec(rawKey);
    if (resolvedByIdMatch) {
      addParent(rowsById.get(resolvedByIdMatch[2]));
    }
    if (r.id !== undefined && r.id !== null) {
      addParent(parentsByResolvedTwinId.get(String(r.id)));
    }

    const explicitResolves = String(r.payload?.resolves || '').trim();
    const suffixResolves = rawKey.endsWith(':resolved') ? rawKey.slice(0, -':resolved'.length) : '';
    const resolvesKey = explicitResolves || suffixResolves;
    if (resolvesKey) {
      addParent(parentsByKey.get(`${r.source || ''}\0${resolvesKey}`));
    }

    const uuidPrefixMatch = UUID_PREFIX_RE.exec(rawKey);
    if (r.source === 'financial-alerts-updates' && uuidPrefixMatch) {
      addParent(financialBackfillByUuid.get(`${alertType}\0${uuidPrefixMatch[1].toLowerCase()}`));
    }

    if (r.source === 'engine-alerts-backfill' && r.payload?.original_event?.labels?.resolution) {
      const jobName = String(r.payload?.original_event?.labels?.job_name || '').trim();
      const rowTs = parseTs(r.received_at) ?? parseTs(r.last_received_at);
      if (rowTs !== null) {
        for (const cand of engineBackfillParents) {
          const candAlert = String(cand.alertname || cand.alert_type || '').trim();
          const candJob = String(cand.payload?.original_event?.labels?.job_name || '').trim();
          const candResolvedTs = parseTs(cand.payload?.resolved_at);
          if (
            candAlert === alertType
            && candJob === jobName
            && candResolvedTs !== null
            && Math.abs(candResolvedTs - rowTs) <= 2_000
          ) {
            addParent(cand);
          }
        }
      }
    }

    // Note: `financial-alerts-updates` rows (`snapshot_kind = 'update_new'`) are
    // inserted automatically with `investigation_status = 'informational'`, so
    // only parent -> twin closure propagates (never update_new -> backfill).
    if (linkedParents.length > 0 && linkedParents.every((p) => isRowClosedOrVerified(p, verifiedDriftSet))) {
      continue;
    }

    let incidentKey;
    if (linkedParents.length === 1) {
      const p = linkedParents[0];
      incidentKey = String(p.event_key || '').trim() || `id:${p.id}`;
    } else if (resolvedByIdMatch) {
      incidentKey = `parent-id:${resolvedByIdMatch[2]}`;
    } else if ((r.source === 'financial-alerts-updates' || r.source === 'financial-alerts-backfill') && uuidPrefixMatch) {
      incidentKey = uuidPrefixMatch[1].toLowerCase();
    } else {
      incidentKey = resolvesKey || rawKey || `id:${r.id}`;
    }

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

    let parentRows = [];
    const missingParentIds = collectReferencedParentIds(data);
    if (missingParentIds.length > 0) {
      try {
        const parentRes = await sb
          .from('operational_alert_events')
          .select('id, source, alertname, event_key, status, investigation_status, payload, received_at, last_received_at')
          .in('id', missingParentIds.slice(0, 200));
        if (!parentRes?.error && Array.isArray(parentRes?.data)) {
          parentRows = parentRes.data;
        }
      } catch {
        // Non-fatal: proceed with 7d window rows
      }
    }

    const driftUuids = new Set();
    for (const row of [...data, ...parentRows]) {
      const uuid = extractDriftIncidentUuid(row);
      if (uuid) driftUuids.add(uuid);
    }

    const verifiedDriftIds = new Set();
    if (driftUuids.size > 0) {
      try {
        const driftRes = await sb
          .from('ca_drift_incidents')
          .select('id, status, closure_basis, root_cause, resolution, correction_ref')
          .in('id', [...driftUuids].slice(0, 200));
        if (!driftRes?.error && Array.isArray(driftRes?.data)) {
          for (const inc of driftRes.data) {
            if (isVerifiedDriftIncidentRecord(inc) && inc.id) {
              verifiedDriftIds.add(String(inc.id).trim().toLowerCase());
            }
          }
        }
      } catch {
        // Non-fatal: fall back to operational_alert_events fields
      }
    }

    return computeAlertRecurrenceRollup(data, {
      nowMs: anchorMs,
      windowDays,
      threshold,
      parentRows,
      verifiedDriftIds,
    });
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
