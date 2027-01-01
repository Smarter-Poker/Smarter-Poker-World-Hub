// pages/hub/home-games/in/[state]/[city].js
//
// City-level SEO landing for /hub/home-games/in/[state]/[city]. Same
// shape as the state-level page but scoped to a single city. The slug
// match is case-insensitive and hyphen-insensitive ('las-vegas' matches
// 'Las Vegas' or 'LAS VEGAS').

import { serviceRoleKeyOrNull } from '../../../../../src/lib/server/serviceRoleKey';
import Head from 'next/head';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import {
  stateSlugToCode,
  stateCodeToName,
  stateCodeToSlug,
  citySlugToTitle,
  cityTitleToSlug,
  isGroupPubliclyVisible,
} from '../../../../../src/lib/home-games/locationUtils';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import FaqSection from '../../../../../src/components/seo/FaqSection';
import HomeGameSeoFooterKit from '../../../../../src/components/home-games/HomeGameSeoFooterKit';
import PokerNearMeFamilyNav from '../../../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import { OrganizerMark } from '../../../../../src/components/poker-near-me/NearestRooms';
import { BarPokerHelp, LeagueShell, ReachGame } from '../../../../../src/components/home-games/ImportedHomeGames';
import { firstThatFits } from '../../../../../src/lib/seo/titleFit';
import { safeImageUrl } from '../../../../../src/lib/security/imageHosts.js';
import {
  fetchAllHomeGameDirectoryRows,
  fetchHomeGameGroupsInChunks,
  homeGameDirectoryUnavailable,
  LEAGUE_NIGHTS,
} from '../../../../../src/lib/home-games/geoDirectoryServer.mjs';
import { readNextHomeGames } from '../../../../../src/lib/home-games/publicScheduleServer.mjs';

// isGroupPubliclyVisible now lives in locationUtils (audit M-4) — it was
// copy-pasted byte-identically into three geo pages and MISSING from the
// sitemap, which is how the sitemap ended up advertising 404s.

/** /hub/home-games/in/league/<name>: every bar and night of one poker league. */
async function leagueProps(raw, res) {
  const slug = raw.toLowerCase();
  if (!/^[a-z0-9-]{1,90}$/.test(slug)) return { notFound: true };
  if (raw !== slug) return { redirect: { destination: `/hub/home-games/in/league/${slug}`, permanent: true } };
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
  try {
    const { publicLeague, pokerNightEvents } = await import('../../../../../src/lib/home-games/importServer.mjs');
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKeyOrNull('page:hub/home-games/in/league/[city]'));
    const { games, nights } = await publicLeague(supabase, slug);
    if (nights < LEAGUE_NIGHTS) return { notFound: true };
    const canonical = `https://smarter.poker/hub/home-games/in/league/${slug}`;
    return { props: { league: { slug, name: games[0].contact.organizer.replace(/\s*\([^()]*\)/g, ''), logo: games[0].contact.logo ?? null, url: games[0].contact.url || null, nights,
      games: publicRows(games), events: pokerNightEvents(games, canonical) } } };
  } catch (error) {
    console.warn(`[home-games/in/league/${slug}] fetch failed:`, error?.message || error);
    return homeGameDirectoryUnavailable(res, { league: { slug, name: 'Poker League', nights: 0, games: [], events: [], unavailable: true } });
  }
}
/** Only what a row prints travels to the page. */
const publicRows = (games) => games.map(({ id, title, city, state, when, nights, contact }) =>
  ({ id, title, city, state, when, nights: nights.map(({ name }) => name), contact }));

