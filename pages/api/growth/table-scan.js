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
  VERTICAL_CONFIG,
  assignAndBalanceMultiTableSeats,
  calculateHomeGamePlan,
  evaluateCaptureBotSignals,
  generateTableCode,
  inferVerticalFromTableCode,
  normalizeGrowthLang,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import {
  broadcastTableWebPush,
  sendInstantOwnerWhaleAlert,
} from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import { vapidConfig } from '../../../src/lib/push/web-push.js';
import { validatePushEndpoint, validatePushKeys } from '../../../src/lib/push/push-endpoint.js';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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

function sanitizePublicLiveClock(clockRow) {
  if (!clockRow || typeof clockRow !== 'object') return null;
  const cleanPayouts = [];
  let embeddedMeta = null;
  if (Array.isArray(clockRow.payout_structure)) {
    for (const item of clockRow.payout_structure) {
      if (item && typeof item === 'object' && item.__clockMeta === true) {
        embeddedMeta = item;
      } else if (item && typeof item === 'object') {
        cleanPayouts.push(item);
      }
    }
  }
  const sourceMeta =
    (clockRow.metadata && typeof clockRow.metadata === 'object' && !Array.isArray(clockRow.metadata)
      ? clockRow.metadata
      : null) ||
    embeddedMeta ||
    {};
  const publicMeta = {
    seat_requests: Array.isArray(sourceMeta.seat_requests) ? sourceMeta.seat_requests : [],
    rebuy_count: Math.max(Number(clockRow.rebuy_count || 0), Number(sourceMeta.rebuy_count || 0)),
    addon_count: Math.max(0, Number(sourceMeta.addon_count || 0)),
    bounty_claims_approved: Math.max(0, Number(sourceMeta.bounty_claims_approved || 0)),
    player_bounties:
      sourceMeta.player_bounties &&
      typeof sourceMeta.player_bounties === 'object' &&
      !Array.isArray(sourceMeta.player_bounties)
        ? sourceMeta.player_bounties
        : {},
  };
  return {
    ...clockRow,
    rebuy_count: publicMeta.rebuy_count,
    payout_structure: cleanPayouts,
    metadata: publicMeta,
  };
}

