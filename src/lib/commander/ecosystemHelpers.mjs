/**
 * Pure deterministic helpers for World Hub Commander Phase-2 Ecosystem surfaces:
 *   - P2-32: Unified Club Room + World Hub Notification Feed merging & mutation routing
 *   - P2-32: 1-Tap Completed Session -> Bankroll Tracker import payload & dedup
 *   - P2-25: Masked W-2G Tax Vault normalization (strict raw TIN / ciphertext stripping)
 *   - P2-31: Calibrated P50-P80 Wait-Time Range normalization (strict ASCII hyphen)
 *   - P2-23: Tournament Dinner-Break Pre-Order payload builder
 */

const COMMANDER_RELEVANT_HUB_TYPES = new Set([
  'seat_available',
  'seat_called',
  'waitlist_called',
  'waitlist',
  'promotion',
  'tournament',
  'tournament_starting',
  'announcement',
  'venue_claim_approved',
  'venue_claim_rejected',
  'home_group_friend_joined',
  'home_group_announcement',
  'home_game_new',
  'home_game_update',
  'home_game_invite',
  'club_invite_joined',
  'member_joined',
  'live',
  'bonus',
  'achievement',
]);

const SENSITIVE_TIN_KEYS = new Set([
  'tin',
  'ssn',
  'raw_tin',
  'tax_id',
  'taxpayer_tin',
  'tin_ciphertext',
  'tin_encrypted',
  'encrypted_tin',
  'ssn_encrypted',
  'ssn_ciphertext',
  'tin_iv',
  'tin_auth_tag',
  'tin_hash',
  'signature_data',
  'signature_svg',
  'signature_image',
]);

const GAME_ALIAS_MAP = {
  nlhe: 'nlh',
  nlh: 'nlh',
  'no-limit holdem': 'nlh',
  plo4: 'plo',
  plo: 'plo',
  plo5: 'plo5',
  plo8: 'plo8',
  mixed: 'mix',
  mix: 'mix',
  limit: 'lhe',
  lhe: 'lhe',
  flh: 'lhe',
};

export function sanitizeAsciiHyphens(text) {
  return String(text ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-');
}

export function cleanCommanderSessionRefId(sessionId) {
  return String(sessionId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9:_-]/g, '')
    .slice(0, 80);
}

// ── 1. P2-32: Unified Commander + World Hub Notification Feed ────────────────

export function isCommanderRelevantHubNotification(row) {
  if (!row || typeof row !== 'object') return false;
  if (row._source === 'poker') return true;
  const type = String(row.type || row.notification_type || '').toLowerCase().trim();
  if (COMMANDER_RELEVANT_HUB_TYPES.has(type)) return true;

  const data = row.data && typeof row.data === 'object' ? row.data : {};
  if (
    data.venue_id != null
    || data.venue_name
    || data.tournament_id
    || data.waitlist_id
    || data.club_id
    || data.group_id
  ) {
    return true;
  }

  const routeHint = `${row.link || ''} ${row.action_url || ''}`;
  if (/\/(?:hub\/)?commander\b|\/hub\/venues\b|\/hub\/tournaments\b|\/hub\/poker-near-me\b/i.test(routeHint)) {
    return true;
  }

  return false;
}

function notificationEventSignature(item) {
  const type = String(item.type || '').toLowerCase().trim();
  const title = sanitizeAsciiHyphens(item.title || '').toLowerCase().trim();
  const msg = sanitizeAsciiHyphens(item.message || '').toLowerCase().trim();
  const ts = Date.parse(item.created_at || '');
  const minuteBucket = Number.isFinite(ts) ? Math.floor(ts / 60_000) : 'na';
  return `${type}|${title}|${msg}|${minuteBucket}`;
}

export function normalizeWorldHubNotificationRow(row) {
  if (!row || typeof row !== 'object' || row.id == null) return null;
  const rawId = String(row.id).trim();
  if (!rawId) return null;
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  const isRead = row.read === true || row.is_read === true || Boolean(row.read_at);
  const createdAt = row.created_at || new Date().toISOString();
  const readAt = isRead
    ? (row.read_at || row.updated_at || createdAt)
    : null;

  return {
    id: `world_hub:${rawId}`,
    raw_id: rawId,
    source: 'world_hub',
    source_label: 'World Hub',
    type: String(row.type || row.notification_type || 'announcement').toLowerCase().trim(),
    title: sanitizeAsciiHyphens(row.title || 'World Hub Notification'),
    message: row.message ? sanitizeAsciiHyphens(row.message) : '',
    venue_name: row.venue_name || data.venue_name || null,
    link: row.link || row.action_url || null,
    created_at: createdAt,
    read_at: readAt,
  };
}