export async function getServerSideProps({ params, req, res, query }) {
  if (params?.state === 'league') return leagueProps(String(params.city || ''), res);
  const stateCode = stateSlugToCode(params?.state);
  const rawCity = String(params?.city || '');
  const citySlug = rawCity.toLowerCase();
  if (!stateCode || !citySlug) return { notFound: true };

  // Redirect non-canonical state or uppercase city slugs first
  if (params.state.toLowerCase() !== stateCode.toLowerCase() || rawCity !== citySlug) {
    return {
      redirect: {
        destination: `/hub/home-games/in/${stateCode.toLowerCase()}/${citySlug}`,
        permanent: true,
      },
    };
  }

  res.setHeader('Vary', 'Accept');
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:hub/home-games/in/[state]/[city]');
  const unavailableProps = {
    stateCode,
    citySlug,
    cityTitle: citySlugToTitle(citySlug),
    stateName: stateCodeToName(stateCode),
    stateSlug: stateCodeToSlug(stateCode),
    games: [],
  };
  // Supabase validates its constructor arguments synchronously. Preserve the
  // same crawler-safe recovery response used for a query outage when runtime
  // credentials are missing, rather than leaking a generic framework 500.
  if (!url || !key) {
    console.warn(`[home-games/in/${stateCode}/${citySlug}] Supabase configuration unavailable`);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  let supabase;
  try {
    supabase = createClient(url, key);
  } catch (error) {
    console.warn(`[home-games/in/${stateCode}/${citySlug}] Supabase client creation failed:`, error?.message || error);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }

  // Pull every public home_game in the state and match the city slug in JS.
  // (We can't use .ilike() cleanly because the DB stores 'Las Vegas' while the
  // URL has 'las-vegas' and Postgres doesn't know about our slug format.)
  const pageResult = await fetchAllHomeGameDirectoryRows((from, to) => supabase
    .from('social_pages')
    .select(`
      id, name, slug, description,
      location_city, location_state,
      avatar_url, cover_url, follower_count, linked_entity_id, created_at
    `)
    .eq('page_type', 'home_game')
    .eq('is_public', true)
    // social_pages.slug is nullable. A null slug produced cards and JSON-LD
    // ListItems pointing at /hub/home-games/null, which the public API 404s —
    // publishing dead URLs inside ItemList structured data. The sibling state
    // page already had this guard; the city page did not. (audit H-4)
    .not('slug', 'is', null)
    .eq('location_state', stateCode)
    .order('id', { ascending: true })
    .range(from, to));

  if (pageResult.error || !pageResult.complete) {
    console.warn(`[home-games/in/${stateCode}/${citySlug}] fetch failed:`, pageResult.error?.message || 'incomplete response');
    // Do NOT return notFound here. A transient Supabase error during a
    // Googlebot crawl would hard-404 the page and get it dropped from the
    // index. 503 + Retry-After tells the crawler to come back instead.
    // (audit M-3 — matches the behaviour of /hub/home-games/[slug].)
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  const pages = pageResult.rows;

  const matching = (pages || []).filter(p => cityTitleToSlug(p.location_city) === citySlug);
  // League nights, lodge games and senior tables make a town page too.
  let town;
  let events;
  try {
    const { publicGamesInTown, pokerNightEvents } = await import('../../../../../src/lib/home-games/importServer.mjs');
    town = await publicGamesInTown(supabase, stateCode, citySlug);
    events = pokerNightEvents(town.games, `https://smarter.poker/hub/home-games/in/${stateCodeToSlug(stateCode)}/${citySlug}`);
  } catch (error) {
    console.warn(`[home-games/in/${stateCode}/${citySlug}] public games fetch failed:`, error?.message || error);
    return homeGameDirectoryUnavailable(res, unavailableProps);
  }
  if (matching.length === 0 && town.games.length === 0) return { notFound: true };

  // Enrich with group data. is_active / is_private /
  // inactivity_hidden_sent_at drive isGroupPubliclyVisible().
  const groupIds = matching.map(p => p.linked_entity_id).filter(Boolean);
  let groupMap = {};
  if (groupIds.length > 0) {
    const groupResult = await fetchHomeGameGroupsInChunks(groupIds, (ids) => supabase
      .from('commander_home_groups')
      // PRIVACY (audit 2026-08-12, finding C-2): latitude/longitude are
      // deliberately NOT selected. They are a host's home address, they were
      // never rendered by this page, and Next.js serialises every prop into
      // __NEXT_DATA__ in the HTML, so selecting them published raw home
      // coordinates on a page built specifically to be crawled and cached.
      // Do not re-add them.
      .select('id, default_game_type, default_stakes, typical_buyin_min, typical_buyin_max, frequency, typical_day, typical_time, member_count, timezone, is_active, is_private, inactivity_hidden_sent_at')
      .in('id', ids));
    if (groupResult.error || !groupResult.complete) {
      console.warn(`[home-games/in/${stateCode}/${citySlug}] group fetch failed:`, groupResult.error?.message || 'incomplete response');
      return homeGameDirectoryUnavailable(res, unavailableProps);
    }
    groupMap = Object.fromEntries(groupResult.rows.map(g => [String(g.id), g]));
  }

  // Only the calendar button needs the schedule. A failed read hides the button
  // rather than the directory.
  let nextGames = new Map();
  try {
    nextGames = await readNextHomeGames(supabase, Object.values(groupMap).filter(isGroupPubliclyVisible));
  } catch (error) {
    console.warn(`[home-games/in/${stateCode}/${citySlug}] schedule read failed:`, error?.message || error);
  }

  const games = matching
    .map(p => {
      const g = groupMap[String(p.linked_entity_id)] || null;
      // Drop pages whose group is missing, inactive, private, or auto-hidden.
      if (!isGroupPubliclyVisible(g)) return null;
      return {
        id: p.id,
        group_id: p.linked_entity_id || null,
        has_next_game: nextGames.has(String(p.linked_entity_id)),
        name: p.name,
        slug: p.slug,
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
    // member_count is 0 for plenty of rows, so the tie-break branch is the
    // common path, not the rare one — guard the names the same way the state
    // page does or one null name 500s the whole city.
    .sort((a, b) => (b.member_count - a.member_count) || String(a.name || '').localeCompare(String(b.name || '')));

  // Every game in this city is hidden (inactive / private / auto-hidden) —
  // this is a real 404, not an empty listing page for Google to index.
  if (games.length === 0 && town.games.length === 0) return { notFound: true };

  // Canonical city title from the DB (first visible match's stored capitalization)
  const cityTitle =
    matching.find(p => String(p.id) === String(games[0]?.id))?.location_city
    || town.city
    || citySlugToTitle(citySlug);

  const stateName = stateCodeToName(stateCode);
  const stateSlug = stateCodeToSlug(stateCode);
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');
  if (isMarkdownRequested) {
    const { renderHomeGamesDirectoryMarkdown } = await import('../../../../../src/lib/seo/markdownIngestion.mjs');
    const md = renderHomeGamesDirectoryMarkdown({
      title: `Poker Home Games In ${cityTitle}, ${stateCode}`,
      description: `Browse ${games.length + town.nights} Active Poker Home Game${games.length + town.nights === 1 ? '' : 's'} In ${cityTitle}, ${stateName}.`,
      canonicalUrl: `https://smarter.poker/hub/home-games/in/${stateSlug}/${citySlug}`,
      games: [...games, ...town.games.map(g => ({ name: g.title, href: `/hub/home-games/imported/${g.id}` }))]
        .map(g => ({ ...g, city: cityTitle, state: stateCode })),
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(md);
    res.end();
    return { props: {} };
  }

  return {
    props: {
      stateCode,
      stateName,
      stateSlug,
      cityTitle,
      citySlug,
      games,
      publicGames: publicRows(town.games),
      publicNights: town.nights,
      events,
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
  if (freq === 'weekly' && day) return day;
  if (freq === 'monthly' && day) return `Monthly On ${day}`;
  return freq[0].toUpperCase() + freq.slice(1);
}

function GameCard({ game }) {
  const stakes = formatStakes(game);
  const freq = formatFrequency(game);
  return (
    <article className="rounded-xl bg-[#132240] border border-[#1E293B] hover:border-[#334155] transition-colors overflow-hidden">
      <Link href={`/hub/home-games/${game.slug}`} className="block">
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
        <div className="p-4 space-y-2">
          <h3 className="font-semibold text-white leading-tight line-clamp-2">{game.name}</h3>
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
            {game.member_count > 0 && <>{game.member_count} {game.member_count === 1 ? 'Member' : 'Members'}</>}
            {game.member_count > 0 && game.follower_count > 0 && <> • </>}
            {game.follower_count > 0 && <>{game.follower_count} {game.follower_count === 1 ? 'Follower' : 'Followers'}</>}
          </div>
          <div className="text-[11px] text-[#38BDF8] font-semibold pt-1">
            General Location · Contact The Host Directly For The Address
          </div>
        </div>
      </Link>
      <div className="px-4 pb-3 flex flex-wrap gap-2">
        {game.group_id && (
          <Link
            href={`/hub/commander/home-games/${encodeURIComponent(String(game.group_id))}`}
            className="px-2.5 py-1 rounded bg-[#1877F2] text-white text-xs font-semibold"
          >
            Commander RSVP
          </Link>
        )}
        {game.has_next_game && <a
          href={`/api/social/calendar-ics?type=home_game&id=${encodeURIComponent(String(game.group_id))}`}
          className="px-2.5 py-1 rounded bg-[#0F172A] border border-[#334155] text-[#E2E8F0] text-xs font-semibold"
        >
          Add To Calendar (.ICS)
        </a>}
      </div>
    </article>
  );
}

/** One bar: its next night, its other nights, and how to reach it. */
function PublicBar({ game }) {
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-xl border border-[#1E293B] bg-[#132240] p-4">
      <OrganizerMark cell={game.contact?.logo} size={48} />
      <div className="min-w-0 text-sm text-slate-200 [overflow-wrap:anywhere]">
        <h3 className="text-base font-semibold leading-tight">
          <Link href={`/hub/home-games/imported/${game.id}`} prefetch={false} className="text-white hover:text-[#86DAFF]">{game.title}</Link>
        </h3>
        <p>{game.nights.join(' · ')}</p>
        <ReachGame id={game.id} contact={game.contact} />
      </div>
    </li>
  );
}
const eventList = (events, name) => JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', name,
  itemListElement: events.slice(0, 50).map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })) }).replace(/</g, '\\u003c');

function LeaguePage({ league }) {
  const canonical = `https://smarter.poker/hub/home-games/in/league/${league.slug}`;
  const towns = new Map();
  for (const game of league.games) { const key = `${game.city}, ${game.state}`; towns.set(key, [...(towns.get(key) || []), game]); }
  const title = `${league.name} Poker Nights`.replace(/Poker (.*)Poker Nights$/, 'Poker $1Nights');
  return (
    <>
      <SEOHead title={title} canonical={canonical} noindex={Boolean(league.unavailable)}
        description={`Every ${league.name} Night We List: ${league.nights} Nights At ${league.games.length} Bars In ${towns.size} Towns, With Phone Numbers And Directions.`} />
      {league.events.length > 0 && <Head><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: eventList(league.events, title) }} /></Head>}
      <PokerNearMeFamilyNav className="pnm-family-nav--standalone" />
      <LeagueShell here={league.name}>
          <header className="mb-8 flex flex-wrap items-center gap-4">
            <OrganizerMark cell={league.logo} size={80} />
            <div className="min-w-0">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{league.name}</h1>
              <p className="mt-3 text-base text-[#94A3B8]">{league.unavailable ? 'This League Could Not Be Loaded. Please Try Again Shortly.'
                : `${league.nights} Nights At ${league.games.length} ${league.games.length === 1 ? 'Bar' : 'Bars'}. Call Before You Go. The League Has Not Claimed This Page.`}</p>
            </div>
          </header>
          <BarPokerHelp />
          {[...towns].map(([town, games]) => (
            <section key={town} aria-label={town} className="mt-8">
              <h2 className="mb-3 text-xl font-bold"><Link href={`/hub/home-games/in/${stateCodeToSlug(games[0].state)}/${cityTitleToSlug(games[0].city)}`} prefetch={false} className="text-[#86DAFF]">{town}</Link></h2>
              <ul className="grid gap-3 sm:grid-cols-2">{games.map((game) => <PublicBar key={game.id} game={game} />)}</ul>
            </section>
          ))}
      </LeagueShell>
    </>
  );
}

export default function HomeGamesByCity({ league, ...town }) {
  return league ? <LeaguePage league={league} /> : <CityPage {...town} />;
}

function CityPage({
  stateCode,
  stateName,
  stateSlug,
  cityTitle,
  citySlug,
  games,
  publicGames = [],
  publicNights = 0,
  events = [],
  directoryUnavailable = false,
}) {
  const total = games.length + publicNights;
  // AEO phase 3 (2026-09-18): this hung " - Cash Games & Tournaments" off
  // the end, which pushed Las Vegas to 80 rendered characters and Oak Lawn to
  // 79 once SEOHead adds " | Smarter.Poker". The "&" alone costs four more
  // than it shows. The subtitle is kept where it fits and dropped where it
  // does not, rather than every state losing its name to a cut.
  const pageTitle = firstThatFits([
    `Poker Home Games In ${cityTitle}, ${stateCode} - Cash Games And Tournaments`,
    `Poker Home Games In ${cityTitle}, ${stateCode}: Cash And Tournaments`,
    `Poker Home Games In ${cityTitle}, ${stateCode}`,
  ]);
  const pageDescription = directoryUnavailable
    ? `The Poker Home Games Directory For ${cityTitle}, ${stateCode} Is Temporarily Unavailable. Please Try Again Shortly.`
    : `Browse ${total} Active Poker Home Game${total === 1 ? '' : 's'} In ${cityTitle}, ${stateName}. Find Weekly Cash Games, Tournaments, And Friendly Home Games Near You.`;

  const canonical = `https://smarter.poker/hub/home-games/in/${stateSlug}/${citySlug}`;
  const cityFaqs = [
    {
      question: `How Do I Request A Seat In A ${cityTitle}, ${stateCode} Poker Home Game?`,
      answer: `Select Any Listed ${cityTitle} Home Game Card Above To View Its Typical Stakes, Game Variant, And Schedule, Then Click Request A Seat To Message The Host Directly.`,
    },
    {
      question: `Are Home Game Locations In ${cityTitle}, ${stateCode} Private?`,
      answer: `Yes. Exact Residential Street Addresses In ${cityTitle} Are Never Published On Public Directory Pages. Contact The Host Directly For The Address.`,
    },
    {
      question: `What Free Tools Can ${cityTitle} Home Game Hosts Use?`,
      answer: `Hosts In ${cityTitle}, ${stateCode} Can Use Smarter.Poker's Free Tournament Blind Structure Calculator (https://smarter.poker/tools/blind-structure-calculator) And Multi-Way Side Pot Calculator (https://smarter.poker/tools/side-pot-calculator) To Run Their Games Smoothly.`,
    },
  ];

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDescription}
        canonical={canonical}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(`Poker Home Games In ${cityTitle}, ${stateCode}`)}&statLabel=HOME%20GAMES&statValue=${encodeURIComponent(`${total} ACTIVE`)}`}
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
        <script
          type="application/ld+json"
          // F119: g.name is user-authored. See [slug].js for the threat
          // model. Escape '<' -> '\u003c' so injected '</script>' can't
          // break out of this tag.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: pageTitle,
              description: pageDescription,
              url: canonical,
              numberOfItems: games.length + publicGames.length,
              itemListElement: [...games, ...publicGames.map(g => ({ slug: `imported/${g.id}`, name: g.title }))].slice(0, 50).map((g, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                url: `https://smarter.poker/hub/home-games/${g.slug}`,
                name: g.name,
              })),
            }).replace(/</g, '\\u003c'),
          }}
        />
        {events.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: eventList(events, `Poker Nights In ${cityTitle}, ${stateCode}`) }} />}
        <link
          rel="alternate"
          type="application/rss+xml"
          title={`Poker Home Games In ${cityTitle}, ${stateCode} RSS - Smarter.Poker`}
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title={`Poker Home Games In ${cityTitle}, ${stateCode} JSON Feed - Smarter.Poker`}
          href="https://smarter.poker/api/feeds/home-games.json"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              name: `Poker Home Games In ${cityTitle}, ${stateCode}`,
              url: canonical,
              speakable: {
                '@type': 'SpeakableSpecification',
                cssSelector: ['h1', '#home-games-city-faq'],
              },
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
                { '@type': 'ListItem', position: 4, name: stateName, item: `https://smarter.poker/hub/home-games/in/${stateSlug}` },
                { '@type': 'ListItem', position: 5, name: cityTitle, item: canonical },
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
                  name: `How Do I Request A Seat In A ${cityTitle}, ${stateCode} Poker Home Game?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Select Any Listed ${cityTitle} Home Game Card Above To View Its Typical Stakes, Game Variant, And Schedule, Then Click Request A Seat To Message The Host Directly.`,
                  },
                },
                {
                  '@type': 'Question',
                  name: `Are Home Game Locations In ${cityTitle}, ${stateCode} Private?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Yes. Exact Residential Street Addresses In ${cityTitle} Are Never Published On Public Directory Pages. Contact The Host Directly For The Address.`,
                  },
                },
                {
                  '@type': 'Question',
                  name: `What Free Tools Can ${cityTitle} Home Game Hosts Use?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Hosts In ${cityTitle}, ${stateCode} Can Use Smarter.Poker's Free Tournament Blind Structure Calculator (https://smarter.poker/tools/blind-structure-calculator) And Multi-Way Side Pot Calculator (https://smarter.poker/tools/side-pot-calculator) To Run Their Games Smoothly.`,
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
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 pb-24">
          <nav aria-label="Breadcrumb" className="text-xs text-[#AFC6DF] mb-6 flex items-center gap-2 flex-wrap">
            <Link href="/" className="hover:text-white transition-colors">Home</Link>
            <span>/</span>
            <Link href="/hub/home-games" className="hover:text-white transition-colors">Home Games</Link>
            <span>/</span>
            <Link href="/hub/home-games/in" className="hover:text-white transition-colors">By State</Link>
            <span>/</span>
            <Link href={`/hub/home-games/in/${stateSlug}`} className="hover:text-white transition-colors">{stateName}</Link>
            <span>/</span>
            <span className="text-white">{cityTitle}</span>
          </nav>

          <header className="mb-8">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
              Poker Home Games In <span className="text-[#86DAFF]">{cityTitle}, {stateCode}</span>
            </h1>
            <p className="text-base text-[#94A3B8] mt-3 max-w-2xl">
              {directoryUnavailable ? (
                <>The Home Game Directory Is Temporarily Unavailable. Please Try Again Shortly.</>
              ) : (
                <>
                  <span className="text-white font-semibold">{total}</span> Active{' '}
                  {total === 1 ? 'Game' : 'Games'} In {cityTitle}. {games.length > 0
                    ? 'Click Any Card For Schedule, Stakes, And How To Request A Seat.'
                    : 'Call Or Email The Organizer Before You Go.'}
                </>
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/hub/commander/home-games/create?from=club_commander"
                className="inline-flex items-center px-5 py-2.5 rounded-lg bg-[#0C55C0] hover:bg-[#1981EC] text-white font-medium text-sm transition-colors"
              >
                Host In {cityTitle} →
              </Link>
              <Link
                href={`/hub/home-games/in/${stateSlug}`}
                className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#334155] hover:border-[#1981EC] text-white font-medium text-sm transition-colors"
              >
                All {stateName} Games
              </Link>
              <Link
                href={`/daily-tournaments/${String(stateName || '').toLowerCase().replace(/\s+/g, '-')}`}
                data-testid="city-home-games-geo-crosslinks"
                className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#334155] hover:border-[#1981EC] text-[#7dd3fc] font-medium text-sm transition-colors"
              >
                Daily Tournaments In {stateName} →
              </Link>
              {['las-vegas', 'austin', 'houston', 'dallas', 'miami', 'tampa', 'los-angeles', 'san-diego', 'phoenix', 'denver', 'chicago', 'detroit', 'atlantic-city', 'philadelphia', 'boston', 'seattle', 'portland', 'atlanta', 'new-orleans', 'st-louis', 'minneapolis', 'cleveland', 'pittsburgh', 'san-antonio', 'orlando'].includes(String(cityTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')) && (
                <Link
                  href={`/club-commander/cities/${String(cityTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`}
                  className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#38bdf8]/40 hover:border-[#38bdf8] text-[#e2e8f0] font-medium text-sm transition-colors"
                >
                  Club Commander Software In {cityTitle} →
                </Link>
              )}
              <Link
                href={`/hub/poker-near-me/in/${stateSlug}/${citySlug}`}
                className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[#334155] hover:border-[#1981EC] text-white font-medium text-sm transition-colors"
              >
                Live Poker Rooms In {cityTitle} →
              </Link>
              <Link
                href="/tools/blind-structure-calculator"
                className="inline-flex items-center px-4 py-2.5 rounded-lg border border-[#334155] hover:border-[#86DAFF] text-[#86DAFF] font-medium text-sm transition-colors"
              >
                Blind Structure Calculator
              </Link>
              <Link
                href="/tools/side-pot-calculator"
                className="inline-flex items-center px-4 py-2.5 rounded-lg border border-[#334155] hover:border-[#86DAFF] text-[#86DAFF] font-medium text-sm transition-colors"
              >
                Side Pot Calculator
              </Link>
            </div>
          </header>

          <section aria-label="Home Games" role={directoryUnavailable ? 'status' : undefined}>
            {directoryUnavailable ? (
              <div className="p-8 rounded-xl border border-dashed border-[#334155] bg-[#132240]/40 text-center">
                <h2 className="text-white font-semibold">Directory Data Could Not Be Verified</h2>
                <p className="text-[#94A3B8] mt-2">No Listings Have Been Removed. Please Retry In A Moment.</p>
                <Link href={canonical.replace('https://smarter.poker', '')} className="inline-flex mt-4 text-[#86DAFF] underline hover:text-white">
                  Retry {cityTitle}
                </Link>
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {games.map(g => (
                  <li key={g.id}>
                    <GameCard game={g} />
                  </li>
                ))}
              </ul>
            )}
            {publicGames.length > 0 && (
              <>
              <ul data-testid="city-public-games" className="mt-6 grid gap-3 sm:grid-cols-2">
                {publicGames.map((game) => <PublicBar key={game.id} game={game} />)}
              </ul>
              <BarPokerHelp />
              </>
            )}
          </section>

          <div className="mt-12">
            <FaqSection
              title={`Poker Home Games In ${cityTitle}, ${stateCode} FAQ`}
              faqs={cityFaqs}
              id="home-games-city-faq"
            />
          </div>

          <HomeGameSeoFooterKit
            canonicalPath={`/hub/home-games/in/${stateSlug}/${citySlug}`}
            title={`Poker Home Games In ${cityTitle}, ${stateCode}`}
            slug={`city-${stateSlug}-${citySlug}`}
            summary={`Find Active Poker Home Games In ${cityTitle}, ${stateCode} On Smarter.Poker Free For Hosts And Players. Local ${cityTitle} Hosts And Leagues Can Use Club Commander Home Game Software Free For Smart TV Blind Clocks, Seat Waitlists, And Season Leaderboards.`}
          />
        </div>
      </main>
    </>
  );
}
