/**
 * Prepaid Table-Time Low-Balance Alert & 1-Tap Service Request Helpers (P4-23).
 *
 * Detects when a seated player's active time session or linked venue membership
 * `time_balance_minutes` has `<= 15` minutes remaining, and constructs normalized
 * `POST /api/commander/services/request` payloads for 1-tap `"Request Time Top-Up"`
 * and `"Apply Comp Balance"` actions.
 */

export const PREPAID_TIME_LOW_THRESHOLD_MINUTES = 15;

export function resolvePrepaidTimeLowState({
  session = null,
  memberships = [],
  venueId = null,
  nowMs = Date.now(),
} = {}) {
  const targetVenueStr = venueId != null ? String(venueId).trim() : '';

  const matchingSession =
    session
    && typeof session === 'object'
    && (!targetVenueStr || String(session.venue_id ?? '').trim() === targetVenueStr)
      ? session
      : null;

  const matchingMembership = Array.isArray(memberships)
    ? memberships.find(
        (m) => m && typeof m === 'object' && (!targetVenueStr || String(m.venue_id ?? '').trim() === targetVenueStr)
      ) || null
    : null;

  const candidateMinutes = [];

  if (matchingSession) {
    for (const key of [
      'time_remaining_minutes',
      'remaining_minutes',
      'time_balance_minutes',
      'prepaid_minutes_remaining',
    ]) {
      const val = matchingSession[key];
      if (val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))) {
        candidateMinutes.push(Math.max(0, Math.round(Number(val))));
      }
    }

    const expiryRaw = matchingSession.prepaid_expires_at || matchingSession.time_expires_at || null;
    if (expiryRaw) {
      const expMs = Date.parse(String(expiryRaw));
      if (Number.isFinite(expMs)) {
        const diffMin = Math.max(0, Math.ceil((expMs - nowMs) / 60_000));
        candidateMinutes.push(diffMin);
      }
    }
  }

  if (matchingMembership) {
    const memberTime = matchingMembership.time_balance_minutes;
    const hasActiveTableSeat = Boolean(
      matchingSession
      || matchingMembership.is_seated
      || matchingMembership.active_session
    );
    // Surface prepaid balance alert when seated OR when a club member holds an active low time balance (1-15m)
    if (
      memberTime !== null
      && memberTime !== undefined
      && memberTime !== ''
      && Number.isFinite(Number(memberTime))
    ) {
      const rounded = Math.max(0, Math.round(Number(memberTime)));
      if (hasActiveTableSeat || (rounded > 0 && rounded <= PREPAID_TIME_LOW_THRESHOLD_MINUTES)) {
        candidateMinutes.push(rounded);
      }
    }
  }

  if (candidateMinutes.length === 0) {
    return {
      isLow: false,
      remainingMinutes: null,
      tableNumber: matchingSession?.table_number ?? null,
      seatNumber: matchingSession?.seat_number ?? null,
      tableId: matchingSession?.table_id ?? null,
      compBalance: Number(matchingMembership?.comp_balance ?? matchingSession?.comp_balance ?? 0) || 0,
    };
  }

  const remainingMinutes = Math.min(...candidateMinutes);
  const isLow = remainingMinutes <= PREPAID_TIME_LOW_THRESHOLD_MINUTES;

  return {
    isLow,
    remainingMinutes,
    tableNumber: matchingSession?.table_number ?? null,
    seatNumber: matchingSession?.seat_number ?? null,
    tableId: matchingSession?.table_id ?? null,
    compBalance: Number(matchingMembership?.comp_balance ?? matchingSession?.comp_balance ?? 0) || 0,
  };
}

export function buildPrepaidTimeServicePayload({
  mode = 'topup',
  venueId,
  session = null,
  remainingMinutes = null,
  minutesRequested = 60,
} = {}) {
  const isComp = mode === 'comp';
  const cleanMinutes = Math.max(15, Math.trunc(Number(minutesRequested) || 60));
  const noteText = isComp
    ? `Apply Comp Balance To Prepaid Table Time (+${cleanMinutes}m)`
    : `Request Prepaid Table Time Top-Up (+${cleanMinutes}m)`;

  return {
    venue_id: venueId ?? session?.venue_id ?? null,
    table_id: session?.table_id ?? null,
    table_number: session?.table_number ?? null,
    seat_number: session?.seat_number ?? null,
    request_type: isComp ? 'comp_time' : 'time_topup',
    notes: noteText,
    details: {
      notes: noteText,
      action: isComp ? 'apply_comp_balance' : 'request_time_topup',
      payment_source: isComp ? 'comp_balance' : 'floor_runner',
      minutes_requested: cleanMinutes,
      ...(remainingMinutes != null ? { remaining_minutes: remainingMinutes } : {}),
    },
  };
}
