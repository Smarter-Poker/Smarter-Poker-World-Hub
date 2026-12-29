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
  VERTICAL_CONFIG,
  assignAndBalanceMultiTableSeats,
  calculateLeaguePoints,
  toDbGrowthVertical,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { hashProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import {
  broadcastTableWebPush,
  sendInstantOwnerWhaleAlert,
} from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import { settleHomeGameCashLedger } from '../../../src/lib/home-games/homeGameSolvers.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const HOT_RETURN_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const REENGAGE_BUMP_COOLDOWN_MS = 10 * 60 * 1000;
const PUBLIC_CLOCK_COLUMNS =
  'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, payout_structure, podium_winners, club_arena_rescue_url, game_mode, bomb_pot_interval_minutes, bomb_pot_remaining_seconds, cash_stakes_label, rebuy_count, bounty_amount_dollars, seat_assignments, cash_ledger, sponsor_banners, updated_at';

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

function sanitizeRescueUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim().slice(0, 300);
  if (trimmed.startsWith('/hub/club-arena') || trimmed.startsWith('/start/')) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (
      u.origin === 'https://smarter.poker' &&
      (u.pathname.startsWith('/hub/club-arena') || u.pathname.startsWith('/start/'))
    ) {
      return `${u.pathname}${u.search}`.slice(0, 300);
    }
  } catch {
    return null;
  }
  return null;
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
  return raw.slice(0, 20).map((p, idx) => ({
    place: cleanInt(p?.place, 1, 100) || idx + 1,
    pct: cleanInt(p?.pct, 0, 100) ?? 0,
    amount: cleanInt(p?.amount, 0, 100000000) ?? 0,
  }));
}

