# The field guides live on smarter.poker (2026-12-17)

## What shipped

- `/guides`: all 887 Smarter.Poker field guides (tool articles, one feature article per World Hub and Poker Arena screen, the manual, practical questions, Spanish tool articles, the A to Z index and the December 2026 live poker room data study), statically generated with Article and BreadcrumbList markup and English/Spanish hreflang. PRs #4245, #4251.
- `/sitemap-guides.xml` in the sitemap index, robots.txt, llms.txt and the scheduled IndexNow run. All 887 URLs submitted to IndexNow on release (HTTP 200).
- Every `/tools/<slug>` calculator links to its worked guide through `CitationBacklinkBox`.
- Verified G2, Capterra and SaaSTrac profiles in the Organization and Club Commander `sameAs` (`src/lib/seo/listingProfiles.mjs`). PR #4252.
- Help links to the guide for the screen it was opened from (`src/lib/guides/helpContext.mjs`). PR #4253.

The guides are written in `Smarter-Poker/Smarter-Poker` (`guides/`), gated there by `scripts/check_guides.py` and a weekly freshness check, and copied here by `node scripts/sync-guides-content.mjs --from <guides dir> --commit <sha>`. Never edit `src/content/field-guides` by hand.

## Every defect found on the way, why it happened, and what now prevents it

| # | What broke | Why | Fix | Guard |
|---|---|---|---|---|
| 1 | The first sync deleted seven existing site modules in `src/content/guides` (state, corridor and series guides). Caught locally before commit by the series and sitemap tests. | The sync chose a destination by name without checking it, and cleared it with `rmSync(recursive)`. | Guides moved to their own folder, `src/content/field-guides`. | The sync refuses to run if the destination holds any file it did not write, and deletes only files it owns; empty folders are removed with non-recursive `rmdirSync`. |
| 2 | Vercel Build Parity failed: 14,843 tracked files against the 14,000 upload budget. | The guides were committed as 862 separate Markdown files, and the project already sat about 30 files under the ceiling. | The guides ship as one `bundle.json`. | Law: `src/content/field-guides` holds exactly five files. |
| 3 | The guide renderer ran out of memory on the first page it parsed. | One `/g` regex was shared by a recursive function; the inner call reset `lastIndex` and the outer loop restarted forever. | A new RegExp per call. The block parser also always consumes a line, so no input can stall it. | Law loads every guide through the parser on every pull request. |
| 4 | One index page had its title as its only description. | It holds only links, and the description came from the first prose paragraph. | Pages without prose describe what they list. | Law: every guide has a description between 40 and 165 characters. |
| 5 | `/guides/topics` shipped 306 kB of page data (Next.js warns at 128 kB). | The A to Z index was a single 1,390-entry page. | One page per letter in the guides repo; the 623-entry H group is split in three. | Law: no guide ships more than 128 kB of page data. |
| 6 | `/sitemap-guides.xml` returned 500 in production while every guide page worked. | It renders per request and read `bundle.json` by path; a serverless function contains only files the bundler sees imported (ENOENT `/var/task/...`). | The sync writes `routes.json`; the sitemap imports it. | Law: the sitemap imports `routes.json` and reads no file; `routes.json` equals the generated page list; no per-request page or API route may use `lib/guides/content.mjs`. |
| 7 | Pre-Deploy Safety Checks rejected two files that built paths from `new URL(import.meta.url).pathname`. | That form breaks on a checkout path containing a space. | `fileURLToPath`. | Existing law `a-test-that-reads-nothing-fails`. |
| 8 | Pre-Deploy Safety Checks: the new law was reachable by no workflow. | New test files are not run unless a workflow, script or the guard aggregator names them. | Both new laws are imported by `__tests__/_test-guards-exist.test.mjs`. | Existing meta-guard. |
| 9 | The structured-data law could not load `SEOHead.js` after it imported `listingProfiles.mjs`. | That law compiles SEOHead with its own loader that maps each dependency explicitly. | The loader maps the real module. | The law itself now exercises the real verified-profile list. |
| 10 | Two tests pin the robots sitemap list and failed on the new sitemap. | Intentional pins on that list. | Both now list `sitemap-guides.xml`. | The pins themselves. |

In the guides repository the same day: the freshness check's first scheduled run failed because GitHub truncates the recursive tree of the Poker Arena repository, and a failing read exited the job instead of being reported. It now lists only the directories the guides point at, treats a capped listing as an error, and reports an unreadable repository in its issue rather than calling it fresh.

## How to update the guides

1. Edit in `Smarter-Poker/Smarter-Poker/guides`; its checks must pass and the PR merge.
2. Here: `node scripts/sync-guides-content.mjs --from <that checkout>/guides --commit <merged sha>`.
3. `node --test __tests__/the-guides-live-on-smarter-poker.law.test.mjs __tests__/help-links-to-the-guide-for-your-screen.law.test.mjs`, then a normal PR.