function buildClockExtraFields(safeClock, sponsorSlots = []) {
  return {
    gameMode: safeClock?.game_mode || 'tournament',
    bombPotIntervalMinutes: safeClock?.bomb_pot_interval_minutes ?? 30,
    bombPotRemainingSeconds: safeClock?.bomb_pot_remaining_seconds ?? 1800,
    cashStakesLabel: safeClock?.cash_stakes_label || null,
    rebuyCount: safeClock?.rebuy_count ?? 0,
    bountyAmountDollars: safeClock?.bounty_amount_dollars ?? 0,
    seatAssignments: Array.isArray(safeClock?.seat_assignments) ? safeClock.seat_assignments : [],
    cashLedger: Array.isArray(safeClock?.cash_ledger) ? safeClock.cash_ledger : [],
    sponsorBanners: Array.isArray(safeClock?.sponsor_banners) ? safeClock.sponsor_banners : [],
    sponsorSlots,
  };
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
          .select(
            'id, table_code, vertical, display_name, organization_name, preferred_game, max_seats, recurrence_rule, recurrence_weekday, converted_user_id, created_at, tool_config'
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

      const safeClock = !clockErr && liveClock ? sanitizePublicLiveClock(liveClock) : null;
      const safeConfirmed = confErr ? 0 : Number(confirmedCount || 0);
      const safeWaitlist = waitErr ? 0 : Number(waitlistCount || 0);
      const inboundSmsNumber = String(process.env.TWILIO_PHONE_NUMBER || '').trim();
      const vapidPublicKey = vapidConfig().publicKey || null;
      const leagueUrl = `/league/${code}`;
      const tvUrl = `/tv/${code}`;
      const sponsorSlots =
        !charErr && Array.isArray(charity?.sponsor_slots)
          ? charity.sponsor_slots
          : Array.isArray(safeClock?.sponsor_banners)
            ? safeClock.sponsor_banners
            : [];
      const clockExtras = buildClockExtraFields(safeClock, sponsorSlots);

      if (!hostErr && hostLead) {
        await recordHostHotReturnBestEffort(adm, hostLead);
      }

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

    // POST: Guest Web Push subscription enrollment or Player check-in from QR scan
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = typeof body.action === 'string' ? body.action.trim() : '';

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
      const validLeadId = UUID_RE.test(rawLeadId) ? rawLeadId : null;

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

    if (action === 'rsvp_toggle') {
      const tokenHash = hashProgressiveCaptureToken(body.captureToken || body.leadToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required.' });
      }
      const rawRequested = String(body.status || body.seatStatus || '').trim().toLowerCase();
      const rsvpFlag = String(body.rsvp || '').trim().toUpperCase();
      const requestedStatus =
        rawRequested === 'declined' || rsvpFlag === 'OUT'
          ? 'declined'
          : rawRequested === 'confirmed' || rsvpFlag === 'IN'
            ? 'confirmed'
            : null;
      if (!requestedStatus) {
        return res.status(400).json({ error: 'Valid RSVP Status (confirmed or declined) Is Required.' });
      }

      const { data: playerLead, error: plErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, parent_table_code, seat_status, contact_key, display_name')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (plErr || !playerLead) {
        return res.status(404).json({ error: 'Player Seat Session Not Found.' });
      }

      const rawCode = String(body.tableCode || body.code || '').trim().toUpperCase();
      const targetTableCode = CODE_RE.test(rawCode)
        ? rawCode
        : (playerLead.parent_table_code || playerLead.table_code);

      if (
        rawCode &&
        playerLead.parent_table_code &&
        playerLead.parent_table_code !== targetTableCode &&
        playerLead.table_code !== targetTableCode
      ) {
        return res.status(403).json({ error: 'Capture Token Does Not Match This Table Code.' });
      }

      let nextStatus = requestedStatus;
      let hostMaxSeats = 9;
      if (targetTableCode) {
        const [
          { data: hostRow, error: hostErr },
          { count: confirmedCount, error: cntErr },
        ] = await Promise.all([
          adm
            .from('growth_captured_leads')
            .select('id, max_seats')
            .eq('table_code', targetTableCode)
            .maybeSingle(),
          adm
            .from('growth_captured_leads')
            .select('id', { count: 'exact', head: true })
            .eq('parent_table_code', targetTableCode)
            .eq('seat_status', 'confirmed')
            .neq('id', playerLead.id),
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

      let promotedId = null;
      let rsvpDelta = 0;
      if (playerLead.seat_status === 'confirmed' && nextStatus === 'declined' && targetTableCode) {
        const { data: waitCand, error: waitErr } = await adm
          .from('growth_captured_leads')
          .select('id, display_name')
          .eq('parent_table_code', targetTableCode)
          .eq('seat_status', 'waitlist')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (!waitErr && waitCand?.id) {
          const { data: promRow, error: promErr } = await adm
            .from('growth_captured_leads')
            .update({ seat_status: 'confirmed', updated_at: nowIso })
            .eq('id', waitCand.id)
            .eq('seat_status', 'waitlist')
            .select('id, display_name')
            .maybeSingle();
          if (!promErr && promRow?.id) {
            promotedId = promRow.id;
            await broadcastTableWebPush(adm, targetTableCode, {
              title: `Seat Open At Table ${targetTableCode}`,
              body: `${promRow.display_name || 'Waitlisted Player'} Promoted To Confirmed Seat.`,
              url: `/table-scan/${encodeURIComponent(targetTableCode)}`,
              tag: `waitlist-promoted-${targetTableCode}`,
              data: { promotedLeadId: promRow.id },
            }).catch(() => null);
          }
        }
        rsvpDelta = promotedId ? 0 : -1;
      } else if (playerLead.seat_status !== 'confirmed' && nextStatus === 'confirmed') {
        rsvpDelta = 1;
      }

      if (rsvpDelta !== 0 && targetTableCode) {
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
        tableCode: targetTableCode,
        seatStatus: updatedPlayer.seat_status,
        promotedLeadId: promotedId,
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
      { data: confirmedPeers, error: peersErr },
    ] = await Promise.all([
      adm
        .from('growth_captured_leads')
        .select('id, max_seats')
        .eq('table_code', code)
        .maybeSingle(),
      confirmedQuery,
      adm
        .from('growth_captured_leads')
        .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
        .eq('parent_table_code', code)
        .eq('seat_status', 'confirmed')
        .order('created_at', { ascending: true })
        .limit(500),
    ]);

    const maxSeats = !hostErr && hostRow?.max_seats ? Number(hostRow.max_seats) : 9;
    const seatStatus = !confErr && Number(confirmedCount || 0) >= maxSeats ? 'waitlist' : 'confirmed';
    const cleanDisplayName = typeof body.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 120)
      : null;

    let assignedTableNumber = null;
    let assignedSeatNumber = null;
    if (seatStatus === 'confirmed') {
      const maxPerTable = maxSeats >= 2 && maxSeats <= 10 ? maxSeats : 9;
      let running = [];
      for (const peer of !peersErr && Array.isArray(confirmedPeers) ? confirmedPeers : []) {
        if (existingPlayer?.id && peer.id === existingPlayer.id) continue;
        const pKey = String(peer.contact_key || peer.id).trim().toLowerCase();
        if (peer.assigned_table_number && peer.assigned_seat_number) {
          running.push({
            playerKey: pKey,
            displayName: peer.display_name || 'Player',
            tableNumber: peer.assigned_table_number,
            seatNumber: peer.assigned_seat_number,
          });
        } else {
          running = assignAndBalanceMultiTableSeats({
            existingAssignments: running,
            newPlayer: { playerKey: pKey, displayName: peer.display_name || 'Player' },
            maxPerTable,
          }).assignments;
        }
      }
      const drawn = assignAndBalanceMultiTableSeats({
        existingAssignments: running,
        newPlayer: {
          playerKey: contact.contactKey.toLowerCase(),
          displayName: cleanDisplayName || 'Player',
        },
        maxPerTable,
      });
      assignedTableNumber = drawn.newlySeated?.tableNumber ?? 1;
      assignedSeatNumber = drawn.newlySeated?.seatNumber ?? 1;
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
          contact_key: contact.contactKey,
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
