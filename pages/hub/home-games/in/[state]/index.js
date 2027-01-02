// pages/hub/home-games/in/[state]/index.js
//
// State-level SEO landing for /hub/home-games/in/[state].
// Accepts either a 2-letter code ('nv') or the full name ('nevada') and
// 308-redirects the latter to the canonical 2-letter URL.
//
// Content:
//   - Title + meta description scoped to the state
//   - ItemList JSON-LD of every public home game in the state
//   - Card grid of games, ordered by member_count DESC then name ASC
//   - Side list of cities with their own drill-down links
//   - Breadcrumbs + neighbor-state suggestions for internal linking

import { serviceRoleKeyOrNull } from '../../../../../src/lib/server/serviceRoleKey';
import Head from 'next/head';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import {
  stateSlugToCode,
  stateCodeToName,
  stateCodeToSlug,
  cityTitleToSlug,
  US_STATES_BY_CODE,
  isGroupPubliclyVisible,
} from '../../../../../src/lib/home-games/locationUtils';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import LookingForGame from '../../../../../src/components/home-games/LookingForGame';
import { OrganizerMark } from '../../../../../src/components/poker-near-me/NearestRooms';
import ImportedHomeGames, { LeagueShell } from '../../../../../src/components/home-games/ImportedHomeGames';
import FaqSection from '../../../../../src/components/seo/FaqSection';
import HomeGameSeoFooterKit from '../../../../../src/components/home-games/HomeGameSeoFooterKit';
import { isHomeGameStatePageIndexable } from '../../../../../src/lib/seo/homeGameIndexing.mjs';
import PokerNearMeFamilyNav from '../../../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import { firstThatFits } from '../../../../../src/lib/seo/titleFit';
import { safeImageUrl } from '../../../../../src/lib/security/imageHosts.js';
import {
  fetchAllHomeGameDirectoryRows,
  fetchHomeGameGroupsInChunks,
  homeGameDirectoryUnavailable,
  publicGameLeagues,
  publicGameTowns,
} from '../../../../../src/lib/home-games/geoDirectoryServer.mjs';

// isGroupPubliclyVisible now lives in locationUtils (audit M-4) — it was
// copy-pasted byte-identically into three geo pages and MISSING from the
// sitemap, which is how the sitemap ended up advertising 404s.

// Land-border adjacency (plus the closest mainland states for AK/HI, which
// have none). Used for the "Nearby states" internal-linking block — the old
// code sliced the first eight entries of US_STATES_BY_CODE, so every state
// page in the country linked to the same alphabetical head (Alabama, Alaska,
// Arizona, ...) regardless of where the reader actually was.
const NEIGHBOR_STATES = {
  AL: ['FL', 'GA', 'TN', 'MS'],
  AK: ['WA', 'OR', 'CA', 'HI'],
  AZ: ['CA', 'NV', 'UT', 'CO', 'NM'],
  AR: ['MO', 'TN', 'MS', 'LA', 'TX', 'OK'],
  CA: ['OR', 'NV', 'AZ'],
  CO: ['WY', 'NE', 'KS', 'OK', 'NM', 'UT'],
  CT: ['NY', 'MA', 'RI'],
  DE: ['MD', 'PA', 'NJ'],
  DC: ['MD', 'VA'],
  FL: ['GA', 'AL'],
  GA: ['FL', 'AL', 'TN', 'NC', 'SC'],
  HI: ['CA', 'WA', 'NV', 'AZ'],
  ID: ['WA', 'OR', 'NV', 'UT', 'WY', 'MT'],
  IL: ['WI', 'IA', 'MO', 'KY', 'IN'],
  IN: ['IL', 'KY', 'OH', 'MI'],
  IA: ['MN', 'WI', 'IL', 'MO', 'NE', 'SD'],
  KS: ['NE', 'MO', 'OK', 'CO'],
  KY: ['IN', 'OH', 'WV', 'VA', 'TN', 'MO', 'IL'],
  LA: ['TX', 'AR', 'MS'],
  ME: ['NH', 'MA', 'VT'],
  MD: ['DE', 'PA', 'WV', 'VA', 'DC'],
  MA: ['RI', 'CT', 'NY', 'NH', 'VT'],
  MI: ['WI', 'IN', 'OH'],
  MN: ['WI', 'IA', 'SD', 'ND'],
  MS: ['LA', 'AR', 'TN', 'AL'],
  MO: ['IA', 'IL', 'KY', 'TN', 'AR', 'OK', 'KS', 'NE'],
  MT: ['ID', 'WY', 'SD', 'ND'],
  NE: ['SD', 'IA', 'MO', 'KS', 'CO', 'WY'],
  NV: ['CA', 'OR', 'ID', 'UT', 'AZ'],
  NH: ['ME', 'MA', 'VT'],
  NJ: ['NY', 'PA', 'DE'],
  NM: ['AZ', 'UT', 'CO', 'OK', 'TX'],
  NY: ['NJ', 'PA', 'CT', 'MA', 'VT'],
  NC: ['VA', 'TN', 'GA', 'SC'],
  ND: ['MN', 'SD', 'MT'],
  OH: ['MI', 'IN', 'KY', 'WV', 'PA'],
  OK: ['KS', 'MO', 'AR', 'TX', 'NM', 'CO'],
  OR: ['WA', 'ID', 'NV', 'CA'],
  PA: ['NY', 'NJ', 'DE', 'MD', 'WV', 'OH'],
  RI: ['CT', 'MA'],
  SC: ['GA', 'NC'],
  SD: ['ND', 'MN', 'IA', 'NE', 'WY', 'MT'],
  TN: ['KY', 'VA', 'NC', 'GA', 'AL', 'MS', 'AR', 'MO'],
  TX: ['NM', 'OK', 'AR', 'LA'],
  UT: ['ID', 'WY', 'CO', 'NM', 'AZ', 'NV'],
  VT: ['NY', 'NH', 'MA'],
  VA: ['NC', 'TN', 'KY', 'WV', 'MD', 'DC'],
  WA: ['ID', 'OR'],
  WV: ['OH', 'PA', 'MD', 'VA', 'KY'],
  WI: ['MN', 'IA', 'IL', 'MI'],
  WY: ['MT', 'SD', 'NE', 'CO', 'UT', 'ID'],
};

