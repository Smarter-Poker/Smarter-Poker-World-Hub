# Hub SEO Hardening

Root-cause notes for the 2026-12-27 public `/hub` SEO defects, the source
repairs, and the CI guards that keep them from returning.

The public route list lives in `src/lib/seo/publicHubRoutes.mjs`. The root
sitemap, the core sitemap builder, and
`__tests__/public-hub-seo-cannot-regress.law.test.mjs` all read that module.
The law test runs on every pull request in the Build Safety Gate step that
already runs the other hub SEO laws.

## 1. `/hub/poker-arena` was missing from `sitemap.xml`

**Why it broke.** Discoverability phase 2 (2026-09-17) correctly moved Club
Arena URLs onto the arena's own sitemap at `/hub/club-arena/sitemap.xml`. The
comment in `pages/sitemap.xml.js` then treated "Poker Arena" as that rewrite.
`/hub/poker-arena` is a World Hub invite page (`pages/hub/poker-arena.js`),
not an arena route, so it disappeared from the World Hub sitemap with the
arena URLs.

**How it broke.** A hand-typed sitemap list and a product nickname were
edited together. Nothing compared the public World Hub route to the sitemap.

**Repair.** `/hub/poker-arena` is a catalog entry. Both sitemap builders
merge `publicHubSitemapEntries()`.

**CI guard.** `__tests__/public-hub-seo-cannot-regress.law.test.mjs` fails if
the catalog drops `/hub/poker-arena` or if either sitemap builder stops
importing the catalog. `__tests__/club-commander-and-poker-arena-are-discoverable.law.test.mjs`
also requires the invite page in the catalog and the sitemap builder import.

## 2. `/hub/poker-arena` had no H1

**Why it broke.** The invite page used a paragraph label "Poker Arena" and
`InviteFriendsCard` rendered an `h2`. No page-level `h1` existed. Live
Googlebot HTML on 2026-12-27 contained zero `h1` tags.

**How it broke.** The page was built as a signed-in card, not as a public
document. Headings were treated as visual labels.

**Repair.** The page now renders one `h1`: "Invite Friends To Poker Arena".
The card heading stays an `h2`.

**CI guard.** `__tests__/public-hub-seo-cannot-regress.law.test.mjs` requires
exactly one `h1` on the Poker Arena page source, and requires every public
catalog page with its own file to render an `h1` in the page or a local
component.

## 3. Training Games H1 read as "TrainingGames"

**Why it broke.** `TrainingFinderHome` rendered `<h1>Training<br />Games</h1>`.
Crawlers that strip tags without inserting whitespace concatenate the two
words. Live HTML text was `TrainingGames`.

**How it broke.** A visual line break was used as layout inside the only
heading. Tag-stripping is the common crawler path.

**Repair.** The heading is the single text node `Training Games`.

**CI guard.** `__tests__/public-hub-seo-cannot-regress.law.test.mjs` requires
`<h1>Training Games</h1>` and forbids the `<br>` form.
`__tests__/the-home-page-title-and-share-image-are-honest.law.test.mjs` also
requires the Training Games heading.

## 4. Trivia daily, trivia arcade, friends, and public profiles had no title

**Why it broke.** Four different pages shared one shape: the document head
lived below a branch the server always takes.

- `/hub/trivia/[mode]` returned a skeleton while `router.isReady` was false.
  On a statically optimised page that is every server render, so daily and
  arcade shipped the framework shell with no title. The later head also set
  `noindex={true}` and reused "Poker Trivia Game" for every mode.
- `/hub/friends` started with `loading === true` and returned a shimmer
  before `SEOHead`.
- `/hub/user/[username]` started with `loading === true` and returned
  `ProfileSkeleton` before `SEOHead`. The profile itself was fetched only
  in the browser.

**How it broke.** Existing laws already forbid `return null` before a head,
and forbid a head inside `ssr: false`. A loading skeleton that omits the
head walked past both. Friends and profiles are client-fetched, so the
first HTML crawlers receive is the loading branch.

**Repair.** Trivia modes resolve `initialMode` in `getServerSideProps` and
render a unique title and description on every branch. Daily, arcade,
history, rules, and pro are indexable. Friends and profile-edit render
their head on the loading branch. Public profiles load a display-safe
snapshot in `getServerSideProps` and always emit title, description, and
an `h1`.

