// Whether a scroll event should show or hide the Video Library search bar.
//
// THE BAR'S OWN COLLAPSE IS NOT A SCROLL (2026-12-11). Hiding the bar removes
// its height from the page, and a browser with scroll anchoring (Safari,
// Chrome) moves scrollY by exactly that much to keep the content still. Read
// as the player scrolling, that flipped the bar back, which moved scrollY
// back, forever: on a phone at rest the bar flickered and the cards under the
// finger never stopped moving. Only the scroll that the bar's own change in
// size does not explain is the player's.
export const SEARCH_BAR_ALWAYS_SHOWN_ABOVE = 80;
export const SEARCH_BAR_SCROLL_THRESHOLD = 3;

// Returns 'show', 'hide' or null (leave the bar as it is).
export function searchBarScrollDecision({ current, previous, size, previousSize, focused = false }) {
    const moved = (current - previous) - (size - previousSize);
    if (focused || current < SEARCH_BAR_ALWAYS_SHOWN_ABOVE || moved < -SEARCH_BAR_SCROLL_THRESHOLD) return 'show';
    if (moved > SEARCH_BAR_SCROLL_THRESHOLD) return 'hide';
    return null;
}
