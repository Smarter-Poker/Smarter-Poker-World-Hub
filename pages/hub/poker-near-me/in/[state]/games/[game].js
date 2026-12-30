import { sparseIntentResponse } from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';
/**
 * "<Game> Games In <State>": the listed rooms in one state that spread one
 * game (src/lib/poker-near-me/intentPages.mjs). 404 below the room floor.
 */
import PokerNearMeIntentPage, { SparseIntentPage } from '../../../../../../src/components/poker-near-me/PokerNearMeIntentPage';
import { fetchPokerVenueLocation, resolveStateSlug } from '../../../../../../src/lib/poker-near-me/locationPages';
import {
  MIN_GAME_ROOMS,
  gamePagePath,
  gamePageTitle,
  intentGameBySlug,
  roomsForGame,
} from '../../../../../../src/lib/poker-near-me/intentPages.mjs';
import { intentRelatedLinks, requestOrigin } from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';

const GAME_SLUG_ALIASES = Object.freeze({
  'pot-limit-omaha': 'plo',
  omaha: 'plo',
  mixed: 'mixed-games',
  horse: 'mixed-games',
  stud: 'seven-card-stud',
  '7-stud': 'seven-card-stud',
  'limit-he': 'limit-holdem',
  lhe: 'limit-holdem',
  bigo: 'big-o',
  'big-omaha': 'big-o',
});

export async function getServerSideProps({ params, req, res, query }) {
  const state = resolveStateSlug(params?.state);
  const rawGameSlug = String(params?.game || '').trim().toLowerCase();
  const aliasedSlug = GAME_SLUG_ALIASES[rawGameSlug] || rawGameSlug;
  const game = intentGameBySlug(aliasedSlug);
  if (!state || !game) return { notFound: true };
  const canonicalPath = gamePagePath(state.code, game.slug);
  if (`/hub/poker-near-me/in/${params.state}/games/${params.game}` !== canonicalPath) {
    return { redirect: { destination: canonicalPath, permanent: true } };
  }
  const result = await fetchPokerVenueLocation({ req, state: state.code });
  const rooms = roomsForGame(result.venues, state.code, game);
  res.setHeader('Vary', 'Accept');
  if (rooms.length < MIN_GAME_ROOMS) {
    if (result.degraded) {
      res.statusCode = 503;
      res.setHeader('Retry-After', '120');
      res.setHeader('Cache-Control', 'no-store');
    } else {
      return sparseIntentResponse(res, state);
    }
  } else {
    res.setHeader('Cache-Control', result.degraded ? 'no-store' : 'public, s-maxage=900, stale-while-revalidate=3600');
  }
  const related = await intentRelatedLinks({
    origin: requestOrigin(req),
    state,
    venues: result.venues,
    excludePath: canonicalPath,
  });
  const mappedRooms = rooms.map((room) => ({
    id: room.id,
    slug: room.slug || null,
    name: room.name,
    city: room.city || null,
    state: room.state || null,
    address: room.address || null,
    venue_type: room.venue_type || null,
    poker_tables: room.poker_tables ?? null,
    has_tournaments: Boolean(room.has_tournaments),
    commander_enabled: Boolean(room.commander_enabled),
    commander_venue_id: room.commander_venue_id ?? null,
    hours: room.hours || null,
    hours_weekday: room.hours_weekday || null,
    hours_weekend: room.hours_weekend || null,
    timezone: room.timezone || null,
    games_offered: Array.isArray(room.games_offered) ? room.games_offered : [],
  }));

  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested = acceptHeader.includes('text/markdown') || query?.format === 'md' || String(req?.url || '').includes('format=md');
  if (isMarkdownRequested && rooms.length >= MIN_GAME_ROOMS) {
    const { renderIntentPageMarkdown } = await import('../../../../../../src/lib/seo/markdownIngestion.mjs');
    const title = gamePageTitle(game, state.name);
    const md = renderIntentPageMarkdown({
      title,
      description: `${mappedRooms.length} ${state.name} Poker Rooms List ${game.label} In Their Game Lineup.`,
      canonicalUrl: `https://smarter.poker${canonicalPath}`,
      kind: 'rooms',
      rooms: mappedRooms,
      related,
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.write(md);
    res.end();
    return { props: {} };
  }

  return {
    props: {
      state,
      game: { slug: game.slug, title: game.title, label: game.label },
      rooms: mappedRooms,
      related,
      unavailable: rooms.length < MIN_GAME_ROOMS,
    },
  };
}

export default function PokerGameInStatePage({ sparse, state, game, rooms, related, unavailable }) {
  if (sparse) return <SparseIntentPage state={state} />;
  const title = gamePageTitle(game, state.name);
  const canonical = `https://smarter.poker${gamePagePath(state.code, game.slug)}`;
  const count = rooms.length;
  return (
    <PokerNearMeIntentPage
      title={title}
      description={`${count} ${state.name} Poker ${count === 1 ? 'Room Lists' : 'Rooms List'} ${game.label} In Their Game Lineup. Open A Room For Its Schedule, Address, And Contact Details.`}
      canonical={canonical}
      geoRegion={`US-${String(state.code).toUpperCase()}`}
      geoPlacename={state.name}
      summary={unavailable
        ? 'The Directory Is Temporarily Unavailable. Please Check Back Shortly.'
        : `${count} ${count === 1 ? 'Room' : 'Rooms'} In ${state.name} ${count === 1 ? 'Lists' : 'List'} ${game.label} Among The Games They Spread.`}
      breadcrumbs={[
        { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
        { name: 'United States', href: '/hub/poker-near-me/in' },
        { name: state.name, href: `/hub/poker-near-me/in/${state.slug}` },
        { name: title, href: gamePagePath(state.code, game.slug) },
      ]}
      rooms={rooms}
      related={related}
    />
  );
}