**CI guard.** `__tests__/public-hub-seo-cannot-regress.law.test.mjs` requires
`getServerSideProps` on the trivia mode and user profile pages, unique
daily/arcade titles, and a head that is not trapped behind the old loading
return. `__tests__/trivia-forensic-hardening-laws-20261205.test.mjs` still
requires the survival early return to sit after every hook.

## 5. Banned public phrases

**Why it broke.** Invite copy said "Play Chips". Hub summaries, default
Open Graph tags, and several hub descriptions said "18+" or "No
Real-Money Gambling". Those strings were copied from older compliance
lines into every new public surface.

**How it broke.** There was no single banned-phrase list for public hub
copy. Each page inherited the previous sentence.

**Repair.** Public hub copy now uses "No Buy-In Necessary" or "Free To
Play" and drops "18+", "Play Chips", and "No Real Money".

**CI guard.** `__tests__/public-hub-seo-cannot-regress.law.test.mjs` scans
`BANNED_PUBLIC_PHRASES` across the named hub pages, shared summaries,
invite copy, and `_app` Open Graph defaults, and fails if any phrase
returns.

## 6. Other public hub routes with the same classes of defect

The same crawl found nameless loading shells on account pages
(`/hub/my-tournaments`, `/hub/profile-edit`, `/hub/godmode`,
`/hub/reset-auth`). Those stay noindex, and they now emit a title on the
first response. Public hub descriptions that still carried the banned
phrases were rewritten with the summaries.

**CI guard.** The same law test fails when a public catalog route is
missing a title, description, or H1, is noindex without being on the
allowlist, or is absent from the catalog that the sitemap consumes.

## What the law test enforces on every pull request

For every public static hub route in the catalog the test fails when:

1. the sitemap builders do not consume the catalog, or a required public
   URL is absent from it;
2. a public catalog page is `noindex` and is not on the allowlist;
3. a public page with its own file has no `h1` in the page or a local
   component;
4. a public page has no title or description;
5. a scanned public hub surface contains a banned phrase.

Account-only routes stay on `NOINDEX_HUB_ROUTES` and stay out of the
public catalog.

## Home Games, Club Commander And Poker Near Me Discovery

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

## Round 2: location intros, claim flow, crawlable home games, public clubs

Root cause notes for the 2026-12-27 round 2 discovery work.

## 8. City And State Descriptions Did Not Answer The Search

**Why it broke.** `/hub/poker-near-me/in/nv/las-vegas` already had a unique
title, ItemList schema and breadcrumbs. The meta description and the first
summary line stayed generic, so an answer engine could not quote a venue
count, games or stakes from the first sentence.

**How it broke.** Round 1 linked the directory. It did not rebuild the
location template.

**Repair.** `pokerNearMeLocationIntro` builds the visible intro from the
venue rows on that page. The meta description now states the live count.
Empty data invents nothing.

**CI guard.** `__tests__/home-games-commander-pnm-round2-seo-cannot-regress.law.test.mjs`
builds an intro from sample rows, refuses invention, and requires both
location pages to call the helper.

## 9. Venue Claim CTA Missed The Claim Flow

**Why it broke.** Venue pages showed "Claim Listing & Get Free Embed" and
sent the owner to `/tools/embeds`. The real claim form lives at
`/hub/poker-near-me/claim-venue?venue_id=`.

**How it broke.** The embed programme and the claim programme shipped on
different pages. The venue CTA pointed at the embed page.

**Repair.** The venue CTA now says Claim Or Update This Room and opens the
existing claim flow with that venue id. The embed link stays beside it.

**CI guard.** The round 2 law requires the claim URL and the venue id query.

## 10. Public Home Games Were Missing From The Directory HTML

**Why it broke.** `/hub/home-games` loaded groups in the browser. Live HTML
linked host-guide, in and near-me, and not
`/hub/home-games/saturday-night-poker-club`.

**How it broke.** The directory was built as a signed in finder. Crawlers
never received the public game anchors.

**Repair.** `getServerSideProps` now reads the public discover API and
prints crawlable links. Host A Game stays on `/hub/home-games/host-guide`.

