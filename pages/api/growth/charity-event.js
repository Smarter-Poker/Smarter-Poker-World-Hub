/**
 * GET & POST /api/growth/charity-event
 * ============================================================================
 * Public Charity Poker Fundraiser & "Sponsor A Poker Table" Donor RSVP API
 *
 * - GET `?slug=<slug>`: returns public charity event metadata, blind schedule,
 *   `prize_mode` (`cash_split` | `prize_in_kind`), `sponsor_slots`, live RSVP
 *   and sponsor counts, and co-brand partner info.
 * - POST: captures a Donor Player RSVP or Table-Sponsor Pledge (`action: 'pledge_sponsor'`
 *   with `businessName`, `contactName`, `email` or `phone`, `tableNumber`) into
 *   `growth_captured_leads`, and atomically increments `growth_charity_events`
 *   via `fn_growth_increment_event_counters`.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  assignAndBalanceMultiTableSeats,
  buildPoweredByOrganizerUrl,
  evaluateCaptureBotSignals,
  generateTableCode,
  normalizeGrowthLang,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const SLUG_RE = /^[a-z0-9-]{3,80}$/;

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
      const slug = String(req.query.slug || '').trim().toLowerCase();
      if (!SLUG_RE.test(slug)) {
        return res.status(400).json({ error: 'Invalid Charity Event Slug.' });
      }
      const { data: ev, error: evErr } = await adm
        .from('growth_charity_events')
        .select(
          'slug, table_code, organization_name, event_title, city, state, event_date, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, online_warmup_enabled, prize_mode, sponsor_slots, blind_structure, rsvp_player_count, sponsor_pledge_count, is_public'
        )
        .eq('slug', slug)
        .eq('is_public', true)
        .maybeSingle();

      if (evErr) {
        return res.status(500).json({ error: 'Failed To Load Charity Event.' });
      }
      if (!ev) {
        return res.status(404).json({ error: 'Charity Event Not Found.' });
      }
      return res.status(200).json({
        ok: true,
        event: ev,
        poweredByUrl: buildPoweredByOrganizerUrl({
          surface: 'charity_page',
          vertical: 'charities',
          code: ev.table_code,
        }),
      });
    }

    // POST: Donor Player RSVP or Table-Sponsor Pledge
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const slug = String(body.slug || '').trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      return res.status(400).json({ error: 'Invalid Charity Event Slug.' });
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
        // in-list: bounded max 2 normalized email/phone values on charity RSVP
        .in('normalized_value', supValues)
        .limit(1);
      if (supErr) {
        return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
      }
      if (Array.isArray(supHit) && supHit.length > 0) {
        return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
      }
    }

    const { data: ev, error: evErr } = await adm
      .from('growth_charity_events')
      .select('id, slug, table_code, organization_name, event_title, city, state, rsvp_player_count, sponsor_pledge_count, online_warmup_enabled, prize_mode, sponsor_slots')
      .eq('slug', slug)
      .eq('is_public', true)
      .maybeSingle();

    if (evErr || !ev) {
      return res.status(404).json({ error: 'Charity Event Not Found.' });
    }

    const isSponsor = body.action === 'pledge_sponsor' || body.pledgeType === 'table_sponsor';
    const businessName = cleanStr(body.businessName || body.companyName, 140);
    if (body.action === 'pledge_sponsor' && !businessName) {
      return res.status(400).json({ error: 'Business Name Is Required For Table Sponsorship.' });
    }

    const contactName = cleanStr(body.contactName || body.displayName, 120);
    const tableNumber = cleanInt(body.tableNumber, 1, 500) || 1;
    const vertical = 'charities';
    const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(contact.contactKey, vertical);

    const { data: existingLead, error: exErr } = await adm
      .from('growth_captured_leads')
      .select('id, table_code')
      .eq('vertical', vertical)
      .eq('contact_key', contact.contactKey)
      .maybeSingle();
    if (exErr) {
      return res.status(500).json({ error: 'Unable To Check Existing Registration.' });
    }

    let assignedTableNumber = isSponsor ? tableNumber : null;
    let assignedSeatNumber = null;
    if (!isSponsor) {
      const { data: peers, error: peersErr } = await adm
        .from('growth_captured_leads')
        .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
        .eq('parent_table_code', ev.table_code)
        .eq('seat_status', 'confirmed')
        .neq('role_type', 'sponsor')
        .order('created_at', { ascending: true })
        .limit(500);

      let running = [];
      for (const peer of !peersErr && Array.isArray(peers) ? peers : []) {
        if (existingLead?.id && peer.id === existingLead.id) continue;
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
            maxPerTable: 9,
          }).assignments;
        }
      }
      const drawn = assignAndBalanceMultiTableSeats({
        existingAssignments: running,
        newPlayer: {
          playerKey: contact.contactKey.toLowerCase(),
          displayName: contactName || 'Player',
        },
        maxPerTable: 9,
      });
      assignedTableNumber = drawn.newlySeated?.tableNumber ?? 1;
      assignedSeatNumber = drawn.newlySeated?.seatNumber ?? 1;
    }

    const { data: savedLead, error: leadErr } = await adm
      .from('growth_captured_leads')
      .upsert(
        {
          capture_token_hash: tokenHash,
          table_code: existingLead?.table_code || generateTableCode('charities'),
          vertical,
          role_type: isSponsor ? 'sponsor' : 'table_player',
          language: normalizeGrowthLang(body.language),
          email: contact.email,
          phone_e164: contact.phoneE164,
          contact_key: contact.contactKey,
          display_name: contactName,
          organization_name: businessName || ev.organization_name,
          city: ev.city,
          state: ev.state,
          sms_opt_in: Boolean(body.smsOptIn),
          online_opt_in: Boolean(body.onlineOptIn),
          step_completed: 2,
          parent_table_code: ev.table_code,
          seat_status: 'confirmed',
          assigned_table_number: assignedTableNumber,
          assigned_seat_number: assignedSeatNumber,
          landing_path: `/charity/${ev.slug}`,
          tool_config: {
            charitySlug: ev.slug,
            pledgeType: isSponsor ? 'table_sponsor' : 'player_rsvp',
            ...(isSponsor ? { tableNumber, businessName: businessName || contactName || 'Local Sponsor' } : {}),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'vertical,contact_key' }
      )
      .select('id, assigned_table_number, assigned_seat_number')
      .maybeSingle();

    if (leadErr || !savedLead) {
      return res.status(500).json({ error: 'Failed To Record Registration.' });
    }

    const sponsorSlot = isSponsor
      ? {
          tableNumber,
          businessName: businessName || contactName || 'Local Sponsor',
          pledgedAt: new Date().toISOString(),
        }
      : null;

    const { data: counterRes, error: rpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
      p_table_code: ev.table_code,
      p_invite_delta: 0,
      p_rsvp_delta: isSponsor ? 0 : 1,
      p_sponsor_delta: isSponsor ? 1 : 0,
      p_sponsor_slot: sponsorSlot,
    });

    if (rpcErr || !counterRes || counterRes.ok !== true) {
      return res.status(500).json({ error: 'Registered Lead But Could Not Refresh Event Counter.' });
    }

    return res.status(200).json({
      ok: true,
      pledgeType: isSponsor ? 'table_sponsor' : 'player_rsvp',
      captureToken,
      assignedTableNumber: savedLead.assigned_table_number ?? assignedTableNumber,
      assignedSeatNumber: savedLead.assigned_seat_number ?? assignedSeatNumber,
      rsvpPlayerCount: counterRes.rsvp_player_count,
      sponsorPledgeCount: counterRes.sponsor_pledge_count,
      sponsorSlot,
      poweredByUrl: buildPoweredByOrganizerUrl({
        surface: 'charity_page',
        vertical: 'charities',
        code: ev.table_code,
      }),
      onlineWarmupUrl: ev.online_warmup_enabled ? `/start/play-online?ref=lf_charity_${ev.table_code}` : null,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
