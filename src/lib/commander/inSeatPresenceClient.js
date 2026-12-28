/**
 * Client-Side In-Seat Physical-Presence Token Parser, Table-Transfer Queue Builder,
 * And 3-Stage Live Runner Order Tracker Normalizer (P3-22, P3-28).
 *
 * Parses rotating 5-minute Table-Presence QR tokens (`TBLPRES1.<venueId>.<tableNumber>.<window>.<sig>`)
 * emitted by `/commander/tablet/[tableNumber]` before submitting in-seat requests to Commander,
 * normalizes table-transfer queue positions, and maps service requests onto the
 * 3-stage `Queued` -> `Dispatched` -> `Delivered` live runner progress bar.
 */

export const TABLE_PRESENCE_PREFIX = 'TBLPRES1';
export const TABLE_PRESENCE_WINDOW_MS = 300_000; // 5 minutes
export const TABLE_PRESENCE_TOLERANCE_WINDOWS = 1;

export const RUNNER_TRACKER_STAGES = Object.freeze([
  Object.freeze({ key: 'queued', label: 'Queued', stepIndex: 0 }),
  Object.freeze({ key: 'dispatched', label: 'Dispatched', stepIndex: 1 }),
  Object.freeze({ key: 'delivered', label: 'Delivered', stepIndex: 2 }),
]);

export const TRANSFER_GAME_TYPES = Object.freeze([
  'NLH',
  'PLO',
  'PLO5',
  'PLO8',
  'MIXED',
  'LHE',
  'BIG-O',
]);

export const TRANSFER_STAKES_PRESETS = Object.freeze([
  '$1/$2',
  '$1/$3',
  '$2/$5',
  '$5/$5',
  '$5/$10',
  '$10/$25',
]);

