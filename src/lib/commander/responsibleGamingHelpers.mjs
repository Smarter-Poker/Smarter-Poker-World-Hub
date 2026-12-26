/**
 * Pure normalization & payload helpers for World Hub Responsible Gaming
 * (/hub/commander/responsible-gaming).
 *
 * Aligns World Hub UI fields with Club Commander's authoritative API contract:
 *   - Session time limit sends BOTH `time_limit_hours` and `session_duration_limit`,
 *     and reads back `limits.time_limit_hours ?? limits.session_duration_limit`.
 *   - Limit toggle sends BOTH `enabled` and `alerts_enabled`, and reads back
 *     `limits.enabled ?? limits.alerts_enabled`.
 *   - Active exclusion parser handles `{ data: { exclusions: [...] } }`,
 *     `{ data: { exclusion: {...} } }`, `{ exclusions: [...] }`, `{ exclusion: {...} }`,
 *     and `{ data: [...] }`, formats permanent exclusions (`expires_at === null`)
 *     as `"Permanent"` (never `"Invalid Date"`), and never permits self-lifting
 *     permanent exclusions or unexpired self-exclusions before `expires_at`.
 */

export function normalizeLimitsFromApi(rawLimits) {
  const src = rawLimits && typeof rawLimits === 'object' ? rawLimits : {};
  const rawTime = src.time_limit_hours ?? src.session_duration_limit ?? null;
  const parsedTime = rawTime !== null && rawTime !== undefined && rawTime !== ''
    ? Number(rawTime)
    : null;
  const timeHours = Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : null;

  const rawEnabled = src.enabled ?? src.alerts_enabled;
  const isEnabled = rawEnabled === undefined || rawEnabled === null ? true : Boolean(rawEnabled);

  const numOrNull = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  return {
    daily_limit: numOrNull(src.daily_limit),
    weekly_limit: numOrNull(src.weekly_limit),
    monthly_limit: numOrNull(src.monthly_limit),
    session_limit: numOrNull(src.session_limit),
    loss_limit: numOrNull(src.loss_limit),
    time_limit_hours: timeHours,
    session_duration_limit: timeHours,
    enabled: isEnabled,
    alerts_enabled: isEnabled,
  };
}

export function buildLimitsSavePayload(limits) {
  const src = limits && typeof limits === 'object' ? limits : {};
  const rawTime = src.time_limit_hours ?? src.session_duration_limit ?? null;
  const parsedTime = rawTime !== null && rawTime !== undefined && rawTime !== ''
    ? Number(rawTime)
    : null;
  const timeHours = Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : null;

  const rawEnabled = src.enabled ?? src.alerts_enabled;
  const isEnabled = rawEnabled === undefined || rawEnabled === null ? true : Boolean(rawEnabled);

  return {
    daily_limit: src.daily_limit ?? null,
    weekly_limit: src.weekly_limit ?? null,
    monthly_limit: src.monthly_limit ?? null,
    session_limit: src.session_limit ?? null,
    loss_limit: src.loss_limit ?? null,
    time_limit_hours: timeHours,
    session_duration_limit: timeHours,
    enabled: isEnabled,
    alerts_enabled: isEnabled,
  };
}

export function extractApiErrorMessage(payload, fallbackMessage) {
  if (payload && typeof payload === 'object') {
    if (typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error.trim();
    }
    if (payload.error && typeof payload.error.message === 'string' && payload.error.message.trim()) {
      return payload.error.message.trim();
    }
    if (typeof payload.message === 'string' && payload.message.trim()) {
      return payload.message.trim();
    }
  }
  return fallbackMessage;
}

export function normalizeActiveExclusions(payload, nowMs = Date.now()) {
  if (!payload || typeof payload !== 'object') return [];

  let candidates = [];
  if (Array.isArray(payload)) {
    candidates = payload;
  } else if (Array.isArray(payload.data?.exclusions)) {
    candidates = payload.data.exclusions;
  } else if (payload.data?.exclusion && typeof payload.data.exclusion === 'object') {
    candidates = [payload.data.exclusion];
  } else if (Array.isArray(payload.exclusions)) {
    candidates = payload.exclusions;
  } else if (payload.exclusion && typeof payload.exclusion === 'object') {
    candidates = [payload.exclusion];
  } else if (Array.isArray(payload.data)) {
    candidates = payload.data;
  }

  const active = [];
  for (const ex of candidates) {
    if (!ex || typeof ex !== 'object') continue;
    if (ex.lifted_at) continue;
    const status = String(ex.computed_status || ex.exclusion_status || 'active').toLowerCase();
    if (status === 'lifted' || status === 'expired') continue;

    const exType = String(ex.exclusion_type || ex.type || 'self').toLowerCase();
    const rawExpires = ex.expires_at ?? null;
    const hasExpiry = rawExpires !== null && rawExpires !== undefined && String(rawExpires).trim() !== '';
    const expiresMs = hasExpiry ? Date.parse(String(rawExpires)) : NaN;

    if (hasExpiry && Number.isFinite(expiresMs) && expiresMs <= nowMs) {
      continue;
    }

    const isPermanent = Boolean(
      ex.is_permanent === true ||
      exType === 'permanent' ||
      !hasExpiry
    );

    const expiryLabel = isPermanent || !Number.isFinite(expiresMs)
      ? 'Permanent'
      : new Date(expiresMs).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });

    // Never offer a Lift Exclusion action for permanent exclusions, room-placed
    // bans/restrictions, or unexpired self-exclusions prior to expires_at.
    const isPlayerSelfType = exType === 'self' || exType === 'temporary';
    const isUnexpired = !hasExpiry || !Number.isFinite(expiresMs) || expiresMs > nowMs;
    const canSelfLift = Boolean(!isPermanent && isPlayerSelfType && !isUnexpired);

    active.push({
      id: ex.id || null,
      exclusion_type: exType,
      scope: String(ex.scope || (ex.venue_id ? 'venue' : 'network')).toLowerCase(),
      venue_id: ex.venue_id ?? null,
      venue_name: ex.venue_name || ex.poker_venues?.name || null,
      duration_days: isPermanent ? null : (ex.duration_days ?? null),
      expires_at: isPermanent ? null : String(rawExpires),
      expires_ms: isPermanent || !Number.isFinite(expiresMs) ? null : expiresMs,
      is_permanent: isPermanent,
      expiry_label: expiryLabel,
      can_self_lift: canSelfLift,
      reason: typeof ex.reason === 'string' && ex.reason.trim() ? ex.reason.trim() : null,
    });
  }

  active.sort((a, b) => {
    if (a.is_permanent && !b.is_permanent) return -1;
    if (!a.is_permanent && b.is_permanent) return 1;
    return (b.expires_ms || 0) - (a.expires_ms || 0);
  });

  return active;
}