function sanitizeSponsorBanners(raw) {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, 30)
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const businessName = cleanStr(item.businessName || item.name, 100);
      if (!businessName) return null;
      return {
        businessName,
        tableNumber: cleanInt(item.tableNumber, 1, 500) || idx + 1,
        tagline: cleanStr(item.tagline, 140) || null,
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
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

    if (req.method === 'GET') {
      const code = String(req.query.code || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }
      const includeLeague = req.query.include === 'league' || req.query.league === '1';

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
                'id, league_code, season_label, player_key, display_name, games_played, wins_count, podiums_count, bounties_won, season_points, last_finish_place, last_played_at'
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

      if (!hostMetaRes?.error && hostMetaRes?.data) {
        await recordHostHotReturnBestEffort(adm, hostMetaRes.data);
      }

      const responseBody = {
        ok: true,
        clock: clock || null,
        seatsTaken: confErr ? 0 : Number(confirmedCount || 0),
        waitlistCount: waitErr ? 0 : Number(waitlistCount || 0),
      };

      if (includeLeague) {
        const hostMeta = !hostMetaRes?.error ? hostMetaRes?.data : null;
        const standings = !leagueQueryRes?.error && Array.isArray(leagueQueryRes?.data)
          ? leagueQueryRes.data
          : [];
        const eventTitle =
          clock?.event_title ||
          hostMeta?.organization_name ||
          (hostMeta?.display_name ? `${hostMeta.display_name}'s Poker League` : 'Smarter.Poker Season League');
        const vertical =
          clock?.vertical ||
          hostMeta?.vertical ||
          (code.startsWith('BL-') ? 'bar_leagues' : 'home_games');
        const cobrandVendorName =
          clock?.cobrand_vendor_name ||
          hostMeta?.tool_config?.cobrandVendorName ||
          null;
        responseBody.standings = standings;
        responseBody.eventTitle = eventTitle;
        responseBody.vertical = vertical;
        responseBody.cobrandVendorName = cobrandVendorName;
        responseBody.seasonLabel = standings[0]?.season_label || '2027 Season 1';
      }

      return res.status(200).json(responseBody);
    }

    // POST: Host updates live blind clock, cash ledger, seat rebalancer, bounties, or league night points
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tokenHash = hashProgressiveCaptureToken(body.captureToken);
    if (!tokenHash) {
      return res.status(400).json({ error: 'Valid Host Capture Token Is Required.' });
    }

    const { data: host, error: hostErr } = await adm
      .from('growth_captured_leads')
      .select(
        'id, table_code, vertical, organization_name, max_seats, converted_user_id, created_at, tool_config'
      )
      .eq('capture_token_hash', tokenHash)
      .maybeSingle();

    if (hostErr || !host) {
      return res.status(404).json({ error: 'Host Session Not Found.' });
    }

    await recordHostHotReturnBestEffort(adm, host);

    const { data: existingClock, error: exErr } = await adm
      .from('growth_live_clocks')
      .select(PUBLIC_CLOCK_COLUMNS)
      .eq('table_code', host.table_code)
      .maybeSingle();

    if (exErr) {
      return res.status(500).json({ error: 'Failed To Read Existing Clock State.' });
    }

    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const nowIso = new Date().toISOString();

    // Optional action: Record Bounty Knockout Delta on matching player lead
    let bountyRecord = null;
    if (action === 'record_bounty') {
      const targetKey = String(body.playerKey || '').trim().toLowerCase();
      const targetName = String(body.displayName || '').trim().toLowerCase();
      const delta = cleanInt(body.delta, -10, 50) ?? 1;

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

    const isPaused =
      typeof body.isPaused === 'boolean'
        ? body.isPaused
        : (existingClock ? Boolean(existingClock.is_paused) : true);
    const remainingSeconds =
      cleanInt(body.remainingSeconds, 0, 86400) ??
      existingClock?.remaining_seconds ??
      1200;

    let levelStartedAt = existingClock?.level_started_at || null;
    if (isPaused) {
      levelStartedAt = null;
    } else if (typeof body.levelStartedAt === 'string' && !Number.isNaN(Date.parse(body.levelStartedAt))) {
      levelStartedAt = new Date(Date.parse(body.levelStartedAt)).toISOString();
    } else {
      levelStartedAt = nowIso;
    }

    const vertical = toDbGrowthVertical(host.vertical);
    const blindStructure =
      sanitizeBlindLevels(body.blindStructure || body.blindLevels) ??
      existingClock?.blind_structure ??
      (Array.isArray(host.tool_config?.blindLevels) ? sanitizeBlindLevels(host.tool_config.blindLevels) : []);
    const payoutStructure =
      sanitizePayoutStructure(body.payoutStructure || body.payouts) ??
      existingClock?.payout_structure ??
      [];
    const podiumWinners =
      sanitizePodiumWinners(body.podiumWinners) ??
      existingClock?.podium_winners ??
      [];
    const clubArenaRescueUrl =
      body.clubArenaRescueUrl !== undefined
        ? sanitizeRescueUrl(body.clubArenaRescueUrl)
        : (existingClock?.club_arena_rescue_url || null);

    const prevLevel = Number(existingClock?.current_level ?? 1);
    const nextLevel = cleanInt(body.currentLevel, 1, 100) ?? prevLevel;

    const gameMode =
      body.gameMode === 'cash'
        ? 'cash'
        : body.gameMode === 'tournament'
          ? 'tournament'
          : (existingClock?.game_mode || 'tournament');
    const bombPotIntervalMinutes =
      cleanInt(body.bombPotIntervalMinutes, 5, 240) ??
      existingClock?.bomb_pot_interval_minutes ??
      30;
    const bombPotRemainingSeconds =
      cleanInt(body.bombPotRemainingSeconds, 0, 86400) ??
      existingClock?.bomb_pot_remaining_seconds ??
      bombPotIntervalMinutes * 60;
    const cashStakesLabel =
      body.cashStakesLabel !== undefined
        ? cleanStr(body.cashStakesLabel, 60)
        : (existingClock?.cash_stakes_label || null);
    const bountyAmountDollars =
      cleanInt(body.bountyAmountDollars, 0, 100000) ??
      existingClock?.bounty_amount_dollars ??
      0;

    let nextRebuyCount = existingClock?.rebuy_count ?? 0;
    if (body.rebuyCount !== undefined) {
      nextRebuyCount = cleanInt(body.rebuyCount, 0, 10000) ?? nextRebuyCount;
    } else if (body.rebuyDelta !== undefined) {
      const rebuyDelta = cleanInt(body.rebuyDelta, -10, 50) ?? 0;
      nextRebuyCount = Math.max(0, nextRebuyCount + rebuyDelta);
    }

    let nextPlayersRemaining =
      body.playersRemaining !== undefined
        ? cleanInt(body.playersRemaining, 0, 10000)
        : (existingClock?.players_remaining ?? null);
    if (eliminateKey && body.playersRemaining === undefined) {
      if (typeof nextPlayersRemaining === 'number') {
        nextPlayersRemaining = Math.max(0, nextPlayersRemaining - 1);
      } else if (seatRebalance) {
        nextPlayersRemaining = seatRebalance.totalSeated;
      }
    }

    const sponsorBanners =
      sanitizeSponsorBanners(body.sponsorBanners) ??
      existingClock?.sponsor_banners ??
      [];
    const sanitizedLedger = sanitizeCashLedger(body.cashLedger);
    const nextCashLedger = sanitizedLedger ?? existingClock?.cash_ledger ?? [];

    const payload = {
      table_code: host.table_code,
      host_lead_id: host.id,
      vertical,
      event_title:
        cleanStr(body.eventTitle, 160) ||
        existingClock?.event_title ||
        host.organization_name ||
        'Poker Night',
      cobrand_vendor_name:
        body.cobrandVendorName !== undefined
          ? cleanStr(body.cobrandVendorName, 120)
          : (existingClock?.cobrand_vendor_name || null),
      current_level: nextLevel,
      remaining_seconds: remainingSeconds,
      is_paused: isPaused,
      level_started_at: levelStartedAt,
      players_remaining: nextPlayersRemaining,
      total_entrants:
        body.totalEntrants !== undefined
          ? cleanInt(body.totalEntrants, 0, 10000)
          : (existingClock?.total_entrants ?? null),
      max_seats: cleanInt(body.maxSeats, 2, 2000) ?? existingClock?.max_seats ?? host.max_seats ?? 9,
      blind_structure: blindStructure,
      payout_structure: payoutStructure,
      podium_winners: podiumWinners,
      club_arena_rescue_url: clubArenaRescueUrl,
      game_mode: gameMode,
      bomb_pot_interval_minutes: bombPotIntervalMinutes,
      bomb_pot_remaining_seconds: bombPotRemainingSeconds,
      cash_stakes_label: cashStakesLabel,
      rebuy_count: nextRebuyCount,
      bounty_amount_dollars: bountyAmountDollars,
      seat_assignments: nextSeatAssignments,
      cash_ledger: nextCashLedger,
      sponsor_banners: sponsorBanners,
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

    // Finalize season league night standings when requested
    let standings = undefined;
    if (action === 'finalize_league_night') {
      const seasonLabel = cleanStr(body.seasonLabel, 60) || '2027 Season 1';
      const rawResults = Array.isArray(body.results) && body.results.length > 0
        ? body.results
        : (Array.isArray(savedClock.podium_winners)
            ? savedClock.podium_winners.map((w) => ({
                playerKey: w.name,
                displayName: w.name,
                finishPlace: w.place,
                bountiesWon: 0,
              }))
            : []);

      const totalEntrantsForPts =
        Number(savedClock.total_entrants) >= 2
          ? Number(savedClock.total_entrants)
          : Math.max(2, rawResults.length);

      for (const entry of rawResults.slice(0, 200)) {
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
          p_season_label: seasonLabel,
          p_player_key: playerKey.toLowerCase(),
          p_display_name: displayName,
          p_finish_place: finishPlace,
          p_points_delta: pts.totalPoints,
          p_bounties_delta: pts.bountiesWon,
        });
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
      standings = !stErr && Array.isArray(updatedStandings) ? updatedStandings : [];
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

    return res.status(200).json({
      ok: true,
      clock: savedClock,
      ...(cashSettlement ? { cashSettlement } : {}),
      ...(seatRebalance ? { seatRebalance } : {}),
      ...(bountyRecord ? { bountyRecord } : {}),
      ...(standings !== undefined ? { standings } : {}),
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