function sanitizeAscii(value) {
  return String(value ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .trim();
}

export function computeClientPresenceBucket(nowMs = Date.now(), windowMs = TABLE_PRESENCE_WINDOW_MS) {
  const safeWindow = Math.max(30_000, Math.trunc(Number(windowMs) || TABLE_PRESENCE_WINDOW_MS));
  const safeNow = Math.max(0, Math.trunc(Number(nowMs) || Date.now()));
  return Math.floor(safeNow / safeWindow);
}

/**
 * Extract `?presence=...` from a location search string or full URL if present.
 */
export function extractPresenceTokenFromSearch(searchOrUrl = '') {
  const raw = String(searchOrUrl || '').trim();
  if (!raw) return '';
  if (raw.startsWith(`${TABLE_PRESENCE_PREFIX}.`)) {
    return raw;
  }
  try {
    const qIndex = raw.indexOf('?');
    const queryPart = raw.startsWith('?')
      ? raw.slice(1)
      : qIndex >= 0
        ? raw.slice(qIndex + 1)
        : raw.includes('presence=')
          ? raw
          : '';
    if (!queryPart) return '';
    const params = new URLSearchParams(queryPart.split('#')[0]);
    const val = String(params.get('presence') || '').trim();
    return val;
  } catch {
    return '';
  }
}

/**
 * Parse and validate `TBLPRES1.<venueId>.<tableNumber>.<window>.<sig>` client-side,
 * checking structural claims, optional venue match, and 5-minute window expiry.
 */
export function parseTablePresenceTokenClient(
  rawInput,
  {
    expectedVenueId = null,
    nowMs = Date.now(),
    windowMs = TABLE_PRESENCE_WINDOW_MS,
    toleranceWindows = TABLE_PRESENCE_TOLERANCE_WINDOWS,
  } = {}
) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      reason: 'missing_token',
      message: 'Scan Or Enter The Rotating Table-Presence Code Displayed On Your Table Tablet',
    };
  }

  const candidate = extractPresenceTokenFromSearch(trimmed) || trimmed;
  const parts = candidate.split('.');
  if (parts.length !== 5 || parts[0] !== TABLE_PRESENCE_PREFIX) {
    return {
      valid: false,
      reason: 'invalid_format',
      message: 'Invalid Table-Presence Code Format (Expected TBLPRES1 Code)',
    };
  }

  const venueId = Number(parts[1]);
  const tableNumber = Number(parts[2]);
  const bucket = Number(parts[3]);
  const signature = String(parts[4] || '').trim();

  if (
    !Number.isInteger(venueId)
    || venueId <= 0
    || !Number.isInteger(tableNumber)
    || tableNumber <= 0
    || !Number.isInteger(bucket)
    || bucket < 0
    || !/^[0-9a-f]{24}$/i.test(signature)
  ) {
    return {
      valid: false,
      reason: 'invalid_claims',
      message: 'Malformed Table-Presence Claims Or Signature',
    };
  }

  if (
    expectedVenueId !== null
    && expectedVenueId !== undefined
    && String(expectedVenueId).trim() !== ''
    && Number(expectedVenueId) !== venueId
  ) {
    return {
      valid: false,
      reason: 'venue_mismatch',
      venueId,
      tableNumber,
      bucket,
      message: `Table-Presence Code Belongs To Venue ${venueId}, Not Venue ${expectedVenueId}`,
    };
  }

  const safeWindow = Math.max(30_000, Math.trunc(Number(windowMs) || TABLE_PRESENCE_WINDOW_MS));
  const safeNow = Math.max(0, Math.trunc(Number(nowMs) || Date.now()));
  const currentBucket = computeClientPresenceBucket(safeNow, safeWindow);
  const tol = Math.max(0, Math.min(3, Math.trunc(Number(toleranceWindows) ?? 1)));

  if (Math.abs(currentBucket - bucket) > tol) {
    return {
      valid: false,
      reason: 'token_expired',
      venueId,
      tableNumber,
      bucket,
      message: 'Rotating 5-Minute Table-Presence Code Expired: Rescan The Table Tablet QR',
    };
  }

  const expiresAtMs = (bucket + 1 + tol) * safeWindow;
  const remainingSeconds = Math.max(0, Math.floor((expiresAtMs - safeNow) / 1000));

  return {
    valid: true,
    token: `${TABLE_PRESENCE_PREFIX}.${venueId}.${tableNumber}.${bucket}.${signature.toLowerCase()}`,
    prefix: TABLE_PRESENCE_PREFIX,
    venueId,
    tableNumber,
    bucket,
    signature: signature.toLowerCase(),
    expiresAtMs,
    remainingSeconds,
  };
}

/**
 * Validate and construct the payload for `POST /api/commander/waitlist/table-transfer`.
 */
export function buildTableTransferPayload({
  venueId = null,
  fromTableNumber = null,
  fromSeatNumber = null,
  targetGameType = 'NLH',
  targetStakes = '$2/$5',
  presenceToken = '',
  notes = '',
  nowMs = Date.now(),
} = {}) {
  const parsedToken = parseTablePresenceTokenClient(presenceToken, {
    expectedVenueId: venueId,
    nowMs,
  });
  if (!parsedToken.valid) {
    return {
      ok: false,
      reason: parsedToken.reason,
      error: parsedToken.message,
    };
  }

  const resolvedVenueId = parsedToken.venueId;
  const resolvedTable = fromTableNumber != null && String(fromTableNumber).trim() !== ''
    ? Number(fromTableNumber)
    : parsedToken.tableNumber;

  if (!Number.isInteger(resolvedTable) || resolvedTable <= 0) {
    return {
      ok: false,
      reason: 'invalid_table',
      error: 'Enter A Valid Current Table Number',
    };
  }

  if (resolvedTable !== parsedToken.tableNumber) {
    return {
      ok: false,
      reason: 'table_mismatch',
      error: `Table-Presence Code Is Bound To Table ${parsedToken.tableNumber}`,
    };
  }

  const seatNum = Number(fromSeatNumber);
  if (!Number.isInteger(seatNum) || seatNum < 1 || seatNum > 10) {
    return {
      ok: false,
      reason: 'invalid_seat',
      error: 'Select Your Current Seat Number (1 To 10)',
    };
  }

  const cleanGame = sanitizeAscii(targetGameType).toUpperCase();
  if (!cleanGame || cleanGame.length > 24) {
    return {
      ok: false,
      reason: 'invalid_game',
      error: 'Select A Target Game Type',
    };
  }

  const cleanStakes = sanitizeAscii(targetStakes);
  if (!cleanStakes || cleanStakes.length > 24) {
    return {
      ok: false,
      reason: 'invalid_stakes',
      error: 'Enter Target Stakes For Transfer',
    };
  }

  const cleanNotes = sanitizeAscii(notes).slice(0, 160);

  return {
    ok: true,
    payload: {
      venue_id: resolvedVenueId,
      from_table_number: resolvedTable,
      from_seat_number: seatNum,
      target_game_type: cleanGame,
      target_stakes: cleanStakes,
      presence_token: parsedToken.token,
      notes: cleanNotes || undefined,
    },
  };
}

