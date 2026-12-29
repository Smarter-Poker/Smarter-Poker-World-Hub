/**
 * POST /api/growth/capture
 * ============================================================================
 * 2-Step Progressive Multi-Vertical Lead Capture, Seat Waitlist & Roster API
 *
 * Step 1 (`step: 1` or omitted):
 *  - Enforces anti-bot honeypot, elapsed interaction time & disposable-domain gate
 *  - Validates email / phone (including typo suggestions via emailValidation.mjs)
 *  - Enforces Do-Not-Contact suppression check (`growth_suppressions`)
 *  - Enforces parent table `max_seats` capacity (auto-waitlists overflow RSVPs)
 *  - Atomically upserts `growth_captured_leads` on `(vertical, contact_key)`
 *  - Issues HMAC-sealed progressive `captureToken` (only hash stored in DB)
 *  - Credits outbound/inbound social attribution (`?ref=lf_...` -> `captured`)
 *  - Atomically increments `growth_venue_demand` & event counters via RPCs
 *  - Dispatches non-blocking saved-link receipt (`sendGrowthCaptureReceipt`)
 *
 * Step 2 (`step: 2`):
 *  - Verified strictly by `captureToken` hash (zero ID enumeration)
 *  - Enriches role, organization/club name, city/state, player/table counts,
 *    max seats, recurring schedule, dealer ambassador code, event date, and preset
 *  - Auto-provisions public `/charity/[slug]` Donor & Table-Sponsor RSVP page
 *    (supporting `'cash_split'` and `'prize_in_kind'` compliance modes)
 *
 * Actions (`action`):
 *  - `'record_invite'`: atomic invite counter bump via `fn_growth_increment_event_counters`
 *  - `'rsvp_toggle'`: player switches `'confirmed'` / `'declined'`, auto-promoting
 *    the oldest `'waitlist'` player when a confirmed seat opens
 *  - `'reset_recurring_roster'`: host resets roster `seat_status` for next game night
 *  - `'import_roster'`: 1-click opted-in CSV/paste roster import with DNC filtering
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  ALLOWED_VERTICALS,
  assignAndBalanceMultiTableSeats,
  calculateCharityPlan,
  detectEventMonthAndAnniversary,
  evaluateCaptureBotSignals,
  generateTableCode,
  normalizeGrowthLang,
  parseOptedInRosterText,
  slugifyCharityEvent,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import { sendGrowthCaptureReceipt } from '../../../src/lib/growth/growthReceiptDelivery.server.mjs';
import { broadcastTableWebPush } from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import { submitToIndexNow } from '../../../src/lib/seo/indexingService.mjs';

const ALLOWED_ROLES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'online_player',
  'table_player',
  'vendor_operator',
  'campus_organizer',
  'bar_league_host',
  'dealer_ambassador',
  'sponsor',
  'player',
]);

const ALLOWED_RECURRENCE = new Set(['none', 'weekly', 'biweekly', 'monthly']);
const REF_CODE_RE = /^lf_[a-z0-9_]{4,32}$/i;
const TABLE_CODE_RE = /^[A-Z]{2}-[A-Z0-9]{4,12}$/;
const DEALER_CODE_RE = /^DEALER-[A-Z0-9]{4,12}$/i;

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

function cleanDealerCode(val) {
  const raw = String(val || '').trim().toUpperCase();
  return DEALER_CODE_RE.test(raw) ? raw : null;
}

function cleanPrizeMode(val) {
  return val === 'prize_in_kind' ? 'prize_in_kind' : 'cash_split';
}

async function incrementVenueDemand(adm, { venueSlug, venueName, city, state }) {
  const cleanCity = cleanStr(city, 80);
  const cleanSlug = cleanStr(venueSlug, 120);
  if (!cleanCity && !cleanSlug) return null;
  const cleanState = cleanStr(state, 32);

  const venueKey = cleanSlug
    ? `venue:${cleanSlug.toLowerCase()}`
    : `city:${(cleanCity || '').toLowerCase()}:${(cleanState || 'us').toLowerCase()}`;

  const { data, error } = await adm.rpc('fn_growth_increment_venue_demand', {
    p_venue_key: venueKey,
    p_venue_slug: cleanSlug,
    p_venue_name: cleanStr(venueName, 140),
    p_city: cleanCity || 'Local Area',
    p_state: cleanState,
  });

  if (error || !data) return null;
  return data;
}

function resolveMaxPerTable(hostMaxSeats) {
  const n = Number(hostMaxSeats);
  if (Number.isFinite(n) && n >= 2 && n <= 10) return Math.round(n);
  return 9;
}

async function computeAndPersistBalancedSeat(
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
    return { assignedTableNumber: null, assignedSeatNumber: null, balance: null };
  }
  const maxPerTable = resolveMaxPerTable(hostMaxSeats);
  const { data: confirmedRows, error: confRowsErr } = await adm
    .from('growth_captured_leads')
    .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
    .eq('parent_table_code', parentTableCode)
    .eq('seat_status', 'confirmed')
    .order('created_at', { ascending: true })
    .limit(500);

  if (confRowsErr) {
    return { assignedTableNumber: 1, assignedSeatNumber: 1, balance: null };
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
      const seeded = assignAndBalanceMultiTableSeats({
        existingAssignments: runningAssignments,
        newPlayer: { playerKey: pKey, displayName: peer.display_name || 'Player' },
        maxPerTable,
      });
      runningAssignments = seeded.assignments;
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

  // Persist any rebalanced peer moves so growth_captured_leads stays in sync
  for (const finalSeat of balance.assignments) {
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

  return { assignedTableNumber, assignedSeatNumber, balance };
}

async function promoteOldestWaitlistPlayer(adm, tableCode, hostMaxSeats = 9) {
  if (!tableCode) return null;
  const { data: candidate, error: candErr } = await adm
    .from('growth_captured_leads')
    .select('id, table_code, contact_key, display_name')
    .eq('parent_table_code', tableCode)
    .eq('seat_status', 'waitlist')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (candErr || !candidate?.id) return null;

  const { data: promoted, error: promErr } = await adm
    .from('growth_captured_leads')
    .update({
      seat_status: 'confirmed',
      updated_at: new Date().toISOString(),
    })
    .eq('id', candidate.id)
    .eq('seat_status', 'waitlist')
    .select('id, table_code, seat_status, contact_key, display_name')
    .maybeSingle();

  if (promErr || !promoted) return null;

  const seatDraw = await computeAndPersistBalancedSeat(adm, {
    parentTableCode: tableCode,
    excludeLeadId: promoted.id,
    playerKey: promoted.contact_key || promoted.id,
    displayName: promoted.display_name || 'Player',
    hostMaxSeats,
    persistTargetLeadId: promoted.id,
  });

  await broadcastTableWebPush(adm, tableCode, {
    title: `Seat Open At Table ${tableCode}`,
    body: `${promoted.display_name || 'Waitlisted Player'} Promoted To Table ${seatDraw.assignedTableNumber || 1}, Seat ${seatDraw.assignedSeatNumber || 1}.`,
    url: `/table-scan/${encodeURIComponent(tableCode)}`,
    tag: `waitlist-promoted-${tableCode}`,
    data: {
      promotedLeadId: promoted.id,
      assignedTableNumber: seatDraw.assignedTableNumber,
      assignedSeatNumber: seatDraw.assignedSeatNumber,
    },
  }).catch(() => null);

  return {
    ...promoted,
    assigned_table_number: seatDraw.assignedTableNumber,
    assigned_seat_number: seatDraw.assignedSeatNumber,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};

    // ── Action: Record viral post-capture table/buddy invites ──
    if (body.action === 'record_invite') {
      const tokenHash = hashProgressiveCaptureToken(body.captureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required.' });
      }
      const added = cleanInt(body.invitedCount, 1, 50) || 1;
      const { data: existing, error: findErr } = await adm
        .from('growth_captured_leads')
        .select('id, invite_count, table_code')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();
      if (findErr || !existing) {
        return res.status(404).json({ error: 'Capture Session Not Found.' });
      }

      const { data: counterRes, error: rpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: existing.table_code,
        p_invite_delta: added,
        p_rsvp_delta: 0,
        p_sponsor_delta: 0,
        p_sponsor_slot: null,
      });
      if (rpcErr || !counterRes || counterRes.ok !== true) {
        return res.status(500).json({ error: 'Could Not Update Invite Count.' });
      }
      const nextInvites = Number(counterRes.invite_count || 0);
      return res.status(200).json({
        ok: true,
        inviteCount: nextInvites,
        rewardUnlocked: nextInvites >= 2,
        tableCode: existing.table_code,
      });
    }

    // ── Action: Two-Way Seat RSVP Toggle (IN / OUT with Automatic Waitlist Promotion) ──
    if (body.action === 'rsvp_toggle') {
      const tokenHash = hashProgressiveCaptureToken(body.captureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required.' });
      }
      const requestedStatus = body.status === 'declined' ? 'declined' : body.status === 'confirmed' ? 'confirmed' : null;
      if (!requestedStatus) {
        return res.status(400).json({ error: 'Valid RSVP Status (confirmed or declined) Is Required.' });
      }

      const { data: playerLead, error: plErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, parent_table_code, seat_status, contact_key, display_name, assigned_table_number, assigned_seat_number')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (plErr || !playerLead) {
        return res.status(404).json({ error: 'Player Seat Session Not Found.' });
      }

      const rawCode = String(body.tableCode || '').trim().toUpperCase();
      const targetTableCode = TABLE_CODE_RE.test(rawCode)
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

      const { data: updatedPlayer, error: updPlErr } = await adm
        .from('growth_captured_leads')
        .update({
          seat_status: nextStatus,
          ...(nextStatus !== 'confirmed'
            ? { assigned_table_number: null, assigned_seat_number: null }
            : {}),
          updated_at: new Date().toISOString(),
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
        const seatDraw = await computeAndPersistBalancedSeat(adm, {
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
      if (playerLead.seat_status === 'confirmed' && nextStatus === 'declined') {
        promoted = await promoteOldestWaitlistPlayer(adm, targetTableCode, hostMaxSeats);
        rsvpDelta = promoted ? 0 : -1;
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
        assignedTableNumber,
        assignedSeatNumber,
        promotedLeadId: promoted?.id || null,
      });
    }

    // ── Action: Host Resets Recurring Game Night Roster ──
    if (body.action === 'reset_recurring_roster') {
      const tokenHash = hashProgressiveCaptureToken(body.captureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Host Capture Token Is Required.' });
      }
      const { data: host, error: hostErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, max_seats, recurrence_rule, recurrence_weekday')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (hostErr || !host) {
        return res.status(404).json({ error: 'Host Session Not Found.' });
      }

      const maxSeats = Math.max(2, Number(host.max_seats || 9));
      const { data: rosterRows, error: rosErr } = await adm
        .from('growth_captured_leads')
        .select('id, seat_status')
        .eq('parent_table_code', host.table_code)
        .order('created_at', { ascending: true })
        .limit(500);

      if (rosErr) {
        return res.status(500).json({ error: 'Failed To Read Table Roster.' });
      }

      const rows = Array.isArray(rosterRows) ? rosterRows : [];
      const confirmIds = rows.slice(0, maxSeats).map((r) => r.id);
      const waitlistIds = rows.slice(maxSeats).map((r) => r.id);
      const nowIso = new Date().toISOString();

      for (let i = 0; i < confirmIds.length; i += 100) {
        const chunk = confirmIds.slice(i, i + 100);
        const { data: cUpd, error: cErr } = await adm
          .from('growth_captured_leads')
          .update({ seat_status: 'confirmed', updated_at: nowIso })
          // in-list: bounded max 100 roster IDs per chunk
          .in('id', chunk)
          .select('id');
        if (cErr || !cUpd) {
          return res.status(500).json({ error: 'Failed To Reset Confirmed Seats.' });
        }
      }

      for (let i = 0; i < waitlistIds.length; i += 100) {
        const chunk = waitlistIds.slice(i, i + 100);
        const { data: wUpd, error: wErr } = await adm
          .from('growth_captured_leads')
          .update({ seat_status: 'waitlist', updated_at: nowIso })
          // in-list: bounded max 100 roster IDs per chunk
          .in('id', chunk)
          .select('id');
        if (wErr || !wUpd) {
          return res.status(500).json({ error: 'Failed To Reset Waitlist Seats.' });
        }
      }

      return res.status(200).json({
        ok: true,
        tableCode: host.table_code,
        confirmedCount: confirmIds.length,
        waitlistCount: waitlistIds.length,
        resetCount: rows.length,
      });
    }

    // ── Action: 1-Click Opted-In CSV/Paste Roster Importer ──
    if (body.action === 'import_roster') {
      const tokenHash = hashProgressiveCaptureToken(body.captureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Host Capture Token Is Required.' });
      }
      if (body.optedInConfirmed !== true) {
        return res.status(400).json({ error: 'You Must Confirm All Imported Contacts Have Opted In.' });
      }
      const rawRosterText = typeof body.rosterText === 'string' ? body.rosterText.slice(0, 60000) : '';
      if (!rawRosterText.trim()) {
        return res.status(400).json({ error: 'Paste At Least One Opted-In Player Email Or Mobile Number.' });
      }

      const { data: host, error: hostErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, vertical, language, contact_key, max_seats')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (hostErr || !host) {
        return res.status(404).json({ error: 'Host Session Not Found.' });
      }

      const parsed = parseOptedInRosterText(rawRosterText, 200);
      let rejectedCount = parsed.rejectedCount;
      const candidateRows = parsed.rows.filter((r) => {
        if (r.contactKey === host.contact_key) {
          rejectedCount += 1;
          return false;
        }
        return true;
      });

      if (candidateRows.length === 0) {
        return res.status(200).json({
          ok: true,
          importedCount: 0,
          rejectedCount,
          tableCode: host.table_code,
        });
      }

      // Filter out any Do-Not-Contact suppressions in bounded 100-item chunks
      const checkValues = [
        ...new Set(
          candidateRows
            .flatMap((r) => [r.email ? r.email.toLowerCase() : null, r.phoneE164 || null])
            .filter(Boolean)
        ),
      ];
      const suppressedSet = new Set();
      for (let i = 0; i < checkValues.length; i += 100) {
        const chunk = checkValues.slice(i, i + 100);
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('normalized_value')
          // in-list: bounded max 100 contact values per chunk
          .in('normalized_value', chunk);
        if (supErr) {
          return res.status(500).json({ error: 'Unable To Verify Contact Suppression List.' });
        }
        for (const s of supRows || []) {
          if (s?.normalized_value) suppressedSet.add(s.normalized_value);
        }
      }

      const unsuppressedRows = [];
      for (const r of candidateRows) {
        const isSup =
          (r.email && suppressedSet.has(r.email.toLowerCase())) ||
          (r.phoneE164 && suppressedSet.has(r.phoneE164));
        if (isSup) {
          rejectedCount += 1;
        } else {
          unsuppressedRows.push(r);
        }
      }

      if (unsuppressedRows.length === 0) {
        return res.status(200).json({
          ok: true,
          importedCount: 0,
          rejectedCount,
          tableCode: host.table_code,
        });
      }

      // Preserve existing table_code if an invitee already exists in this vertical
      const existingByContactKey = new Map();
      const contactKeys = unsuppressedRows.map((r) => r.contactKey);
      for (let i = 0; i < contactKeys.length; i += 100) {
        const chunk = contactKeys.slice(i, i + 100);
        const { data: exRows, error: exErr } = await adm
          .from('growth_captured_leads')
          .select('contact_key, table_code, capture_token_hash')
          .eq('vertical', host.vertical)
          // in-list: bounded max 100 contact keys per chunk
          .in('contact_key', chunk);
        if (!exErr && Array.isArray(exRows)) {
          for (const ex of exRows) {
            existingByContactKey.set(ex.contact_key, ex);
          }
        }
      }

      const { count: currentConfirmed, error: confCntErr } = await adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', host.table_code)
        .eq('seat_status', 'confirmed');

      const maxSeats = Math.max(2, Number(host.max_seats || 9));
      let runningConfirmed = confCntErr ? 0 : Number(currentConfirmed || 0);
      let newlyConfirmedDelta = 0;
      const nowIso = new Date().toISOString();

      const upsertPayloads = unsuppressedRows.map((r) => {
        const prev = existingByContactKey.get(r.contactKey);
        const seatStatus = runningConfirmed < maxSeats ? 'confirmed' : 'waitlist';
        if (seatStatus === 'confirmed') {
          runningConfirmed += 1;
          newlyConfirmedDelta += 1;
        }
        return {
          capture_token_hash: prev?.capture_token_hash || issueProgressiveCaptureToken(r.contactKey, host.vertical).tokenHash,
          table_code: prev?.table_code || generateTableCode(host.vertical),
          vertical: host.vertical,
          role_type: 'table_player',
          language: normalizeGrowthLang(host.language),
          email: r.email,
          phone_e164: r.phoneE164,
          contact_key: r.contactKey,
          display_name: r.name,
          parent_table_code: host.table_code,
          seat_status: seatStatus,
          step_completed: 1,
          updated_at: nowIso,
        };
      });

      let importedCount = 0;
      for (let i = 0; i < upsertPayloads.length; i += 100) {
        const chunk = upsertPayloads.slice(i, i + 100);
        const { data: savedRows, error: upErr } = await adm
          .from('growth_captured_leads')
          .upsert(chunk, { onConflict: 'vertical,contact_key' })
          .select('id');
        if (upErr || !savedRows) {
          return res.status(500).json({ error: 'Failed To Import Opted-In Roster.' });
        }
        importedCount += savedRows.length;
      }

      if (importedCount > 0) {
        const { data: cntData, error: cntErr } = await adm.rpc('fn_growth_increment_event_counters', {
          p_table_code: host.table_code,
          p_invite_delta: importedCount,
          p_rsvp_delta: host.vertical === 'charities' ? newlyConfirmedDelta : 0,
          p_sponsor_delta: 0,
          p_sponsor_slot: null,
        });
        if (cntErr) void cntData;
      }

      return res.status(200).json({
        ok: true,
        importedCount,
        rejectedCount,
        tableCode: host.table_code,
      });
    }

    const step = Number(body.step) === 2 ? 2 : 1;

    // ── STEP 2: Progressive Enrichment Authenticated By Capture Token ──
    if (step === 2) {
      const tokenHash = hashProgressiveCaptureToken(body.captureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required For Step 2.' });
      }

      const { data: lead, error: leadErr } = await adm
        .from('growth_captured_leads')
        .select('id, vertical, table_code, organization_name, city, state, email, phone_e164, sms_opt_in, contact_key, tool_config')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (leadErr || !lead) {
        return res.status(404).json({ error: 'Capture Session Expired Or Not Found.' });
      }

      const roleType = ALLOWED_ROLES.has(body.roleType) ? body.roleType : undefined;
      const orgName = cleanStr(body.organizationName, 140) || lead.organization_name;
      const city = cleanStr(body.city, 80) || lead.city;
      const state = cleanStr(body.state, 32) || lead.state;
      const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.eventDate || ''))
        ? String(body.eventDate)
        : null;
      const derivedMonth = eventDate
        ? Number(eventDate.slice(5, 7))
        : detectEventMonthAndAnniversary(String(body.notes || ''), cleanInt(body.eventMonth, 1, 12)).eventMonth;

      const prizeMode = cleanPrizeMode(body.prizeMode);
      const dealerReferralCode = cleanDealerCode(body.dealerReferralCode);
      const maxSeats = cleanInt(body.maxSeats, 2, 2000);
      const recurrenceRule = ALLOWED_RECURRENCE.has(body.recurrenceRule) ? body.recurrenceRule : undefined;
      const recurrenceWeekday = cleanInt(body.recurrenceWeekday, 0, 6);

      const mergedConfig =
        body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
          ? { ...(lead.tool_config || {}), ...body.toolConfig }
          : { ...(lead.tool_config || {}) };
      if (body.prizeMode) mergedConfig.prizeMode = prizeMode;

      const patch = {
        step_completed: 2,
        display_name: cleanStr(body.displayName, 120) ?? undefined,
        organization_name: orgName ?? undefined,
        city: city ?? undefined,
        state: state ?? undefined,
        postal_code: cleanStr(body.postalCode, 20) ?? undefined,
        expected_players: cleanInt(body.expectedPlayers, 1, 100000) ?? undefined,
        table_count: cleanInt(body.tableCount, 1, 2000) ?? undefined,
        event_date: eventDate ?? undefined,
        event_month: derivedMonth ?? undefined,
        preferred_game: cleanStr(body.preferredGame, 60) ?? undefined,
        tool_config: mergedConfig,
        updated_at: new Date().toISOString(),
      };
      if (roleType) patch.role_type = roleType;
      if (body.language !== undefined) patch.language = normalizeGrowthLang(body.language);
      if (dealerReferralCode) patch.dealer_referral_code = dealerReferralCode;
      if (maxSeats !== null) patch.max_seats = maxSeats;
      if (recurrenceRule) patch.recurrence_rule = recurrenceRule;
      if (recurrenceWeekday !== null) patch.recurrence_weekday = recurrenceWeekday;
      if (typeof body.smsOptIn === 'boolean') patch.sms_opt_in = body.smsOptIn;
      if (typeof body.onlineOptIn === 'boolean') patch.online_opt_in = body.onlineOptIn;

      const { data: updated, error: updErr } = await adm
        .from('growth_captured_leads')
        .update(patch)
        .eq('id', lead.id)
        .select('id, vertical, table_code, step_completed, organization_name, city, state, sms_opt_in')
        .maybeSingle();

      if (updErr || !updated) {
        return res.status(500).json({ error: 'Failed To Save Step 2 Details.' });
      }

      if (city || body.venueSlug) {
        await incrementVenueDemand(adm, {
          venueSlug: body.venueSlug,
          venueName: body.venueName || orgName,
          city,
          state,
        });
      }

      let charityPage = null;
      let charityNewlyCreated = false;
      if (
        (lead.vertical === 'charities' || lead.vertical === 'casino_vendors' || body.createCharityPage === true) &&
        (orgName || body.eventTitle)
      ) {
        const expectedPlayers = cleanInt(body.expectedPlayers, 10, 5000) || 60;
        const buyIn = cleanInt(body.buyIn, 20, 5000) || 100;
        const tableSponsorDollars = cleanInt(body.tableSponsorDollars, 0, 25000) || 250;
        const durationHours = Math.max(2, Math.min(7, Number(body.durationHours) || 3.5));
        const plan = calculateCharityPlan({
          expectedPlayers,
          buyIn,
          durationHours,
          tableSponsorPrice: tableSponsorDollars,
          prizeMode,
        });

        const { data: existingCharity, error: exCharErr } = await adm
          .from('growth_charity_events')
          .select('id, slug, table_code')
          .eq('table_code', lead.table_code)
          .maybeSingle();

        if (!exCharErr && existingCharity?.slug) {
          const { data: updChar, error: updCharErr } = await adm
            .from('growth_charity_events')
            .update({
              organization_name: orgName || 'Charity Poker Fundraiser',
              event_title: cleanStr(body.eventTitle, 160) || `${orgName || 'Annual'} Charity Poker Night`,
              city,
              state,
              event_date: eventDate,
              event_month: derivedMonth,
              target_raise_dollars: plan.netCharityRaise,
              suggested_buyin_dollars: buyIn,
              table_sponsor_dollars: tableSponsorDollars,
              expected_players: expectedPlayers,
              duration_hours: durationHours,
              cobrand_vendor_name: cleanStr(body.cobrandVendorName, 120),
              online_warmup_enabled: body.onlineWarmupEnabled !== false,
              prize_mode: plan.prizeMode,
              blind_structure: plan.blindLevels,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingCharity.id)
            .select('slug, table_code, prize_mode')
            .maybeSingle();
          if (!updCharErr && updChar) charityPage = updChar;
        } else {
          const slug = slugifyCharityEvent(orgName || body.eventTitle, city || '');
          const { data: insChar, error: insCharErr } = await adm
            .from('growth_charity_events')
            .insert({
              slug,
              table_code: lead.table_code,
              organizer_lead_id: lead.id,
              organization_name: orgName || 'Charity Poker Fundraiser',
              event_title: cleanStr(body.eventTitle, 160) || `${orgName || 'Annual'} Charity Poker Night`,
              city,
              state,
              event_date: eventDate,
              event_month: derivedMonth,
              target_raise_dollars: plan.netCharityRaise,
              suggested_buyin_dollars: buyIn,
              table_sponsor_dollars: tableSponsorDollars,
              expected_players: expectedPlayers,
              duration_hours: durationHours,
              cobrand_vendor_name: cleanStr(body.cobrandVendorName, 120),
              online_warmup_enabled: body.onlineWarmupEnabled !== false,
              prize_mode: plan.prizeMode,
              blind_structure: plan.blindLevels,
            })
            .select('slug, table_code, prize_mode')
            .maybeSingle();
          if (!insCharErr && insChar) {
            charityPage = insChar;
            charityNewlyCreated = true;
          }
        }
      }

      if (charityNewlyCreated && charityPage?.slug) {
        await Promise.all([
          sendGrowthCaptureReceipt(adm, {
            req,
            leadId: updated.id,
            step: 2,
            vertical: updated.vertical,
            email: lead.email,
            phoneE164: lead.phone_e164,
            smsOptIn: Boolean(updated.sms_opt_in),
            contactKey: lead.contact_key,
            tableCode: updated.table_code,
            charitySlug: charityPage.slug,
            displayName: cleanStr(body.displayName, 120),
          }).catch(() => null),
          submitToIndexNow([`https://smarter.poker/charity/${charityPage.slug}`], {
            timeoutMs: 3500,
          }).catch(() => null),
        ]);
      }

      return res.status(200).json({
        ok: true,
        leadId: updated.id,
        tableCode: updated.table_code,
        stepCompleted: 2,
        tableTentUrl: `/table-tent/${updated.table_code}`,
        tableScanUrl: `/table-scan/${updated.table_code}`,
        charityEventUrl: charityPage ? `/charity/${charityPage.slug}` : null,
      });
    }

    // ── STEP 1: Fast Contact Capture With Anti-Bot Gate & Seat Cap Enforcement ──
    const botCheck = evaluateCaptureBotSignals({
      honeypot: body.website_url || body.honeypot,
      elapsedMs: body.elapsedMs,
      email: body.email,
    });
    if (!botCheck.ok) {
      return res.status(400).json({
        error: botCheck.error,
        reason: botCheck.reason,
      });
    }

    const vertical = ALLOWED_VERTICALS.includes(body.vertical) ? body.vertical : 'home_games';
    const language = normalizeGrowthLang(body.language);
    const contact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
    if (!contact.ok) {
      return res.status(400).json({
        error: contact.error,
        suggestion: contact.suggestion,
      });
    }

    // Check Do-Not-Contact suppressions
    const suppressionValues = [
      contact.email ? contact.email : null,
      contact.phoneE164 ? contact.phoneE164 : null,
    ].filter(Boolean);

    if (suppressionValues.length > 0) {
      const { data: suppressed, error: supErr } = await adm
        .from('growth_suppressions')
        .select('id')
        // in-list: bounded max 2 normalized email/phone contact values
        .in('normalized_value', suppressionValues)
        .limit(1);
      if (supErr) {
        return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
      }
      if (Array.isArray(suppressed) && suppressed.length > 0) {
        return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
      }
    }

    // Preserve table_code if this contact already captured in this vertical
    const { data: existingLead, error: exErr } = await adm
      .from('growth_captured_leads')
      .select('id, table_code, step_completed, invite_count, seat_status, receipt_sent_at')
      .eq('vertical', vertical)
      .eq('contact_key', contact.contactKey)
      .maybeSingle();

    if (exErr) {
      return res.status(500).json({ error: 'Unable To Check Existing Lead Record.' });
    }

    const tableCode = existingLead?.table_code || generateTableCode(vertical);
    const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(contact.contactKey, vertical);
    const roleType = ALLOWED_ROLES.has(body.roleType) ? body.roleType : 'player';
    const refCode = REF_CODE_RE.test(String(body.ref || '').trim()) ? String(body.ref).trim() : null;
    const rawParentCode = String(body.parentTableCode || '').trim().toUpperCase();
    const parentTableCode = TABLE_CODE_RE.test(rawParentCode) ? rawParentCode : null;

    const dealerReferralCode = cleanDealerCode(body.dealerReferralCode);
    const maxSeats = cleanInt(body.maxSeats, 2, 2000) ?? 9;
    const recurrenceRule = ALLOWED_RECURRENCE.has(body.recurrenceRule) ? body.recurrenceRule : 'none';
    const recurrenceWeekday = cleanInt(body.recurrenceWeekday, 0, 6);
    const prizeMode = cleanPrizeMode(body.prizeMode);

    let seatStatus = 'confirmed';
    let assignedTableNumber = null;
    let assignedSeatNumber = null;
    const cleanDisplayName = cleanStr(body.displayName, 120);

    if (parentTableCode) {
      let confirmedQuery = adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', parentTableCode)
        .eq('seat_status', 'confirmed');
      if (existingLead?.id) {
        confirmedQuery = confirmedQuery.neq('id', existingLead.id);
      }
      const [
        { data: parentHost, error: phErr },
        { count: confirmedCount, error: confErr },
      ] = await Promise.all([
        adm
          .from('growth_captured_leads')
          .select('id, max_seats')
          .eq('table_code', parentTableCode)
          .maybeSingle(),
        confirmedQuery,
      ]);
      const hostMaxSeats = !phErr && parentHost?.max_seats ? Number(parentHost.max_seats) : 9;
      seatStatus = !confErr && Number(confirmedCount || 0) >= hostMaxSeats ? 'waitlist' : 'confirmed';

      if (seatStatus === 'confirmed') {
        const seatDraw = await computeAndPersistBalancedSeat(adm, {
          parentTableCode,
          excludeLeadId: existingLead?.id || null,
          playerKey: contact.contactKey,
          displayName: cleanDisplayName || 'Player',
          hostMaxSeats,
          persistTargetLeadId: null,
        });
        assignedTableNumber = seatDraw.assignedTableNumber;
        assignedSeatNumber = seatDraw.assignedSeatNumber;
      }
    }

    const city = cleanStr(body.city, 80);
    const state = cleanStr(body.state, 32);
    const toolConfig =
      body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
        ? { ...body.toolConfig }
        : {};
    if (body.prizeMode) toolConfig.prizeMode = prizeMode;

    const rowPayload = {
      capture_token_hash: tokenHash,
      table_code: tableCode,
      vertical,
      role_type: roleType,
      language,
      email: contact.email,
      phone_e164: contact.phoneE164,
      contact_key: contact.contactKey,
      display_name: cleanDisplayName,
      organization_name: cleanStr(body.organizationName, 140),
      city,
      state,
      postal_code: cleanStr(body.postalCode, 20),
      preferred_game: cleanStr(body.preferredGame, 60),
      tool_config: toolConfig,
      sms_opt_in: Boolean(body.smsOptIn),
      online_opt_in: Boolean(body.onlineOptIn),
      step_completed: existingLead?.step_completed === 2 ? 2 : 1,
      source_ref_code: refCode,
      parent_table_code: parentTableCode,
      dealer_referral_code: dealerReferralCode,
      max_seats: maxSeats,
      recurrence_rule: recurrenceRule,
      recurrence_weekday: recurrenceWeekday,
      seat_status: seatStatus,
      ...(parentTableCode
        ? {
            assigned_table_number: assignedTableNumber,
            assigned_seat_number: assignedSeatNumber,
          }
        : {}),
      utm_source: cleanStr(body.utmSource, 80),
      utm_medium: cleanStr(body.utmMedium, 80),
      utm_campaign: cleanStr(body.utmCampaign, 120),
      utm_content: cleanStr(body.utmContent, 120),
      landing_path: cleanStr(body.landingPath, 200),
      updated_at: new Date().toISOString(),
    };

    const { data: savedLead, error: saveErr } = await adm
      .from('growth_captured_leads')
      .upsert(rowPayload, { onConflict: 'vertical,contact_key' })
      .select('id, table_code, vertical, step_completed, invite_count, seat_status, assigned_table_number, assigned_seat_number')
      .maybeSingle();

    if (saveErr || !savedLead) {
      return res.status(500).json({ error: 'Failed To Capture Lead.' });
    }

    // Credit parent table RSVP counter when a new child player joins confirmed
    if (parentTableCode && !existingLead && seatStatus === 'confirmed') {
      const { data: evCnt, error: evCntErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: parentTableCode,
        p_invite_delta: 0,
        p_rsvp_delta: 1,
        p_sponsor_delta: 0,
        p_sponsor_slot: null,
      });
      if (evCntErr) void evCnt;
    }

    // Credit social outbound/inbound lead attribution when `?ref=lf_...` is present
    if (refCode) {
      const { data: attributedRows, error: attrErr } = await adm
        .from('growth_social_leads')
        .update({
          status: 'captured',
          captured_at: new Date().toISOString(),
          captured_lead_id: savedLead.id,
          updated_at: new Date().toISOString(),
        })
        .eq('ref_code', refCode)
        .select('id');
      if (attrErr) {
        void attributedRows;
      }
    }

    // Increment local Poker Club Reverse-Demand counter via atomic RPC
    let demandSignal = null;
    if (city || body.venueSlug) {
      demandSignal = await incrementVenueDemand(adm, {
        venueSlug: body.venueSlug,
        venueName: body.venueName || body.organizationName,
        city,
        state,
      });
    }

    // Non-blocking transactional receipt email / opt-in SMS (5-min cooldown enforced)
    await sendGrowthCaptureReceipt(adm, {
      req,
      leadId: savedLead.id,
      step: 1,
      vertical,
      email: contact.email,
      phoneE164: contact.phoneE164,
      smsOptIn: Boolean(body.smsOptIn),
      contactKey: contact.contactKey,
      tableCode: savedLead.table_code,
      charitySlug: null,
      displayName: cleanDisplayName,
      existingLead,
    }).catch(() => null);

    return res.status(200).json({
      ok: true,
      leadId: savedLead.id,
      tableCode: savedLead.table_code,
      captureToken,
      stepCompleted: savedLead.step_completed,
      inviteCount: savedLead.invite_count || 0,
      seatStatus: savedLead.seat_status || seatStatus,
      assignedTableNumber: savedLead.assigned_table_number ?? assignedTableNumber,
      assignedSeatNumber: savedLead.assigned_seat_number ?? assignedSeatNumber,
      tableTentUrl: `/table-tent/${savedLead.table_code}`,
      tableScanUrl: `/table-scan/${savedLead.table_code}`,
      demandSignal,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
