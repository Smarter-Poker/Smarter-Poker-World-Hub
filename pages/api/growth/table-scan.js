/**
 * GET & POST /api/growth/table-scan
 * ============================================================================
 * Viral B2B2C Table QR Scan Capture Endpoint
 *
 * Powers both:
 *  - Live TV/Projector Tournament Clock QR scans
 *  - Printable Physical QR Table-Tent scans (`/table-tent/[code]` -> `/table-scan/[code]`)
 *
 * Every player at a home game, charity fundraiser, casino-rental night, or club
 * who scans the table QR code sees the live game structure and opts into seat/blind
 * alerts + optional local & online freeroll alerts, turning 1 organizer lead
 * into 15-150 captured player leads automatically.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  calculateHomeGamePlan,
  generateTableCode,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;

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

      const { data: charity, error: charErr } = await adm
        .from('growth_charity_events')
        .select('slug, table_code, organization_name, event_title, city, state, cobrand_vendor_name, blind_structure, rsvp_player_count')
        .eq('table_code', code)
        .maybeSingle();

      if (!charErr && charity) {
        return res.status(200).json({
          ok: true,
          table: {
            tableCode: charity.table_code,
            title: charity.event_title,
            hostName: charity.organization_name,
            cobrandVendorName: charity.cobrand_vendor_name || null,
            city: charity.city,
            state: charity.state,
            vertical: 'charities',
            charitySlug: charity.slug,
            checkedInPlayers: charity.rsvp_player_count || 0,
            blindLevels: Array.isArray(charity.blind_structure) && charity.blind_structure.length > 0
              ? charity.blind_structure
              : calculateHomeGamePlan({ players: 54, buyIn: 100 }).blindLevels,
          },
        });
      }

      const { data: hostLead, error: hostErr } = await adm
        .from('growth_captured_leads')
        .select('table_code, vertical, display_name, organization_name, city, state, preferred_game, tool_config')
        .eq('table_code', code)
        .maybeSingle();

      const { count: scannedCount, error: cntErr } = await adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', code);

      const defaultPlan = calculateHomeGamePlan({ players: 9, buyIn: 40 });

      if (!hostErr && hostLead) {
        const cfg = hostLead.tool_config || {};
        return res.status(200).json({
          ok: true,
          table: {
            tableCode: hostLead.table_code,
            title: hostLead.organization_name || (hostLead.display_name ? `${hostLead.display_name}'s Poker Table` : 'Verified Live Poker Table'),
            hostName: hostLead.display_name || hostLead.organization_name || 'Verified Host',
            cobrandVendorName: cfg.cobrandVendorName || null,
            city: hostLead.city || null,
            state: hostLead.state || null,
            vertical: hostLead.vertical,
            preferredGame: hostLead.preferred_game || 'NLH',
            checkedInPlayers: cntErr ? 0 : Number(scannedCount || 0),
            blindLevels: Array.isArray(cfg.blindLevels) && cfg.blindLevels.length > 0
              ? cfg.blindLevels
              : defaultPlan.blindLevels,
          },
        });
      }

      // Ad-hoc live clock code fallback so physical/TV QR scans never 404 mid-game
      return res.status(200).json({
        ok: true,
        table: {
          tableCode: code,
          title: 'Live Tournament Clock And Seat Check-In',
          hostName: 'Smarter.Poker Live Table',
          cobrandVendorName: null,
          city: null,
          state: null,
          vertical: code.startsWith('CH-') ? 'charities' : code.startsWith('PC-') ? 'poker_clubs' : 'home_games',
          preferredGame: 'NLH / PLO',
          checkedInPlayers: cntErr ? 0 : Number(scannedCount || 0),
          blindLevels: defaultPlan.blindLevels,
        },
      });
    }

    // POST: Player check-in from QR scan
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const code = String(body.tableCode || '').trim().toUpperCase();
    if (!CODE_RE.test(code)) {
      return res.status(400).json({ error: 'Invalid Table Code.' });
    }

    const contact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
    if (!contact.ok) {
      return res.status(400).json({ error: contact.error, suggestion: contact.suggestion });
    }

    const onlineOptIn = body.onlineOptIn !== false;
    const vertical = onlineOptIn ? 'online_players' : 'home_games';
    const { tokenHash } = issueProgressiveCaptureToken(contact.contactKey, vertical);

    const { data: saved, error: saveErr } = await adm
      .from('growth_captured_leads')
      .upsert(
        {
          capture_token_hash: tokenHash,
          table_code: generateTableCode(vertical),
          vertical,
          role_type: 'table_player',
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
          landing_path: `/table-scan/${code}`,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'vertical,contact_key' }
      )
      .select('id, table_code')
      .maybeSingle();

    if (saveErr || !saved) {
      return res.status(500).json({ error: 'Failed To Complete Table Check-In.' });
    }

    return res.status(200).json({
      ok: true,
      checkedIn: true,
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
