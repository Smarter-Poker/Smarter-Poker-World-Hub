/**
 * The map for a page that has words or lists BELOW it.
 *
 * The map only loads in the browser. Until it does, this draws the map's own empty frame, so
 * the page already has its final shape. Without it, Poker Series and Poker Tours drew their
 * list where the map belongs and then threw it 615px down the phone when the map arrived
 * (layout shift 0.385 and 0.365, measured 2027-01-02).
 */
import dynamic from 'next/dynamic';

export function MapFrameWhileLoading() {
  return (
    <div className="pnm-map-surface" aria-hidden="true" data-map-frame-while-loading="true">
      <div className="pnm-map-surface__header" />
      <div className="pnm-map-surface__viewport" />
    </div>
  );
}

const PageVenueMap = dynamic(() => import('./VenueMap').then((m) => ({ default: m.default })), {
  ssr: false,
  loading: MapFrameWhileLoading,
});

export const PageMapErrorBoundary = dynamic(() => import('./VenueMap').then((m) => ({ default: m.MapErrorBoundary })), {
  ssr: false,
  loading: MapFrameWhileLoading,
});

export default PageVenueMap;