**CI guard.** The round 2 law requires server props, public links and the
Host A Game page.

## 11. Opted In Clubs Had No Public Directory

**Why it broke.** Fifteen clubs have `is_public = true`. There was no
World Hub directory or Organization profile for those clubs.

**How it broke.** Club Arena discovery stayed inside the arena client.

**Repair.** `/features/private-poker-clubs` lists opted in clubs inside the
feature lander. Fixture names such as Audit Club and auto named one member
Poker Club rows stay off the directory. Each listed club emits Organization
schema and a crawlable link.

**CI guard.** The round 2 law refuses fixture clubs and requires
Organization schema plus the lander `afterContent` slot.

## 12. Rooms Had No Copy Paste Find Us Badge Page

**Why it broke.** Embeds existed, but there was no single widgets page with
a Find Us On Smarter.Poker badge, a venue embed and a home game invite
embed, each with a follow link back.

**Repair.** `/club-commander/badges` ships those snippets with follow links
back to Smarter.Poker.

**CI guard.** The round 2 law requires the three snippets and forbids
nofollow on the badges page.

## 14. Chicago City Page Returned 404

**Why it broke.** `/hub/poker-near-me/in/il/chicago` returned 404. The
directory has no venue whose city is Chicago. Nearby rooms were measured
only from a city's own mapped rooms, so Chicago also had no nearby list.

**How it broke.** The city route treated a missing city proper row as a
missing page. Searchers looking for Chicago poker never reached Hammond,
Des Plaines, Elgin or Rockford.

**Repair.** Major metros with nearby directory rooms keep their city URL
and list those real rooms. The intro says the directory lists no room in
the city itself.

**CI guard.** The round 2 law requires Chicago metro rooms from the
snapshot, including Rivers, Horseshoe Hammond and Hard Rock, and requires
the city page to call the metro helper.

## 16. Chicago Metro Page Contradicted Its Own Room List

**Why it broke.** After the metro page shipped, `/hub/poker-near-me/in/il/chicago`
listed 13 rooms within 90 miles and then said no other listed room was
within 90 miles of Chicago. The overflow row also called a Milwaukee room
a Chicago venue.

**How it broke.** The metro route put nearby rooms into `venues` and left
`nearbyVenues` empty. The location page treats an empty nearby list as
"no other rooms", and it labels every city page as rooms in that city.

**Repair.** A metro page titles the room list Near Chicago, titles the
overflow More Poker Rooms Near Chicago, and does not render the empty
nearby section. Nearby city and state indexes keep one heading.

**CI guard.** The round 2 law requires the metro headings and the
`!metroPage` guard on the empty nearby section.

## 15. Private Club FAQ Used Banned Real Money Wording

**Why it broke.** `/features/private-poker-clubs` asked "Are Club Chips
Worth Real Money?"

**Repair.** That question is gone. Round 2 copy uses No Buy-In Necessary.

**CI guard.** The round 2 law bans "real money", "play chips" and "18+"
on the Round 2 surfaces, including the private club FAQ module.

## 13. Round 2 Lists Rendered Outside The Page Chrome

**Why it broke.** Live browser checks on 2026-12-27 found the public club
list below the feature footer in default serif type, and the nearby city
and state links as unstyled lists flush to the left edge.

**How it broke.** The club section was mounted after `FeatureLanderLayout`
closed, so it sat outside the lander article. The location lists used a
bare `ul` instead of the existing `DirectoryIndex` rows.

**Repair.** The lander accepts `afterContent` and draws the club directory
inside the article. Nearby cities and states use `DirectoryIndex`. City
pages also receive neighboring states that currently hold rooms.

**CI guard.** The round 2 law requires `afterContent`, Organization schema,
`DirectoryIndex`, and `nearbyStatesWithRooms` on the city page.

## Data gaps

Chicago has no directory row whose city is Chicago. The city page used to
404 for that reason, even though Chicagoland rooms sit in Des Plaines,
Hammond, Elgin, Rockford and nearby towns. `/hub/poker-near-me/in/il/chicago`
now lists those real nearby rooms and says the directory holds no room in
Chicago itself.

Public home games on that date: Saturday Night Poker Club and The Midway
Club. Private games stay noindex.

