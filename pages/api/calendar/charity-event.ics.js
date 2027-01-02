/**
 * GET /api/calendar/charity-event.ics?slug=<slug>
 * ============================================================================
 * Public Charity Poker Fundraiser RFC 5545 iCalendar (.ics) Export Endpoint
 *
 * Fetches the public `growth_charity_events` row by `slug` (or uses clean
 * query fallback parameters when previewed from `/start/charity-poker`) and
 * serves a standards-compliant `VCALENDAR` / `VEVENT` `.ics` download.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  VERTICAL_CONFIG,
  buildPoweredByOrganizerUrl,
  buildTableVipVcard,
  inferVerticalFromTableCode,
  isSyntheticGrowthRecord,
  normalizeTableCode,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { formatStatedDollars, isHeadlineListingCode, onlyShownCharityListings } from '../../../src/lib/growth/publicCharityListings.mjs';

const SLUG_RE = /^[a-z0-9-]{3,80}$/;
const TABLE_CODE_VCARD_RE = /^[A-Z0-9-]{4,24}$/i;
const SITE_ORIGIN = 'https://smarter.poker';
const ALLOWED_RECURRENCES = new Set(['weekly', 'biweekly', 'monthly']);
const ICS_BYDAY_CODES = Object.freeze(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);

function scalarParam(val) {
  if (val == null) return '';
  if (Array.isArray(val)) return String(val[0] ?? '').trim();
  if (typeof val === 'object') return '';
  return String(val).trim();
}

export function escapeIcsValue(raw) {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
    .trim();
}

function parseIsoDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatIcsDate({ year, month, day }) {
  return `${String(year).padStart(4, '0')}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
}

function addUtcDays({ year, month, day }, days) {
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

function normalizeRecurrenceRule(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return ALLOWED_RECURRENCES.has(clean) ? clean : null;
}

function buildIcsRruleLine(recurrence, startParsed) {
  const norm = normalizeRecurrenceRule(recurrence);
  if (!norm) return '';
  if (norm === 'weekly') {
    const dow = new Date(
      Date.UTC(startParsed.year, startParsed.month - 1, startParsed.day)
    ).getUTCDay();
    const byDay = ICS_BYDAY_CODES[dow] || 'FR';
    return `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`;
  }
  if (norm === 'biweekly') {
    return 'RRULE:FREQ=WEEKLY;INTERVAL=2';
  }
  if (norm === 'monthly') {
    return 'RRULE:FREQ=MONTHLY';
  }
  return '';
}

const SEAT_CHECKIN_VALARM_LINES = Object.freeze([
  'BEGIN:VALARM',
  'TRIGGER:-PT60M',
  'ACTION:DISPLAY',
  'DESCRIPTION:Poker Game Night Seat Check-In Reminder',
  'END:VALARM',
]);

export function buildGameNightCalendarIcs(record = {}) {
  const tableCode =
    normalizeTableCode(record.table_code || record.tableCode || record.code) || 'HG-LIVE01';
  const vertical = inferVerticalFromTableCode(tableCode, record.vertical || 'home_games');
  const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
  const rawOrg =
    record.organization_name || record.organizationName || record.org || '';
  const hostOrOrg = String(
    rawOrg || record.display_name || record.displayName || cfg.label || 'Smarter.Poker Host'
  )
    .trim()
    .slice(0, 140);
  const title = String(
    record.event_title ||
      record.eventTitle ||
      record.title ||
      (rawOrg ? `${hostOrOrg} Poker Night` : `${cfg.label} (${tableCode})`)
  )
    .trim()
    .slice(0, 160);
  const locationRaw = [record.city, record.state].filter(Boolean).join(', ');

  const fallbackDateObj = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const fallbackIso = fallbackDateObj.toISOString().slice(0, 10);
  const startParsed =
    parseIsoDate(record.event_date || record.eventDate || record.date) ||
    parseIsoDate(fallbackIso);
  const endParsed = addUtcDays(startParsed, 1);

  const scanUrl = `${SITE_ORIGIN}/table-scan/${encodeURIComponent(tableCode)}`;
  const tvUrl = `${SITE_ORIGIN}/tv/${encodeURIComponent(tableCode)}`;
  const poweredByUrl = buildPoweredByOrganizerUrl({
    surface: 'ics',
    vertical,
    code: tableCode,
  });
  const rruleLine = buildIcsRruleLine(record.recurrence_rule || record.recurrence, startParsed);
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;

  const descriptionLines = [
    `${title} (Table ${tableCode})`,
    `Organizer: ${hostOrOrg}`,
    locationRaw ? `Location: ${locationRaw}` : '',
    `Seat Check-In & Mobile Pocket Blind Clock: ${scanUrl}`,
    `Live 4K TV Blind Clock: ${tvUrl}`,
    `Powered By Smarter.Poker: ${poweredByUrl}`,
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter Software//Smarter.Poker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsValue(title)}`,
    'BEGIN:VEVENT',
    `UID:table-${tableCode.toLowerCase()}@smarter.poker`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(startParsed)}`,
    `DTEND;VALUE=DATE:${formatIcsDate(endParsed)}`,
    rruleLine,
    `SUMMARY:${escapeIcsValue(title)}`,
    `DESCRIPTION:${escapeIcsValue(descriptionLines.join('\n'))}`,
    locationRaw ? `LOCATION:${escapeIcsValue(locationRaw)}` : '',
    `URL:${scanUrl}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    ...SEAT_CHECKIN_VALARM_LINES,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return `${lines.join('\r\n')}\r\n`;
}

export function buildCharityEventIcs(event = {}) {
  const slug = SLUG_RE.test(String(event.slug || '').toLowerCase())
    ? String(event.slug).toLowerCase()
    : 'charity-poker-night';
  const orgName = String(event.organization_name || 'Charity Poker Fundraiser').trim().slice(0, 140);
  const title = String(event.event_title || `${orgName} Charity Poker Night`).trim().slice(0, 160);
  const locationRaw = [event.city, event.state].filter(Boolean).join(', ');
  const buyin = formatStatedDollars(event.suggested_buyin_dollars);
  const sponsor = formatStatedDollars(event.table_sponsor_dollars);
  const prizeNote =
    event.prize_mode === 'prize_in_kind'
      ? 'Prize Format: 100% Donated Non-Cash Prizes'
      : buyin && `Suggested Donation Buy-In: ${buyin}`;

  const fallbackDateObj = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const fallbackIso = fallbackDateObj.toISOString().slice(0, 10);
  const startParsed = parseIsoDate(event.event_date) || parseIsoDate(fallbackIso);
  const endParsed = addUtcDays(startParsed, 1);

  const eventUrl = new URL(`/charity/${encodeURIComponent(slug)}`, SITE_ORIGIN).href;
  const tableCode = String(event.table_code || '').trim().toUpperCase();
  const poweredByUrl = buildPoweredByOrganizerUrl({
    surface: 'ics',
    vertical: 'charities',
    code: tableCode,
  });
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;

  const descriptionLines = [
    `${title} - Benefiting ${orgName}`,
    prizeNote,
    sponsor && `Table Sponsorship Tier: ${sponsor}`,
    locationRaw ? `Location: ${locationRaw}` : '',
    `RSVP, Sponsor A Table & Live Schedule: ${eventUrl}`,
    `Powered By Smarter.Poker - Run Your Own Free Fundraiser: ${poweredByUrl}`,
  ].filter(Boolean);

  const rruleLine = buildIcsRruleLine(event.recurrence_rule || event.recurrence, startParsed);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter Software//Smarter.Poker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsValue(title)}`,
    'BEGIN:VEVENT',
    `UID:charity-${slug}@smarter.poker`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(startParsed)}`,
    `DTEND;VALUE=DATE:${formatIcsDate(endParsed)}`,
    rruleLine,
    `SUMMARY:${escapeIcsValue(title)}`,
    `DESCRIPTION:${escapeIcsValue(descriptionLines.join('\n'))}`,
    locationRaw ? `LOCATION:${escapeIcsValue(locationRaw)}` : '',
    `URL:${eventUrl}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    ...SEAT_CHECKIN_VALARM_LINES,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return `${lines.join('\r\n')}\r\n`;
}

export default async function handler(req, res) {
  res.setHeader('Allow', 'GET');
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const rawFormat = scalarParam(req.query?.format).toLowerCase();
    const rawSlug = scalarParam(req.query?.slug).toLowerCase();
    const rawCodeInput = scalarParam(req.query?.code || req.query?.tableCode).toUpperCase();
    const normalizedQueryCode = normalizeTableCode(rawCodeInput);
    const queryRecurrence = normalizeRecurrenceRule(scalarParam(req.query?.recurrence));

    let headlineCode = false;
    try {
      const adm = rawCodeInput ? getServiceSupabase() : null;
      headlineCode = Boolean(adm && (await isHeadlineListingCode(adm, rawCodeInput)));
    } catch {
      /* the reads below degrade the same way when the database is unavailable */
    }
    if (headlineCode) {
      return res.status(404).json({ error: 'Charity Event Not Found.' });
    }

    if (rawFormat === 'vcf') {
      const rawCode = rawCodeInput;
      let vcfCode = TABLE_CODE_VCARD_RE.test(rawCode) ? rawCode : '';
      let vcfTitle = scalarParam(req.query?.title || req.query?.org);

      if ((rawSlug && SLUG_RE.test(rawSlug)) || vcfCode) {
        try {
          const adm = getServiceSupabase();
          if (adm) {
            if (rawSlug && SLUG_RE.test(rawSlug)) {
              const { data, error } = await onlyShownCharityListings(
                adm
                  .from('growth_charity_events')
                  .select('slug, table_code, event_title, organization_name')
                  .eq('slug', rawSlug)
              ).maybeSingle();
              if (!error && data && !isSyntheticGrowthRecord(data)) {
                if (!vcfCode && data.table_code) vcfCode = String(data.table_code).trim().toUpperCase();
                if (!vcfTitle) vcfTitle = data.event_title || data.organization_name || '';
              }
            }
            if (vcfCode && !vcfTitle) {
              const [leadVcfRes, clockVcfRes] = await Promise.all([
                Promise.resolve(
                  adm
                    .from('growth_captured_leads')
                    .select('organization_name')
                    .eq('table_code', vcfCode)
                    .limit(1)
                ).catch(() => ({ data: [] })),
                Promise.resolve(
                  adm
                    .from('growth_live_clocks')
                    .select('event_title')
                    .eq('table_code', vcfCode)
                    .limit(1)
                ).catch(() => ({ data: [] })),
              ]);
              const clockRow = Array.isArray(clockVcfRes?.data) ? clockVcfRes.data[0] : null;
              const leadRow = Array.isArray(leadVcfRes?.data) ? leadVcfRes.data[0] : null;
              vcfTitle =
                clockRow?.event_title ||
                leadRow?.organization_name ||
                '';
            }
          }
        } catch {
          /* fallback to query params */
        }
      }

      const resolvedCode = vcfCode || 'HG-LIVE01';
      const smsPhone = String(
        process.env.TWILIO_FROM_NUMBER ||
          process.env.NEXT_PUBLIC_GROWTH_SMS_NUMBER ||
          process.env.TWILIO_PHONE_NUMBER ||
          ''
      ).trim();
      const scanUrl = new URL(`/table-scan/${encodeURIComponent(resolvedCode)}`, SITE_ORIGIN).href;
      const vcardPayload = buildTableVipVcard({
        tableCode: resolvedCode,
        eventTitle: vcfTitle || `Smarter.Poker Table ${resolvedCode}`,
        smsPhone,
        scanUrl,
      });

      res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="smarter-poker-table-${resolvedCode}.vcf"`
      );
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
      return res.status(200).send(vcardPayload);
    }

    const hasPreviewParams = Boolean(
      scalarParam(req.query?.title) ||
      scalarParam(req.query?.org) ||
      scalarParam(req.query?.date) ||
      scalarParam(req.query?.preview) === '1'
    );

    // Universal ?code=<TABLE_CODE> recurring / one-off game-night .ics across all 8 verticals
    if (rawCodeInput && !rawSlug) {
      if (!normalizedQueryCode) {
        return res.status(400).json({ error: 'Invalid Table Code.' });
      }

      let charityByCode = null;
      let leadByCode = null;
      let clockByCode = null;
      let dbChecked = false;

      try {
        const adm = getServiceSupabase();
        if (adm) {
          dbChecked = true;
          const [chRes, leadRes, clockRes] = await Promise.all([
            Promise.resolve(
              onlyShownCharityListings(
                adm
                  .from('growth_charity_events')
                  .select(
                    'slug, table_code, organization_name, event_title, city, state, event_date, suggested_buyin_dollars, table_sponsor_dollars, duration_hours, prize_mode, is_public'
                  )
                  .eq('table_code', normalizedQueryCode)
              ).limit(1)
            ).catch(() => ({ data: [], error: null })),
            Promise.resolve(
              adm
                .from('growth_captured_leads')
                .select(
                  'table_code, vertical, organization_name, event_date, recurrence_rule, tool_config'
                )
                .eq('table_code', normalizedQueryCode)
                .limit(1)
            ).catch(() => ({ data: [], error: null })),
            Promise.resolve(
              adm
                .from('growth_live_clocks')
                .select(
                  'table_code, vertical, event_title, league_city, league_state, championship_date'
                )
                .eq('table_code', normalizedQueryCode)
                .limit(1)
            ).catch(() => ({ data: [], error: null })),
          ]);

          charityByCode = Array.isArray(chRes?.data) ? chRes.data[0] || null : chRes?.data || null;
          leadByCode = Array.isArray(leadRes?.data) ? leadRes.data[0] || null : leadRes?.data || null;
          clockByCode = Array.isArray(clockRes?.data) ? clockRes.data[0] || null : clockRes?.data || null;
          if (charityByCode && isSyntheticGrowthRecord(charityByCode)) charityByCode = null;
          if (leadByCode && isSyntheticGrowthRecord(leadByCode)) leadByCode = null;
          if (clockByCode && isSyntheticGrowthRecord(clockByCode)) clockByCode = null;
        }
      } catch {
        dbChecked = false;
      }

      if (dbChecked && !charityByCode && !leadByCode && !clockByCode && !hasPreviewParams) {
        return res.status(404).json({ error: 'Table Calendar Event Not Found.' });
      }

      const leadTc =
        leadByCode?.tool_config &&
        typeof leadByCode.tool_config === 'object' &&
        !Array.isArray(leadByCode.tool_config)
          ? leadByCode.tool_config
          : {};
      const resolvedRecurrence =
        queryRecurrence ||
        normalizeRecurrenceRule(leadByCode?.recurrence_rule) ||
        normalizeRecurrenceRule(leadTc.recurrenceRule);
      const inferredVert = inferVerticalFromTableCode(
        normalizedQueryCode,
        leadTc.verticalSubtype === 'creators'
          ? 'creators'
          : leadByCode?.vertical || clockByCode?.vertical || 'home_games'
      );

      const gameNightPayload = buildGameNightCalendarIcs({
        table_code: normalizedQueryCode,
        vertical: inferredVert,
        event_title:
          scalarParam(req.query?.title) ||
          clockByCode?.event_title ||
          charityByCode?.event_title ||
          null,
        organization_name:
          scalarParam(req.query?.org) ||
          charityByCode?.organization_name ||
          leadByCode?.organization_name ||
          null,
        city:
          scalarParam(req.query?.city) ||
          charityByCode?.city ||
          clockByCode?.league_city ||
          null,
        state:
          scalarParam(req.query?.state) ||
          charityByCode?.state ||
          clockByCode?.league_state ||
          null,
        event_date:
          scalarParam(req.query?.date) ||
          charityByCode?.event_date ||
          leadByCode?.event_date ||
          clockByCode?.championship_date ||
          null,
        recurrence_rule: resolvedRecurrence,
      });

      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="smarter-poker-${normalizedQueryCode.toLowerCase()}.ics"`
      );
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
      return res.status(200).send(gameNightPayload);
    }

    if (!rawSlug && !hasPreviewParams) {
      return res.status(400).json({ error: 'Provide A Valid Charity Event Slug.' });
    }
    if (rawSlug && !SLUG_RE.test(rawSlug)) {
      return res.status(400).json({ error: 'Invalid Charity Event Slug.' });
    }

    let dbEvent = null;
    if (rawSlug) {
      try {
        const adm = getServiceSupabase();
        if (adm) {
          const { data, error } = await onlyShownCharityListings(
            adm
              .from('growth_charity_events')
              .select(
                'slug, table_code, organization_name, event_title, city, state, event_date, suggested_buyin_dollars, table_sponsor_dollars, duration_hours, prize_mode, is_public'
              )
              .eq('slug', rawSlug)
          ).maybeSingle();
          if (!error && data && !isSyntheticGrowthRecord(data)) {
            dbEvent = data;
          } else if (!error && (!data || isSyntheticGrowthRecord(data)) && !hasPreviewParams) {
            return res.status(404).json({ error: 'Charity Event Not Found.' });
          }
        }
      } catch {
        /* degrade cleanly to preview parameters when DB is unavailable */
      }
    }

    const effectiveSlug = dbEvent?.slug || rawSlug || 'charity-poker-night';
    const baseEventRecord = dbEvent || {
      slug: effectiveSlug,
      organization_name: scalarParam(req.query?.org) || 'Charity Poker Fundraiser',
      event_title: scalarParam(req.query?.title) || 'Annual Charity Poker Night',
      city: scalarParam(req.query?.city) || null,
      state: scalarParam(req.query?.state) || null,
      event_date: scalarParam(req.query?.date) || null,
      suggested_buyin_dollars: Number(scalarParam(req.query?.buyin)) || null,
      table_sponsor_dollars: Number(scalarParam(req.query?.sponsor)) || null,
      prize_mode: scalarParam(req.query?.prizeMode) === 'prize_in_kind' ? 'prize_in_kind' : 'cash_split',
    };
    // A calendar entry needs a day, and a saved event without one has no day to give.
    if (dbEvent && !parseIsoDate(dbEvent.event_date)) {
      return res.status(404).json({ error: 'This Event Has No Date Yet.' });
    }
    const eventRecord = queryRecurrence
      ? { ...baseEventRecord, recurrence_rule: queryRecurrence }
      : baseEventRecord;

    const icsPayload = buildCharityEventIcs(eventRecord);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${effectiveSlug}.ics"`);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    return res.status(200).send(icsPayload);
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Calendar Export Error' });
    }
  }
}
