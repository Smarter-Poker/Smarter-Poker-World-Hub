# Poker Arena's own pages share the chrome card

The owner shared the Promo Chip Rules link and it drew the old static picture.

**Cause.** Shared tables, tournaments and Lightning games moved to the dynamic
forged-chrome card in November. The arena's public pages were never moved: Club
Arena's `src/lib/seo.ts` named one file, `/images/og-poker-arena.jpg`, for all.

**Fix.** `/api/og/club-game?page=<key>` draws the same chassis for each page.
Its words are `ARENA_PAGE_CARDS` in `src/lib/sharedOgTypography.js`, chosen by
key. No new route or module: the build has a budget for both. The table and
tournament cards also stop cutting the tails off p, y and J. Club Arena names the
card per page in its own pull request, published after this route is live.

`og-poker-arena.jpg` stays: links shared before today still ask for it.

Test: `__tests__/arena-pages-share-the-chrome-card.test.mjs`.