Public clubs include fixture rows. Those stay off the directory.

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

## 7. Bankroll, Training Games and Leak Finder landers were thin

**Why it broke.** `/features/bankroll-tax-tracker`,
`/features/poker-training-games` and `/features/poker-ai-coach` already
existed, with a title, one H1, a canonical and SoftwareApplication schema.
Each lander shipped only three FAQs, no answer first intro, and no links
to supporting guides. Search questions such as how much bankroll a $1/$2
game needs, how to track poker results, which training games to start,
and how to find leaks in a poker game had no dedicated public page.

**How it broke.** The landers were written as product sheets. The FAQ
list was never raised to the 6 to 10 question bar used later for
discovery pages, and no law compared those three landers with the
sitemap, llms files or a shared FAQ module.

**Repair.** Each lander now reads a shared copy module for the intro,
8 FAQs and related links. Six long form guides answer the search
questions and link the existing `/learn` bankroll lessons instead of
copying them. Hub titles that used a hyphen or a middle dot were
rewritten so each public study page has a unique title that fits a
result.

**CI guard.** `__tests__/bankroll-training-assistant-seo-cannot-regress.law.test.mjs`
fails if a lander loses its title, intro, canonical, FAQ list or schema,
if a guide loses Article schema or a feature link, or if either sitemap
builder or either llms file drops a required URL.

## 8. Study lander titles overflowed a search result

**Why it broke.** Feature landers passed a `metaTitle` that already
included `| Smarter.Poker`. After `&` became `&amp;`,
`Poker Bankroll Manager & Form W-2G Tax Ledger | Smarter.Poker` rendered
at 65 characters and
`GTO Poker Training Games & Interactive Decision Drills | Smarter.Poker`
rendered at 74. The title scanner looks for `title=` on `SEOHead`, and
these pages pass `title={metaTitle || title}`, so the overflow sat
outside that list.

**How it broke.** A list of files only covers the files someone
remembered. The lander layout hid the literal from the scanner.

**Repair.** The three landers now use titles that fit the 60 character
result budget: `Poker Bankroll Manager And Tax Ledger`,
`Poker Training Games And GTO Drills` and
`Personal Poker Assistant Leak Finder`.

**CI guard.** The study SEO law measures each lander `metaTitle` with
`fitsInAResult`.

## 9. The two sitemap builders drifted on a guide URL

**Why it broke.** `/guides/how-to-run-a-poker-home-game-league` was
listed in `src/lib/seo/sitemapBuilders.mjs` and missing from
`pages/sitemap.xml.js`. The same class of drift previously dropped
`/hub/poker-arena` from the root sitemap.

**How it broke.** Two hand typed lists. Nothing required both builders
to read one study route module.

**Repair.** Both sitemap builders now list the six new guides as literal
paths. The existing league guide stays a literal path in both builders
so the fan out coverage auditor can still see it, and the root sitemap
now lists it too.

**CI guard.** The study SEO law fails if either builder drops a new
guide path or the league guide, or if a new guide URL is missing from
llms.txt or llms-full.txt.

## 10. Leak Finder first HTML was a loading shell

**Why it broke.** `/hub/personal-assistant/leaks` starts with
`mounted === false`, so the server HTML is the loading branch. That
branch already had a title, canonical and `HubPageSummary`, but the
title used a middle dot and the page shipped no SoftwareApplication or
FAQ schema on the first response.

**How it broke.** Schema was added only to the client branch that
crawlers that do not run scripts never see.

**Repair.** Both branches now use the title `Leak Finder For Poker Mistakes`.
The page keeps the graph that `HubPageSummary` already publishes, so a
second page level graph is not added on top of it.

**CI guard.** The study SEO law requires the Leak Finder title and
canonical on the page source.

## What the study law test enforces on every pull request

1. each of the three landers keeps metaTitle, intro, canonical, shared
   FAQs and the lander schema types;
2. each FAQ list stays between 6 and 10 questions;
3. each supporting guide keeps a Quick Answer, 6 FAQs, a feature link
   and Article schema;
4. both sitemap builders list every new guide and the league guide;
5. both llms files name Smarter.Poker and list the landers, hubs and
   guides;
6. scanned study copy contains none of the banned phrases or em dashes.

