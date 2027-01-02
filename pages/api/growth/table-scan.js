/**
 * GET & POST /api/growth/table-scan
 * ============================================================================
 * Viral B2B2C Table QR Scan, Synchronized Pocket Blind Clock & Guest VAPID Push API
 *
 * Powers:
 *  - Live TV/Projector Tournament & Cash/Bomb-Pot Clock QR scans (`/tv/[code]`)
 *  - Printable Physical QR Table-Tent scans (`/table-tent/[code]` -> `/table-scan/[code]`)
 *  - Guest Pocket-Clock VAPID Web Push subscription enrollment (`subscribe_push` / `unsubscribe_push`)
 *
 * Privacy law: `GET` NEVER reads or exposes private host `city, state, email, phone_e164`
 * from `growth_captured_leads`. Public charity fundraiser locations come strictly
 * from `growth_charity_events` (`is_public = true`).
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  ALLOWED_QR_SCAN_SURFACES,
  assignAndBalanceMultiTableSeats,
  buildClubArenaWarmupUrl,
  calculateHomeGamePlan,
  evaluateCaptureBotSignals,
  generateTableCode,
  inferVerticalFromTableCode,
  normalizeCircuitCode,
  normalizeGrowthLang,
  normalizePhoneE164,
  normalizeQrScanSurface,
  sanitizeCsvFormulaInjection,
  sanitizeHttpUrl,
  toDbGrowthVertical,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  generateSeatRequestId,
  hashHostPin,
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
  verifyHostPin,
  verifyRollCallRsvpToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import * as growthLifecycleMod from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import { vapidConfig } from '../../../src/lib/push/web-push.js';
import { validatePushEndpoint, validatePushKeys } from '../../../src/lib/push/push-endpoint.js';
import { isHeadlineListingCode, onlyShownCharityListings } from '../../../src/lib/growth/publicCharityListings.mjs';

const { broadcastTableWebPush } = growthLifecycleMod;

const CODE_RE = /^[A-Z0-9-]{4,24}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_CLOCK_COLUMNS =
  'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, payout_structure, podium_winners, club_arena_rescue_url, rescue_announced_at, last_recap_at, game_mode, bomb_pot_interval_minutes, bomb_pot_remaining_seconds, cash_stakes_label, rebuy_count, bounty_amount_dollars, seat_assignments, cash_ledger, sponsor_banners, circuit_code, is_public_league, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, listing_origin, source_url, online_warmup_club_url, updated_at';

const TRACKED_NON_DIRECT_SURFACES = new Set(['qr_tent', 'tv_bug', 'obs_overlay', 'brag_card', 'qr_flyer']);

function cleanSafeTableSponsorText(raw, maxLen = 140) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return sanitizeCsvFormulaInjection(cleaned).slice(0, maxLen);
}

function sanitizePublicScanPendingPledges(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p) => p && typeof p === 'object' && p.status !== 'rejected')
    .slice(-30)
    .map((p) => ({
      id: String(p.id || '').slice(0, 64),
      sponsorName: String(p.sponsorName || p.businessName || 'Sponsor').slice(0, 140),
      businessName: String(p.businessName || p.sponsorName || 'Sponsor').slice(0, 140),
      tierLabel: p.tierLabel ? String(p.tierLabel).slice(0, 80) : 'Table Sponsor',
      pledgeDollars: Number(p.pledgeDollars || 0),
      ...(p.websiteUrl ? { websiteUrl: sanitizeHttpUrl(p.websiteUrl, 240) } : {}),
      status: p.status === 'approved' ? 'approved' : 'pending',
      ...(p.submittedAt ? { submittedAt: p.submittedAt } : {}),
      ...(p.approvedAt ? { approvedAt: p.approvedAt } : {}),
    }));
}

async function computeAndPersistBalancedSeatForTable(
  adm,
  {
    parentTableCode,
    excludeLeadId = null,
    playerKey,
    displayName,
    hostMaxSeats = 9,
    persistTargetLeadId = null,
  }
) {
  if (!parentTableCode || !playerKey) {
    return { assignedTableNumber: null, assignedSeatNumber: null };
  }
  const n = Number(hostMaxSeats);
  const maxPerTable = Number.isFinite(n) && n >= 2 && n <= 10 ? Math.round(n) : 9;
  const { data: confirmedRows, error: confRowsErr } = await adm
    .from('growth_captured_leads')
    .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
    .eq('parent_table_code', parentTableCode)
    .eq('seat_status', 'confirmed')
    .order('created_at', { ascending: true })
    .limit(500);

  if (confRowsErr) {
    return { assignedTableNumber: 1, assignedSeatNumber: 1 };
  }

  const peers = (Array.isArray(confirmedRows) ? confirmedRows : []).filter(
    (r) => r?.id && r.id !== excludeLeadId
  );

  let runningAssignments = [];
  const rowByKey = new Map();
  for (const peer of peers) {
    const pKey = String(peer.contact_key || peer.id).trim().toLowerCase();
    rowByKey.set(pKey, peer);
    if (peer.assigned_table_number && peer.assigned_seat_number) {
      runningAssignments.push({
        playerKey: pKey,
        displayName: peer.display_name || 'Player',
        tableNumber: peer.assigned_table_number,
        seatNumber: peer.assigned_seat_number,
      });
    } else {
      runningAssignments = assignAndBalanceMultiTableSeats({
        existingAssignments: runningAssignments,
        newPlayer: { playerKey: pKey, displayName: peer.display_name || 'Player' },
        maxPerTable,
      }).assignments;
    }
  }

  const normNewKey = String(playerKey).trim().toLowerCase();
  const balance = assignAndBalanceMultiTableSeats({
    existingAssignments: runningAssignments,
    newPlayer: { playerKey: normNewKey, displayName: displayName || 'Player' },
    maxPerTable,
  });

  const assignedTableNumber = balance.newlySeated?.tableNumber ?? 1;
  const assignedSeatNumber = balance.newlySeated?.seatNumber ?? 1;
  const nowIso = new Date().toISOString();

  for (const finalSeat of balance.assignments) {
    if (finalSeat.playerKey === normNewKey) continue;
    const peer = rowByKey.get(finalSeat.playerKey);
    if (
      peer &&
      (peer.assigned_table_number !== finalSeat.tableNumber ||
        peer.assigned_seat_number !== finalSeat.seatNumber)
    ) {
      const { data: peerUpd, error: peerErr } = await adm
        .from('growth_captured_leads')
        .update({
          assigned_table_number: finalSeat.tableNumber,
          assigned_seat_number: finalSeat.seatNumber,
          updated_at: nowIso,
        })
        .eq('id', peer.id)
        .select('id');
      if (peerErr) void peerUpd;
    }
  }

  if (persistTargetLeadId) {
    const { data: selfUpd, error: selfErr } = await adm
      .from('growth_captured_leads')
      .update({
        assigned_table_number: assignedTableNumber,
        assigned_seat_number: assignedSeatNumber,
        updated_at: nowIso,
      })
      .eq('id', persistTargetLeadId)
      .select('id');
    if (selfErr) void selfUpd;
  }

  return { assignedTableNumber, assignedSeatNumber };
}

async function promoteOldestWaitlistPlayerWithBalancedSeat(adm, tableCode, hostMaxSeats = 9) {
  if (!tableCode) return null;
  const { data: nextWait, error: waitErr } = await adm
    .from('growth_captured_leads')
    .select('id, contact_key, display_name')
    .eq('parent_table_code', tableCode)
    .eq('seat_status', 'waitlist')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (waitErr || !nextWait?.id) return null;

  const nowIso = new Date().toISOString();
  const { data: promRows, error: promErr } = await adm
    .from('growth_captured_leads')
    .update({ seat_status: 'confirmed', updated_at: nowIso })
    .eq('id', nextWait.id)
    .eq('seat_status', 'waitlist')
    .select('id, contact_key, display_name');

  const promRow = Array.isArray(promRows) ? promRows[0] : promRows;
  if (promErr || !promRow?.id) return null;

  const seatDraw = await computeAndPersistBalancedSeatForTable(adm, {
    parentTableCode: tableCode,
    excludeLeadId: promRow.id,
    playerKey: promRow.contact_key || promRow.id,
    displayName: promRow.display_name || 'Player',
    hostMaxSeats,
    persistTargetLeadId: promRow.id,
  });

  await broadcastTableWebPush(adm, tableCode, {
    title: `Seat Open At Table ${tableCode}`,
    body: `${promRow.display_name || 'Waitlisted Player'} Promoted To Table ${seatDraw.assignedTableNumber || 1}, Seat ${seatDraw.assignedSeatNumber || 1}.`,
    url: `/table-scan/${encodeURIComponent(tableCode)}`,
    tag: `waitlist-promoted-${tableCode}`,
    data: {
      promotedLeadId: promRow.id,
      assignedTableNumber: seatDraw.assignedTableNumber,
      assignedSeatNumber: seatDraw.assignedSeatNumber,
    },
  }).catch(() => null);

  return {
    ...promRow,
    assigned_table_number: seatDraw.assignedTableNumber,
    assigned_seat_number: seatDraw.assignedSeatNumber,
  };
}

function normalizeScanSurfaceMap(rawMap) {
  const src = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap) ? rawMap : {};
  const out = {};
  for (const key of ALLOWED_QR_SCAN_SURFACES) {
    out[key] = Math.max(0, Math.round(Number(src[key]) || 0));
  }
  return out;
}

function unpackClockRowForTableScan(clockRow) {
  const cleanPayouts = [];
  let embeddedMeta = null;
  if (Array.isArray(clockRow?.payout_structure)) {
    for (const item of clockRow.payout_structure) {
      if (item && typeof item === 'object' && item.__clockMeta === true) {
        embeddedMeta = item;
      } else if (item && typeof item === 'object') {
        cleanPayouts.push(item);
      }
    }
  }
  const sourceMeta =
    (clockRow?.metadata && typeof clockRow.metadata === 'object' && !Array.isArray(clockRow.metadata)
      ? clockRow.metadata
      : null) ||
    embeddedMeta ||
    {};
  return { cleanPayouts, embeddedMeta, sourceMeta };
}

function incrementPackedClockScanMeta(clockRow, cleanSrc) {
  const { cleanPayouts, embeddedMeta, sourceMeta } = unpackClockRowForTableScan(clockRow);
  const bySurface = normalizeScanSurfaceMap(sourceMeta.qr_scans_by_surface);
  bySurface[cleanSrc] = (bySurface[cleanSrc] || 0) + 1;
  const surfaceSum = Object.values(bySurface).reduce((acc, n) => acc + n, 0);
  const prevTotal = Math.max(0, Math.round(Number(sourceMeta.qr_scans_total) || 0));
  const nextTotal = Math.max(surfaceSum, prevTotal + 1);

  const preservedMeta = {
    ...(embeddedMeta || sourceMeta),
    __clockMeta: true,
    seat_requests: Array.isArray(sourceMeta.seat_requests) ? sourceMeta.seat_requests : [],
    rebuy_count: Math.max(Number(clockRow?.rebuy_count || 0), Number(sourceMeta.rebuy_count || 0)),
    addon_count: Math.max(0, Number(sourceMeta.addon_count || 0)),
    bounty_claims_approved: Math.max(0, Number(sourceMeta.bounty_claims_approved || 0)),
    player_bounties:
      sourceMeta.player_bounties &&
      typeof sourceMeta.player_bounties === 'object' &&
      !Array.isArray(sourceMeta.player_bounties)
        ? sourceMeta.player_bounties
        : {},
    qr_scans_total: nextTotal,
    qr_scans_by_surface: bySurface,
  };

  return [...cleanPayouts, preservedMeta];
}

function sanitizePublicLiveClock(clockRow, hostLead = null) {
  if (!clockRow || typeof clockRow !== 'object') return null;
  const { cleanPayouts, sourceMeta } = unpackClockRowForTableScan(clockRow);
  const hostTc =
    hostLead?.tool_config && typeof hostLead.tool_config === 'object' && !Array.isArray(hostLead.tool_config)
      ? hostLead.tool_config
      : null;

  const bySurface = normalizeScanSurfaceMap(sourceMeta.qr_scans_by_surface);
  const surfaceSum = Object.values(bySurface).reduce((acc, n) => acc + n, 0);
  const qrScansTotal = Math.max(
    surfaceSum,
    Math.max(0, Math.round(Number(sourceMeta.qr_scans_total) || 0))
  );

  const circuitCode =
    normalizeCircuitCode(
      sourceMeta.circuit_code ?? sourceMeta.circuitCode ?? hostTc?.circuitCode
    ) || null;
  const isPublicLeague =
    typeof sourceMeta.is_public_league === 'boolean'
      ? sourceMeta.is_public_league
      : typeof sourceMeta.isPublicLeague === 'boolean'
        ? sourceMeta.isPublicLeague
        : typeof hostTc?.isPublicLeague === 'boolean'
          ? hostTc.isPublicLeague
          : Boolean(clockRow.vertical === 'bar_leagues' || hostLead?.vertical === 'bar_leagues');
  const leagueCity =
    typeof (sourceMeta.league_city ?? sourceMeta.leagueCity ?? hostTc?.leagueCity) === 'string' &&
    String(sourceMeta.league_city ?? sourceMeta.leagueCity ?? hostTc?.leagueCity).trim()
      ? String(sourceMeta.league_city ?? sourceMeta.leagueCity ?? hostTc?.leagueCity).trim().slice(0, 80)
      : null;
  const leagueState =
    typeof (sourceMeta.league_state ?? sourceMeta.leagueState ?? hostTc?.leagueState) === 'string' &&
    String(sourceMeta.league_state ?? sourceMeta.leagueState ?? hostTc?.leagueState).trim()
      ? String(sourceMeta.league_state ?? sourceMeta.leagueState ?? hostTc?.leagueState)
          .trim()
          .toUpperCase()
          .slice(0, 32)
      : null;
  const rawSpots = Number(
    sourceMeta.qualifying_spots ?? sourceMeta.qualifyingSpots ?? hostTc?.qualifyingSpots
  );
  const qualifyingSpots =
    Number.isFinite(rawSpots) && rawSpots >= 1
      ? Math.max(1, Math.min(500, Math.round(rawSpots)))
      : 9;
  const rawChampDate = String(
    sourceMeta.championship_date ?? sourceMeta.championshipDate ?? hostTc?.championshipDate ?? ''
  ).trim();
  const championshipDate = /^\d{4}-\d{2}-\d{2}$/.test(rawChampDate) ? rawChampDate : null;
  const activeBreak =
    sourceMeta.active_break &&
    typeof sourceMeta.active_break === 'object' &&
    !Array.isArray(sourceMeta.active_break)
      ? sourceMeta.active_break
      : null;
  const sessionNumber = Math.max(1, Math.round(Number(sourceMeta.session_number) || 1));

  // Strictly construct publicMeta WITHOUT host_pin_hash or assistant_pin_hash
  const publicMeta = {
    seat_requests: Array.isArray(sourceMeta.seat_requests) ? sourceMeta.seat_requests : [],
    pending_sponsor_pledges: sanitizePublicScanPendingPledges(sourceMeta.pending_sponsor_pledges),
    rebuy_count: Math.max(Number(clockRow.rebuy_count || 0), Number(sourceMeta.rebuy_count || 0)),
    addon_count: Math.max(0, Number(sourceMeta.addon_count || 0)),
    bounty_claims_approved: Math.max(0, Number(sourceMeta.bounty_claims_approved || 0)),
    player_bounties:
      sourceMeta.player_bounties &&
      typeof sourceMeta.player_bounties === 'object' &&
      !Array.isArray(sourceMeta.player_bounties)
        ? sourceMeta.player_bounties
        : {},
    qr_scans_total: qrScansTotal,
    qr_scans_by_surface: bySurface,
    circuit_code: circuitCode,
    is_public_league: isPublicLeague,
    league_city: leagueCity,
    league_state: leagueState,
    qualifying_spots: qualifyingSpots,
    championship_date: championshipDate,
    active_break: activeBreak,
    session_number: sessionNumber,
  };

  const clonedRow = { ...clockRow };
  delete clonedRow.host_pin_hash;
  delete clonedRow.assistant_pin_hash;
  delete clonedRow.host_lead_id;

  const rescueUrl = clonedRow.club_arena_rescue_url ?? null;
  const onlineWarmupUrl = clonedRow.online_warmup_club_url ?? null;
  const rescueAnnouncedAt = clonedRow.rescue_announced_at ?? null;
  const lastRecapAt = clonedRow.last_recap_at ?? null;
  const cashStakes = clonedRow.cash_stakes_label ?? null;

  return {
    ...clonedRow,
    club_arena_rescue_url: rescueUrl,
    clubArenaRescueUrl: rescueUrl,
    online_warmup_club_url: onlineWarmupUrl,
    onlineWarmupClubUrl: onlineWarmupUrl,
    rescue_announced_at: rescueAnnouncedAt,
    rescueAnnouncedAt,
    last_recap_at: lastRecapAt,
    lastRecapAt,
    cash_stakes_label: cashStakes,
    cashStakesLabel: cashStakes,
    rebuy_count: publicMeta.rebuy_count,
    payout_structure: cleanPayouts,
    metadata: publicMeta,
  };
}

function buildClockExtraFields(
  safeClock,
  sponsorSlots = [],
  onlineWarmupClubUrl = null,
  fallbackSponsorBanners = []
) {
  const rescueUrl = safeClock?.club_arena_rescue_url || null;
  const resolvedWarmupUrl = onlineWarmupClubUrl || safeClock?.online_warmup_club_url || null;
  const rescueAnnouncedAt = safeClock?.rescue_announced_at || null;
  const cashStakesLabel = safeClock?.cash_stakes_label || null;
  const resolvedSponsorBanners =
    Array.isArray(safeClock?.sponsor_banners) && safeClock.sponsor_banners.length > 0
      ? safeClock.sponsor_banners
      : Array.isArray(fallbackSponsorBanners)
        ? fallbackSponsorBanners
        : [];
  return {
    gameMode: safeClock?.game_mode || 'tournament',
    bombPotIntervalMinutes: safeClock?.bomb_pot_interval_minutes ?? 30,
    bombPotRemainingSeconds: safeClock?.bomb_pot_remaining_seconds ?? 1800,
    cash_stakes_label: cashStakesLabel,
    cashStakesLabel,
    rebuyCount: safeClock?.rebuy_count ?? 0,
    bountyAmountDollars: safeClock?.bounty_amount_dollars ?? 0,
    club_arena_rescue_url: rescueUrl,
    clubArenaRescueUrl: rescueUrl,
    online_warmup_club_url: resolvedWarmupUrl,
    onlineWarmupClubUrl: resolvedWarmupUrl,
    rescue_announced_at: rescueAnnouncedAt,
    rescueAnnouncedAt,
    lastRecapAt: safeClock?.last_recap_at || null,
    seatAssignments: Array.isArray(safeClock?.seat_assignments) ? safeClock.seat_assignments : [],
    cashLedger: Array.isArray(safeClock?.cash_ledger) ? safeClock.cash_ledger : [],
    sponsorBanners: resolvedSponsorBanners,
    sponsorSlots,
  };
}

function buildTopLevelClockAliases(safeClock, onlineWarmupClubUrl = null) {
  const rescueUrl = safeClock?.club_arena_rescue_url || null;
  const resolvedWarmupUrl = onlineWarmupClubUrl || safeClock?.online_warmup_club_url || null;
  const rescueAnnouncedAt = safeClock?.rescue_announced_at || null;
  const cashStakesLabel = safeClock?.cash_stakes_label || null;
  return {
    club_arena_rescue_url: rescueUrl,
    clubArenaRescueUrl: rescueUrl,
    online_warmup_club_url: resolvedWarmupUrl,
    onlineWarmupClubUrl: resolvedWarmupUrl,
    rescue_announced_at: rescueAnnouncedAt,
    rescueAnnouncedAt,
    cash_stakes_label: cashStakesLabel,
    cashStakesLabel,
  };
}

async function resolveVerifiedTablePlayerLead(
  adm,
  {
    tableCode,
    captureToken = '',
    playerPassCode = '',
    selectCols = 'id, table_code, parent_table_code, seat_status, contact_key, display_name, assigned_table_number, assigned_seat_number',
  }
) {
  const tokenHash = captureToken ? hashProgressiveCaptureToken(captureToken) : null;
  const rawPass = typeof playerPassCode === 'string' ? playerPassCode.trim().toUpperCase() : '';
  const cleanPassCode = CODE_RE.test(rawPass) ? rawPass : null;

  if (tokenHash) {
    const { data: tokLead, error: tokErr } = await adm
      .from('growth_captured_leads')
      .select(selectCols)
      .eq('capture_token_hash', tokenHash)
      .maybeSingle();
    if (!tokErr && tokLead?.id) {
      if (
        !tableCode ||
        !tokLead.parent_table_code ||
        tokLead.parent_table_code === tableCode ||
        tokLead.table_code === tableCode
      ) {
        return tokLead;
      }
    }
  }

  if (cleanPassCode) {
    let passQuery = adm
      .from('growth_captured_leads')
      .select(selectCols)
      .eq('table_code', cleanPassCode);
    if (tableCode) {
      passQuery = passQuery.eq('parent_table_code', tableCode);
    }
    const { data: passLead, error: passErr } = await passQuery.maybeSingle();
    if (!passErr && passLead?.id) {
      return passLead;
    }
  }

  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable' });
    }

    // A headline our harvester saved is not a table anyone can join, sponsor or watch.
    const headlineCode = req.method === 'GET' ? req.query?.code : req.body?.tableCode || req.body?.code;
    if (headlineCode && (await isHeadlineListingCode(adm, headlineCode))) {
      return res.status(404).json({ error: 'Table Not Found.' });
    }

    if (req.method === 'GET') {
      const code = String(req.query.code || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }

      const [
        { data: charity, error: charErr },
        { data: hostLead, error: hostErr },
        { data: liveClock, error: clockErr },
        { count: confirmedCount, error: confErr },
        { count: waitlistCount, error: waitErr },
      ] = await Promise.all([
        onlyShownCharityListings(
          adm
            .from('growth_charity_events')
            .select('slug, table_code, organization_name, event_title, city, state, cobrand_vendor_name, online_warmup_enabled, blind_structure, rsvp_player_count, expected_players, prize_mode, sponsor_slots')
            .eq('table_code', code)
        ).maybeSingle(),
        // NEVER select city, state, email, or phone_e164 from growth_captured_leads on a public route.
        adm
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, display_name, organization_name, preferred_game, max_seats, recurrence_rule, recurrence_weekday, converted_user_id, meta_capi_qualified_sent_at, created_at, tool_config'
          )
          .eq('table_code', code)
          .maybeSingle(),
        adm
          .from('growth_live_clocks')
          .select(PUBLIC_CLOCK_COLUMNS)
          .eq('table_code', code)
          .maybeSingle(),
        adm
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .eq('parent_table_code', code)
          .eq('seat_status', 'confirmed'),
        adm
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .eq('parent_table_code', code)
          .eq('seat_status', 'waitlist'),
      ]);

      let effectiveLiveClock = !clockErr && liveClock ? liveClock : null;
      const rawSrcParam = typeof req.query.src === 'string' ? req.query.src.trim().toLowerCase() : '';
      const shouldTrackScan =
        req.query.track === '1' || TRACKED_NON_DIRECT_SURFACES.has(rawSrcParam);

      if (shouldTrackScan) {
        const cleanSrc = normalizeQrScanSurface(rawSrcParam);
        const nowIso = new Date().toISOString();

        if (typeof adm.rpc === 'function') {
          try {
            const { data: rpcScan, error: rpcScanErr } = await adm.rpc('fn_growth_record_qr_scan', {
              p_table_code: code,
              p_surface: cleanSrc,
            });
            const rpcObj = Array.isArray(rpcScan) ? rpcScan[0] : rpcScan;
            if (!rpcScanErr && rpcObj && typeof rpcObj === 'object' && rpcObj.ok !== false) {
              const unpackedRpc = unpackClockRowForTableScan(rpcObj);
              const rpcTotal = Math.max(
                0,
                Math.round(
                  Number(
                    rpcObj.qr_scans_total ??
                      rpcObj.qr_scans_count ??
                      unpackedRpc.sourceMeta?.qr_scans_total
                  ) || 1
                )
              );
              const rpcBySurface = normalizeScanSurfaceMap(
                rpcObj.qr_scans_by_surface ?? unpackedRpc.sourceMeta?.qr_scans_by_surface
              );
              if (!effectiveLiveClock) {
                const { data: refreshedClock, error: refErr } = await adm
                  .from('growth_live_clocks')
                  .select(PUBLIC_CLOCK_COLUMNS)
                  .eq('table_code', code)
                  .maybeSingle();
                if (!refErr && refreshedClock) {
                  effectiveLiveClock = refreshedClock;
                } else {
                  effectiveLiveClock = {
                    table_code: code,
                    vertical: toDbGrowthVertical(
                      (!hostErr && hostLead?.vertical) ||
                        (!charErr && charity ? 'charities' : inferVerticalFromTableCode(code, 'home_games'))
                    ),
                    event_title:
                      (!charErr && charity?.event_title) ||
                      (!hostErr && hostLead?.organization_name) ||
                      'Verified Poker Table',
                    max_seats:
                      (!hostErr && hostLead?.max_seats) ||
                      (!charErr && charity?.expected_players) ||
                      9,
                    qr_scans_count: rpcTotal,
                    payout_structure: [
                      {
                        __clockMeta: true,
                        qr_scans_total: rpcTotal,
                        qr_scans_by_surface: rpcBySurface,
                      },
                    ],
                    updated_at: nowIso,
                  };
                }
              } else {
                const { cleanPayouts, embeddedMeta, sourceMeta } =
                  unpackClockRowForTableScan(effectiveLiveClock);
                const mergedMeta = {
                  ...(embeddedMeta || sourceMeta),
                  __clockMeta: true,
                  qr_scans_total: rpcTotal,
                  qr_scans_by_surface: rpcBySurface,
                };
                effectiveLiveClock = {
                  ...effectiveLiveClock,
                  qr_scans_count: rpcTotal,
                  payout_structure: [...cleanPayouts, mergedMeta],
                  updated_at: nowIso,
                };
              }
            }
          } catch {
            /* non-fatal QR scan RPC telemetry */
          }
        } else {
          const seedClock = effectiveLiveClock || {
            table_code: code,
            vertical: toDbGrowthVertical(
              (!hostErr && hostLead?.vertical) ||
                (!charErr && charity ? 'charities' : inferVerticalFromTableCode(code, 'home_games'))
            ),
            event_title:
              (!charErr && charity?.event_title) ||
              (!hostErr && hostLead?.organization_name) ||
              'Verified Poker Table',
            max_seats:
              (!hostErr && hostLead?.max_seats) ||
              (!charErr && charity?.expected_players) ||
              9,
            payout_structure: [],
            qr_scans_count: 0,
          };
          const nextPacked = incrementPackedClockScanMeta(seedClock, cleanSrc);
          const packedMeta = Array.isArray(nextPacked)
            ? nextPacked.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
            : null;
          const nextQrScansTotal = Math.max(
            0,
            Math.round(Number(packedMeta?.qr_scans_total ?? seedClock.qr_scans_count) || 0)
          );
          effectiveLiveClock = {
            ...seedClock,
            payout_structure: nextPacked,
            qr_scans_count: nextQrScansTotal,
            updated_at: nowIso,
          };
          try {
            if (liveClock) {
              const { data: scanUpd, error: scanUpdErr } = await adm
                .from('growth_live_clocks')
                .update({
                  payout_structure: nextPacked,
                  qr_scans_count: nextQrScansTotal,
                  updated_at: nowIso,
                })
                .eq('table_code', code)
                .select('table_code');
              if (scanUpdErr) void scanUpd;
            } else {
              const { data: scanUps, error: scanUpsErr } = await adm
                .from('growth_live_clocks')
                .upsert(effectiveLiveClock, { onConflict: 'table_code' })
                .select('table_code');
              if (scanUpsErr) void scanUps;
            }
          } catch {
            /* best-effort non-fatal QR scan fallback write */
          }
        }
      }

      const safeClock = effectiveLiveClock
        ? sanitizePublicLiveClock(effectiveLiveClock, !hostErr ? hostLead : null)
        : null;

      // Phase 11 #16: Fire Meta CAPI QualifiedLead once when table qr_scans_count >= 3
      const observedQrScansCount = Math.max(
        Number(safeClock?.qr_scans_count || 0),
        Number(safeClock?.metadata?.qr_scans_total || 0)
      );
      if (
        observedQrScansCount >= 3 &&
        !hostErr &&
        hostLead?.id &&
        !hostLead.meta_capi_qualified_sent_at &&
        typeof growthLifecycleMod.emitGrowthQualifiedLeadCapiOnce === 'function'
      ) {
        await growthLifecycleMod
          .emitGrowthQualifiedLeadCapiOnce(adm, hostLead, {
            trigger: 'qr_scans_3',
            qrScansCount: observedQrScansCount,
          })
          .catch(() => null);
      }

      const safeConfirmed = confErr ? 0 : Number(confirmedCount || 0);
      const safeWaitlist = waitErr ? 0 : Number(waitlistCount || 0);
      const inboundSmsNumber = String(
        process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || ''
      ).trim();
      const vapidPublicKey = vapidConfig().publicKey || null;
      const leagueUrl = `/league/${code}`;
      const tvUrl = `/tv/${code}`;
      const hostTcSponsors =
        !hostErr && Array.isArray(hostLead?.tool_config?.sponsorBanners)
          ? hostLead.tool_config.sponsorBanners.filter((b) => b && typeof b === 'object').slice(0, 20)
          : [];
      const sponsorSlots =
        !charErr && Array.isArray(charity?.sponsor_slots) && charity.sponsor_slots.length > 0
          ? sanitizePublicScanPendingPledges(charity.sponsor_slots)
          : Array.isArray(safeClock?.sponsor_banners) && safeClock.sponsor_banners.length > 0
            ? safeClock.sponsor_banners
            : hostTcSponsors;
      const resolvedOnlineWarmupUrl =
        safeClock?.online_warmup_club_url ||
        (!charErr && charity?.online_warmup_enabled
          ? buildClubArenaWarmupUrl({
              tableCode: code,
              format: 'NLH',
              maxSeats: 9,
              includeHorses: true,
              eventTitle: charity.event_title,
            })
          : null);
      const clockExtras = buildClockExtraFields(
        safeClock,
        sponsorSlots,
        resolvedOnlineWarmupUrl,
        hostTcSponsors
      );
      const topClockAliases = buildTopLevelClockAliases(safeClock, resolvedOnlineWarmupUrl);

      if (!charErr && charity) {
        const maxSeats = safeClock?.max_seats || (!hostErr && hostLead?.max_seats) || charity.expected_players || 60;
        const seatsTaken = Math.max(Number(charity.rsvp_player_count || 0), safeConfirmed);
        return res.status(200).json({
          ok: true,
          liveClock: safeClock,
          ...topClockAliases,
          seatsTaken,
          waitlistCount: safeWaitlist,
          maxSeats,
          inboundSmsNumber,
          vapidPublicKey,
          leagueUrl,
          tvUrl,
          sponsorSlots,
          table: {
            tableCode: charity.table_code,
            title: charity.event_title,
            hostName: charity.organization_name,
            cobrandVendorName: charity.cobrand_vendor_name || null,
            city: charity.city,
            state: charity.state,
            vertical: 'charities',
            charitySlug: charity.slug,
            prizeMode: charity.prize_mode || 'cash_split',
            checkedInPlayers: seatsTaken,
            seatsTaken,
            waitlistCount: safeWaitlist,
            maxSeats,
            leagueUrl,
            tvUrl,
            ...clockExtras,
            blindLevels:
              Array.isArray(safeClock?.blind_structure) && safeClock.blind_structure.length > 0
                ? safeClock.blind_structure
                : Array.isArray(charity.blind_structure) && charity.blind_structure.length > 0
                  ? charity.blind_structure
                  : calculateHomeGamePlan({ players: 54, buyIn: 100 }).blindLevels,
          },
        });
      }

      const defaultPlan = calculateHomeGamePlan({ players: 9, buyIn: 40 });

      if (!hostErr && hostLead) {
        const cfg = hostLead.tool_config || {};
        const maxSeats = safeClock?.max_seats || hostLead.max_seats || 9;
        return res.status(200).json({
          ok: true,
          liveClock: safeClock,
          ...topClockAliases,
          seatsTaken: safeConfirmed,
          waitlistCount: safeWaitlist,
          maxSeats,
          inboundSmsNumber,
          vapidPublicKey,
          leagueUrl,
          tvUrl,
          sponsorSlots,
          table: {
            tableCode: hostLead.table_code,
            title:
              safeClock?.event_title ||
              hostLead.organization_name ||
              (hostLead.display_name ? `${hostLead.display_name}'s Poker Table` : 'Verified Live Poker Table'),
            hostName: hostLead.display_name || hostLead.organization_name || 'Verified Host',
            cobrandVendorName: safeClock?.cobrand_vendor_name || cfg.cobrandVendorName || null,
            city: null,
            state: null,
            vertical: hostLead.vertical,
            preferredGame: hostLead.preferred_game || 'NLH',
            recurrenceRule: hostLead.recurrence_rule || 'none',
            recurrenceWeekday: hostLead.recurrence_weekday ?? null,
            checkedInPlayers: safeConfirmed,
            seatsTaken: safeConfirmed,
            waitlistCount: safeWaitlist,
            maxSeats,
            leagueUrl,
            tvUrl,
            ...clockExtras,
            blindLevels:
              Array.isArray(safeClock?.blind_structure) && safeClock.blind_structure.length > 0
                ? safeClock.blind_structure
                : Array.isArray(cfg.blindLevels) && cfg.blindLevels.length > 0
                  ? cfg.blindLevels
                  : defaultPlan.blindLevels,
          },
        });
      }

      // Ad-hoc live clock code fallback so physical/TV QR scans never 404 mid-game
      const fallbackMax = safeClock?.max_seats || 9;
      const fallbackVertical = inferVerticalFromTableCode(code, 'home_games');
      return res.status(200).json({
        ok: true,
        liveClock: safeClock,
        ...topClockAliases,
        seatsTaken: safeConfirmed,
        waitlistCount: safeWaitlist,
        maxSeats: fallbackMax,
        inboundSmsNumber,
        vapidPublicKey,
        leagueUrl,
        tvUrl,
        sponsorSlots,
        table: {
          tableCode: code,
          title: safeClock?.event_title || 'Live Tournament Clock And Seat Check-In',
          hostName: 'Smarter.Poker Live Table',
          cobrandVendorName: safeClock?.cobrand_vendor_name || null,
          city: null,
          state: null,
          vertical: fallbackVertical,
          preferredGame: 'NLH / PLO',
          checkedInPlayers: safeConfirmed,
          seatsTaken: safeConfirmed,
          waitlistCount: safeWaitlist,
          maxSeats: fallbackMax,
          leagueUrl,
          tvUrl,
          ...clockExtras,
          blindLevels:
            Array.isArray(safeClock?.blind_structure) && safeClock.blind_structure.length > 0
              ? safeClock.blind_structure
              : defaultPlan.blindLevels,
        },
      });
    }

    // POST: Guest Web Push subscription enrollment, Sponsor Self-Intake/Approval, or Player check-in from QR scan
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    // ── Phase 11 #11: Guest-to-Sponsor Self-Intake (`submit_guest_sponsor_pledge`) ──
    if (action === 'submit_guest_sponsor_pledge') {
      const code = String(body.tableCode || body.code || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }
      const spBot = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!spBot.ok) {
        return res.status(400).json({ error: spBot.error, reason: spBot.reason });
      }
      const sponsorName = cleanSafeTableSponsorText(
        body.sponsorName || body.businessName || body.companyName,
        140
      );
      if (!sponsorName || sponsorName.length < 2) {
        return res.status(400).json({ error: 'Sponsor Or Business Name Is Required.' });
      }
      const spContact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
      if (!spContact.ok) {
        return res.status(400).json({ error: spContact.error, suggestion: spContact.suggestion });
      }
      const supVals = [spContact.email, spContact.phoneE164].filter(Boolean);
      if (supVals.length > 0) {
        const { data: supHit, error: supErr } = await adm
          .from('growth_suppressions')
          .select('id')
          // in-list: bounded max 2 normalized email/phone values on table-scan sponsor intake
          .in('normalized_value', supVals.slice(0, 2))
          .limit(1);
        if (supErr) {
          return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
        }
        if (Array.isArray(supHit) && supHit.length > 0) {
          return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
        }
      }

      const [clockRes, hostRes, charRes] = await Promise.all([
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_live_clocks')
              .select('table_code, vertical, payout_structure')
              .eq('table_code', code)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_captured_leads')
              .select('id, vertical, organization_name, max_seats')
              .eq('table_code', code)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_charity_events')
              .select('id, slug, table_sponsor_dollars, sponsor_slots')
              .eq('table_code', code)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
      ]);

      const clockRow = Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;
      const hostRow = Array.isArray(hostRes?.data) ? hostRes.data[0] || null : null;
      const charRow = Array.isArray(charRes?.data) ? charRes.data[0] || null : null;
      if (!clockRow && !hostRow && !charRow) {
        return res.status(404).json({ error: 'Live Table Not Found.' });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const pledgeId = `sp_${generateSeatRequestId(nowMs)}`;
      const contactName =
        cleanSafeTableSponsorText(body.contactName || body.displayName, 120) || sponsorName;
      const tierLabel = cleanSafeTableSponsorText(body.tierLabel, 80) || 'Table Sponsor';
      const rawPledgeNum = Number(body.pledgeDollars);
      const pledgeDollars =
        Number.isFinite(rawPledgeNum) && rawPledgeNum >= 1
          ? Math.min(1000000, Math.round(rawPledgeNum))
          : Math.max(50, Number(charRow?.table_sponsor_dollars || 250));
      const websiteUrl = body.websiteUrl ? sanitizeHttpUrl(body.websiteUrl, 240) : null;
      const dbVert = toDbGrowthVertical(
        clockRow?.vertical ||
          hostRow?.vertical ||
          (charRow ? 'charities' : inferVerticalFromTableCode(code, 'home_games'))
      );
      const applicantKey = `table:${code}:sponsor_applicant:${spContact.contactKey}`;
      const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(applicantKey, dbVert);

      const { data: savedRows, error: saveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code: generateTableCode(dbVert),
            vertical: dbVert,
            role_type: 'sponsor',
            language: normalizeGrowthLang(body.language),
            email: spContact.email,
            phone_e164: spContact.phoneE164,
            contact_key: applicantKey,
            display_name: contactName,
            organization_name: sponsorName,
            step_completed: 2,
            parent_table_code: code,
            seat_status: 'waitlist',
            landing_path: `/table-scan/${code}`,
            tool_config: {
              ...(charRow?.slug ? { charitySlug: charRow.slug } : {}),
              pledgeId,
              pledgeType: 'guest_sponsor_applicant',
              status: 'pending',
              sponsorName,
              businessName: sponsorName,
              tierLabel,
              pledgeAmountUsd: pledgeDollars,
              websiteUrl,
            },
            updated_at: nowIso,
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id')
        .limit(1);

      const savedLead = !saveErr && Array.isArray(savedRows) ? savedRows[0] || null : null;
      if (!savedLead) {
        return res.status(500).json({ error: 'Failed To Record Sponsor Pledge.' });
      }

      const pendingEntry = {
        id: pledgeId,
        sponsorName,
        businessName: sponsorName,
        tierLabel,
        pledgeDollars,
        ...(websiteUrl ? { websiteUrl } : {}),
        status: 'pending',
        submittedAt: nowIso,
        leadId: savedLead.id,
      };

      const rawPs = Array.isArray(clockRow?.payout_structure) ? clockRow.payout_structure : [];
      const cleanPs = rawPs.filter((p) => p && typeof p === 'object' && !p.__clockMeta);
      const oldMeta = rawPs.find((p) => p && typeof p === 'object' && p.__clockMeta === true) || {
        __clockMeta: true,
      };
      const prevPending = Array.isArray(oldMeta.pending_sponsor_pledges)
        ? oldMeta.pending_sponsor_pledges.filter((p) => p && typeof p === 'object')
        : [];
      const nextPending = [...prevPending.filter((p) => p.id !== pledgeId), pendingEntry].slice(-30);
      const nextPacked = [
        ...cleanPs,
        { ...oldMeta, __clockMeta: true, pending_sponsor_pledges: nextPending },
      ];

      if (clockRow) {
        await adm
          .from('growth_live_clocks')
          .update({ payout_structure: nextPacked, updated_at: nowIso })
          .eq('table_code', code)
          .select('table_code')
          .limit(1);
      } else {
        await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: code,
              ...(hostRow?.id ? { host_lead_id: hostRow.id } : {}),
              vertical: dbVert,
              event_title: hostRow?.organization_name || 'Poker Night',
              max_seats: hostRow?.max_seats || 9,
              payout_structure: nextPacked,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select('table_code')
          .limit(1);
      }

      if (charRow?.id) {
        const prevSlots = Array.isArray(charRow.sponsor_slots)
          ? charRow.sponsor_slots.filter((s) => s && typeof s === 'object')
          : [];
        await Promise.resolve()
          .then(() =>
            adm
              .from('growth_charity_events')
              .update({
                sponsor_slots: [...prevSlots.filter((s) => s.id !== pledgeId), pendingEntry].slice(-30),
                updated_at: nowIso,
              })
              .eq('id', charRow.id)
              .select('id')
              .limit(1)
          )
          .catch(() => null);
      }

      return res.status(200).json({
        ok: true,
        status: 'pending',
        pledgeId,
        tableCode: code,
        captureToken,
        pledge: sanitizePublicScanPendingPledges([pendingEntry])[0],
        pendingSponsorPledges: sanitizePublicScanPendingPledges(nextPending),
      });
    }

    // ── Phase 11 #11: Host-Only Sponsor Approval / Rejection ──
    if (
      action === 'approve_guest_sponsor_pledge' ||
      action === 'reject_guest_sponsor_pledge'
    ) {
      const code = String(body.tableCode || body.code || '').trim().toUpperCase();
      const pledgeId = String(body.pledgeId || body.id || '').trim();
      if (!CODE_RE.test(code) || !pledgeId) {
        return res.status(400).json({ error: 'Valid Table Code And pledgeId Are Required.' });
      }
      const rawCapTok = String(body.captureToken || body.leadToken || req.headers?.['x-capture-token'] || '').trim();
      const rawHostPin = String(body.hostPin || req.headers?.['x-host-pin'] || '').trim();
      if (!rawCapTok && !rawHostPin) {
        return res.status(403).json({ error: 'Primary Host Authorization Required.' });
      }

      const [clockRes, hostRes, charRes] = await Promise.all([
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_live_clocks')
              .select('table_code, payout_structure, sponsor_banners')
              .eq('table_code', code)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_captured_leads')
              .select('id, table_code, capture_token_hash, tool_config')
              .eq('table_code', code)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_charity_events')
              .select('id, sponsor_pledge_count, sponsor_slots')
              .eq('table_code', code)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
      ]);

      const clockRow = Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;
      const hostRow = Array.isArray(hostRes?.data) ? hostRes.data[0] || null : null;
      const charRow = Array.isArray(charRes?.data) ? charRes.data[0] || null : null;

      let hostAuthorized = false;
      if (rawCapTok && hostRow?.capture_token_hash) {
        const candidateHash = hashProgressiveCaptureToken(rawCapTok);
        if (candidateHash && candidateHash === hostRow.capture_token_hash) {
          hostAuthorized = true;
        }
      }
      if (!hostAuthorized && rawHostPin) {
        const pinHashes = [];
        const hTc = hostRow?.tool_config && typeof hostRow.tool_config === 'object' ? hostRow.tool_config : {};
        if (typeof hTc.hostPinHash === 'string' && hTc.hostPinHash) pinHashes.push(hTc.hostPinHash);
        if (typeof hTc.hostPin === 'string' && hTc.hostPin) {
          const derived = hashHostPin(hTc.hostPin);
          if (derived) pinHashes.push(derived);
        }
        if (Array.isArray(clockRow?.payout_structure)) {
          const cMeta = clockRow.payout_structure.find((p) => p && p.__clockMeta === true);
          if (typeof cMeta?.host_pin_hash === 'string' && cMeta.host_pin_hash) {
            pinHashes.push(cMeta.host_pin_hash);
          }
        }
        for (const ph of pinHashes) {
          if (verifyHostPin(rawHostPin, ph)) {
            hostAuthorized = true;
            break;
          }
        }
      }
      if (!hostAuthorized) {
        return res.status(403).json({ error: 'Primary Host Authorization Failed.' });
      }

      const rawPs = Array.isArray(clockRow?.payout_structure) ? clockRow.payout_structure : [];
      const cleanPs = rawPs.filter((p) => p && typeof p === 'object' && !p.__clockMeta);
      const oldMeta = rawPs.find((p) => p && typeof p === 'object' && p.__clockMeta === true) || {
        __clockMeta: true,
      };
      const prevPending = Array.isArray(oldMeta.pending_sponsor_pledges)
        ? oldMeta.pending_sponsor_pledges.filter((p) => p && typeof p === 'object')
        : [];
      const charSlots = Array.isArray(charRow?.sponsor_slots)
        ? charRow.sponsor_slots.filter((s) => s && typeof s === 'object')
        : [];
      const foundPledge =
        prevPending.find((p) => String(p.id || '') === pledgeId) ||
        charSlots.find((s) => String(s.id || '') === pledgeId) ||
        null;
      if (!foundPledge) {
        return res.status(404).json({ error: 'Pending Sponsor Pledge Not Found.' });
      }

      const isApprove = action === 'approve_guest_sponsor_pledge';
      const nextStatus = isApprove ? 'approved' : 'rejected';
      const wasAlreadyApproved = foundPledge.status === 'approved';
      const nowIso = new Date().toISOString();
      const updatedPledge = {
        ...foundPledge,
        status: nextStatus,
        ...(isApprove ? { approvedAt: nowIso } : { rejectedAt: nowIso }),
      };

      const nextPending = prevPending.some((p) => String(p.id || '') === pledgeId)
        ? prevPending.map((p) => (String(p.id || '') === pledgeId ? updatedPledge : p))
        : [...prevPending, updatedPledge].slice(-30);

      let nextBanners = Array.isArray(clockRow?.sponsor_banners)
        ? clockRow.sponsor_banners.filter((b) => b && typeof b === 'object')
        : [];
      if (isApprove) {
        const bName = String(updatedPledge.sponsorName || updatedPledge.businessName || 'Sponsor').slice(0, 100);
        if (!nextBanners.some((b) => String(b.businessName || '').toLowerCase() === bName.toLowerCase())) {
          nextBanners = [
            ...nextBanners,
            {
              businessName: bName,
              tableNumber: Number(updatedPledge.tableNumber) || nextBanners.length + 1,
              tagline: updatedPledge.tierLabel
                ? `${updatedPledge.tierLabel} ($${Number(updatedPledge.pledgeDollars || 0).toLocaleString('en-US')})`
                : null,
            },
          ].slice(0, 30);
        }
      }

      if (clockRow) {
        await adm
          .from('growth_live_clocks')
          .update({
            sponsor_banners: nextBanners,
            payout_structure: [
              ...cleanPs,
              { ...oldMeta, __clockMeta: true, pending_sponsor_pledges: nextPending },
            ],
            updated_at: nowIso,
          })
          .eq('table_code', code)
          .select('table_code')
          .limit(1);
      }

      if (charRow?.id) {
        const nextCharSlots = charSlots.some((s) => String(s.id || '') === pledgeId)
          ? charSlots.map((s) => (String(s.id || '') === pledgeId ? updatedPledge : s))
          : [...charSlots, updatedPledge].slice(-30);
        const nextCount =
          Math.max(0, Number(charRow.sponsor_pledge_count || 0)) +
          (isApprove && !wasAlreadyApproved ? 1 : 0);
        await adm
          .from('growth_charity_events')
          .update({
            sponsor_slots: nextCharSlots,
            sponsor_pledge_count: nextCount,
            updated_at: nowIso,
          })
          .eq('id', charRow.id)
          .select('id')
          .limit(1);
      }

      return res.status(200).json({
        ok: true,
        status: nextStatus,
        pledgeId,
        tableCode: code,
        sponsorBanners: nextBanners,
        pendingSponsorPledges: sanitizePublicScanPendingPledges(nextPending),
      });
    }

    if (action === 'subscribe_push') {
      const code = String(body.code || body.tableCode || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }
      const endpoint = String(body.endpoint || body.subscription?.endpoint || '').trim();
      const p256dh = String(body.keys?.p256dh || body.p256dh || body.subscription?.keys?.p256dh || '').trim();
      const auth = String(body.keys?.auth || body.auth || body.subscription?.keys?.auth || '').trim();

      const endpointCheck = validatePushEndpoint(endpoint);
      if (!endpointCheck.ok) {
        return res.status(400).json({
          error: 'Invalid Web Push Endpoint.',
          reason: endpointCheck.reason,
        });
      }
      const keysCheck = validatePushKeys(p256dh, auth);
      if (!keysCheck.ok) {
        return res.status(400).json({
          error: 'Invalid Web Push Encryption Keys.',
          reason: keysCheck.reason,
        });
      }

      const rawLeadId = String(body.leadId || '').trim();
      const rawPushToken = body.captureToken || body.leadToken || '';
      const rawPushPassCode = body.playerPassCode || body.passCode || '';
      let validLeadId = UUID_RE.test(rawLeadId) ? rawLeadId : null;
      if (rawPushToken || rawPushPassCode) {
        const verifiedPushLead = await resolveVerifiedTablePlayerLead(adm, {
          tableCode: code,
          captureToken: rawPushToken,
          playerPassCode: rawPushPassCode,
          selectCols: 'id, table_code, parent_table_code',
        });
        if (verifiedPushLead?.id) {
          validLeadId = verifiedPushLead.id;
        }
      }

      const { data: subRow, error: subErr } = await adm
        .from('growth_table_push_subscriptions')
        .upsert(
          {
            table_code: code,
            lead_id: validLeadId,
            endpoint,
            p256dh,
            auth,
            is_active: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'table_code,endpoint' }
        )
        .select('id, table_code, is_active')
        .maybeSingle();

      if (subErr || !subRow) {
        return res.status(500).json({ error: 'Failed To Save Web Push Subscription.' });
      }

      return res.status(200).json({
        ok: true,
        subscribed: true,
        subscriptionId: subRow.id,
        tableCode: subRow.table_code,
      });
    }

    if (action === 'unsubscribe_push') {
      const code = String(body.code || body.tableCode || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }
      const endpoint = String(body.endpoint || body.subscription?.endpoint || '').trim();
      const endpointCheck = validatePushEndpoint(endpoint);
      if (!endpointCheck.ok) {
        return res.status(400).json({
          error: 'Invalid Web Push Endpoint.',
          reason: endpointCheck.reason,
        });
      }

      const { data: deactRows, error: deactErr } = await adm
        .from('growth_table_push_subscriptions')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('table_code', code)
        .eq('endpoint', endpoint)
        .select('id');

      if (deactErr) {
        return res.status(500).json({ error: 'Failed To Unsubscribe Web Push Endpoint.' });
      }

      return res.status(200).json({
        ok: true,
        subscribed: false,
        deactivatedCount: Array.isArray(deactRows) ? deactRows.length : 0,
        tableCode: code,
      });
    }

    if (action === 'pass_seat') {
      const cleanCode = String(body.code || body.tableCode || '').trim().toUpperCase();
      if (!CODE_RE.test(cleanCode)) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }

      const rawRsvpTok = typeof body.rt === 'string' ? body.rt.trim() : '';
      const rsvpClaim = rawRsvpTok ? verifyRollCallRsvpToken(rawRsvpTok) : null;
      if (rsvpClaim && rsvpClaim.tableCode !== cleanCode) {
        return res.status(403).json({ error: 'RSVP Token Does Not Match This Table Code.' });
      }

      const rawLeadId = String(body.leadId || '').trim();
      const validLeadId =
        rsvpClaim?.leadId && UUID_RE.test(rsvpClaim.leadId)
          ? rsvpClaim.leadId
          : UUID_RE.test(rawLeadId)
            ? rawLeadId
            : null;
      const rawToken = body.captureToken || body.leadToken || '';
      const tokenHash = rawToken ? hashProgressiveCaptureToken(rawToken) : null;
      const rawPassInput = String(body.playerPassCode || body.passCode || '').trim().toUpperCase();
      const cleanPassCode = CODE_RE.test(rawPassInput) ? rawPassInput : null;
      const cleanEmail =
        typeof body.email === 'string' && body.email.trim().includes('@')
          ? body.email.trim().toLowerCase()
          : null;
      const cleanPhone =
        typeof body.phone === 'string' && body.phone.trim()
          ? normalizePhoneE164(body.phone)
          : null;
      const hasBareDisplayNameOnly = Boolean(
        (typeof body.displayName === 'string' && body.displayName.trim()) ||
          (typeof body.playerName === 'string' && body.playerName.trim())
      );

      if (!rsvpClaim && !validLeadId && !tokenHash && !cleanPassCode && !cleanEmail && !cleanPhone) {
        if (hasBareDisplayNameOnly || rawRsvpTok) {
          return res.status(403).json({
            error:
              'Verified Seat Credential (RSVP Token, Capture Token, Player Pass Code, Lead ID, Email, Or Phone) Is Required To Release A Seat.',
          });
        }
        return res.status(400).json({
          error: 'Provide rt, captureToken, playerPassCode, leadId, email, Or phone To Pass Your Seat.',
        });
      }

      let targetRow = null;

      if (!targetRow && (rawToken || cleanPassCode)) {
        const verifiedSeat = await resolveVerifiedTablePlayerLead(adm, {
          tableCode: cleanCode,
          captureToken: rawToken,
          playerPassCode: cleanPassCode || '',
          selectCols: 'id, table_code, parent_table_code, email, phone_e164, display_name, seat_status',
        });
        if (verifiedSeat?.id && ['confirmed', 'waitlist'].includes(verifiedSeat.seat_status)) {
          targetRow = verifiedSeat;
        }
      }

      if (!targetRow && validLeadId) {
        const { data: byIdRow, error: byIdErr } = await adm
          .from('growth_captured_leads')
          .select('id, parent_table_code, email, phone_e164, display_name, seat_status')
          .eq('parent_table_code', cleanCode)
          .eq('id', validLeadId)
          .maybeSingle();
        if (!byIdErr && byIdRow?.id && ['confirmed', 'waitlist'].includes(byIdRow.seat_status)) {
          targetRow = byIdRow;
        }
      }

      if (!targetRow) {
        const { data: guestRows, error: guestErr } = await adm
          .from('growth_captured_leads')
          .select('id, table_code, parent_table_code, email, phone_e164, contact_key, capture_token_hash, display_name, seat_status')
          .eq('parent_table_code', cleanCode)
          // in-list: bounded 2 active seat statuses
          .in('seat_status', ['confirmed', 'waitlist'])
          .order('created_at', { ascending: true })
          .limit(500);

        if (guestErr) {
          return res.status(500).json({ error: 'Failed To Locate Active Seat.' });
        }

        const candidates = (Array.isArray(guestRows) ? guestRows : []).filter((r) => {
          if (!r?.id) return false;
          if (validLeadId && r.id === validLeadId) return true;
          if (tokenHash && r.capture_token_hash === tokenHash) return true;
          if (cleanPassCode && String(r.table_code || '').trim().toUpperCase() === cleanPassCode) return true;
          if (cleanEmail && String(r.email || '').trim().toLowerCase() === cleanEmail) return true;
          if (cleanPhone && String(r.phone_e164 || '').trim() === cleanPhone) return true;
          return false;
        });

        targetRow =
          candidates.find((c) => c.seat_status === 'confirmed') || candidates[0] || null;
      }

      if (!targetRow?.id) {
        return res.status(404).json({ error: 'Checked-In Seat Not Found For This Player.' });
      }

      const wasConfirmed = targetRow.seat_status === 'confirmed';
      const nowIso = new Date().toISOString();

      const { data: declinedRows, error: decErr } = await adm
        .from('growth_captured_leads')
        .update({
          seat_status: 'declined',
          assigned_table_number: null,
          assigned_seat_number: null,
          updated_at: nowIso,
        })
        .eq('id', targetRow.id)
        .select('id, seat_status');

      if (decErr || !declinedRows || (Array.isArray(declinedRows) && declinedRows.length === 0)) {
        return res.status(500).json({ error: 'Failed To Release Seat.' });
      }

      let promoted = null;
      if (wasConfirmed) {
        let hostMaxSeats = 9;
        try {
          const { data: hostLeadRow, error: hostReadErr } = await adm
            .from('growth_captured_leads')
            .select('max_seats')
            .eq('table_code', cleanCode)
            .maybeSingle();
          if (!hostReadErr && hostLeadRow?.max_seats) {
            hostMaxSeats = Number(hostLeadRow.max_seats);
          }
        } catch {
          /* fallback default max seats */
        }

        promoted = await promoteOldestWaitlistPlayerWithBalancedSeat(adm, cleanCode, hostMaxSeats);

        if (!promoted && typeof adm.rpc === 'function') {
          try {
            const { data: cntData, error: cntRpcErr } = await adm.rpc(
              'fn_growth_increment_event_counters',
              {
                p_table_code: cleanCode,
                p_invite_delta: 0,
                p_rsvp_delta: -1,
                p_sponsor_delta: 0,
                p_sponsor_slot: null,
              }
            );
            if (cntRpcErr) void cntData;
          } catch {
            /* best-effort event counter adjustment */
          }
        }
      }

      return res.status(200).json({
        ok: true,
        passed: true,
        tableCode: cleanCode,
        leadId: targetRow.id,
        seatStatus: 'declined',
        promotedLeadId: promoted?.id || null,
        promotedPlayerName: promoted?.display_name || null,
        promotedTableNumber: promoted?.assigned_table_number ?? null,
        promotedSeatNumber: promoted?.assigned_seat_number ?? null,
      });
    }

    if (action === 'rsvp_toggle' || action === 'rollcall_rsvp') {
      const rawRequested = String(body.status || body.seatStatus || '').trim().toLowerCase();
      const rsvpFlag = String(body.rsvp || '').trim().toUpperCase();
      const requestedStatus =
        rawRequested === 'declined' || rsvpFlag === 'OUT' || rsvpFlag === 'DECLINED'
          ? 'declined'
          : rawRequested === 'confirmed' || rsvpFlag === 'IN' || rsvpFlag === 'CONFIRMED'
            ? 'confirmed'
            : null;
      if (!requestedStatus) {
        return res.status(400).json({ error: 'Valid RSVP Status (confirmed or declined) Is Required.' });
      }

      const rawCode = String(body.tableCode || body.code || '').trim().toUpperCase();
      const cleanCodeParam = CODE_RE.test(rawCode) ? rawCode : null;
      const rawRsvpTok =
        typeof body.rt === 'string' && body.rt.trim()
          ? body.rt.trim()
          : typeof req.query?.rt === 'string' && req.query.rt.trim()
            ? req.query.rt.trim()
            : '';
      const rsvpClaim = rawRsvpTok ? verifyRollCallRsvpToken(rawRsvpTok) : null;
      if (rsvpClaim && cleanCodeParam && rsvpClaim.tableCode !== cleanCodeParam) {
        return res.status(403).json({ error: 'RSVP Token Does Not Match This Table Code.' });
      }

      const tokenHash = hashProgressiveCaptureToken(body.captureToken || body.leadToken);
      const rawRsvpPassInput = String(body.playerPassCode || body.passCode || '').trim().toUpperCase();
      const cleanRsvpPassCode = CODE_RE.test(rawRsvpPassInput) ? rawRsvpPassInput : null;
      const cleanEmail =
        typeof body.email === 'string' && body.email.trim().includes('@')
          ? body.email.trim().toLowerCase()
          : null;
      const cleanPhone =
        typeof body.phone === 'string' && body.phone.trim()
          ? normalizePhoneE164(body.phone)
          : null;

      if (!rsvpClaim && !tokenHash && !cleanRsvpPassCode && !(cleanCodeParam && (cleanEmail || cleanPhone))) {
        if (rawRsvpTok) {
          return res.status(403).json({ error: 'Invalid Or Expired Roll-Call RSVP Token.' });
        }
        return res.status(400).json({
          error: 'Valid Roll-Call Token (rt), Capture Token, Player Pass Code, Or Matching Email/Phone Is Required.',
        });
      }

      let playerLead = null;

      if (rsvpClaim) {
        const { data: rtLead, error: rtErr } = await adm
          .from('growth_captured_leads')
          .select('id, table_code, parent_table_code, seat_status, contact_key, display_name, assigned_table_number, assigned_seat_number')
          .eq('id', rsvpClaim.leadId)
          .maybeSingle();
        if (!rtErr && rtLead) {
          if (
            rtLead.parent_table_code !== rsvpClaim.tableCode &&
            rtLead.table_code !== rsvpClaim.tableCode
          ) {
            return res.status(403).json({ error: 'RSVP Token Does Not Match This Seat Record.' });
          }
          playerLead = rtLead;
        }
      }

      if (!playerLead && (tokenHash || cleanRsvpPassCode)) {
        playerLead = await resolveVerifiedTablePlayerLead(adm, {
          tableCode: cleanCodeParam || null,
          captureToken: body.captureToken || body.leadToken || '',
          playerPassCode: cleanRsvpPassCode || '',
        });
      }

      if (!playerLead && cleanCodeParam && (cleanRsvpPassCode || cleanEmail || cleanPhone)) {
        const { data: tableGuests, error: tgErr } = await adm
          .from('growth_captured_leads')
          .select('id, table_code, parent_table_code, email, phone_e164, seat_status, contact_key, display_name, assigned_table_number, assigned_seat_number')
          .eq('parent_table_code', cleanCodeParam)
          .order('created_at', { ascending: true })
          .limit(500);
        if (!tgErr && Array.isArray(tableGuests)) {
          playerLead =
            tableGuests.find((r) => {
              if (!r?.id) return false;
              if (cleanRsvpPassCode && String(r.table_code || '').trim().toUpperCase() === cleanRsvpPassCode) {
                return true;
              }
              if (cleanEmail && String(r.email || '').trim().toLowerCase() === cleanEmail) return true;
              if (cleanPhone && String(r.phone_e164 || '').trim() === cleanPhone) return true;
              return false;
            }) || null;
        }
      }

      if (!playerLead) {
        return res.status(404).json({ error: 'Player Seat Session Not Found.' });
      }

      const targetTableCode =
        cleanCodeParam || rsvpClaim?.tableCode || playerLead.parent_table_code || playerLead.table_code;

      if (
        cleanCodeParam &&
        playerLead.parent_table_code &&
        playerLead.parent_table_code !== targetTableCode &&
        playerLead.table_code !== targetTableCode
      ) {
        return res.status(403).json({ error: 'Credentials Do Not Match This Table Code.' });
      }

      let nextStatus = requestedStatus;
      let hostMaxSeats = 9;
      if (targetTableCode) {
        const countBase = adm
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .eq('parent_table_code', targetTableCode)
          .eq('seat_status', 'confirmed');
        const countQuery =
          typeof countBase.neq === 'function' ? countBase.neq('id', playerLead.id) : countBase;
        const [
          { data: hostRow, error: hostErr },
          { count: confirmedCount, error: cntErr },
        ] = await Promise.all([
          adm
            .from('growth_captured_leads')
            .select('id, max_seats')
            .eq('table_code', targetTableCode)
            .maybeSingle(),
          countQuery,
        ]);
        hostMaxSeats = !hostErr && hostRow?.max_seats ? Number(hostRow.max_seats) : 9;
        if (requestedStatus === 'confirmed' && !cntErr && Number(confirmedCount || 0) >= hostMaxSeats) {
          nextStatus = 'waitlist';
        }
      }

      const nowIso = new Date().toISOString();
      const { data: updatedPlayer, error: updPlErr } = await adm
        .from('growth_captured_leads')
        .update({
          seat_status: nextStatus,
          ...(nextStatus !== 'confirmed'
            ? { assigned_table_number: null, assigned_seat_number: null }
            : {}),
          updated_at: nowIso,
        })
        .eq('id', playerLead.id)
        .select('id, seat_status')
        .maybeSingle();

      if (updPlErr || !updatedPlayer) {
        return res.status(500).json({ error: 'Failed To Update Seat Status.' });
      }

      let assignedTableNumber = null;
      let assignedSeatNumber = null;
      if (nextStatus === 'confirmed' && targetTableCode) {
        const seatDraw = await computeAndPersistBalancedSeatForTable(adm, {
          parentTableCode: targetTableCode,
          excludeLeadId: playerLead.id,
          playerKey: playerLead.contact_key || playerLead.id,
          displayName: playerLead.display_name || 'Player',
          hostMaxSeats,
          persistTargetLeadId: playerLead.id,
        });
        assignedTableNumber = seatDraw.assignedTableNumber;
        assignedSeatNumber = seatDraw.assignedSeatNumber;
      }

      let promoted = null;
      let rsvpDelta = 0;
      if (playerLead.seat_status === 'confirmed' && nextStatus === 'declined' && targetTableCode) {
        promoted = await promoteOldestWaitlistPlayerWithBalancedSeat(adm, targetTableCode, hostMaxSeats);
        rsvpDelta = promoted ? 0 : -1;
      } else if (playerLead.seat_status !== 'confirmed' && nextStatus === 'confirmed') {
        rsvpDelta = 1;
      }

      if (rsvpDelta !== 0 && targetTableCode && typeof adm.rpc === 'function') {
        const { data: cntData, error: cntRpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
          p_table_code: targetTableCode,
          p_invite_delta: 0,
          p_rsvp_delta: rsvpDelta,
          p_sponsor_delta: 0,
          p_sponsor_slot: null,
        });
        if (cntRpcErr) void cntData;
      }

      return res.status(200).json({
        ok: true,
        leadId: playerLead.id,
        tableCode: targetTableCode,
        seatStatus: updatedPlayer.seat_status,
        assignedTableNumber,
        assignedSeatNumber,
        promotedLeadId: promoted?.id || null,
        promotedPlayerName: promoted?.display_name || null,
      });
    }

    const code = String(body.tableCode || body.code || '').trim().toUpperCase();
    if (!CODE_RE.test(code)) {
      return res.status(400).json({ error: 'Invalid Table Code.' });
    }

    const botCheck = evaluateCaptureBotSignals({
      honeypot: body.website_url || body.honeypot,
      elapsedMs: body.elapsedMs,
      email: body.email,
    });
    if (!botCheck.ok) {
      return res.status(400).json({ error: botCheck.error, reason: botCheck.reason });
    }

    const contact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
    if (!contact.ok) {
      return res.status(400).json({ error: contact.error, suggestion: contact.suggestion });
    }

    const supValues = [contact.email, contact.phoneE164].filter(Boolean);
    if (supValues.length > 0) {
      const { data: supHit, error: supErr } = await adm
        .from('growth_suppressions')
        .select('id')
        // in-list: bounded max 2 normalized email/phone values on table check-in
        .in('normalized_value', supValues)
        .limit(1);
      if (supErr) {
        return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
      }
      if (Array.isArray(supHit) && supHit.length > 0) {
        return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
      }
    }

    const onlineOptIn = body.onlineOptIn !== false;
    const vertical = toDbGrowthVertical(inferVerticalFromTableCode(code, 'home_games'));
    const scopedContactKey = `table:${code}:${contact.contactKey}`;
    const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(scopedContactKey, vertical);

    const { data: existingPlayer, error: exPlErr } = await adm
      .from('growth_captured_leads')
      .select('id, table_code, seat_status')
      .eq('vertical', vertical)
      .eq('contact_key', scopedContactKey)
      .maybeSingle();
    if (exPlErr) {
      return res.status(500).json({ error: 'Unable To Check Existing Check-In.' });
    }

    let confirmedQuery = adm
      .from('growth_captured_leads')
      .select('id', { count: 'exact', head: true })
      .eq('parent_table_code', code)
      .eq('seat_status', 'confirmed');
    if (existingPlayer?.id) {
      confirmedQuery = confirmedQuery.neq('id', existingPlayer.id);
    }

    const [
      { data: hostRow, error: hostErr },
      clockCapRes,
      charityCapRes,
      { count: confirmedCount, error: confErr },
    ] = await Promise.all([
      adm
        .from('growth_captured_leads')
        .select('id, max_seats, source_ref_code, tool_config')
        .eq('table_code', code)
        .maybeSingle(),
      Promise.resolve(
        adm
          .from('growth_live_clocks')
          .select('max_seats')
          .eq('table_code', code)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
      Promise.resolve(
        adm
          .from('growth_charity_events')
          .select('expected_players')
          .eq('table_code', code)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
      confirmedQuery,
    ]);

    const maxSeats = Math.max(
      2,
      Number(
        clockCapRes?.data?.max_seats ||
          (!hostErr && hostRow?.max_seats) ||
          charityCapRes?.data?.expected_players ||
          9
      )
    );
    const seatStatus = !confErr && Number(confirmedCount || 0) >= maxSeats ? 'waitlist' : 'confirmed';
    const cleanDisplayName = typeof body.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 120)
      : null;

    let assignedTableNumber = null;
    let assignedSeatNumber = null;
    if (seatStatus === 'confirmed') {
      const seatDraw = await computeAndPersistBalancedSeatForTable(adm, {
        parentTableCode: code,
        excludeLeadId: existingPlayer?.id || null,
        playerKey: scopedContactKey,
        displayName: cleanDisplayName || 'Player',
        hostMaxSeats: maxSeats,
        persistTargetLeadId: null,
      });
      assignedTableNumber = seatDraw.assignedTableNumber;
      assignedSeatNumber = seatDraw.assignedSeatNumber;
    }

    const { data: saved, error: saveErr } = await adm
      .from('growth_captured_leads')
      .upsert(
        {
          capture_token_hash: tokenHash,
          table_code: existingPlayer?.table_code || generateTableCode(vertical),
          vertical,
          role_type: 'table_player',
          language: normalizeGrowthLang(body.language),
          email: contact.email,
          phone_e164: contact.phoneE164,
          contact_key: scopedContactKey,
          display_name: cleanDisplayName,
          city: typeof body.city === 'string' ? body.city.trim().slice(0, 80) : null,
          preferred_game: typeof body.preferredGame === 'string' ? body.preferredGame.trim().slice(0, 60) : 'NLH',
          sms_opt_in: Boolean(body.smsOptIn),
          online_opt_in: onlineOptIn,
          step_completed: 2,
          parent_table_code: code,
          seat_status: seatStatus,
          assigned_table_number: assignedTableNumber,
          assigned_seat_number: assignedSeatNumber,
          landing_path: `/table-scan/${code}`,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'vertical,contact_key' }
      )
      .select('id, table_code, seat_status, assigned_table_number, assigned_seat_number')
      .maybeSingle();

    if (saveErr || !saved) {
      return res.status(500).json({ error: 'Failed To Complete Table Check-In.' });
    }

    const wasAlreadyConfirmed = Boolean(existingPlayer && existingPlayer.seat_status === 'confirmed');
    if (!wasAlreadyConfirmed && seatStatus === 'confirmed' && typeof adm.rpc === 'function') {
      const { data: cntRes, error: cntRpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: code,
        p_invite_delta: 0,
        p_rsvp_delta: 1,
        p_sponsor_delta: 0,
        p_sponsor_slot: null,
      });
      if (cntRpcErr) void cntRes;
    }

    const hostTcAfterCheckin =
      !hostErr &&
      hostRow?.tool_config &&
      typeof hostRow.tool_config === 'object' &&
      !Array.isArray(hostRow.tool_config)
        ? hostRow.tool_config
        : null;
    const hasParentRefPlayer = Boolean(
      hostTcAfterCheckin?.ref_player ||
        hostTcAfterCheckin?.refPlayer ||
        (typeof hostRow?.source_ref_code === 'string' &&
          hostRow.source_ref_code.startsWith('ref_player:'))
    );
    if (
      hasParentRefPlayer &&
      !hostTcAfterCheckin?.playerHostBountyVerifiedAt &&
      typeof growthLifecycleMod.verifyPlayerToHostClockBounty === 'function'
    ) {
      await Promise.resolve(
        growthLifecycleMod.verifyPlayerToHostClockBounty(adm, {
          tableCode: code,
          leadId: hostRow?.id || null,
        })
      ).catch(() => null);
    }

    return res.status(200).json({
      ok: true,
      checkedIn: true,
      leadId: saved.id,
      seatStatus: saved.seat_status || seatStatus,
      assignedTableNumber: saved.assigned_table_number ?? assignedTableNumber,
      assignedSeatNumber: saved.assigned_seat_number ?? assignedSeatNumber,
      captureToken,
      playerPassCode: saved.table_code,
      leagueUrl: `/league/${code}`,
      tvUrl: `/tv/${code}`,
      playOnlineUrl: `/start/play-online?ref=lf_qr_${code}`,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
