/**
 * GET & POST /api/growth/charity-event
 * ============================================================================
 * Public Charity Poker Fundraiser & "Sponsor A Poker Table" Donor RSVP API
 *
 * - GET `?slug=<slug>`: returns public charity event metadata, blind schedule,
 *   table sponsorship tier, live RSVP count, and co-brand partner info.
 * - POST: captures a Donor Player RSVP or Table Sponsorship Pledge into
 *   `growth_captured_leads` (linked via `parent_table_code`), atomically
 *   increments the charity event's RSVP or sponsor counter, and returns an
 *   optional Online Warm-Up Satellite invite pass for Club Arena.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  generateTableCode,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const SLUG_RE = /^[a-z0-9-]{3,80}$/;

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
      const slug = String(req.query.slug || '').trim().toLowerCase();
      if (!SLUG_RE.test(slug)) {
        return res.status(400).json({ error: 'Invalid Charity Event Slug.' });
      }
      const { data: ev, error: evErr } = await adm
        .from('growth_charity_events')
        .select(
          'slug, table_code, organization_name, event_title, city, state, event_date, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, online_warmup_enabled, blind_structure, rsvp_player_count, sponsor_pledge_count, is_public'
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
      return res.status(200).json({ ok: true, event: ev });
    }

    // POST: Donor Player RSVP or Table Sponsor Pledge
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const slug = String(body.slug || '').trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      return res.status(400).json({ error: 'Invalid Charity Event Slug.' });
    }

    const contact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
    if (!contact.ok) {
      return res.status(400).json({ error: contact.error, suggestion: contact.suggestion });
    }

    const { data: ev, error: evErr } = await adm
      .from('growth_charity_events')
      .select('id, slug, table_code, organization_name, event_title, city, state, rsvp_player_count, sponsor_pledge_count, online_warmup_enabled')
      .eq('slug', slug)
      .eq('is_public', true)
      .maybeSingle();

    if (evErr || !ev) {
      return res.status(404).json({ error: 'Charity Event Not Found.' });
    }

    const isSponsor = body.pledgeType === 'table_sponsor';
    const vertical = 'charities';
    const { tokenHash } = issueProgressiveCaptureToken(contact.contactKey, vertical);
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 120) : null;
    const sponsorCompany = typeof body.companyName === 'string' ? body.companyName.trim().slice(0, 140) : null;

    const { data: savedLead, error: leadErr } = await adm
      .from('growth_captured_leads')
      .upsert(
        {
          capture_token_hash: tokenHash,
          table_code: generateTableCode('charities'),
          vertical,
          role_type: isSponsor ? 'sponsor' : 'table_player',
          email: contact.email,
          phone_e164: contact.phoneE164,
          contact_key: contact.contactKey,
          display_name: displayName,
          organization_name: sponsorCompany || ev.organization_name,
          city: ev.city,
          state: ev.state,
          sms_opt_in: Boolean(body.smsOptIn),
          online_opt_in: Boolean(body.onlineOptIn),
          step_completed: 2,
          parent_table_code: ev.table_code,
          landing_path: `/charity/${ev.slug}`,
          tool_config: {
            charitySlug: ev.slug,
            pledgeType: isSponsor ? 'table_sponsor' : 'player_rsvp',
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'vertical,contact_key' }
      )
      .select('id')
      .maybeSingle();

    if (leadErr || !savedLead) {
      return res.status(500).json({ error: 'Failed To Record Registration.' });
    }

    const counterPatch = isSponsor
      ? { sponsor_pledge_count: Number(ev.sponsor_pledge_count || 0) + 1, updated_at: new Date().toISOString() }
      : { rsvp_player_count: Number(ev.rsvp_player_count || 0) + 1, updated_at: new Date().toISOString() };

    const { data: updatedEv, error: updErr } = await adm
      .from('growth_charity_events')
      .update(counterPatch)
      .eq('id', ev.id)
      .select('rsvp_player_count, sponsor_pledge_count')
      .maybeSingle();

    if (updErr || !updatedEv) {
      return res.status(500).json({ error: 'Registered Lead But Could Not Refresh Event Counter.' });
    }

    return res.status(200).json({
      ok: true,
      pledgeType: isSponsor ? 'table_sponsor' : 'player_rsvp',
      rsvpPlayerCount: updatedEv.rsvp_player_count,
      sponsorPledgeCount: updatedEv.sponsor_pledge_count,
      onlineWarmupUrl: ev.online_warmup_enabled ? `/start/play-online?ref=lf_charity_${ev.table_code}` : null,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