/**
 * Normalize live table-transfer queue rows returned by `GET /api/commander/waitlist/table-transfer`.
 */
export function normalizeTableTransferQueueRows(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return [];
  const root = rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data)
    ? rawPayload.data
    : rawPayload;

  const list = Array.isArray(root.transfers)
    ? root.transfers
    : Array.isArray(root.requests)
      ? root.requests
      : Array.isArray(root.queue)
        ? root.queue
        : Array.isArray(rawPayload.data)
          ? rawPayload.data
          : Array.isArray(rawPayload)
            ? rawPayload
            : [];

  return list
    .map((row, idx) => {
      if (!row || typeof row !== 'object') return null;
      const rawStatus = String(row.status || row.transfer_status || 'queued').toLowerCase().trim();
      let status = 'queued';
      let statusLabel = 'Queued';
      if (['called', 'notified', 'ready', 'paged'].includes(rawStatus)) {
        status = 'called';
        statusLabel = 'Called';
      } else if (['completed', 'seated', 'transferred', 'done'].includes(rawStatus)) {
        status = 'completed';
        statusLabel = 'Completed';
      } else if (['cancelled', 'canceled', 'expired', 'removed'].includes(rawStatus)) {
        status = 'cancelled';
        statusLabel = 'Cancelled';
      }

      const rawOrder = Number(row.queue_order ?? row.position ?? row.rank ?? idx + 1);
      const queueOrder = Number.isFinite(rawOrder) && rawOrder > 0 ? Math.trunc(rawOrder) : idx + 1;

      return {
        id: String(row.id || row.transfer_id || `transfer-${idx + 1}`),
        venue_id: row.venue_id ?? null,
        from_table_number: Number(row.from_table_number ?? row.current_table_number ?? row.table_number ?? 0) || null,
        from_seat_number: Number(row.from_seat_number ?? row.current_seat_number ?? row.seat_number ?? 0) || null,
        target_game_type: sanitizeAscii(row.target_game_type || row.game_type || 'NLH').toUpperCase(),
        target_stakes: sanitizeAscii(row.target_stakes || row.stakes || ''),
        status,
        status_label: statusLabel,
        queue_order: queueOrder,
        notes: sanitizeAscii(row.notes || ''),
        created_at: row.created_at || null,
      };
    })
    .filter((row) => Boolean(row) && row.status !== 'cancelled')
    .sort((a, b) => a.queue_order - b.queue_order);
}

/**
 * Map a service request's status/kds_stage to the 3-stage Runner Tracker pipeline:
 * `Queued` -> `Dispatched` -> `Delivered`.
 */
