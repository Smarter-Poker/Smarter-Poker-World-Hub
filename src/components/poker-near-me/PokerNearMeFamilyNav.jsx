import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';

import { pnmPageName, trackPnmAttribution } from '../../lib/poker-near-me/attribution';

const GlobalSearchOverlay = dynamic(() => import('./GlobalSearchOverlay'), { ssr: false });

export function DiscoveryArt({ index }) {
  return <span className="pnm-art" aria-hidden="true" style={{
    backgroundPosition: ((index % 4) * 100 / 3) + '% ' + (Math.floor(index / 4) * 100 / 3) + '%',
  }} />;
}

const FAMILY_LINKS = [
  { label: 'Nearby', href: '/hub/poker-near-me/lobby', matches: ['/hub/poker-near-me/lobby'] },
  { label: 'Venues', href: '/hub/poker-near-me/venues', matches: ['/hub/poker-near-me/venues', '/hub/venues'] },
  { label: 'Cash Games', href: '/hub/poker-near-me/live-games', matches: ['/hub/poker-near-me/live-games'], live: true },
  { label: 'Map', href: '/hub/poker-near-me/map', matches: ['/hub/poker-near-me/map'] },
  { label: 'Locations', href: '/hub/poker-near-me/in', matches: ['/hub/poker-near-me/in'] },
  { label: 'Events', href: '/hub/events-calendar', matches: ['/hub/events-calendar', '/hub/poker-near-me/events', '/hub/poker-near-me/daily-tournaments', '/hub/poker-near-me/events-calendar', '/hub/poker-near-me/daily', '/hub/poker-near-me/calendar'] },
  { label: 'Series', href: '/hub/poker-near-me/series', matches: ['/hub/poker-near-me/series', '/hub/poker-series', '/hub/series'] },
  { label: 'Tours', href: '/hub/poker-tours', matches: ['/hub/poker-tours', '/hub/tours', '/hub/poker-near-me/tours'] },
  { label: 'Home Games', href: '/hub/home-games', matches: ['/hub/home-games'] },
  { label: 'Saved', href: '/hub/poker-near-me/saved', matches: ['/hub/poker-near-me/saved'] },
  { label: 'Daily Tournaments', href: '/hub/daily-tournaments', matches: ['/hub/daily-tournaments'] },
  { label: 'Trip Planner', href: '/hub/poker-near-me/roadtrip', matches: ['/hub/poker-near-me/roadtrip'] },
  { label: 'Alerts', href: '/hub/poker-near-me/alerts', matches: ['/hub/poker-near-me/alerts'] },
  { label: 'Friends', href: '/hub/friends', matches: ['/hub/friends'] },
  { label: 'More Tools', href: '/hub/poker-near-me/more', matches: ['/hub/poker-near-me/more'] },
  { label: 'Compare Venues', href: '/hub/poker-near-me/compare', matches: ['/hub/poker-near-me/compare'] },
];
const sections = [
  ['Find A Game', [[0,4],[1,2],[2,0],[8,3],[3,5],[4,11]]],
  ['Tournaments', [[5,9],[10,6],[6,10],[7,1]]],
  ['Planning And Tools', [[11,12],[12,13],[9,7],[15,14],[13,15],[14,8]]],
];

function consoleNavClassName(className) {
  const consumerClasses = String(className || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => (
      token === 'pnm-family-nav--standalone'
        ? 'pnm-console-family-nav--standalone'
        : token
    ));
  return ['pnm-console-family-nav', ...consumerClasses].join(' ');
}

/**
 * Low-profile shared navigation for every Poker Near Me discovery surface.
 * It deliberately owns no data or page state; it only provides stable routes
 * so the independent pages keep their existing handlers and fetch lifecycles.
 */
