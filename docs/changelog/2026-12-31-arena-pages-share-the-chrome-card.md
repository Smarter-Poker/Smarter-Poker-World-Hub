# Poker Arena's own pages share the chrome card

The owner shared the Promo Chip Rules link and it drew the old static picture.

**Cause.** Shared tables, tournaments and Lightning games moved to the dynamic
dynamic card in November. The arena's public pages were never moved: Club
Arena's `src/lib/seo.ts` named one file, `/images/og-poker-arena.jpg`, for all.

**Fix.** `/api/og/club-game?page=<key>` draws the same card for each page.
Its words are `ARENA_PAGE_CARDS` in `src/lib/sharedOgTypography.js`, chosen by
key. No new route or module: the build has a budget for both.

**No thick frame (owner, December 31, 2026):** "don't ever use these old images
with the thick frames ever". The forged-chrome frame picture is deleted and the
table, tournament and Lightning cards use the new thin-rimmed backdrop too,
`public/images/og/club-arena-share-bg.jpg`. Their layout is unchanged.

`og-poker-arena.jpg` stays: links shared before today still ask for it.

Test: `__tests__/arena-pages-share-the-chrome-card.test.mjs`.
