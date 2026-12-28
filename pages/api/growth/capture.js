/**
 * POST /api/growth/capture
 * ============================================================================
 * 2-Step Progressive Multi-Vertical Lead Capture & Viral Multiplier API
 *
 * Step 1 (`step: 1` or omitted):
 *  - Validates email / phone (including typo suggestions via emailValidation.mjs)
 *  - Enforces Do-Not-Contact suppression check (`growth_suppressions`)
 *  - Atomically upserts `growth_captured_leads` on `(vertical, contact_key)`
 *  - Issues HMAC-sealed progressive `captureToken` (only hash stored in DB)
 *  - Credits outbound/inbound social attribution (`?ref=lf_...` -> `captured`)
 *  - Increments local Poker Club Reverse-Demand counter (`growth_venue_demand`)
 *
 * Step 2 (`step: 2`):
 *  - Verified strictly by `captureToken` hash (zero ID enumeration)
 *  - Enriches role, organization/club name, city/state, player/table counts,
 *    event date & anniversary month, preferred game, and interactive tool preset
 *  - Auto-provisions public `/charity/[slug]` Donor & Table-Sponsor RSVP page
 *    when `vertical === 'charities'` (or `createCharityPage === true`)
 *
 * Invite Action (`action: 'record_invite'`):
 *  - Verified by `captureToken` hash, records viral post-capture table invites
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  ALLOWED_VERTICALS,
  calculateCharityPlan,
  detectEventMonthAndAnniversary,
  generateTableCode,
  slugifyCharityEvent,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const ALLOWED_ROLES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'online_player',
  'table_player',
  'vendor_operator',
  'sponsor',
  'player',
]);

const REF_CODE_RE = /^lf_[a-z0-9_]{4,32}$/i;
const TABLE_CODE_RE = /^[A-Z]{2}-[A-Z0-9]{4,12}$/;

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

async function incrementVenueDemand(adm, { venueSlug, venueName, city, state }) {
  const cleanCity = cleanStr(city, 80);
  const cleanSlug = cleanStr(venueSlug, 120);
  if (!cleanCity && !cleanSlug) return null;

  const venueKey = cleanSlug
    ? `venue:${cleanSlug.toLowerCase()}`
    : `city:${(cleanCity || '').toLowerCase()}:${(cleanStr(state, 32) || 'us').toLowerCase()}`;

  const { data: existing, error: readErr } = await adm
    .from('growth_venue_demand')
    .select('id, player_request_count, claim_alert_ready')
    .eq('venue_key', venueKey)
    .maybeSingle();

  if (readErr) return null;

  if (existing?.id) {
    const nextCount = Number(existing.player_request_count || 0) + 1;
    const { data: updated, error: updErr } = await adm
      .from('growth_venue_demand')
      .update({
        player_request_count: nextCount,
        claim_alert_ready: nextCount >= 5,
        venue_name: cleanStr(venueName, 140) || undefined,
        last_requested_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('player_request_count, claim_alert_ready')
      .maybeSingle();
    if (updErr || !updated) return null;
    return updated;
  }

  const { data: inserted, error: insErr } = await adm
    .from('growth_venue_demand')
    .insert({
      venue_key: venueKey,
      venue_slug: cleanSlug,
      venue_name: cleanStr(venueName, 140),
      city: cleanCity || 'Local Area',
      state: cleanStr(state, 32),
      player_request_count: 1,
      claim_alert_ready: false,
    })
    .select('player_request_count, claim_alert_ready')
    .maybeSingle();

  if (insErr || !inserted) return null;
  return inserted;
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

    // Action: Record viral post-capture table/buddy invites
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
      const nextInvites = Number(existing.invite_count || 0) + added;
      const { data: updated, error: updErr } = await adm
        .from('growth_captured_leads')
        .update({
          invite_count: nextInvites,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .select('id, invite_count, table_code')
        .maybeSingle();
      if (updErr || !updated) {
        return res.status(500).json({ error: 'Could Not Update Invite Count.' });
      }
      return res.status(200).json({
        ok: true,
        inviteCount: updated.invite_count,
        rewardUnlocked: updated.invite_count >= 2,
        tableCode: updated.table_code,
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
        .select('id, vertical, table_code, organization_name, city, state, tool_config')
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

      const mergedConfig =
        body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
          ? { ...(lead.tool_config || {}), ...body.toolConfig }
          : lead.tool_config || {};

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
      if (typeof body.smsOptIn === 'boolean') patch.sms_opt_in = body.smsOptIn;
      if (typeof body.onlineOptIn === 'boolean') patch.online_opt_in = body.onlineOptIn;

      const { data: updated, error: updErr } = await adm
        .from('growth_captured_leads')
        .update(patch)
        .eq('id', lead.id)
        .select('id, vertical, table_code, step_completed, organization_name, city, state')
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
              blind_structure: plan.blindLevels,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingCharity.id)
            .select('slug, table_code')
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
              blind_structure: plan.blindLevels,
            })
            .select('slug, table_code')
            .maybeSingle();
          if (!insCharErr && insChar) charityPage = insChar;
        }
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

    // ── STEP 1: Fast Contact Capture ──
    const vertical = ALLOWED_VERTICALS.includes(body.vertical) ? body.vertical : 'home_games';
    const language = body.language === 'es' ? 'es' : 'en';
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
      .select('id, table_code, step_completed, invite_count')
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
    const parentTableCode = TABLE_CODE_RE.test(String(body.parentTableCode || '').trim())
      ? String(body.parentTableCode).trim()
      : null;

    const city = cleanStr(body.city, 80);
    const state = cleanStr(body.state, 32);

    const rowPayload = {
      capture_token_hash: tokenHash,
      table_code: tableCode,
      vertical,
      role_type: roleType,
      language,
      email: contact.email,
      phone_e164: contact.phoneE164,
      contact_key: contact.contactKey,
      display_name: cleanStr(body.displayName, 120),
      organization_name: cleanStr(body.organizationName, 140),
      city,
      state,
      postal_code: cleanStr(body.postalCode, 20),
      preferred_game: cleanStr(body.preferredGame, 60),
      tool_config:
        body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
          ? body.toolConfig
          : {},
      sms_opt_in: Boolean(body.smsOptIn),
      online_opt_in: Boolean(body.onlineOptIn),
      step_completed: existingLead?.step_completed === 2 ? 2 : 1,
      source_ref_code: refCode,
      parent_table_code: parentTableCode,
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
      .select('id, table_code, vertical, step_completed, invite_count')
      .maybeSingle();

    if (saveErr || !savedLead) {
      return res.status(500).json({ error: 'Failed To Capture Lead.' });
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
        // Non-fatal if ref code was ad-hoc; lead itself is persisted
        void attributedRows;
      }
    }

    // Increment local Poker Club Reverse-Demand counter
    let demandSignal = null;
    if (city || body.venueSlug) {
      demandSignal = await incrementVenueDemand(adm, {
        venueSlug: body.venueSlug,
        venueName: body.venueName || body.organizationName,
        city,
        state,
      });
    }

    return res.status(200).json({
      ok: true,
      leadId: savedLead.id,
      tableCode: savedLead.table_code,
      captureToken,
      stepCompleted: savedLead.step_completed,
      inviteCount: savedLead.invite_count || 0,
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
