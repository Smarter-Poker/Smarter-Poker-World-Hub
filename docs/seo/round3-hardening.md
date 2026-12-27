# Round 3 Organic Pages Hardening

Root cause notes for the December 27, 2026 organic page build, the source
repairs, and the guards that keep each defect from returning.

The law is `__tests__/round3-organic-pages.law.test.mjs`. The source route
check is `scripts/ci/round3-organic-pages-route-check.mjs`. Both run in the
Build Safety Gate with the other hub SEO laws.

## 1. Public clubs had no crawlable profile URL

**Why it broke.** Round 2 listed opted in clubs on
`/features/private-poker-clubs?club=<id>`. A query string is not a stable
document URL, so a club could not earn its own title, canonical, or
Organization JSON-LD.

**How it broke.** `/clubs/:slug` already rewrites to Club Arena, so a World
Hub profile could not use that path. The directory stopped at the lander.

**Repair.** Profiles live at `/hub/poker-clubs/<slug>`. Only
`isPublicDirectoryClub` rows are served. Chip treasuries, rake, join codes
and owner ids never enter `publicClubProfile`.

**Guard.** The round 3 law builds a KINGS CLUB profile and asserts the href,
Organization JSON-LD, and that fixture clubs stay out.

## 2. Chicago FAQ said rooms were in Chicago itself

**Why it broke.** `buildLocationPaaQuestions` used one sentence for every
city: "Smarter.Poker Has N Listed Poker Rooms In Chicago". The intro already
said the directory lists no room in Chicago itself.

**How it broke.** Metro pages reuse nearby rooms as `venues`, and the FAQ
builder did not receive the metro flag.

**Repair.** Metro FAQ answers say the city itself has no listed room and
name the radius.

**Guard.** The round 3 law builds the Chicago FAQ with `metro: true` and
fails if the old "Listed Poker Rooms In Chicago" sentence returns.

## 3. Weekend tournament pages 404ed when this weekend was thin

**Why it broke.** Intent pages from 2026-12-01 answered 404 below a floor of
five tournaments. A city with rooms and no Friday to Sunday events then
looked gone to a crawler.

**How it broke.** The page, sitemap and links all used
`tournamentPageQualifies`. That rule is right for thin under-$100 pages. It
is wrong for a weekend page the new assignment requires to stay useful.

**Repair.** City and state weekend pages use ISR (`revalidate` 3600). They
show this weekend, else the next 14 days, else the rooms. Event JSON-LD is
emitted only when a real start date exists. Offers appear only when a buy-in
above zero is stored.

**Guard.** The round 3 law asserts empty weekend content falls through to
upcoming or rooms, and that a row with no date produces no Event node.

## 4. Home game titles used a hyphen, and signed out players had no signup CTA

**Why it broke.** The public home game title used `"Name - Home Game"`.
Signed out visitors were sent to login from Join, with no signup path.

**Repair.** The title uses a space. Signed out visitors get
"Sign Up To Request A Seat" to `/auth/signup`. JSON-LD still publishes city
and state only.

**Guard.** The round 3 law reads the home game page source for the signup
CTA and forbids `streetAddress: page.`.

## 5. Comparison URLs in the assignment did not exist

**Why it broke.** Nearby slugs already existed
(`poker-arena-vs-clubgg`, `smarter-poker-vs-pokeratlas`,
`best-poker-home-game-apps`). The requested addresses were different
documents.

**Repair.** Five dedicated pages read competitor facts from
`src/content/compare/facts.js` and claim only Smarter.Poker features this
repository ships. Club Commander is priced as $1 for the first month, then
monthly.

**Guard.** The round 3 law loads every new compare slug, requires FAQ
JSON-LD, and runs `visibleCopyIssues` on the visible strings.

## Data gaps recorded at build time

- Public clubs: 15 rows have `is_public`, and the fixture filter keeps the
  auto named one member clubs off the directory. About five real clubs
  remain.
- Public home games: two public `social_pages` rows (Las Vegas and Oak Lawn).
- Clubs have no city column, so city pages list them as online clubs.
- Venue counts move with the live directory. Top 50 ranking is computed from
  the same rows the city pages render, not from a frozen list.
