/**
 * Pure formatting & payload helpers for Player In-Seat Service Requests
 * (/hub/commander/services).
 *
 * Ensures:
 *   1. Outgoing POST /api/commander/services/request sends `notes` as a clean
 *      string AND `details` as a structured JSON object (`{ notes, amount? }`),
 *      matching Commander's `typeof details === 'object'` persistence check so
 *      food/chip/floor/table-change notes are never discarded.
 *   2. Incoming `commander_service_requests` rows (where `details` and `metadata`
 *      are JSONB objects) always serialize to a plain string before rendering as
 *      React children, preventing `Objects are not valid as a React child`.
 */

function stringifyItemEntry(entry) {
  if (entry === null || entry === undefined) return '';
  if (typeof entry === 'string' || typeof entry === 'number') {
    return String(entry).trim();
  }
  if (typeof entry === 'object') {
    const label = String(entry.name || entry.label || entry.title || entry.item || '').trim();
    const qty = Number(entry.quantity ?? entry.qty ?? 1);
    if (label) {
      return Number.isFinite(qty) && qty > 1 ? `${qty}x ${label}` : label;
    }
  }
  return '';
}

export function formatServiceRequestDetails(request) {
  if (!request || typeof request !== 'object') return '';

  if (typeof request.notes === 'string' && request.notes.trim()) {
    return request.notes.trim();
  }

  const raw = request.details ?? request.metadata ?? null;
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);

  if (Array.isArray(raw)) {
    return raw.map(stringifyItemEntry).filter(Boolean).join(', ');
  }

  if (typeof raw === 'object') {
    const parts = [];
    if (typeof raw.notes === 'string' && raw.notes.trim()) {
      parts.push(raw.notes.trim());
    } else if (typeof raw.description === 'string' && raw.description.trim()) {
      parts.push(raw.description.trim());
    } else if (typeof raw.message === 'string' && raw.message.trim()) {
      parts.push(raw.message.trim());
    }

    if (Array.isArray(raw.items) && raw.items.length > 0) {
      const itemsText = raw.items.map(stringifyItemEntry).filter(Boolean).join(', ');
      if (itemsText && !parts.includes(itemsText)) parts.push(itemsText);
    } else if (raw.item !== undefined && raw.item !== null) {
      const itemText = stringifyItemEntry(raw.item);
      if (itemText && !parts.includes(itemText)) parts.push(itemText);
    }

    const chipAmt = raw.chip_amount ?? raw.amount;
    if (chipAmt !== undefined && chipAmt !== null && chipAmt !== '') {
      const numAmt = Number(chipAmt);
      const formattedAmt = Number.isFinite(numAmt) && numAmt > 0
        ? `$${numAmt.toLocaleString('en-US')}`
        : String(chipAmt).trim();
      if (formattedAmt && !parts.some((p) => p.includes(formattedAmt))) {
        parts.push(formattedAmt);
      }
    }

    return parts.join(' - ');
  }

  return '';
}

export function buildServiceRequestPayload({ type, details = '', chipAmount = '', session = {} } = {}) {
  const trimmedDetails = typeof details === 'string' ? details.trim() : '';
  const trimmedChips = String(chipAmount ?? '').trim();
  const parsedChips = trimmedChips ? Number(trimmedChips) : NaN;
  const hasValidChips = type === 'chips' && Number.isFinite(parsedChips) && parsedChips > 0;

  const cleanNotes = type === 'chips'
    ? (hasValidChips ? `$${parsedChips}` : (trimmedChips ? `$${trimmedChips}` : ''))
    : trimmedDetails;

  const detailsObj = {};
  if (cleanNotes) detailsObj.notes = cleanNotes;
  if (hasValidChips) {
    detailsObj.amount = parsedChips;
    detailsObj.chip_amount = parsedChips;
  }

  return {
    request_type: type,
    notes: cleanNotes || null,
    details: detailsObj,
    table_id: session?.table_id ?? null,
    table_number: session?.table_number ?? null,
    seat_number: session?.seat_number ?? null,
  };
}
