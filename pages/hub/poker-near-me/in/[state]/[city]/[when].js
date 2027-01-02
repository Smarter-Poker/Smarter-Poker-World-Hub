import { sparseIntentResponse } from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';
/**
 * "Poker Tournaments This Week In <City>" and "This Weekend" (intentPages.mjs). 404 below
 * the tournament floor; 503 when the schedule could not be read.
 */
import PokerNearMeIntentPage, { SparseIntentPage } from '../../../../../../src/components/poker-near-me/PokerNearMeIntentPage';
import { resolveStateSlug } from '../../../../../../src/lib/poker-near-me/locationPages';
import { findMajorMetro } from '../../../../../../src/lib/seo/majorMetroPages.mjs';
import { cityTitleToSlug } from '../../../../../../src/lib/home-games/locationUtils';
import {
  CITY_TOURNAMENT_INTENTS,
  cityTournamentPagePath,
  intentWindowWords,
  roomCount,
  tournamentPageQualifies,
  tournamentPageTitle,
  tournamentsForIntent,
} from '../../../../../../src/lib/poker-near-me/intentPages.mjs';
import {
  fetchIntentRows,
  intentRelatedLinks,
  publicTournamentRow,
  requestOrigin,
  intentWindowDates,
} from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const state = resolveStateSlug(params?.state);
  const citySlug = String(params?.city || '');
  const when = String(params?.when || '');
  if (!state || !citySlug || !CITY_TOURNAMENT_INTENTS.includes(when)) return { notFound: true };
  const dates = intentWindowDates(when);
  if (dates.length === 0) return { notFound: true };
  const origin = requestOrigin(req);
  let { complete, rows } = await fetchIntentRows({ origin, dates, state: state.code });
  let cityName = rows.map((row) => String(row.city || '').trim()).find((city) => city && cityTitleToSlug(city) === cityTitleToSlug(citySlug)) || null;
  let metro = null;
  if (!cityName && complete) {
    // No card room inside the city: list the rooms around it, over the state line too.
    metro = findMajorMetro(state.code, citySlug);
    if (metro) {
      ({ complete, rows } = await fetchIntentRows({ origin, dates }));
      if (complete) cityName = metro.city;
    }
  }
  if (!cityName) {
    if (complete) return sparseIntentResponse(res, state);
    res.statusCode = 503;
    res.setHeader('Retry-After', '120');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { state, when, city: null, tournaments: [], related: [], unavailable: true } };
  }
  const canonicalPath = cityTournamentPagePath(state.code, cityName, when);
  if (`/hub/poker-near-me/in/${params.state}/${citySlug}/${when}` !== canonicalPath) {
    return { redirect: { destination: canonicalPath, permanent: true } };
  }
  const tournaments = tournamentsForIntent(rows, { state: state.code, city: cityName, intent: when, dates, metro, now: new Date() });
  if (!tournamentPageQualifies(tournaments, { city: cityName }) && complete) return sparseIntentResponse(res, state);
  const publicRows = complete ? tournaments.map(publicTournamentRow) : [];
  const related = await intentRelatedLinks({ origin, state, city: cityName, excludePath: canonicalPath });

  res.setHeader('Vary', 'Accept');
  if (!complete) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '120');
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
  }

  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested = acceptHeader.includes('text/markdown') || query?.format === 'md' || String(req?.url || '').includes('format=md');
  if (isMarkdownRequested && complete) {
    const { renderIntentPageMarkdown } = await import('../../../../../../src/lib/seo/markdownIngestion.mjs');
    const title = tournamentPageTitle(when, cityName, Boolean(metro));
    const rooms = roomCount(publicRows);
    const md = renderIntentPageMarkdown({
      title,
      description: `${publicRows.length} Live Poker Tournaments At ${rooms} Poker ${rooms === 1 ? 'Room' : 'Rooms'} ${metro ? 'Near' : 'In'} ${cityName}, ${state.code} ${intentWindowWords(when)}.`,
      canonicalUrl: `https://smarter.poker${canonicalPath}`,
      kind: 'tournaments',
      tournaments: publicRows,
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
      when,
      near: Boolean(metro),
      city: cityName,
      tournaments: publicRows,
      related,
      unavailable: !complete,
    },
  };
}

export default function CityTournamentsPage({ sparse, state, when, near = false, city, tournaments, related, unavailable }) {
  if (sparse) return <SparseIntentPage state={state} />;
  const place = city || state.name;
  const title = tournamentPageTitle(when, place, near);
  const rooms = roomCount(tournaments);
  const path = city ? cityTournamentPagePath(state.code, city, when) : `/hub/poker-near-me/in/${state.slug}`;
  return (
    <PokerNearMeIntentPage
      title={title}
      description={`${tournaments.length} Live Poker Tournaments At ${rooms} Poker ${rooms === 1 ? 'Room' : 'Rooms'} ${near ? 'Near' : 'In'} ${place}, ${state.code} ${intentWindowWords(when)}, With Start Times, Buy-Ins, And Room Details.`}
      canonical={`https://smarter.poker${path}`}
      geoRegion={`US-${String(state.code).toUpperCase()}`}
      geoPlacename={`${place}, ${state.code}`}
      summary={unavailable
        ? 'The Tournament Schedule Is Temporarily Unavailable. Please Check Back Shortly.'
        : `${tournaments.length} Tournaments At ${rooms} ${rooms === 1 ? 'Room' : 'Rooms'} ${near ? 'Near' : 'In'} ${place} ${intentWindowWords(when)}, From The Schedules Each Room Publishes.`}
      breadcrumbs={[
        { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
        { name: 'United States', href: '/hub/poker-near-me/in' },
        { name: state.name, href: `/hub/poker-near-me/in/${state.slug}` },
        ...(city ? [{ name: city, href: `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}` }] : []),
        { name: title, href: path },
      ]}
      tournaments={tournaments}
      related={[
        ...related,
        // The state page, never the city page: a city page exists only while a
        // public home game does, and answers 404 the rest of the time.
        {
          name: `Commander Home Games In ${state.name}`,
          href: `/hub/home-games/in/${state.code.toLowerCase()}`,
          meta: 'General Location · Contact The Host Directly For The Address',
        },
      ]}
    />
  );
}
