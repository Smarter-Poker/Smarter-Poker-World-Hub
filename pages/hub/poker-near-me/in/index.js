import PokerNearMeLocationPage from '../../../../src/components/poker-near-me/PokerNearMeLocationPage';
import SmarterAccountUnlockGate from '../../../../src/components/seo/SmarterAccountUnlockGate';
import { aggregateVenueStates, fetchPokerVenueLocation, venueLocationCanonical, venuesWithoutAState } from '../../../../src/lib/poker-near-me/locationPages';
import { useRoomLabel, withPageVenueStats } from '../../../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../../../src/lib/server/venueStats.mjs';

export async function getServerSideProps({ req, res, query }) {
  try {
    const result = await fetchPokerVenueLocation({ req });
    const states = aggregateVenueStates(result.venues);
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdownRequested =
      acceptHeader.includes('text/markdown') ||
      query?.format === 'md' ||
      req?.url?.includes('format=md');
    if (isMarkdownRequested) {
      const { renderLocationDirectoryMarkdown } = await import('../../../../src/lib/seo/markdownIngestion.mjs');
      const mdContent = renderLocationDirectoryMarkdown({
        title: 'Live Poker Rooms By State And City',
        description: 'Browse Casino Poker Rooms And Cardrooms By State, Then Move Into City-Level Venue Profiles, Schedules, And What Players Report.',
        canonicalUrl: venueLocationCanonical(),
        states,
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
    return { props: {
      venueStats: await getVenueStatsProps(),
      venues: [],
      resultCount: result.venues.length,
      states,
      unplacedVenues: venuesWithoutAState(result.venues),
      degraded: result.degraded,
      dataSource: result.dataSource,
      dataRevision: result.dataRevision,
      snapshot: result.snapshot,
      fetchedAt: result.fetchedAt,
    } };
  } catch (_) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    return { props: { venueStats: await getVenueStatsProps(), venues: [], resultCount: 0, states: [], unplacedVenues: [], degraded: true, dataSource: 'unavailable', dataRevision: null, snapshot: null, fetchedAt: null } };
  }
}

function PokerLocationsIndex({ venueStats: _venueStats, ...props }) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  return (
    <PokerNearMeLocationPage
      {...props}
      title="Live Poker Rooms By State And City"
      description="Browse verified casino poker rooms and cardrooms by state, then move into city-level venue profiles, schedules, and live player signals."
      canonical={venueLocationCanonical()}
      conversionCta={(
        <div style={{ display: 'grid', gap: 18 }}>
          <SmarterAccountUnlockGate compact
            variant="live-venue-intel"
            context="pnm-locations-index"
            title="Save Rooms & Get Tournament Alerts Across All 50 States"
            redirectPath="/hub/poker-near-me/in"
          />
        </div>
      )}
    />
  );
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PokerLocationsIndex);
