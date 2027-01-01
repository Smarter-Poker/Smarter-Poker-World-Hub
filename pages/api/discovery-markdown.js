import { plainTournamentName } from '../../src/lib/poker-near-me/dailyTournamentData.mjs';
import {
  renderDailyTournamentsMarkdown,
  renderEventsCalendarMarkdown,
  renderPokerToursMarkdown,
  renderPokerSeriesMarkdown,
  renderPokerNearMeMarkdown,
  renderLiveCashGamesMarkdown,
  renderPokerMapMarkdown,
  renderPokerRoadtripMarkdown,
  renderTournamentAlertsMarkdown,
} from '../../src/lib/seo/markdownIngestion.mjs';
import { renderWithLiveVenueStats } from '../../src/lib/server/venueStats.mjs';
import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
} from '../../src/content/guides/series2027Schedules.js';
import {
  findUsStateByParam,
  formatVenueTypeLabel,
  getActiveDailyTournamentStates,
  dailyTournamentsStatePath,
} from '../../src/lib/seo/usDailyTournamentStates.mjs';
import { requireServiceRoleKey } from '../../src/lib/server/serviceRoleKey.js';

function slugifyCity(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function renderDailyTournamentsNationalMd() {
  const states = getActiveDailyTournamentStates();
  return [
    '# U.S. Daily & Nightly Poker Tournaments Directory (2026-2027)',
    '',
    'Canonical URL: https://smarter.poker/daily-tournaments',
    'JSON API: https://smarter.poker/api/ai/daily-tournaments',
    '',
    '## Overview',
    'Live database of U.S. daily and nightly poker tournaments across casinos, card rooms, poker clubs, and charity venues with verified buy-ins, guarantees, start times, blind structures, and venue types.',
    '',
    `## Active U.S. State Schedules (${states.length} States)`,
    ...states.map(
      (s) =>
        `- **${s.name} (${s.code})**: https://smarter.poker${dailyTournamentsStatePath(s)} (Markdown: https://smarter.poker${dailyTournamentsStatePath(s)}.md | Calendar: https://smarter.poker/api/calendar/daily-tournaments.ics?state=${s.code})`
    ),
    '',
    '## Related Hubs',
    '- 2027 Major Poker Series Schedules: https://smarter.poker/poker-series/2027',
    '- Interactive Daily Tournaments Explorer: https://smarter.poker/hub/daily-tournaments',
    '- Embeddable Live Daily Tournaments Widget: https://smarter.poker/embed/daily-tournaments',
    '',
  ].join('\n');
}

async function renderDailyTournamentsStateOrCityMd(stateParam, cityParam) {
  const stateMeta = findUsStateByParam(stateParam);
  if (!stateMeta) return null;

  const normalizedCitySlug = cityParam ? slugifyCity(cityParam) : '';
  const rows = [];
  let matchedCityName = '';

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/api/discovery-markdown');
    const { createClient } = await import('../../src/lib/supabaseServerClient.js');
    const supabase = createClient(url, key);
    const { data: venues } = await supabase
      .from('poker_venues')
      .select('id, name, city, state, venue_type')
      .eq('is_active', true)
      .ilike('state', stateMeta.code)
      .limit(1000);

    const venueMap = new Map();
    const venueIds = [];
    for (const v of venues || []) {
      const id = Number(v.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      if (normalizedCitySlug && slugifyCity(v.city) !== normalizedCitySlug) continue;
      if (normalizedCitySlug && !matchedCityName && v.city) matchedCityName = v.city;
      venueIds.push(id);
      venueMap.set(id, {
        name: v.name || 'Poker Room',
        city: v.city || '',
        venueType: formatVenueTypeLabel(v.venue_type),
      });
    }

    for (let i = 0; i < venueIds.length; i += 200) {
      const { data: tRows } = await supabase
        .from('venue_daily_tournaments')
        .select('venue_id, tournament_name, day_of_week, start_time, buy_in, guaranteed, game_type')
        .in('venue_id', venueIds.slice(i, i + 200))
        .eq('is_active', true)
        .limit(1000);
      for (const t of tRows || []) {
        const v = venueMap.get(Number(t.venue_id));
        if (!v) continue;
        rows.push({
          venue: v.name,
          city: v.city,
          venueType: v.venueType,
          name: plainTournamentName(t.tournament_name) || `${t.game_type || 'NLH'} Daily`,
          day: t.day_of_week || 'Daily',
          time: t.start_time || 'TBD',
          buyIn: t.buy_in ? `$${Number(t.buy_in).toLocaleString('en-US')}` : 'See Room',
          gtd: t.guaranteed ? `$${Number(t.guaranteed).toLocaleString('en-US')}` : '-',
          game: t.game_type || 'NLH',
        });
      }
    }
  } catch {
    // Graceful fallback if DB unavailable in unit test environment
  }

  if (normalizedCitySlug && !matchedCityName) {
    matchedCityName = String(cityParam)
      .split('-')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ');
  }

  const canonicalUrl = normalizedCitySlug
    ? `https://smarter.poker/daily-tournaments/${stateMeta.slug}/${normalizedCitySlug}`
    : `https://smarter.poker/daily-tournaments/${stateMeta.slug}`;
  const heading = normalizedCitySlug
    ? `# ${matchedCityName}, ${stateMeta.name} Daily & Nightly Poker Tournaments`
    : `# ${stateMeta.name} Daily & Nightly Poker Tournaments`;

  const lines = [
    heading,
    '',
    `Canonical URL: ${canonicalUrl}`,
    `JSON API: https://smarter.poker/api/ai/daily-tournaments?state=${stateMeta.code}`,
    `iCalendar (.ics): https://smarter.poker/api/calendar/daily-tournaments.ics?state=${stateMeta.code}${normalizedCitySlug ? `&city=${encodeURIComponent(normalizedCitySlug)}` : ''}`,
    '',
    `## Active Schedule Summary (${rows.length} Listed Daily Events)`,
    '',
  ];

  if (rows.length > 0) {
    lines.push('| Day | Time | Venue | City | Type | Buy-In | Guarantee | Game |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of rows.slice(0, 80)) {
      lines.push(`| ${r.day} | ${r.time} | ${r.venue} | ${r.city} | ${r.venueType} | ${r.buyIn} | ${r.gtd} | ${r.game} |`);
    }
  } else {
    lines.push(`Live ${stateMeta.name} daily tournament schedules are updated continuously at ${canonicalUrl}.`);
  }

  lines.push('', '## Related Links');
  lines.push(`- National U.S. Daily Tournaments: https://smarter.poker/daily-tournaments`);
  lines.push(`- 2027 Major Poker Series Schedules: https://smarter.poker/poker-series/2027`);
  lines.push('');

  return { md: lines.join('\n'), canonicalUrl };
}

function renderSeries2027IndexMd() {
  return [
    '# 2027 Major U.S. Poker Series Schedules Hub',
    '',
    `Canonical URL: https://smarter.poker${SERIES_2027_BASE_PATH}`,
    'JSON API: https://smarter.poker/api/ai/series/us-calendar',
    '',
    `## All ${SERIES_2027_SCHEDULES.length} Dedicated 2027 Tournament Series Planning Hubs`,
    ...SERIES_2027_SCHEDULES.map(
      (s) =>
        `- **${s.shortName} (${s.seasonWindow})**: https://smarter.poker${SERIES_2027_BASE_PATH}/${s.slug} (Markdown: https://smarter.poker${SERIES_2027_BASE_PATH}/${s.slug}.md | Main Event: ${s.typicalMainEvent})`
    ),
    '',
    '## Related Links',
    '- U.S. Daily & Nightly Poker Tournaments: https://smarter.poker/daily-tournaments',
    '- Canonical U.S. Poker Tours API: https://smarter.poker/api/ai/tours',
    '',
  ].join('\n');
}

function renderSeries2027DetailMd(seriesSlug) {
  const normalized = String(seriesSlug || '').trim().toLowerCase();
  const s = SERIES_2027_SCHEDULES.find((item) => item.slug === normalized);
  if (!s) return null;
  const canonicalUrl = `https://smarter.poker${SERIES_2027_BASE_PATH}/${s.slug}`;
  const lines = [
    `# ${s.title}`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    `iCalendar (.ics): https://smarter.poker/api/calendar/series-2027.ics?slug=${s.slug}`,
    `Deep Strategy Guide: https://smarter.poker${s.relatedGuideHref}`,
    `JSON API: https://smarter.poker/api/ai/series/us-calendar`,
    '',
    '## Quick Facts',
    `- **Series / Tour:** ${s.tourName}`,
    `- **2027 Window:** ${s.seasonWindow}`,
    `- **Signature Regions / Venues:** ${s.signatureRegions}`,
    `- **Typical Main Event:** ${s.typicalMainEvent}`,
    `- **Side & Ring Events:** ${s.typicalSideEvents}`,
    '',
    '## Overview',
    s.keyTakeaway,
    '',
    '## 2027 Expected Quarterly Calendar',
    '| Window | Focus | Typical Main / Buy-In |',
    '| --- | --- | --- |',
    ...(s.expectedQuarters || []).map((q) => `| ${q.quarter} | ${q.focus} | ${q.typicalMain} |`),
    '',
    '## Frequently Asked Questions',
    ...(s.faqs || []).flatMap((f) => [`### ${f.q}`, f.a, '']),
  ];
  return { md: lines.join('\n'), canonicalUrl };
}

const RENDERERS = {
  'daily-tournaments': () => renderDailyTournamentsMarkdown(),
  'events-calendar': () => renderEventsCalendarMarkdown(),
  'poker-tours': () => renderPokerToursMarkdown(),
  'tours': () => renderPokerToursMarkdown({ canonicalUrl: 'https://smarter.poker/hub/poker-near-me/tours' }),
  'poker-series': () => renderPokerSeriesMarkdown(),
  'series': () => renderPokerSeriesMarkdown({ canonicalUrl: 'https://smarter.poker/hub/poker-near-me/series' }),
  'venues': () => renderPokerNearMeMarkdown({ canonicalUrl: 'https://smarter.poker/hub/poker-near-me/venues' }),
  'poker-near-me': () => renderPokerNearMeMarkdown({ canonicalUrl: 'https://smarter.poker/hub/poker-near-me' }),
  'live-games': () => renderLiveCashGamesMarkdown(),
  'map': () => renderPokerMapMarkdown(),
  'roadtrip': () => renderPokerRoadtripMarkdown(),
  'alerts': () => renderTournamentAlertsMarkdown(),
};

export default async function handler(req, res) {
  const { slug, state, city, seriesSlug } = req.query;
  const key = String(slug || '').trim().toLowerCase();

  if (key === 'daily-tournaments-national') {
    const md = await renderDailyTournamentsNationalMd();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', '<https://smarter.poker/daily-tournaments>; rel="canonical"');
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(md);
  }

  if (key === 'daily-tournaments-state' || key === 'daily-tournaments-city') {
    const result = await renderDailyTournamentsStateOrCityMd(state, key === 'daily-tournaments-city' ? city : '');
    if (!result) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(404).send('State daily tournament Markdown feed not found');
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${result.canonicalUrl}>; rel="canonical"`);
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(result.md);
  }

  if (key === 'series-2027-index') {
    const md = renderSeries2027IndexMd();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<https://smarter.poker${SERIES_2027_BASE_PATH}>; rel="canonical"`);
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(md);
  }

  if (key === 'series-2027-detail') {
    const result = renderSeries2027DetailMd(seriesSlug);
    if (!result) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(404).send('2027 poker series Markdown feed not found');
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${result.canonicalUrl}>; rel="canonical"`);
    res.setHeader('Vary', 'Accept');
    return res.status(200).send(result.md);
  }

  const render = RENDERERS[key];

  if (!render) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('Discovery hub Markdown feed not found');
  }

  // The room counts in these feeds state this read (live, or the snapshot
  // when the database cannot answer), the figure /api/ai/facts serves.
  const md = await renderWithLiveVenueStats(render);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Vary', 'Accept');
  return res.status(200).send(md);
}
