/**
 * Poker Tournaments This Weekend In A City. ISR keeps dates current.
 * A city with rooms always answers 200: this weekend, else upcoming, else
 * the rooms themselves. Unknown cities 404. A failed schedule read is 503
 * only when the directory itself could not be read.
 */
import PokerNearMeIntentPage from '../../../../../../src/components/poker-near-me/PokerNearMeIntentPage';
import { cityTitleToSlug } from '../../../../../../src/lib/home-games/locationUtils';
import { cityWeekendPagePath } from '../../../../../../src/lib/poker-near-me/intentPages.mjs';
import { loadWeekendTournamentPage } from '../../../../../../src/lib/seo/loadWeekendTournamentPage.mjs';
import { WEEKEND_PAGE_REVALIDATE_S, weekendEventJsonLd } from '../../../../../../src/lib/seo/weekendTournamentPages.mjs';
import { SIGNUP_DIAMONDS_SENTENCE } from '../../../../../../src/lib/seo/round3Copy.mjs';

export async function getStaticPaths() {
  return { paths: [], fallback: 'blocking' };
}

export async function getStaticProps({ params }) {
  const loaded = await loadWeekendTournamentPage({
    stateSlug: params?.state,
    citySlug: params?.city,
  });
  if (loaded.notFound) return { notFound: true, revalidate: 60 };
  if (loaded.unavailable && !(loaded.rooms || []).length) {
    return { props: { unavailable: true, state: loaded.state, city: loaded.city, tournaments: [], rooms: [], mode: 'rooms' }, revalidate: 60 };
  }
  const city = loaded.city;
  const canonicalPath = cityWeekendPagePath(loaded.state.code, city);
  return {
    props: {
      state: loaded.state,
      city,
      canonicalPath,
      tournaments: loaded.content.tournaments,
      rooms: loaded.content.rooms,
      mode: loaded.content.mode,
      unavailable: Boolean(loaded.unavailable),
    },
    revalidate: WEEKEND_PAGE_REVALIDATE_S,
  };
}

export default function CityWeekendTournamentsPage({ state, city, canonicalPath, tournaments = [], rooms = [], mode, unavailable }) {
  const place = city || state?.name || 'This City';
  const title = `Poker Tournaments This Weekend In ${place}`;
  const path = canonicalPath || `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}/this-weekend`;
  const summary = unavailable
    ? 'The Tournament Schedule Is Temporarily Unavailable. The Rooms In This Area Are Listed Below.'
    : mode === 'weekend'
      ? `${tournaments.length} Tournaments In ${place} This Friday To Sunday, From The Schedules Each Room Publishes.`
      : mode === 'upcoming'
        ? `No Published Tournament Is On File For ${place} This Weekend. These Upcoming Tournaments Are The Next Events Rooms Have Published.`
        : `No Published Tournament Is On File For ${place} Right Now. These Are The Listed Rooms In This Area. Call Before You Travel.`;

  return (
    <>
      <PokerNearMeIntentPage
        title={title}
        description={`${title}. ${summary} ${SIGNUP_DIAMONDS_SENTENCE}`}
        canonical={`https://smarter.poker${path}`}
        geoRegion={`US-${String(state.code).toUpperCase()}`}
        geoPlacename={`${place}, ${state.code}`}
        summary={summary}
        breadcrumbs={[
          { name: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
          { name: 'United States', href: '/hub/poker-near-me/in' },
          { name: state.name, href: `/hub/poker-near-me/in/${state.slug}` },
          { name: city, href: `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}` },
          { name: title, href: path },
        ]}
        tournaments={tournaments}
        rooms={tournaments.length ? null : rooms}
        related={[
          { name: `Poker Rooms In ${city}`, href: `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}` },
          { name: `Poker Tournaments This Weekend In ${state.name}`, href: `/hub/poker-near-me/in/${state.slug}/tournaments/this-weekend` },
          { name: `Commander Home Games In ${state.name}`, href: `/hub/home-games/in/${state.code.toLowerCase()}` },
          { name: 'Public Poker Clubs', href: '/hub/poker-clubs' },
        ]}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': weekendEventJsonLd(tournaments, `https://smarter.poker${path}`),
          }).replace(/</g, '\\u003c'),
        }}
      />
    </>
  );
}
