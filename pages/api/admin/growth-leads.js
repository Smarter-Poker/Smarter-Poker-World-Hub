/**
 * GET / POST / PATCH /api/admin/growth-leads
 * ============================================================================
 * Multi-Vertical Social Intent & Inbound Growth Lead CRM Admin API (Phase 2)
 *
 * Separate from `/api/admin/leads` (which serves paid Meta Lead Ads CRM).
 * Protected by `withAdminSecondFactor` + constant-time `ADMIN_ROUTE_SECRET`
 * or verified `profiles.is_admin = true` Bearer JWT.
 *
 * - GET:
 *    * `?export=lookalike_csv&vertical=...`: returns `text/csv` with SHA-256
 *      hashed (`email_sha256,phone_sha256,city_sha256,state_sha256,vertical,role_type,step_completed`)
 *      rows for 1% Lookalike audience seeding with zero plaintext PII leakage.
 *    * Default JSON: returns scored `growth_social_leads`, 60-day anniversary
 *      renewal queue, `growth_venue_demand`, `webhookHealth` (booleans only),
 *      `cohortTelemetry` (including viral K-factor & converted user counts),
 *      `orphanedVenues` (unclaimed/stale `poker_venues` joined with `growth_venue_demand`
 *      ranked by `player_request_count`), and platform/vertical win-rate rollups.
 * - POST: batch ingests leads from `/poker-lead-finder` CLI or Admin UI
 *   (EN/ES/PT + Google Play/App Store/Social), enforcing verbatim quote checks.
 * - PATCH: updates lead status, admin notes, or adds a 1-click DNC suppression.
 */

import crypto from 'node:crypto';
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { resendApiKey } from '../../../src/lib/email/resendAccount.mjs';
import {
  ALLOWED_LANGUAGES,
  ALLOWED_LEAD_STATUSES,
  ALLOWED_PLATFORMS,
  ALLOWED_VERTICALS,
  detectEventMonthAndAnniversary,
  draftLeadMessages,
  generateRefCode,
  normalizeGrowthLang,
  normalizeHandle,
  sanitizeHttpUrl,
  scoreSocialLead,
  verifyVerbatimQuotes,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god', 'owner']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST_ROLES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'vendor_operator',
  'campus_organizer',
  'bar_league_director',
  'bar_owner',
]);

const VERTICAL_INGEST_ALIASES = Object.freeze({
  home_game: 'home_games',
  'home-game': 'home_games',
  poker_club: 'poker_clubs',
  'poker-club': 'poker_clubs',
  charity: 'charities',
  'charity-poker': 'charities',
  charity_poker: 'charities',
  online_player: 'online_players',
  'play-online': 'online_players',
  casino_vendor: 'casino_vendors',
  'casino-vendor': 'casino_vendors',
  'campus-league': 'college_corporate',
  campus_league: 'college_corporate',
  bar_league: 'bar_leagues',
  'bar-league': 'bar_leagues',
  'bar-leagues': 'bar_leagues',
  pub_leagues: 'bar_leagues',
});

function resolveValidVertical(rawVertical) {
  if (rawVertical === undefined || rawVertical === null || String(rawVertical).trim() === '') {
    return { ok: true, vertical: 'home_games' };
  }
  const norm = String(rawVertical).trim().toLowerCase();
  const mapped = VERTICAL_INGEST_ALIASES[norm] || norm;
  if (ALLOWED_VERTICALS.includes(mapped)) {
    return { ok: true, vertical: mapped };
  }
  return {
    ok: false,
    vertical: null,
    error: `Invalid Vertical "${norm}". Allowed Verticals: ${ALLOWED_VERTICALS.join(', ')}`,
  };
}

