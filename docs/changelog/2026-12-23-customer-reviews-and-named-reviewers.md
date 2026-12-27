# Customer reviews, named reviewers and product videos (2026-12-23)

## What is new

- `/reviews` and `/reviews/<product>`: signed-in members rate and review any of
  the 16 products. Published as written when the language filter passes it;
  anything else waits in Operator Console, Reviews, Product Reviews.
- `src/content/reviewers.mjs`: real people who read pages and agreed to be named.
  Empty until there is one. An entry adds the byline, the markup and the card.
- Three product demos (PLO5 and PLO6 calculator, Toke Tracker, Home Games) on their
  own pages, in `VideoObject` markup and the video sitemap. Real screens; sample
  records are labelled on screen. No sound yet: the words are on screen. Data in
  `src/content/product/videos.mjs`; add a `youtubeId` there once uploaded.

## What was wrong, and why

| Problem | Cause | Guard |
| --- | --- | --- |
| Every public page's markup said it was reviewed, by a Smarter.Poker desk | `SEOHead` filled in `reviewedBy` whenever a page left it out | `named-reviewers-are-real-people.law` |
| `/authors.md` listed four desks that do not exist, one "TDA Certified" with nothing on file to support it | A second hand-written list in `markdownIngestion.mjs`, never compared with the real one | Same law: both come from `src/content/authors.js` |
| No way for a customer to review a product | Reviews were built per card room, club and home game only | `customer-reviews-are-real.law` |

## Found while building, before release

- The first form used `getAuthToken()`, which returns the whole saved session,
  not the access token. Every signed-in customer would have been told to sign
  in. Only the browser run showed it. Use `authedFetch`.
- The first migration linked the new table to the player profile table and the
  live-table guard refused it. New tables link to `auth.users`; the rules that
  read a member go in a second migration.

## Rules that stay

Staff, test and platform accounts cannot review. No rating is a reason to hide a
review. Nobody is paid or rewarded for one.