export function mergeUnifiedCommanderNotifications({
  commanderRows = [],
  hubRows = [],
  normalizeCommanderRow = (r) => r,
} = {}) {
  const seenIds = new Set();
  const seenRawIds = new Set();
  const seenSignatures = new Set();
  const merged = [];

  for (const raw of Array.isArray(commanderRows) ? commanderRows : []) {
    const norm = normalizeCommanderRow(raw);
    if (!norm || norm.id == null) continue;
    const rawId = String(norm.raw_id || norm.id).trim();
    if (!rawId) continue;
    const compositeId = `commander:${rawId}`;
    if (seenIds.has(compositeId)) continue;
    const item = {
      ...norm,
      id: compositeId,
      raw_id: rawId,
      source: 'commander',
      source_label: 'Club Room',
      title: sanitizeAsciiHyphens(norm.title || 'Club Notification'),
      message: norm.message ? sanitizeAsciiHyphens(norm.message) : '',
    };
    seenIds.add(compositeId);
    seenRawIds.add(rawId);
    seenSignatures.add(notificationEventSignature(item));
    merged.push(item);
  }

  for (const raw of Array.isArray(hubRows) ? hubRows : []) {
    if (!isCommanderRelevantHubNotification(raw)) continue;
    const item = normalizeWorldHubNotificationRow(raw);
    if (!item) continue;
    if (seenIds.has(item.id) || seenRawIds.has(item.raw_id)) continue;
    const sig = notificationEventSignature(item);
    if (seenSignatures.has(sig)) continue;
    seenIds.add(item.id);
    seenRawIds.add(item.raw_id);
    seenSignatures.add(sig);
    merged.push(item);
  }

  merged.sort((a, b) => {
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    if (tb !== ta) return tb - ta;
    return String(b.id).localeCompare(String(a.id));
  });

  return merged;
}

export function resolveNotificationMutationTarget(notification, action) {
  const source = notification?.source === 'world_hub' ? 'world_hub' : 'commander';
  const rawId = String(notification?.raw_id ?? notification?.id ?? '')
    .replace(/^(?:commander|world_hub):/, '')
    .trim();

  if (source === 'world_hub') {
    if (action === 'mark_read') {
      return {
        url: '/api/notifications/mark-read',
        method: 'POST',
        body: { notificationId: rawId },
      };
    }
    if (action === 'delete') {
      return {
        url: '/api/notifications/delete',
        method: 'POST',
        body: { id: rawId },
      };
    }
  }

  if (action === 'mark_read') {
    return {
      url: `/api/commander/notifications/${encodeURIComponent(rawId)}`,
      method: 'PATCH',
      body: { read_at: new Date().toISOString() },
    };
  }
  return {
    url: `/api/commander/notifications/${encodeURIComponent(rawId)}`,
    method: 'DELETE',
    body: null,
  };
}

// ── 2. P2-32: 1-Tap Session Sync Into World Hub Bankroll Tracker ─────────────

export function buildCommanderSessionTag(sessionId) {
  return `[Commander Session ${String(sessionId ?? '').trim()}]`;
}

export function extractSyncedCommanderSessionIds(ledgerRows = []) {
  const synced = new Set();
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (!row || typeof row !== 'object') continue;
    const ext = String(row.external_ref || '').trim();
    if (ext.startsWith('commander:')) {
      const idPart = ext.slice('commander:'.length).trim();
      if (idPart) synced.add(idPart);
    }
    const notes = String(row.notes || '');
    const match = notes.match(/\[Commander Session ([^\]]+)\]/i);
    if (match?.[1]) {
      synced.add(match[1].trim());
      synced.add(cleanCommanderSessionRefId(match[1].trim()));
    }
  }
  return synced;
}

