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
import { buildPoweredByOrganizerUrl } from '../../../src/lib/growth/pokerLeadEngine.mjs';

const SLUG_RE = /^[a-z0-9-]{2,80}$/;
const SITE_ORIGIN = 'https://smarter.poker';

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

export function buildCharityEventIcs(event = {}) {
  const slug = SLUG_RE.test(String(event.slug || '').toLowerCase())
    ? String(event.slug).toLowerCase()
    : 'charity-poker-night';
  const orgName = String(event.organization_name || 'Charity Poker Fundraiser').trim().slice(0, 140);
  const title = String(event.event_title || `${orgName} Charity Poker Night`).trim().slice(0, 160);
  const locationRaw = [event.city, event.state].filter(Boolean).join(', ');
  const buyin = Number(event.suggested_buyin_dollars) > 0 ? Number(event.suggested_buyin_dollars) : 100;
  const sponsor = Number(event.table_sponsor_dollars) > 0 ? Number(event.table_sponsor_dollars) : 250;
  const prizeNote =
    event.prize_mode === 'prize_in_kind'
      ? 'Prize Format: 100% Donated Non-Cash Prizes'
      : `Suggested Donation Buy-In: $${buyin}`;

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
    `Table Sponsorship Tier: $${sponsor}`,
    locationRaw ? `Location: ${locationRaw}` : '',
    `RSVP, Sponsor A Table & Live Schedule: ${eventUrl}`,
    `Powered By Smarter.Poker - Run Your Own Free Fundraiser: ${poweredByUrl}`,
  ].filter(Boolean);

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
    `SUMMARY:${escapeIcsValue(title)}`,
    `DESCRIPTION:${escapeIcsValue(descriptionLines.join('\n'))}`,
    locationRaw ? `LOCATION:${escapeIcsValue(locationRaw)}` : '',
    `URL:${eventUrl}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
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
    const rawSlug = scalarParam(req.query?.slug).toLowerCase();
    const hasPreviewParams = Boolean(
      scalarParam(req.query?.title) ||
      scalarParam(req.query?.org) ||
      scalarParam(req.query?.date) ||
      scalarParam(req.query?.preview) === '1'
    );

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
          const { data, error } = await adm
            .from('growth_charity_events')
            .select(
              'slug, table_code, organization_name, event_title, city, state, event_date, suggested_buyin_dollars, table_sponsor_dollars, duration_hours, prize_mode, is_public'
            )
            .eq('slug', rawSlug)
            .eq('is_public', true)
            .maybeSingle();
          if (!error && data) {
            dbEvent = data;
          } else if (!error && !data && !hasPreviewParams) {
            return res.status(404).json({ error: 'Charity Event Not Found.' });
          }
        }
      } catch {
        /* degrade cleanly to preview parameters when DB is unavailable */
      }
    }

    const effectiveSlug = dbEvent?.slug || rawSlug || 'charity-poker-night';
    const eventRecord = dbEvent || {
      slug: effectiveSlug,
      organization_name: scalarParam(req.query?.org) || 'Charity Poker Fundraiser',
      event_title: scalarParam(req.query?.title) || 'Annual Charity Poker Night',
      city: scalarParam(req.query?.city) || null,
      state: scalarParam(req.query?.state) || null,
      event_date: scalarParam(req.query?.date) || null,
      suggested_buyin_dollars: Number(scalarParam(req.query?.buyin)) || 100,
      table_sponsor_dollars: Number(scalarParam(req.query?.sponsor)) || 250,
      prize_mode: scalarParam(req.query?.prizeMode) === 'prize_in_kind' ? 'prize_in_kind' : 'cash_split',
    };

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
