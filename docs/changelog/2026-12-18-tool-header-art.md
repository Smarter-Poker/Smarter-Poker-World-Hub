# Every /tools Header Shows Its Own Subject

Date: 2026-12-18. Branch: design/tool-header-art-1218.

## What changed

The rollout that put every `/tools` page on the #SmarterDesign shell left 39 of
its 58 image headers on borrowed art (`fit: 'stand-in'`): the Pot Odds page
showed the Equity Calculator's pair, Straddle and Side Pot both showed the Cash
Games pair, and so on. Each of the 39 now has its own seal and its own scene:

- 39 seals, one chrome emblem per page, rendered by
  `scripts/design/render-training-seals.mjs` (the `tool-*` entries), the same
  renderer and style as the Training headers.
- 39 scenes painted for the page's subject by the Trivia intro-art pipeline
  (Tongyi-MAI Z-Image-Turbo through mflux 0.19.2 on the Mac, no account, key
  or paid service), from the subjects in `scripts/design/tool-header-scenes.py`.
- `src/content/tools/toolHeaderArt.mjs` and `toolHeaderArtExtra/R1.mjs`,
  `R2.mjs` point each page at its `tool-<slug>` pair with `fit: 'specific'`.
  No stand-ins remain.

Sizes and formats follow the existing header art: seal 352 by 352 WebP,
scene 1080 by 500 WebP. No page code, copy, arithmetic or metadata changed.

The owner's art rules were applied to every picture and each one was looked at
before it was chosen: no green (felt is black), no yellow or gold, no baby
blue, no lettering, nothing transparent, and the page's own subject in view.

## What broke on the way, why, and what guards it now

| Problem | Why | Guard |
| :--- | :--- | :--- |
| 39 pages shipped on another page's header art | The header-art map accepted `stand-in` as a valid value and no test counted them, so borrowing was the path of least effort and would have stayed | `__tests__/tool-header-art-is-its-own.law.test.mjs` refuses any entry that is not `specific` and any pair used by two pages |
| The painting tool named in the repository was gone | The Trivia art pipeline kept mflux and the model under an evidence folder that was later cleaned; the scripts still pointed at it | `docs/design/tool-header-art.md` records the whole route (tool, version, model, sizes, commands) so it can be rebuilt from nothing; nothing in the build depends on the tool being installed |
| The model download stalled at about 1 MB per second | The hub client fetched over a few connections on a slow line | Fetched the same files over 32 ranged connections and checked all eight weight files against the hub's SHA-256 before use |
| The local page render came out blank | The dev server's content security policy blocks the dev bundle's `eval`, so the page never hydrates and `body` stays hidden | Render checks open pages with the policy bypassed in the test browser only; production is untouched |
| A picture can be replaced by hand with one that breaks the colour rules | Nothing tied a file on disk to a check of what is in it | The export measures green, yellow and baby blue in every seal and scene and writes the result with the file's hash to `docs/design/tool-header-art.manifest.json`; the law test compares disk to manifest, so a hand-replaced file fails until it has been exported and measured |
| A page whose slug has no art entry renders with no image header and no error | `ToolPageShell` skips the header when the lookup returns nothing | The law test reads every `<ToolPageShell slug=...>` and fails when a slug has no entry, and when an entry names a file that is missing, transparent or the wrong size |

## Proof

- Counts: 58 header-art entries, 58 `specific`, 0 stand-ins, 58 distinct
  pairs. 78 new files, 1,938,192 bytes (scenes 19 to 74 KB, seals 5 to 9 KB).
- Colour measurement over all 39 scenes: 0.000 green or yellow in every one;
  at most 0.15 percent baby blue (limit 3 percent). The older Training scenes
  with gold chip stacks measure 0.36 to 0.64 percent green or yellow and are
  refused by the same export.
- Local render of 42 pages (all 39 changed pages plus three untouched ones)
  at 393px and 1280px: every page returned 200 with exactly one image header,
  both header pictures decoded, no failed art request and no sideways scroll.
- The law test was shown to fail on each of: an entry set back to `stand-in`,
  a scene overwritten with another page's bytes, a deleted seal, a page slug
  with no entry. The export refused a scene replaced with gold-chip art.
- `node --test` over the tools design and law tests and
  `node scripts/ci/check-module-parse-and-bindings.mjs` pass.
- Eight scenes were repainted after review: a staircase that did not read as
  rising blinds, a dial that read as a clock, three and three cards for a
  four-card game (twice), a fan with no card marked, a table with a made-up
  logo, stopwatch faces with numerals, and a stack that read as fallen.

## Still owed

- `HubPageSummary` (121 pages, most outside /tools) is still the flat style.
- The 19 headers that reuse art painted for the same subject elsewhere on the
  site (Tax, Staking, Bankroll and others) were left as they are. Some of the
  older Training scenes behind them carry gold chips; repainting those is a
  Training art task, not a /tools one.