export function buildBankrollSessionImportPayload(session, cashOutValue) {
  if (!session || !session.id) {
    return { ok: false, error: 'Invalid Session Record' };
  }
  if (String(session.status || '').toLowerCase() === 'active') {
    return { ok: false, error: 'Only Completed Sessions Can Sync To Bankroll' };
  }

  const buyInNum = Number(session.total_buyin ?? 0);
  const cashOutNum = Number(cashOutValue);
  if (!Number.isFinite(buyInNum) || buyInNum < 0) {
    return { ok: false, error: 'Invalid Session Buy-In Amount' };
  }
  if (cashOutValue === '' || cashOutValue === null || cashOutValue === undefined || !Number.isFinite(cashOutNum) || cashOutNum < 0) {
    return { ok: false, error: 'Enter A Valid Non-Negative Cash-Out Amount' };
  }

  const roundedIn = Math.round(buyInNum * 100) / 100;
  const roundedOut = Math.round(cashOutNum * 100) / 100;
  if (roundedIn === 0 && roundedOut === 0) {
    return { ok: false, error: 'Buy-In Or Cash-Out Must Be Greater Than $0' };
  }

  const rawDate = session.check_out_at || session.check_in_at || new Date().toISOString();
  const parsedDate = Date.parse(rawDate);
  const entryDate = Number.isFinite(parsedDate)
    ? new Date(parsedDate).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const venueName = sanitizeAsciiHyphens(
    session.venue_name || session.poker_venues?.name || 'Poker Room'
  ).trim();
  const tag = buildCommanderSessionTag(session.id);

  return {
    ok: true,
    payload: {
      session_id: String(session.id),
      venue_id: session.venue_id ?? null,
      venue_name: venueName,
      category: 'poker_cash',
      entry_date: entryDate,
      start_time: session.check_in_at || null,
      end_time: session.check_out_at || null,
      buy_in: roundedIn,
      cash_out: roundedOut,
      stakes: session.stakes ? String(session.stakes).trim() : null,
      game_type: session.game_type ? String(session.game_type).trim().toUpperCase() : 'NLH',
      notes: `${tag} Synced From Club Commander (${venueName})`,
    },
  };
}

// ── 3. P2-25: Masked W-2G Tax Vault Display Normalization ────────────────────

