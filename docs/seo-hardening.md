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
