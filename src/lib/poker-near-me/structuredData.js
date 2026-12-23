const SITE_ORIGIN = 'https://smarter.poker';
import { resolveTournamentWikidataLinks } from '../seo/wikidataRegistry.mjs';
import { hostedVenueImageUrl } from './hostedVenueImage.mjs';
import { isPublishableStreetAddress, tournamentEventNode, tournamentStartDate } from './eventSchema.mjs';

function absoluteUrl(value) {
  const url = String(value || '');
  if (url.startsWith(SITE_ORIGIN)) return url;
  if (url.startsWith('/')) return `${SITE_ORIGIN}${url}`;
  return SITE_ORIGIN;
}

function compact(value) {
  if (Array.isArray(value)) return value.map(compact).filter((item) => item != null);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined && item !== null && item !== '')
      .map(([key, item]) => [key, compact(item)])
  );
}

// isPublishableStreetAddress moved to eventSchema.mjs with the other room
// facts; re-exported here because pages and tests import it from this file.
export { isPublishableStreetAddress };

export function serializePokerJsonLd(value) {
  return JSON.stringify(compact(value)).replace(/</g, '\\u003c');
}

export function buildLocationDirectorySchema({
  title,
  description,
  canonical,
  stateCode,
  city,
  stateName,
  venues = [],
  states = [],
  cities = [],
  resultCount = 0,
  fetchedAt,
}) {
  const pageUrl = absoluteUrl(canonical);
  const listId = `${pageUrl}#results`;
  const pageId = `${pageUrl}#directory`;
  const stateUrl = stateCode
    ? (city ? pageUrl.slice(0, pageUrl.lastIndexOf('/')) : pageUrl)
    : null;

  const breadcrumbs = [
    { name: 'Poker Near Me', url: `${SITE_ORIGIN}/hub/poker-near-me/lobby` },
    { name: 'Locations', url: `${SITE_ORIGIN}/hub/poker-near-me/in` },
    ...(stateCode ? [{ name: stateName || stateCode, url: stateUrl }] : []),
    ...(city ? [{ name: city, url: pageUrl }] : []),
  ].filter((crumb, index, all) => index === 0 || crumb.url !== all[index - 1].url);

  let listName = 'Poker venues by state';
  let entries = states.map((state) => ({
    name: state.name,
    url: absoluteUrl(state.href),
    item: {
      '@type': 'AdministrativeArea',
      name: state.name,
      url: absoluteUrl(state.href),
    },
  }));

  if (cities.length) {
    listName = `Poker venues by city in ${stateName || stateCode}`;
    entries = cities.map((entry) => ({
      name: entry.name,
      url: absoluteUrl(entry.href),
      item: {
        '@type': 'City',
        name: entry.name,
        url: absoluteUrl(entry.href),
      },
    }));
  }

  if (venues.length) {
    listName = city ? `Poker venues in ${city}, ${stateName || stateCode}` : `Poker venues in ${stateName || stateCode || 'the United States'}`;
    entries = venues.slice(0, 100).map((venue) => {
      const url = `${SITE_ORIGIN}/hub/venues/${encodeURIComponent(String(venue.id))}`;
      return {
        name: venue.name,
        url,
        item: {
          '@type': 'SportsActivityLocation',
          name: venue.name,
          url,
          // Only an image we serve (hostedVenueImage.mjs): 163 third-party
          // URLs, 19 of them broken, were published here until 2026-11-30.
          image: hostedVenueImageUrl(venue) || undefined,
          address: venue.city || venue.state ? {
            '@type': 'PostalAddress',
            addressLocality: venue.city || undefined,
            addressRegion: venue.state || undefined,
            streetAddress: isPublishableStreetAddress(venue.address) ? venue.address : undefined,
            addressCountry: 'US',
          } : undefined,
          geo: (() => {
            const rawLat = venue.latitude;
            const rawLng = venue.longitude;
            const lat = (rawLat !== null && rawLat !== undefined && rawLat !== '' && typeof rawLat !== 'boolean') ? Number(rawLat) : NaN;
            const lng = (rawLng !== null && rawLng !== undefined && rawLng !== '' && typeof rawLng !== 'boolean') ? Number(rawLng) : NaN;
            const valid = Number.isFinite(lat) && Number.isFinite(lng)
              && !(lat === 0 && lng === 0)
              && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
            return valid ? { '@type': 'GeoCoordinates', latitude: lat, longitude: lng } : undefined;
          })(),
        },
      };
    });
  }

  const itemList = {
    '@type': 'ItemList',
    '@id': listId,
    name: listName,
    numberOfItems: entries.length,
    itemListElement: entries.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      url: entry.url,
      item: entry.item,
    })),
  };

  return compact({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': pageId,
        url: pageUrl,
        name: title,
        description,
        inLanguage: 'en-US',
        dateModified: fetchedAt || undefined,
        mainEntity: { '@id': listId },
        about: {
          '@type': city ? 'City' : stateCode ? 'AdministrativeArea' : 'Country',
          name: city ? `${city}, ${stateName || stateCode}` : stateName || stateCode || 'United States',
        },
        additionalProperty: {
          '@type': 'PropertyValue',
          name: 'Poker venue count',
          value: typeof resultCount === 'string' && resultCount.endsWith('+') ? resultCount : (Number(resultCount) || 0),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbs.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          item: crumb.url,
        })),
      },
      itemList,
    ],
  });
}

