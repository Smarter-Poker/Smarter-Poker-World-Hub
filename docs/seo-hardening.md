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
