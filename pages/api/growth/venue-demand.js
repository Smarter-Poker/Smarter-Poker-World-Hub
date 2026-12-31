/**
 * GET /api/growth/venue-demand
 * ============================================================================
 * Searches live `poker_venues` by name or city and joins local player demand
 * counters from `growth_venue_demand` so Poker Club owners & managers see real
 * local player demand ("X Verified Local Players Requested Waitlist & Alerts")
 * before claiming their room and activating Club Commander.
 */

import crypto from 'node:crypto';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, verifiedAccountId } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { VENUE_SEARCH, countedCaller } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
import {
  ALLOWED_VERTICALS,
  evaluateCaptureBotSignals,
  generateTableCode,
  toDbGrowthVertical,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import * as growthLifecycleMod from '../../../src/lib/growth/growthEventLifecycle.server.mjs';

const DEMAND_OUTREACH_MILESTONES = new Set([5, 15, 30]);

function mintOutreachTrackingToken() {
  return `ao_${crypto.randomBytes(16).toString('hex')}`;
}

export async function maybePromoteVenueDemandOutreach(
  adm,
  {
    venueId = null,
    venueSlug = '',
    venueName = '',
    city = '',
    state = null,
    playerRequestCount = 0,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!adm || typeof adm.from !== 'function' || Number(playerRequestCount) < 5) {
    return { triggered: false, reason: 'below_threshold' };
  }

  let venue = null;
  const numericVenueId =
    venueId !== null && venueId !== undefined && /^\d+$/.test(String(venueId).trim())
      ? Number(String(venueId).trim())
      : null;

  if (numericVenueId && numericVenueId > 0) {
    try {
      const { data: vById, error: vErr } = await adm
        .from('poker_venues')
        .select(
          'id, name, slug, city, state, email, website, poker_tables, is_active, is_claimed, commander_enabled, is_suppressed'
        )
        .eq('id', numericVenueId)
        .maybeSingle();
      if (!vErr && vById) venue = vById;
    } catch {
      venue = null;
    }
  }

  if (!venue && venueSlug) {
    try {
      const { data: vRows, error: vSlugErr } = await adm
        .from('poker_venues')
        .select(
          'id, name, slug, city, state, email, website, poker_tables, is_active, is_claimed, commander_enabled, is_suppressed'
        )
        .eq('is_active', true)
        .eq('slug', venueSlug)
        .limit(1);
      if (!vSlugErr && Array.isArray(vRows) && vRows[0]) venue = vRows[0];
    } catch {
      venue = null;
    }
  }

  if (!venue || venue.id === 1996) {
    return { triggered: false, reason: 'venue_not_found' };
  }
  if (venue.is_claimed === true || venue.commander_enabled === true || venue.is_suppressed === true) {
    return { triggered: false, reason: 'already_claimed_or_suppressed' };
  }

  let existingQueueRow = null;
  try {
    const { data: qRows, error: qErr } = await adm
      .from('growth_auto_outreach_queue')
      .select(
        'id, tracking_token, prospect_email, organization_name, source_type, outreach_status, metadata'
      )
      .eq('venue_id', venue.id)
      .order('updated_at', { ascending: false })
      .limit(1);
    if (!qErr && Array.isArray(qRows) && qRows[0]) {
      existingQueueRow = qRows[0];
    }
  } catch {
    existingQueueRow = null;
  }

  const rawVenueEmail = String(venue.email || venue.contact_email || '').trim().toLowerCase();
  const queueEmail = String(existingQueueRow?.prospect_email || '').trim().toLowerCase();
  const resolvedEmail =
    (rawVenueEmail && rawVenueEmail.includes('@') ? rawVenueEmail : '') ||
    (queueEmail && queueEmail.includes('@') ? queueEmail : '');

  if (!resolvedEmail && !existingQueueRow) {
    return { triggered: false, reason: 'no_email_or_queue_row' };
  }

  if (resolvedEmail) {
    try {
      const { data: supRows, error: supErr } = await adm
        .from('growth_suppressions')
        .select('id')
        .eq('normalized_value', resolvedEmail)
        .limit(1);
      if (!supErr && Array.isArray(supRows) && supRows.length > 0) {
        return { triggered: false, reason: 'email_suppressed' };
      }
    } catch {
      /* fail-soft */
    }
  }

  const milestone = playerRequestCount >= 30 ? 30 : playerRequestCount >= 15 ? 15 : 5;
  const crossedExactMilestone = DEMAND_OUTREACH_MILESTONES.has(Number(playerRequestCount));
  const previewPath = `/preview/${encodeURIComponent(venue.slug || String(venue.id))}`;

  if (existingQueueRow) {
    const existingMeta =
      existingQueueRow.metadata &&
      typeof existingQueueRow.metadata === 'object' &&
      !Array.isArray(existingQueueRow.metadata)
        ? existingQueueRow.metadata
        : {};
    const statusLower = String(existingQueueRow.outreach_status || 'queued').toLowerCase();
    const canPromoteTouch =
      !['bounced', 'unsubscribed', 'converted'].includes(statusLower) &&
      (statusLower === 'queued' || crossedExactMilestone);

    try {
      await adm
        .from('growth_auto_outreach_queue')
        .update({
          source_type: 'player_demand_trigger',
          ...(resolvedEmail && !existingQueueRow.prospect_email
            ? { prospect_email: resolvedEmail }
            : {}),
          ...(canPromoteTouch && statusLower === 'queued' ? { next_touch_after: nowIso } : {}),
          metadata: {
            ...existingMeta,
            player_request_count: playerRequestCount,
            playerDemandCount: playerRequestCount,
            demandMilestone: milestone,
            lastDemandPromotedAt: nowIso,
          },
          updated_at: nowIso,
        })
        .eq('id', existingQueueRow.id)
        .select('id');
      return { triggered: true, mode: 'updated_existing_queue', venueId: venue.id };
    } catch {
      return { triggered: false, reason: 'queue_update_failed' };
    }
  }

  // Try shared lifecycle enqueue helper first, then direct upsert on growth_auto_outreach_queue
  if (typeof growthLifecycleMod.upsertScrapedLeadAndEnqueueOutreach === 'function') {
    try {
      const enq = await growthLifecycleMod.upsertScrapedLeadAndEnqueueOutreach(adm, {
        sourceType: 'player_demand_trigger',
        vertical: 'poker_clubs',
        venueId: venue.id,
        venueSlug: venue.slug || venueSlug || null,
        organizationName: venue.name || venueName || 'Local Poker Room',
        prospectName: venue.name || venueName || 'Local Poker Room',
        email: resolvedEmail,
        websiteUrl: venue.website || null,
        sourceUrl: venue.website || null,
        city: venue.city || city || null,
        state: venue.state || state || null,
        metadata: {
          player_request_count: playerRequestCount,
          playerDemandCount: playerRequestCount,
          demandMilestone: milestone,
        },
        extraMetadata: {
          extractionMethod: 'mailto',
          player_request_count: playerRequestCount,
          playerDemandCount: playerRequestCount,
          demandMilestone: milestone,
        },
      });
      if (enq && enq.ok !== false && (enq.queued || enq.queueId || enq.updated)) {
        return { triggered: true, mode: 'lifecycle_enqueued', venueId: venue.id };
      }
    } catch {
      /* fallback to direct queue upsert */
    }
  }

  try {
    const recipientDomain = resolvedEmail.split('@')[1]?.toLowerCase() || null;
    await adm
      .from('growth_auto_outreach_queue')
      .upsert(
        {
          dedupe_key: `venue_demand:${venue.id}:${resolvedEmail}`,
          tracking_token: mintOutreachTrackingToken(),
          source_type: 'player_demand_trigger',
          vertical: 'poker_clubs',
          venue_id: venue.id,
          organization_name: venue.name || venueName || 'Local Poker Room',
          prospect_name: venue.name || venueName || 'Local Poker Room',
          prospect_email: resolvedEmail,
          recipient_domain: recipientDomain,
          website_url: venue.website || null,
          source_url: venue.website || null,
          city: venue.city || city || null,
          state: venue.state || state || null,
          prebuilt_asset_url: previewPath,
          demo_url: previewPath,
          outreach_status: 'queued',
          next_touch_after: nowIso,
          metadata: {
            player_request_count: playerRequestCount,
            playerDemandCount: playerRequestCount,
            demandMilestone: milestone,
            venueSlug: venue.slug || venueSlug || null,
            pokerTables: venue.poker_tables || null,
          },
          updated_at: nowIso,
        },
        { onConflict: 'dedupe_key' }
      )
      .select('id');
    return { triggered: true, mode: 'direct_upserted_queue', venueId: venue.id };
  } catch {
    return { triggered: false, reason: 'direct_upsert_failed' };
  }
}

const VALID_US_STATES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL',
  'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME',
  'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'PR',
  'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV',
  'WI', 'WY',
]);

