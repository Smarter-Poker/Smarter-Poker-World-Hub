# Poker Arena's tool pages have their own share cards

Club Arena #14728 gives a signed-out visitor a page to read at 21 tool addresses
(`/play`, `/tournaments`, `/vip` and so on). A shared link to one of them needs its
own picture, and the picture is drawn here, so this lands first.

`ARENA_PAGE_CARDS` has 21 more keys. `promotions` was already the legal rules page,
so the offers page is `club-promotions`. An unknown key still draws the Poker Arena card.

Test: `__tests__/arena-pages-share-the-chrome-card.test.mjs` (every word fits, uncut).
