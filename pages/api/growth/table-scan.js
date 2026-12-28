/**
 * GET & POST /api/growth/table-scan
 * ============================================================================
 * Viral B2B2C Table QR Scan & Synchronized Pocket Blind Clock Endpoint
 *
 * Powers both:
 *  - Live TV/Projector Tournament Clock QR scans
 *  - Printable Physical QR Table-Tent scans (`/table-tent/[code]` -> `/table-scan/[code]`)
 *
 * Privacy law: `GET` NEVER reads or exposes private host `city, state, email, phone_e164`
 * from `growth_captured_leads`. Public charity fundraiser locations come strictly
 * from `growth_charity_events` (`is_public = true`).
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  calculateHomeGamePlan,
  evaluateCaptureBotSignals,
  generateTableCode,
  normalizeGrowthLang,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const PUBLIC_CLOCK_COLUMNS =
  'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, payout_structure, podium_winners, club_arena_rescue_url, updated_at';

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
        { data: charity, error: charErr },
        { data: hostLead, error: hostErr },
        { data: liveClock, error: clockErr },
        { count: confirmedCount, error: confErr },
        { count: waitlistCount, error: waitErr },
      ] = await Promise.all([
        adm
          .from('growth_charity_events')
          .select('slug, table_code, organization_name, event_title, city, state, cobrand_vendor_name, blind_structure, rsvp_player_count, expected_players, prize_mode, sponsor_slots')
          .eq('table_code', code)
          .eq('is_public', true)
          .maybeSingle(),
        // NEVER select city, state, email, or phone_e164 from growth_captured_leads on a public route.
        adm
          .from('growth_captured_leads')
          .select('table_code, vertical, display_name, organization_name, preferred_game, max_seats, recurrence_rule, recurrence_weekday, tool_config')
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

      const safeClock = !clockErr && liveClock ? liveClock : null;
      const safeConfirmed = confErr ? 0 : Number(confirmedCount || 0);
      const safeWaitlist = waitErr ? 0 : Number(waitlistCount || 0);
      const inboundSmsNumber = String(process.env.TWILIO_PHONE_NUMBER || '').trim();

      if (!charErr && charity) {
        const maxSeats = safeClock?.max_seats || (!hostErr && hostLead?.max_seats) || charity.expected_players || 60;
        const seatsTaken = Math.max(Number(charity.rsvp_player_count || 0), safeConfirmed);
        return res.status(200).json({
          ok: true,
          liveClock: safeClock,
          seatsTaken,
          waitlistCount: safeWaitlist,
          maxSeats,
          inboundSmsNumber,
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
            sponsorSlots: Array.isArray(charity.sponsor_slots) ? charity.sponsor_slots : [],
            checkedInPlayers: seatsTaken,
            seatsTaken,
            waitlistCount: safeWaitlist,
            maxSeats,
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
          seatsTaken: safeConfirmed,
          waitlistCount: safeWaitlist,
          maxSeats,
          inboundSmsNumber,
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
      return res.status(200).json({
        ok: true,
        liveClock: safeClock,
        seatsTaken: safeConfirmed,
        waitlistCount: safeWaitlist,
        maxSeats: fallbackMax,
        inboundSmsNumber,
        table: {
          tableCode: code,
          title: safeClock?.event_title || 'Live Tournament Clock And Seat Check-In',
          hostName: 'Smarter.Poker Live Table',
          cobrandVendorName: safeClock?.cobrand_vendor_name || null,
          city: null,
          state: null,
          vertical: code.startsWith('CH-') ? 'charities' : code.startsWith('PC-') ? 'poker_clubs' : 'home_games',
          preferredGame: 'NLH / PLO',
          checkedInPlayers: safeConfirmed,
          seatsTaken: safeConfirmed,
          waitlistCount: safeWaitlist,
          maxSeats: fallbackMax,
          blindLevels:
            Array.isArray(safeClock?.blind_structure) && safeClock.blind_structure.length > 0
              ? safeClock.blind_structure
              : defaultPlan.blindLevels,
        },
      });
    }

    // POST: Player check-in from QR scan
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const code = String(body.tableCode || '').trim().toUpperCase();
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

    const onlineOptIn = body.onlineOptIn !== false;
    const vertical = onlineOptIn ? 'online_players' : 'home_games';
    const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(contact.contactKey, vertical);

    const { data: existingPlayer, error: exPlErr } = await adm
      .from('growth_captured_leads')
      .select('id, table_code')
      .eq('vertical', vertical)
      .eq('contact_key', contact.contactKey)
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
      { count: confirmedCount, error: confErr },
    ] = await Promise.all([
      adm
        .from('growth_captured_leads')
        .select('id, max_seats')
        .eq('table_code', code)
        .maybeSingle(),
      confirmedQuery,
    ]);

    const maxSeats = !hostErr && hostRow?.max_seats ? Number(hostRow.max_seats) : 9;
    const seatStatus = !confErr && Number(confirmedCount || 0) >= maxSeats ? 'waitlist' : 'confirmed';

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
          contact_key: contact.contactKey,
          display_name: typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 120) : null,
          city: typeof body.city === 'string' ? body.city.trim().slice(0, 80) : null,
          preferred_game: typeof body.preferredGame === 'string' ? body.preferredGame.trim().slice(0, 60) : 'NLH',
          sms_opt_in: Boolean(body.smsOptIn),
          online_opt_in: onlineOptIn,
          step_completed: 2,
          parent_table_code: code,
          seat_status: seatStatus,
          landing_path: `/table-scan/${code}`,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'vertical,contact_key' }
      )
      .select('id, table_code, seat_status')
      .maybeSingle();

    if (saveErr || !saved) {
      return res.status(500).json({ error: 'Failed To Complete Table Check-In.' });
    }

    if (!existingPlayer && seatStatus === 'confirmed') {
      const { data: cntRes, error: cntRpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: code,
        p_invite_delta: 0,
        p_rsvp_delta: 1,
        p_sponsor_delta: 0,
        p_sponsor_slot: null,
      });
      if (cntRpcErr) void cntRes;
    }

    return res.status(200).json({
      ok: true,
      checkedIn: true,
      seatStatus: saved.seat_status || seatStatus,
      captureToken,
      playerPassCode: saved.table_code,
      playOnlineUrl: `/start/play-online?ref=lf_qr_${code}`,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
