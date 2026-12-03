/**
 * GET / HEAD /api/trivia/nightly-calendar.ics
 *
 * Public, cacheable RFC 5545 recurring iCalendar feed for the Smarter.Poker
 * 8:00 PM America/Chicago Nightly Trivia Tournament, including a 3-minute
 * VALARM reminder (7:57 PM CT). Works across Apple Calendar, Google Calendar,
 * and Outlook even when browser Web Push is unavailable (e.g. iOS Safari tabs).
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

export function foldIcsLine(line) {
    const str = String(line ?? '');
    if (Buffer.byteLength(str, 'utf8') <= 75) return str;
    const chunks = [];
    let current = '';
    let maxBytes = 75;
    for (const ch of str) {
        const next = current + ch;
        if (Buffer.byteLength(next, 'utf8') > maxBytes && current.length > 0) {
            chunks.push(current);
            current = ` ${ch}`;
            maxBytes = 75;
        } else {
            current = next;
        }
    }
    if (current) chunks.push(current);
    return chunks.join('\r\n');
}

export function buildNightlyTriviaRecurringIcs() {
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Smarter.Poker//Nightly Trivia Tournament//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:Smarter.Poker Nightly Trivia (8 PM CT)',
        'X-WR-TIMEZONE:America/Chicago',
        'BEGIN:VTIMEZONE',
        'TZID:America/Chicago',
        'BEGIN:STANDARD',
        'DTSTART:19701101T020000',
        'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
        'TZOFFSETFROM:-0500',
        'TZOFFSETTO:-0600',
        'TZNAME:CST',
        'END:STANDARD',
        'BEGIN:DAYLIGHT',
        'DTSTART:19700308T020000',
        'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
        'TZOFFSETFROM:-0600',
        'TZOFFSETTO:-0500',
        'TZNAME:CDT',
        'END:DAYLIGHT',
        'END:VTIMEZONE',
        'BEGIN:VEVENT',
        'UID:nightly-trivia-8pm-ct@smarter.poker',
        'DTSTAMP:20261202T000000Z',
        'DTSTART;TZID=America/Chicago:20261202T200000',
        'DURATION:PT40M',
        'RRULE:FREQ=DAILY',
        'SUMMARY:Smarter.Poker Nightly Trivia Tournament (8 PM CT)',
        'DESCRIPTION:Daily 256-player bracket poker trivia tournament. First Nightly Free for new accounts, then 100 Diamonds per entry. Open https://smarter.poker/hub/trivia/tournaments before 8:00 PM CT so Round 1 opens automatically.',
        'URL:https://smarter.poker/hub/trivia/tournaments',
        'LOCATION:https://smarter.poker/hub/trivia/tournaments',
        'BEGIN:VALARM',
        'TRIGGER:-PT3M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Smarter.Poker Nightly Trivia starts in 3 minutes! Open /hub/trivia/tournaments now.',
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR',
    ];
    return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export default function handler(req, res) {
    res.setHeader('Allow', 'GET, HEAD');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-nightly-calendar-ics' })) {
        return undefined;
    }

    const ics = buildNightlyTriviaRecurringIcs();
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="smarter-poker-nightly-trivia.ics"');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(Buffer.byteLength(ics, 'utf8')));

    if (req.method === 'HEAD') {
        return res.status(200).end();
    }
    return res.status(200).send(ics);
}
