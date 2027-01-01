# Poker Near Me: Counts Are Kept, Searches Find More, And It Checks Itself

- **Usage.** Events were written to a log that is gone within days, and three buttons sent
  events the route refused. Each page and button is now counted per day and device in
  `pnm_usage_daily`, with nothing about a person. Staff read it at `/hub/admin/pnm-search-gaps`.
- **Search.** "Poker in Tampa" found nothing, because the whole phrase was looked up as a
  room's name. Questions about a place now look up the place. When nothing matches nearby
  the search looks out to 150 miles and says so. A distance the player gave is never widened.
- **Health.** Every four hours a phone browser opens the map, fills the screen, searches,
  reads today's tournaments and opens a room. Two failures in a row open an issue.

Guard: `__tests__/pnm-usage-is-kept-and-checked.law.test.mjs`.
