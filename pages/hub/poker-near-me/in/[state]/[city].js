import PokerNearMeLocationPage from '../../../../../src/components/poker-near-me/PokerNearMeLocationPage';
import SmarterAccountUnlockGate from '../../../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterConversionCta from '../../../../../src/components/seo/SmarterConversionCta';
import SmarterLocalGeoActionBar from '../../../../../src/components/seo/SmarterLocalGeoActionBar';
import { cityTitleToSlug, citySlugToTitle } from '../../../../../src/lib/home-games/locationUtils';
import { fetchPokerVenueLocation, resolveStateSlug, venueLocationCanonical } from '../../../../../src/lib/poker-near-me/locationPages';

import { firstThatFits, roomsDescription } from '../../../../../src/lib/seo/titleFit';
import { pokerNearMeLocationIntro } from '../../../../../src/lib/seo/pokerNearMeLocationIntro.mjs';
import { nearbyStatesWithRooms } from '../../../../../src/lib/seo/nearbyPokerPlaces.mjs';
import { findMajorMetro, majorMetroRooms } from '../../../../../src/lib/seo/majorMetroPages.mjs';
import { intentRelatedLinks, nextTournamentsAt, requestOrigin } from '../../../../../src/lib/poker-near-me/intentPagesServer.mjs';
// AEO phase 3 (2026-09-18): one template with nothing measuring it. The
// longest live combination, "Poker Rooms in Multiple Locations, North
// Carolina", rendered at 65 characters once SEOHead appends the brand, so
// a result cut it. The state name steps down to its code rather than the
// city being lost.

