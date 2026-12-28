/**
 * WHAT A SOCIAL PAGE IS CALLED, AND WHICH FILTERS CAN FIND IT.
 *
 * The directory kept its own lists. They named group, community and brand, and
 * not club or home_game, which are nearly every page there is: a home game's
 * badge read "Home_game", clubs could not be filtered, and the Poker Rooms chip
 * compared "poker room" with the stored "poker_room" and found nothing (issue 1608).
 */
export const PAGE_TYPE_LABELS = Object.freeze({
    club: 'Club', venue: 'Venue', home_game: 'Home Game', group: 'Group', community: 'Community', brand: 'Brand',
});

/** The badge on a card. A type added later still reads as words. */
export const pageTypeLabel = (type) => PAGE_TYPE_LABELS[type]
    || String(type || 'page').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

const FILTERS = Object.freeze([
    { key: 'all', label: 'All' },
    { key: 'club', label: 'Clubs' },
    { key: 'venue', label: 'Venues' },
    // Home games are people's houses: only their owner's own list ever holds one.
    { key: 'home_game', label: 'My Home Games', managedOnly: true },
    { key: 'group', label: 'Groups' },
    { key: 'community', label: 'Communities' },
    { key: 'brand', label: 'Brands' },
]);

export const typeFiltersFor = (tab) => FILTERS.filter((filter) => tab === 'managed' || !filter.managedOnly);

/** The remembered filter, or All where this tab does not offer it. */
export const typeFilterFor = (tab, saved) => (typeFiltersFor(tab).some(({ key }) => key === saved) ? saved : 'all');

/** Pages made from a venue say "poker_room" or only "poker"; pages made by hand say "poker room". */
export function inCategory(page, category) {
    if (category === 'all') return true;
    const own = String(page?.category || '').toLowerCase().replace(/_/g, ' ').trim();
    return own === category || (category === 'poker room' && page?.page_type === 'venue' && own === 'poker');
}