export function buildSeriesDirectorySchema(series = [], totalCount = 0) {
  const canonical = `${SITE_ORIGIN}/hub/poker-series`;
  const items = series.slice(0, 50).map((entry, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: entry.series_name || entry.name || 'Poker series',
    url: entry.id ? `${SITE_ORIGIN}/hub/series/${encodeURIComponent(String(entry.id))}` : canonical,
  }));
  return compact({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${canonical}#directory`,
    url: canonical,
    name: 'Poker Series - Live Tournament Series Directory',
    description: 'Browse live and upcoming poker tournament series by tour, date, buy-in, and location.',
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', 'p'],
    },
    // An ItemList requires itemListElement; a directory rendered before its
    // rows arrive publishes the page without a list rather than an empty one
    // (structured data audit, 2026-11-09).
    mainEntity: items.length > 0 ? {
      '@type': 'ItemList',
      numberOfItems: Number(totalCount) || series.length,
      itemListElement: items,
    } : undefined,
  });
}

function rowStartDate(tournament) {
  return tournamentStartDate({
    date: tournament?.event_date,
    time: tournament?.start_time,
    timeZone: tournament?.venue_timezone,
  });
}

export function buildDailyTournamentSchema(tournaments = [], generatedAt, options = {}) {
  const canonical = options.canonical || `${SITE_ORIGIN}/hub/daily-tournaments`;
  const pageName = options.pageName || 'Daily Poker Tournaments';
  const pageDescription = options.pageDescription || 'Browse recurring daily poker tournament schedules from listed poker venues and home games.';
  // Google requires startDate and location for Event rich results, and a row
  // the page shows without a date or a venue supports neither. Such a row is
  // left out of the markup entirely rather than published with invented
  // values (the generation day, "Live Poker Room") the page never shows
  // (structured data audit, 2026-11-09).
  const supported = tournaments.filter(
    (tournament) => Boolean(rowStartDate(tournament)) && Boolean(tournament.venue_name)
  );
  const items = supported.slice(0, 50).map((tournament, index) => {
    const isHomeGame = tournament.is_home_game || String(tournament.venue_id || '').startsWith('home_game_');
    const rawHomeId = String(tournament.venue_id || '').replace(/^home_game_/, '');
    const venueUrl = isHomeGame
      ? tournament.home_group_slug
        ? `${SITE_ORIGIN}/hub/home-games/${encodeURIComponent(String(tournament.home_group_slug))}`
        : tournament.home_group_club_code
          ? `${SITE_ORIGIN}/home-game/${encodeURIComponent(String(tournament.home_group_club_code))}`
          : `${SITE_ORIGIN}/hub/venues/${encodeURIComponent(rawHomeId)}`
      : tournament.venue_id
        ? `${SITE_ORIGIN}/hub/venues/${encodeURIComponent(String(tournament.venue_id))}`
        : canonical;

    // One event builder for every page (eventSchema.mjs): the venue's own
    // UTC offset, no invented noon start, the room's street address, the room
    // as organizer, and an Offer only for a real buy-in.
    const sameAsLinks = resolveTournamentWikidataLinks(tournament);
    const eventImage = tournament.logo_url && /^https:\/\//i.test(String(tournament.logo_url))
      ? String(tournament.logo_url)
      : null;
    const node = tournamentEventNode(tournament, {
      pageUrl: canonical,
      venueUrl,
      image: eventImage,
      locationFallbackType: 'SportsActivityLocation',
      description: ({ name, roomName, cityState, buyInClause }) => `${name}${buyInClause} At ${roomName}${cityState ? ` In ${cityState}` : ''}. Live Tournament Start Time, Buy-In, And Venue Details On Smarter.Poker.`,
    });
    if (!node) return null;
    return {
      '@type': 'ListItem',
      position: index + 1,
      item: sameAsLinks.length > 0 ? { ...node, sameAs: sameAsLinks } : node,
    };
  }).filter(Boolean).map((entry, index) => ({ ...entry, position: index + 1 }));

  return compact({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${canonical}#schedule`,
    url: canonical,
    name: pageName,
    description: pageDescription,
    dateModified: generatedAt || undefined,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', 'p'],
    },
    mainEntity: items.length > 0 ? {
      '@type': 'ItemList',
      numberOfItems: tournaments.length,
      itemListElement: items,
    } : undefined,
  });
}
