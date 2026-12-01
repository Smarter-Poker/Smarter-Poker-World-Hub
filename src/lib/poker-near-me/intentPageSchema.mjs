/**
 * JSON-LD for the search-intent landing pages (intentPages.mjs). Rooms are
 * described with the shared room facts and tournaments with the shared
 * event builder (eventSchema.mjs), so a room or a tournament reads the same
 * here as on its venue page and the schedules.
 */
import { pokerRoomSchemaType, tournamentEventNode, venuePageUrl, venuePostalAddress } from './eventSchema.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const MAX_EVENTS = 50;

export function buildIntentPageSchema({ title, description, canonical, breadcrumbs = [], rooms = null, tournaments = null }) {
  const pageUrl = canonical.startsWith('http') ? canonical : `${SITE_ORIGIN}${canonical}`;
  let items = [];
  if (Array.isArray(rooms)) {
    items = rooms.map((room, index) => {
      const url = venuePageUrl(room.id);
      const address = venuePostalAddress(room);
      return {
        '@type': 'ListItem',
        position: index + 1,
        name: room.name,
        url,
        item: {
          '@type': pokerRoomSchemaType(room.venue_type),
          name: room.name,
          url,
          ...(address ? { address } : {}),
        },
      };
    });
  } else if (Array.isArray(tournaments)) {
    items = tournaments
      .map((row) => tournamentEventNode(row, { pageUrl, locationFallbackType: 'Place' }))
      .filter(Boolean)
      .slice(0, MAX_EVENTS)
      .map((node, index) => ({ '@type': 'ListItem', position: index + 1, item: node }));
  }
  const listId = `${pageUrl}#results`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#page`,
        url: pageUrl,
        name: title,
        description,
        inLanguage: 'en-US',
        ...(items.length ? { mainEntity: { '@id': listId } } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${pageUrl}#breadcrumb`,
        itemListElement: breadcrumbs.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          item: crumb.href.startsWith('http') ? crumb.href : `${SITE_ORIGIN}${crumb.href}`,
        })),
      },
      ...(items.length ? [{
        '@type': 'ItemList',
        '@id': listId,
        name: title,
        numberOfItems: items.length,
        itemListElement: items,
      }] : []),
    ],
  };
}
