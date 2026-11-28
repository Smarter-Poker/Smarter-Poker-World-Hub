/**
 * The room counts a React page renders: the read its data function made.
 *
 * A page whose getServerSideProps or getStaticProps (ISR) states a room count
 * returns `venueStats: await getVenueStatsProps()` (src/lib/server/venueStats.mjs)
 * in its props and exports `withPageVenueStats(Page)`. That wrapper hands the
 * prop to VenueStatsProvider, so the page and every shared component inside it
 * (the conversion CTA, the feature lander, the hub summary) render that one
 * read. The browser receives the same props in __NEXT_DATA__, so the server
 * HTML and the hydrated tree state the same figure.
 *
 * The provider lives on the page, not in pages/_app.js, because the app shell
 * has a static-module ceiling (__tests__/the-app-shell-stays-light.law.test.mjs).
 * Anything outside a wrapped page (the shell's guest bars, a static page)
 * renders the snapshot from src/lib/venueCount.mjs, on the server and in the
 * browser alike: exactly what it rendered before.
 *
 * __tests__/the-pages-state-the-live-room-count.law.test.mjs pins this.
 */
import { createContext, createElement, useContext } from 'react';
import { SNAPSHOT_VENUE_STATS } from './venueCount.mjs';
import { isVenueStats, withVenueStats } from './venueClaims.mjs';

const VenueStatsContext = createContext(null);

export function VenueStatsProvider({ stats, children }) {
  return createElement(VenueStatsContext.Provider, { value: isVenueStats(stats) ? stats : null }, children);
}

/** The read this page was rendered with, or the snapshot. Never null. */
export function useVenueStats() {
  return useContext(VenueStatsContext) || SNAPSHOT_VENUE_STATS;
}

/** "470+" style label for the listed-room total, from this page's read. */
export function useRoomLabel() {
  return useVenueStats().label;
}

/**
 * Run a synchronous `read` (a lookup into a catalog whose strings call
 * currentRoomLabel()) with this page's read as the current scope.
 */
export function useWithVenueStats() {
  const stats = useVenueStats();
  return (read) => withVenueStats(stats, read);
}

/**
 * Wrap a page component so its `venueStats` prop is the read every component
 * inside it states. Statics (getLayout and the like) are carried across.
 */
export function withPageVenueStats(Page) {
  function PageWithVenueStats(props) {
    return createElement(VenueStatsProvider, { stats: props?.venueStats }, createElement(Page, props));
  }
  Object.assign(PageWithVenueStats, Page);
  PageWithVenueStats.displayName = `withPageVenueStats(${Page.displayName || Page.name || 'Page'})`;
  return PageWithVenueStats;
}
