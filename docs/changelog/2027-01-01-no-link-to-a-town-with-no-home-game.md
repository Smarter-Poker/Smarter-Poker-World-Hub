# No page links to a town with no home game

`/hub/home-games/the-midway-club` linked to `/hub/home-games/in/il/oak-lawn` while that page was a 404.

**Cause.** A town page exists only while something is listed there. A private room is in no directory, but the room
page built its town link from the room's address alone and never asked whether the town had a page. The same line
wrote `/hub/home-games/in/null` for a room outside the United States.

The sitemap had the same gap in one case: it took the town from a club page that holds a home game group, and the
town page lists `home_game` rooms only.

**Fix.** `homeGameTownListed` (`publicScheduleServer.mjs`) reads the same two sources as the town page (listed rooms and public games). The room's
API answers `city_listed`, and the page links the town only on a yes. A lookup that fails means no link, and the page
still opens. Both sitemap builders take places from `home_game` rows only.

**Prevention.** `__tests__/no-link-to-a-town-with-no-home-game.law.test.mjs` runs the lookup and the page's link
builder, and fails when a new file builds a town address by itself.

Public games were listed in Oak Lawn later on January 1, so that one link now opens. The fault remained for every
other private room. All 354 Home Games addresses in the live sitemaps answered 200 that day.
