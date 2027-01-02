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
  buildClubArenaWarmupUrl,
  buildPoweredByOrganizerUrl,
  classifyB2BDomainAndScore,
  evaluateCaptureBotSignals,
  generateTableCode,
  isSyntheticGrowthRecord,
  normalizeGrowthLang,
  normalizeTableCode,
  parseSocialLeadMeta,
  sanitizeCsvFormulaInjection,
  sanitizeHttpUrl,
  serializeSocialLeadMeta,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  generateRandomHex,
  generateSeatRequestId,
  hashHostPin,
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
  sha256HexDigest,
  verifyHostPin,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import { sendGrowthCaptureReceipt } from '../../../src/lib/growth/growthReceiptDelivery.server.mjs';
import { SHOWN_LISTING_ORIGIN, isHeadlineListing, onlyShownCharityListings } from '../../../src/lib/growth/publicCharityListings.mjs';

const SLUG_RE = /^[a-z0-9-]{3,80}$/;
const SPONSORS_CSV_HEADER =
  'Recorded_At,Record_Type,Display_Name,Organization_Or_Company,Email,Phone_E164,Seat_Or_Pledge_Status,Estimated_Amount_USD,Table_Code,Event_Slug';

function sanitizeSponsorCsvCell(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);
  if (/^[=+\-@\t\r]/.test(str) || /^\s+[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  str = str.replace(/\r\n|\r|\n/g, ' ');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function constantTimeHexEquals(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (!/^[a-f0-9]{64}$/i.test(hexA) || !/^[a-f0-9]{64}$/i.test(hexB)) return false;
  const a = hexA.toLowerCase();
  const b = hexB.toLowerCase();
  let diff = 0;
  for (let i = 0; i < 64; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function readFirstScalar(val) {
  if (val === null || val === undefined) return '';
  if (Array.isArray(val)) return String(val[0] ?? '').trim();
  if (typeof val === 'object') return '';
  return String(val).trim();
}

async function handleExportSponsorsCsv(adm, req, res) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawSlug = readFirstScalar(body.slug || req.query?.slug).toLowerCase();
  const rawCode = normalizeTableCode(
    readFirstScalar(body.tableCode || body.code || req.query?.tableCode || req.query?.code)
  );

  if (!SLUG_RE.test(rawSlug) && !rawCode) {
    return res.status(400).json({ error: 'Provide A Valid Charity Event Slug Or Table Code.' });
  }

  let evQuery = adm
    .from('growth_charity_events')
    .select(
      'id, slug, table_code, organizer_lead_id, organization_name, event_title, suggested_buyin_dollars, table_sponsor_dollars, prize_mode, is_public'
    );
  if (SLUG_RE.test(rawSlug)) {
    evQuery = evQuery.eq('slug', rawSlug);
  } else {
    evQuery = evQuery.eq('table_code', rawCode);
  }

  const { data: evRows, error: evErr } = await evQuery.limit(1);
  if (evErr) {
    return res.status(500).json({ error: 'Failed To Load Charity Event.' });
  }
  const ev = Array.isArray(evRows) ? evRows[0] || null : evRows || null;
  if (!ev || !ev.table_code) {
    return res.status(404).json({ error: 'Charity Event Not Found.' });
  }

  const rawCaptureToken = readFirstScalar(
    req.headers?.['x-capture-token'] ||
      req.headers?.['x-growth-capture-token'] ||
      body.captureToken ||
      req.query?.captureToken
  );
  const rawHostPin = readFirstScalar(
    req.headers?.['x-host-pin'] || body.hostPin || req.query?.hostPin
  );

  if (!rawCaptureToken && !rawHostPin) {
    return res.status(403).json({
      error: 'Host Authorization Required To Export Sponsor & Pledge Accounting CSV.',
    });
  }

  const [orgByIdRes, orgByCodeRes, clockRes] = await Promise.all([
    ev.organizer_lead_id
      ? Promise.resolve(
          adm
            .from('growth_captured_leads')
            .select('id, table_code, capture_token_hash, tool_config')
            .eq('id', ev.organizer_lead_id)
            .limit(1)
        ).catch(() => ({ data: [], error: null }))
      : Promise.resolve({ data: [], error: null }),
    Promise.resolve(
      adm
        .from('growth_captured_leads')
        .select('id, table_code, capture_token_hash, tool_config')
        .eq('table_code', ev.table_code)
        .limit(1)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      adm
        .from('growth_live_clocks')
        .select('table_code, payout_structure')
        .eq('table_code', ev.table_code)
        .limit(1)
    ).catch(() => ({ data: [], error: null })),
  ]);

  const orgLeadById = Array.isArray(orgByIdRes?.data) ? orgByIdRes.data[0] || null : null;
  const orgLeadByCode = Array.isArray(orgByCodeRes?.data) ? orgByCodeRes.data[0] || null : null;
  const organizerLeads = [orgLeadById, orgLeadByCode].filter(Boolean);
  const clockRow = Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;

  let authorized = false;

  if (rawCaptureToken) {
    const candidateHash = hashProgressiveCaptureToken(rawCaptureToken);
    if (candidateHash) {
      for (const lead of organizerLeads) {
        if (constantTimeHexEquals(candidateHash, lead.capture_token_hash)) {
          authorized = true;
          break;
        }
      }
    }
  }

  if (!authorized && rawHostPin) {
    const storedPinHashes = [];
    for (const lead of organizerLeads) {
      const tc =
        lead.tool_config && typeof lead.tool_config === 'object' && !Array.isArray(lead.tool_config)
          ? lead.tool_config
          : {};
      if (typeof tc.hostPinHash === 'string' && tc.hostPinHash) {
        storedPinHashes.push(tc.hostPinHash);
      }
      if (typeof tc.hostPin === 'string' && tc.hostPin) {
        const legacyDerived = hashHostPin(tc.hostPin);
        if (legacyDerived) storedPinHashes.push(legacyDerived);
      }
      if (typeof tc.clockMetadata?.host_pin_hash === 'string' && tc.clockMetadata.host_pin_hash) {
        storedPinHashes.push(tc.clockMetadata.host_pin_hash);
      }
    }
    if (Array.isArray(clockRow?.payout_structure)) {
      const clockMeta = clockRow.payout_structure.find(
        (item) => item && typeof item === 'object' && item.__clockMeta === true
      );
      if (typeof clockMeta?.host_pin_hash === 'string' && clockMeta.host_pin_hash) {
        storedPinHashes.push(clockMeta.host_pin_hash);
      }
    }
    for (const pinHash of storedPinHashes) {
      if (verifyHostPin(rawHostPin, pinHash)) {
        authorized = true;
        break;
      }
    }
  }

  if (!authorized) {
    return res.status(403).json({
      error: 'Host Authorization Failed. Provide Valid Host Capture Token Or Host PIN.',
    });
  }

  const { data: childRows, error: childErr } = await adm
    .from('growth_captured_leads')
    .select(
      'id, created_at, role_type, display_name, organization_name, email, phone_e164, seat_status, assigned_table_number, table_code, tool_config'
    )
    .eq('parent_table_code', ev.table_code)
    .order('created_at', { ascending: true })
    .limit(2000);

  if (childErr) {
    return res.status(500).json({ error: 'Failed To Export Charity Sponsors & Pledges.' });
  }

  const csvLines = [SPONSORS_CSV_HEADER];
  const sponsorTierUsd = Number(ev.table_sponsor_dollars) > 0 ? Number(ev.table_sponsor_dollars) : 250;
  const donorBuyinUsd =
    ev.prize_mode === 'prize_in_kind'
      ? Number(ev.suggested_buyin_dollars || 0)
      : Number(ev.suggested_buyin_dollars) > 0
        ? Number(ev.suggested_buyin_dollars)
        : 100;

  for (const row of Array.isArray(childRows) ? childRows : []) {
    if (!row || typeof row !== 'object') continue;
    const tc =
      row.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
        ? row.tool_config
        : {};
    const isSponsorRow =
      row.role_type === 'sponsor' ||
      tc.pledgeType === 'table_sponsor' ||
      tc.pledgeType === 'guest_sponsor_applicant';
    if (isSponsorRow && tc.status === 'rejected') continue;
    const recordType = isSponsorRow ? 'table_sponsor' : 'donor_rsvp';
    const orgOrCompany = tc.sponsorName || tc.businessName || row.organization_name || '';
    const tableNum = row.assigned_table_number || tc.tableNumber || null;
    const statusLabel = isSponsorRow
      ? tc.status === 'pending'
        ? 'pending_host_approval'
        : tableNum
          ? `pledged_table_${tableNum}`
          : 'pledged'
      : row.seat_status || 'confirmed';
    const estimatedUsd = isSponsorRow
      ? Number(tc.pledgeAmountUsd ?? sponsorTierUsd)
      : row.seat_status === 'declined'
        ? 0
        : Number(tc.pledgeAmountUsd ?? donorBuyinUsd);

    const cells = [
      row.created_at || '',
      recordType,
      row.display_name || '',
      orgOrCompany,
      row.email || '',
      row.phone_e164 || '',
      statusLabel,
      Number.isFinite(estimatedUsd) ? estimatedUsd : 0,
      row.table_code || ev.table_code || '',
      ev.slug || '',
    ].map(sanitizeSponsorCsvCell);

    csvLines.push(cells.join(','));
  }

  const safeFileSlug = String(ev.slug || ev.table_code || 'event')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'event';

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="charity-sponsors-${safeFileSlug}.csv"`
  );
  return res.status(200).send(`${csvLines.join('\r\n')}\r\n`);
}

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

function cleanSafeField(val, max = 140) {
  const s = cleanStr(val, max);
  if (!s) return null;
  return sanitizeCsvFormulaInjection(
    s.replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
  ).slice(0, max);
}

function sanitizePublicSponsorSlots(rawSlots) {
  if (!Array.isArray(rawSlots)) return [];
  return rawSlots
    .filter((s) => s && typeof s === 'object' && s.status !== 'rejected')
    .slice(0, 30)
    .map((s) => ({
      ...(s.id ? { id: String(s.id).slice(0, 64) } : {}),
      ...(s.tableNumber != null ? { tableNumber: Number(s.tableNumber) || 1 } : {}),
      businessName: String(s.businessName || s.sponsorName || 'Sponsor').slice(0, 140),
      sponsorName: String(s.sponsorName || s.businessName || 'Sponsor').slice(0, 140),
      ...(s.tierLabel ? { tierLabel: String(s.tierLabel).slice(0, 80) } : {}),
      ...(s.pledgeDollars != null ? { pledgeDollars: Number(s.pledgeDollars) || 0 } : {}),
      ...(s.websiteUrl ? { websiteUrl: sanitizeHttpUrl(s.websiteUrl, 240) } : {}),
      status: s.status === 'pending' ? 'pending' : 'approved',
      ...(s.pledgedAt ? { pledgedAt: s.pledgedAt } : {}),
      ...(s.submittedAt ? { submittedAt: s.submittedAt } : {}),
      ...(s.approvedAt ? { approvedAt: s.approvedAt } : {}),
    }));
}

async function verifyPrimaryHostForCharityEvent(adm, ev, req, body) {
  const rawCaptureToken = readFirstScalar(
    req.headers?.['x-capture-token'] ||
      req.headers?.['x-growth-capture-token'] ||
      body.captureToken ||
      body.leadToken
  );
  const rawHostPin = readFirstScalar(req.headers?.['x-host-pin'] || body.hostPin);
  if (!rawCaptureToken && !rawHostPin) {
    return { ok: false, status: 403, error: 'Primary Host Authorization Required.' };
  }

  const [orgByIdRes, orgByCodeRes, clockRes] = await Promise.all([
    ev.organizer_lead_id
      ? Promise.resolve(
          adm
            .from('growth_captured_leads')
            .select('id, table_code, capture_token_hash, tool_config')
            .eq('id', ev.organizer_lead_id)
            .limit(1)
        ).catch(() => ({ data: [], error: null }))
      : Promise.resolve({ data: [], error: null }),
    Promise.resolve(
      adm
        .from('growth_captured_leads')
        .select('id, table_code, capture_token_hash, tool_config')
        .eq('table_code', ev.table_code)
        .limit(1)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      adm
        .from('growth_live_clocks')
        .select('table_code, payout_structure, sponsor_banners')
        .eq('table_code', ev.table_code)
        .limit(1)
    ).catch(() => ({ data: [], error: null })),
  ]);

  const orgLeadById = Array.isArray(orgByIdRes?.data) ? orgByIdRes.data[0] || null : null;
  const orgLeadByCode = Array.isArray(orgByCodeRes?.data) ? orgByCodeRes.data[0] || null : null;
  const organizerLeads = [orgLeadById, orgLeadByCode].filter(Boolean);
  const clockRow = Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;

  if (rawCaptureToken) {
    const candidateHash = hashProgressiveCaptureToken(rawCaptureToken);
    if (candidateHash) {
      for (const lead of organizerLeads) {
        if (constantTimeHexEquals(candidateHash, lead.capture_token_hash)) {
          return { ok: true, clockRow, organizerLead: lead };
        }
      }
    }
  }

  if (rawHostPin) {
    const storedHostPinHashes = [];
    for (const lead of organizerLeads) {
      const tc =
        lead.tool_config && typeof lead.tool_config === 'object' && !Array.isArray(lead.tool_config)
          ? lead.tool_config
          : {};
      if (typeof tc.hostPinHash === 'string' && tc.hostPinHash) {
        storedHostPinHashes.push(tc.hostPinHash);
      }
      if (typeof tc.hostPin === 'string' && tc.hostPin) {
        const legacy = hashHostPin(tc.hostPin);
        if (legacy) storedHostPinHashes.push(legacy);
      }
      if (typeof tc.clockMetadata?.host_pin_hash === 'string' && tc.clockMetadata.host_pin_hash) {
        storedHostPinHashes.push(tc.clockMetadata.host_pin_hash);
      }
    }
    if (Array.isArray(clockRow?.payout_structure)) {
      const clockMeta = clockRow.payout_structure.find(
        (item) => item && typeof item === 'object' && item.__clockMeta === true
      );
      if (typeof clockMeta?.host_pin_hash === 'string' && clockMeta.host_pin_hash) {
        storedHostPinHashes.push(clockMeta.host_pin_hash);
      }
    }
    for (const pinHash of storedHostPinHashes) {
      if (verifyHostPin(rawHostPin, pinHash)) {
        return { ok: true, clockRow, organizerLead: organizerLeads[0] || null };
      }
    }
  }

  return { ok: false, status: 403, error: 'Primary Host Authorization Failed.' };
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
      if (String(req.query?.export || '').trim().toLowerCase() === 'sponsors_csv') {
        return await handleExportSponsorsCsv(adm, req, res);
      }

      const slug = String(req.query.slug || '').trim().toLowerCase();
      if (!SLUG_RE.test(slug)) {
        return res.status(400).json({ error: 'Invalid Charity Event Slug.' });
      }
      const { data: evRows, error: evErr } = await onlyShownCharityListings(adm
        .from('growth_charity_events')
        .select(
          'slug, table_code, organization_name, event_title, city, state, event_date, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, online_warmup_enabled, prize_mode, sponsor_slots, blind_structure, rsvp_player_count, sponsor_pledge_count, is_public, listing_origin, source_url, nonprofit_ein, claimed_at'
        )
        .eq('slug', slug))
        .limit(1);

      if (evErr) {
        return res.status(500).json({ error: 'Failed To Load Charity Event.' });
      }
      const ev = Array.isArray(evRows) ? evRows[0] || null : evRows || null;
      if (!ev || isSyntheticGrowthRecord(ev)) {
        return res.status(404).json({ error: 'Charity Event Not Found.' });
      }

      const clockWarmupRes = await Promise.resolve()
        .then(() =>
          adm
            .from('growth_live_clocks')
            .select('online_warmup_club_url')
            .eq('table_code', ev.table_code)
            .limit(1)
        )
        .catch(() => ({ data: [], error: null }));
      const clockWarmupRow =
        !clockWarmupRes?.error && Array.isArray(clockWarmupRes?.data)
          ? clockWarmupRes.data[0] || null
          : null;
      const onlineWarmupClubUrl =
        clockWarmupRow?.online_warmup_club_url ||
        (ev.online_warmup_enabled
          ? buildClubArenaWarmupUrl({
              tableCode: ev.table_code,
              format: 'NLH',
              maxSeats: 9,
              includeHorses: true,
              eventTitle: ev.event_title,
            })
          : null);

      const safeEvent = {
        ...ev,
        listing_origin: ev.listing_origin || 'organizer_verified',
        sponsor_slots: sanitizePublicSponsorSlots(ev.sponsor_slots),
        online_warmup_club_url: onlineWarmupClubUrl,
      };

      return res.status(200).json({
        ok: true,
        event: safeEvent,
        onlineWarmupClubUrl,
        poweredByUrl: buildPoweredByOrganizerUrl({
          surface: 'charity_page',
          vertical: 'charities',
          code: ev.table_code,
        }),
      });
    }

    // POST: Host CSV Export, Listing Claim, Pre-RSVP Demand Trigger, Guest Sponsor Intake/Approval, Donor Player RSVP, or Table-Sponsor Pledge
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.action === 'export_sponsors_csv') {
      return await handleExportSponsorsCsv(adm, req, res);
    }

    // ── Phase 17: Trojan-Horse Player Pre-RSVP Demand Trigger on Unclaimed `/charity/[slug]` ──
    if (body.action === 'express_charity_player_pre_rsvp') {
      const rawSlug = readFirstScalar(body.slug).toLowerCase();
      if (!SLUG_RE.test(rawSlug)) {
        return res.status(400).json({ ok: false, error: 'Invalid Charity Event Slug.' });
      }
      const preBot = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: null,
        email: body.email,
      });
      if (!preBot.ok) {
        return res.status(400).json({ ok: false, error: preBot.error, reason: preBot.reason });
      }
      const preContact = validateAndNormalizeContact({ email: body.email });
      if (!preContact.ok || !preContact.email) {
        return res.status(400).json({
          ok: false,
          error: preContact.error || 'Enter A Valid Player Email Address.',
          ...(preContact.suggestion ? { suggestion: preContact.suggestion } : {}),
        });
      }

      const { data: supHit, error: supErr } = await adm
        .from('growth_suppressions')
        .select('id')
        // in-list: bounded 1 normalized player email value
        .in('normalized_value', [preContact.email].slice(0, 1))
        .limit(1);
      if (supErr) {
        return res.status(500).json({ ok: false, error: 'Unable To Verify Contact Preferences.' });
      }
      if (Array.isArray(supHit) && supHit.length > 0) {
        return res
          .status(403)
          .json({ ok: false, error: 'This Contact Has Opted Out Of Communications.' });
      }

      const { data: evRows, error: evReadErr } = await onlyShownCharityListings(
        adm.from('growth_charity_events').select('*').eq('slug', rawSlug)
      ).limit(1);
      if (evReadErr) {
        return res.status(500).json({ ok: false, error: 'Failed To Load Charity Event.' });
      }
      const eventRow = Array.isArray(evRows) ? evRows[0] || null : evRows || null;
      if (!eventRow || !eventRow.table_code) {
        return res.status(404).json({ ok: false, error: 'Charity Event Not Found.' });
      }

      const nowIso = new Date().toISOString();
      const isSynthetic = Boolean(body.isSyntheticProbe || isSyntheticGrowthRecord(eventRow));
      const cleanPlayerName = cleanSafeField(body.playerName || body.displayName, 120);
      const emailHash = sha256HexDigest(preContact.email).slice(0, 16);

      // Deduplicate against prior pre-RSVP hashes stored on event fixture or durable pre-RSVP lead records
      const eventInlineHashes = Array.isArray(eventRow.tool_config?.playerPreRsvpHashes)
        ? eventRow.tool_config.playerPreRsvpHashes.filter((h) => typeof h === 'string' && h)
        : [];
      let priorPreRsvpRows = [];
      try {
        const { data: priorRows } = await adm
          .from('growth_captured_leads')
          .select('id, email, contact_key, tool_config')
          .eq('vertical', 'online_players')
          .eq('utm_source', 'charity_pre_rsvp')
          .eq('parent_table_code', eventRow.table_code)
          .limit(200);
        if (Array.isArray(priorRows)) {
          priorPreRsvpRows = priorRows;
        }
      } catch {
        priorPreRsvpRows = [];
      }

      const existingHashSet = new Set(eventInlineHashes);
      let demandTriggeredStamp = eventRow.tool_config?.playerDemandOutreachTriggeredAt || null;
      for (const pRow of priorPreRsvpRows) {
        const tc =
          pRow?.tool_config && typeof pRow.tool_config === 'object' && !Array.isArray(pRow.tool_config)
            ? pRow.tool_config
            : {};
        if (typeof tc.playerEmailHash16 === 'string' && tc.playerEmailHash16) {
          existingHashSet.add(tc.playerEmailHash16);
        } else if (typeof pRow?.email === 'string' && pRow.email.trim()) {
          existingHashSet.add(sha256HexDigest(pRow.email.trim().toLowerCase()).slice(0, 16));
        }
        if (Array.isArray(tc.playerPreRsvpHashes)) {
          for (const h of tc.playerPreRsvpHashes) {
            if (typeof h === 'string' && h) existingHashSet.add(h);
          }
        }
        if (!demandTriggeredStamp && tc.playerDemandOutreachTriggeredAt) {
          demandTriggeredStamp = tc.playerDemandOutreachTriggeredAt;
        }
      }

      const alreadyRegistered = existingHashSet.has(emailHash);
      if (!alreadyRegistered) {
        existingHashSet.add(emailHash);
      }
      const nextPreRsvpHashes = [...existingHashSet].slice(-200);
      const baseCount = Math.max(0, Number(eventRow.rsvp_player_count || 0));
      const nextRsvpCount = alreadyRegistered ? Math.max(1, baseCount) : baseCount + 1;

      if (!alreadyRegistered) {
        await Promise.resolve(
          adm
            .from('growth_charity_events')
            .update({
              rsvp_player_count: nextRsvpCount,
              updated_at: nowIso,
            })
            .eq('id', eventRow.id)
            .select('id')
        ).catch(() => null);
      }

      let organizerDemandTriggered = false;
      if (
        eventRow.listing_origin === 'public_unclaimed' &&
        !eventRow.claimed_at &&
        nextRsvpCount >= 2 &&
        !demandTriggeredStamp &&
        eventRow.source_url
      ) {
        let matchedSocial = null;
        try {
          const { data: byPostUrl } = await adm
            .from('growth_social_leads')
            .select(
              'id, post_url, author_handle, extracted_email, extracted_website, city, state, admin_notes'
            )
            .eq('post_url', eventRow.source_url)
            .limit(5);
          if (Array.isArray(byPostUrl) && byPostUrl.length > 0) {
            matchedSocial = byPostUrl.find((r) => r?.extracted_email) || byPostUrl[0];
          }
          if (!matchedSocial) {
            const { data: fallbackSocial } = await adm
              .from('growth_social_leads')
              .select(
                'id, post_url, author_handle, extracted_email, extracted_website, city, state, admin_notes'
              )
              .not('extracted_email', 'is', null)
              .limit(50);
            if (Array.isArray(fallbackSocial)) {
              matchedSocial =
                fallbackSocial.find(
                  (r) =>
                    r &&
                    (r.post_url === eventRow.source_url ||
                      r.source_url === eventRow.source_url ||
                      r.extracted_website === eventRow.source_url)
                ) || null;
            }
          }
        } catch {
          matchedSocial = null;
        }

        const socialMeta =
          typeof parseSocialLeadMeta === 'function' && matchedSocial?.admin_notes
            ? parseSocialLeadMeta(matchedSocial.admin_notes)
            : {};
        if (socialMeta?.playerDemandOutreachTriggeredAt) {
          demandTriggeredStamp = socialMeta.playerDemandOutreachTriggeredAt;
        }

        const rawOrgEmail =
          typeof matchedSocial?.extracted_email === 'string'
            ? matchedSocial.extracted_email.trim()
            : '';
        const orgContact = rawOrgEmail
          ? validateAndNormalizeContact({ email: rawOrgEmail })
          : { ok: false };

        if (!demandTriggeredStamp && orgContact.ok && orgContact.email && !isSynthetic) {
          const { data: orgSupRows } = await adm
            .from('growth_suppressions')
            .select('id')
            // in-list: bounded 1 normalized organizer email value
            .in('normalized_value', [orgContact.email].slice(0, 1))
            .limit(1);
          const isOrgSuppressed = Array.isArray(orgSupRows) && orgSupRows.length > 0;

          if (!isOrgSuppressed) {
            const recipientDomain = orgContact.email.split('@')[1]?.toLowerCase() || null;
            const trackingToken = `ao_${generateRandomHex(14)}`;
            const orgLabel =
              eventRow.organization_name || eventRow.event_title || 'Charity Poker Fundraiser';
            const { error: queueErr } = await Promise.resolve(
              adm
                .from('growth_auto_outreach_queue')
                .upsert(
                  {
                    dedupe_key: `email:${orgContact.email}`,
                    tracking_token: trackingToken,
                    prospect_email: orgContact.email,
                    prospect_name: orgLabel.slice(0, 120),
                    organization_name: orgLabel.slice(0, 140),
                    vertical: 'charities',
                    source_type: 'player_demand_trigger',
                    source_url: sanitizeHttpUrl(eventRow.source_url, 500),
                    website_url: sanitizeHttpUrl(
                      matchedSocial?.extracted_website || eventRow.source_url,
                      500
                    ),
                    social_lead_id: matchedSocial?.id || null,
                    city: eventRow.city || matchedSocial?.city || null,
                    state: eventRow.state || matchedSocial?.state || null,
                    prebuilt_asset_url: `https://smarter.poker/charity/${encodeURIComponent(rawSlug)}`,
                    demo_url: 'https://smarter.poker/start/charity-poker',
                    outreach_status: 'queued',
                    touch_count: 0,
                    ...(recipientDomain ? { recipient_domain: recipientDomain } : {}),
                    metadata: {
                      subSource: 'charity_player_demand',
                      charitySlug: rawSlug,
                      tableCode: eventRow.table_code,
                      preRsvpCount: nextRsvpCount,
                    },
                    updated_at: nowIso,
                  },
                  { onConflict: 'dedupe_key', ignoreDuplicates: true }
                )
                .select('id')
            ).catch((e) => ({ error: e }));

            if (!queueErr) {
              organizerDemandTriggered = true;
              demandTriggeredStamp = nowIso;
              if (matchedSocial?.id && typeof serializeSocialLeadMeta === 'function') {
                const updatedNotes = serializeSocialLeadMeta(matchedSocial.admin_notes, {
                  playerDemandOutreachTriggeredAt: nowIso,
                  charitySlug: rawSlug,
                  preRsvpCount: nextRsvpCount,
                });
                await Promise.resolve(
                  adm
                    .from('growth_social_leads')
                    .update({
                      admin_notes: updatedNotes,
                      updated_at: nowIso,
                    })
                    .eq('id', matchedSocial.id)
                    .select('id')
                ).catch(() => null);
              }
            }
          }
        }
      }

      if (eventRow.tool_config && typeof eventRow.tool_config === 'object') {
        eventRow.tool_config = {
          ...eventRow.tool_config,
          playerPreRsvpHashes: nextPreRsvpHashes,
          ...(demandTriggeredStamp
            ? { playerDemandOutreachTriggeredAt: demandTriggeredStamp }
            : {}),
        };
      }

      const playerContactKey = `charity_pre_rsvp:${rawSlug}:${preContact.contactKey}`;
      const { tokenHash } = issueProgressiveCaptureToken(playerContactKey, 'online_players');
      await Promise.resolve(
        adm
          .from('growth_captured_leads')
          .upsert(
            {
              capture_token_hash: tokenHash,
              table_code: generateTableCode('online_players'),
              vertical: 'online_players',
              role_type: 'online_player',
              language: normalizeGrowthLang(body.language),
              email: preContact.email,
              contact_key: playerContactKey,
              display_name: cleanPlayerName,
              organization_name: eventRow.organization_name || eventRow.event_title || null,
              city: eventRow.city || null,
              state: eventRow.state || null,
              parent_table_code: eventRow.table_code,
              online_opt_in: true,
              step_completed: 1,
              utm_source: 'charity_pre_rsvp',
              landing_path: `/charity/${rawSlug}`,
              tool_config: {
                charitySlug: rawSlug,
                playerEmailHash16: emailHash,
                playerPreRsvpHashes: nextPreRsvpHashes,
                ...(demandTriggeredStamp
                  ? { playerDemandOutreachTriggeredAt: demandTriggeredStamp }
                  : {}),
                isSyntheticProbe: Boolean(body.isSyntheticProbe),
              },
              updated_at: nowIso,
            },
            { onConflict: 'vertical,contact_key' }
          )
          .select('id')
      ).catch(() => null);

      return res.status(200).json({
        ok: true,
        preRsvpCount: nextRsvpCount,
        alreadyRegistered,
        organizerDemandTriggered,
      });
    }

    // ── Phase 11 #7: Claim Unclaimed Public Charity Listing (`claim_unclaimed_listing`) ──
    if (body.action === 'claim_unclaimed_listing') {
      const rawSlug = readFirstScalar(body.slug).toLowerCase();
      const rawCode = normalizeTableCode(readFirstScalar(body.tableCode || body.code));
      if (!SLUG_RE.test(rawSlug) && !rawCode) {
        return res.status(400).json({ error: 'Provide A Valid Charity Event Slug Or Table Code.' });
      }
      const claimBot = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!claimBot.ok) {
        return res.status(400).json({ error: claimBot.error, reason: claimBot.reason });
      }
      const claimContact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
      if (!claimContact.ok) {
        return res.status(400).json({ error: claimContact.error, suggestion: claimContact.suggestion });
      }
      if (body.hostPin !== undefined && body.hostPin !== null && String(body.hostPin).trim() !== '') {
        if (!hashHostPin(body.hostPin)) {
          return res.status(400).json({ error: 'Host PIN Must Be 4-32 Characters.' });
        }
      }

      const supVals = [claimContact.email, claimContact.phoneE164].filter(Boolean);
      if (supVals.length > 0) {
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('id')
          // in-list: bounded max 2 normalized email/phone values on unclaimed charity claim
          .in('normalized_value', supVals.slice(0, 2))
          .limit(1);
        if (supErr) {
          return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
        }
        if (Array.isArray(supRows) && supRows.length > 0) {
          return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
        }
      }

      let claimQuery = adm
        .from('growth_charity_events')
        .select(
          'id, slug, table_code, organizer_lead_id, organization_name, event_title, city, state, expected_players, listing_origin, claimed_at'
        );
      if (SLUG_RE.test(rawSlug)) claimQuery = claimQuery.eq('slug', rawSlug);
      else claimQuery = claimQuery.eq('table_code', rawCode);

      const { data: evRows, error: evReadErr } = await claimQuery.limit(1);
      if (evReadErr) {
        return res.status(500).json({ error: 'Failed To Load Charity Listing.' });
      }
      const ev = Array.isArray(evRows) ? evRows[0] || null : evRows || null;
      if (!ev || !ev.table_code) {
        return res.status(404).json({ error: 'Charity Event Listing Not Found.' });
      }
      // A headline is not a listing to take over: its title, organization and figures are ours.
      if (isHeadlineListing(ev)) {
        return res.status(404).json({
          error: 'This Listing Was Taken Down. Create Your Own Event Page At Smarter.Poker/Start/Charity-Poker.',
        });
      }
      if (
        ev.listing_origin === 'organizer_verified' ||
        (ev.organizer_lead_id && ev.listing_origin !== 'public_unclaimed')
      ) {
        return res.status(409).json({
          error: 'This Charity Event Listing Has Already Been Claimed And Verified.',
        });
      }

      const nowIso = new Date().toISOString();
      const hashedPin =
        body.hostPin !== undefined && body.hostPin !== null && String(body.hostPin).trim() !== ''
          ? hashHostPin(body.hostPin)
          : null;
      const cleanDirectorName = cleanSafeField(body.displayName || body.contactName, 120);
      const cleanOrgName = cleanSafeField(body.organizationName, 140) || ev.organization_name;
      const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(
        claimContact.contactKey,
        'charities'
      );

      const { data: existingLeadRows } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, tool_config')
        .eq('vertical', 'charities')
        .eq('contact_key', claimContact.contactKey)
        .limit(1);
      const existingLead = Array.isArray(existingLeadRows) ? existingLeadRows[0] || null : null;
      const existingTc =
        existingLead?.tool_config &&
        typeof existingLead.tool_config === 'object' &&
        !Array.isArray(existingLead.tool_config)
          ? existingLead.tool_config
          : {};

      const b2bScore = classifyB2BDomainAndScore({
        email: claimContact.email,
        vertical: 'charities',
        roleType: 'charity_organizer',
        organizationName: cleanOrgName,
        expectedPlayers: ev.expected_players || 60,
        stepCompleted: 2,
      });

      const nextTc = {
        ...existingTc,
        ...(hashedPin ? { hostPinHash: hashedPin } : {}),
        claimedUnclaimedListingSlug: ev.slug,
        claimedUnclaimedListingAt: nowIso,
        emailDomain: b2bScore.emailDomain || existingTc.emailDomain || null,
        b2bDomainTier: b2bScore.b2bDomainTier || existingTc.b2bDomainTier || 'freemail',
        whaleScore: Math.max(Number(existingTc.whaleScore || 0), b2bScore.whaleScore),
      };

      const { data: orgLeadRows, error: orgSaveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code: existingLead?.table_code || ev.table_code,
            vertical: 'charities',
            role_type: 'charity_organizer',
            language: normalizeGrowthLang(body.language),
            email: claimContact.email,
            phone_e164: claimContact.phoneE164,
            contact_key: claimContact.contactKey,
            display_name: cleanDirectorName,
            organization_name: cleanOrgName,
            city: ev.city,
            state: ev.state,
            expected_players: ev.expected_players || 60,
            whale_score: Math.max(0, Math.min(100, Math.round(Number(nextTc.whaleScore) || 90))),
            triage_status: 'new',
            step_completed: 2,
            sms_opt_in: Boolean(body.smsOptIn),
            tool_config: nextTc,
            updated_at: nowIso,
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id, table_code')
        .limit(1);

      const organizerLead = !orgSaveErr && Array.isArray(orgLeadRows) ? orgLeadRows[0] || null : null;
      if (!organizerLead) {
        return res.status(500).json({ error: 'Failed To Create Verified Organizer Session.' });
      }

      const { data: claimedRows, error: claimUpdErr } = await adm
        .from('growth_charity_events')
        .update({
          organizer_lead_id: organizerLead.id,
          organization_name: cleanOrgName,
          listing_origin: 'organizer_verified',
          claimed_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', ev.id)
        .neq('listing_origin', 'organizer_verified')
        .select('slug, table_code, listing_origin, claimed_at')
        .limit(1);

      const claimedEvent =
        !claimUpdErr && Array.isArray(claimedRows) ? claimedRows[0] || null : null;
      if (!claimedEvent) {
        return res.status(409).json({
          error: 'This Charity Event Listing Was Already Claimed.',
        });
      }

      await Promise.resolve()
        .then(() =>
          adm
            .from('growth_live_clocks')
            .update({
              host_lead_id: organizerLead.id,
              listing_origin: 'organizer_verified',
              updated_at: nowIso,
            })
            .eq('table_code', ev.table_code)
            .select('table_code')
            .limit(1)
        )
        .catch(() => null);

      await sendGrowthCaptureReceipt(adm, {
        req,
        leadId: organizerLead.id,
        step: 2,
        vertical: 'charities',
        email: claimContact.email,
        phoneE164: claimContact.phoneE164,
        smsOptIn: Boolean(body.smsOptIn),
        contactKey: claimContact.contactKey,
        tableCode: ev.table_code,
        charitySlug: ev.slug,
        displayName: cleanDirectorName,
        notifyOwnerClaim: true,
        claimedListingTitle: ev.event_title || cleanOrgName,
      }).catch(() => null);

      return res.status(200).json({
        ok: true,
        claimed: true,
        slug: claimedEvent.slug,
        tableCode: claimedEvent.table_code,
        listingOrigin: 'organizer_verified',
        claimedAt: nowIso,
        leadId: organizerLead.id,
        captureToken,
      });
    }

    // ── Phase 11 #11: Guest-to-Sponsor Self-Intake (`submit_guest_sponsor_pledge`) ──
    if (body.action === 'submit_guest_sponsor_pledge') {
      const rawSlug = readFirstScalar(body.slug).toLowerCase();
      const rawCode = normalizeTableCode(readFirstScalar(body.tableCode || body.code));
      if (!SLUG_RE.test(rawSlug) && !rawCode) {
        return res.status(400).json({ error: 'Provide A Valid Charity Event Slug Or Table Code.' });
      }
      const sponsorBot = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!sponsorBot.ok) {
        return res.status(400).json({ error: sponsorBot.error, reason: sponsorBot.reason });
      }
      const sponsorName = cleanSafeField(body.sponsorName || body.businessName || body.companyName, 140);
      if (!sponsorName || sponsorName.length < 2) {
        return res.status(400).json({ error: 'Sponsor Or Business Name Is Required.' });
      }
      const spContact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
      if (!spContact.ok) {
        return res.status(400).json({ error: spContact.error, suggestion: spContact.suggestion });
      }

      const supVals = [spContact.email, spContact.phoneE164].filter(Boolean);
      if (supVals.length > 0) {
        const { data: supHit, error: supErr } = await adm
          .from('growth_suppressions')
          .select('id')
          // in-list: bounded max 2 normalized email/phone values on guest sponsor intake
          .in('normalized_value', supVals.slice(0, 2))
          .limit(1);
        if (supErr) {
          return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
        }
        if (Array.isArray(supHit) && supHit.length > 0) {
          return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
        }
      }

      let spQuery = adm
        .from('growth_charity_events')
        .select('id, slug, table_code, organization_name, city, state, table_sponsor_dollars, sponsor_slots')
        .eq('listing_origin', SHOWN_LISTING_ORIGIN);
      if (SLUG_RE.test(rawSlug)) spQuery = spQuery.eq('slug', rawSlug);
      else spQuery = spQuery.eq('table_code', rawCode);
      const { data: evRows, error: evErr } = await spQuery.limit(1);
      const ev = !evErr && Array.isArray(evRows) ? evRows[0] || null : null;
      if (!ev || !ev.table_code) {
        return res.status(404).json({ error: 'Charity Event Not Found.' });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const pledgeId = `sp_${generateSeatRequestId(nowMs)}`;
      const contactName = cleanSafeField(body.contactName || body.displayName, 120) || sponsorName;
      const tierLabel = cleanSafeField(body.tierLabel, 80) || 'Table Sponsor';
      const pledgeDollars =
        cleanInt(body.pledgeDollars, 1, 1000000) ||
        Math.max(50, Number(ev.table_sponsor_dollars || 250));
      const websiteUrl = body.websiteUrl ? sanitizeHttpUrl(body.websiteUrl, 240) : null;
      const applicantContactKey = `table:${ev.table_code}:sponsor_applicant:${spContact.contactKey}`;
      const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(
        applicantContactKey,
        'charities'
      );

      const { data: savedRows, error: saveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code: generateTableCode('charities'),
            vertical: 'charities',
            role_type: 'sponsor',
            language: normalizeGrowthLang(body.language),
            email: spContact.email,
            phone_e164: spContact.phoneE164,
            contact_key: applicantContactKey,
            display_name: contactName,
            organization_name: sponsorName,
            city: ev.city,
            state: ev.state,
            step_completed: 2,
            parent_table_code: ev.table_code,
            seat_status: 'waitlist',
            landing_path: `/charity/${ev.slug}`,
            tool_config: {
              charitySlug: ev.slug,
              pledgeId,
              pledgeType: 'guest_sponsor_applicant',
              status: 'pending',
              sponsorName,
              businessName: sponsorName,
              tierLabel,
              pledgeAmountUsd: pledgeDollars,
              websiteUrl,
            },
            updated_at: nowIso,
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id')
        .limit(1);

      const savedLead = !saveErr && Array.isArray(savedRows) ? savedRows[0] || null : null;
      if (!savedLead) {
        return res.status(500).json({ error: 'Failed To Record Sponsor Pledge.' });
      }

      const pendingEntry = {
        id: pledgeId,
        sponsorName,
        businessName: sponsorName,
        tierLabel,
        pledgeDollars,
        ...(websiteUrl ? { websiteUrl } : {}),
        status: 'pending',
        submittedAt: nowIso,
        leadId: savedLead.id,
      };

      const prevSlots = Array.isArray(ev.sponsor_slots)
        ? ev.sponsor_slots.filter((s) => s && typeof s === 'object')
        : [];
      const nextSlots = [...prevSlots.filter((s) => s.id !== pledgeId), pendingEntry].slice(-30);

      await adm
        .from('growth_charity_events')
        .update({
          sponsor_slots: nextSlots,
          updated_at: nowIso,
        })
        .eq('id', ev.id)
        .select('id')
        .limit(1);

      // Mirror pending pledge into growth_live_clocks __clockMeta.pending_sponsor_pledges if clock exists
      const clockRes = await Promise.resolve()
        .then(() =>
          adm
            .from('growth_live_clocks')
            .select('table_code, payout_structure')
            .eq('table_code', ev.table_code)
            .limit(1)
        )
        .catch(() => ({ data: [], error: null }));
      const clockRow = !clockRes?.error && Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;
      if (clockRow) {
        const rawPs = Array.isArray(clockRow.payout_structure) ? clockRow.payout_structure : [];
        const cleanPs = rawPs.filter((p) => p && typeof p === 'object' && !p.__clockMeta);
        const oldMeta = rawPs.find((p) => p && typeof p === 'object' && p.__clockMeta === true) || {
          __clockMeta: true,
        };
        const prevPending = Array.isArray(oldMeta.pending_sponsor_pledges)
          ? oldMeta.pending_sponsor_pledges.filter((p) => p && typeof p === 'object')
          : [];
        const nextPending = [...prevPending.filter((p) => p.id !== pledgeId), pendingEntry].slice(-30);
        await Promise.resolve()
          .then(() =>
            adm
              .from('growth_live_clocks')
              .update({
                payout_structure: [
                  ...cleanPs,
                  { ...oldMeta, __clockMeta: true, pending_sponsor_pledges: nextPending },
                ],
                updated_at: nowIso,
              })
              .eq('table_code', ev.table_code)
              .select('table_code')
              .limit(1)
          )
          .catch(() => null);
      }

      const publicPledge = sanitizePublicSponsorSlots([pendingEntry])[0];
      return res.status(200).json({
        ok: true,
        status: 'pending',
        pledgeId,
        tableCode: ev.table_code,
        slug: ev.slug,
        captureToken,
        pledge: publicPledge,
        sponsorSlots: sanitizePublicSponsorSlots(nextSlots),
      });
    }

    // ── Phase 11 #11: Host-Only 1-Tap Sponsor Approval / Rejection ──
    if (
      body.action === 'approve_guest_sponsor_pledge' ||
      body.action === 'reject_guest_sponsor_pledge'
    ) {
      const rawSlug = readFirstScalar(body.slug).toLowerCase();
      const rawCode = normalizeTableCode(readFirstScalar(body.tableCode || body.code));
      const pledgeId = readFirstScalar(body.pledgeId || body.id);
      if ((!SLUG_RE.test(rawSlug) && !rawCode) || !pledgeId) {
        return res.status(400).json({
          error: 'Valid Charity Event Slug/Table Code And pledgeId Are Required.',
        });
      }

      let spQuery = adm
        .from('growth_charity_events')
        .select('id, slug, table_code, organizer_lead_id, sponsor_pledge_count, sponsor_slots');
      if (SLUG_RE.test(rawSlug)) spQuery = spQuery.eq('slug', rawSlug);
      else spQuery = spQuery.eq('table_code', rawCode);
      const { data: evRows, error: evErr } = await spQuery.limit(1);
      const ev = !evErr && Array.isArray(evRows) ? evRows[0] || null : null;
      if (!ev || !ev.table_code) {
        return res.status(404).json({ error: 'Charity Event Not Found.' });
      }

      const hostAuth = await verifyPrimaryHostForCharityEvent(adm, ev, req, body);
      if (!hostAuth.ok) {
        return res.status(hostAuth.status).json({ error: hostAuth.error });
      }

      const slots = Array.isArray(ev.sponsor_slots)
        ? ev.sponsor_slots.filter((s) => s && typeof s === 'object')
        : [];
      const targetIdx = slots.findIndex((s) => String(s.id || '') === pledgeId);
      if (targetIdx === -1) {
        return res.status(404).json({ error: 'Pending Sponsor Pledge Not Found.' });
      }

      const targetSlot = slots[targetIdx];
      const isApprove = body.action === 'approve_guest_sponsor_pledge';
      const nextStatus = isApprove ? 'approved' : 'rejected';
      const wasAlreadyApproved = targetSlot.status === 'approved';
      const nowIso = new Date().toISOString();

      const updatedSlot = {
        ...targetSlot,
        status: nextStatus,
        ...(isApprove ? { approvedAt: nowIso, pledgedAt: targetSlot.pledgedAt || nowIso } : { rejectedAt: nowIso }),
      };
      const nextSlots = slots.map((s, idx) => (idx === targetIdx ? updatedSlot : s));

      let nextSponsorCount = Math.max(0, Number(ev.sponsor_pledge_count || 0));
      if (isApprove && !wasAlreadyApproved) {
        nextSponsorCount += 1;
      }

      await adm
        .from('growth_charity_events')
        .update({
          sponsor_slots: nextSlots,
          sponsor_pledge_count: nextSponsorCount,
          updated_at: nowIso,
        })
        .eq('id', ev.id)
        .select('id')
        .limit(1);

      // Update associated sponsor lead row for 501(c)(3) CSV accounting
      if (targetSlot.leadId) {
        const leadRes = await Promise.resolve()
          .then(() =>
            adm
              .from('growth_captured_leads')
              .select('id, tool_config')
              .eq('id', targetSlot.leadId)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null }));
        const spLead =
          !leadRes?.error && Array.isArray(leadRes?.data) ? leadRes.data[0] || null : null;
        if (spLead) {
          const prevTc =
            spLead.tool_config && typeof spLead.tool_config === 'object' && !Array.isArray(spLead.tool_config)
              ? spLead.tool_config
              : {};
          await Promise.resolve()
            .then(() =>
              adm
                .from('growth_captured_leads')
                .update({
                  seat_status: isApprove ? 'confirmed' : 'declined',
                  tool_config: {
                    ...prevTc,
                    status: nextStatus,
                    pledgeType: isApprove ? 'table_sponsor' : 'guest_sponsor_applicant',
                  },
                  updated_at: nowIso,
                })
                .eq('id', spLead.id)
                .select('id')
                .limit(1)
            )
            .catch(() => null);
        }
      }

      // Promote onto live /tv/[code] sponsor_banners when approved (or sync __clockMeta)
      const clockRow = hostAuth.clockRow;
      let nextBanners = Array.isArray(clockRow?.sponsor_banners)
        ? clockRow.sponsor_banners.filter((b) => b && typeof b === 'object')
        : [];
      if (isApprove) {
        const sponsorBannerName = String(
          updatedSlot.sponsorName || updatedSlot.businessName || 'Event Sponsor'
        ).slice(0, 100);
        const alreadyInBanners = nextBanners.some(
          (b) => String(b.businessName || '').toLowerCase() === sponsorBannerName.toLowerCase()
        );
        if (!alreadyInBanners) {
          nextBanners = [
            ...nextBanners,
            {
              businessName: sponsorBannerName,
              tableNumber: Number(updatedSlot.tableNumber) || nextBanners.length + 1,
              tagline: updatedSlot.tierLabel
                ? `${updatedSlot.tierLabel} ($${Number(updatedSlot.pledgeDollars || 0).toLocaleString('en-US')})`
                : null,
            },
          ].slice(0, 30);
        }
      }

      if (clockRow) {
        const rawPs = Array.isArray(clockRow.payout_structure) ? clockRow.payout_structure : [];
        const cleanPs = rawPs.filter((p) => p && typeof p === 'object' && !p.__clockMeta);
        const oldMeta = rawPs.find((p) => p && typeof p === 'object' && p.__clockMeta === true) || {
          __clockMeta: true,
        };
        const prevPending = Array.isArray(oldMeta.pending_sponsor_pledges)
          ? oldMeta.pending_sponsor_pledges.filter((p) => p && typeof p === 'object')
          : [];
        const nextPending = prevPending.map((p) =>
          String(p.id || '') === pledgeId ? { ...p, status: nextStatus } : p
        );
        await Promise.resolve()
          .then(() =>
            adm
              .from('growth_live_clocks')
              .update({
                sponsor_banners: nextBanners,
                payout_structure: [
                  ...cleanPs,
                  { ...oldMeta, __clockMeta: true, pending_sponsor_pledges: nextPending },
                ],
                updated_at: nowIso,
              })
              .eq('table_code', ev.table_code)
              .select('table_code')
              .limit(1)
          )
          .catch(() => null);
      } else if (isApprove) {
        await Promise.resolve()
          .then(() =>
            adm
              .from('growth_live_clocks')
              .upsert(
                {
                  table_code: ev.table_code,
                  vertical: 'charities',
                  event_title: 'Charity Poker Fundraiser',
                  sponsor_banners: nextBanners,
                  updated_at: nowIso,
                },
                { onConflict: 'table_code' }
              )
              .select('table_code')
              .limit(1)
          )
          .catch(() => null);
      }

      return res.status(200).json({
        ok: true,
        status: nextStatus,
        pledgeId,
        tableCode: ev.table_code,
        slug: ev.slug,
        sponsorPledgeCount: nextSponsorCount,
        sponsorBanners: nextBanners,
        sponsorSlots: sanitizePublicSponsorSlots(nextSlots),
      });
    }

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

    const { data: ev, error: evErr } = await onlyShownCharityListings(
      adm
        .from('growth_charity_events')
        .select('id, slug, table_code, organization_name, event_title, city, state, expected_players, rsvp_player_count, sponsor_pledge_count, online_warmup_enabled, prize_mode, sponsor_slots')
        .eq('slug', slug)
    ).maybeSingle();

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
    const scopedContactKey = isSponsor
      ? `table:${ev.table_code}:sponsor:${tableNumber}:${contact.contactKey}`
      : `table:${ev.table_code}:${contact.contactKey}`;
    const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(scopedContactKey, vertical);

    const [
      { data: existingLead, error: exErr },
      clockCapRes,
      hostCapRes,
    ] = await Promise.all([
      adm
        .from('growth_captured_leads')
        .select('id, table_code, role_type, seat_status, receipt_sent_at')
        .eq('vertical', vertical)
        .eq('contact_key', scopedContactKey)
        .maybeSingle(),
      Promise.resolve(
        adm
          .from('growth_live_clocks')
          .select('max_seats')
          .eq('table_code', ev.table_code)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
      Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select('max_seats')
          .eq('table_code', ev.table_code)
          .maybeSingle()
      ).catch(() => ({ data: null, error: null })),
    ]);

    if (exErr) {
      return res.status(500).json({ error: 'Unable To Check Existing Registration.' });
    }

    const resolvedMaxSeats = Math.max(
      2,
      Number(
        clockCapRes?.data?.max_seats ||
          hostCapRes?.data?.max_seats ||
          ev.expected_players ||
          60
      )
    );
    const maxPerTable = resolvedMaxSeats >= 2 && resolvedMaxSeats <= 10 ? resolvedMaxSeats : 9;

    let seatStatus = 'confirmed';
    let assignedTableNumber = isSponsor ? tableNumber : null;
    let assignedSeatNumber = null;
    const nowIso = new Date().toISOString();

    if (!isSponsor) {
      const { data: peers, error: peersErr } = await adm
        .from('growth_captured_leads')
        .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
        .eq('parent_table_code', ev.table_code)
        .eq('seat_status', 'confirmed')
        .neq('role_type', 'sponsor')
        .order('created_at', { ascending: true })
        .limit(500);

      const otherPeers = (!peersErr && Array.isArray(peers) ? peers : []).filter(
        (peer) => !(existingLead?.id && peer.id === existingLead.id)
      );

      if (otherPeers.length >= resolvedMaxSeats) {
        seatStatus = 'waitlist';
        assignedTableNumber = null;
        assignedSeatNumber = null;
      } else {
        seatStatus = 'confirmed';
        const peerRowByKey = new Map();
        let running = [];
        for (const peer of otherPeers) {
          const pKey = String(peer.contact_key || peer.id).trim().toLowerCase();
          peerRowByKey.set(pKey, peer);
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
        const newPlayerKey = scopedContactKey.toLowerCase();
        const drawn = assignAndBalanceMultiTableSeats({
          existingAssignments: running,
          newPlayer: {
            playerKey: newPlayerKey,
            displayName: contactName || 'Player',
          },
          maxPerTable,
        });
        assignedTableNumber = drawn.newlySeated?.tableNumber ?? 1;
        assignedSeatNumber = drawn.newlySeated?.seatNumber ?? 1;

        for (const finalSeat of drawn.assignments) {
          if (finalSeat.playerKey === newPlayerKey) continue;
          const peer = peerRowByKey.get(finalSeat.playerKey);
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
      }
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
          contact_key: scopedContactKey,
          display_name: contactName,
          organization_name: businessName || ev.organization_name,
          city: ev.city,
          state: ev.state,
          sms_opt_in: Boolean(body.smsOptIn),
          online_opt_in: Boolean(body.onlineOptIn),
          step_completed: 2,
          parent_table_code: ev.table_code,
          seat_status: seatStatus,
          assigned_table_number: assignedTableNumber,
          assigned_seat_number: assignedSeatNumber,
          landing_path: `/charity/${ev.slug}`,
          tool_config: {
            charitySlug: ev.slug,
            pledgeType: isSponsor ? 'table_sponsor' : 'player_rsvp',
            ...(isSponsor ? { tableNumber, businessName: businessName || contactName || 'Local Sponsor' } : {}),
          },
          updated_at: nowIso,
        },
        { onConflict: 'vertical,contact_key' }
      )
      .select('id, seat_status, assigned_table_number, assigned_seat_number')
      .maybeSingle();

    if (leadErr || !savedLead) {
      return res.status(500).json({ error: 'Failed To Record Registration.' });
    }

    const wasAlreadyConfirmedPlayer = Boolean(
      existingLead &&
        existingLead.role_type !== 'sponsor' &&
        existingLead.seat_status === 'confirmed'
    );
    const wasAlreadySponsor = Boolean(existingLead && existingLead.role_type === 'sponsor');
    const rsvpDelta =
      !isSponsor && seatStatus === 'confirmed' && !wasAlreadyConfirmedPlayer ? 1 : 0;
    const sponsorDelta = isSponsor && !wasAlreadySponsor ? 1 : 0;

    const sponsorSlot =
      isSponsor && !wasAlreadySponsor
        ? {
            tableNumber,
            businessName: businessName || contactName || 'Local Sponsor',
            pledgedAt: nowIso,
          }
        : null;

    let rsvpPlayerCount = Number(ev.rsvp_player_count || 0);
    let sponsorPledgeCount = Number(ev.sponsor_pledge_count || 0);
    const existingSponsorSlots = Array.isArray(ev.sponsor_slots)
      ? ev.sponsor_slots.filter((s) => s && typeof s === 'object')
      : [];
    let sponsorSlots = [...existingSponsorSlots];

    if (rsvpDelta > 0 || sponsorDelta > 0) {
      const { data: counterRes, error: rpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: ev.table_code,
        p_invite_delta: 0,
        p_rsvp_delta: rsvpDelta,
        p_sponsor_delta: sponsorDelta,
        p_sponsor_slot: sponsorSlot,
      });

      if (rpcErr || !counterRes || counterRes.ok !== true) {
        return res.status(500).json({ error: 'Registered Lead But Could Not Refresh Event Counter.' });
      }
      rsvpPlayerCount = Number(counterRes.rsvp_player_count ?? rsvpPlayerCount + rsvpDelta);
      sponsorPledgeCount = Number(counterRes.sponsor_pledge_count ?? sponsorPledgeCount + sponsorDelta);
      if (Array.isArray(counterRes.sponsor_slots)) {
        sponsorSlots = counterRes.sponsor_slots;
      } else if (sponsorSlot) {
        sponsorSlots = [...existingSponsorSlots, sponsorSlot];
      }
    } else if (isSponsor) {
      const updatedBusiness = businessName || contactName || 'Local Sponsor';
      const hasTableSlot = existingSponsorSlots.some(
        (s) => Number(s?.tableNumber) === Number(tableNumber)
      );
      sponsorSlots = hasTableSlot
        ? existingSponsorSlots.map((s) =>
            Number(s?.tableNumber) === Number(tableNumber)
              ? { ...s, businessName: updatedBusiness }
              : s
          )
        : [
            ...existingSponsorSlots,
            { tableNumber, businessName: updatedBusiness, pledgedAt: nowIso },
          ];
    }

    await sendGrowthCaptureReceipt(adm, {
      req,
      leadId: savedLead.id,
      step: 1,
      vertical,
      email: contact.email,
      phoneE164: contact.phoneE164,
      smsOptIn: Boolean(body.smsOptIn),
      contactKey: contact.contactKey,
      tableCode: ev.table_code,
      charitySlug: ev.slug,
      displayName: contactName,
      existingLead,
    }).catch(() => null);

    return res.status(200).json({
      ok: true,
      pledgeType: isSponsor ? 'table_sponsor' : 'player_rsvp',
      seatStatus: savedLead.seat_status || seatStatus,
      captureToken,
      assignedTableNumber: savedLead.assigned_table_number ?? assignedTableNumber,
      assignedSeatNumber: savedLead.assigned_seat_number ?? assignedSeatNumber,
      rsvpPlayerCount,
      sponsorPledgeCount,
      sponsorSlot:
        sponsorSlot ||
        (isSponsor
          ? {
              tableNumber,
              businessName: businessName || contactName || 'Local Sponsor',
            }
          : null),
      sponsorSlots,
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