export async function getServerSideProps({ params, req, res, query }) {
  const rawStateParam = String(params?.state || '').trim();
  const rawCityParam = String(params?.city || '').replace(/\.md$/i, '').trim();
  if (/^\[.+\]$/.test(rawStateParam) || /^\[.+\]$/.test(rawCityParam)) {
    return { redirect: { destination: '/hub/poker-near-me/lobby', permanent: true } };
  }
  const state = resolveStateSlug(params?.state);
  if (!state) return { notFound: true };
  const rawCitySlug = String(params?.city || '').replace(/\.md$/i, '');
  const requestedCity = citySlugToTitle(rawCitySlug);
  if (!requestedCity) return { notFound: true };

  try {
    const result = await fetchPokerVenueLocation({ req, state: state.code, city: requestedCity });
    const metro = findMajorMetro(state.code, requestedCity);
    let metroPage = false;
    if (!result.venues.length && !result.degraded && metro) {
      const national = await fetchPokerVenueLocation({ req, state: undefined }).catch(() => ({ venues: [] }));
      const rooms = majorMetroRooms(metro, national.venues || []);
      if (rooms.length) {
        result.venues = rooms;
        result.nearbyVenues = [];
        result.nearbyRadiusMiles = metro.radiusMiles;
        metroPage = true;
      }
    }
    if (!result.venues.length && !result.degraded) return { notFound: true };
    const canonicalCity = metroPage ? requestedCity : (result.venues[0]?.city || requestedCity);
    const canonicalPath = `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(canonicalCity)}`;
    if (`/hub/poker-near-me/in/${params.state}/${rawCitySlug}` !== canonicalPath) {
      return { redirect: { destination: canonicalPath, permanent: true } };
    }
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdownRequested =
      acceptHeader.includes('text/markdown') ||
      query?.format === 'md' ||
      String(params?.city || '').endsWith('.md') ||
      req?.url?.includes('format=md');
    if (isMarkdownRequested) {
      const { renderLocationDirectoryMarkdown } = await import('../../../../../src/lib/seo/markdownIngestion.mjs');
      const mdContent = renderLocationDirectoryMarkdown({
        title: `${metroPage ? 'Poker Rooms Near' : 'Poker Rooms In'} ${canonicalCity}, ${state.name}`,
        description: metroPage
          ? `Find Casino Poker Rooms And Cardrooms Near ${canonicalCity}, ${state.name}. The Live Directory Lists Nearby Rooms And Invents None.`
          : `Find Casino Poker Rooms And Cardrooms In ${canonicalCity}, ${state.name}. Compare Venue Profiles, Schedules, Room Details, And Current Discovery Signals.`,
        canonicalUrl: venueLocationCanonical(state.code, canonicalCity),
        stateCode: state.code,
        stateName: state.name,
        city: canonicalCity,
        venues: result.venues,
        resultCount: result.venues.length,
      });
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Cache-Control', result.degraded ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=1800');
      res.setHeader('Vary', 'Accept');
      res.write(mdContent);
      res.end();
      return { props: {} };
    }
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', result.degraded ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=1800');
    const nextUp = nextTournamentsAt({ origin: requestOrigin(req), venues: result.venues }).catch(() => []);
    const searchLinks = await intentRelatedLinks({
      origin: requestOrigin(req),
      state,
      city: canonicalCity,
      venues: result.venues,
      excludePath: canonicalPath,
    }).catch(() => []);
    const locationIntro = pokerNearMeLocationIntro({
      city: canonicalCity,
      stateName: state.name,
      stateCode: state.code,
      venues: result.venues,
      metro: metroPage,
      radiusMiles: metroPage ? metro.radiusMiles : null,
    });
    const national = await fetchPokerVenueLocation({ req, state: undefined }).catch(() => ({ venues: [] }));
    const nearbyStates = nearbyStatesWithRooms(state.code, national.venues || []);
    return { props: { ...result, state, city: canonicalCity, locationIntro, nearbyStates, searchLinks, metroPage, nextTournaments: await nextUp } };
  } catch (_) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    return { props: { venues: [], state, city: requestedCity, degraded: true, dataSource: 'unavailable', dataRevision: null, snapshot: null, fetchedAt: null } };
  }
}
export default function PokerCityPage({ state, city, ...props }) {
  const cityPath = `/hub/poker-near-me/in/${state.slug}/${cityTitleToSlug(city)}`;
  return (
    <PokerNearMeLocationPage
      {...props}
      stateCode={state.code}
      stateName={state.name}
      city={city}
      title={firstThatFits([
        `${props.metroPage ? 'Poker Rooms Near' : 'Poker Rooms In'} ${city}, ${state.name}`,
        `${props.metroPage ? 'Poker Rooms Near' : 'Poker Rooms In'} ${city}, ${state.code}`,
        `${props.metroPage ? 'Poker Rooms Near' : 'Poker Rooms In'} ${city}`,
      ])}
      description={props.locationIntro?.venueCount
        ? roomsDescription({
          count: props.locationIntro.venueCount,
          near: props.metroPage,
          place: `${city}, ${state.code}`,
          facts: props.locationIntro.stakes?.length ? props.locationIntro.stakes : props.locationIntro.games,
        })
        : `Find Casino Poker Rooms And Cardrooms ${props.metroPage ? 'Near' : 'In'} ${city}, ${state.name}. Compare Venue Profiles, Schedules, Room Details, And Current Discovery Signals.`}
      canonical={venueLocationCanonical(state.code, city)}
      conversionCta={(
        <div style={{ display: 'grid', gap: 18 }}>
          <SmarterLocalGeoActionBar
            locationLabel={`${city}, ${state.code}`}
            slug={`${state.slug}-${cityTitleToSlug(city)}`}
            redirectPath={cityPath}
            venueCount={Array.isArray(props.venues) ? props.venues.length : 0}
            vertical="pnm-city"
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={`pnm-city-${state.slug}-${cityTitleToSlug(city)}`}
            title={`See Live ${city} Waitlists, Peak Hours & Seat Alerts Free`}
            redirectPath={cityPath}
          />
          <SmarterConversionCta
            eyebrow={`Free ${city} Poker Directory Account`}
            title={`Find Live Games & Track Sessions In ${city}, ${state.name} Free`}
            description={`Create A Free Smarter.Poker Account To Save Favorite ${city} Poker Rooms, Check In Live, And Track Your Cash Game Profit.`}
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=${encodeURIComponent(cityPath)}&src=pnm-city`}
            secondaryLabel="Sign In"
            secondaryHref={`/auth/login?redirect=${encodeURIComponent(cityPath)}`}
            highlights={['Free Account', 'Live Room Check-Ins', 'Bankroll Tracker']}
          />
        </div>
      )}
    />
  );
}
