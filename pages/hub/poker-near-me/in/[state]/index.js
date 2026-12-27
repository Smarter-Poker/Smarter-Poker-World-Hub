import PokerNearMeLocationPage from '../../../../../src/components/poker-near-me/PokerNearMeLocationPage';
import SmarterAccountUnlockGate from '../../../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterConversionCta from '../../../../../src/components/seo/SmarterConversionCta';
import SmarterLocalGeoActionBar from '../../../../../src/components/seo/SmarterLocalGeoActionBar';
import { aggregateVenueCities, fetchPokerVenueLocation, resolveStateSlug, venueLocationCanonical } from '../../../../../src/lib/poker-near-me/locationPages';

import { firstThatFits } from '../../../../../src/lib/seo/titleFit';
import { pokerNearMeLocationIntro } from '../../../../../src/lib/seo/pokerNearMeLocationIntro.mjs';
import { nearbyStatesWithRooms } from '../../../../../src/lib/seo/nearbyPokerPlaces.mjs';
import { intentRelatedLinks, requestOrigin } from '../../../../../src/lib/poker-near-me/intentPagesServer.mjs';
import { useRoomLabel, withPageVenueStats } from '../../../../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../../../../src/lib/server/venueStats.mjs';
// AEO phase 3 (2026-09-18): one template with nothing measuring it. The
// longest live combination, "Poker Rooms in Multiple Locations, North
// Carolina", rendered at 65 characters once SEOHead appends the brand, so
// a result cut it. The state name steps down to its code rather than the
// city being lost.

export async function getServerSideProps({ params, req, res, query }) {
  const rawState = String(params?.state || '').replace(/\.md$/i, '');
  if (rawState === '[state]' || /^\[.+\]$/.test(rawState.trim())) {
    return { redirect: { destination: '/hub/poker-near-me/lobby', permanent: true } };
  }
  const state = resolveStateSlug(rawState);
  if (!state) return { notFound: true };
  if (rawState !== state.slug) {
    return { redirect: { destination: `/hub/poker-near-me/in/${state.slug}`, permanent: true } };
  }
  try {
    const result = await fetchPokerVenueLocation({ req, state: state.code });
    if (!result.venues.length && !result.degraded) return { notFound: true };
    const cities = aggregateVenueCities(result.venues, state.code);
    const national = await fetchPokerVenueLocation({ req, state: undefined }).catch(() => ({ venues: [] }));
    const nearbyStates = nearbyStatesWithRooms(state.code, national.venues || []);
    const locationIntro = pokerNearMeLocationIntro({
      stateName: state.name,
      stateCode: state.code,
      venues: result.venues,
    });
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdownRequested =
      acceptHeader.includes('text/markdown') ||
      query?.format === 'md' ||
      String(params?.state || '').endsWith('.md') ||
      req?.url?.includes('format=md');
    if (isMarkdownRequested) {
      const { renderLocationDirectoryMarkdown } = await import('../../../../../src/lib/seo/markdownIngestion.mjs');
      const mdContent = renderLocationDirectoryMarkdown({
        title: `Poker Rooms In ${state.name}`,
        description: `Explore Casino Poker Rooms And Cardrooms Across ${state.name}, With Direct Venue Profiles, Room Details, Schedules, And Live Discovery Tools.`,
        canonicalUrl: venueLocationCanonical(state.code),
        stateCode: state.code,
        stateName: state.name,
        venues: result.venues,
        cities,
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
    const searchLinks = await intentRelatedLinks({
      origin: requestOrigin(req),
      state,
      venues: result.venues,
      excludePath: `/hub/poker-near-me/in/${state.slug}`,
    }).catch(() => []);
    return { props: { ...result, state, cities, nearbyStates, locationIntro, searchLinks, venueStats: await getVenueStatsProps() } };
  } catch (_) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    return { props: { venueStats: await getVenueStatsProps(), venues: [], state, cities: [], nearbyStates: [], locationIntro: null, degraded: true, dataSource: 'unavailable', dataRevision: null, snapshot: null, fetchedAt: null } };
  }
}
function PokerStatePage({ state, venueStats: _venueStats, ...props }) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const statePath = `/hub/poker-near-me/in/${state.slug}`;
  return (
    <PokerNearMeLocationPage
      {...props}
      stateCode={state.code}
      stateName={state.name}
      title={firstThatFits([
        `Poker Rooms In ${state.name}`,
        `Poker Rooms In ${state.code}`,
      ])}
      description={props.locationIntro?.venueCount
        ? `${props.locationIntro.venueCount} Poker Rooms In ${state.name}. ${((props.locationIntro.games || []).slice(0, 3).join(', ') || 'Open A Room Profile For Games, Hours And Directions')}.`
        : `Explore Casino Poker Rooms And Cardrooms Across ${state.name}, With Direct Venue Profiles, Room Details, Schedules, And Live Discovery Tools.`}
      canonical={venueLocationCanonical(state.code)}
      conversionCta={(
        <div style={{ display: 'grid', gap: 18 }}>
          <SmarterLocalGeoActionBar
            locationLabel={state.name}
            slug={state.slug}
            redirectPath={statePath}
            venueCount={Array.isArray(props.venues) ? props.venues.length : 0}
            vertical="pnm-state"
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={`pnm-state-${state.slug}`}
            title={`See Live ${state.name} Waitlists, Peak Hours & Seat Alerts Free`}
            redirectPath={statePath}
          />
          <SmarterConversionCta
            eyebrow={`Free ${state.name} Poker Directory Account`}
            title={`Find Live Games & Track Sessions In ${state.name} Free`}
            description={`Create A Free Smarter.Poker Account To Save Favorite ${state.name} Poker Rooms, Check In Live, And Track Your Cash Game Profit.`}
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=${encodeURIComponent(statePath)}&src=pnm-state`}
            secondaryLabel="Sign In"
            secondaryHref={`/auth/login?redirect=${encodeURIComponent(statePath)}`}
            highlights={['Free Account', `${roomLabel} Poker Rooms`, 'Bankroll Tracker']}
          />
        </div>
      )}
    />
  );
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PokerStatePage);
