# Why Micro Tasks targeting, the device kit, and review pages needed a source fix

## Targeting

Country lists were stored and checked at launch only when the edge named a
country. An unknown country fell through to the United States catalog. Device
lists were a label. A player on Android could still see an iPhone task.

The source fix is one targeting module used by the feed and the launch gate.
A law test refuses a feed that still treats unknown country as the catalog
country, and refuses launch or start that skip `targetingRefusal`.

## Real-device kit

No-spend and survey verification had no real-phone evidence table. A later
agent could have marked the work certified from a unit test. Certification
now reads only real-phone completed rows. Simulated rows cannot certify.

## Review pages

Privacy lived at `/privacy`, but Diamonds and offer tracking were split
across terms tabs. Reviewers now have `/diamonds` and `/offerwall-disclosure`
plus an App Review section on the privacy policy.

## Test fixtures

Several feed tests used User-Agent `test`. After device targeting, those
requests hid iOS fixture offers. The fixtures now send a real User-Agent.
That is a test input fix, not a timeout or a skipped assertion.

## Installed history

The evidence table was installed, and CHECK 17 would have passed, but
shared-schema lineage admits a new migration only after
`installed-after-baseline.json` records the production version. The first
push omitted that record. The history entry is now required by the kit law.

## Sitemap descriptions

The description-length law scans only sitemap pages. `/diamonds-terms`
already had an 82-character description and was not in the sitemap, so
the law never measured it. Adding the three review routes to the sitemap
without lengthening those descriptions failed `Safety: tests 2/2`. The
descriptions now meet the 110-character floor, and the review-page law
measures them.

## Mobile JS budget

`pages/_app.js` preloads the Earn Diamonds feed on every route. The
preload imported `FEED_PATH` from `unifiedEarnFeed.mjs`, which also loads
the offer helpers. `/hub/personal-assistant` was already at the 850KB
ceiling. One more field on that module made the measured transfer 851KB.
The preload now imports `feedPath.mjs` only, and a law refuses a preload
that imports the task-list module again.
