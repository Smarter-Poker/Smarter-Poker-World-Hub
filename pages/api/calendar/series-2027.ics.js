/**
 * /api/calendar/series-2027.ics
 * RFC 5545 iCalendar planning feed for all 12 dedicated 2027 U.S. Major Poker Series Hubs.
 */
import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
} from '../../../src/content/guides/series2027Schedules.js';

const QUARTER_START = {
  Q1: '20270115',
  Q2: '20270415',
  Q3: '20270715',
  Q4: '20271015',
};

function escapeIcs(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export default function handler(req, res) {
  const slugParam = req.query?.slug ? String(req.query.slug).trim().toLowerCase() : '';
  const targets = slugParam
    ? SERIES_2027_SCHEDULES.filter((item) => item.slug === slugParam)
    : SERIES_2027_SCHEDULES;

  if (targets.length === 0) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('2027 poker series schedule not found');
  }

  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const calTitle =
    targets.length === 1
      ? `${targets[0].shortName} Schedule - Smarter.Poker`
      : '2027 Major U.S. Poker Series Calendar - Smarter.Poker';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//2027 US Poker Series Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calTitle)}`,
  ];

  for (const s of targets) {
    const canonicalUrl = `https://smarter.poker${SERIES_2027_BASE_PATH}/${s.slug}`;
    (s.expectedQuarters || []).forEach((q, idx) => {
      const qCode = String(q.quarter || '').slice(0, 2).toUpperCase();
      const dtStart = QUARTER_START[qCode] || ['20270215', '20270515', '20270815', '20271115'][idx % 4];
      lines.push(
        'BEGIN:VEVENT',
        `UID:sp-2027-${s.slug}-q${idx + 1}@smarter.poker`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${dtStart}`,
        `SUMMARY:${escapeIcs(`${s.shortName} (${q.quarter}): ${q.typicalMain}`)}`,
        `LOCATION:${escapeIcs(s.signatureRegions)}`,
        `DESCRIPTION:${escapeIcs(`${q.focus} | Main Event: ${s.typicalMainEvent} | Live updates: ${canonicalUrl}`)}`,
        `URL:${canonicalUrl}`,
        'END:VEVENT'
      );
    });
  }

  lines.push('END:VCALENDAR', '');

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `inline; filename="smarter-poker-${slugParam || 'all-2027-poker-series'}.ics"`
  );
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  return res.status(200).send(lines.join('\r\n'));
}
