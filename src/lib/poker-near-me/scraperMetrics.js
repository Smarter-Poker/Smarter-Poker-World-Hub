const KNOWN_RUN_STATUSES = new Set([
  'success',
  'valid_empty',
  'progress',
  'maintenance',
  'partial',
  'failed',
  'legacy',
]);

const HEALTHY_RUN_STATUSES = new Set([
  'success',
  'valid_empty',
  'progress',
  'maintenance',
]);

const PRIMARY_REASON_LABELS = Object.freeze({
  all_attempted_rows_persisted: 'All Attempted Rows Persisted',
  sweep_checkpoint_advanced_without_catalog_rows: 'Sweep Checkpoint Advanced Without Catalog Rows',
  completed_sweep_cleanup_confirmed: 'Completed Sweep Cleanup Confirmed',
  all_attempted_venues_modeled: 'All Attempted Venues Modeled',
  observed_data_covers_all_modeled_venues: 'Observed Data Covers All Modeled Venues',
});

function formatReasonWords(segment) {
  const clean = String(segment || '').trim();
  if (!clean) return null;
  const key = clean.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(PRIMARY_REASON_LABELS, key)) {
    return PRIMARY_REASON_LABELS[key];
  }
  return clean
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase());
}

/**
 * Parse structured semicolon-delimited collector `status_reason` strings into
 * human-readable Title-Cased coverage/sweep badges and numeric counters.
 */
export function parseScraperStatusReason(statusReason) {
  const empty = {
    primaryReason: null,
    quarantinedSlugs: 0,
    refusedSlugs: 0,
    unresolvedRooms: 0,
    fullSweepOverdueHours: 0,
    thirdPartyErrors: 0,
    ownFaults: 0,
    badges: [],
    hasCoverageNotes: false,
  };
  if (typeof statusReason !== 'string' || !statusReason.trim()) {
    return empty;
  }

  let quarantinedSlugs = 0;
  let refusedSlugs = 0;
  let unresolvedRooms = 0;
  let fullSweepOverdueHours = 0;
  let thirdPartyErrors = 0;
  let ownFaults = 0;
  const primaryParts = [];

  const segments = statusReason
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);

  for (const segment of segments) {
    const kvMatch = /^([a-z0-9_]+)\s*:\s*(-?\d+(?:\.\d+)?)$/i.exec(segment);
    if (kvMatch) {
      const tokenKey = kvMatch[1].toLowerCase();
      const rawVal = Number(kvMatch[2]);
      const count = Number.isFinite(rawVal) && rawVal > 0 ? rawVal : 0;
      if (tokenKey === 'listed_slugs_in_identity_quarantine') {
        quarantinedSlugs = Math.round(count);
        continue;
      }
      if (tokenKey === 'listed_slugs_refused') {
        refusedSlugs = Math.round(count);
        continue;
      }
      if (tokenKey === 'listed_rooms_unresolved') {
        unresolvedRooms = Math.round(count);
        continue;
      }
      if (tokenKey === 'full_sweep_overdue_hours') {
        fullSweepOverdueHours = Math.round(count * 10) / 10;
        continue;
      }
      if (tokenKey === 'third_party_source_errors') {
        thirdPartyErrors = Math.round(count);
        continue;
      }
      if (tokenKey === 'own_faults') {
        ownFaults = Math.round(count);
        continue;
      }
    }
    const formatted = formatReasonWords(segment);
    if (formatted) primaryParts.push(formatted);
  }

  const badges = [];
  if (fullSweepOverdueHours > 0) {
    badges.push({
      key: 'full_sweep_overdue_hours',
      label: `Full Sweep Overdue (${fullSweepOverdueHours}h)`,
      tone: 'warn',
      count: fullSweepOverdueHours,
    });
  }
  if (ownFaults > 0) {
    badges.push({
      key: 'own_faults',
      label: `${ownFaults} Collector ${ownFaults === 1 ? 'Fault' : 'Faults'}`,
      tone: 'danger',
      count: ownFaults,
    });
  }
  if (thirdPartyErrors > 0) {
    badges.push({
      key: 'third_party_source_errors',
      label: `${thirdPartyErrors} Source HTTP ${thirdPartyErrors === 1 ? 'Error' : 'Errors'}`,
      tone: 'warn',
      count: thirdPartyErrors,
    });
  }
  if (refusedSlugs > 0) {
    badges.push({
      key: 'listed_slugs_refused',
      label: `${refusedSlugs} Refused ${refusedSlugs === 1 ? 'Slug' : 'Slugs'}`,
      tone: 'warn',
      count: refusedSlugs,
    });
  }
  if (quarantinedSlugs > 0) {
    badges.push({
      key: 'listed_slugs_in_identity_quarantine',
      label: `${quarantinedSlugs} Quarantined ${quarantinedSlugs === 1 ? 'Slug' : 'Slugs'}`,
      tone: 'info',
      count: quarantinedSlugs,
    });
  }
  if (unresolvedRooms > 0) {
    badges.push({
      key: 'listed_rooms_unresolved',
      label: `${unresolvedRooms} Unresolved ${unresolvedRooms === 1 ? 'Room' : 'Rooms'}`,
      tone: 'info',
      count: unresolvedRooms,
    });
  }

  return {
    primaryReason: primaryParts.length > 0 ? primaryParts.join(' · ') : null,
    quarantinedSlugs,
    refusedSlugs,
    unresolvedRooms,
    fullSweepOverdueHours,
    thirdPartyErrors,
    ownFaults,
    badges,
    hasCoverageNotes: badges.length > 0,
  };
}

function nonNegativeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function timestamp(row) {
  const value = Date.parse(String(row?.cycle_start || ''));
  return Number.isFinite(value) ? value : 0;
}

/**
 * Reconcile a metric's claimed status with its persisted output. The database
 * constraint protects new writes, but this keeps legacy or pre-migration rows
 * from rendering a green SUCCESS badge when their counts contradict it.
 */
export function classifyScraperMetricOutcome(row) {
  const runStatus = normalizeScraperRunStatus(row?.run_status);
  const attemptedPresent = row?.records_attempted != null;
  const rejectedPresent = row?.records_rejected != null;
  const attempted = Number(row?.records_attempted);
  const saved = Number(row?.records_saved);
  const rejected = Number(row?.records_rejected);
  const errors = Number(row?.errors);
  const validCounts = [saved, errors].every((value) => Number.isFinite(value) && value >= 0)
    && (!attemptedPresent || (Number.isFinite(attempted) && attempted >= 0))
    && (!rejectedPresent || (Number.isFinite(rejected) && rejected >= 0));
  const invalid = (reason) => ({
    status: runStatus === 'failed' ? 'failed' : 'partial',
    consistent: false,
    reason,
  });

  if (runStatus === 'legacy') {
    return { status: 'legacy', consistent: validCounts, reason: validCounts ? null : 'Invalid legacy metric counts.' };
  }
  if (!validCounts) return invalid('Metric contains an invalid record or error count.');
  if (!attemptedPresent || !rejectedPresent) {
    return invalid('Metric is missing attempted or rejected record counts.');
  }
  if (attempted !== saved + rejected) {
    return invalid('Attempted records do not equal saved plus rejected records.');
  }
  if (runStatus === 'success' && (saved <= 0 || saved !== attempted || rejected !== 0 || errors !== 0)) {
    return invalid('Success did not persist every attempted record without errors.');
  }
  if (['valid_empty', 'progress', 'maintenance'].includes(runStatus)
    && (attempted !== 0 || saved !== 0 || rejected !== 0 || errors !== 0)) {
    return invalid(`${runStatus} must be a zero-write, zero-error checkpoint.`);
  }
  if (runStatus === 'partial' && (saved <= 0 || (rejected <= 0 && errors <= 0))) {
    return invalid('Partial output must save records and report a rejection or error.');
  }
  if (runStatus === 'failed' && (saved !== 0 || errors <= 0)) {
    return invalid('Failed output must save no records and report at least one error.');
  }
  return { status: runStatus, consistent: true, reason: null };
}