function sha256HexOrEmpty(normalized) {
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function hashEmailLookalike(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return '';
  return sha256HexOrEmpty(clean);
}

function hashPhoneLookalike(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return sha256HexOrEmpty(digits);
}

function hashGeoTokenLookalike(raw) {
  const clean = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  return sha256HexOrEmpty(clean);
}

function csvSafeEnum(raw, fallback = 'unknown') {
  const clean = String(raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || fallback;
}

function buildWebhookHealth(env = process.env) {
  return {
    metaSecretConfigured: Boolean(
      String(env.META_SOCIAL_DM_APP_SECRET || env.META_LEADS_APP_SECRET || '').trim()
    ),
    metaVerifyTokenConfigured: Boolean(
      String(env.META_SOCIAL_DM_VERIFY_TOKEN || env.META_LEADS_VERIFY_TOKEN || '').trim()
    ),
    metaAccessTokenConfigured: Boolean(
      String(env.META_SOCIAL_PAGE_ACCESS_TOKEN || '').trim()
    ),
    twilioInboundConfigured: Boolean(
      String(env.TWILIO_AUTH_TOKEN || '').trim() && String(env.TWILIO_PHONE_NUMBER || '').trim()
    ),
    resendConfigured: Boolean(resendApiKey(env)),
  };
}

function daysSinceIso(isoStr, nowMs = Date.now()) {
  if (!isoStr) return null;
  const ts = Date.parse(isoStr);
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, Math.floor((nowMs - ts) / 86400000));
}

function buildOrphanedVenues(venueRows, demandRows) {
  const demandBySlug = new Map();
  const demandByCityState = new Map();

  for (const d of demandRows) {
    const reqCount = Number(d.player_request_count || 0);
    if (d.venue_slug) {
      const slugKey = String(d.venue_slug).trim().toLowerCase();
      const prev = demandBySlug.get(slugKey);
      if (!prev || reqCount > Number(prev.player_request_count || 0)) {
        demandBySlug.set(slugKey, d);
      }
    }
    const cityKey = `${String(d.city || '').trim().toLowerCase()}|${String(d.state || '').trim().toLowerCase()}`;
    if (cityKey !== '|') {
      const prevCity = demandByCityState.get(cityKey);
      if (!prevCity || reqCount > Number(prevCity.player_request_count || 0)) {
        demandByCityState.set(cityKey, d);
      }
    }
  }

  const matchedSlugs = new Set();
  const merged = [];

  for (const v of venueRows) {
    const slugKey = String(v.slug || '').trim().toLowerCase();
    const cityKey = `${String(v.city || '').trim().toLowerCase()}|${String(v.state || '').trim().toLowerCase()}`;
    const demandMatch = (slugKey && demandBySlug.get(slugKey)) || demandByCityState.get(cityKey) || null;
    if (slugKey && demandBySlug.has(slugKey)) matchedSlugs.add(slugKey);

    const staleDays =
      demandMatch?.stale_days ??
      daysSinceIso(v.last_verified_at || v.last_scraped_at);
    const isUnclaimed = v.is_claimed !== true;
    const isStale = staleDays === null || staleDays >= 30;
    if (!isUnclaimed && !isStale && !demandMatch) continue;

    const playerRequestCount = Number(demandMatch?.player_request_count || 0);
    const orphanReason =
      demandMatch?.orphan_reason ||
      (isUnclaimed && isStale
        ? 'unclaimed_and_stale_schedule'
        : isUnclaimed
          ? 'unclaimed_directory_room'
          : 'stale_schedule');

    merged.push({
      venueId: v.id,
      slug: v.slug || demandMatch?.venue_slug || null,
      name: v.name || demandMatch?.venue_name || 'Local Poker Room',
      city: v.city || demandMatch?.city || null,
      state: v.state || demandMatch?.state || null,
      venueType: v.venue_type || null,
      isClaimed: Boolean(v.is_claimed),
      commanderEnabled: Boolean(v.commander_enabled),
      staleDays,
      orphanReason,
      playerRequestCount,
      claimAlertReady: Boolean(demandMatch?.claim_alert_ready || playerRequestCount >= 3),
      lastRequestedAt: demandMatch?.last_requested_at || null,
    });
  }

  for (const d of demandRows) {
    const slugKey = String(d.venue_slug || '').trim().toLowerCase();
    if (slugKey && matchedSlugs.has(slugKey)) continue;
    if (merged.some((m) => m.slug && slugKey && String(m.slug).toLowerCase() === slugKey)) continue;
    const reqCount = Number(d.player_request_count || 0);
    merged.push({
      venueId: null,
      slug: d.venue_slug || null,
      name: d.venue_name || `${d.city || 'Local'} Requested Poker Room`,
      city: d.city || null,
      state: d.state || null,
      venueType: null,
      isClaimed: false,
      commanderEnabled: false,
      staleDays: d.stale_days ?? null,
      orphanReason: d.orphan_reason || 'player_reverse_demand_unclaimed',
      playerRequestCount: reqCount,
      claimAlertReady: Boolean(d.claim_alert_ready || reqCount >= 3),
      lastRequestedAt: d.last_requested_at || null,
    });
  }

  merged.sort((a, b) => {
    if (b.playerRequestCount !== a.playerRequestCount) {
      return b.playerRequestCount - a.playerRequestCount;
    }
    return (b.staleDays ?? 0) - (a.staleDays ?? 0);
  });

  return merged.slice(0, 60);
}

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

    // ── GET: Lookalike Hashed CSV Export OR Dashboard Listing & Cohort Telemetry ──
    if (req.method === 'GET') {
      if (req.query.export === 'lookalike_csv') {
        let csvQuery = adm
          .from('growth_captured_leads')
          .select('email, phone_e164, city, state, vertical, role_type, step_completed')
          .order('created_at', { ascending: false })
          .limit(5000);

        const requestedCsvVertical = req.query.vertical
          ? resolveValidVertical(req.query.vertical)
          : { ok: false, vertical: null };
        if (requestedCsvVertical.ok && req.query.vertical) {
          csvQuery = csvQuery.eq('vertical', requestedCsvVertical.vertical);
        }

        const { data: rows, error: csvErr } = await csvQuery;
        if (csvErr) {
          return res.status(500).json({ error: 'Failed To Export Lookalike Audience CSV.' });
        }

        const csvLines = [
          'email_sha256,phone_sha256,city_sha256,state_sha256,vertical,role_type,step_completed',
        ];
        for (const r of rows || []) {
          const eHash = hashEmailLookalike(r.email);
          const pHash = hashPhoneLookalike(r.phone_e164);
          if (!eHash && !pHash) continue;
          const cHash = hashGeoTokenLookalike(r.city);
          const sHash = hashGeoTokenLookalike(r.state);
          const vert = csvSafeEnum(r.vertical, 'home_games');
          const role = csvSafeEnum(r.role_type, 'player');
          const step = Number(r.step_completed) === 2 ? '2' : '1';
          csvLines.push(`${eHash},${pHash},${cHash},${sHash},${vert},${role},${step}`);
        }

        const vertSuffix =
          req.query.vertical && resolveValidVertical(req.query.vertical).ok
            ? `-${resolveValidVertical(req.query.vertical).vertical}`
            : '';
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="smarter-poker-lookalike-seed${vertSuffix}.csv"`
        );
        return res.status(200).send(`${csvLines.join('\n')}\n`);
      }

      const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 150));
      let q = adm
        .from('growth_social_leads')
        .select('*')
        .order('whale_score', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit);

      if (req.query.vertical) {
        const resolvedFilterVert = resolveValidVertical(req.query.vertical);
        if (resolvedFilterVert.ok) {
          q = q.eq('vertical', resolvedFilterVert.vertical);
        }
      }
      if (req.query.status && ALLOWED_LEAD_STATUSES.includes(req.query.status)) {
        q = q.eq('status', req.query.status);
      } else if (req.query.includeSuppressed !== '1') {
        q = q.neq('status', 'suppressed');
      }
      if (req.query.platform && ALLOWED_PLATFORMS.includes(req.query.platform)) {
        q = q.eq('platform', req.query.platform);
      }
      if (req.query.language && ALLOWED_LANGUAGES.includes(req.query.language)) {
        q = q.eq('language', req.query.language);
      }
      if (req.query.anniversaryOnly === '1') {
        q = q.not('next_anniversary_remind_at', 'is', null);
      }

      const venuesPromise = Promise.resolve(
        adm
          .from('poker_venues')
          .select('id, name, slug, city, state, is_claimed, commander_enabled, last_scraped_at, last_verified_at, venue_type')
          .eq('is_active', true)
          .or('is_claimed.is.null,is_claimed.eq.false')
          .limit(60)
      ).catch(() => ({ data: [], error: null }));

      const [
        { data: socialLeads, error: slErr },
        { data: capturedLeads, error: clErr },
        { data: venueDemand, error: vdErr },
        venuesRes,
      ] = await Promise.all([
        q,
        adm
          .from('growth_captured_leads')
          .select('id, table_code, vertical, role_type, language, display_name, organization_name, city, state, step_completed, source_ref_code, parent_table_code, invite_count, converted_user_id, seat_status, dealer_referral_code, recurrence_rule, max_seats, created_at')
          .order('created_at', { ascending: false })
          .limit(200),
        adm
          .from('growth_venue_demand')
          .select('venue_key, venue_slug, venue_name, city, state, player_request_count, claim_alert_ready, stale_days, orphan_reason, last_requested_at')
          .order('player_request_count', { ascending: false })
          .limit(60),
        venuesPromise,
      ]);

      if (slErr || clErr || vdErr) {
        return res.status(500).json({
          error: slErr?.message || clErr?.message || vdErr?.message || 'Failed To Load Growth Leads.',
        });
      }

      const leads = Array.isArray(socialLeads) ? socialLeads : [];
      const captured = Array.isArray(capturedLeads) ? capturedLeads : [];
      const demand = Array.isArray(venueDemand) ? venueDemand : [];
      const rawVenues = !venuesRes?.error && Array.isArray(venuesRes?.data) ? venuesRes.data : [];

      const byPlatform = {};
      const byVertical = {};
      const cohortByVertical = {};

      const ensureVertBucket = (vert) => {
        if (!byVertical[vert]) {
          byVertical[vert] = { socialFound: 0, socialCaptured: 0, funnelCaptures: 0, qrTableScans: 0 };
        }
        if (!cohortByVertical[vert]) {
          cohortByVertical[vert] = {
            socialFound: 0,
            socialMessaged: 0,
            socialClicked: 0,
            socialCaptured: 0,
            socialConverted: 0,
            capturedStep1: 0,
            capturedStep2: 0,
            totalTableScans: 0,
            hostCount: 0,
            convertedUsersCount: 0,
          };
        }
      };

      for (const v of ALLOWED_VERTICALS) {
        ensureVertBucket(v);
      }

      let socialMessaged = 0;
      let socialClicked = 0;
      let socialCaptured = 0;
      let socialConverted = 0;

      for (const row of leads) {
        if (!byPlatform[row.platform]) {
          byPlatform[row.platform] = { found: 0, messaged: 0, captured: 0, converted: 0 };
        }
        ensureVertBucket(row.vertical);

        byPlatform[row.platform].found += 1;
        byVertical[row.vertical].socialFound += 1;
        cohortByVertical[row.vertical].socialFound += 1;

        if (['messaged', 'clicked', 'captured', 'converted'].includes(row.status) || row.messaged_at) {
          byPlatform[row.platform].messaged += 1;
          socialMessaged += 1;
          cohortByVertical[row.vertical].socialMessaged += 1;
        }
        if (['clicked', 'captured', 'converted'].includes(row.status) || row.clicked_at) {
          socialClicked += 1;
          cohortByVertical[row.vertical].socialClicked += 1;
        }
        if (['captured', 'converted'].includes(row.status)) {
          byPlatform[row.platform].captured += 1;
          byVertical[row.vertical].socialCaptured += 1;
          socialCaptured += 1;
          cohortByVertical[row.vertical].socialCaptured += 1;
        }
        if (row.status === 'converted') {
          byPlatform[row.platform].converted += 1;
          socialConverted += 1;
          cohortByVertical[row.vertical].socialConverted += 1;
        }
      }

      let qrViralCaptures = 0;
      let capturedStep1 = 0;
      let capturedStep2 = 0;
      let hostCount = 0;
      let convertedUsersCount = 0;

      for (const c of captured) {
        ensureVertBucket(c.vertical);
        byVertical[c.vertical].funnelCaptures += 1;
        capturedStep1 += 1;
        cohortByVertical[c.vertical].capturedStep1 += 1;

        if (Number(c.step_completed) === 2) {
          capturedStep2 += 1;
          cohortByVertical[c.vertical].capturedStep2 += 1;
        }
        if (c.parent_table_code) {
          byVertical[c.vertical].qrTableScans += 1;
          cohortByVertical[c.vertical].totalTableScans += 1;
          qrViralCaptures += 1;
        }
        if (!c.parent_table_code || HOST_ROLES.has(c.role_type)) {
          hostCount += 1;
          cohortByVertical[c.vertical].hostCount += 1;
        }
        if (c.converted_user_id) {
          convertedUsersCount += 1;
          cohortByVertical[c.vertical].convertedUsersCount += 1;
        }
      }

      const viralKFactor = hostCount > 0 ? Number((qrViralCaptures / hostCount).toFixed(2)) : 0;
      const orphanedVenues = buildOrphanedVenues(rawVenues, demand);
      const webhookHealth = buildWebhookHealth(process.env);

      return res.status(200).json({
        ok: true,
        leads,
        capturedLeads: captured,
        venueDemand: demand,
        orphanedVenues,
        webhookHealth,
        cohortTelemetry: {
          socialFound: leads.length,
          socialMessaged,
          socialClicked,
          socialCaptured,
          socialConverted,
          capturedStep1,
          capturedStep2,
          totalTableScans: qrViralCaptures,
          hostCount,
          viralKFactor,
          convertedUsersCount,
          byVertical: cohortByVertical,
        },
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
        const authorHandle = String(item.authorHandle || item.author || '').trim().slice(0, 120);
        const vertCheck = resolveValidVertical(item.vertical);
        if (!vertCheck.ok) {
          rejected.push({ index: idx, authorHandle, reason: vertCheck.error });
          continue;
        }
        const vertical = vertCheck.vertical;
        const platform = ALLOWED_PLATFORMS.includes(item.platform) ? item.platform : 'web';
        const language = normalizeGrowthLang(item.language);
        const rawText = typeof item.rawText === 'string' ? item.rawText.trim() : typeof item.text === 'string' ? item.text.trim() : '';
        const rawPostUrl = typeof item.postUrl === 'string' ? item.postUrl.trim() : typeof item.url === 'string' ? item.url.trim() : '';
        const postUrl = sanitizeHttpUrl(rawPostUrl, 500);
        const authorUrl = typeof item.authorUrl === 'string' ? sanitizeHttpUrl(item.authorUrl, 300) : null;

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
      if (body.status === 'clicked') patch.clicked_at = new Date().toISOString();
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
