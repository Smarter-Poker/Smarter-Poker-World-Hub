# Trivia modes can be found, and metro rooms are near the city

What was still missing from two pull requests left open since December 27 (#4972 and #4978), rebuilt on today's pages.

- **Cash, Tournament, ICM and GTO Trivia could not be found by a search engine.** All four said noindex and sent 31 words,
  while the lobby linked to them and the other modes were listed. Each now has its own summary under the game, a full
  description and a place in the sitemap.
- **A metro page put other towns' rooms in the city.** Chicago's answer to search engines read "13 Listed Poker Rooms In
  Chicago, Illinois: Rockford Charitable Games, Horseshoe Hammond". A metro page lists rooms within driving distance, and
  its heading already said Near. The answers say Near now.

**Cause.** The four trivia pages share one component and were missed when the others got their summaries. The location
answers were never told that the page was a metro page.

**Prevention.** The trivia summary law covers the four pages and refuses a noindex or a missing sitemap line. The location
test refuses "In Chicago" on a metro page.

**Left out, and why**

- 17 training entry pages from #4972 stay out of search. `sitemap-indexing-hygiene-20261203` decides that, and several open
  the same game: Node Locking and GTO Versus Exploitative, Pot Geometry and Stack To Pot Ratio, two Postflop pages. Its text
  also described drills that have since changed.
- The five comparison pages from #4978 answer searches that five existing pages answer, which
  `one-page-per-search` refuses. Weekend city pages and the exact room counts reached main in other changes.
