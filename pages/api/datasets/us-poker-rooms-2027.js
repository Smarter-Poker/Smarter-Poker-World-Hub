/**
 * GET /api/datasets/us-poker-rooms-2027
 * Public CC-BY-4.0 Open Dataset Export (CSV & JSON) for journalists, researchers,
 * poker vloggers, and AI search engines.
 * Uses shared getVenueStats() so counts always match verified live data.
 */
import { SNAPSHOT_VENUE_STATS } from '../../../src/lib/venueCount.mjs';
import { getVenueStats } from '../../../src/lib/server/venueStats.mjs';
import { COMMANDER_STATE_MARKETS } from '../../../src/content/commander/stateMarkets.mjs';
import { COMMANDER_CITY_MARKETS } from '../../../src/content/commander/cityMarkets.mjs';
import { COMMANDER_INTL_CITY_MARKETS } from '../../../src/content/commander/internationalCityMarkets.mjs';

const FORMULA_TRIGGER_RE = /^(?:[\s]*[=+\-@]|[\t\r])/;
const CSV_QUOTE_REQUIRED_RE = /[,"\n\r]/;

export function csvSafeCell(value) {
  const raw = value == null ? '' : String(value);
  const neutralized = FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  if (CSV_QUOTE_REQUIRED_RE.test(neutralized) || neutralized.startsWith("'")) {
    return `"${escaped}"`;
  }
  return escaped;
}

function csvRow(cells) {
  return cells.map(csvSafeCell).join(',');
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const venueStats = (await getVenueStats().catch(() => null)) || SNAPSHOT_VENUE_STATS;
  const format = String(req.query?.format || '').toLowerCase();
  const accept = String(req.headers?.accept || '').toLowerCase();
  const wantsCsv = format === 'csv' || accept.includes('text/csv');

  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Robots-Tag', 'index, follow');

  if (wantsCsv) {
    const header = csvRow(['scope', 'slug', 'name', 'region', 'url', 'license', 'source']);
    const rows = [
      ...COMMANDER_STATE_MARKETS.map((s) =>
        csvRow([
          'us_state',
          s.slug,
          s.name,
          s.code,
          `https://smarter.poker/club-commander/states/${s.slug}`,
          'CC-BY-4.0',
          'https://smarter.poker',
        ])
      ),
      ...COMMANDER_CITY_MARKETS.map((c) =>
        csvRow([
          'us_metro',
          c.slug,
          c.city,
          c.stateCode,
          `https://smarter.poker/club-commander/cities/${c.slug}`,
          'CC-BY-4.0',
          'https://smarter.poker',
        ])
      ),
      ...COMMANDER_INTL_CITY_MARKETS.map((i) =>
        csvRow([
          'intl_metro',
          i.slug,
          i.city,
          i.countryCode,
          `https://smarter.poker/club-commander/global/${i.slug}`,
          'CC-BY-4.0',
          'https://smarter.poker',
        ])
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="smarter-poker-live-rooms-2027.csv"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send([header, ...rows].join('\r\n'));
  }

  return res.status(200).json({
    dataset: 'Smarter.Poker 2027 Live Poker Room & Club Commander Market Index',
    license: 'CC-BY-4.0',
    attribution: 'Smarter.Poker (https://smarter.poker)',
    verifiedVenuesCount: venueStats.count,
    verifiedVenuesLabel: venueStats.label,
    verifiedStatesCount: venueStats.states,
    usStateMarketsCount: COMMANDER_STATE_MARKETS.length,
    usMetroMarketsCount: COMMANDER_CITY_MARKETS.length,
    internationalMetroMarketsCount: COMMANDER_INTL_CITY_MARKETS.length,
    csvDownloadUrl: 'https://smarter.poker/api/datasets/us-poker-rooms-2027?format=csv',
    usStateMarkets: COMMANDER_STATE_MARKETS.map((s) => ({
      slug: s.slug,
      name: s.name,
      code: s.code,
      url: `https://smarter.poker/club-commander/states/${s.slug}`,
    })),
    usMetroMarkets: COMMANDER_CITY_MARKETS.map((c) => ({
      slug: c.slug,
      city: c.city,
      stateCode: c.stateCode,
      url: `https://smarter.poker/club-commander/cities/${c.slug}`,
    })),
    internationalMetroMarkets: COMMANDER_INTL_CITY_MARKETS.map((i) => ({
      slug: i.slug,
      city: i.city,
      country: i.country,
      countryCode: i.countryCode,
      url: `https://smarter.poker/club-commander/global/${i.slug}`,
    })),
  });
}