// PostgREST `in.(...)` filters ride in the query string — chunk the id list.
const GROUP_ID_CHUNK = 400;

// Resolve which of `codes` actually have at least one publicly-visible home
// game, so the sidebar never links to a "Be the first to host" dead end.
async function countVisibleGamesByState(supabase, codes) {
  const counts = new Map();
  if (!codes || codes.length === 0) return counts;

  const pageResult = await fetchAllHomeGameDirectoryRows((from, to) => supabase
    .from('social_pages')
    .select('id, location_state, linked_entity_id')
    .eq('page_type', 'home_game')
    .eq('is_public', true)
    .in('location_state', codes)
    .order('id', { ascending: true })
    .range(from, to));
  if (pageResult.error || !pageResult.complete) {
    throw pageResult.error || new Error('Neighbor Home Game Query Was Incomplete');
  }
  const nPages = pageResult.rows;
  if (nPages.length === 0) return counts;

  const groupResult = await fetchHomeGameGroupsInChunks(
    nPages.map(p => p.linked_entity_id).filter(Boolean),
    (ids) => supabase
      .from('commander_home_groups')
      .select('id, is_active, is_private, inactivity_hidden_sent_at')
      .in('id', ids),
    { chunkSize: GROUP_ID_CHUNK },
  );
  if (groupResult.error || !groupResult.complete) {
    throw groupResult.error || new Error('Neighbor Home Game Group Query Was Incomplete');
  }
  const groupMap = Object.fromEntries(groupResult.rows.map(g => [String(g.id), g]));

  for (const p of nPages) {
    if (!isGroupPubliclyVisible(groupMap[String(p.linked_entity_id)])) continue;
    const c = String(p.location_state || '').toUpperCase();
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  return counts;
}

export async function getServerSideProps({ params, req, res, query }) {
  const raw = params?.state;
  // /hub/home-games/in/league lists every poker league with a page of its own.
  if (raw === 'league') {
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
    try {
      const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKeyOrNull('page:hub/home-games/in/league'));
      const { organizerLogo } = await import('../../../../../src/lib/home-games/foundGames.mjs');
      return { props: { leagues: (await publicGameLeagues(db)).map((league) => ({ ...league, logo: organizerLogo(league.organizer) })) } };
    } catch (error) {
      console.warn('[home-games/in/league] fetch failed:', error?.message || error);
      return homeGameDirectoryUnavailable(res, { leagues: [] });
    }
  }
  const code = stateSlugToCode(raw);

  // Unknown state slug -> real 404
  if (!code) return { notFound: true };

  // If the user typed 'nevada' instead of 'nv', redirect permanently
  // to the canonical short form.
  if (raw.toLowerCase() !== code.toLowerCase()) {
    return {
      redirect: {
        destination: `/hub/home-games/in/${code.toLowerCase()}`,
        permanent: true,
      },
    };
  }

  res.setHeader('Vary', 'Accept');
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:hub/home-games/in/[state]/index');
  const unavailableProps = {
    stateCode: code,
    stateName: stateCodeToName(code),
    stateSlug: stateCodeToSlug(code),
    games: [],
    cities: [],
    neighborStates: [],
  };
  // Match the query failure path when credentials are unavailable. Supabase's
  // constructor throws before it can return an error object, so this explicit
  // guard prevents a framework 500 while preserving the canonical state page.
  if (!url || !key) {
    console.warn(`[home-games/in/${code}] Supabase configuration unavailable`);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  let supabase;
  try {
    supabase = createClient(url, key);
  } catch (error) {
    console.warn(`[home-games/in/${code}] Supabase client creation failed:`, error?.message || error);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }

  // Fetch public home_game social_pages + join to commander_home_groups
  // via linked_entity_id for stakes/frequency/member_count/coords.
  const pageResult = await fetchAllHomeGameDirectoryRows((from, to) => supabase
    .from('social_pages')
    .select(`
      id,
      name,
      slug,
      description,
      location_city,
      location_state,
      avatar_url,
      cover_url,
      follower_count,
      linked_entity_id,
      created_at
    `)
    .eq('page_type', 'home_game')
    .eq('is_public', true)
    // social_pages.slug is nullable. A null slug produced cards and JSON-LD
    // ListItems pointing at /hub/home-games/null, which the public API 404s.
    .not('slug', 'is', null)
    .eq('location_state', code)
    .order('id', { ascending: true })
    .range(from, to));

  if (pageResult.error || !pageResult.complete) {
    console.warn(`[home-games/in/${code}] fetch failed:`, pageResult.error?.message || 'incomplete response');
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  const pages = pageResult.rows;

  // Fetch matching groups for the enrichment (stakes, frequency, etc.)
  const groupIds = pages.map(p => p.linked_entity_id).filter(Boolean);
  let groupMap = {};
  if (groupIds.length > 0) {
    const groupResult = await fetchHomeGameGroupsInChunks(
      groupIds,
      (ids) => supabase
        .from('commander_home_groups')
        // PRIVACY (audit 2026-08-12, finding C-2): latitude/longitude are
        // deliberately NOT selected. They are a host's home address, they were
        // never rendered by this page, and Next.js serialises every prop into
        // __NEXT_DATA__ in the HTML, so selecting them published raw home
        // coordinates on a page built specifically to be crawled and cached.
        // Do not re-add them.
        .select('id, default_game_type, default_stakes, typical_buyin_min, typical_buyin_max, frequency, typical_day, typical_time, member_count, is_active, is_private, inactivity_hidden_sent_at')
        .in('id', ids),
      { chunkSize: GROUP_ID_CHUNK },
    );
    if (groupResult.error || !groupResult.complete) {
      console.warn(`[home-games/in/${code}] group fetch failed:`, groupResult.error?.message || 'incomplete response');
      return homeGameDirectoryUnavailable(res, unavailableProps);
    }
    groupMap = Object.fromEntries(groupResult.rows.map(g => [String(g.id), g]));
  }

  const games = (pages || [])
    .map(p => {
      const g = groupMap[String(p.linked_entity_id)] || null;
      // Drop pages whose group is missing, inactive, private, or auto-hidden.
      if (!isGroupPubliclyVisible(g)) return null;
      // Belt-and-braces on the null-slug guard above: an empty-string slug
      // would still build a dead /hub/home-games/ link and a 404 ListItem.
      if (!p.slug) return null;
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        city: p.location_city || '',
        description: p.description || '',
        avatar_url: p.avatar_url || null,
        cover_url: p.cover_url || null,
        follower_count: Number(p.follower_count || 0),
        member_count: Number(g.member_count || 0),
        default_game_type: g.default_game_type || null,
        default_stakes: g.default_stakes || null,
        buyin_min: g.typical_buyin_min || null,
        buyin_max: g.typical_buyin_max || null,
        frequency: g.frequency || null,
        typical_day: g.typical_day || null,
        typical_time: g.typical_time || null,
        // No latitude/longitude — see the privacy note on the select above.
      };
    })
    .filter(Boolean)
    .sort((a, b) => (b.member_count - a.member_count) || String(a.name || '').localeCompare(String(b.name || '')));

  // City aggregation for the side nav
  const cityAgg = new Map();
  for (const gm of games) {
    if (!gm.city) continue;
    const rec = cityAgg.get(gm.city) || { name: gm.city, count: 0 };
    rec.count += 1;
    cityAgg.set(gm.city, rec);
  }
  // Neighbouring states that actually have something to show. Bounded to the
  // adjacency list (at most 8 codes), so this is a cheap pair of queries.
  const neighborCodes = (NEIGHBOR_STATES[code] || []).filter(c => US_STATES_BY_CODE[c] && c !== code);
  let towns;
  try {
    towns = await publicGameTowns(supabase, [code, ...neighborCodes]);
  } catch (error) {
    console.warn(`[home-games/in/${code}] public games fetch failed:`, error?.message || error);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  let publicCount = 0;
  for (const { state, city, count } of towns) {
    if (state !== code) continue;
    publicCount += count;
    const rec = cityAgg.get(city) || { name: city, count: 0 };
    rec.count += count;
    cityAgg.set(city, rec);
  }
  const cities = Array.from(cityAgg.values())
    .map(c => ({ name: c.name, slug: cityTitleToSlug(c.name), count: c.count }))
    .sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name));

  let neighborCounts;
  try {
    neighborCounts = await countVisibleGamesByState(supabase, neighborCodes);
  } catch (error) {
    console.warn(`[home-games/in/${code}] neighbor fetch failed:`, error?.message || error);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  for (const { state, count } of towns) if (state !== code) neighborCounts.set(state, (neighborCounts.get(state) || 0) + count);
  const neighborStates = neighborCodes
    .filter(c => (neighborCounts.get(c) || 0) > 0)
    .map(c => ({
      code: c,
      name: stateCodeToName(c),
      slug: stateCodeToSlug(c),
      count: neighborCounts.get(c) || 0,
    }));

  const stateName = stateCodeToName(code);
  const stateSlug = stateCodeToSlug(code);
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');
  if (isMarkdownRequested) {
    const { renderHomeGamesDirectoryMarkdown } = await import('../../../../../src/lib/seo/markdownIngestion.mjs');
    const md = renderHomeGamesDirectoryMarkdown({
      title: `Poker Home Games In ${stateName}`,
      description: games.length + publicCount > 0
        ? `Browse ${games.length + publicCount} Active Poker Home Game${games.length + publicCount === 1 ? '' : 's'} In ${stateName} Across ${cities.length} ${cities.length === 1 ? 'city' : 'cities'}.`
        : `Find Or Host A Poker Home Game In ${stateName} On Smarter.Poker.`,
      canonicalUrl: `https://smarter.poker/hub/home-games/in/${stateSlug}`,
      cities: cities.map(c => ({ ...c, href: `/hub/home-games/in/${stateSlug}/${c.slug}` })),
      games: games.map(g => ({ ...g, state: code })),
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(md);
    res.end();
    return { props: {} };
  }

  const { pokerRoomsPathFor } = await import('../../../../../src/lib/poker-near-me/locationPages');
  const roomsHref = await pokerRoomsPathFor(code);

  return {
    props: {
      stateCode: code,
      stateName,
      stateSlug,
      games,
      publicCount,
      cities,
      neighborStates,
      roomsHref,
      directoryUnavailable: false,
    },
  };
}

function formatStakes(g) {
  if (g.default_stakes) return g.default_stakes;
  if (g.buyin_min && g.buyin_max) return `$${g.buyin_min}-$${g.buyin_max} buy-in`;
  if (g.buyin_min) return `$${g.buyin_min}+ buy-in`;
  return null;
}

function formatFrequency(g) {
  if (!g.frequency) return null;
  const freq = g.frequency.toLowerCase();
  const day = g.typical_day ? g.typical_day[0].toUpperCase() + g.typical_day.slice(1).toLowerCase() + 's' : null;
  if (freq === 'weekly' && day) return `${day}`;
  if (freq === 'monthly' && day) return `Monthly On ${day}`;
  return freq[0].toUpperCase() + freq.slice(1);
}

function GameCard({ game, stateSlug }) {
  const stakes = formatStakes(game);
  const freq = formatFrequency(game);

  return (
    <article className="rounded-xl bg-[#132240] border border-[#1E293B] hover:border-[#334155] transition-colors overflow-hidden">
      <Link href={`/hub/home-games/${game.slug}`} className="block">
        {/* Cover */}
        <div className="relative aspect-[16/9] bg-gradient-to-br from-[#1E293B] to-[#0D192E] overflow-hidden">
          {safeImageUrl(game.cover_url) ? (
            <img src={safeImageUrl(game.cover_url)} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-5xl opacity-20" aria-hidden="true">&spades;</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0F1C]/90 via-transparent to-transparent" />
        </div>

        {/* Title */}
        <div className="px-4 pt-4">
          <h3 className="font-semibold text-white leading-tight line-clamp-2">{game.name}</h3>
        </div>
      </Link>

      {/* Body — kept OUTSIDE the card link. The city link is a real anchor and
          nesting it inside the card anchor is invalid HTML: the parser closes
          the outer <a> early, so the SSR markup and the hydrated DOM diverge
          and React throws a hydration error on every state page. */}
      <div className="px-4 pb-4 pt-2 space-y-2">
        <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
          {game.city && (
            <Link
              href={`/hub/home-games/in/${stateSlug}/${cityTitleToSlug(game.city)}`}
              className="hover:text-[#86DAFF] underline decoration-dotted"
            >
              {game.city}
            </Link>
          )}
        </div>
        <Link href={`/hub/home-games/${game.slug}`} className="block space-y-2">
          <div className="flex flex-wrap gap-1.5 pt-1">
            {game.default_game_type && (
              <span className="px-2 py-0.5 rounded bg-[#1E293B] text-xs text-white font-medium">{String(game.default_game_type).toUpperCase()}</span>
            )}
            {stakes && (
              <span className="px-2 py-0.5 rounded bg-[#1E293B] text-xs text-[#86DAFF]">{stakes}</span>
            )}
            {freq && (
              <span className="px-2 py-0.5 rounded bg-[#1E293B] text-xs text-[#94A3B8]">{freq}</span>
            )}
          </div>
          <div className="text-xs text-[#AFC6DF] pt-1">
            {game.member_count > 0 && <>{game.member_count} member{game.member_count === 1 ? '' : 's'}</>}
            {game.member_count > 0 && game.follower_count > 0 && <> • </>}
            {game.follower_count > 0 && <>{game.follower_count} follower{game.follower_count === 1 ? '' : 's'}</>}
          </div>
        </Link>
      </div>
    </article>
  );
}

// stateCode is still supplied by getServerSideProps (canonical URL / analytics)
// but is no longer read here — the sidebar now uses the pre-resolved
// neighborStates list instead of filtering the full state map client-side.
function LeaguesPage({ leagues, directoryUnavailable }) {
  return (
    <>
      <SEOHead title="Poker Leagues: Free Bar Poker Near You" canonical="https://smarter.poker/hub/home-games/in/league" noindex={Boolean(directoryUnavailable)}
        description={`${leagues.length} Bar Poker Leagues With Every Night, Phone Number And Town We List.`} />
      <PokerNearMeFamilyNav className="pnm-family-nav--standalone" />
      <LeagueShell>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Poker Leagues</h1>
          <p className="mb-8 mt-3 text-base text-[#94A3B8]">{directoryUnavailable ? 'The Leagues Could Not Be Loaded. Please Try Again Shortly.' : 'Poker In Bars, Run By A League. Open One To See Every Night.'}</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {leagues.map((league) => (
              <li key={league.slug}>
                <Link href={`/hub/home-games/in/league/${league.slug}`} prefetch={false} className="flex min-h-[72px] items-center gap-3 rounded-xl border border-[#1E293B] bg-[#132240] p-4 text-white [overflow-wrap:anywhere]">
                  <OrganizerMark cell={league.logo} size={48} />
                  <span><strong className="block">{league.organizer}</strong><span className="text-sm text-[#AFC6DF]">{league.count} Nights In {league.states.join(', ')}</span></span>
                </Link>
              </li>
            ))}
          </ul>
      </LeagueShell>
    </>
  );
}

export default function HomeGamesByState({ leagues, ...state }) {
  return leagues ? <LeaguesPage leagues={leagues} directoryUnavailable={state.directoryUnavailable} /> : <StatePage {...state} />;
}

function StatePage({
  stateName,
  stateSlug,
  games,
  publicCount = 0,
  cities,
  neighborStates = [],
  directoryUnavailable = false,
  roomsHref = null,
}) {
  const total = games.length + publicCount;
  // AEO phase 3 (2026-09-18): this hung " - Cash Games & Tournaments" off
  // the end, which pushed Illinois to 75 rendered characters and Nevada to
  // 73 once SEOHead adds " | Smarter.Poker". The "&" alone costs four more
  // than it shows. The subtitle is kept where it fits and dropped where it
  // does not, rather than every state losing its name to a cut.
  const pageTitle = firstThatFits([
    `Poker Home Games In ${stateName} - Cash Games And Tournaments`,
    `Poker Home Games In ${stateName}: Cash And Tournaments`,
    `Poker Home Games In ${stateName}`,
  ]);
  const pageDescription = directoryUnavailable
    ? `The Poker Home Games Directory For ${stateName} Is Temporarily Unavailable. Please Try Again Shortly.`
    : total > 0
    ? `Browse ${total} Active Poker Home Game${total === 1 ? '' : 's'} In ${stateName}. Find Weekly Cash Games, Tournaments, And Friendly Home Games Across ${cities.length} ${cities.length === 1 ? 'City' : 'Cities'}.`
    : `Be The First To Host A Poker Home Game In ${stateName}. List Your Game And Get Discovered By Local Players.`;

  const canonical = `https://smarter.poker/hub/home-games/in/${stateSlug}`;
  const stateFaqs = [
    {
      question: `How Do I Find A Private Poker Home Game In ${stateName}?`,
      answer: `Browse The Publicly Listed Poker Home Games In ${stateName} Above, Select Any Local Club Card To View Its Stakes And Schedule, And Submit An RSVP Seat Request Directly To The Host.`,
    },
    {
      question: `Are Host Residential Addresses In ${stateName} Kept Private?`,
      answer: `Yes. Smarter.Poker Never Publishes Exact Residential Street Addresses Or Raw Home Coordinates On Public Directory Pages. Contact The Host Directly For The Address.`,
    },
    {
      question: `What Free Tools Can Home Game Hosts In ${stateName} Use?`,
      answer: `Hosts In ${stateName} Can List Their Club On Smarter.Poker And Use Our Free Tournament Blind Structure Calculator (https://smarter.poker/tools/blind-structure-calculator) And Multi-Way Side Pot Calculator (https://smarter.poker/tools/side-pot-calculator) At The Table.`,
    },
  ];

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDescription}
        canonical={canonical}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(`Poker Home Games In ${stateName}`)}&statLabel=HOME%20GAMES&statValue=${encodeURIComponent(total > 0 ? `${total} ACTIVE` : stateName.toUpperCase())}`}
        noindex={!isHomeGameStatePageIndexable({ games, publicCount, directoryUnavailable })}
      />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              '@id': `${canonical}#collection`,
              name: pageTitle,
              description: pageDescription,
              url: canonical,
              inLanguage: 'en-US',
              isAccessibleForFree: true,
              speakable: {
                '@type': 'SpeakableSpecification',
                cssSelector: ['h1', 'p'],
              },
            }).replace(/</g, '\\u003c'),
          }}
        />
        <link
          rel="alternate"
          type="application/rss+xml"
          title={`Poker Home Games In ${stateName} RSS - Smarter.Poker`}
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title={`Poker Home Games In ${stateName} JSON Feed - Smarter.Poker`}
          href="https://smarter.poker/api/feeds/home-games.json"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              name: `Poker Home Games In ${stateName}`,
              url: canonical,
              speakable: {
                '@type': 'SpeakableSpecification',
                cssSelector: ['[data-testid="state-home-games-direct-answer"]'],
              },
            }).replace(/</g, '\\u003c'),
          }}
        />
        <script
          type="application/ld+json"
          // F119: g.name is user-authored. See [slug].js for threat model.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: pageTitle,
              description: pageDescription,
              url: canonical,
              numberOfItems: games.length,
              itemListElement: games.slice(0, 50).map((g, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                url: `https://smarter.poker/hub/home-games/${g.slug}`,
                name: g.name,
              })),
            }).replace(/</g, '\\u003c'),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker' },
                // audit F-44: the note here used to claim "/hub/home-games has
                // no index route". That is FALSE — pages/hub/home-games.js
                // exists and serves it. Acting on the false premise pointed
                // every home-games breadcrumb at /near-me, which is entirely
                // client-rendered, so all internal breadcrumb equity went to a
                // page whose crawlable HTML is a spinner while the real
                // landing page received none.
                { '@type': 'ListItem', position: 2, name: 'Home Games', item: 'https://smarter.poker/hub/home-games' },
                { '@type': 'ListItem', position: 3, name: 'By State', item: 'https://smarter.poker/hub/home-games/in' },
                { '@type': 'ListItem', position: 4, name: stateName, item: canonical },
              ],
            }).replace(/</g, '\\u003c'),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: [
                {
                  '@type': 'Question',
                  name: `How Do I Find A Private Poker Home Game In ${stateName}?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Browse The Publicly Listed Poker Home Games In ${stateName} Above, Select Any Local Club Card To View Its Stakes And Schedule, And Submit An RSVP Seat Request Directly To The Host.`,
                  },
                },
                {
                  '@type': 'Question',
                  name: `Are Host Residential Addresses In ${stateName} Kept Private?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Yes. Smarter.Poker Never Publishes Exact Residential Street Addresses Or Raw Home Coordinates On Public Directory Pages. Contact The Host Directly For The Address.`,
                  },
                },
                {
                  '@type': 'Question',
                  name: `What Free Tools Can Home Game Hosts In ${stateName} Use?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Hosts In ${stateName} Can List Their Club On Smarter.Poker And Use Our Free Tournament Blind Structure Calculator (https://smarter.poker/tools/blind-structure-calculator) And Multi-Way Side Pot Calculator (https://smarter.poker/tools/side-pot-calculator) At The Table.`,
                  },
                },
              ],
            }).replace(/</g, '\\u003c'),
          }}
        />
      </Head>

      <PokerNearMeFamilyNav className="pnm-family-nav--standalone" />
      <main
        className="pnm-home-geo-page min-h-screen bg-gradient-to-b from-[#0A0F1C] to-[#0D192E] text-white"
        data-pnm-realism="machined-v2"
        data-pnm-secondary-foundation="interaction-v1"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-24">
          {/* Breadcrumbs */}
          <nav aria-label="Breadcrumb" className="text-xs text-[#AFC6DF] mb-6 flex items-center gap-2 flex-wrap">
            <Link href="/" className="hover:text-white transition-colors">Home</Link>
            <span>/</span>
            <Link href="/hub/home-games" className="hover:text-white transition-colors">Home Games</Link>
            <span>/</span>
            <Link href="/hub/home-games/in" className="hover:text-white transition-colors">By State</Link>
            <span>/</span>
            <span className="text-white">{stateName}</span>
          </nav>

          {/* Hero */}
          <header className="mb-8">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
              Poker Home Games In <span className="text-[#86DAFF]">{stateName}</span>
            </h1>
            <p className="text-base text-[#94A3B8] mt-3 max-w-2xl">
              {directoryUnavailable ? (
                <>The Home Game Directory Is Temporarily Unavailable. Please Try Again Shortly.</>
              ) : total > 0 ? (
                <>
                  <span className="text-white font-semibold">{total}</span> Active{' '}
                  {total === 1 ? 'Game' : 'Games'} Across{' '}
                  <span className="text-white font-semibold">{cities.length}</span>{' '}
                  {cities.length === 1 ? 'City' : 'Cities'}. {games.length > 0
                    ? 'Click Any Card For Game Details, Schedule, And How To Request A Seat.'
                    : 'Call Or Email The Organizer Before You Go.'}
                </>
              ) : (
                <>
                  No Public Home Games Have Been Listed In {stateName} Yet. If You Host A Home Game,{' '}
                  List Yours Now, Free.
                </>
              )}
            </p>
            <p
              data-testid="state-home-games-direct-answer"
              className="mt-3 text-sm text-[#cbd5e1] max-w-3xl bg-[#0f223d]/70 border border-[#38bdf8]/25 rounded-lg px-4 py-3 leading-relaxed"
            >
              <strong className="text-[#86DAFF]">Quick Answer ({stateName} Home Games):</strong> Browse Publicly Listed Poker Home Games In {stateName} Free On Smarter.Poker. Public Listings Show City And Stakes Only While Keeping Host Street Addresses Private Until Approved. Hosts Can Run Free Blind Clocks, Cash-Game Payout Calculators, And Printable QR Posters Or Upgrade To Club Commander (Free).
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/hub/commander/home-games/create?from=club_commander"
                className="inline-flex items-center px-5 py-2.5 rounded-lg bg-[#0C55C0] hover:bg-[#1981EC] text-white font-medium text-sm transition-colors"
              >
                Host In {stateName} →
              </Link>
              {roomsHref && (
                <Link
                  href={roomsHref}
                  className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#334155] hover:border-[#1981EC] text-white font-medium text-sm transition-colors"
                >
                  Live Poker Rooms In {stateName} →
                </Link>
              )}
              <Link
                href={`/daily-tournaments/${String(stateName || '').toLowerCase().replace(/\s+/g, '-')}`}
                data-testid="state-home-games-geo-crosslinks"
                className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#334155] hover:border-[#1981EC] text-[#7dd3fc] font-medium text-sm transition-colors"
              >
                Daily Tournaments In {stateName} →
              </Link>
              {['texas', 'florida', 'california', 'nevada', 'michigan', 'illinois', 'pennsylvania', 'new-jersey', 'ohio', 'oklahoma', 'arizona', 'washington', 'oregon'].includes(String(stateName || '').toLowerCase().replace(/\s+/g, '-')) && (
                <Link
                  href={`/club-commander/states/${String(stateName || '').toLowerCase().replace(/\s+/g, '-')}`}
                  className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#38bdf8]/40 hover:border-[#38bdf8] text-[#e2e8f0] font-medium text-sm transition-colors"
                >
                  Club Commander Software In {stateName} →
                </Link>
              )}
            </div>
          </header>

          <div className="grid lg:grid-cols-[1fr_280px] gap-8">
            {/* Games grid */}
            <section aria-label="Home Games">
              {games.length > 0 ? (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {games.map(g => (
                    <li key={g.id}>
                      <GameCard game={g} stateSlug={stateSlug} />
                    </li>
                  ))}
                </ul>
              ) : (publicCount === 0 || directoryUnavailable) && (
                <div
                  className="p-8 rounded-xl border border-dashed border-[#334155] bg-[#132240]/40 text-center"
                  role={directoryUnavailable ? 'status' : undefined}
                >
                  {directoryUnavailable ? (
                    <>
                      <h2 className="text-white font-semibold">Directory Data Could Not Be Verified</h2>
                      <p className="text-[#94A3B8] mt-2">No Listings Have Been Removed. Please Retry In A Moment.</p>
                      <Link href={`/hub/home-games/in/${stateSlug}`} className="inline-flex mt-4 text-[#86DAFF] underline hover:text-white">
                        Retry {stateName}
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="text-[#94A3B8] mb-6">
                        Be The First To Host A Poker Home Game In {stateName}.
                      </p>
                      <LookingForGame state={stateSlugToCode(stateSlug)} />
                    </>
                  )}
                </div>
              )}
              <div className="mt-6"><ImportedHomeGames defaultState={stateSlugToCode(stateSlug)} startOpen /></div>
            </section>

            {/* Side nav */}
            <aside aria-label="Cities In State" className="space-y-6">
              {cities.length > 0 && (
                <div className="rounded-xl bg-[#132240]/60 border border-[#1E293B] p-4">
                  <h2 className="text-xs uppercase tracking-wider text-[#94A3B8] mb-3">
                    Cities In {stateName}
                  </h2>
                  <ul className="space-y-1.5 text-sm">
                    {cities.map(c => (
                      <li key={c.slug}>
                        <Link
                          href={`/hub/home-games/in/${stateSlug}/${c.slug}`}
                          className="flex items-baseline justify-between py-1 hover:text-[#86DAFF] transition-colors"
                        >
                          <span>{c.name}</span>
                          <span className="text-xs text-[#AFC6DF]">{c.count}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Neighbouring states that genuinely have listings — resolved in
                  getServerSideProps from the adjacency map, so the internal
                  links point at pages with content instead of the same
                  alphabetical head on every state page. */}
              <div className="rounded-xl bg-[#132240]/60 border border-[#1E293B] p-4">
                <h2 className="text-xs uppercase tracking-wider text-[#94A3B8] mb-3">
                  {neighborStates.length > 0 ? 'Nearby States' : 'Other States'}
                </h2>
                <ul className="space-y-1.5 text-sm">
                  {neighborStates.map(n => (
                    <li key={n.code}>
                      <Link
                        href={`/hub/home-games/in/${n.slug}`}
                        className="flex items-baseline justify-between py-1 hover:text-[#86DAFF] transition-colors"
                      >
                        <span>{n.name}</span>
                        <span className="text-xs text-[#AFC6DF]">{n.count}</span>
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      href="/hub/home-games/in"
                      className="block py-1 text-[#86DAFF] hover:text-white transition-colors"
                    >
                      View All States →
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl bg-[#132240]/60 border border-[#1E293B] p-4">
                <h2 className="text-xs uppercase tracking-wider text-[#94A3B8] mb-3">
                  Free Host &amp; Table Tools
                </h2>
                <ul className="space-y-1.5 text-sm">
                  <li>
                    <Link
                      href="/tools/blind-structure-calculator"
                      className="block py-1 text-[#86DAFF] hover:text-white transition-colors"
                    >
                      Blind Structure Calculator →
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/tools/side-pot-calculator"
                      className="block py-1 text-[#86DAFF] hover:text-white transition-colors"
                    >
                      Side Pot Calculator →
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/tools"
                      className="block py-1 text-[#94A3B8] hover:text-white transition-colors"
                    >
                      All Free Poker Tools →
                    </Link>
                  </li>
                </ul>
              </div>
            </aside>
          </div>

          <div className="mt-12">
            <FaqSection
              title={`Poker Home Games In ${stateName} FAQ`}
              faqs={stateFaqs}
              id="home-games-state-faq"
            />
          </div>

          <HomeGameSeoFooterKit
            canonicalPath={`/hub/home-games/in/${stateSlug}`}
            title={`Poker Home Games In ${stateName}`}
            slug={`state-${stateSlug}`}
            summary={`Find Local Poker Home Games In ${stateName} On Smarter.Poker Free For Hosts And Players. Smarter.Poker Takes No Rake. Hosts And Recurring ${stateName} Poker Leagues Can Use Club Commander Home Game Software Free For Smart TV Blind Clocks, Seat Waitlists, And Season Standings.`}
          />
        </div>
      </main>
    </>
  );
}
