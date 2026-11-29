# wh-gate-training-shelf-arrows-shrink

Production Alerts PRIMARY, 2026-11-29T08:25Z.

## What failed

The required check `Required browser gates` (Global Footer E2E,
`e2e/mobile-budget.spec.ts`) failed on draft PR #3411 (run 46236621399,
job 141263968295). Two causes were reported:

```
/hub/training has 2 tap targets under 44px
/hub/preflop-charts LCP 2736ms (budget 2500ms); last LCP element <img class=""> .../preflop-modes/range.webp
```

The same check passed on PR #3410 (run 46214065260) at the same main
(`bf3e567a`). Both failures are nondeterministic on main. Neither comes from
#3411's diff (commander squads only). This PR fixes the first one.

## Root cause (Training)

`src/components/training/lobby/TrainingGameShelf.jsx` draws a navigation row
for each shelf: the Previous arrow, one 44px dot per page (for 2 to 7 pages)
and the Next arrow, in a flex row with a 10px gap. `.chromeButton` sets
`min-width: 0`, so the two arrows were the only items that could shrink.

On the Recommended shelf with 6 pages, the dots take 264px. The arrows shrink
to make room:

| viewport | Previous / Next width, main `bf3e567a` |
|---|---|
| 320px | 10px each, and the row overflows by 8px |
| 375px | 35.5px each |
| 390px (iPhone 13, the mobile-budget device) | 43px each |
| 393px | 44px each |

These widths were measured on a local production build of `bf3e567a` in
Chromium with the iPhone 13 descriptor. The arrows were 43x44 from about
500ms after `load`. That is the moment the shelf measures its full list.

The spec samples at `load` plus 1.5s. It fails whenever that measurement has
finished first, which is why the required check can fail at one SHA and pass
at the same SHA.

## Fix

In `TrainingLobby.module.css`:
- `.shelfArrow` is `flex: 0 0 44px; min-width: 44px`.
- `.shelfDots` is `flex: 0 1 auto; flex-wrap: wrap; min-width: 0`.
- Each dot is `flex: 0 0 44px`.

Extra page dots now wrap onto a second row instead of shrinking a target.

## Proof

Local production build with the fix, Chromium, iPhone 13 user agent. The two
CSS files that local `next start` answered with 404 were served from `.next`
through route interception.

| viewport | tap targets under 44px | page overflow | Recommended row |
|---|---|---|---|
| 320px | 0 | 0 | 300 wide, 88 tall (dots on two rows) |
| 375px | 0 | 0 | 355 wide, 88 tall |
| 390px | 0 | 0 | 370 wide, 88 tall |

All other shelves stay one row, 44px tall. See
`recommended-nav-375-after.png` (375px, 2x).

`node --test __tests__/training-shelf-arrows-keep-their-tap-target.law.test.mjs`:
- with the fix: 5 pass, 0 fail;
- on main's stylesheet: 3 pass, 2 fail (the arrow rule and the dot rule).

The existing Training lobby and #SmarterDesign tests still pass (33/33):
- `training-global-smarterdesign-click-cards`
- `training-approved-lobby-interactions`
- `training-arena-lobby-ui`
- `training-components-smarterdesign-palette`
- `smarterdesign-standard`

## Not fixed here: Preflop Charts LCP

Measured on the same build in Chromium with 4x CPU throttle:
- `range.webp` finishes downloading by about 60ms.
- It paints at about 3.2 to 3.6s.

The lab menu renders only on the client: `PageTransition` is
`dynamic(..., { ssr: false })` in `pages/hub/memory-games.js`. Before #3407
(`994c978b`), the server-rendered header art, which paints at about 370ms,
stayed the largest element. #3407 made the featured Range card larger than
that header art, so the card became the LCP element. Its paint now waits for
hydration.

The fix is to server-render the menu deck, or at least the featured card. That
is a structural change to a 3,000-line page owned by the Preflop lane, so it
is recorded on the board as an investigation and not bundled into this PR.