export function mapServiceStatusToRunnerStage(rawStatus, rawKdsStage = '') {
  const status = String(rawStatus || '').toLowerCase().trim();
  const kds = String(rawKdsStage || '').toLowerCase().trim();

  if (['cancelled', 'canceled', 'declined', 'rejected'].includes(status)) {
    return { key: 'cancelled', label: 'Cancelled', stepIndex: -1 };
  }
  if (
    ['completed', 'delivered', 'fulfilled'].includes(status)
    || ['completed', 'delivered'].includes(kds)
  ) {
    return { key: 'delivered', label: 'Delivered', stepIndex: 2 };
  }
  if (
    ['acknowledged', 'in_progress', 'dispatched', 'assigned', 'active'].includes(status)
    || ['prepping', 'preparing', 'cooking', 'ready', 'pickup', 'dispatched'].includes(kds)
  ) {
    return { key: 'dispatched', label: 'Dispatched', stepIndex: 1 };
  }
  return { key: 'queued', label: 'Queued', stepIndex: 0 };
}

const REQUEST_TYPE_LABELS = {
  chips: 'Chip Runner Delivery',
  food: 'In-Seat Food & Beverage',
  beverage: 'Beverage Runner',
  drinks: 'Beverage Runner',
  cashout: 'Table Cash-Out Runner',
  table_change: 'Table Change Assist',
  floor: 'Floor Supervisor Call',
};

/**
 * Normalize active service requests into 3-stage Live Runner Order Tracker cards.
 */
export function normalizeRunnerOrderTrackerRows(rawPayload, { tableNumber = null } = {}) {
  if (!rawPayload) return [];
  const root = typeof rawPayload === 'object' && !Array.isArray(rawPayload)
    ? (rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data)
      ? rawPayload.data
      : rawPayload)
    : {};

  const list = Array.isArray(rawPayload)
    ? rawPayload
    : Array.isArray(root.requests)
      ? root.requests
      : Array.isArray(root.services)
        ? root.services
        : Array.isArray(root.orders)
          ? root.orders
          : Array.isArray(rawPayload.data)
            ? rawPayload.data
            : [];

  const filterTable = tableNumber != null && Number.isInteger(Number(tableNumber)) && Number(tableNumber) > 0
    ? Number(tableNumber)
    : null;

  return list
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const detailsObj = item.details && typeof item.details === 'object' && !Array.isArray(item.details)
        ? item.details
        : {};
      const rowTable = Number(item.table_number ?? detailsObj.table_number ?? 0) || null;
      const rowSeat = Number(item.seat_number ?? detailsObj.seat_number ?? 0) || null;

      if (filterTable !== null && rowTable !== null && rowTable !== filterTable) {
        return null;
      }

      const stage = mapServiceStatusToRunnerStage(
        item.status,
        item.kds_stage || item.kds_status || detailsObj.kds_stage || detailsObj.kds_status || ''
      );
      if (stage.key === 'cancelled') return null;

      const reqType = String(item.request_type || item.service_type || 'service').toLowerCase().trim();
      const label = REQUEST_TYPE_LABELS[reqType] || 'Table Runner Order';
      const noteText = typeof item.notes === 'string' && item.notes.trim()
        ? item.notes
        : typeof item.detail_text === 'string' && item.detail_text.trim()
          ? item.detail_text
          : typeof item.details === 'string' && item.details.trim()
            ? item.details
            : typeof detailsObj.notes === 'string'
              ? detailsObj.notes
              : '';

      return {
        id: String(item.id || `runner-order-${idx + 1}`),
        request_type: reqType,
        request_label: label,
        table_number: rowTable,
        seat_number: rowSeat,
        status: String(item.status || 'pending').toLowerCase(),
        stage_key: stage.key,
        stage_label: stage.label,
        stage_index: stage.stepIndex,
        summary: sanitizeAscii(noteText),
        created_at: item.created_at || null,
      };
    })
    .filter(Boolean);
}
