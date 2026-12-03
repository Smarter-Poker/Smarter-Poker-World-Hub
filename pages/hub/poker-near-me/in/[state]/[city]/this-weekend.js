/**
 * "Poker Tournaments This Weekend In <City>" (intentPages.mjs). 404 below
 * the tournament floor; 503 when the schedule could not be read.
 */
import PokerNearMeIntentPage from '../../../../../../src/components/poker-near-me/PokerNearMeIntentPage';
import { resolveStateSlug } from '../../../../../../src/lib/poker-near-me/locationPages';
import { cityTitleToSlug } from '../../../../../../src/lib/home-games/locationUtils';
import {
  cityWeekendPagePath,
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
  weekendWindowDates,
} from '../../../../../../src/lib/poker-near-me/intentPagesServer.mjs';

export async function getServerSideProps({ params, req, res }) {
  const state = resolveStateSlug(params?.state);
  const citySlug = String(params?.city || '');
  if (!state || !citySlug) return { notFound: true };
  const dates = weekendWindowDates();
  if (dates.length === 0) return { notFound: true };
  const origin = requestOrigin(req);
  const { complete, rows } = await fetchIntentRows({ origin, dates, state: state.code });
  const cityName = rows.map((row) => String(row.city || '').trim()).find((city) => city && cityTitleToSlug(city) === cityTitleToSlug(citySlug)) || null;
  if (!cityName) {
    if (complete) return { notFound: true };
    res.statusCode = 503;
    res.setHeader('Retry-After', '120');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { state, city: null, tournaments: [], related: [], unavailable: true } };
  }
  const canonicalPath = cityWeekendPagePath(state.code, cityName);
  if (`/hub/poker-near-me/in/${params.state}/${citySlug}/this-weekend` !== canonicalPath) {
    return { redirect: { destination: canonicalPath, permanent: true } };
  }
  const tournaments = tournamentsForIntent(rows, { state: state.code, city: cityName, intent: 'this-weekend', dates });
  if (!tournamentPageQualifies(tournaments, { city: cityName }) && complete) return { notFound: true };
  if (!complete) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '120');
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
  }
  const related = await intentRelatedLinks({ origin, state, city: cityName, excludePath: canonicalPath });
  return {
    props: {
      state,
      city: cityName,
      tournaments: complete ? tournaments.map(publicTournamentRow) : [],
      related,
      unavailable: !complete,
    },
  };
}

export default function CityWeekendTournamentsPage({ state, city, tournaments, related, unavailable }) {
  const place = city || state.name;
  const title = tournamentPageTitle('this-weekend', place);
  const rooms = roomCount(tournaments);
  const path = city ? cityWeekendPagePath(state.code, city) : `/hub/poker-near-me/in/${state.slug}`;
  return (
    <PokerNearMeIntentPage
      title={title}
      description={`${tournaments.length} Live Poker Tournaments At ${rooms} ${place}, ${state.code} Poker ${rooms === 1 ? 'Room' : 'Rooms'} This Friday To Sunday, With Start Times, Buy-Ins, And Room Details.`}
      canonical={`https://smarter.poker${path}`}
      summary={unavailable
        ? 'The Tournament Schedule Is Temporarily Unavailable. Please Check Back Shortly.'
        : `${tournaments.length} Tournaments At ${rooms} ${rooms === 1 ? 'Room' : 'Rooms'} In ${place} This Friday To Sunday, From The Schedules Each Room Publishes.`}
      breadcrumbs={[
        { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
        { name: state.name, href: `/hub/poker-near-me/in/${state.slug}` },
        ...(city ? [{ name: city, href: `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}` }] : []),
        { name: title, href: path },
      ]}
      tournaments={tournaments}
      related={[
        ...related,
        ...(city ? [{
          name: `Commander Home Games In ${city}, ${state.code}`,
          href: `/hub/home-games/in/${state.code.toLowerCase()}/${cityTitleToSlug(city)}`,
          meta: 'Address Revealed After Host Approval',
        }] : []),
      ]}
    />
  );
}
