/**
 * The venue page's room node and its tournament events, from the shared
 * builders (PNM search visibility, 2026-12-01).
 *
 * pages/hub/venues/[id].js builds its JSON-LD graph (breadcrumbs, FAQ,
 * rating, image) and hands it here. This replaces the two parts that are
 * facts about the room and its schedule with the shared versions in
 * eventSchema.mjs, so the venue page, the schedules and the series pages
 * describe a room and its tournaments the same way:
 *
 *   - the room node keeps its @id and gains the stored telephone, geo,
 *     ZIP, opening hours (only "24/7", the one stored form that says
 *     exactly when the room is open) and its official website as `url`;
 *     the Smarter.Poker page is the node's mainEntityOfPage, not its url;
 *   - every tournament event carries the venue's UTC offset from
 *     poker_venues.timezone, a date only when no start time is stored
 *     (never an invented 12:00), the room's full address, the room as
 *     organizer, and an Offer only for a real buy-in.
 */
import { pokerRoomFacts, tournamentEventNode } from './eventSchema.mjs';

const MAX_EVENTS_PER_GROUP = 15;

function venueTournamentEvents(venue, canonical, image) {
  const groups = Array.isArray(venue?.daily_tournaments) ? venue.daily_tournaments : [];
  const events = [];
  for (const group of groups) {
    const schedules = Array.isArray(group?.schedules) ? group.schedules : (group ? [group] : []);
    for (const item of schedules.slice(0, MAX_EVENTS_PER_GROUP)) {
      const node = tournamentEventNode(item, {
        venue,
        venueUrl: canonical,
        image,
        locationFallbackType: 'LocalBusiness',
        description: ({ name, roomName, cityState, buyInClause }) => `${name}${buyInClause} Daily Poker Tournament At ${roomName}${cityState ? ` In ${cityState}` : ''}.`,
      });
      if (node) events.push(node);
    }
  }
  return events;
}

export function withVenueRoomAndEventFacts(jsonLd, venue) {
  if (!jsonLd || typeof jsonLd !== 'object' || !Array.isArray(jsonLd['@graph']) || !venue) return jsonLd;
  const graph = jsonLd['@graph'].map((node) => {
    if (!node || typeof node !== 'object' || !String(node['@id'] || '').endsWith('#venue')) return node;
    const canonical = String(node['@id']).replace(/#venue$/, '');
    const facts = pokerRoomFacts(venue);
    const next = { ...node, mainEntityOfPage: canonical };
    delete next.url;
    if (facts.url) next.url = facts.url;
    // A location in conflict (venueIntegrity) publishes no address or geo,
    // exactly as the page's own builder decided.
    const locationConflict = venue?.location_quality?.status === 'conflict';
    if (!locationConflict) {
      if (facts.address) next.address = facts.address;
      if (facts.geo) next.geo = facts.geo;
    }
    if (facts.telephone) next.telephone = facts.telephone;
    if (facts.openingHoursSpecification) next.openingHoursSpecification = facts.openingHoursSpecification;
    else delete next.openingHoursSpecification;
    const image = node.image && typeof node.image === 'object' ? node.image.url : node.image;
    const events = venueTournamentEvents(
      locationConflict ? { ...venue, address: null, zip: null } : venue,
      canonical,
      typeof image === 'string' ? image : null,
    );
    if (events.length > 0) next.event = events;
    else delete next.event;
    return next;
  });
  return { ...jsonLd, '@graph': graph };
}
