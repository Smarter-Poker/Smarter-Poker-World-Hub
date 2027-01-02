# No page jumps while it loads, and one rule reads a Diamond amount

2027-01-02. Owner: "GO BACK THROUGH EACH ONE, FIGURE OUT WHY IT BROKE AND HOW. THEN HARDEN EACH."

## What was wrong

Every public Hub page with an About section (94) was opened as a phone with its scripts held
back 1.5 seconds. Nine moved by more than 0.1, Google's limit.

| Page | Moved | Cause |
| --- | --- | --- |
| Poker Series, Poker Tours | 0.39, 0.37 | The map loads only in the browser and its place was not kept |
| Poker Near Me lobby | 0.34 | "Loading Nearby Poker" was 46px tall, the panel it stands for 397px (fixed in #5539, measured here) |
| GTO News | 0.34 | The tip and the sample note were put in above the search after the answer came |
| Position Mastery, Tilt Guard, Autopilot | 0.33, 0.21, 0.11 | A short loading card, with the About section riding up under it |
| Sandbox | 0.20 | Its font list named no stand-in face, so the buttons wrapped to a third row until the font came |
| Promotions | 0.11 | The advert landed late; the page also said "No Active Promotions" before it had asked |

The loading cards broke because `src/index.css` removes the height a page shell reserves when the
guest bar is showing. Same cause as the Trivia tables (#5530).

## Why nobody saw it

The Trivia budget measures the same number, but on a fast machine the scripts beat the first
paint and the loading screen is never drawn. It failed 4 runs in 58, on other people's changes.

## What holds it now

- `e2e/loading-jump.spec.ts` holds the scripts back, so the loading screen is always drawn. Runs
  with the browser parts on a full change.
- `e2e/loading-jump-live.spec.ts` measures every public Hub page on the published site in the
  existing four-hour Hub Live Check. The list is read from the pages, so a new page is included.
- A short loading card takes `data-sp-page-loading`; a map above other content uses `PageVenueMap`.

## The Diamond amount

The popup, and both Poker Arena forms, each read the typed amount their own way: one turned "1e3"
into 1, another cut "1.5" to 1. `parseWholeDiamonds` is the one reading, and
`__tests__/every-diamond-gift-form-reads-the-amount-one-way.law.test.mjs` finds every screen that
posts to the transfer route and refuses one that does not use it.