const CARRY_PATHS = new Set([
  '/hub/poker-near-me/lobby',
  '/hub/poker-near-me/venues',
  '/hub/poker-near-me/live-games',
  '/hub/poker-near-me/map',
  '/hub/events-calendar',
  '/hub/poker-near-me/series',
  '/hub/poker-tours',
]);

function buildCarriedQuerySuffix(query) {
  if (!query || typeof query !== 'object') return '';
  const params = new URLSearchParams();
  const scalar = (val) => (typeof val === 'string' ? val.trim() : '');
  const state = scalar(query.state).toUpperCase();
  if (/^[A-Z]{2}$/.test(state)) params.set('state', state);
  const game = scalar(query.game || query.gameType);
  if (game && game !== 'all' && game.length <= 32) params.set('game', game);
  const maxBuyin = scalar(query.maxBuyin);
  if (/^\d{1,7}$/.test(maxBuyin)) params.set('maxBuyin', maxBuyin);
  const day = scalar(query.day);
  if (day && day !== 'all' && day.length <= 16) params.set('day', day);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export default function PokerNearMeFamilyNav({ className = '' }) {
  const router = useRouter();
  const path = (router.asPath || router.pathname || '').split('?')[0];
  // Every Poker Near Me page has this bar, so this counts every page once per visit to it.
  useEffect(() => { if (router.isReady !== false && path) trackPnmAttribution('page_view', { surface: pnmPageName(path) }); }, [path, router.isReady]);
  const carriedSuffix = buildCarriedQuerySuffix(router?.query);
  const resolvedLinks = FAMILY_LINKS.map((link) => ({
    ...link,
    baseHref: link.href,
    href: carriedSuffix && CARRY_PATHS.has(link.href) ? `${link.href}${carriedSuffix}` : link.href,
  }));

  const directory = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // The Venues tabs and the lobby own a search already wired to the player's
  // area and claim this event. Every other page opens the same search here.
  const openSearch = useCallback(() => {
    if (window.dispatchEvent(new Event('pnm:open-search', { cancelable: true }))) setSearchOpen(true);
  }, []);
  return (<>
    <nav className={'pnm-explore ' + consoleNavClassName(className)}
      aria-label="Poker Near Me" data-pnm-console-surface="family-navigation-v1">
      {[[0,4,'Nearby'],[3,5,'Map'],[5,9,'Events']].map(([idx, art, label]) => {
        const item = resolvedLinks[idx];
        return <Link key={item.baseHref} href={item.href} prefetch={false}
          aria-current={item.matches.includes(path) ? 'page' : undefined}>
          <DiscoveryArt index={art}/>{label}
        </Link>;
      })}
      <button type="button" aria-label="Search Poker Near Me" aria-haspopup="dialog" onClick={openSearch}>
        <DiscoveryArt index={14}/><span>Search<span className="pnm-explore__more"> Rooms</span></span>
      </button>
      <button type="button" aria-label="Explore Poker" aria-haspopup="dialog" onClick={() => directory.current?.showModal()}>
        <DiscoveryArt index={8}/>Explore
      </button>
      <dialog ref={directory} aria-label="Explore Poker" className="pnm-directory">
        <header><strong>Explore Poker</strong><button type="button" aria-label="Close Explore Poker" onClick={() => directory.current.close()}>Close</button></header>
        {sections.map(([heading, links]) => <section key={heading}>
          <h2>{heading}</h2>
          {links.map(([idx, art]) => {
            const item = resolvedLinks[idx];
            const active = item.matches.some(prefix => path === prefix || path.startsWith(prefix + '/'));
            return <Link key={item.baseHref} href={item.href} prefetch={false}
              onClick={() => directory.current?.close()} aria-current={active ? 'page' : undefined}>
              <DiscoveryArt index={art}/>{item.label}<span aria-hidden="true">›</span>
            </Link>;
          })}
        </section>)}
      </dialog>
    </nav>
    {searchOpen ? <GlobalSearchOverlay isOpen onClose={() => setSearchOpen(false)} /> : null}
  </>);
}
