/**
 * GET & POST /api/growth/clock-sync
 * ============================================================================
 * Live Synchronized Pocket Blind Clocks, Cash-Game & Bomb-Pot Mode,
 * Table-Break Rebalancer, Bounty Counter & League Standings API
 *
 * - GET `?code=HG-XXXXXX` (`&include=league` or `&league=1` optional):
 *   returns public-safe `growth_live_clocks` state plus confirmed `seatsTaken`,
 *   `waitlistCount`, and optional `growth_league_standings` (zero private PII).
 * - POST: verifies `captureToken` hash against `growth_captured_leads` and
 *   upserts `growth_live_clocks`, triggers VAPID Web Push level alerts, solves
 *   cash-game settlements, rebalances multi-table seats, tracks bounties, and
 *   finalizes season league points.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  ALLOWED_QR_SCAN_SURFACES,
  VERTICAL_CONFIG,
  assignAndBalanceMultiTableSeats,
  buildClubArenaWarmupUrl,
  calculateLeaguePoints,
  classifyB2BDomainAndScore,
  computeLeaguePlayoffCutline,
  evaluateCaptureBotSignals,
  generateTableCode,
  inferVerticalFromTableCode,
  isSyntheticGrowthRecord,
  normalizeCircuitCode,
  normalizeGrowthLang,
  normalizeTableCode,
  parseCompetitorStandingsImport,
  sanitizeCsvFormulaInjection,
  sanitizeHttpUrl,
  toDbGrowthRoleType,
  toDbGrowthVertical,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  generateSeatRequestId,
  hashHostPin,
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
  isValidAssistantPin,
  sha256HexDigest,
  verifyHostPin,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import * as growthLifecycleMod from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import { settleHomeGameCashLedger } from '../../../src/lib/home-games/homeGameSolvers.mjs';
import { isHeadlineListingCode } from '../../../src/lib/growth/publicCharityListings.mjs';

const {
  broadcastTableWebPush,
  dispatchRolloverRollCallBlast,
  getChicagoCalendarParts,
  notifyTableRainoutRescuePlayers,
  sendInstantOwnerWhaleAlert,
  verifyHostRolloverToken,
} = growthLifecycleMod;

const HOT_RETURN_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const REENGAGE_BUMP_COOLDOWN_MS = 10 * 60 * 1000;
const SEAT_ACTION_DEDUPE_WINDOW_MS = 60 * 1000;
const FINALIZE_LEAGUE_DEDUPE_WINDOW_MS = 60 * 1000;
const ALLOWED_SEAT_REQUEST_TYPES = new Set(['rebuy', 'addon', 'bounty_claim']);
const PUBLIC_CLOCK_COLUMNS =
  'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, payout_structure, podium_winners, club_arena_rescue_url, rescue_announced_at, last_recap_at, game_mode, bomb_pot_interval_minutes, bomb_pot_remaining_seconds, cash_stakes_label, rebuy_count, bounty_amount_dollars, seat_assignments, cash_ledger, sponsor_banners, circuit_code, is_public_league, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, listing_origin, source_url, online_warmup_club_url, updated_at';

function stripControlChars(raw, maxLen = 60) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeSeatRequestEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = stripControlChars(String(entry.id || ''), 64);
  const requestType = String(entry.requestType || '').trim();
  const playerName = stripControlChars(String(entry.playerName || ''), 60);
  if (!id || !ALLOWED_SEAT_REQUEST_TYPES.has(requestType) || playerName.length < 2) return null;
  const status =
    entry.status === 'approved'
      ? 'approved'
      : entry.status === 'dismissed'
        ? 'dismissed'
        : 'pending';
  return {
    id,
    requestType,
    playerName,
    seatLabel: entry.seatLabel ? stripControlChars(String(entry.seatLabel), 32) || null : null,
    targetPlayerName: entry.targetPlayerName
      ? stripControlChars(String(entry.targetPlayerName), 60) || null
      : null,
    note: entry.note ? stripControlChars(String(entry.note), 140) || null : null,
    status,
    createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
    ...(entry.resolvedAt ? { resolvedAt: String(entry.resolvedAt) } : {}),
  };
}

function capSeatRequestsQueue(list) {
  const valid = (Array.isArray(list) ? list : []).map(normalizeSeatRequestEntry).filter(Boolean);
  const pending = valid.filter((r) => r.status === 'pending').slice(-25);
  const resolved = valid.filter((r) => r.status !== 'pending').slice(-15);
  return [...resolved, ...pending].slice(-40);
}

function normalizeQrScansBySurface(rawMap) {
  const src = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap) ? rawMap : {};
  const out = {};
  for (const key of ALLOWED_QR_SCAN_SURFACES) {
    out[key] = Math.max(0, Math.round(Number(src[key]) || 0));
  }
  return out;
}

function normalizeActiveBreak(rawBreak) {
  if (!rawBreak || typeof rawBreak !== 'object' || Array.isArray(rawBreak)) return null;
  const label = stripControlChars(String(rawBreak.label || ''), 100);
  const durationSeconds = Math.max(60, Math.min(5400, Math.round(Number(rawBreak.durationSeconds) || 0)));
  const startedAt = typeof rawBreak.startedAt === 'string' && !Number.isNaN(Date.parse(rawBreak.startedAt))
    ? new Date(Date.parse(rawBreak.startedAt)).toISOString()
    : null;
  const endsAt = typeof rawBreak.endsAt === 'string' && !Number.isNaN(Date.parse(rawBreak.endsAt))
    ? new Date(Date.parse(rawBreak.endsAt)).toISOString()
    : null;
  if (!label || !startedAt || !endsAt) return null;
  return { label, durationSeconds, startedAt, endsAt };
}

function normalizeSessionHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  return rawHistory
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      sessionNumber: Math.max(1, Math.round(Number(entry.sessionNumber) || 1)),
      archivedAt: typeof entry.archivedAt === 'string' ? entry.archivedAt : new Date().toISOString(),
      totalEntrants: Math.max(0, Math.round(Number(entry.totalEntrants) || 0)),
      rebuyCount: Math.max(0, Math.round(Number(entry.rebuyCount) || 0)),
      addonCount: Math.max(0, Math.round(Number(entry.addonCount) || 0)),
    }))
    .slice(-12);
}

function cleanIsoDateOrNull(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function unpackClockPayoutAndMeta(clockRow, hostRow = null) {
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

  const directClockMeta =
    clockRow && typeof clockRow === 'object' && clockRow.metadata && typeof clockRow.metadata === 'object' && !Array.isArray(clockRow.metadata)
      ? clockRow.metadata
      : null;

  const hostTc =
    hostRow?.tool_config && typeof hostRow.tool_config === 'object' && !Array.isArray(hostRow.tool_config)
      ? hostRow.tool_config
      : null;
  const hostClockMeta =
    hostTc?.clockMetadata && typeof hostTc.clockMetadata === 'object' && !Array.isArray(hostTc.clockMetadata)
      ? hostTc.clockMetadata
      : null;

  const sourceMeta = directClockMeta || embeddedMeta || hostClockMeta || {};
  const seatRequests = capSeatRequestsQueue(sourceMeta.seat_requests || []);
  const rebuyCount = Math.max(
    0,
    Number.isFinite(Number(sourceMeta.rebuy_count))
      ? Math.round(Number(sourceMeta.rebuy_count))
      : Number(clockRow?.rebuy_count || 0)
  );
  const addonCount = Math.max(0, Math.round(Number(sourceMeta.addon_count) || 0));
  const bountyClaimsApproved = Math.max(0, Math.round(Number(sourceMeta.bounty_claims_approved) || 0));
  const rawPlayerBounties =
    sourceMeta.player_bounties && typeof sourceMeta.player_bounties === 'object' && !Array.isArray(sourceMeta.player_bounties)
      ? sourceMeta.player_bounties
      : {};
  const playerBounties = {};
  for (const [pName, cnt] of Object.entries(rawPlayerBounties)) {
    const cleanName = stripControlChars(pName, 60);
    const num = Math.max(0, Math.round(Number(cnt) || 0));
    if (cleanName && num > 0) playerBounties[cleanName] = num;
  }

  const qrScansBySurface = normalizeQrScansBySurface(sourceMeta.qr_scans_by_surface);
  const surfaceSum = Object.values(qrScansBySurface).reduce((acc, n) => acc + n, 0);
  const qrScansTotal = Math.max(
    surfaceSum,
    Math.max(0, Math.round(Number(sourceMeta.qr_scans_total ?? clockRow?.qr_scans_count) || 0)),
    Math.max(0, Math.round(Number(clockRow?.qr_scans_count) || 0))
  );

  const circuitCode =
    normalizeCircuitCode(
      sourceMeta.circuit_code ??
        sourceMeta.circuitCode ??
        clockRow?.circuit_code ??
        hostTc?.circuitCode
    ) || null;
  const isPublicLeague =
    typeof sourceMeta.is_public_league === 'boolean'
      ? sourceMeta.is_public_league
      : typeof sourceMeta.isPublicLeague === 'boolean'
        ? sourceMeta.isPublicLeague
        : typeof clockRow?.is_public_league === 'boolean'
          ? clockRow.is_public_league
          : typeof hostTc?.isPublicLeague === 'boolean'
            ? hostTc.isPublicLeague
            : Boolean(clockRow?.vertical === 'bar_leagues' || hostRow?.vertical === 'bar_leagues');
  const leagueCity =
    stripControlChars(
      String(
        sourceMeta.league_city ??
          sourceMeta.leagueCity ??
          clockRow?.league_city ??
          hostTc?.leagueCity ??
          ''
      ),
      80
    ) || null;
  const rawLeagueState = stripControlChars(
    String(
      sourceMeta.league_state ??
        sourceMeta.leagueState ??
        clockRow?.league_state ??
        hostTc?.leagueState ??
        ''
    ),
    32
  );
  const leagueState = rawLeagueState ? rawLeagueState.toUpperCase() : null;
  const rawQualifyingSpots = Number(
    sourceMeta.qualifying_spots ??
      sourceMeta.qualifyingSpots ??
      clockRow?.qualifying_spots ??
      hostTc?.qualifyingSpots
  );
  const qualifyingSpots =
    Number.isFinite(rawQualifyingSpots) && rawQualifyingSpots >= 1
      ? Math.max(1, Math.min(500, Math.round(rawQualifyingSpots)))
      : 9;
  const championshipDate =
    cleanIsoDateOrNull(
      sourceMeta.championship_date ??
        sourceMeta.championshipDate ??
        clockRow?.championship_date ??
        hostTc?.championshipDate
    ) || null;
  const rawTargetRaise = Number(
    sourceMeta.target_raise_dollars ??
      sourceMeta.targetRaiseDollars ??
      hostTc?.targetRaiseDollars ??
      hostTc?.target_raise_dollars ??
      0
  );
  const targetRaiseDollars =
    Number.isFinite(rawTargetRaise) && rawTargetRaise > 0
      ? Math.min(50_000_000, Math.round(rawTargetRaise))
      : 0;
  const activeBreak = normalizeActiveBreak(sourceMeta.active_break ?? sourceMeta.activeBreak);
  const sessionNumber = Math.max(
    1,
    Math.round(Number(sourceMeta.session_number ?? sourceMeta.sessionNumber) || 1)
  );
  const sessionHistory = normalizeSessionHistory(sourceMeta.session_history ?? sourceMeta.sessionHistory);
  const pendingSponsorPledges = Array.isArray(sourceMeta.pending_sponsor_pledges)
    ? sourceMeta.pending_sponsor_pledges
        .filter((p) => p && typeof p === 'object')
        .slice(-30)
    : [];
  const lastFinalizedAt =
    typeof sourceMeta.last_finalized_at === 'string' && sourceMeta.last_finalized_at
      ? sourceMeta.last_finalized_at
      : null;
  const lastFinalizedHash =
    typeof sourceMeta.last_finalized_hash === 'string' && sourceMeta.last_finalized_hash
      ? sourceMeta.last_finalized_hash
      : null;

  const hostPinHash =
    (typeof sourceMeta.host_pin_hash === 'string' && sourceMeta.host_pin_hash) ||
    (typeof hostTc?.hostPinHash === 'string' && hostTc.hostPinHash) ||
    hashHostPin(hostTc?.hostPin);

  const assistantPinHash =
    sourceMeta.assistant_pin_hash === null
      ? null
      : (typeof sourceMeta.assistant_pin_hash === 'string' && sourceMeta.assistant_pin_hash) ||
        (typeof hostTc?.assistantPinHash === 'string' && hostTc.assistantPinHash) ||
        null;

  const meta = {
    seat_requests: seatRequests,
    rebuy_count: rebuyCount,
    addon_count: addonCount,
    bounty_claims_approved: bountyClaimsApproved,
    player_bounties: playerBounties,
    qr_scans_total: qrScansTotal,
    qr_scans_by_surface: qrScansBySurface,
    circuit_code: circuitCode,
    is_public_league: isPublicLeague,
    league_city: leagueCity,
    league_state: leagueState,
    qualifying_spots: qualifyingSpots,
    championship_date: championshipDate,
    target_raise_dollars: targetRaiseDollars,
    active_break: activeBreak,
    session_number: sessionNumber,
    session_history: sessionHistory,
    pending_sponsor_pledges: pendingSponsorPledges,
    ...(lastFinalizedAt ? { last_finalized_at: lastFinalizedAt } : {}),
    ...(lastFinalizedHash ? { last_finalized_hash: lastFinalizedHash } : {}),
    ...(hostPinHash ? { host_pin_hash: hostPinHash } : {}),
    ...(assistantPinHash ? { assistant_pin_hash: assistantPinHash } : {}),
  };

  return { cleanPayouts, meta };
}

function packPayoutWithMeta(cleanPayouts, meta) {
  const base = Array.isArray(cleanPayouts)
    ? cleanPayouts.filter((p) => p && typeof p === 'object' && !p.__clockMeta)
    : [];
  const qrScansBySurface = normalizeQrScansBySurface(meta?.qr_scans_by_surface);
  const surfaceSum = Object.values(qrScansBySurface).reduce((acc, n) => acc + n, 0);
  const qrScansTotal = Math.max(
    surfaceSum,
    Math.max(0, Math.round(Number(meta?.qr_scans_total) || 0))
  );
  const sessionNumber = Math.max(1, Math.round(Number(meta?.session_number) || 1));
  const sessionHistory = normalizeSessionHistory(meta?.session_history);
  const activeBreak = normalizeActiveBreak(meta?.active_break);
  const circuitCode = normalizeCircuitCode(meta?.circuit_code) || null;
  const qualifyingSpots =
    Number.isFinite(Number(meta?.qualifying_spots)) && Number(meta?.qualifying_spots) >= 1
      ? Math.max(1, Math.min(500, Math.round(Number(meta.qualifying_spots))))
      : 9;
  const championshipDate = cleanIsoDateOrNull(meta?.championship_date);
  const targetRaiseDollars =
    Number.isFinite(Number(meta?.target_raise_dollars)) && Number(meta?.target_raise_dollars) > 0
      ? Math.min(50_000_000, Math.round(Number(meta.target_raise_dollars)))
      : 0;

  const hasMetaState =
    (Array.isArray(meta?.seat_requests) && meta.seat_requests.length > 0) ||
    (Array.isArray(meta?.pending_sponsor_pledges) && meta.pending_sponsor_pledges.length > 0) ||
    Number(meta?.addon_count || 0) > 0 ||
    Number(meta?.bounty_claims_approved || 0) > 0 ||
    (meta?.player_bounties && Object.keys(meta.player_bounties).length > 0) ||
    qrScansTotal > 0 ||
    Boolean(circuitCode) ||
    Boolean(meta?.is_public_league) ||
    Boolean(meta?.league_city) ||
    Boolean(meta?.league_state) ||
    qualifyingSpots !== 9 ||
    Boolean(championshipDate) ||
    targetRaiseDollars > 0 ||
    Boolean(activeBreak) ||
    sessionNumber > 1 ||
    sessionHistory.length > 0 ||
    Boolean(meta?.last_finalized_at) ||
    Boolean(meta?.host_pin_hash) ||
    Boolean(meta?.assistant_pin_hash);

  if (!hasMetaState && Number(meta?.rebuy_count || 0) === 0) {
    return base;
  }

  return [
    ...base,
    {
      __clockMeta: true,
      seat_requests: capSeatRequestsQueue(meta.seat_requests || []),
      rebuy_count: Math.max(0, Math.round(Number(meta.rebuy_count) || 0)),
      addon_count: Math.max(0, Math.round(Number(meta.addon_count) || 0)),
      bounty_claims_approved: Math.max(0, Math.round(Number(meta.bounty_claims_approved) || 0)),
      player_bounties: meta.player_bounties || {},
      qr_scans_total: qrScansTotal,
      qr_scans_by_surface: qrScansBySurface,
      circuit_code: circuitCode,
      is_public_league: Boolean(meta?.is_public_league),
      league_city: meta?.league_city || null,
      league_state: meta?.league_state || null,
      qualifying_spots: qualifyingSpots,
      championship_date: championshipDate,
      ...(targetRaiseDollars > 0 ? { target_raise_dollars: targetRaiseDollars } : {}),
      active_break: activeBreak,
      session_number: sessionNumber,
      session_history: sessionHistory,
      ...(Array.isArray(meta.pending_sponsor_pledges) && meta.pending_sponsor_pledges.length > 0
        ? { pending_sponsor_pledges: meta.pending_sponsor_pledges.slice(-30) }
        : {}),
      ...(meta.last_finalized_at ? { last_finalized_at: meta.last_finalized_at } : {}),
      ...(meta.last_finalized_hash ? { last_finalized_hash: meta.last_finalized_hash } : {}),
      ...(meta.host_pin_hash ? { host_pin_hash: meta.host_pin_hash } : {}),
      ...(meta.assistant_pin_hash ? { assistant_pin_hash: meta.assistant_pin_hash } : {}),
    },
  ];
}

function buildSanitizedClockMetaForStorage(meta) {
  const copy = { ...(meta || {}) };
  return copy;
}

function sanitizePublicPendingPledges(list) {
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

function formatClockForResponse(clockRow, hostRow = null) {
  if (!clockRow || typeof clockRow !== 'object') return null;
  const { cleanPayouts, meta } = unpackClockPayoutAndMeta(clockRow, hostRow);
  const publicPendingPledges = sanitizePublicPendingPledges(meta.pending_sponsor_pledges);
  const publicMeta = {
    seat_requests: meta.seat_requests,
    pending_sponsor_pledges: publicPendingPledges,
    rebuy_count: Math.max(Number(clockRow.rebuy_count || 0), meta.rebuy_count),
    addon_count: meta.addon_count,
    bounty_claims_approved: meta.bounty_claims_approved,
    player_bounties: meta.player_bounties,
    qr_scans_total: meta.qr_scans_total,
    qr_scans_by_surface: meta.qr_scans_by_surface,
    circuit_code: meta.circuit_code,
    is_public_league: meta.is_public_league,
    league_city: meta.league_city,
    league_state: meta.league_state,
    qualifying_spots: meta.qualifying_spots,
    championship_date: meta.championship_date,
    target_raise_dollars: meta.target_raise_dollars || 0,
    targetRaiseDollars: meta.target_raise_dollars || 0,
    active_break: meta.active_break,
    session_number: meta.session_number,
    session_history: meta.session_history,
    has_host_pin: Boolean(meta.host_pin_hash),
    has_assistant_pin: Boolean(meta.assistant_pin_hash),
  };
  const cloned = { ...clockRow };
  delete cloned.host_pin_hash;
  delete cloned.assistant_pin_hash;
  delete cloned.host_lead_id;
  const rescueUrl = cloned.club_arena_rescue_url ?? null;
  const rescueAnnouncedAt = cloned.rescue_announced_at ?? null;
  const lastRecapAt = cloned.last_recap_at ?? null;
  const cashStakes = cloned.cash_stakes_label ?? null;
  const onlineWarmupClubUrl = cloned.online_warmup_club_url ?? null;
  const listingOrigin = cloned.listing_origin || 'organizer_verified';
  const sourceUrl = cloned.source_url ?? null;
  return {
    ...cloned,
    club_arena_rescue_url: rescueUrl,
    clubArenaRescueUrl: rescueUrl,
    online_warmup_club_url: onlineWarmupClubUrl,
    onlineWarmupClubUrl,
    listing_origin: listingOrigin,
    listingOrigin,
    source_url: sourceUrl,
    sourceUrl,
    rescue_announced_at: rescueAnnouncedAt,
    rescueAnnouncedAt,
    last_recap_at: lastRecapAt,
    lastRecapAt,
    cash_stakes_label: cashStakes,
    cashStakesLabel: cashStakes,
    bounties_count: publicMeta.bounty_claims_approved,
    bountiesCount: publicMeta.bounty_claims_approved,
    rebuy_count: publicMeta.rebuy_count,
    payout_structure: cleanPayouts,
    metadata: publicMeta,
  };
}

async function recordHostHotReturnBestEffort(adm, hostRow) {
  if (!adm || !hostRow?.id || hostRow.converted_user_id) return;
  const createdMs = Date.parse(hostRow.created_at || '');
  const nowMs = Date.now();
  if (!Number.isFinite(createdMs) || nowMs - createdMs < HOT_RETURN_MIN_AGE_MS) return;

  const tc =
    hostRow.tool_config && typeof hostRow.tool_config === 'object' && !Array.isArray(hostRow.tool_config)
      ? hostRow.tool_config
      : {};
  const lastReengagedMs = tc.lastReengagedAt ? Date.parse(tc.lastReengagedAt) : NaN;
  const nowIso = new Date(nowMs).toISOString();
  let nextTc = tc;

  if (!Number.isFinite(lastReengagedMs) || nowMs - lastReengagedMs >= REENGAGE_BUMP_COOLDOWN_MS) {
    nextTc = {
      ...tc,
      lastReengagedAt: nowIso,
      reengageCount: Number(tc.reengageCount || 0) + 1,
    };
    const { data: updRow, error: updErr } = await adm
      .from('growth_captured_leads')
      .update({ tool_config: nextTc, updated_at: nowIso })
      .eq('id', hostRow.id)
      .select('id');
    if (updErr) void updRow;
  }

  const logicalVertical = nextTc.verticalSubtype === 'creators' ? 'creators' : hostRow.vertical;
  const cfg = VERTICAL_CONFIG[logicalVertical] || VERTICAL_CONFIG.home_games;
  const whaleScore = Number.isFinite(Number(nextTc.whaleScore))
    ? Number(nextTc.whaleScore)
    : cfg.baseWhaleScore;

  if (whaleScore >= 65 && !nextTc.reengageAlertedAt) {
    await sendInstantOwnerWhaleAlert(
      adm,
      { ...hostRow, tool_config: nextTc },
      { reason: 'hot_return' }
    ).catch(() => null);
  }
}

function cleanStr(val, max = 160) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function cleanInt(val, min, max) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function isAllowedRescuePathname(pathname) {
  if (typeof pathname !== 'string') return false;
  if (pathname === '/hub/club-arena' || pathname.startsWith('/hub/club-arena/')) return true;
  if (pathname.startsWith('/clubs/') && pathname.length > '/clubs/'.length) return true;
  if (pathname === '/start/play-online' || pathname.startsWith('/start/play-online/')) return true;
  return false;
}

function parseAllowedRescueUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 360 || trimmed.startsWith('//') || /[\r\n\\]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = trimmed.startsWith('/')
      ? new URL(trimmed, 'https://smarter.poker')
      : new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'smarter.poker' ||
      parsed.origin !== 'https://smarter.poker' ||
      parsed.username ||
      parsed.password ||
      !isAllowedRescuePathname(parsed.pathname)
    ) {
      return null;
    }
    return { parsed, isRelative: trimmed.startsWith('/') };
  } catch {
    return null;
  }
}

function validateAndNormalizeBroadcastRescueUrl(raw) {
  const checked = parseAllowedRescueUrl(raw);
  if (!checked) return null;
  return checked.parsed.toString().slice(0, 360);
}

function validateAndNormalizeWarmupClubUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 360 || trimmed.startsWith('//') || /[\r\n\\]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = trimmed.startsWith('/')
      ? new URL(trimmed, 'https://smarter.poker')
      : new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'smarter.poker' ||
      parsed.origin !== 'https://smarter.poker' ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    const p = parsed.pathname;
    const isClubArena = p === '/hub/club-arena' || p.startsWith('/hub/club-arena/');
    const isClubPath = p.startsWith('/clubs/') && p.length > '/clubs/'.length;
    if (!isClubArena && !isClubPath) {
      return null;
    }
    return parsed.toString().slice(0, 360);
  } catch {
    return null;
  }
}

function cleanSafeSponsorText(val, max = 140) {
  const s = cleanStr(val, max);
  if (!s) return null;
  return sanitizeCsvFormulaInjection(
    s.replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
  ).slice(0, max);
}

function advanceRolloverDateIso(existingIsoDate, cadence = 'weekly', nowDate = new Date()) {
  const ctToday = getChicagoCalendarParts(nowDate).isoDate;
  const cleanExisting =
    typeof existingIsoDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(existingIsoDate.trim())
      ? existingIsoDate.trim()
      : null;
  const anchorIso = cleanExisting && cleanExisting > ctToday ? cleanExisting : ctToday;
  const [y, m, d] = anchorIso.split('-').map((n) => Number(n));
  const cleanCadence = String(cadence || 'weekly').trim().toLowerCase();
  const deltaDays = cleanCadence === 'biweekly' ? 14 : cleanCadence === 'monthly' ? 28 : 7;
  const nextUtc = Date.UTC(y, m - 1, d + deltaDays);
  return new Date(nextUtc).toISOString().slice(0, 10);
}

function sanitizeRescueUrl(raw) {
  const checked = parseAllowedRescueUrl(raw);
  if (!checked) return null;
  if (checked.isRelative) {
    return `${checked.parsed.pathname}${checked.parsed.search}${checked.parsed.hash}`.slice(0, 360);
  }
  return `${checked.parsed.pathname}${checked.parsed.search}${checked.parsed.hash}`.slice(0, 360);
}

function sanitizePodiumWinners(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, 10)
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const name = cleanStr(entry, 80);
        return name ? { place: idx + 1, name, payout: null } : null;
      }
      if (!entry || typeof entry !== 'object') return null;
      const name = cleanStr(entry.name || entry.player || entry.displayName, 80);
      if (!name) return null;
      return {
        place: cleanInt(entry.place, 1, 20) || idx + 1,
        name,
        payout: cleanInt(entry.payout ?? entry.amount, 0, 1000000),
      };
    })
    .filter(Boolean);
}

function sanitizeBlindLevels(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw.slice(0, 40).map((lvl, idx) => ({
    level: cleanInt(lvl?.level, 1, 100) || idx + 1,
    smallBlind: cleanInt(lvl?.smallBlind ?? lvl?.sb, 1, 10000000) || 25,
    bigBlind: cleanInt(lvl?.bigBlind ?? lvl?.bb, 1, 20000000) || 50,
    ante: cleanInt(lvl?.ante, 0, 20000000) || 0,
    minutes: cleanInt(lvl?.minutes, 1, 240) || 20,
  }));
}

function sanitizePayoutStructure(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((p) => p && typeof p === 'object' && !p.__clockMeta)
    .slice(0, 20)
    .map((p, idx) => ({
      place: cleanInt(p?.place, 1, 100) || idx + 1,
      pct: cleanInt(p?.pct, 0, 100) ?? 0,
      amount: cleanInt(p?.amount, 0, 100000000) ?? 0,
    }));
}

export function sanitizeSponsorBanners(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, 30)
    .map((item, idx) => {
      if (typeof item === 'string') {
        const strName = cleanStr(item, 100);
        if (!strName) return null;
        return {
          id: `sp_${idx + 1}`,
          name: strName,
          businessName: strName,
          tier: 'Table Sponsor',
          tableNumber: idx + 1,
          tagline: null,
        };
      }
      if (!item || typeof item !== 'object') return null;
      const businessName = cleanStr(
        item.businessName || item.name || item.companyName || item.sponsorName || item.displayName,
        100
      );
      if (!businessName) return null;
      const rawId = cleanStr(String(item.id || ''), 64);
      const cleanId =
        (rawId ? rawId.replace(/[^A-Za-z0-9_:-]/g, '') : '') || `sp_${idx + 1}`;
      const cleanTier =
        cleanStr(item.tier || item.tierLabel, 60) || 'Table Sponsor';
      return {
        id: cleanId,
        name: businessName,
        businessName,
        tier: cleanTier,
        tableNumber: cleanInt(item.tableNumber ?? item.table_number, 1, 500) || idx + 1,
        tagline: cleanStr(item.tagline || item.subtitle || item.item, 140) || null,
      };
    })
    .filter(Boolean);
}

function sanitizeCashLedger(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, 40)
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const name = cleanStr(item.name || item.displayName, 40) || `Player ${idx + 1}`;
      const buyInNum = Math.max(0, Math.min(1000000, Number(item.buyIn ?? item.buy_in ?? 0) || 0));
      const cashOutNum = Math.max(0, Math.min(1000000, Number(item.cashOut ?? item.cash_out ?? 0) || 0));
      return {
        name,
        buyIn: Math.round(buyInNum * 100) / 100,
        cashOut: Math.round(cashOutNum * 100) / 100,
      };
    })
    .filter(Boolean);
}

function sanitizeSeatAssignments(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, 500)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const playerKey = cleanStr(item.playerKey || item.contactKey || item.displayName, 120);
      if (!playerKey) return null;
      return {
        playerKey: playerKey.toLowerCase(),
        displayName: cleanStr(item.displayName || item.player || playerKey, 80) || 'Player',
        tableNumber: cleanInt(item.tableNumber, 1, 500) || 1,
        seatNumber: cleanInt(item.seatNumber, 1, 12) || 1,
      };
    })
    .filter(Boolean);
}

async function loadConfirmedRosterAssignments(adm, tableCode, maxPerTable = 9) {
  const { data: rows, error } = await adm
    .from('growth_captured_leads')
    .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
    .eq('parent_table_code', tableCode)
    .eq('seat_status', 'confirmed')
    .order('created_at', { ascending: true })
    .limit(500);

  if (error || !Array.isArray(rows)) {
    return { rows: [], assignments: [] };
  }

  let running = [];
  for (const r of rows) {
    const pKey = String(r.contact_key || r.id).trim().toLowerCase();
    if (r.assigned_table_number && r.assigned_seat_number) {
      running.push({
        playerKey: pKey,
        displayName: r.display_name || 'Player',
        tableNumber: r.assigned_table_number,
        seatNumber: r.assigned_seat_number,
      });
    } else {
      const seeded = assignAndBalanceMultiTableSeats({
        existingAssignments: running,
        newPlayer: { playerKey: pKey, displayName: r.display_name || 'Player' },
        maxPerTable,
      });
      running = seeded.assignments;
    }
  }
  return { rows, assignments: running };
}

const ASSISTANT_FORBIDDEN_ERROR = 'Primary Host PIN Or Token Required For This Action.';

async function authorizeClockOperator(adm, body) {
  const requestedCode = normalizeTableCode(body.code || body.tableCode);
  const rawToken = body.captureToken || body.leadToken || body.hostToken || '';
  const tokenHash = rawToken ? hashProgressiveCaptureToken(rawToken) : null;
  const rawHostPin = typeof body.hostPin === 'string' ? body.hostPin.trim() : '';
  const rawAssistantPin = typeof body.assistantPin === 'string' ? body.assistantPin.trim() : '';

  if (tokenHash) {
    const { data: tokenHost, error: tokErr } = await adm
      .from('growth_captured_leads')
      .select(
        'id, table_code, vertical, organization_name, display_name, max_seats, event_date, recurrence_rule, converted_user_id, created_at, tool_config'
      )
      .eq('capture_token_hash', tokenHash)
      .maybeSingle();

    if (!tokErr && tokenHost) {
      const hostCode = String(tokenHost.table_code || '').toUpperCase();
      if (requestedCode && hostCode && hostCode !== requestedCode) {
        return { ok: false, status: 403, error: 'Host Token Does Not Match This Table Code.' };
      }
      const targetCode = requestedCode || hostCode;
      const { data: existingClock, error: exErr } = await adm
        .from('growth_live_clocks')
        .select(PUBLIC_CLOCK_COLUMNS)
        .eq('table_code', targetCode)
        .maybeSingle();
      if (exErr) {
        return { ok: false, status: 500, error: 'Failed To Load Live Clock State.' };
      }
      const { cleanPayouts, meta } = unpackClockPayoutAndMeta(existingClock, tokenHost);
      return {
        ok: true,
        role: 'host',
        authVia: 'token',
        targetCode,
        hostRow: tokenHost,
        existingClock,
        cleanPayouts,
        meta,
      };
    }

    if (!rawHostPin && !rawAssistantPin) {
      return { ok: false, status: 404, error: 'Host Session Not Found.' };
    }
  }

  if (!rawHostPin && !rawAssistantPin) {
    return { ok: false, status: 403, error: 'Host Or Assistant Authorization Is Required.' };
  }

  if (!requestedCode) {
    return { ok: false, status: 403, error: 'Valid Table Code And PIN Are Required.' };
  }

  const [
    { data: existingClock, error: exClockErr },
    { data: hostRow, error: hostErr },
  ] = await Promise.all([
    adm
      .from('growth_live_clocks')
      .select(PUBLIC_CLOCK_COLUMNS)
      .eq('table_code', requestedCode)
      .maybeSingle(),
    adm
      .from('growth_captured_leads')
      .select(
        'id, table_code, vertical, organization_name, display_name, max_seats, event_date, recurrence_rule, converted_user_id, created_at, tool_config'
      )
      .eq('table_code', requestedCode)
      .maybeSingle(),
  ]);

  if (exClockErr) {
    return { ok: false, status: 500, error: 'Failed To Load Live Clock State.' };
  }
  if (!existingClock && (hostErr || !hostRow)) {
    return { ok: false, status: 404, error: 'Live Table Not Found.' };
  }

  const resolvedHost = !hostErr ? hostRow : null;
  const { cleanPayouts, meta } = unpackClockPayoutAndMeta(existingClock, resolvedHost);

  if (rawHostPin && verifyHostPin(rawHostPin, meta.host_pin_hash)) {
    return {
      ok: true,
      role: 'host',
      authVia: 'host_pin',
      targetCode: requestedCode,
      hostRow: resolvedHost,
      existingClock,
      cleanPayouts,
      meta,
    };
  }

  if (rawAssistantPin && verifyHostPin(rawAssistantPin, meta.assistant_pin_hash)) {
    return {
      ok: true,
      role: 'assistant',
      authVia: 'assistant_pin',
      targetCode: requestedCode,
      hostRow: resolvedHost,
      existingClock,
      cleanPayouts,
      meta,
    };
  }

  if (!rawAssistantPin && rawHostPin && verifyHostPin(rawHostPin, meta.assistant_pin_hash)) {
    return {
      ok: true,
      role: 'assistant',
      authVia: 'assistant_pin_in_host_field',
      targetCode: requestedCode,
      hostRow: resolvedHost,
      existingClock,
      cleanPayouts,
      meta,
    };
  }

  return { ok: false, status: 403, error: 'Invalid Host Or Assistant PIN.' };
}

async function mirrorClockMetaToHostRowBestEffort(adm, hostRow, nextMeta, nowIso) {
  if (!adm || !hostRow?.id) return;
  const existingHostTc =
    hostRow.tool_config && typeof hostRow.tool_config === 'object' && !Array.isArray(hostRow.tool_config)
      ? hostRow.tool_config
      : {};
  const nextTc = {
    ...existingHostTc,
    clockMetadata: buildSanitizedClockMetaForStorage(nextMeta),
    circuitCode: nextMeta.circuit_code || null,
    isPublicLeague: Boolean(nextMeta.is_public_league),
    leagueCity: nextMeta.league_city || null,
    leagueState: nextMeta.league_state || null,
    qualifyingSpots: nextMeta.qualifying_spots || 9,
    championshipDate: nextMeta.championship_date || null,
    ...(nextMeta.host_pin_hash ? { hostPinHash: nextMeta.host_pin_hash } : {}),
    assistantPinHash: nextMeta.assistant_pin_hash || null,
  };
  delete nextTc.hostPin;
  delete nextTc.assistantPin;
  const { data: hostUpd, error: hostUpdErr } = await adm
    .from('growth_captured_leads')
    .update({ tool_config: nextTc, updated_at: nowIso })
    .eq('id', hostRow.id)
    .select('id');
  if (hostUpdErr) void hostUpd;
}

function aggregateCircuitStandings(rawRows = [], qualifyingSpots = 9) {
  const byPlayer = new Map();
  for (const r of Array.isArray(rawRows) ? rawRows : []) {
    if (!r || typeof r !== 'object') continue;
    const playerKey = String(r.player_key || r.display_name || '')
      .trim()
      .toLowerCase();
    if (!playerKey) continue;
    if (!byPlayer.has(playerKey)) {
      byPlayer.set(playerKey, {
        player_key: playerKey,
        display_name: r.display_name || playerKey,
        season_label: r.season_label || '2027 Season 1',
        games_played: 0,
        wins_count: 0,
        podiums_count: 0,
        bounties_won: 0,
        season_points: 0,
        last_finish_place: r.last_finish_place ?? null,
        last_played_at: r.last_played_at ?? null,
        isClaimed: false,
        _venueSet: new Set(),
      });
    }
    const bucket = byPlayer.get(playerKey);
    if (r.claimed_at || r.isClaimed) bucket.isClaimed = true;
    bucket.games_played += Math.max(0, Math.round(Number(r.games_played) || 0));
    bucket.wins_count += Math.max(0, Math.round(Number(r.wins_count) || 0));
    bucket.podiums_count += Math.max(0, Math.round(Number(r.podiums_count) || 0));
    bucket.bounties_won += Math.max(0, Math.round(Number(r.bounties_won) || 0));
    bucket.season_points += Math.max(0, Math.round(Number(r.season_points) || 0));
    if (r.league_code) bucket._venueSet.add(String(r.league_code).toUpperCase());
    if (r.last_played_at && (!bucket.last_played_at || String(r.last_played_at) > String(bucket.last_played_at))) {
      bucket.last_played_at = r.last_played_at;
      bucket.last_finish_place = r.last_finish_place ?? bucket.last_finish_place;
      if (r.display_name) bucket.display_name = r.display_name;
    }
  }

  const aggregated = [...byPlayer.values()].map((b) => {
    const memberLeaguesPlayed = [...b._venueSet];
    return {
      player_key: b.player_key,
      display_name: b.display_name,
      season_label: b.season_label,
      games_played: b.games_played,
      wins_count: b.wins_count,
      podiums_count: b.podiums_count,
      bounties_won: b.bounties_won,
      season_points: b.season_points,
      last_finish_place: b.last_finish_place,
      last_played_at: b.last_played_at,
      isClaimed: Boolean(b.isClaimed),
      venuesPlayedCount: Math.max(1, memberLeaguesPlayed.length),
      memberLeaguesPlayed,
    };
  });

  return computeLeaguePlayoffCutline(aggregated, qualifyingSpots);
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
      // ── Public Leagues & Regional Circuits Directory Feed (`?public_leagues=1`) ──
      if (req.query.public_leagues === '1' || req.query.publicLeagues === '1') {
        const stateFilter =
          typeof req.query.state === 'string' && req.query.state.trim()
            ? req.query.state.trim().toUpperCase()
            : '';
        const verticalFilter =
          typeof req.query.vertical === 'string' && req.query.vertical.trim()
            ? req.query.vertical.trim().toLowerCase()
            : '';
        const circuitFilter = normalizeCircuitCode(req.query.circuit);

        let pubQuery = adm.from('growth_live_clocks').select(PUBLIC_CLOCK_COLUMNS);
        if (typeof pubQuery.or === 'function') {
          pubQuery = pubQuery.or('is_public_league.eq.true,vertical.eq.bar_leagues');
        }
        const { data: recentClocks, error: pubErr } = await pubQuery
          .order('updated_at', { ascending: false })
          .limit(120);

        if (pubErr) {
          return res.status(500).json({ error: 'Failed To Load Public Leagues Directory.' });
        }

        const leagues = [];
        for (const row of Array.isArray(recentClocks) ? recentClocks : []) {
          if (!row?.table_code) continue;
          if (isSyntheticGrowthRecord(row)) continue;
          const explicitlyOptedOut =
            row.is_public_league === false ||
            (Array.isArray(row.payout_structure) &&
              row.payout_structure.some((x) => x?.__clockMeta && x.is_public_league === false));
          const { meta } = unpackClockPayoutAndMeta(row);
          if (explicitlyOptedOut || (meta.is_public_league !== true && row.vertical !== 'bar_leagues')) {
            continue;
          }
          if (stateFilter && String(meta.league_state || '').toUpperCase() !== stateFilter) {
            continue;
          }
          if (verticalFilter && String(row.vertical || '').toLowerCase() !== verticalFilter) {
            continue;
          }
          if (circuitFilter && meta.circuit_code !== circuitFilter) {
            continue;
          }
          leagues.push({
            tableCode: row.table_code,
            eventTitle: row.event_title || 'Public Poker League',
            vertical: row.vertical || 'bar_leagues',
            vendorName: row.cobrand_vendor_name || null,
            circuitCode: meta.circuit_code || null,
            leagueCity: meta.league_city || null,
            leagueState: meta.league_state || null,
            qualifyingSpots: meta.qualifying_spots || 9,
            championshipDate: meta.championship_date || null,
            maxSeats: Number(row.max_seats || 9),
            gameMode: row.game_mode || 'tournament',
            qrScansTotal: Number(meta.qr_scans_total || 0),
            listingOrigin: row.listing_origin || 'organizer_verified',
            sourceUrl: row.source_url || null,
            onlineWarmupClubUrl: row.online_warmup_club_url || null,
            updatedAt: row.updated_at || null,
          });
        }

        return res.status(200).json({ ok: true, leagues });
      }

      const explicitCircuitParam = normalizeCircuitCode(req.query.circuit);
      const code = normalizeTableCode(req.query.code);

      // Direct circuit standings lookup (`?circuit=CIRCUIT-XXXX` without table code)
      if (!code && explicitCircuitParam) {
        let cirClocksQuery = adm.from('growth_live_clocks').select(PUBLIC_CLOCK_COLUMNS);
        if (typeof cirClocksQuery.or === 'function') {
          cirClocksQuery = cirClocksQuery.or(
            `circuit_code.eq.${explicitCircuitParam},payout_structure.cs.[{"__clockMeta":true,"circuit_code":"${explicitCircuitParam}"}]`
          );
        }
        const { data: allClocks, error: cirClocksErr } = await cirClocksQuery
          .order('updated_at', { ascending: false })
          .limit(200);

        if (cirClocksErr) {
          return res.status(500).json({ error: 'Failed To Load Regional Circuit.' });
        }

        const memberCodes = [];
        const seenCodes = new Set();
        let qualifyingSpots = 9;
        let championshipDate = null;
        let eventTitle = `${explicitCircuitParam} Regional Circuit`;

        for (const cRow of Array.isArray(allClocks) ? allClocks : []) {
          if (!cRow?.table_code) continue;
          if (isSyntheticGrowthRecord(cRow)) continue;
          const { meta: cMeta } = unpackClockPayoutAndMeta(cRow);
          if (cMeta.circuit_code === explicitCircuitParam && !seenCodes.has(cRow.table_code)) {
            seenCodes.add(cRow.table_code);
            if (memberCodes.length === 0) {
              qualifyingSpots = cMeta.qualifying_spots || 9;
              championshipDate = cMeta.championship_date || null;
              if (cRow.cobrand_vendor_name) {
                eventTitle = `${cRow.cobrand_vendor_name} (${explicitCircuitParam})`;
              }
            }
            if (memberCodes.length < 40) memberCodes.push(cRow.table_code);
          }
        }

        let rawStandings = [];
        if (memberCodes.length > 0) {
          const { data: stRows, error: stErr } = await adm
            .from('growth_league_standings')
            .select(
              'id, league_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at, claimed_at'
            )
            // in-list: bounded max 40 member league codes in a regional circuit
            .in('league_code', memberCodes.slice(0, 40))
            .limit(1000);
          if (!stErr && Array.isArray(stRows)) {
            rawStandings = stRows.filter((r) => !isSyntheticGrowthRecord(r));
          }
        }

        const standings = aggregateCircuitStandings(rawStandings, qualifyingSpots);
        return res.status(200).json({
          ok: true,
          rollupMode: 'circuit',
          circuitCode: explicitCircuitParam,
          memberLeagueCodes: memberCodes,
          qualifyingSpots,
          cutlinePoints: standings.cutlinePoints ?? 0,
          championshipDate,
          eventTitle,
          seasonLabel: standings[0]?.season_label || '2027 Season 1',
          standings,
        });
      }

      if (!code) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }
      const wantCircuitRollup =
        String(req.query.rollup || '').toLowerCase() === 'circuit' || Boolean(explicitCircuitParam);
      const includeLeague =
        req.query.include === 'league' ||
        req.query.league === '1' ||
        req.query.standings === '1' ||
        wantCircuitRollup;

      const [
        { data: clock, error: clockErr },
        { count: confirmedCount, error: confErr },
        { count: waitlistCount, error: waitErr },
        leagueQueryRes,
        hostMetaRes,
      ] = await Promise.all([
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
        includeLeague
          ? adm
              .from('growth_league_standings')
              .select(
                'id, league_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at, claimed_at'
              )
              .eq('league_code', code)
              .order('season_points', { ascending: false })
              .order('wins_count', { ascending: false })
              .order('podiums_count', { ascending: false })
              .limit(200)
          : Promise.resolve({ data: null, error: null }),
        adm
          .from('growth_captured_leads')
          .select('id, table_code, vertical, organization_name, display_name, converted_user_id, created_at, tool_config')
          .eq('table_code', code)
          .maybeSingle(),
      ]);

      if (clockErr) {
        return res.status(500).json({ error: 'Failed To Load Live Clock.' });
      }

      const hostData = !hostMetaRes?.error ? hostMetaRes?.data : null;

      const formattedClock = formatClockForResponse(clock, hostData);
      const { meta: extractedMeta } = unpackClockPayoutAndMeta(clock, hostData);
      const seatRequests = extractedMeta.seat_requests;
      const pendingSeatRequestsCount = seatRequests.filter((r) => r.status === 'pending').length;
      const effectiveRebuyCount = formattedClock
        ? formattedClock.rebuy_count
        : extractedMeta.rebuy_count;

      const qualifyingSpots = extractedMeta.qualifying_spots || 9;
      const championshipDate = extractedMeta.championship_date || null;
      const circuitCode = extractedMeta.circuit_code || null;

      const responseBody = {
        ok: true,
        clock: formattedClock,
        seatsTaken: confErr ? 0 : Number(confirmedCount || 0),
        waitlistCount: waitErr ? 0 : Number(waitlistCount || 0),
        seatRequests,
        pendingSeatRequestsCount,
        rebuyCount: Number(effectiveRebuyCount || 0),
        addonCount: Number(extractedMeta.addon_count || 0),
        playerBounties: extractedMeta.player_bounties || {},
        qrScansTotal: Number(extractedMeta.qr_scans_total || 0),
        qrScansBySurface: extractedMeta.qr_scans_by_surface,
        activeBreak: extractedMeta.active_break || null,
        sessionNumber: Number(extractedMeta.session_number || 1),
        circuitCode,
        isPublicLeague: Boolean(extractedMeta.is_public_league),
        leagueCity: extractedMeta.league_city || null,
        leagueState: extractedMeta.league_state || null,
        qualifyingSpots,
        championshipDate,
        targetRaiseDollars: Number(extractedMeta.target_raise_dollars || 0),
        onlineWarmupClubUrl: formattedClock?.online_warmup_club_url || null,
        listingOrigin: formattedClock?.listing_origin || 'organizer_verified',
        sourceUrl: formattedClock?.source_url || null,
        pendingSponsorPledges: sanitizePublicPendingPledges(extractedMeta.pending_sponsor_pledges),
      };

      if (includeLeague) {
        const eventTitle =
          formattedClock?.event_title ||
          hostData?.organization_name ||
          (hostData?.display_name ? `${hostData.display_name}'s Poker League` : 'Smarter.Poker Season League');
        const vertical =
          formattedClock?.vertical ||
          hostData?.vertical ||
          inferVerticalFromTableCode(code, 'home_games');
        const cobrandVendorName =
          formattedClock?.cobrand_vendor_name ||
          hostData?.tool_config?.cobrandVendorName ||
          null;

        const targetCircuit = explicitCircuitParam || (wantCircuitRollup ? circuitCode : null);
        if (wantCircuitRollup && targetCircuit) {
          let rollupQuery = adm.from('growth_live_clocks').select(PUBLIC_CLOCK_COLUMNS);
          if (typeof rollupQuery.or === 'function') {
            rollupQuery = rollupQuery.or(
              `circuit_code.eq.${targetCircuit},payout_structure.cs.[{"__clockMeta":true,"circuit_code":"${targetCircuit}"}]`
            );
          }
          const { data: allClocks, error: cirErr } = await rollupQuery
            .order('updated_at', { ascending: false })
            .limit(200);

          const memberSet = new Set();
          if (circuitCode === targetCircuit) memberSet.add(code);
          if (!cirErr && Array.isArray(allClocks)) {
            for (const cRow of allClocks) {
              if (!cRow?.table_code || memberSet.size >= 40) continue;
              if (isSyntheticGrowthRecord(cRow)) continue;
              const { meta: cMeta } = unpackClockPayoutAndMeta(cRow);
              if (cMeta.circuit_code === targetCircuit) {
                memberSet.add(cRow.table_code);
              }
            }
          }
          const memberCodes = [...memberSet].slice(0, 40);
          let circuitRows = [];
          if (memberCodes.length > 0) {
            const { data: cirStRows, error: cirStErr } = await adm
              .from('growth_league_standings')
              .select(
                'id, league_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at, claimed_at'
              )
              // in-list: bounded max 40 member league codes in a regional circuit
              .in('league_code', memberCodes.slice(0, 40))
              .limit(1000);
            if (!cirStErr && Array.isArray(cirStRows)) {
              circuitRows = cirStRows.filter((r) => !isSyntheticGrowthRecord(r));
            }
          }
          const circuitStandings = aggregateCircuitStandings(circuitRows, qualifyingSpots);
          responseBody.rollupMode = 'circuit';
          responseBody.circuitCode = targetCircuit;
          responseBody.memberLeagueCodes = memberCodes;
          responseBody.standings = circuitStandings;
          responseBody.cutlinePoints = circuitStandings.cutlinePoints ?? 0;
          responseBody.eventTitle = eventTitle;
          responseBody.vertical = vertical;
          responseBody.cobrandVendorName = cobrandVendorName;
          responseBody.seasonLabel = circuitStandings[0]?.season_label || '2027 Season 1';
        } else {
          const isSyntheticHostOrClock = Boolean(
            (clock && isSyntheticGrowthRecord(clock)) ||
              (hostData && isSyntheticGrowthRecord(hostData))
          );
          const rawStandings =
            !isSyntheticHostOrClock && !leagueQueryRes?.error && Array.isArray(leagueQueryRes?.data)
              ? leagueQueryRes.data.filter((r) => !isSyntheticGrowthRecord(r))
              : [];
          const standings = computeLeaguePlayoffCutline(rawStandings, qualifyingSpots);
          responseBody.rollupMode = 'venue';
          responseBody.standings = standings;
          responseBody.cutlinePoints = standings.cutlinePoints ?? 0;
          responseBody.eventTitle = eventTitle;
          responseBody.vertical = vertical;
          responseBody.cobrandVendorName = cobrandVendorName;
          responseBody.seasonLabel = standings[0]?.season_label || '2027 Season 1';
        }
      }

      return res.status(200).json(responseBody);
    }

    // POST: Seat-Phone Rebuy/Add-On/Bounty Requests OR Host Clock & Approval Queue Mutations
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    // ── Phase 11 #7: Claim Unclaimed Public League / Clock Listing (`claim_unclaimed_listing`) ──
    if (action === 'claim_unclaimed_listing') {
      const cleanCode = normalizeTableCode(body.tableCode || body.code);
      if (!cleanCode) {
        return res.status(400).json({ error: 'Valid Table Code Is Required.' });
      }
      const claimBot = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!claimBot.ok) {
        return res.status(400).json({ error: claimBot.error, reason: claimBot.reason });
      }
      const claimContact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
      if (!claimContact.ok) {
        return res.status(400).json({ error: claimContact.error, suggestion: claimContact.suggestion });
      }
      let hashedPin = null;
      if (body.hostPin !== undefined && body.hostPin !== null && String(body.hostPin).trim() !== '') {
        hashedPin = hashHostPin(body.hostPin);
        if (!hashedPin) {
          return res.status(400).json({ error: 'Host PIN Must Be 4-32 Characters.' });
        }
      }

      const supVals = [claimContact.email, claimContact.phoneE164].filter(Boolean);
      if (supVals.length > 0) {
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('id')
          // in-list: bounded max 2 normalized email/phone values on unclaimed league claim
          .in('normalized_value', supVals.slice(0, 2))
          .limit(1);
        if (supErr) {
          return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
        }
        if (Array.isArray(supRows) && supRows.length > 0) {
          return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
        }
      }

      const { data: clockRows, error: clockReadErr } = await adm
        .from('growth_live_clocks')
        .select(`${PUBLIC_CLOCK_COLUMNS}, host_lead_id`)
        .eq('table_code', cleanCode)
        .limit(1);
      if (clockReadErr) {
        return res.status(500).json({ error: 'Failed To Load League Listing.' });
      }
      const existingClock = Array.isArray(clockRows) ? clockRows[0] || null : clockRows || null;
      if (!existingClock) {
        return res.status(404).json({ error: 'League Listing Not Found.' });
      }
      if (
        existingClock.listing_origin === 'organizer_verified' ||
        (existingClock.host_lead_id && existingClock.listing_origin !== 'public_unclaimed')
      ) {
        return res.status(409).json({
          error: 'This League Listing Has Already Been Claimed And Verified.',
        });
      }

      const nowIso = new Date().toISOString();
      const dbVert = toDbGrowthVertical(
        existingClock.vertical || inferVerticalFromTableCode(cleanCode, 'bar_leagues')
      );
      const dbRole = toDbGrowthRoleType('bar_league_director', dbVert);
      const cleanName = cleanSafeSponsorText(body.displayName || body.contactName, 120);
      const cleanOrg = cleanSafeSponsorText(body.organizationName, 140) || existingClock.event_title;
      const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(
        claimContact.contactKey,
        dbVert
      );

      const { data: exLeadRows } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, tool_config')
        .eq('vertical', dbVert)
        .eq('contact_key', claimContact.contactKey)
        .limit(1);
      const exLead = Array.isArray(exLeadRows) ? exLeadRows[0] || null : null;
      const prevTc =
        exLead?.tool_config && typeof exLead.tool_config === 'object' && !Array.isArray(exLead.tool_config)
          ? exLead.tool_config
          : {};

      const b2bScore = classifyB2BDomainAndScore({
        email: claimContact.email,
        vertical: dbVert,
        roleType: dbRole,
        organizationName: cleanOrg,
        stepCompleted: 2,
      });

      const { cleanPayouts, meta } = unpackClockPayoutAndMeta(existingClock);
      const nextMeta = {
        ...meta,
        is_public_league: true,
        ...(hashedPin ? { host_pin_hash: hashedPin } : {}),
      };
      const packedPayouts = packPayoutWithMeta(cleanPayouts, nextMeta);

      const nextTc = {
        ...prevTc,
        isPublicLeague: true,
        leagueCity: existingClock.league_city || prevTc.leagueCity || null,
        leagueState: existingClock.league_state || prevTc.leagueState || null,
        ...(hashedPin ? { hostPinHash: hashedPin } : {}),
        clockMetadata: buildSanitizedClockMetaForStorage(nextMeta),
        claimedUnclaimedListingCode: cleanCode,
        claimedUnclaimedListingAt: nowIso,
        emailDomain: b2bScore.emailDomain || prevTc.emailDomain || null,
        b2bDomainTier: b2bScore.b2bDomainTier || prevTc.b2bDomainTier || 'freemail',
        whaleScore: Math.max(Number(prevTc.whaleScore || 0), b2bScore.whaleScore),
      };

      const { data: savedHostRows, error: hostSaveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code: exLead?.table_code || cleanCode,
            vertical: dbVert,
            role_type: dbRole,
            language: normalizeGrowthLang(body.language),
            email: claimContact.email,
            phone_e164: claimContact.phoneE164,
            contact_key: claimContact.contactKey,
            display_name: cleanName,
            organization_name: cleanOrg,
            city: existingClock.league_city || null,
            state: existingClock.league_state || null,
            whale_score: Math.max(0, Math.min(100, Math.round(Number(nextTc.whaleScore) || 86))),
            triage_status: 'new',
            step_completed: 2,
            sms_opt_in: Boolean(body.smsOptIn),
            tool_config: nextTc,
            updated_at: nowIso,
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id, table_code')
        .limit(1);

      const savedHost = !hostSaveErr && Array.isArray(savedHostRows) ? savedHostRows[0] || null : null;
      if (!savedHost) {
        return res.status(500).json({ error: 'Failed To Create Verified Organizer Session.' });
      }

      const { data: claimedClocks, error: claimClockErr } = await adm
        .from('growth_live_clocks')
        .update({
          host_lead_id: savedHost.id,
          listing_origin: 'organizer_verified',
          ...(cleanOrg ? { event_title: cleanOrg } : {}),
          payout_structure: packedPayouts,
          updated_at: nowIso,
        })
        .eq('table_code', cleanCode)
        .neq('listing_origin', 'organizer_verified')
        .select(PUBLIC_CLOCK_COLUMNS)
        .limit(1);

      const claimedClock =
        !claimClockErr && Array.isArray(claimedClocks) ? claimedClocks[0] || null : null;
      if (!claimedClock) {
        return res.status(409).json({
          error: 'This League Listing Was Already Claimed.',
        });
      }

      await Promise.resolve()
        .then(() =>
          adm
            .from('growth_charity_events')
            .update({
              organizer_lead_id: savedHost.id,
              listing_origin: 'organizer_verified',
              claimed_at: nowIso,
              updated_at: nowIso,
            })
            .eq('table_code', cleanCode)
            .select('id')
            .limit(1)
        )
        .catch(() => null);

      if (typeof growthLifecycleMod.sendGrowthCaptureReceipt === 'function') {
        await growthLifecycleMod
          .sendGrowthCaptureReceipt(adm, {
            req,
            leadId: savedHost.id,
            step: 2,
            vertical: dbVert,
            email: claimContact.email,
            phoneE164: claimContact.phoneE164,
            smsOptIn: Boolean(body.smsOptIn),
            contactKey: claimContact.contactKey,
            tableCode: cleanCode,
            displayName: cleanName,
            notifyOwnerClaim: true,
            claimedListingTitle: claimedClock.event_title || cleanOrg,
          })
          .catch(() => null);
      }

      return res.status(200).json({
        ok: true,
        claimed: true,
        tableCode: cleanCode,
        listingOrigin: 'organizer_verified',
        claimedAt: nowIso,
        leadId: savedHost.id,
        captureToken,
        clock: formatClockForResponse(claimedClock),
      });
    }

    // ── Phase 11 #11: Guest-to-Sponsor Self-Intake (`submit_guest_sponsor_pledge`) ──
    if (action === 'submit_guest_sponsor_pledge') {
      const cleanCode = normalizeTableCode(body.tableCode || body.code);
      if (!cleanCode) {
        return res.status(400).json({ error: 'Valid Table Code Is Required.' });
      }
      const spBot = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!spBot.ok) {
        return res.status(400).json({ error: spBot.error, reason: spBot.reason });
      }
      const sponsorName = cleanSafeSponsorText(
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
          // in-list: bounded max 2 normalized email/phone values on clock sponsor intake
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
              .select(PUBLIC_CLOCK_COLUMNS)
              .eq('table_code', cleanCode)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_captured_leads')
              .select('id, table_code, vertical, organization_name, max_seats, tool_config')
              .eq('table_code', cleanCode)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_charity_events')
              .select('id, slug, table_code, table_sponsor_dollars, sponsor_slots')
              .eq('table_code', cleanCode)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
      ]);

      const existingClock = Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;
      const hostRow = Array.isArray(hostRes?.data) ? hostRes.data[0] || null : null;
      const charRow = Array.isArray(charRes?.data) ? charRes.data[0] || null : null;

      if (!existingClock && !hostRow && !charRow) {
        return res.status(404).json({ error: 'Live Table Not Found For Sponsor Pledge.' });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const pledgeId = `sp_${generateSeatRequestId(nowMs)}`;
      const contactName = cleanSafeSponsorText(body.contactName || body.displayName, 120) || sponsorName;
      const tierLabel = cleanSafeSponsorText(body.tierLabel, 80) || 'Table Sponsor';
      const pledgeDollars =
        cleanInt(body.pledgeDollars, 1, 1000000) ||
        Math.max(50, Number(charRow?.table_sponsor_dollars || 250));
      const websiteUrl = body.websiteUrl ? sanitizeHttpUrl(body.websiteUrl, 240) : null;
      const dbVert = toDbGrowthVertical(
        existingClock?.vertical ||
          hostRow?.vertical ||
          (charRow ? 'charities' : inferVerticalFromTableCode(cleanCode, 'home_games'))
      );
      const applicantKey = `table:${cleanCode}:sponsor_applicant:${spContact.contactKey}`;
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
            parent_table_code: cleanCode,
            seat_status: 'waitlist',
            landing_path: `/table-scan/${cleanCode}`,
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

      const { cleanPayouts, meta } = unpackClockPayoutAndMeta(existingClock, hostRow);
      const nextPending = [
        ...(Array.isArray(meta.pending_sponsor_pledges)
          ? meta.pending_sponsor_pledges.filter((p) => p && p.id !== pledgeId)
          : []),
        pendingEntry,
      ].slice(-30);
      const nextMeta = {
        ...meta,
        pending_sponsor_pledges: nextPending,
      };
      const packedPayouts = packPayoutWithMeta(cleanPayouts, nextMeta);

      if (existingClock) {
        await adm
          .from('growth_live_clocks')
          .update({
            payout_structure: packedPayouts,
            updated_at: nowIso,
          })
          .eq('table_code', cleanCode)
          .select('table_code')
          .limit(1);
      } else {
        await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: cleanCode,
              ...(hostRow?.id ? { host_lead_id: hostRow.id } : {}),
              vertical: dbVert,
              event_title: hostRow?.organization_name || 'Poker Night',
              max_seats: hostRow?.max_seats || 9,
              payout_structure: packedPayouts,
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

      await mirrorClockMetaToHostRowBestEffort(adm, hostRow, nextMeta, nowIso);

      return res.status(200).json({
        ok: true,
        status: 'pending',
        pledgeId,
        tableCode: cleanCode,
        captureToken,
        pledge: sanitizePublicPendingPledges([pendingEntry])[0],
        pendingSponsorPledges: sanitizePublicPendingPledges(nextPending),
      });
    }

    // ── Phase 11 #11: Host-Only Sponsor Approval / Rejection (`approve_guest_sponsor_pledge` / `reject_guest_sponsor_pledge`) ──
    if (
      action === 'approve_guest_sponsor_pledge' ||
      action === 'reject_guest_sponsor_pledge'
    ) {
      const pledgeId = stripControlChars(String(body.pledgeId || body.id || ''), 64);
      if (!pledgeId) {
        return res.status(400).json({ error: 'Valid pledgeId Is Required.' });
      }
      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
      }
      if (authRes.role !== 'host') {
        return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
      }

      const { targetCode, hostRow, existingClock, cleanPayouts, meta } = authRes;
      const pendingList = Array.isArray(meta.pending_sponsor_pledges)
        ? meta.pending_sponsor_pledges
        : [];
      const targetIdx = pendingList.findIndex((p) => String(p?.id || '') === pledgeId);
      if (targetIdx === -1) {
        return res.status(404).json({ error: 'Pending Sponsor Pledge Not Found.' });
      }

      const targetPledge = pendingList[targetIdx];
      const isApprove = action === 'approve_guest_sponsor_pledge';
      const nextStatus = isApprove ? 'approved' : 'rejected';
      const wasAlreadyApproved = targetPledge.status === 'approved';
      const nowIso = new Date().toISOString();

      const resolvedPledge = {
        ...targetPledge,
        status: nextStatus,
        ...(isApprove ? { approvedAt: nowIso } : { rejectedAt: nowIso }),
      };
      const nextPending = pendingList.map((p, idx) => (idx === targetIdx ? resolvedPledge : p));
      const nextMeta = {
        ...meta,
        pending_sponsor_pledges: nextPending,
      };
      const packedPayouts = packPayoutWithMeta(cleanPayouts, nextMeta);

      let nextBanners = Array.isArray(existingClock?.sponsor_banners)
        ? existingClock.sponsor_banners.filter((b) => b && typeof b === 'object')
        : [];
      if (isApprove) {
        const bannerName = String(
          resolvedPledge.sponsorName || resolvedPledge.businessName || 'Event Sponsor'
        ).slice(0, 100);
        if (
          !nextBanners.some(
            (b) => String(b.businessName || '').toLowerCase() === bannerName.toLowerCase()
          )
        ) {
          nextBanners = [
            ...nextBanners,
            {
              businessName: bannerName,
              tableNumber: Number(resolvedPledge.tableNumber) || nextBanners.length + 1,
              tagline: resolvedPledge.tierLabel
                ? `${resolvedPledge.tierLabel} ($${Number(resolvedPledge.pledgeDollars || 0).toLocaleString('en-US')})`
                : null,
            },
          ].slice(0, 30);
        }
      }

      let savedSponsorClock = null;
      if (existingClock) {
        const { data: updRows, error: updErr } = await adm
          .from('growth_live_clocks')
          .update({
            sponsor_banners: nextBanners,
            payout_structure: packedPayouts,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        savedSponsorClock = !updErr && Array.isArray(updRows) ? updRows[0] || null : null;
      } else {
        const { data: insRows, error: insErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              ...(hostRow?.id ? { host_lead_id: hostRow.id } : {}),
              vertical: toDbGrowthVertical(
                hostRow?.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow?.organization_name || 'Poker Night',
              sponsor_banners: nextBanners,
              payout_structure: packedPayouts,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        savedSponsorClock = !insErr && Array.isArray(insRows) ? insRows[0] || null : null;
      }

      await mirrorClockMetaToHostRowBestEffort(adm, hostRow, nextMeta, nowIso);

      // Sync sponsor lead row + charity event sponsor_slots / sponsor_pledge_count
      if (resolvedPledge.leadId) {
        const spLeadRes = await Promise.resolve()
          .then(() =>
            adm
              .from('growth_captured_leads')
              .select('id, tool_config')
              .eq('id', resolvedPledge.leadId)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null }));
        const spLead =
          !spLeadRes?.error && Array.isArray(spLeadRes?.data) ? spLeadRes.data[0] || null : null;
        if (spLead) {
          const prevTc =
            spLead.tool_config && typeof spLead.tool_config === 'object' && !Array.isArray(spLead.tool_config)
              ? spLead.tool_config
              : {};
          await Promise.resolve()
            .then(() =>
              adm
                .from('growth_captured_leads')
                .update({
                  seat_status: isApprove ? 'confirmed' : 'declined',
                  tool_config: {
                    ...prevTc,
                    status: nextStatus,
                    pledgeType: isApprove ? 'table_sponsor' : 'guest_sponsor_applicant',
                  },
                  updated_at: nowIso,
                })
                .eq('id', spLead.id)
                .select('id')
                .limit(1)
            )
            .catch(() => null);
        }
      }

      const charLookup = await Promise.resolve()
        .then(() =>
          adm
            .from('growth_charity_events')
            .select('id, sponsor_pledge_count, sponsor_slots')
            .eq('table_code', targetCode)
            .limit(1)
        )
        .catch(() => ({ data: [], error: null }));
      const charRow =
        !charLookup?.error && Array.isArray(charLookup?.data) ? charLookup.data[0] || null : null;
      if (charRow?.id) {
        const prevSlots = Array.isArray(charRow.sponsor_slots)
          ? charRow.sponsor_slots.filter((s) => s && typeof s === 'object')
          : [];
        const hasSlot = prevSlots.some((s) => String(s.id || '') === pledgeId);
        const nextCharSlots = hasSlot
          ? prevSlots.map((s) => (String(s.id || '') === pledgeId ? resolvedPledge : s))
          : [...prevSlots, resolvedPledge].slice(-30);
        const nextCount =
          Math.max(0, Number(charRow.sponsor_pledge_count || 0)) +
          (isApprove && !wasAlreadyApproved ? 1 : 0);
        await Promise.resolve()
          .then(() =>
            adm
              .from('growth_charity_events')
              .update({
                sponsor_slots: nextCharSlots,
                sponsor_pledge_count: nextCount,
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
        status: nextStatus,
        pledgeId,
        tableCode: targetCode,
        sponsorBanners: nextBanners,
        pendingSponsorPledges: sanitizePublicPendingPledges(nextPending),
        clock: formatClockForResponse(savedSponsorClock, hostRow),
      });
    }

    // ── Phase 11 #12: Host-Only Year-Round Club Arena Online Warmup Club (`announce_online_warmup_club`) ──
    if (action === 'announce_online_warmup_club') {
      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
      }
      if (authRes.role !== 'host') {
        return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
      }

      const { targetCode, hostRow, existingClock } = authRes;
      const rawWarmupInput = body.onlineWarmupClubUrl ?? body.online_warmup_club_url;
      let validatedWarmupUrl = null;

      if (rawWarmupInput !== undefined && rawWarmupInput !== null && String(rawWarmupInput).trim() !== '') {
        validatedWarmupUrl = validateAndNormalizeWarmupClubUrl(String(rawWarmupInput));
        if (!validatedWarmupUrl) {
          return res.status(400).json({
            error:
              'Invalid onlineWarmupClubUrl. Must Be An https://smarter.poker/hub/club-arena Or https://smarter.poker/clubs/... URL.',
          });
        }
      } else if (body.autoGenerate === true) {
        validatedWarmupUrl = buildClubArenaWarmupUrl({
          tableCode: targetCode,
          format: body.format || 'NLH',
          maxSeats: existingClock?.max_seats || hostRow?.max_seats || 9,
          includeHorses: body.includeHorses !== false,
          eventTitle: existingClock?.event_title || hostRow?.organization_name || 'Online Warmup Club',
        });
      } else {
        return res.status(400).json({
          error:
            'Provide A Valid https://smarter.poker/hub/club-arena Or /clubs/... onlineWarmupClubUrl.',
        });
      }

      const nowIso = new Date().toISOString();
      let savedWarmupClock = null;

      if (existingClock) {
        const { data: updRows, error: updErr } = await adm
          .from('growth_live_clocks')
          .update({
            online_warmup_club_url: validatedWarmupUrl,
            level_started_at: existingClock.level_started_at ?? null,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        savedWarmupClock = !updErr && Array.isArray(updRows) ? updRows[0] || null : null;
        if (updErr || !savedWarmupClock) {
          return res.status(500).json({ error: 'Failed To Save Online Warmup Club URL.' });
        }
      } else {
        const { data: insRows, error: insErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              ...(hostRow?.id ? { host_lead_id: hostRow.id } : {}),
              vertical: toDbGrowthVertical(
                hostRow?.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow?.organization_name || 'Poker Night',
              max_seats: hostRow?.max_seats || 9,
              is_paused: true,
              level_started_at: null,
              online_warmup_club_url: validatedWarmupUrl,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        savedWarmupClock = !insErr && Array.isArray(insRows) ? insRows[0] || null : null;
        if (insErr || !savedWarmupClock) {
          return res.status(500).json({ error: 'Failed To Initialize Online Warmup Club Clock.' });
        }
      }

      await Promise.resolve()
        .then(() =>
          adm
            .from('growth_charity_events')
            .update({
              online_warmup_enabled: true,
              updated_at: nowIso,
            })
            .eq('table_code', targetCode)
            .select('id')
            .limit(1)
        )
        .catch(() => null);

      return res.status(200).json({
        ok: true,
        tableCode: targetCode,
        onlineWarmupClubUrl: validatedWarmupUrl,
        clock: formatClockForResponse(savedWarmupClock, hostRow),
      });
    }

    // ── Public Player Action: Seat-Phone Rebuy / Add-On / Knockout Bounty Request ──
    if (action === 'request_seat_action') {
      const cleanCode = normalizeTableCode(body.code || body.tableCode);
      if (!cleanCode) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }
      const playerName = stripControlChars(body.playerName || body.displayName || '', 60);
      if (playerName.length < 2 || playerName.length > 60) {
        return res.status(400).json({ error: 'Player Name (2-60 Characters) Is Required.' });
      }
      const requestType = String(body.requestType || '').trim().toLowerCase();
      if (!ALLOWED_SEAT_REQUEST_TYPES.has(requestType)) {
        return res.status(400).json({
          error: 'Invalid requestType. Expected rebuy, addon, Or bounty_claim.',
        });
      }

      const [
        { data: existingClock, error: exClockErr },
        { data: hostRow, error: hostReadErr },
      ] = await Promise.all([
        adm
          .from('growth_live_clocks')
          .select(PUBLIC_CLOCK_COLUMNS)
          .eq('table_code', cleanCode)
          .maybeSingle(),
        adm
          .from('growth_captured_leads')
          .select('id, table_code, vertical, organization_name, max_seats, tool_config')
          .eq('table_code', cleanCode)
          .maybeSingle(),
      ]);

      if (exClockErr) {
        return res.status(500).json({ error: 'Failed To Load Live Clock State.' });
      }
      if (!existingClock && (hostReadErr || !hostRow)) {
        return res.status(404).json({ error: 'Live Table Not Found For Seat Request.' });
      }

      const { cleanPayouts, meta } = unpackClockPayoutAndMeta(existingClock, hostRow);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const lowerPlayer = playerName.toLowerCase();

      const duplicatePending = meta.seat_requests.find((item) => {
        if (item.status !== 'pending' || item.requestType !== requestType) return false;
        if (item.playerName.toLowerCase() !== lowerPlayer) return false;
        const createdMs = Date.parse(item.createdAt || '');
        return Number.isFinite(createdMs) && nowMs - createdMs >= 0 && nowMs - createdMs < SEAT_ACTION_DEDUPE_WINDOW_MS;
      });

      if (duplicatePending) {
        const pendingCount = meta.seat_requests.filter((r) => r.status === 'pending').length;
        return res.status(200).json({
          ok: true,
          deduplicated: true,
          request: duplicatePending,
          seatRequests: meta.seat_requests,
          pendingCount,
          rebuyCount: meta.rebuy_count,
          addonCount: meta.addon_count,
          playerBounties: meta.player_bounties,
        });
      }

      const newRequest = {
        id: generateSeatRequestId(nowMs),
        requestType,
        playerName,
        seatLabel: stripControlChars(body.seatLabel || '', 32) || null,
        targetPlayerName: stripControlChars(body.targetPlayerName || '', 60) || null,
        note: stripControlChars(body.note || '', 140) || null,
        status: 'pending',
        createdAt: nowIso,
      };

      const nextSeatRequests = capSeatRequestsQueue([...meta.seat_requests, newRequest]);
      const nextMeta = {
        ...meta,
        seat_requests: nextSeatRequests,
      };
      const packedPayouts = packPayoutWithMeta(cleanPayouts, nextMeta);

      if (existingClock) {
        const { data: updClock, error: updClockErr } = await adm
          .from('growth_live_clocks')
          .update({
            payout_structure: packedPayouts,
            updated_at: nowIso,
          })
          .eq('table_code', cleanCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (updClockErr || !updClock) {
          return res.status(500).json({ error: 'Failed To Record Seat Request.' });
        }
      } else if (hostRow) {
        const dbVert = toDbGrowthVertical(
          hostRow.vertical || inferVerticalFromTableCode(cleanCode, 'home_games')
        );
        const { data: insClock, error: insClockErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: cleanCode,
              host_lead_id: hostRow.id,
              vertical: dbVert,
              event_title: hostRow.organization_name || 'Poker Night',
              max_seats: hostRow.max_seats || 9,
              payout_structure: packedPayouts,
              rebuy_count: nextMeta.rebuy_count,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (insClockErr || !insClock) {
          return res.status(500).json({ error: 'Failed To Initialize Live Clock Seat Queue.' });
        }
      }

      if (hostRow?.id) {
        const existingHostTc =
          hostRow.tool_config && typeof hostRow.tool_config === 'object' && !Array.isArray(hostRow.tool_config)
            ? hostRow.tool_config
            : {};
        const { data: hostUpd, error: hostUpdErr } = await adm
          .from('growth_captured_leads')
          .update({
            tool_config: { ...existingHostTc, clockMetadata: nextMeta },
            updated_at: nowIso,
          })
          .eq('id', hostRow.id)
          .select('id');
        if (hostUpdErr) void hostUpd;
      }

      const pendingCount = nextSeatRequests.filter((r) => r.status === 'pending').length;
      return res.status(200).json({
        ok: true,
        deduplicated: false,
        request: newRequest,
        seatRequests: nextSeatRequests,
        pendingCount,
        rebuyCount: nextMeta.rebuy_count,
        addonCount: nextMeta.addon_count,
        playerBounties: nextMeta.player_bounties,
      });
    }

    // ── Host Or Floor Assistant 1-Tap Approval Queue Resolution (/tv/[code] or Host Remote) ──
    if (action === 'resolve_seat_action') {
      const requestId = stripControlChars(body.requestId || '', 64);
      const rawResolution = String(body.resolution || '').trim().toLowerCase();
      const resolution =
        rawResolution === 'approve' || rawResolution === 'approved'
          ? 'approve'
          : rawResolution === 'dismiss' || rawResolution === 'dismissed'
            ? 'dismiss'
            : null;

      if (!requestId || !resolution) {
        return res.status(400).json({
          error: 'Valid requestId And resolution (approve | dismiss) Are Required.',
        });
      }

      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status).json({ error: authRes.error });
      }

      const { role, targetCode, hostRow, existingClock, cleanPayouts, meta } = authRes;

      const targetIdx = meta.seat_requests.findIndex((r) => r.id === requestId);
      if (targetIdx === -1) {
        return res.status(404).json({ error: 'Seat Request Not Found.' });
      }

      const targetReq = meta.seat_requests[targetIdx];
      if (targetReq.status !== 'pending') {
        const pendingCount = meta.seat_requests.filter((r) => r.status === 'pending').length;
        return res.status(200).json({
          ok: true,
          role,
          idempotent: true,
          resolvedRequest: targetReq,
          seatRequests: meta.seat_requests,
          pendingCount,
          rebuyCount: meta.rebuy_count,
          addonCount: meta.addon_count,
          playerBounties: meta.player_bounties,
        });
      }

      const nowIso = new Date().toISOString();
      const resolvedStatus = resolution === 'approve' ? 'approved' : 'dismissed';
      const resolvedRequest = {
        ...targetReq,
        status: resolvedStatus,
        resolvedAt: nowIso,
      };

      const nextSeatRequests = meta.seat_requests.map((r, i) => (i === targetIdx ? resolvedRequest : r));
      let nextRebuyCount = Math.max(Number(existingClock?.rebuy_count || 0), meta.rebuy_count);
      let nextAddonCount = meta.addon_count;
      let nextBountyClaimsApproved = meta.bounty_claims_approved;
      const nextPlayerBounties = { ...meta.player_bounties };

      if (resolvedStatus === 'approved') {
        if (targetReq.requestType === 'rebuy') {
          nextRebuyCount += 1;
        } else if (targetReq.requestType === 'addon') {
          nextAddonCount += 1;
        } else if (targetReq.requestType === 'bounty_claim') {
          nextBountyClaimsApproved += 1;
          nextPlayerBounties[targetReq.playerName] =
            (Number(nextPlayerBounties[targetReq.playerName]) || 0) + 1;
        }
      }

      const nextMeta = {
        ...meta,
        seat_requests: capSeatRequestsQueue(nextSeatRequests),
        rebuy_count: nextRebuyCount,
        addon_count: nextAddonCount,
        bounty_claims_approved: nextBountyClaimsApproved,
        player_bounties: nextPlayerBounties,
      };
      const packedPayouts = packPayoutWithMeta(cleanPayouts, nextMeta);

      if (existingClock) {
        const { data: updClock, error: updClockErr } = await adm
          .from('growth_live_clocks')
          .update({
            payout_structure: packedPayouts,
            rebuy_count: nextRebuyCount,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (updClockErr || !updClock) {
          return res.status(500).json({ error: 'Failed To Persist Seat Request Resolution.' });
        }
      } else if (hostRow) {
        const { data: insClock, error: insClockErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              host_lead_id: hostRow.id,
              vertical: toDbGrowthVertical(
                hostRow.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow.organization_name || 'Poker Night',
              max_seats: hostRow.max_seats || 9,
              payout_structure: packedPayouts,
              rebuy_count: nextRebuyCount,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (insClockErr || !insClock) {
          return res.status(500).json({ error: 'Failed To Persist Seat Request Resolution.' });
        }
      }

      await mirrorClockMetaToHostRowBestEffort(adm, hostRow, nextMeta, nowIso);

      const pendingCount = nextMeta.seat_requests.filter((r) => r.status === 'pending').length;
      return res.status(200).json({
        ok: true,
        role,
        resolvedRequest,
        seatRequests: nextMeta.seat_requests,
        pendingCount,
        rebuyCount: nextRebuyCount,
        addonCount: nextAddonCount,
        playerBounties: nextPlayerBounties,
      });
    }

    // ── Break / Color-Up Countdown (`start_break` / `end_break` - Host or Assistant) ──
    if (action === 'start_break' || action === 'end_break') {
      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
      }
      const { role, targetCode, hostRow, existingClock, cleanPayouts, meta } = authRes;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      let nextActiveBreak = null;
      let breakMins = 0;
      if (action === 'start_break') {
        breakMins = cleanInt(body.durationMinutes, 1, 90) ?? 15;
        const defaultBreakLabel =
          body.durationMinutes !== undefined
            ? `${breakMins}-Minute Color-Up Break`
            : '15-Minute Color-Up Break';
        const cleanLabel =
          stripControlChars(
            typeof body.label === 'string' && body.label.trim() ? body.label : defaultBreakLabel,
            100
          ) || defaultBreakLabel;
        nextActiveBreak = {
          label: cleanLabel,
          durationSeconds: breakMins * 60,
          startedAt: nowIso,
          endsAt: new Date(nowMs + breakMins * 60000).toISOString(),
        };
      }

      const nextMeta = {
        ...meta,
        active_break: nextActiveBreak,
      };
      const packedPayouts = packPayoutWithMeta(cleanPayouts, nextMeta);

      let savedBreakClock = null;
      if (existingClock) {
        const updatePayload =
          action === 'start_break'
            ? {
                payout_structure: packedPayouts,
                is_paused: true,
                level_started_at: null,
                updated_at: nowIso,
              }
            : {
                payout_structure: packedPayouts,
                ...(typeof body.isPaused === 'boolean'
                  ? {
                      is_paused: body.isPaused,
                      level_started_at: body.isPaused ? null : nowIso,
                    }
                  : {}),
                updated_at: nowIso,
              };
        const { data: updClock, error: updErr } = await adm
          .from('growth_live_clocks')
          .update(updatePayload)
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (updErr || !updClock) {
          return res.status(500).json({ error: 'Failed To Update Break State.' });
        }
        savedBreakClock = updClock;
      } else if (hostRow) {
        const { data: insClock, error: insErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              host_lead_id: hostRow.id,
              vertical: toDbGrowthVertical(
                hostRow.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow.organization_name || 'Poker Night',
              max_seats: hostRow.max_seats || 9,
              is_paused: true,
              level_started_at: null,
              payout_structure: packedPayouts,
              rebuy_count: nextMeta.rebuy_count,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (insErr || !insClock) {
          return res.status(500).json({ error: 'Failed To Initialize Break Clock.' });
        }
        savedBreakClock = insClock;
      } else {
        return res.status(404).json({ error: 'Live Clock Not Found.' });
      }

      await mirrorClockMetaToHostRowBestEffort(adm, hostRow, nextMeta, nowIso);

      if (action === 'start_break' && nextActiveBreak) {
        await broadcastTableWebPush(adm, targetCode, {
          title: `${savedBreakClock.event_title || 'Poker Night'} - ${nextActiveBreak.label}`,
          body: `${breakMins}-Minute Break In Progress. Main Blind Clock Is Paused.`,
          url: `/table-scan/${encodeURIComponent(targetCode)}`,
          tag: `clock-break-${targetCode}`,
          data: { activeBreak: nextActiveBreak },
        }).catch(() => null);
      }

      return res.status(200).json({
        ok: true,
        role,
        activeBreak: nextActiveBreak,
        clock: formatClockForResponse(savedBreakClock, hostRow),
      });
    }

    // ── Host-Only Competitor Standings Migration Importer (`import_migrated_standings`) ──
    if (action === 'import_migrated_standings') {
      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
      }
      if (authRes.role !== 'host') {
        return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
      }

      const { targetCode, meta } = authRes;
      const candidateStandingsInputs = [
        body.rawStandingsText,
        body.standingsText,
        body.rawStandings,
        body.standings,
        body.csv,
        body.rows,
      ];
      let rawInput = '';
      for (const candidate of candidateStandingsInputs) {
        if (typeof candidate === 'string' && candidate.trim()) {
          rawInput = candidate;
          break;
        }
        if (Array.isArray(candidate) && candidate.length > 0) {
          rawInput = candidate;
          break;
        }
      }
      const parsed = parseCompetitorStandingsImport(rawInput, { maxRows: 250 });
      if (!parsed.ok || parsed.rows.length === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Provide Valid Competitor Standings Rows (Player Name And Season Points).',
          rejectedLines: parsed.rejectedLines,
        });
      }

      const seasonLabel = cleanStr(body.seasonLabel, 60) || '2027 Season 1';
      const circuitCode =
        meta.circuit_code || normalizeCircuitCode(body.circuitCode) || null;
      const nowIso = new Date().toISOString();

      const upsertPayloads = parsed.rows.map((r) => ({
        league_code: targetCode,
        season_label: seasonLabel,
        player_key: r.player_key,
        display_name: r.display_name,
        season_points: Math.max(0, Math.round(Number(r.season_points) || 0)),
        games_played: Math.max(0, Math.round(Number(r.games_played) || 0)),
        wins_count: Math.max(0, Math.round(Number(r.wins_count) || 0)),
        podiums_count: Math.max(0, Math.round(Number(r.podiums_count) || 0)),
        bounties_won: Math.max(0, Math.round(Number(r.bounties_won) || 0)),
        ...(circuitCode ? { circuit_code: circuitCode } : {}),
        last_played_at: nowIso,
        updated_at: nowIso,
      }));

      const { data: savedRows, error: upErr } = await adm
        .from('growth_league_standings')
        .upsert(upsertPayloads, { onConflict: 'league_code,season_label,player_key' })
        .select(
          'id, league_code, season_label, player_key, display_name, season_points, games_played, wins_count, podiums_count, bounties_won, claimed_at'
        );

      if (upErr || !Array.isArray(savedRows)) {
        return res.status(500).json({ error: 'Failed To Import Migrated League Standings.' });
      }

      const annotated = computeLeaguePlayoffCutline(savedRows, meta.qualifying_spots || 9);
      const claimLinks = parsed.rows.map((r) => ({
        playerKey: r.player_key,
        displayName: r.display_name,
        seasonPoints: r.season_points,
        claimUrl: `https://smarter.poker/league/${encodeURIComponent(targetCode)}?player=${encodeURIComponent(r.display_name)}`,
      }));

      return res.status(200).json({
        ok: true,
        tableCode: targetCode,
        leagueCode: targetCode,
        importedCount: savedRows.length,
        rejectedCount: parsed.rejectedLines.length,
        rejectedLines: parsed.rejectedLines,
        seasonLabel,
        circuitCode,
        claimUrl: `https://smarter.poker/league/${encodeURIComponent(targetCode)}`,
        claimLinks,
        standings: annotated,
      });
    }

    // ── Host-Only Live Rainout Rescue Broadcast (`announce_rainout_rescue`) ──
    if (action === 'announce_rainout_rescue') {
      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
      }
      if (authRes.role !== 'host') {
        return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
      }

      const normalizedRescueUrl = validateAndNormalizeBroadcastRescueUrl(
        body.clubArenaRescueUrl ?? body.rescueUrl
      );
      if (!normalizedRescueUrl) {
        return res.status(400).json({
          error:
            'Invalid clubArenaRescueUrl. Provide A Valid https://smarter.poker/... Or /hub/club-arena... URL.',
        });
      }

      const { targetCode, hostRow, existingClock } = authRes;
      const nowIso = new Date().toISOString();
      let savedRescueClock = null;

      if (existingClock) {
        // Strictly preserve existingClock.level_started_at so running timers are never rewound!
        const { data: updRows, error: updErr } = await adm
          .from('growth_live_clocks')
          .update({
            club_arena_rescue_url: normalizedRescueUrl,
            rescue_announced_at: nowIso,
            level_started_at: existingClock.level_started_at ?? null,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        const updClock = Array.isArray(updRows) ? updRows[0] : updRows;
        if (updErr || !updClock) {
          return res.status(500).json({ error: 'Failed To Broadcast Rainout Rescue URL.' });
        }
        savedRescueClock = updClock;
      } else if (hostRow) {
        const { data: insRows, error: insErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              host_lead_id: hostRow.id,
              vertical: toDbGrowthVertical(
                hostRow.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow.organization_name || 'Poker Night',
              max_seats: hostRow.max_seats || 9,
              is_paused: true,
              level_started_at: null,
              club_arena_rescue_url: normalizedRescueUrl,
              rescue_announced_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        const insClock = Array.isArray(insRows) ? insRows[0] : insRows;
        if (insErr || !insClock) {
          return res.status(500).json({ error: 'Failed To Initialize Rainout Rescue Clock.' });
        }
        savedRescueClock = insClock;
      } else {
        return res.status(404).json({ error: 'Live Clock Not Found.' });
      }

      const notifyStats = await notifyTableRainoutRescuePlayers(adm, {
        tableCode: targetCode,
        eventTitle: savedRescueClock.event_title || hostRow?.organization_name || 'Poker Night',
        clubArenaRescueUrl: normalizedRescueUrl,
        rescueAnnouncedAt: nowIso,
      }).catch(() => ({ notifiedPlayersCount: 0, pushSentCount: 0, emailsSentCount: 0, smsSentCount: 0 }));

      return res.status(200).json({
        ok: true,
        tableCode: targetCode,
        clubArenaRescueUrl: normalizedRescueUrl,
        rescueAnnouncedAt: nowIso,
        notifiedPlayersCount: Number(notifyStats?.notifiedPlayersCount || 0),
        pushSentCount: Number(notifyStats?.pushSentCount || 0),
        emailsSentCount: Number(notifyStats?.emailsSentCount || 0),
        smsSentCount: Number(notifyStats?.smsSentCount || 0),
        clock: formatClockForResponse(savedRescueClock, hostRow),
      });
    }

    // ── Next-Session 1-Tap Rollover & Opt-In Roll-Call Blast (`rollover_next_game_and_blast`) ──
    if (action === 'rollover_next_game_and_blast') {
      const rawRolloverToken =
        typeof (body.rolloverToken ?? body.ht ?? body.hostRolloverToken) === 'string'
          ? String(body.rolloverToken ?? body.ht ?? body.hostRolloverToken).trim()
          : '';

      let targetCode = null;
      let hostRow = null;
      let existingClock = null;
      let cleanPayouts = [];
      let meta = null;

      if (rawRolloverToken) {
        const claim = verifyHostRolloverToken(rawRolloverToken);
        if (!claim) {
          return res.status(403).json({ error: 'Invalid Or Expired Host Rollover Token.' });
        }
        const requestedCode = normalizeTableCode(body.code || body.tableCode);
        if (requestedCode && claim.tableCode !== requestedCode) {
          return res.status(403).json({ error: 'Host Rollover Token Does Not Match This Table Code.' });
        }
        targetCode = claim.tableCode;
        const [clockLookup, hostLookup] = await Promise.all([
          adm
            .from('growth_live_clocks')
            .select(PUBLIC_CLOCK_COLUMNS)
            .eq('table_code', targetCode)
            .limit(1),
          adm
            .from('growth_captured_leads')
            .select(
              'id, table_code, vertical, organization_name, display_name, max_seats, event_date, recurrence_rule, converted_user_id, created_at, tool_config'
            )
            .eq('table_code', targetCode)
            .limit(1),
        ]);
        if (clockLookup.error) {
          return res.status(500).json({ error: 'Failed To Load Live Clock State.' });
        }
        existingClock = Array.isArray(clockLookup.data) ? clockLookup.data[0] || null : clockLookup.data;
        hostRow =
          !hostLookup.error && Array.isArray(hostLookup.data)
            ? hostLookup.data[0] || null
            : !hostLookup.error
              ? hostLookup.data
              : null;
        if (!existingClock && !hostRow) {
          return res.status(404).json({ error: 'Live Table Not Found.' });
        }
        const unpacked = unpackClockPayoutAndMeta(existingClock, hostRow);
        cleanPayouts = unpacked.cleanPayouts;
        meta = unpacked.meta;
      } else {
        const authRes = await authorizeClockOperator(adm, body);
        if (!authRes.ok) {
          return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
        }
        if (authRes.role !== 'host') {
          return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
        }
        targetCode = authRes.targetCode;
        hostRow = authRes.hostRow;
        existingClock = authRes.existingClock;
        cleanPayouts = authRes.cleanPayouts;
        meta = authRes.meta;
      }

      const rawCadence = String(
        body.cadence || body.recurrenceRule || hostRow?.recurrence_rule || 'weekly'
      )
        .trim()
        .toLowerCase();
      const resolvedCadence = ['weekly', 'biweekly', 'monthly'].includes(rawCadence)
        ? rawCadence
        : 'weekly';
      const nextEventDate = advanceRolloverDateIso(hostRow?.event_date, resolvedCadence);
      const nextEventMonth = Number(nextEventDate.slice(5, 7));
      const nowIso = new Date().toISOString();

      if (hostRow?.id) {
        const { data: updHost, error: updHostErr } = await adm
          .from('growth_captured_leads')
          .update({
            event_date: nextEventDate,
            event_month: nextEventMonth,
            recurrence_rule: resolvedCadence,
            rollcall_reminded_at: null,
            recap_sent_at: null,
            updated_at: nowIso,
          })
          .eq('id', hostRow.id)
          .select('id')
          .limit(1);
        if (updHostErr) void updHost;
      }

      await Promise.resolve(
        adm
          .from('growth_charity_events')
          .update({
            event_date: nextEventDate,
            event_month: nextEventMonth,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select('id')
      ).catch(() => null);

      const prevSession = Math.max(1, Math.round(Number(meta.session_number) || 1));
      const nextSession = prevSession + 1;
      const archiveEntry = {
        sessionNumber: prevSession,
        archivedAt: nowIso,
        totalEntrants: Math.max(0, Math.round(Number(existingClock?.total_entrants) || 0)),
        rebuyCount: Math.max(0, Math.round(Number(meta.rebuy_count ?? existingClock?.rebuy_count) || 0)),
        addonCount: Math.max(0, Math.round(Number(meta.addon_count) || 0)),
      };
      const nextHistory = normalizeSessionHistory([...(meta.session_history || []), archiveEntry]);
      const existingBlinds =
        Array.isArray(existingClock?.blind_structure) && existingClock.blind_structure.length > 0
          ? existingClock.blind_structure
          : Array.isArray(hostRow?.tool_config?.blindLevels)
            ? sanitizeBlindLevels(hostRow.tool_config.blindLevels)
            : [];
      const firstLvlMins = Number(existingBlinds?.[0]?.minutes);
      const resetRemainingSeconds =
        Number.isFinite(firstLvlMins) && firstLvlMins >= 1 ? Math.round(firstLvlMins * 60) : 1200;

      const rolledMeta = {
        ...meta,
        session_number: nextSession,
        session_history: nextHistory,
        rebuy_count: 0,
        addon_count: 0,
        bounty_claims_approved: 0,
        player_bounties: {},
        active_break: null,
        seat_requests: [],
      };
      delete rolledMeta.last_finalized_at;
      delete rolledMeta.last_finalized_hash;
      const packedPayouts = packPayoutWithMeta(cleanPayouts, rolledMeta);

      let savedRolledClock = null;
      if (existingClock) {
        const { data: updRows, error: updErr } = await adm
          .from('growth_live_clocks')
          .update({
            current_level: 1,
            remaining_seconds: resetRemainingSeconds,
            is_paused: true,
            level_started_at: null,
            rebuy_count: 0,
            podium_winners: [],
            club_arena_rescue_url: null,
            rescue_announced_at: null,
            payout_structure: packedPayouts,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        const updClock = Array.isArray(updRows) ? updRows[0] : updRows;
        if (updErr || !updClock) {
          return res.status(500).json({ error: 'Failed To Roll Over Next Game Session.' });
        }
        savedRolledClock = updClock;
      } else {
        const { data: insRows, error: insErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              ...(hostRow?.id ? { host_lead_id: hostRow.id } : {}),
              vertical: toDbGrowthVertical(
                hostRow?.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow?.organization_name || 'Poker Night',
              max_seats: hostRow?.max_seats || 9,
              current_level: 1,
              remaining_seconds: resetRemainingSeconds,
              is_paused: true,
              level_started_at: null,
              rebuy_count: 0,
              blind_structure: existingBlinds,
              payout_structure: packedPayouts,
              podium_winners: [],
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .limit(1);
        const insClock = Array.isArray(insRows) ? insRows[0] : insRows;
        if (insErr || !insClock) {
          return res.status(500).json({ error: 'Failed To Initialize Rolled Game Session.' });
        }
        savedRolledClock = insClock;
      }

      await mirrorClockMetaToHostRowBestEffort(adm, hostRow, rolledMeta, nowIso);

      const shouldBlast = body.blastRollCall !== false && body.sendBlast !== false;
      const blastStats = await dispatchRolloverRollCallBlast(adm, {
        tableCode: targetCode,
        eventTitle: savedRolledClock?.event_title || hostRow?.organization_name || 'Upcoming Poker Night',
        nextEventDate,
        sendMessages: shouldBlast,
      }).catch(() => ({ rollCallsQueued: 0, emailsSent: 0, smsSent: 0 }));

      return res.status(200).json({
        ok: true,
        tableCode: targetCode,
        cadence: resolvedCadence,
        nextEventDate,
        sessionNumber: nextSession,
        rollCallsQueued: Number(blastStats?.rollCallsQueued || 0),
        emailsSentCount: Number(blastStats?.emailsSent || 0),
        smsSentCount: Number(blastStats?.smsSent || 0),
        clock: formatClockForResponse(savedRolledClock, hostRow),
      });
    }

    // ── 1-Tap Weekly Session Rollover (`start_new_session_night` - STRICTLY Primary Host) ──
    if (action === 'start_new_session_night') {
      const authRes = await authorizeClockOperator(adm, body);
      if (!authRes.ok) {
        return res.status(authRes.status === 404 ? 403 : authRes.status).json({ error: authRes.error });
      }
      if (authRes.role !== 'host') {
        return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
      }

      const { targetCode, hostRow, existingClock, cleanPayouts, meta } = authRes;
      const nowIso = new Date().toISOString();

      const prevSession = Math.max(1, Math.round(Number(meta.session_number) || 1));
      const nextSession = prevSession + 1;

      const archiveEntry = {
        sessionNumber: prevSession,
        archivedAt: nowIso,
        totalEntrants: Math.max(0, Math.round(Number(existingClock?.total_entrants) || 0)),
        rebuyCount: Math.max(0, Math.round(Number(meta.rebuy_count ?? existingClock?.rebuy_count) || 0)),
        addonCount: Math.max(0, Math.round(Number(meta.addon_count) || 0)),
      };
      const nextHistory = normalizeSessionHistory([...(meta.session_history || []), archiveEntry]);

      const existingBlinds =
        Array.isArray(existingClock?.blind_structure) && existingClock.blind_structure.length > 0
          ? existingClock.blind_structure
          : Array.isArray(hostRow?.tool_config?.blindLevels)
            ? sanitizeBlindLevels(hostRow.tool_config.blindLevels)
            : [];
      const firstLvlMins = Number(existingBlinds?.[0]?.minutes);
      const resetRemainingSeconds =
        Number.isFinite(firstLvlMins) && firstLvlMins >= 1 ? Math.round(firstLvlMins * 60) : 1200;

      const rolledMeta = {
        ...meta,
        session_number: nextSession,
        session_history: nextHistory,
        rebuy_count: 0,
        addon_count: 0,
        bounty_claims_approved: 0,
        player_bounties: {},
        active_break: null,
        seat_requests: [],
      };
      delete rolledMeta.last_finalized_at;
      delete rolledMeta.last_finalized_hash;
      const packedPayouts = packPayoutWithMeta(cleanPayouts, rolledMeta);

      let savedRolledClock = null;
      if (existingClock) {
        const { data: updClock, error: updErr } = await adm
          .from('growth_live_clocks')
          .update({
            current_level: 1,
            remaining_seconds: resetRemainingSeconds,
            is_paused: true,
            level_started_at: null,
            rebuy_count: 0,
            podium_winners: [],
            club_arena_rescue_url: null,
            rescue_announced_at: null,
            payout_structure: packedPayouts,
            updated_at: nowIso,
          })
          .eq('table_code', targetCode)
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (updErr || !updClock) {
          return res.status(500).json({ error: 'Failed To Roll Over Session Night.' });
        }
        savedRolledClock = updClock;
      } else if (hostRow) {
        const { data: insClock, error: insErr } = await adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: targetCode,
              host_lead_id: hostRow.id,
              vertical: toDbGrowthVertical(
                hostRow.vertical || inferVerticalFromTableCode(targetCode, 'home_games')
              ),
              event_title: hostRow.organization_name || 'Poker Night',
              max_seats: hostRow.max_seats || 9,
              current_level: 1,
              remaining_seconds: resetRemainingSeconds,
              is_paused: true,
              level_started_at: null,
              rebuy_count: 0,
              blind_structure: existingBlinds,
              payout_structure: packedPayouts,
              podium_winners: [],
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select(PUBLIC_CLOCK_COLUMNS)
          .maybeSingle();
        if (insErr || !insClock) {
          return res.status(500).json({ error: 'Failed To Initialize Rolled Session Night.' });
        }
        savedRolledClock = insClock;
      } else {
        return res.status(404).json({ error: 'Live Clock Not Found.' });
      }

      await mirrorClockMetaToHostRowBestEffort(adm, hostRow, rolledMeta, nowIso);

      return res.status(200).json({
        ok: true,
        role: 'host',
        sessionNumber: nextSession,
        sessionHistory: nextHistory,
        archivedSession: archiveEntry,
        clock: formatClockForResponse(savedRolledClock, hostRow),
      });
    }

    // ── Clock Timer / Level Sync, Bounties, Rebalance & League Night Finalization ──
    const authRes = await authorizeClockOperator(adm, body);
    if (!authRes.ok) {
      return res.status(authRes.status).json({ error: authRes.error });
    }

    const {
      role: operatorRole,
      authVia,
      targetCode: authedTableCode,
      hostRow: authedHostRow,
      existingClock,
      cleanPayouts: existingCleanPayouts,
      meta: existingMeta,
    } = authRes;

    // Enforce scoped assistant permissions (HTTP 403 on host-only operations/fields)
    if (operatorRole === 'assistant') {
      const triedHostOnlyAction =
        action === 'finalize_league_night' ||
        action === 'set_assistant_pin' ||
        body.recordLeaguePoints === true;
      const triedModifyHostPin =
        body.newHostPin !== undefined ||
        (authVia === 'assistant_pin' && body.hostPin !== undefined);
      const triedModifyAssistantPin =
        body.newAssistantPin !== undefined ||
        body.setAssistantPin !== undefined ||
        body.assistantPinToSet !== undefined ||
        body.clearAssistantPin === true ||
        (authVia === 'assistant_pin_in_host_field' && body.assistantPin !== undefined);
      const triedModifyLeagueConfig =
        action === 'set_fundraising_goal' ||
        body.isPublicLeague !== undefined ||
        body.is_public_league !== undefined ||
        body.circuitCode !== undefined ||
        body.circuit_code !== undefined ||
        body.qualifyingSpots !== undefined ||
        body.qualifying_spots !== undefined ||
        body.championshipDate !== undefined ||
        body.championship_date !== undefined ||
        body.targetRaiseDollars !== undefined ||
        body.target_raise_dollars !== undefined;

      if (
        triedHostOnlyAction ||
        triedModifyHostPin ||
        triedModifyAssistantPin ||
        triedModifyLeagueConfig
      ) {
        return res.status(403).json({ error: ASSISTANT_FORBIDDEN_ERROR });
      }
    }

    const host = authedHostRow || {
      id: existingClock?.host_lead_id || null,
      table_code: authedTableCode,
      vertical: existingClock?.vertical || inferVerticalFromTableCode(authedTableCode, 'home_games'),
      organization_name: existingClock?.event_title || 'Poker Night',
      max_seats: existingClock?.max_seats || 9,
      tool_config: {},
    };

    if (authedHostRow) {
      await recordHostHotReturnBestEffort(adm, authedHostRow);
    }

    const nowIso = new Date().toISOString();

    // Optional action: Record Bounty Knockout Delta on matching player lead & live clock metadata
    let bountyRecord = null;
    let nextBountyClaimsApproved = existingMeta.bounty_claims_approved;
    const nextPlayerBountiesMap = { ...(existingMeta.player_bounties || {}) };
    const explicitBountiesCountInput =
      body.bounties_count ?? body.bountiesCount ?? body.bounty_claims_approved ?? body.bountyClaimsApproved;
    if (explicitBountiesCountInput !== undefined) {
      nextBountyClaimsApproved =
        cleanInt(explicitBountiesCountInput, 0, 10000) ?? nextBountyClaimsApproved;
    }

    if (action === 'record_bounty' || action === 'bounty') {
      const rawPlayerLabel = cleanStr(
        body.displayName || body.playerName || body.player || body.playerKey,
        60
      );
      const targetKey = String(body.playerKey || '').trim().toLowerCase();
      const targetName = String(rawPlayerLabel || body.displayName || '').trim().toLowerCase();
      const delta = cleanInt(body.delta, -10, 50) ?? 1;

      if (explicitBountiesCountInput === undefined) {
        nextBountyClaimsApproved = Math.max(0, nextBountyClaimsApproved + delta);
      }
      if (rawPlayerLabel) {
        const updatedPlayerCnt = Math.max(
          0,
          (Number(nextPlayerBountiesMap[rawPlayerLabel]) || 0) + delta
        );
        if (updatedPlayerCnt > 0) nextPlayerBountiesMap[rawPlayerLabel] = updatedPlayerCnt;
        else delete nextPlayerBountiesMap[rawPlayerLabel];
      }

      const { data: rosterRows, error: rosErr } = await adm
        .from('growth_captured_leads')
        .select('id, contact_key, table_code, display_name, bounties_won')
        .eq('parent_table_code', host.table_code)
        .limit(500);

      if (!rosErr && Array.isArray(rosterRows)) {
        const matched = rosterRows.find((r) => {
          const rKey = String(r.contact_key || '').trim().toLowerCase();
          const rId = String(r.id || '').trim().toLowerCase();
          const rCode = String(r.table_code || '').trim().toLowerCase();
          const rName = String(r.display_name || '').trim().toLowerCase();
          if (targetKey && (rKey === targetKey || rId === targetKey || rCode === targetKey || rName === targetKey)) {
            return true;
          }
          if (targetName && rName === targetName) return true;
          return false;
        });

        if (matched) {
          const nextBounties = Math.max(0, Number(matched.bounties_won || 0) + delta);
          const { data: updBounty, error: bntErr } = await adm
            .from('growth_captured_leads')
            .update({ bounties_won: nextBounties, updated_at: nowIso })
            .eq('id', matched.id)
            .select('id, display_name, contact_key, bounties_won')
            .maybeSingle();
          if (!bntErr && updBounty) {
            bountyRecord = updBounty;
          }
        }
      }
    }

    // Seat rebalance on explicit action or player elimination
    let seatRebalance = null;
    let nextSeatAssignments =
      sanitizeSeatAssignments(body.seatAssignments) ??
      (Array.isArray(existingClock?.seat_assignments) ? existingClock.seat_assignments : []);
    const eliminateKey = typeof body.eliminatePlayerKey === 'string' && body.eliminatePlayerKey.trim()
      ? body.eliminatePlayerKey.trim().toLowerCase()
      : null;

    if (action === 'rebalance_seats' || eliminateKey) {
      const maxPerTable = cleanInt(body.maxPerTable, 2, 10) || 9;
      let baseAssignments = nextSeatAssignments;
      let rosterRows = [];

      if (action === 'rebalance_seats' || baseAssignments.length === 0) {
        const loaded = await loadConfirmedRosterAssignments(adm, host.table_code, maxPerTable);
        rosterRows = loaded.rows;
        if (action === 'rebalance_seats' || baseAssignments.length === 0) {
          baseAssignments = loaded.assignments;
        }
      }

      const rebalanced = assignAndBalanceMultiTableSeats({
        existingAssignments: baseAssignments,
        bustedPlayerKeys: eliminateKey ? [eliminateKey] : [],
        maxPerTable,
      });

      nextSeatAssignments = rebalanced.assignments;
      seatRebalance = {
        totalSeated: rebalanced.totalSeated,
        activeTablesCount: rebalanced.activeTablesCount,
        brokenTables: rebalanced.brokenTables,
        moves: rebalanced.moves,
        tables: rebalanced.tables,
        assignments: rebalanced.assignments,
      };

      if (rosterRows.length > 0) {
        const byKey = new Map(
          rosterRows.map((r) => [String(r.contact_key || r.id).trim().toLowerCase(), r])
        );
        for (const s of rebalanced.assignments) {
          const row = byKey.get(s.playerKey);
          if (
            row &&
            (row.assigned_table_number !== s.tableNumber || row.assigned_seat_number !== s.seatNumber)
          ) {
            const { data: rUpd, error: rErr } = await adm
              .from('growth_captured_leads')
              .update({
                assigned_table_number: s.tableNumber,
                assigned_seat_number: s.seatNumber,
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .select('id');
            if (rErr) void rUpd;
          }
        }
      }
    }

    const rawIsPausedInput =
      typeof body.isPaused === 'boolean'
        ? body.isPaused
        : typeof body.is_paused === 'boolean'
          ? body.is_paused
          : undefined;
    const isPaused =
      rawIsPausedInput !== undefined
        ? rawIsPausedInput
        : (existingClock ? Boolean(existingClock.is_paused) : true);
    const rawRemainingSecondsInput = body.remainingSeconds ?? body.remaining_seconds;
    const remainingSeconds =
      cleanInt(rawRemainingSecondsInput, 0, 86400) ??
      existingClock?.remaining_seconds ??
      1200;

    const prevLevel = Number(existingClock?.current_level ?? 1);
    const rawCurrentLevelInput = body.currentLevel ?? body.current_level;
    const nextLevel = cleanInt(rawCurrentLevelInput, 1, 100) ?? prevLevel;

    let levelStartedAt = existingClock?.level_started_at || null;
    const rawLevelStartedAtInput = body.levelStartedAt ?? body.level_started_at;
    const timerExplicitlyMutated =
      rawRemainingSecondsInput !== undefined ||
      (rawCurrentLevelInput !== undefined && nextLevel !== prevLevel) ||
      (rawIsPausedInput !== undefined && Boolean(existingClock?.is_paused ?? true) !== isPaused);
    if (isPaused) {
      levelStartedAt = null;
    } else if (typeof rawLevelStartedAtInput === 'string' && !Number.isNaN(Date.parse(rawLevelStartedAtInput))) {
      levelStartedAt = new Date(Date.parse(rawLevelStartedAtInput)).toISOString();
    } else if (timerExplicitlyMutated || !existingClock?.level_started_at) {
      levelStartedAt = nowIso;
    }

    const vertical = toDbGrowthVertical(host.vertical);
    const blindStructure =
      sanitizeBlindLevels(body.blindStructure || body.blind_structure || body.blindLevels) ??
      existingClock?.blind_structure ??
      (Array.isArray(host.tool_config?.blindLevels) ? sanitizeBlindLevels(host.tool_config.blindLevels) : []);
    const cleanPayoutStructure =
      sanitizePayoutStructure(body.payoutStructure || body.payout_structure || body.payouts) ??
      existingCleanPayouts;
    const rawPodiumInput = body.podiumWinners ?? body.podium_winners ?? body.winners;
    let podiumWinners =
      sanitizePodiumWinners(rawPodiumInput) ??
      existingClock?.podium_winners ??
      [];
    const rawRescueInput =
      body.clubArenaRescueUrl !== undefined
        ? body.clubArenaRescueUrl
        : body.club_arena_rescue_url !== undefined
          ? body.club_arena_rescue_url
          : body.rescueUrl;
    const clubArenaRescueUrl =
      rawRescueInput !== undefined
        ? sanitizeRescueUrl(rawRescueInput)
        : (existingClock?.club_arena_rescue_url || null);

    const rawGameModeInput = body.gameMode ?? body.game_mode;
    const gameMode =
      rawGameModeInput === 'cash'
        ? 'cash'
        : rawGameModeInput === 'tournament'
          ? 'tournament'
          : (existingClock?.game_mode || 'tournament');
    const bombPotIntervalMinutes =
      cleanInt(body.bombPotIntervalMinutes ?? body.bomb_pot_interval_minutes, 5, 240) ??
      existingClock?.bomb_pot_interval_minutes ??
      30;
    const bombPotRemainingSeconds =
      cleanInt(body.bombPotRemainingSeconds ?? body.bomb_pot_remaining_seconds, 0, 86400) ??
      existingClock?.bomb_pot_remaining_seconds ??
      bombPotIntervalMinutes * 60;
    const rawCashStakesInput =
      body.cashStakesLabel !== undefined
        ? body.cashStakesLabel
        : body.cashStakes !== undefined
          ? body.cashStakes
          : body.cash_stakes_label !== undefined
            ? body.cash_stakes_label
            : body.cash_stakes;
    const cashStakesLabel =
      rawCashStakesInput !== undefined
        ? cleanStr(rawCashStakesInput, 60)
        : (existingClock?.cash_stakes_label || null);
    const bountyAmountDollars =
      cleanInt(body.bountyAmountDollars ?? body.bounty_amount_dollars, 0, 100000) ??
      existingClock?.bounty_amount_dollars ??
      0;

    let nextRebuyCount = Math.max(existingClock?.rebuy_count ?? 0, existingMeta.rebuy_count);
    const rawRebuyInput = body.rebuyCount ?? body.rebuysCount ?? body.rebuy_count;
    if (rawRebuyInput !== undefined) {
      nextRebuyCount = cleanInt(rawRebuyInput, 0, 10000) ?? nextRebuyCount;
    } else if (body.rebuyDelta !== undefined) {
      const rebuyDelta = cleanInt(body.rebuyDelta, -10, 50) ?? 0;
      nextRebuyCount = Math.max(0, nextRebuyCount + rebuyDelta);
    }

    let nextHostPinHash = existingMeta.host_pin_hash || null;
    let nextAssistantPinHash = existingMeta.assistant_pin_hash || null;
    let nextCircuitCode = existingMeta.circuit_code || null;
    let nextIsPublicLeague = Boolean(existingMeta.is_public_league);
    let nextLeagueCity = existingMeta.league_city || null;
    let nextLeagueState = existingMeta.league_state || null;
    let nextQualifyingSpots = existingMeta.qualifying_spots || 9;
    let nextChampionshipDate = existingMeta.championship_date || null;
    let nextTargetRaiseDollars = Number(existingMeta.target_raise_dollars || 0);

    if (operatorRole === 'host') {
      const candidateHostPin =
        body.newHostPin !== undefined
          ? body.newHostPin
          : authVia === 'token'
            ? body.hostPin
            : undefined;
      if (candidateHostPin !== undefined) {
        if (candidateHostPin === '' || candidateHostPin === null) {
          nextHostPinHash = null;
        } else {
          const hashed = hashHostPin(candidateHostPin);
          if (!hashed) {
            return res.status(400).json({ error: 'Host PIN Must Be 4-32 Characters.' });
          }
          nextHostPinHash = hashed;
        }
      }

      const candidateAssistantPin =
        body.setAssistantPin !== undefined
          ? body.setAssistantPin
          : body.newAssistantPin !== undefined
            ? body.newAssistantPin
            : body.assistantPinToSet !== undefined
              ? body.assistantPinToSet
              : action === 'set_assistant_pin'
                ? body.assistantPin
                : undefined;
      if (body.clearAssistantPin === true) {
        nextAssistantPinHash = null;
      } else if (candidateAssistantPin !== undefined) {
        if (candidateAssistantPin === '' || candidateAssistantPin === null) {
          nextAssistantPinHash = null;
        } else {
          const trimmedAssistant = String(candidateAssistantPin).trim();
          if (!isValidAssistantPin(trimmedAssistant)) {
            return res.status(400).json({
              error: 'Assistant PIN Must Be 4-12 Alphanumeric Characters (Or Empty String To Clear).',
            });
          }
          nextAssistantPinHash = hashHostPin(trimmedAssistant);
        }
      }

      const rawCircuitInput = body.circuitCode !== undefined ? body.circuitCode : body.circuit_code;
      if (rawCircuitInput !== undefined) {
        nextCircuitCode =
          rawCircuitInput === '' || rawCircuitInput === null
            ? null
            : normalizeCircuitCode(rawCircuitInput);
      }
      const rawIsPublicLeagueInput =
        typeof body.isPublicLeague === 'boolean'
          ? body.isPublicLeague
          : typeof body.is_public_league === 'boolean'
            ? body.is_public_league
            : undefined;
      if (rawIsPublicLeagueInput !== undefined) {
        nextIsPublicLeague = rawIsPublicLeagueInput;
      }
      const rawLeagueCityInput = body.leagueCity !== undefined ? body.leagueCity : body.league_city;
      if (rawLeagueCityInput !== undefined) {
        nextLeagueCity = cleanStr(rawLeagueCityInput, 80);
      }
      const rawLeagueStateInput = body.leagueState !== undefined ? body.leagueState : body.league_state;
      if (rawLeagueStateInput !== undefined) {
        const st = cleanStr(rawLeagueStateInput, 32);
        nextLeagueState = st ? st.toUpperCase() : null;
      }
      const rawQualSpotsInput =
        body.qualifyingSpots !== undefined ? body.qualifyingSpots : body.qualifying_spots;
      if (rawQualSpotsInput !== undefined) {
        nextQualifyingSpots = cleanInt(rawQualSpotsInput, 1, 500) ?? nextQualifyingSpots;
      }
      const rawChampDateInput =
        body.championshipDate !== undefined ? body.championshipDate : body.championship_date;
      if (rawChampDateInput !== undefined) {
        nextChampionshipDate = cleanIsoDateOrNull(rawChampDateInput);
      }
      if (body.targetRaiseDollars !== undefined || body.target_raise_dollars !== undefined) {
        const rawGoal = body.targetRaiseDollars ?? body.target_raise_dollars;
        nextTargetRaiseDollars =
          cleanInt(rawGoal, 0, 50_000_000) ?? nextTargetRaiseDollars;
      }
    }

    const syncedMeta = {
      ...existingMeta,
      rebuy_count: nextRebuyCount,
      bounty_claims_approved: nextBountyClaimsApproved,
      player_bounties: nextPlayerBountiesMap,
      circuit_code: nextCircuitCode,
      is_public_league: nextIsPublicLeague,
      league_city: nextLeagueCity,
      league_state: nextLeagueState,
      qualifying_spots: nextQualifyingSpots,
      championship_date: nextChampionshipDate,
      target_raise_dollars: nextTargetRaiseDollars,
    };
    if (nextHostPinHash) syncedMeta.host_pin_hash = nextHostPinHash;
    else delete syncedMeta.host_pin_hash;
    if (nextAssistantPinHash) syncedMeta.assistant_pin_hash = nextAssistantPinHash;
    else delete syncedMeta.assistant_pin_hash;

    const wantFinalizeLeagueNight =
      action === 'finalize_league_night' || body.recordLeaguePoints === true;
    let finalizeSeasonLabel = null;
    let finalizeRawResults = [];
    let isDuplicateFinalize = false;

    if (wantFinalizeLeagueNight) {
      finalizeSeasonLabel = cleanStr(body.seasonLabel ?? body.season_label, 60) || '2027 Season 1';
      const trackedBountiesByLowerName = new Map();
      for (const [bName, bCnt] of Object.entries(syncedMeta.player_bounties || {})) {
        const normKey = String(bName || '').trim().toLowerCase();
        const cntNum = Math.max(0, Math.round(Number(bCnt) || 0));
        if (normKey && cntNum > 0) trackedBountiesByLowerName.set(normKey, cntNum);
      }

      const explicitFinishList =
        Array.isArray(body.results) && body.results.length > 0
          ? body.results
          : Array.isArray(body.finishOrder) && body.finishOrder.length > 0
            ? body.finishOrder
            : Array.isArray(body.finish_order) && body.finish_order.length > 0
              ? body.finish_order
              : null;
      const sourceResultsList =
        explicitFinishList ||
        (Array.isArray(podiumWinners) && podiumWinners.length > 0 ? podiumWinners : []);

      finalizeRawResults = sourceResultsList
        .slice(0, 200)
        .map((entry, idx) => {
          if (typeof entry === 'string') {
            const name = cleanStr(entry, 80);
            if (!name) return null;
            const tracked = trackedBountiesByLowerName.get(name.toLowerCase()) || 0;
            return {
              playerKey: name,
              displayName: name,
              finishPlace: idx + 1,
              bountiesWon: tracked,
              payout: null,
            };
          }
          if (!entry || typeof entry !== 'object') return null;
          const displayName = cleanStr(
            entry.displayName || entry.display_name || entry.name || entry.player || entry.playerKey,
            80
          );
          const playerKey = cleanStr(
            entry.playerKey || entry.player_key || entry.contactKey || displayName,
            120
          );
          if (!displayName || !playerKey) return null;
          const finishPlace = cleanInt(entry.finishPlace ?? entry.finish_place ?? entry.place ?? entry.rank, 1, 2000) || idx + 1;
          const rawExplicitBounties = entry.bountiesWon ?? entry.bounties_won ?? entry.bounties;
          const tracked =
            trackedBountiesByLowerName.get(displayName.toLowerCase()) ||
            trackedBountiesByLowerName.get(playerKey.toLowerCase()) ||
            0;
          const resolvedBounties =
            rawExplicitBounties !== undefined && rawExplicitBounties !== null
              ? Math.max(cleanInt(rawExplicitBounties, 0, 500) || 0, tracked)
              : tracked;
          return {
            playerKey,
            displayName,
            finishPlace,
            bountiesWon: resolvedBounties,
            payout: cleanInt(entry.payout ?? entry.amount, 0, 1000000),
          };
        })
        .filter(Boolean);

      if (explicitFinishList && rawPodiumInput === undefined && finalizeRawResults.length > 0) {
        const sortedTop3 = [...finalizeRawResults]
          .sort((a, b) => (a.finishPlace || 999) - (b.finishPlace || 999))
          .slice(0, 3)
          .map((item, idx) => ({
            place: item.finishPlace || idx + 1,
            name: item.displayName,
            payout: item.payout ?? null,
          }));
        if (sortedTop3.length > 0) {
          podiumWinners = sortedTop3;
        }
      }

      const normalizedForHash = finalizeRawResults.slice(0, 200).map((entry) => ({
        k: String(entry.playerKey || entry.displayName || '')
          .trim()
          .toLowerCase(),
        p: cleanInt(entry.finishPlace, 1, 2000),
        b: cleanInt(entry.bountiesWon, 0, 500) || 0,
      }));
      const finalizeHash = sha256HexDigest(
        JSON.stringify({ seasonLabel: finalizeSeasonLabel, results: normalizedForHash })
      ).slice(0, 24);

      const prevFinMs = existingMeta.last_finalized_at
        ? Date.parse(existingMeta.last_finalized_at)
        : NaN;
      const nowMsVal = Date.parse(nowIso);
      if (
        Number.isFinite(prevFinMs) &&
        nowMsVal - prevFinMs >= 0 &&
        nowMsVal - prevFinMs < FINALIZE_LEAGUE_DEDUPE_WINDOW_MS &&
        (!existingMeta.last_finalized_hash || existingMeta.last_finalized_hash === finalizeHash)
      ) {
        isDuplicateFinalize = true;
      } else {
        syncedMeta.last_finalized_at = nowIso;
        syncedMeta.last_finalized_hash = finalizeHash;
      }
    }

    const payoutStructure = packPayoutWithMeta(cleanPayoutStructure, syncedMeta);

    const rawPlayersRemainingInput = body.playersRemaining ?? body.players_remaining;
    let nextPlayersRemaining =
      rawPlayersRemainingInput !== undefined
        ? cleanInt(rawPlayersRemainingInput, 0, 10000)
        : (existingClock?.players_remaining ?? null);
    if (eliminateKey && rawPlayersRemainingInput === undefined) {
      if (typeof nextPlayersRemaining === 'number') {
        nextPlayersRemaining = Math.max(0, nextPlayersRemaining - 1);
      } else if (seatRebalance) {
        nextPlayersRemaining = seatRebalance.totalSeated;
      }
    }

    const sponsorBanners =
      sanitizeSponsorBanners(body.sponsorBanners || body.sponsor_banners) ??
      existingClock?.sponsor_banners ??
      [];
    const sanitizedLedger = sanitizeCashLedger(body.cashLedger || body.cash_ledger);
    const nextCashLedger = sanitizedLedger ?? existingClock?.cash_ledger ?? [];
    const rawTotalEntrantsInput = body.totalEntrants ?? body.total_entrants;
    const rawCobrandInput =
      body.cobrandVendorName !== undefined ? body.cobrandVendorName : body.cobrand_vendor_name;

    const payload = {
      table_code: host.table_code,
      ...(host.id ? { host_lead_id: host.id } : {}),
      vertical,
      event_title:
        cleanStr(body.eventTitle ?? body.event_title, 160) ||
        existingClock?.event_title ||
        host.organization_name ||
        'Poker Night',
      cobrand_vendor_name:
        rawCobrandInput !== undefined
          ? cleanStr(rawCobrandInput, 120)
          : (existingClock?.cobrand_vendor_name || null),
      current_level: nextLevel,
      remaining_seconds: remainingSeconds,
      is_paused: isPaused,
      level_started_at: levelStartedAt,
      players_remaining: nextPlayersRemaining,
      total_entrants:
        rawTotalEntrantsInput !== undefined
          ? cleanInt(rawTotalEntrantsInput, 0, 10000)
          : (existingClock?.total_entrants ?? null),
      max_seats:
        cleanInt(body.maxSeats ?? body.max_seats, 2, 2000) ??
        existingClock?.max_seats ??
        host.max_seats ??
        9,
      blind_structure: blindStructure,
      payout_structure: payoutStructure,
      podium_winners: podiumWinners,
      club_arena_rescue_url: clubArenaRescueUrl,
      ...(existingClock?.online_warmup_club_url
        ? { online_warmup_club_url: existingClock.online_warmup_club_url }
        : {}),
      ...(existingClock?.listing_origin ? { listing_origin: existingClock.listing_origin } : {}),
      ...(existingClock?.source_url ? { source_url: existingClock.source_url } : {}),
      ...(wantFinalizeLeagueNight ? { last_recap_at: nowIso } : {}),
      game_mode: gameMode,
      bomb_pot_interval_minutes: bombPotIntervalMinutes,
      bomb_pot_remaining_seconds: bombPotRemainingSeconds,
      cash_stakes_label: cashStakesLabel,
      rebuy_count: nextRebuyCount,
      bounty_amount_dollars: bountyAmountDollars,
      seat_assignments: nextSeatAssignments,
      cash_ledger: nextCashLedger,
      sponsor_banners: sponsorBanners,
      circuit_code: nextCircuitCode,
      is_public_league: nextIsPublicLeague,
      league_city: nextLeagueCity,
      league_state: nextLeagueState,
      qualifying_spots: nextQualifyingSpots,
      championship_date: nextChampionshipDate,
      qr_scans_count: Math.max(0, Number(syncedMeta.qr_scans_total || 0)),
      updated_at: nowIso,
    };

    const { data: savedClock, error: saveErr } = await adm
      .from('growth_live_clocks')
      .upsert(payload, { onConflict: 'table_code' })
      .select(PUBLIC_CLOCK_COLUMNS)
      .maybeSingle();

    if (saveErr || !savedClock) {
      return res.status(500).json({ error: 'Failed To Sync Live Clock.' });
    }

    await mirrorClockMetaToHostRowBestEffort(adm, authedHostRow, syncedMeta, nowIso);

    // Finalize season league night standings when requested (guarded against 60s duplicate submissions)
    let standings = undefined;
    if (wantFinalizeLeagueNight) {
      if (!isDuplicateFinalize) {
        const totalEntrantsForPts =
          Number(savedClock.total_entrants) >= 2
            ? Number(savedClock.total_entrants)
            : Math.max(2, finalizeRawResults.length);

        for (const entry of finalizeRawResults.slice(0, 200)) {
          if (!entry || typeof entry !== 'object') continue;
          const displayName = cleanStr(entry.displayName || entry.name || entry.player, 80);
          const playerKey = cleanStr(entry.playerKey || entry.contactKey || displayName, 120);
          if (!playerKey || !displayName) continue;
          const finishPlace = cleanInt(entry.finishPlace ?? entry.place, 1, 2000);
          const bountiesWon = cleanInt(entry.bountiesWon, 0, 500) || 0;
          const pts = calculateLeaguePoints({
            finishPlace,
            totalEntrants: totalEntrantsForPts,
            bountiesWon,
          });
          await adm.rpc('fn_growth_upsert_league_standing', {
            p_league_code: host.table_code,
            p_season_label: finalizeSeasonLabel,
            p_player_key: playerKey.toLowerCase(),
            p_display_name: displayName,
            p_finish_place: finishPlace,
            p_points_delta: pts.totalPoints,
            p_bounties_delta: pts.bountiesWon,
          });
        }

        if (syncedMeta.circuit_code !== undefined) {
          const { data: cirUpd, error: cirErr } = await adm
            .from('growth_league_standings')
            .update({ circuit_code: syncedMeta.circuit_code || null, updated_at: nowIso })
            .eq('league_code', host.table_code)
            .select('id');
          if (cirErr) void cirUpd;
        }
      }

      const { data: updatedStandings, error: stErr } = await adm
        .from('growth_league_standings')
        .select(
          'id, league_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at'
        )
        .eq('league_code', host.table_code)
        .order('season_points', { ascending: false })
        .order('wins_count', { ascending: false })
        .order('podiums_count', { ascending: false })
        .limit(200);
      const rawUpdatedStandings = !stErr && Array.isArray(updatedStandings) ? updatedStandings : [];
      standings = computeLeaguePlayoffCutline(rawUpdatedStandings, syncedMeta.qualifying_spots || 9);
    }

    // Best-effort VAPID Web Push alert to enrolled table guests when blind level advances
    if (nextLevel > prevLevel) {
      const activeLvl =
        (Array.isArray(blindStructure) &&
          (blindStructure.find((l) => Number(l?.level) === nextLevel) || blindStructure[nextLevel - 1])) ||
        null;
      const blindLine = activeLvl
        ? `Blinds ${activeLvl.smallBlind}/${activeLvl.bigBlind}${activeLvl.ante ? ` (Ante ${activeLvl.ante})` : ''}`
        : `Level ${nextLevel} Started`;
      await broadcastTableWebPush(adm, host.table_code, {
        title: `${savedClock.event_title} - Level ${nextLevel}`,
        body: `${blindLine}. Open Your Pocket Clock For Live Timer & Seats.`,
        url: `/table-scan/${encodeURIComponent(host.table_code)}`,
        tag: `clock-level-${host.table_code}`,
        data: { level: nextLevel },
      }).catch(() => null);
    }

    const cashSettlement =
      sanitizedLedger !== undefined || (savedClock.game_mode === 'cash' && Array.isArray(savedClock.cash_ledger) && savedClock.cash_ledger.length > 0)
        ? settleHomeGameCashLedger({ players: savedClock.cash_ledger })
        : undefined;

    const formattedSavedClock = formatClockForResponse(savedClock, authedHostRow || host);

    return res.status(200).json({
      ok: true,
      role: operatorRole,
      clock: formattedSavedClock,
      seatRequests: syncedMeta.seat_requests,
      pendingSeatRequestsCount: syncedMeta.seat_requests.filter((r) => r.status === 'pending').length,
      rebuyCount: nextRebuyCount,
      addonCount: syncedMeta.addon_count,
      bountiesCount: syncedMeta.bounty_claims_approved,
      bounties_count: syncedMeta.bounty_claims_approved,
      playerBounties: syncedMeta.player_bounties,
      qrScansTotal: syncedMeta.qr_scans_total,
      qrScansBySurface: syncedMeta.qr_scans_by_surface,
      activeBreak: syncedMeta.active_break || null,
      sessionNumber: syncedMeta.session_number || 1,
      circuitCode: syncedMeta.circuit_code || null,
      isPublicLeague: Boolean(syncedMeta.is_public_league),
      qualifyingSpots: syncedMeta.qualifying_spots || 9,
      championshipDate: syncedMeta.championship_date || null,
      ...(cashSettlement ? { cashSettlement } : {}),
      ...(seatRebalance ? { seatRebalance } : {}),
      ...(bountyRecord ? { bountyRecord } : {}),
      ...(standings !== undefined ? { standings } : {}),
      ...(wantFinalizeLeagueNight
        ? {
            deduplicatedFinalize: isDuplicateFinalize,
            lastRecapAt: nowIso,
            recapUrl: `https://smarter.poker/recap/${host.table_code}`,
          }
        : {}),
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