export function normalizeW2gTaxEvent(ev, idx = 0) {
  if (!ev || typeof ev !== 'object') return null;

  const readAmount = (dollars, cents) => {
    if (cents !== undefined && cents !== null && Number.isFinite(Number(cents))) {
      return Number(cents) / 100;
    }
    if (dollars !== undefined && dollars !== null && Number.isFinite(Number(dollars))) {
      return Number(dollars);
    }
    return 0;
  };

  const grossWinnings = readAmount(
    ev.gross_winnings ?? ev.payout_amount ?? ev.gross_amount ?? ev.amount,
    ev.gross_amount_cents ?? ev.gross_winnings_cents
  );
  const buyinAmount = readAmount(
    ev.buyin_amount ?? ev.wager_amount ?? ev.buy_in,
    ev.buy_in_cents ?? ev.buyin_amount_cents
  );
  const netReportable = (ev.net_amount_cents != null || ev.net_reportable != null || ev.net_winnings != null || ev.net_amount != null)
    ? readAmount(ev.net_reportable ?? ev.net_winnings ?? ev.net_amount, ev.net_amount_cents)
    : Math.max(0, grossWinnings - buyinAmount);
  const federalWithholding = readAmount(
    ev.federal_withholding ?? ev.tax_withheld ?? ev.withholding_amount,
    ev.withholding_amount_cents ?? ev.federal_withholding_cents
  );

  // Strict privacy law: ONLY accept an already-truncated 4-digit tin_last4 field.
  // Never inspect, copy, or derive from raw TIN/SSN/ciphertext properties.
  const candidateLast4 = ev.tin_last4 ?? ev.taxpayer_tin_last4 ?? null;
  const cleanLast4 = candidateLast4 != null && /^\d{4}$/.test(String(candidateLast4).trim())
    ? String(candidateLast4).trim()
    : null;

  const rawSignedAt = ev.signed_at ?? ev.player_signed_at ?? ev.signature_timestamp ?? null;
  const signedMs = rawSignedAt ? Date.parse(String(rawSignedAt)) : NaN;
  const signedAtIso = Number.isFinite(signedMs) ? new Date(signedMs).toISOString() : null;
  const signedDateLabel = signedAtIso
    ? new Date(signedMs).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  const isCertified = Boolean(
    ev.w2g_generated !== false
    || ev.w2g_certified
    || cleanLast4
    || signedAtIso
  );

  const safeRecord = {
    id: ev.id || `w2g-${idx}`,
    event_name: sanitizeAsciiHyphens(
      ev.event_name || ev.tournament_name || ev.description || (ev.event_type ? String(ev.event_type).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Reportable W-2G Event')
    ),
    venue_name: sanitizeAsciiHyphens(ev.venue_name || ev.poker_venues?.name || 'Poker Venue'),
    event_date: ev.event_date || ev.reported_at || ev.created_at || null,
    gross_winnings: grossWinnings,
    buyin_amount: buyinAmount,
    net_reportable: netReportable,
    federal_withholding: federalWithholding,
    form_reference: ev.form_reference || ev.form_id || ev.receipt_code || null,
    tin_last4: cleanLast4,
    masked_tin_label: cleanLast4 ? `TIN On File: ***-**-${cleanLast4}` : null,
    signed_at: signedAtIso,
    signed_date_label: signedDateLabel ? `Signed ${signedDateLabel}` : null,
    w2g_certified: isCertified,
  };

  for (const forbidden of SENSITIVE_TIN_KEYS) {
    delete safeRecord[forbidden];
  }

  return safeRecord;
}

// ── 4. P2-31: Calibrated P50-P80 Wait-Time Range Normalization ───────────────

export function canonicalWaitGameKey(gameType, stakes) {
  const rawGame = String(gameType || '').toLowerCase().trim();
  const normGame = GAME_ALIAS_MAP[rawGame] || rawGame || 'nlh';
  const normStakes = sanitizeAsciiHyphens(String(stakes || ''))
    .toLowerCase()
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .trim();
  return `${normGame}|||${normStakes}`;
}

function formatConfidenceLabel(pred) {
  if (typeof pred.confidence_label === 'string' && pred.confidence_label.trim()) {
    return sanitizeAsciiHyphens(pred.confidence_label.trim())
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (typeof pred.confidence_tier === 'string' && pred.confidence_tier.trim()) {
    const tier = sanitizeAsciiHyphens(pred.confidence_tier.trim()).toLowerCase();
    if (tier === 'high') return 'High Confidence';
    if (tier === 'medium' || tier === 'calibrated') return 'Calibrated';
    return 'Estimated';
  }
  const score = Number(pred.confidence);
  if (Number.isFinite(score)) {
    if (score >= 0.75) return 'High Confidence';
    if (score >= 0.5) return 'Calibrated';
    return 'Estimated';
  }
  return 'Calibrated';
}

export function formatWaitRangeRecord(pred) {
  if (!pred || typeof pred !== 'object') return null;

  const p50Raw = pred.p50_minutes ?? pred.p50 ?? null;
  const p80Raw = pred.p80_minutes ?? pred.p80 ?? null;
  const estRaw = pred.estimated_minutes ?? pred.estimated_wait ?? null;

  let p50 = p50Raw != null && Number.isFinite(Number(p50Raw)) ? Math.max(0, Math.round(Number(p50Raw))) : null;
  let p80 = p80Raw != null && Number.isFinite(Number(p80Raw)) ? Math.max(0, Math.round(Number(p80Raw))) : null;

  if ((p50 === null || p80 === null) && estRaw != null && Number.isFinite(Number(estRaw))) {
    const est = Math.max(0, Math.round(Number(estRaw)));
    if (est === 0) {
      p50 = 0;
      p80 = 0;
    } else {
      p50 = Math.max(1, Math.round(est * 0.85));
      p80 = Math.max(p50 + 5, Math.round(est * 1.35));
    }
  }

  let rangeLabel = '';
  if (typeof pred.range_label === 'string' && pred.range_label.trim()) {
    rangeLabel = sanitizeAsciiHyphens(pred.range_label.trim())
      .replace(/\bmins?\b/gi, 'Min')
      .replace(/\s*-\s*/g, '-');
  } else if (p50 !== null && p80 !== null) {
    if (p50 === 0 && p80 === 0) {
      rangeLabel = Number(pred.current_waitlist) > 0 ? '0-5 Min' : 'Immediate Seating';
    } else if (p50 === p80) {
      rangeLabel = `${p50}-${p80 + 5} Min`;
    } else {
      const lo = Math.min(p50, p80);
      const hi = Math.max(p50, p80);
      rangeLabel = `${lo}-${hi} Min`;
    }
  }

  if (!rangeLabel) return null;

  return {
    game_type: pred.game_type || 'nlh',
    stakes: pred.stakes || '',
    p50_minutes: p50,
    p80_minutes: p80,
    range_label: rangeLabel,
    confidence_label: formatConfidenceLabel(pred),
    confidence: Number.isFinite(Number(pred.confidence)) ? Number(pred.confidence) : null,
    current_waitlist: Number(pred.current_waitlist) || 0,
    tables_running: Number(pred.tables_running) || 0,
  };
}

export function normalizeWaitTimePredictions(payload) {
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : (payload || {});
  const rawList = Array.isArray(root.predictions)
    ? root.predictions
    : Array.isArray(payload?.predictions)
      ? payload.predictions
      : [];

  const byKey = {};
  for (const item of rawList) {
    const formatted = formatWaitRangeRecord(item);
    if (!formatted) continue;
    const key = canonicalWaitGameKey(item.game_type, item.stakes);
    byKey[key] = formatted;
  }
  return byKey;
}

export function matchWaitTimePrediction(predictionsByKey, gameType, stakes) {
  if (!predictionsByKey || typeof predictionsByKey !== 'object') return null;
  const key = canonicalWaitGameKey(gameType, stakes);
  return predictionsByKey[key] || null;
}

// ── 5. P2-23: Tournament Dinner-Break Pre-Order Payload ──────────────────────

export const DINNER_PICKUP_WAVES = [
  { value: 'Wave 1', label: 'Wave 1' },
  { value: 'Wave 2', label: 'Wave 2' },
  { value: 'Wave 3', label: 'Wave 3' },
];

export const DINNER_PAYMENT_METHODS = [
  { value: 'comps', label: 'Use Comps' },
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'cash_at_counter', label: 'Cash At Counter' },
];

export function buildDinnerPreorderPayload({
  tournamentId,
  venueId,
  pickupWave,
  paymentMethod,
  notes,
  cartEntries,
} = {}) {
  const cleanTournamentId = String(tournamentId || '').trim();
  if (!cleanTournamentId || !/^[A-Za-z0-9_-]{1,64}$/.test(cleanTournamentId)) {
    return { ok: false, error: 'Select Or Enter A Valid Active Tournament ID' };
  }

  const validWaves = new Set(DINNER_PICKUP_WAVES.map((w) => w.value));
  if (!validWaves.has(pickupWave)) {
    return { ok: false, error: 'Select A Valid Dinner Pickup Wave' };
  }

  const validPayments = new Set(DINNER_PAYMENT_METHODS.map((p) => p.value));
  if (!validPayments.has(paymentMethod)) {
    return { ok: false, error: 'Select A Valid Payment Method' };
  }

  const items = Array.isArray(cartEntries)
    ? cartEntries.filter((e) => e?.item && Number(e.qty) > 0)
    : [];
  if (items.length === 0) {
    return { ok: false, error: 'Select At Least One Menu Item For Dinner Break' };
  }

  const formattedItems = items.map(({ item, qty }) => ({
    menu_item_id: item.id,
    id: item.id,
    name: sanitizeAsciiHyphens(item.name),
    qty: Number(qty),
    quantity: Number(qty),
    price: Number(item.price) || 0,
    price_cents: Math.round((Number(item.price) || 0) * 100),
  }));

  const cleanNotes = notes ? sanitizeAsciiHyphens(String(notes).trim()).slice(0, 180) : '';

  return {
    ok: true,
    tournamentId: cleanTournamentId,
    endpoint: `/api/commander/tournaments/${encodeURIComponent(cleanTournamentId)}/dinner-preorders`,
    payload: {
      venue_id: venueId != null && String(venueId).trim() !== ''
        ? (Number.isFinite(Number(venueId)) ? Number(venueId) : String(venueId).trim())
        : undefined,
      pickup_wave: pickupWave,
      wave: pickupWave,
      payment_method: paymentMethod,
      notes: cleanNotes || undefined,
      items: formattedItems,
      menu_items: formattedItems,
    },
  };
}
