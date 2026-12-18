# Every /tools Page Is Built On The #SmarterDesign Shell

Date: 2026-12-18. Branch: design/tools-smarterdesign.

## What changed

The owner approved a three-page pilot (Pot Odds, Heads-Up Push Fold, Poker
Tax) and asked for the rest to be built. Every page under `pages/tools/` now
renders through `src/components/tools/ToolPageShell.jsx`: breadcrumb above a
Cashier-composition image header (chrome seal, live title, scene, the one
painted chrome "?" opening the page's direct answer, method note and FAQs),
steel-rim panels, console inputs, metric tiles with units and tables that
stack on phones. That covers 55 page files, including the dynamic templates
behind the 150 odds matchups, the push-fold spots, the PLO matchups and the
six preflop positions. The two pages that wrap a Training page (ICM, Poker
Odds) keep that page's own header.

Shared components were converted at source: the calculator share panel, save
bar, citation box, FAQ section, unlock gate, sign-up call to action and the
fixed Save Progress bar, which now sits above the footer. No uppercase labels
remain in the masthead kit.

No arithmetic, URL keys, SEO metadata, structured data, FAQ text or method
notes changed. Text changed only where the owner's copy rules required it (a
tilde became "About", one all-caps line became Title Case).

## What the rollout found, why it broke, and what guards it now

| Problem | Why | Guard |
| :--- | :--- | :--- |
| Every embed snippet the site handed out (`?embed=1`) showed the full page | Pages compared the query string themselves; 29 accepted only `embed=true`, others none, and nothing compared the snippets with the readers | One reader, `src/lib/seo/embedMode.mjs`, accepts both; the shell reads it itself. `__tests__/embed-mode-has-one-reader.law.test.mjs` fails on a direct comparison or an embed link no page accepts |
| The 150 odds pages showed two header images | An older test required the old masthead, which drew its own scene | The masthead takes `showArt={false}` under the shell; `__tests__/tool-pages-smarterdesign-everywhere.law.test.mjs` refuses a second header image |
| Template pages lost their parent breadcrumb level and attribution | The shell drew a fixed three-level trail | The shell takes `trail` and `crumbQuery`; separators stay with their level so a wrapped trail never starts with "/" |
| The Home Game Director promised a full-screen clock it did not have | Copy written ahead of the feature | The clock panel goes full screen through the Fullscreen API |
| A batch of new imports pointed one directory too shallow | A scripted edit computed the depth wrong; a syntax check does not resolve imports | `node scripts/ci/check-module-parse-and-bindings.mjs` caught it and is now run before every push |
| The site-wide CSS budget was exceeded by 459 bytes | The new shared stylesheet styles site-wide components | Budget raised with the measurement recorded, as the budget test instructs; page-only rules live in CSS modules |

## Still owed

- Header art: of 58 art entries, 19 show their page's own subject and 39
  borrow the closest existing pair (`fit: 'stand-in'` in
  `src/content/tools/toolHeaderArt.mjs` and `toolHeaderArtExtra/`). Each
  stand-in should get its own painted seal and scene.
- `HubPageSummary` (121 pages, most outside /tools) is still the flat style.