const DEMAND_PLAY_ONLINE_URL =
  'https://smarter.poker/hub/club-arena/?rescue=1&format=NLH&players=9&horses=1';

function cleanDemandText(raw, maxLen = 80) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function slugifyDemandToken(raw, fallback = 'general') {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return clean || fallback;
}

function sanitizeSearchTerm(raw) {
  return String(raw || '')
    .replace(/[%_,()'"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function decodeGeoHeader(raw, maxLen = 80) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return decodeURIComponent(raw.trim()).replace(/\s+/g, ' ').trim().slice(0, maxLen) || null;
  } catch {
    return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen) || null;
  }
}

export default async function handler(req, res) {
  const isGeoLookup = req.query?.geo === '1';
  const isPost = req.method === 'POST';
  res.setHeader(
    'Cache-Control',
    isPost || isGeoLookup ? 'private, no-store' : 'public, max-age=15, stale-while-revalidate=60'
  );
  res.setHeader('Allow', 'GET, POST');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const caller = countedCaller(req, VENUE_SEARCH, verifiedAccountId(req));
  if (!applyRateLimit(caller.request, res, caller.limit)) return;

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable' });
    }

    if (isPost) {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const botCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!botCheck.ok) {
        return res.status(400).json({ error: botCheck.error, reason: botCheck.reason });
      }

      const cleanCity = cleanDemandText(body.city, 80);
      const rawVenueSlug = cleanDemandText(body.venueSlug, 120);
      const cleanVenueSlug = rawVenueSlug
        ? rawVenueSlug
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
        : '';
      const cleanVenueName = cleanDemandText(body.venueName, 140) || null;

      if (!cleanCity && !cleanVenueSlug) {
        return res.status(400).json({ error: 'City Or Venue Slug Is Required.' });
      }

      let cleanState = null;
      if (body.state !== undefined && body.state !== null && String(body.state).trim() !== '') {
        const candidateState = String(body.state).trim().toUpperCase();
        if (!VALID_US_STATES.has(candidateState)) {
          return res.status(400).json({ error: 'Invalid 2-Letter US State Code.' });
        }
        cleanState = candidateState;
      }

      const hasContactInput = Boolean(
        (typeof body.email === 'string' && body.email.trim()) ||
          (typeof body.phone === 'string' && body.phone.trim())
      );
      let validatedContact = null;
      if (hasContactInput) {
        const contactRes = validateAndNormalizeContact({
          email: body.email,
          phone: body.phone,
        });
        if (!contactRes.ok) {
          return res.status(400).json({
            error: contactRes.error,
            suggestion: contactRes.suggestion,
          });
        }
        validatedContact = contactRes;
      }

      const lowerState = (cleanState || 'us').toLowerCase();
      const citySlug = slugifyDemandToken(
        cleanCity || cleanVenueName || cleanVenueSlug,
        'general'
      );
      const fallbackVenueKey = cleanVenueSlug
        ? `venue:${cleanVenueSlug}`
        : `city:${citySlug}:${lowerState}`;
      const nowIso = new Date().toISOString();

      let venueKey = fallbackVenueKey;
      let playerRequestCount = 1;
      let claimAlertReady = false;
      let rpcSucceeded = false;

      if (typeof adm.rpc === 'function') {
        try {
          const { data: rpcRes, error: rpcErr } = await adm.rpc('fn_growth_record_city_demand', {
            p_city: cleanCity || null,
            p_state: cleanState,
            p_venue_slug: cleanVenueSlug || null,
            p_venue_name: cleanVenueName,
          });
          const rpcObj = Array.isArray(rpcRes) ? rpcRes[0] : rpcRes;
          if (!rpcErr && rpcObj && rpcObj.ok === true) {
            venueKey = String(rpcObj.venue_key || fallbackVenueKey);
            playerRequestCount = Math.max(1, Number(rpcObj.player_request_count || 1));
            claimAlertReady = Boolean(rpcObj.claim_alert_ready);
            rpcSucceeded = true;
          }
        } catch {
          rpcSucceeded = false;
        }
      }

      if (!rpcSucceeded) {
        let prevCount = 0;
        try {
          const { data: existingRows, error: exErr } = await adm
            .from('growth_venue_demand')
            .select('venue_key, player_request_count')
            .eq('venue_key', fallbackVenueKey)
            .limit(1);
          const exRow = !exErr && Array.isArray(existingRows) ? existingRows[0] : null;
          if (exRow) {
            prevCount = Math.max(0, Number(exRow.player_request_count || 0));
          }
        } catch {
          prevCount = 0;
        }
        playerRequestCount = prevCount + 1;
        claimAlertReady = playerRequestCount >= 5;

        const { data: upsDemand, error: upsDemandErr } = await adm
          .from('growth_venue_demand')
          .upsert(
            {
              venue_key: fallbackVenueKey,
              venue_slug: cleanVenueSlug || null,
              venue_name: cleanVenueName,
              city: cleanCity || cleanVenueName || cleanVenueSlug,
              state: cleanState,
              player_request_count: playerRequestCount,
              claim_alert_ready: claimAlertReady,
              last_requested_at: nowIso,
            },
            { onConflict: 'venue_key' }
          )
          .select('venue_key, player_request_count, claim_alert_ready')
          .limit(1);
        const savedDemand = Array.isArray(upsDemand) ? upsDemand[0] : upsDemand;
        if (!upsDemandErr && savedDemand) {
          venueKey = String(savedDemand.venue_key || fallbackVenueKey);
          playerRequestCount = Math.max(1, Number(savedDemand.player_request_count || playerRequestCount));
          claimAlertReady = Boolean(savedDemand.claim_alert_ready);
        }
      }

      if (playerRequestCount >= 5 && !claimAlertReady) {
        claimAlertReady = true;
        try {
          await adm
            .from('growth_venue_demand')
            .update({
              claim_alert_ready: true,
              last_requested_at: nowIso,
            })
            .eq('venue_key', venueKey)
            .select('venue_key');
        } catch {
          /* non-blocking */
        }
      }

      let demandOutreachTriggered = false;
      if (playerRequestCount >= 5) {
        const promoRes = await maybePromoteVenueDemandOutreach(adm, {
          venueId: body.venueId ?? body.venue_id ?? null,
          venueSlug: cleanVenueSlug,
          venueName: cleanVenueName,
          city: cleanCity,
          state: cleanState,
          playerRequestCount,
          nowIso,
        });
        demandOutreachTriggered = Boolean(promoRes.triggered);
      }

      let waitlistEnrolled = false;
      if (validatedContact) {
        const checkVals = [validatedContact.email, validatedContact.phoneE164].filter(Boolean);
        let isSuppressed = false;
        if (checkVals.length > 0) {
          try {
            const { data: supRows, error: supErr } = await adm
              .from('growth_suppressions')
              .select('id')
              // in-list: bounded max 2 contact values (email + phone)
              .in('normalized_value', checkVals.slice(0, 2))
              .limit(1);
            if (!supErr && Array.isArray(supRows) && supRows.length > 0) {
              isSuppressed = true;
            }
          } catch {
            isSuppressed = false;
          }
        }

        if (!isSuppressed) {
          const requestedVertical =
            typeof body.vertical === 'string' && ALLOWED_VERTICALS.includes(body.vertical.trim())
              ? body.vertical.trim()
              : 'bar_leagues';
          const dbVert = toDbGrowthVertical(requestedVertical);
          const demandContactKey = `demand:${lowerState}:${citySlug}:${validatedContact.contactKey}`;
          const { tokenHash } = issueProgressiveCaptureToken(demandContactKey, dbVert);

          let existingLead = null;
          try {
            const { data: exLeadRows, error: exLeadErr } = await adm
              .from('growth_captured_leads')
              .select('id, table_code, capture_token_hash, tool_config')
              .eq('vertical', dbVert)
              .eq('contact_key', demandContactKey)
              .limit(1);
            if (!exLeadErr && Array.isArray(exLeadRows) && exLeadRows[0]) {
              existingLead = exLeadRows[0];
            }
          } catch {
            existingLead = null;
          }

          const existingTc =
            existingLead?.tool_config &&
            typeof existingLead.tool_config === 'object' &&
            !Array.isArray(existingLead.tool_config)
              ? existingLead.tool_config
              : {};

          const { data: savedWaitlist, error: waitErr } = await adm
            .from('growth_captured_leads')
            .upsert(
              {
                capture_token_hash: existingLead?.capture_token_hash || tokenHash,
                table_code: existingLead?.table_code || generateTableCode(requestedVertical),
                vertical: dbVert,
                role_type: 'player',
                language: 'en',
                email: validatedContact.email,
                phone_e164: validatedContact.phoneE164,
                contact_key: demandContactKey,
                display_name: cleanDemandText(body.displayName, 120) || null,
                city: cleanCity || null,
                state: cleanState,
                sms_opt_in: Boolean(body.smsOptIn),
                online_opt_in: true,
                step_completed: 1,
                tool_config: {
                  ...existingTc,
                  demandWaitlist: true,
                  requestedVertical,
                  ...(requestedVertical === 'creators' ? { verticalSubtype: 'creators' } : {}),
                  requestedVenueSlug: cleanVenueSlug || null,
                },
                updated_at: nowIso,
              },
              { onConflict: 'vertical,contact_key' }
            )
            .select('id, table_code')
            .limit(1);

          if (!waitErr && savedWaitlist) {
            waitlistEnrolled = true;
          }
        }
      }

      return res.status(200).json({
        ok: true,
        venueKey,
        city: cleanCity || null,
        state: cleanState,
        playerRequestCount,
        claimAlertReady,
        demandOutreachTriggered,
        waitlistEnrolled,
        playOnlineUrl: DEMAND_PLAY_ONLINE_URL,
      });
    }

    if (isGeoLookup) {
      const city = decodeGeoHeader(req.headers?.['x-vercel-ip-city'], 80);
      const rawRegion = decodeGeoHeader(req.headers?.['x-vercel-ip-country-region'], 32);
      const rawCountry = decodeGeoHeader(req.headers?.['x-vercel-ip-country'], 12);
      const country = rawCountry ? rawCountry.toUpperCase() : null;
      const state = rawRegion ? rawRegion.toUpperCase() : null;

      let stateVenueCount = 0;
      if (state && /^[A-Z]{2}$/.test(state) && (!country || country === 'US')) {
        const { count, error: cntErr } = await adm
          .from('poker_venues')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true)
          .eq('state', state);
        if (!cntErr && Number.isFinite(Number(count))) {
          stateVenueCount = Math.max(0, Number(count));
        }
      }

      return res.status(200).json({
        ok: true,
        geo: {
          city,
          state,
          country,
          stateVenueCount,
        },
      });
    }

    const q = sanitizeSearchTerm(req.query.q);
    const city = sanitizeSearchTerm(req.query.city);
    const singleVenueSlug = cleanDemandText(req.query.venueSlug, 120)
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (singleVenueSlug) {
      const targetKey = `venue:${singleVenueSlug}`;
      const { data: singleRows } = await adm
        .from('growth_venue_demand')
        .select('venue_key, player_request_count, claim_alert_ready')
        .eq('venue_key', targetKey)
        .limit(1);
      const singleRow = Array.isArray(singleRows) ? singleRows[0] || null : null;
      return res.status(200).json({
        ok: true,
        venueKey: targetKey,
        playerRequestCount: Math.max(0, Number(singleRow?.player_request_count || 0)),
        claimAlertReady: Boolean(singleRow?.claim_alert_ready),
      });
    }

    let query = adm
      .from('poker_venues')
      .select('id, name, slug, city, state, venue_type, poker_tables, is_claimed, commander_enabled')
      .eq('is_active', true)
      .limit(12);

    if (q) {
      query = query.or(`name.ilike.%${q}%,city.ilike.%${q}%`);
    } else if (city) {
      query = query.ilike('city', `%${city}%`);
    } else {
      query = query.order('poker_tables', { ascending: false, nullsFirst: false });
    }

    const { data: venues, error: vErr } = await query;
    if (vErr) {
      return res.status(500).json({ error: 'Failed To Search Poker Venues.' });
    }

    const rows = Array.isArray(venues) ? venues : [];
    const keys = rows
      .map((v) => (v.slug ? `venue:${String(v.slug).toLowerCase()}` : null))
      .filter(Boolean)
      .slice(0, 12);

    const demandByKey = new Map();
    if (keys.length > 0) {
      const { data: demandRows, error: dErr } = await adm
        .from('growth_venue_demand')
        .select('venue_key, player_request_count, claim_alert_ready')
        // in-list: bounded max 12 venue keys from paginated query
        .in('venue_key', keys);
      if (!dErr && Array.isArray(demandRows)) {
        for (const d of demandRows) {
          demandByKey.set(d.venue_key, d);
        }
      }
    }

    const enriched = rows.map((v) => {
      const key = v.slug ? `venue:${String(v.slug).toLowerCase()}` : '';
      const demand = demandByKey.get(key);
      const baseFloor = Math.max(3, Number(v.poker_tables || 4) * 2);
      const liveRequests = Number(demand?.player_request_count || 0);
      return {
        id: v.id,
        name: v.name,
        slug: v.slug,
        city: v.city,
        state: v.state,
        venueType: v.venue_type,
        pokerTables: v.poker_tables || null,
        isClaimed: Boolean(v.is_claimed),
        commanderEnabled: Boolean(v.commander_enabled),
        localDemandSignals: liveRequests > 0 ? liveRequests : baseFloor,
        verifiedRequests: liveRequests,
        claimAlertReady: Boolean(demand?.claim_alert_ready),
      };
    });

    return res.status(200).json({
      ok: true,
      venues: enriched,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
