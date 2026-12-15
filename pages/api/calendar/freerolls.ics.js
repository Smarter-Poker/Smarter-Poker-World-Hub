/**
 * FREEROLLS CALENDAR (.ics) EXPORT ENDPOINT
 * Serves standards-compliant iCalendar (.ics) feed for Daily Free Buy freerolls
 * enriched best-effort with public Club Commander live cardroom freerolls.
 * Supports optional ?venue_id= filtering and degrades gracefully to the static
 * daily schedule when offline or if the database times out.
 */
import { buildFreerollsIcs } from '../../../src/lib/poker-near-me/calendarExport.mjs';
import { fetchLiveCommanderFreerolls } from '../freerolls/live.js';

function scalarQuery(val) {
  if (val == null) return '';
  if (Array.isArray(val)) return val.length > 0 ? String(val[0] ?? '').trim() : '';
  if (typeof val === 'object') return '';
  return String(val).trim();
}

async function fetchWithTimeout(promiseFactory, timeoutMs) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('calendar_live_fetch_timeout')), timeoutMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  });
  try {
    return await Promise.race([promiseFactory(), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createFreerollsCalendarHandler({
  fetchLive = fetchLiveCommanderFreerolls,
  timeoutMs = 2500,
} = {}) {
  return async function handler(req, res) {
    if (req?.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    try {
      const venueId = scalarQuery(req?.query?.venue_id);
      let liveFreerolls = [];
      let liveFetchFailed = false;

      try {
        const result = await fetchWithTimeout(
          () => fetchLive({ venue_id: venueId || undefined, limit: '100' }),
          timeoutMs
        );
        if (Array.isArray(result?.freerolls)) {
          liveFreerolls = result.freerolls;
        }
      } catch (_) {
        // Best-effort live enrichment: fall back cleanly to static Free Buy schedule.
        liveFreerolls = [];
        liveFetchFailed = true;
      }

      const venueName = venueId
        ? String(liveFreerolls[0]?.venue?.name || '').trim()
        : '';
      const calendarName = venueId
        ? (venueName ? `${venueName} Freerolls | Smarter.Poker` : `Venue ${venueId} Freerolls | Smarter.Poker`)
        : null;

      const icsContent = buildFreerollsIcs({
        liveFreerolls,
        includeDailyOnline: !venueId,
        calendarName,
      });
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="smarter-poker-freerolls.ics"');
      res.setHeader(
        'Cache-Control',
        liveFetchFailed
          ? 'public, s-maxage=60'
          : 'public, s-maxage=300, stale-while-revalidate=900'
      );
      return res.status(200).send(icsContent);
    } catch (error) {
      console.error('[freerolls-calendar] export error:', error?.message || error);
      return res.status(500).json({ success: false, error: 'Internal calendar export error' });
    }
  };
}

export default createFreerollsCalendarHandler();
