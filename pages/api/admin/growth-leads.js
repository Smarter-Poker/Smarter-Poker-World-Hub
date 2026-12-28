/**
 * GET / POST / PATCH /api/admin/growth-leads
 * ============================================================================
 * Multi-Vertical Social Intent & Inbound Growth Lead CRM Admin API
 *
 * Separate from `/api/admin/leads` (which serves paid Meta Lead Ads CRM).
 * Protected by `withAdminSecondFactor` + constant-time `ADMIN_ROUTE_SECRET`
 * or verified `profiles.is_admin = true` Bearer JWT.
 *
 * - GET: returns scored `growth_social_leads`, 60-day anniversary renewal queue,
 *   unclaimed `growth_venue_demand` reverse-demand alerts, captured funnel
 *   rollups (including B2B2C QR table-scan viral child counts), and win-rate
 *   attribution by platform & search query.
 * - POST: batch ingests leads from `/poker-lead-finder` CLI or Admin UI,
 *   enforcing verbatim word-for-word quote verification, Do-Not-Contact
 *   suppression, local `poker_venues` geo-matching, 0-100 Whale scoring,
 *   60-day pre-season anniversary tagging, and Primary-Inbox reply drafting.
 * - PATCH: updates lead status (`found` -> `messaged` -> `captured` -> `converted`),
 *   records admin notes, or adds a 1-click Do-Not-Contact suppression entry.
 */

import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import {
  ALLOWED_LEAD_STATUSES,
  ALLOWED_PLATFORMS,
  ALLOWED_VERTICALS,
  detectEventMonthAndAnniversary,
  draftLeadMessages,
  generateRefCode,
  normalizeHandle,
  sanitizeHttpUrl,
  scoreSocialLead,
  verifyVerbatimQuotes,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god', 'owner']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function verifyAdmin(req, url, anonKey, srKey) {
  if (authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret')) {
    return { ok: true };
  }
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Auth Token Required' };
  }
  const sb = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
  if (uErr || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid Or Expired Token' };
  }
  const adm = createClient(url, srKey, { auth: { persistSession: false } });
  const { data: profile, error: pErr } = await adm
    .from('profiles')
    .select('is_admin, role')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (pErr || !profile || (profile.is_admin !== true && !ADMIN_ROLES.has(profile.role))) {
    return { ok: false, status: 403, error: 'Forbidden - Admin Only' };
  }
  return { ok: true };
}

