/**
 * GET & POST /api/growth/clock-sync
 * ============================================================================
 * Live Synchronized Pocket Blind Clocks & Podium Brag Cards API
 *
 * - GET `?code=HG-XXXXXX`: returns public-safe `growth_live_clocks` state plus
 *   confirmed `seatsTaken` and `waitlistCount` from `growth_captured_leads`
 *   (zero private host PII exposed). Clients tick locally in real time from
 *   `level_started_at` + `remaining_seconds`, so zero 1-second polling exists.
 * - POST: verifies `captureToken` hash against `growth_captured_leads` and
 *   upserts `growth_live_clocks` on manual host actions (Start, Pause, Level
 *   Change, Finish Podium, or Club Arena Rainout Rescue).
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { ALLOWED_VERTICALS } from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { hashProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const PUBLIC_CLOCK_COLUMNS =
  'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, payout_structure, podium_winners, club_arena_rescue_url, updated_at';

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
    if (u.origin === 'https://smarter.poker' && (u.pathname.startsWith('/hub/club-arena') || u.pathname.startsWith('/start/'))) {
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
    .slice(0, 5)
    .map((entry, idx) => {
      if (typeof entry === 'string') {
        const name = cleanStr(entry, 80);
        return name ? { place: idx + 1, name, payout: null } : null;
      }
      if (!entry || typeof entry !== 'object') return null;
      const name = cleanStr(entry.name || entry.player || entry.displayName, 80);
      if (!name) return null;
      return {
        place: cleanInt(entry.place, 1, 10) || idx + 1,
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

      const [
        { data: clock, error: clockErr },
        { count: confirmedCount, error: confErr },
        { count: waitlistCount, error: waitErr },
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
      ]);

      if (clockErr) {
        return res.status(500).json({ error: 'Failed To Load Live Clock.' });
      }

      return res.status(200).json({
        ok: true,
        clock: clock || null,
        seatsTaken: confErr ? 0 : Number(confirmedCount || 0),
        waitlistCount: waitErr ? 0 : Number(waitlistCount || 0),
      });
    }

    // POST: Host updates live blind clock, podium winners, or rainout rescue link
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tokenHash = hashProgressiveCaptureToken(body.captureToken);
    if (!tokenHash) {
      return res.status(400).json({ error: 'Valid Host Capture Token Is Required.' });
    }

    const { data: host, error: hostErr } = await adm
      .from('growth_captured_leads')
      .select('id, table_code, vertical, organization_name, max_seats, tool_config')
      .eq('capture_token_hash', tokenHash)
      .maybeSingle();

    if (hostErr || !host) {
      return res.status(404).json({ error: 'Host Session Not Found.' });
    }

    const { data: existingClock, error: exErr } = await adm
      .from('growth_live_clocks')
      .select(PUBLIC_CLOCK_COLUMNS)
      .eq('table_code', host.table_code)
      .maybeSingle();

    if (exErr) {
      return res.status(500).json({ error: 'Failed To Read Existing Clock State.' });
    }

    const isPaused =
      typeof body.isPaused === 'boolean'
        ? body.isPaused
        : (existingClock ? Boolean(existingClock.is_paused) : true);
    const remainingSeconds =
      cleanInt(body.remainingSeconds, 0, 86400) ??
      existingClock?.remaining_seconds ??
      1200;
    const nowIso = new Date().toISOString();

    let levelStartedAt = existingClock?.level_started_at || null;
    if (isPaused) {
      levelStartedAt = null;
    } else if (typeof body.levelStartedAt === 'string' && !Number.isNaN(Date.parse(body.levelStartedAt))) {
      levelStartedAt = new Date(Date.parse(body.levelStartedAt)).toISOString();
    } else {
      levelStartedAt = nowIso;
    }

    const vertical = ALLOWED_VERTICALS.includes(host.vertical) ? host.vertical : 'home_games';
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
      current_level: cleanInt(body.currentLevel, 1, 100) ?? existingClock?.current_level ?? 1,
      remaining_seconds: remainingSeconds,
      is_paused: isPaused,
      level_started_at: levelStartedAt,
      players_remaining:
        body.playersRemaining !== undefined
          ? cleanInt(body.playersRemaining, 0, 10000)
          : (existingClock?.players_remaining ?? null),
      total_entrants:
        body.totalEntrants !== undefined
          ? cleanInt(body.totalEntrants, 0, 10000)
          : (existingClock?.total_entrants ?? null),
      max_seats: cleanInt(body.maxSeats, 2, 2000) ?? existingClock?.max_seats ?? host.max_seats ?? 9,
      blind_structure: blindStructure,
      payout_structure: payoutStructure,
      podium_winners: podiumWinners,
      club_arena_rescue_url: clubArenaRescueUrl,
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

    return res.status(200).json({
      ok: true,
      clock: savedClock,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
