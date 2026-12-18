# The Hub Page Summary Is A #SmarterDesign Block On Every Page

Date: 2026-12-18. Branch: design/hub-summary-smarterdesign-1218.

This closes the second item under "Still owed" in
`2026-12-18-every-tools-page-on-smarterdesign.md`.

## What changed

`src/components/seo/HubPageSummary.js` is the block at the foot of a page that
says what the page is and links the pages under it. 115 page files render it
(128 call sites; the earlier note said 121, which counted files that only
mention the name). 105 of them are outside `/tools`.

It used to pick one of three inline style objects by page key: a flat default
(1px bordered cards, the heading and lead printed straight on the page), a
console dress for Trivia and Poker Near Me, and a #SmarterDesign dress for
Training and Preflop Charts. There is now one dress for every page, built from
the kit the tools rollout uses (`styles/smarterdesign.css`):

- the block is a `.smarterdesign` scope, so it reads the shared ink tokens;
- the heading and lead sit in one steel-rim `.sd-panel`, the heading as a
  `.sd-section-title`;
- each link is a chrome-stat `.sd-metric` tile with a solid navy ground, and
  the whole tile opens its link;
- layout is the marked HubPageSummary section of
  `styles/tools-smarterdesign.css` (about 2.7 KB; `_app` CSS measures
  1,454,149 bytes against the 1,460,000 budget). Every colour in it is a kit
  token.

No wording, heading level, heading id, link target, link order, SEO metadata
or structured data changed. The server still renders the whole block, and
nothing in it is added or removed after hydration.

## What broke along the way, and why

| Problem | Why | Guard |
| :--- | :--- | :--- |
| Most pages stayed flat after their own page was rebuilt | The steel dress was opt-in by a page-key list (`usesSmarterDesignDress`), so a page nobody named kept the default | One dress, no list. `__tests__/hub-page-summary-smarterdesign.law.test.mjs` refuses a second style set, a class chosen by condition, inline styles and a page passing its own dress |
| On the Poker Near Me lobby the block would have drawn a steel panel inside the painted panel, and the chrome rim would have replaced the engraved row rules | That page stands the block's frame down with child selectors (`> section > h2`, `> section > p`) and `border: 0` rules written against the old markup; a wrapper breaks the first and a `border-image` survives the second | The lobby rules now target the block's named hooks (`.sd-hub-summary__head`, `__title`, `__lead`, `__terms`) and clear `border-image`. The law lists that file as the only one allowed to restyle the block |
| Inside the Trivia help sheets the alert panel and the account panel had no padding and a see-through ground (measured on production before this change: `padding: 0`, `background-image: none`) | `.helpSummary :global(section)` and `.tc-help-body section` were descendant selectors written to reset the summary block, so they also hit every panel inside it | Both are child selectors now; the law refuses the descendant form of each |
| "Terms" and "Privacy" printed larger than the sentence they end | The site's link rule set a font size on them and the old inline style did not set one | The links inherit the sentence's font |
| The module gate reported the new stylesheet as a missing import | `check-module-parse-and-bindings.mjs` resolves imports against tracked files, and the file was not yet added | Ran again after `git add`; the gate is part of the proof below |
| The first release (PR #4315, merged as `2851663`) did not publish on its own: the Vercel production build ended `out_of_memory` twice (`dpl_ydxeLHRufsgq1HojFEqqBWksmWKj`, then a redeploy of the same commit, `dpl_2nQaRy8DL3wJvMTgUvSq9wgJrx7m`), both with "Next.js webpack worker (client) exited with ... SIGKILL". Production kept serving the previous commit until the next merge (`c544935`, #4317), whose build contained the same change and passed | Not isolated. The build runs at the limit of Vercel's 8 GB machine (earlier out-of-memory builds on 2026-12-15 had nothing to do with this block), and the CI "Vercel Build Parity" job cannot see it because its runner has 16 GB. Two failures in three builds is not proof of cause. What this release added to the build was one CSS module imported by a component on 115 pages, so one more stylesheet module in every one of those client chunk graphs | That one variable is removed: the layout moved into the existing global sheet and the module was deleted, so the page chunk graph is what it was before the release. The law refuses a CSS import in the component. Measuring the build itself is `build-memory-measure.yml` |
| A first render sweep reported "no steel rim" on every Training page | Training gives every `.sd-panel` its own 2px chrome frame (`training.css`, rule 3). The panel was framed; the check only knew one frame | The sweep accepts the Training frame by name and still fails an unframed panel |

## Proof

- Source: the law above (five tests; each was made to fail by hand: an
  uppercase rule, a green literal, an inline style, a dropped kit class, a
  page-level dress prop), plus the existing summary, schema, copy, Poker Near
  Me, Trivia and CSS-budget laws.
- Rendered: every route that renders the block was loaded at 393px and 1280px
  in headless Chromium and checked for the kit rims, solid grounds, no
  uppercase transform, no all-caps text, no green or yellow ink, 44px link
  targets, nothing wider than the screen, page errors, and layout shifts
  whose source is inside the block. The script, its results and screenshots
  are in `/Volumes/SmarterArchives/agent-evidence/hub-summary-smarterdesign-1218/`
  (`sweep.mjs`, `sweep-local.json`).

## Still owed

- Header art stand-ins (unchanged from the tools note).