export function normalizeScraperRunStatus(value) {
  const status = String(value || 'legacy').trim().toLowerCase();
  return KNOWN_RUN_STATUSES.has(status) ? status : 'legacy';
}

function chronologically(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row, index) => ({ row: row || {}, index }))
    .sort((a, b) => timestamp(a.row) - timestamp(b.row) || a.index - b.index)
    .map(({ row }) => row);
}

export function scraperMetricHistory(rows) {
  return chronologically(rows).map((row) => {
    const outcome = classifyScraperMetricOutcome(row);
    return {
      time: row.cycle_start || null,
      duration: nonNegativeNumber(row.duration_seconds),
      records: nonNegativeNumber(row.records_saved),
      venues: nonNegativeNumber(row.venues_scraped),
      errors: nonNegativeNumber(row.errors),
      run_status: normalizeScraperRunStatus(row.run_status),
      effective_status: outcome.status,
      outcome_consistent: outcome.consistent,
      records_attempted: row.records_attempted == null
        ? null
        : nonNegativeNumber(row.records_attempted),
      records_rejected: row.records_rejected == null
        ? null
        : nonNegativeNumber(row.records_rejected),
      status_reason: row.status_reason || outcome.reason || null,
    };
  });
}

export function summarizeScraperMetrics(rows) {
  const ordered = chronologically(rows);
  const statuses = ordered.map((row) => normalizeScraperRunStatus(row.run_status));
  const statusCount = (status) => statuses.filter((value) => value === status).length;
  const cycles = ordered.length;
  const lastCycle = cycles > 0 ? ordered[cycles - 1] : null;
  const lastOutcome = lastCycle ? classifyScraperMetricOutcome(lastCycle) : null;
  const currentStatus = lastCycle
    ? normalizeScraperRunStatus(lastCycle.run_status)
    : 'unknown';
  const lastByStatus = (status) => {
    for (let index = ordered.length - 1; index >= 0; index -= 1) {
      if (normalizeScraperRunStatus(ordered[index].run_status) === status) return ordered[index];
    }
    return null;
  };

  return {
    cycles,
    avg_duration: cycles > 0
      ? Math.round(ordered.reduce((sum, row) => sum + nonNegativeNumber(row.duration_seconds), 0) / cycles)
      : 0,
    total_errors: ordered.reduce((sum, row) => sum + nonNegativeNumber(row.errors), 0),
    avg_records: cycles > 0
      ? Math.round(ordered.reduce((sum, row) => sum + nonNegativeNumber(row.records_saved), 0) / cycles)
      : 0,
    successful_cycles: statusCount('success'),
    partial_cycles: statusCount('partial'),
    failed_cycles: statusCount('failed'),
    valid_empty_cycles: statusCount('valid_empty'),
    progress_cycles: statusCount('progress'),
    maintenance_cycles: statusCount('maintenance'),
    legacy_cycles: statusCount('legacy'),
    healthy_checkpoint_cycles: statusCount('progress') + statusCount('maintenance'),
    current_status: currentStatus,
    current_effective_status: lastOutcome?.status || 'unknown',
    current_status_reason: lastCycle?.status_reason || null,
    current_effective_reason: lastCycle?.status_reason || lastOutcome?.reason || null,
    current_status_healthy: HEALTHY_RUN_STATUSES.has(lastOutcome?.status),
    requires_attention: lastOutcome?.status === 'partial' || lastOutcome?.status === 'failed',
    inconsistent_cycles: ordered.filter((row) => !classifyScraperMetricOutcome(row).consistent).length,
    last_cycle: lastCycle,
    latest_progress: lastByStatus('progress'),
    latest_maintenance: lastByStatus('maintenance'),
  };
}

export function buildScraperMetricBucket(rows) {
  return {
    summary: summarizeScraperMetrics(rows),
    history: scraperMetricHistory(rows),
  };
}