async function matchLocalVenueByCity(adm, city) {
  const cleanCity = String(city || '').replace(/[%_,()'"\\]/g, '').trim().slice(0, 60);
  if (!cleanCity) return null;
  const { data, error } = await adm
    .from('poker_venues')
    .select('name, slug, city, state')
    .eq('is_active', true)
    .ilike('city', `%${cleanCity}%`)
    .limit(1);
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0];
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET, POST, PATCH');

  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  try {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const srKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !anonKey || !srKey) {
      return res.status(500).json({ error: 'Server Misconfigured (Missing Supabase Env)' });
    }

    const gate = await verifyAdmin(req, url, anonKey, srKey);
    if (!gate.ok) {
      return res.status(gate.status).json({ error: gate.error });
    }

    const adm = createClient(url, srKey, { auth: { persistSession: false } });

    // ── GET: Dashboard Listing & Attribution Analytics ──
    if (req.method === 'GET') {
      const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 150));
      let q = adm
        .from('growth_social_leads')
        .select('*')
        .order('whale_score', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit);

      if (req.query.vertical && ALLOWED_VERTICALS.includes(req.query.vertical)) {
        q = q.eq('vertical', req.query.vertical);
      }
      if (req.query.status && ALLOWED_LEAD_STATUSES.includes(req.query.status)) {
        q = q.eq('status', req.query.status);
      } else if (req.query.includeSuppressed !== '1') {
        q = q.neq('status', 'suppressed');
      }
      if (req.query.platform && ALLOWED_PLATFORMS.includes(req.query.platform)) {
        q = q.eq('platform', req.query.platform);
      }
      if (req.query.language === 'en' || req.query.language === 'es') {
        q = q.eq('language', req.query.language);
      }
      if (req.query.anniversaryOnly === '1') {
        q = q.not('next_anniversary_remind_at', 'is', null);
      }

      const [
        { data: socialLeads, error: slErr },
        { data: capturedLeads, error: clErr },
        { data: venueDemand, error: vdErr },
      ] = await Promise.all([
        q,
        adm
          .from('growth_captured_leads')
          .select('id, table_code, vertical, role_type, language, display_name, organization_name, city, state, step_completed, source_ref_code, parent_table_code, invite_count, created_at')
          .order('created_at', { ascending: false })
          .limit(150),
        adm
          .from('growth_venue_demand')
          .select('venue_key, venue_slug, venue_name, city, state, player_request_count, claim_alert_ready, last_requested_at')
          .order('player_request_count', { ascending: false })
          .limit(30),
      ]);

      if (slErr || clErr || vdErr) {
        return res.status(500).json({
          error: slErr?.message || clErr?.message || vdErr?.message || 'Failed To Load Growth Leads.',
        });
      }

      const leads = Array.isArray(socialLeads) ? socialLeads : [];
      const captured = Array.isArray(capturedLeads) ? capturedLeads : [];
      const demand = Array.isArray(venueDemand) ? venueDemand : [];

      // Win-Rate Attribution by Platform & Vertical
      const byPlatform = {};
      const byVertical = {};
      for (const row of leads) {
        if (!byPlatform[row.platform]) {
          byPlatform[row.platform] = { found: 0, messaged: 0, captured: 0, converted: 0 };
        }
        byPlatform[row.platform].found += 1;
        if (['messaged', 'clicked', 'captured', 'converted'].includes(row.status)) {
          byPlatform[row.platform].messaged += 1;
        }
        if (['captured', 'converted'].includes(row.status)) {
          byPlatform[row.platform].captured += 1;
        }
        if (row.status === 'converted') {
          byPlatform[row.platform].converted += 1;
        }

        if (!byVertical[row.vertical]) {
          byVertical[row.vertical] = { socialFound: 0, socialCaptured: 0, funnelCaptures: 0, qrTableScans: 0 };
        }
        byVertical[row.vertical].socialFound += 1;
        if (['captured', 'converted'].includes(row.status)) {
          byVertical[row.vertical].socialCaptured += 1;
        }
      }

      let qrViralCaptures = 0;
      for (const c of captured) {
        if (!byVertical[c.vertical]) {
          byVertical[c.vertical] = { socialFound: 0, socialCaptured: 0, funnelCaptures: 0, qrTableScans: 0 };
        }
        byVertical[c.vertical].funnelCaptures += 1;
        if (c.parent_table_code) {
          byVertical[c.vertical].qrTableScans += 1;
          qrViralCaptures += 1;
        }
      }

      return res.status(200).json({
        ok: true,
        leads,
        capturedLeads: captured,
        venueDemand: demand,
        analytics: {
          totalSocialLeads: leads.length,
          totalFunnelCaptures: captured.length,
          qrViralCaptures,
          claimAlertsReady: demand.filter((d) => d.claim_alert_ready).length,
          byPlatform,
          byVertical,
        },
        generatedAt: new Date().toISOString(),
      });
    }

    // ── POST: Batch Ingest From /poker-lead-finder CLI Or Admin UI ──
    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const incoming = Array.isArray(body.leads) ? body.leads.slice(0, 100) : [];
      if (incoming.length === 0) {
        return res.status(400).json({ error: 'Provide A Non-Empty `leads` Array (Max 100 Per Batch).' });
      }

      // Preload handle suppressions for incoming normalized handles
      const normHandles = [...new Set(incoming.map((l) => normalizeHandle(l.authorHandle || l.author)))].slice(0, 100);
      const suppressedHandles = new Set();
      if (normHandles.length > 0) {
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('normalized_value')
          .eq('suppression_type', 'handle')
          // in-list: bounded max 100 batch-ingested handles
          .in('normalized_value', normHandles);
        if (!supErr && Array.isArray(supRows)) {
          for (const s of supRows) suppressedHandles.add(s.normalized_value);
        }
      }

      const rejected = [];
      const toUpsert = [];

      for (let idx = 0; idx < incoming.length; idx += 1) {
        const item = incoming[idx] || {};
        const vertical = ALLOWED_VERTICALS.includes(item.vertical) ? item.vertical : 'home_games';
        const platform = ALLOWED_PLATFORMS.includes(item.platform) ? item.platform : 'web';
        const language = item.language === 'es' ? 'es' : 'en';
        const rawText = typeof item.rawText === 'string' ? item.rawText.trim() : typeof item.text === 'string' ? item.text.trim() : '';
        const rawPostUrl = typeof item.postUrl === 'string' ? item.postUrl.trim() : typeof item.url === 'string' ? item.url.trim() : '';
        const postUrl = sanitizeHttpUrl(rawPostUrl, 500);
        const authorUrl = typeof item.authorUrl === 'string' ? sanitizeHttpUrl(item.authorUrl, 300) : null;
        const authorHandle = String(item.authorHandle || item.author || '').trim().slice(0, 120);

        if (!rawText || !postUrl || !authorHandle) {
          rejected.push({ index: idx, reason: 'Missing rawText, valid http(s) postUrl, or authorHandle' });
          continue;
        }

        const normalizedHandle = normalizeHandle(authorHandle);
        if (suppressedHandles.has(normalizedHandle)) {
          rejected.push({ index: idx, authorHandle, reason: 'Suppressed in Do-Not-Contact list' });
          continue;
        }

        const quoteCheck = verifyVerbatimQuotes(rawText, {
          problem: item.problem || item.quoteProblem,
          wish: item.wish || item.quoteWish,
          objection: item.objection || item.quoteObjection,
        });
        if (!quoteCheck.ok) {
          rejected.push({ index: idx, authorHandle, reason: quoteCheck.errors.join('; ') });
          continue;
        }

        const city = typeof item.city === 'string' ? item.city.trim().slice(0, 80) : null;
        const state = typeof item.state === 'string' ? item.state.trim().slice(0, 32) : null;
        const matchedVenue = city ? await matchLocalVenueByCity(adm, city) : null;

        const { whaleScore, leadTier } = scoreSocialLead({
          vertical,
          rawText,
          quoteProblem: quoteCheck.verified.problem,
          quoteWish: quoteCheck.verified.wish,
          matchedVenueSlug: matchedVenue?.slug || null,
        });

        const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(
          rawText,
          Number.isInteger(item.eventMonth) ? item.eventMonth : null
        );

        const refCode = typeof item.refCode === 'string' && /^lf_[a-z0-9_]{4,32}$/i.test(item.refCode)
          ? item.refCode
          : generateRefCode();

        const drafted = draftLeadMessages({
          vertical,
          language,
          quoteProblem: quoteCheck.verified.problem,
          quoteWish: quoteCheck.verified.wish,
          city: city || matchedVenue?.city || '',
          matchedVenueName: matchedVenue?.name || '',
          matchedVenueSlug: matchedVenue?.slug || '',
          refCode,
        });

        toUpsert.push({
          ref_code: refCode,
          vertical,
          language,
          platform,
          source_kind: ['post', 'comment', 'group_post', 'listing', 'review', 'inbound_comment'].includes(item.sourceKind)
            ? item.sourceKind
            : 'post',
          author_handle: authorHandle,
          normalized_handle: normalizedHandle,
          author_url: authorUrl,
          post_url: postUrl,
          raw_text: rawText.slice(0, 5000),
          quote_problem: quoteCheck.verified.problem,
          quote_wish: quoteCheck.verified.wish,
          quote_objection: quoteCheck.verified.objection,
          why_fit: typeof item.whyFit === 'string' ? item.whyFit.trim().slice(0, 300) : null,
          whale_score: whaleScore,
          lead_tier: leadTier,
          city: city || matchedVenue?.city || null,
          state: state || matchedVenue?.state || null,
          matched_venue_slug: matchedVenue?.slug || null,
          matched_venue_name: matchedVenue?.name || null,
          event_month: eventMonth,
          next_anniversary_remind_at: nextAnniversaryRemindAt,
          search_query: typeof item.searchQuery === 'string' ? item.searchQuery.trim().slice(0, 160) : null,
          public_keyword_reply: typeof item.publicKeywordReply === 'string' && item.publicKeywordReply.trim()
            ? item.publicKeywordReply.trim().slice(0, 600)
            : drafted.publicKeywordReply,
          outreach_message: typeof item.outreachMessage === 'string' && item.outreachMessage.trim()
            ? item.outreachMessage.trim().slice(0, 1000)
            : drafted.outreachMessage,
          prebuilt_asset_path: drafted.prebuiltAssetPath,
          updated_at: new Date().toISOString(),
        });
      }

      let saved = [];
      if (toUpsert.length > 0) {
        const { data: upsertedRows, error: upErr } = await adm
          .from('growth_social_leads')
          .upsert(toUpsert, { onConflict: 'platform,normalized_handle,post_url' })
          .select('id, ref_code, vertical, platform, author_handle, whale_score, lead_tier, prebuilt_asset_path');
        if (upErr || !upsertedRows) {
          return res.status(500).json({ error: upErr?.message || 'Failed To Save Social Leads.' });
        }
        saved = upsertedRows;
      }

      return res.status(200).json({
        ok: true,
        ingestedCount: saved.length,
        rejectedCount: rejected.length,
        saved,
        rejected,
      });
    }

    // ── PATCH: Update Status, Notes, Or Add Do-Not-Contact Suppression ──
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    if (body.action === 'suppress') {
      const sType = ['email', 'phone', 'handle'].includes(body.suppressionType)
        ? body.suppressionType
        : 'handle';
      const rawVal = String(body.value || '').trim();
      const normVal = sType === 'handle' ? normalizeHandle(rawVal) : rawVal.toLowerCase();
      if (!normVal) {
        return res.status(400).json({ error: 'Suppression Value Is Required.' });
      }

      const { data: supRow, error: supErr } = await adm
        .from('growth_suppressions')
        .upsert(
          {
            suppression_type: sType,
            normalized_value: normVal,
            reason: typeof body.reason === 'string' ? body.reason.trim().slice(0, 120) : 'manual_dnc',
          },
          { onConflict: 'suppression_type,normalized_value' }
        )
        .select('id, suppression_type, normalized_value')
        .maybeSingle();

      if (supErr || !supRow) {
        return res.status(500).json({ error: 'Failed To Save Suppression.' });
      }

      if (sType === 'handle') {
        const { data: marked, error: markErr } = await adm
          .from('growth_social_leads')
          .update({ status: 'suppressed', updated_at: new Date().toISOString() })
          .eq('normalized_handle', normVal)
          .select('id');
        if (markErr) void marked;
      }

      return res.status(200).json({ ok: true, suppression: supRow });
    }

    const leadId = String(body.id || '').trim();
    if (!UUID_RE.test(leadId)) {
      return res.status(400).json({ error: 'Valid Lead UUID Is Required.' });
    }

    const patch = { updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!ALLOWED_LEAD_STATUSES.includes(body.status)) {
        return res.status(400).json({ error: 'Invalid Lead Status.' });
      }
      patch.status = body.status;
      if (body.status === 'messaged') patch.messaged_at = new Date().toISOString();
      if (body.status === 'captured') patch.captured_at = new Date().toISOString();
      if (body.status === 'converted') patch.converted_at = new Date().toISOString();
    }
    if (body.adminNotes !== undefined) {
      patch.admin_notes = String(body.adminNotes ?? '').slice(0, 2000);
    }

    const { data: updated, error: updErr } = await adm
      .from('growth_social_leads')
      .update(patch)
      .eq('id', leadId)
      .select('*')
      .maybeSingle();

    if (updErr) {
      return res.status(500).json({ error: updErr.message || 'Update Failed.' });
    }
    if (!updated) {
      return res.status(404).json({ error: 'Lead Not Found.' });
    }

    return res.status(200).json({ ok: true, lead: updated });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}

export default withAdminSecondFactor(handler);
