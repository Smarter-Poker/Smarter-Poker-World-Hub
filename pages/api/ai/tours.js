import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getMergedToursData } from '../poker/tours';

/**
 * Public AI Agent U.S. Poker Tours API
 * GET /api/ai/tours?query=WSOP&traveling=true
 *
 * Zero-auth structured JSON endpoint returning every canonical U.S. traveling
 * poker tour and premier casino poker series with stops, buy-in ranges, regions,
 * official websites, and canonical Smarter.Poker tour URLs.
 */
export default async function handler(req, res) {
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');

  const rawQuery = Array.isArray(req.query.query) ? req.query.query[0] : req.query.query;
  const rawTraveling = Array.isArray(req.query.traveling) ? req.query.traveling[0] : req.query.traveling;
  const query = String(rawQuery || '').trim().toLowerCase();
  const excludeStationary = rawTraveling === 'true';

  try {
    const { tours } = await getMergedToursData(excludeStationary);
    const filtered = query
      ? tours.filter((t) => {
          const hay = [
            t.tour_code,
            t.tour_name,
            t.headquarters,
            ...(Array.isArray(t.regions) ? t.regions : []),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(query);
        })
      : tours;

    const data = filtered.map((t) => ({
      tourCode: t.tour_code,
      tourName: t.tour_name,
      tourType: t.tour_type || null,
      isTraveling: Boolean(t.is_traveling),
      officialWebsite: t.official_website || null,
      headquarters: t.headquarters || null,
      established: t.established || null,
      typicalBuyins: t.typical_buyins || t.typical_buyin_range || null,
      regions: Array.isArray(t.regions) ? t.regions : [],
      stopsCount: Array.isArray(t.stops_2026) ? t.stops_2026.length : 0,
      eventsCount: Number(t.events_count) || 0,
      url: t.detail_path
        ? `https://smarter.poker${t.detail_path}`
        : `https://smarter.poker/hub/tours/${encodeURIComponent(String(t.tour_code || ''))}`,
    }));

    return res.status(200).json({
      success: true,
      directoryUrl: 'https://smarter.poker/hub/poker-tours',
      count: data.length,
      data,
    });
  } catch {
    return res.status(500).json({ success: false, error: 'Poker tours directory is unavailable' });
  }
}
