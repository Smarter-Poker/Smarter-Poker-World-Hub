# The questions page one leaves open (2026-12-22)

## What shipped

- 62 researched questions and answers on 20 existing pages: all 15 feature pages plus freerolls, Poker Academy, Poker News, the store and the HUD statistics index. Each links its cluster of guides and tools.
- Content and rules: `src/content/seo/pageOneGaps.mjs`. Research notes: `docs/seo/page-one-gaps-research.md`. No new URLs.
- The feature pages and freerolls carry the same questions in their plain-text twins.

## Defect found and fixed

The toke tracker page, its plain-text twin and the decision matrix sold an "IRS Form 4070" monthly export. The IRS made that form historical in 2024, and the tracker only has an annual summary. The claim was typed by hand and nothing checked it. Corrected, logged in `/corrections` (TK1), and pinned.

## Guard

`__tests__/page-one-gaps.law.test.mjs` recomputes every computed figure, checks the Omaha equities against the site's own engine, requires every entry to be rendered and every cluster link to have a page, and refuses the retired form as a product feature.
