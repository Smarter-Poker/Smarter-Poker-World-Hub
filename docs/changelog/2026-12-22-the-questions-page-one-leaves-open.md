# The questions page one leaves open (2026-12-22)

## What shipped

- 63 researched questions and answers on 20 existing pages: all 15 feature pages plus freerolls, Poker Academy, Poker News, the store and the HUD statistics index. Each links its cluster of guides and tools.
- Content and rules: `src/content/seo/pageOneGaps/`. Research notes: `docs/seo/page-one-gaps-research.md`. No new URLs.
- The feature pages and freerolls carry the same questions in their plain-text twins.

## Defect found and fixed

The toke tracker page, its plain-text twin and the decision matrix sold an "IRS Form 4070" monthly export. The IRS made that form historical in 2024, and the tracker only has an annual summary. The claim was typed by hand and nothing checked it. Corrected, logged in `/corrections` (TK1), and pinned.

## Guard

`__tests__/page-one-gaps.law.test.mjs` recomputes every computed figure, checks the Omaha equities against the site's own engine, requires every entry to be rendered and every cluster link to have a page, and refuses the retired form as a product feature.

## Also in this release

- **Page weight.** All 20 entries were in one file, so every page carried them all and the Academy went 31 KB over its ceiling. Each page now imports only its own entry; the law test keeps it that way.
- **AI coach page.** It sold a Jarvis chat, dictated hands and unlimited free audits that do not exist. It now lists what is there and what needs VIP or a day pass, and no longer links the live-assistance screen.
- **Video Calls.** The product wording replaces another company's trademark (Dan, 2026-12-22).
- **PLO5 and PLO6.** The approved wording is "One Of The Only PLO5 And PLO6 Calculators On The Planet" (Dan, 2026-12-22). The page also claimed 50,000 trials and range entry; it now states what the engine does.
- **Buyer guides.** Seven called themselves independent while ranking our product first. They now say who wrote them.

Pinned by `__tests__/feature-pages-claim-what-exists.law.test.mjs`; logged in `/corrections` (FC1).

## Follow-up (2026-12-23)

The store's section shipped inside the content shell, which is `display: none` on the default Diamonds tab: it was in the HTML and no visitor saw it. The live check caught it. It now sits after the shell and the store footer, on every tab, and the law test pins the position.
