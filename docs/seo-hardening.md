# Hub SEO Hardening

Root cause notes for public discovery SEO on Home Games, Club Commander and
Poker Near Me, the source repairs, and the CI guards that keep them from
returning.

The shared copy lives in `src/content/seo/discoveryFeatureCopy.mjs` and
`src/content/seo/discoveryGuides.mjs`. The law test
`__tests__/home-games-commander-pnm-seo-cannot-regress.law.test.mjs` reads
those modules, the lander pages, both sitemaps and both llms files.

## 1. Feature landers answered too few search questions

**Why it broke.** `/features/poker-near-me`, `/features/home-poker-games` and
`/features/club-commander` already had titles, one H1, canonicals and schema,
but each visible FAQ listed only three or four questions. Searchers ask how
to find poker games near them, how to host a home game, and how to manage a
poker club. Those questions were missing from the answer block.

**How it broke.** The landers were written as product sheets. The FAQ was a
short product note, not a search answer set.

**Repair.** Each lander now has an answer first intro, 8 FAQs, related guide
links, and the existing SoftwareApplication, FAQPage, BreadcrumbList and
Organization schema. Markdown ingestion reads the same FAQ lists.

**CI guard.** The discovery SEO law fails if a lander drops its intro, shared
FAQ list, canonical or FeatureLanderLayout schema, or if a FAQ list leaves
the 6 to 10 range.

## 2. Poker Near Me city coverage was not on the public feature page

**Why it broke.** State and city pages already existed and listed real
venues, including Las Vegas rooms such as Bellagio. The public feature page
did not server render those location links, so a crawler landing on
`/features/poker-near-me` had no crawlable path into the city directory.

**How it broke.** The feature page loaded only the room count. Location
coverage lived on `/hub/poker-near-me/in` and was not repeated on the
overview.

**Repair.** The feature page now reads the live venue directory and renders
state and city links only for rows that exist. ItemList schema uses those
same real hrefs. Empty data renders no invented places.

**CI guard.** The law builds coverage from sample rows, refuses empty
invention, and requires the feature page to call `fetchPokerVenueLocation`
and `pokerNearMeLocationCoverage`.

## 3. The Poker Near Me lobby had no FAQ

**Why it broke.** `/hub/poker-near-me/lobby` is the hub entry. Live HTML had
one H1 and a short summary, but no visible FAQ and no FAQPage node.

**How it broke.** The lobby was built as a console. Crawlable answers sat
only on the feature lander.

**Repair.** The lobby now ships the answer first intro, links to the city
directory, a visible FAQ, FAQPage schema and WebApplication schema.

**CI guard.** The law requires the lobby canonical, intro, FAQ section and
FAQPage node.

## 4. `/club-commander` and the league guide were missing from sitemap.xml

**Why it broke.** `/club-commander` is the public software hub and is listed
in `sitemap-core.xml`. The root `sitemap.xml` listed
`/features/club-commander` and not `/club-commander`. The existing league
guide was also absent from the root sitemap.

**How it broke.** Two sitemap builders drifted. A substring check of
`/club-commander` can match `/features/club-commander`, which hid the gap.

**Repair.** The root sitemap now lists `/club-commander`, the league guide
and the eight new discovery guides. The core sitemap lists the new guides.

**CI guard.** The law requires those exact `path:` entries.

## 5. Home Games hub copy still used a banned phrase

**Why it broke.** `/hub/home-games` described the directory with
"No Real-Money Gambling" and a rake FAQ that said the platform "Prohibits
Real-Money Gambling". Hub summaries also printed "18+".

**How it broke.** Older compliance lines were copied onto public hub pages.
The later brand rule asks for "No Buy-In Necessary" instead.

**Repair.** Home Games descriptions, FAQs and the hub summary compliance
line now use No Buy-In Necessary. The hub product page law now pins that
line.

**CI guard.** The discovery SEO law scans the discovery copy files for the
banned phrases and dash characters. The hub product page law requires
`Free To Play. No Buy-In Necessary.`

## 6. Supporting guides were missing

**Why it broke.** Home Games had one league guide. Poker Near Me and Club
Commander had product and compare pages, but not long form answers for
"how to find poker rooms near you", "how to host a home poker game" or
"how to manage a poker club".

**How it broke.** Earlier SEO waves shipped product landers first. The
question pages that answer engines quote were never added.

**Repair.** Eight guide pages now live under `/guides/`, each with a Quick
Answer, steps, FAQ, internal links to the feature page, and Article schema
from `AiFanOutGuidePage`.

**CI guard.** The law requires all eight guide files, Article schema, FAQ
counts, unique titles of 44 characters or fewer, and sitemap plus llms
entries.

## 7. The llms tagline still used banned real money phrasing

**Why it broke.** `public/llms.txt` and `public/llms-full.txt` opened with
"Free to play, no real-money gambling." The same sentence lived in the
SoftwareApplication description and the homepage meta description, because
`__tests__/llms-txt-states-the-entity.law.test.mjs` required those copies to
match word for word and required the old compliance claim.

**How it broke.** An earlier AEO law pinned the old sentence so engines would
repeat one definition. The later brand rule bans "no real money" phrasing on
every public surface, including both llms files. The discovery copy had
already moved to No Buy-In Necessary, but the sitewide tagline and the law
that guarded it had not.

**Repair.** The shared tagline now ends "Free To Play. No Buy-In Necessary."
Both llms files use that phrasing, and the remaining real money lines in
those files were rewritten the same way. The homepage description, social
defaults and SoftwareApplication description use the same sentence.

**CI guard.** The entity law now requires "no buy-in necessary" and fails if
"real money" or "real-money" returns in either llms file. The llms-full
standards test and the homepage description law require the new sentence.

## Data gaps

Poker Near Me city pages already exist for cities the live directory holds.
On 2026-12-27 production listed 524 venues across 42 states. A city with no
directory row still has no page, which is correct. The feature page shows
only the states and cities that read returns. If the directory read fails,
the overview still renders and the location lists stay empty rather than
inventing rooms.

## What the law test enforces on every pull request

1. landers keep title, canonical, intro, shared FAQs and layout schema;
2. FAQ lists stay between 6 and 10 questions;
3. location coverage uses real venue rows only;
4. lobby, Home Games and Club Commander hub stay crawlable;
5. eight guides ship Article schema and feature links;
6. both sitemaps and both llms files list the new URLs;
7. discovery copy stays free of banned phrases and dash characters;
8. both llms files say No Buy-In Necessary and never say real money.
