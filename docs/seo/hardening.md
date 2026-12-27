# Sitewide Discoverability Hardening

Root cause notes for the 2026-12-27 public page defects, the source repairs,
and the CI guards that keep them from returning.

The public training and trivia list lives in
`src/lib/seo/sitewideDiscoveryPages.mjs`. The hub catalog, both llms files,
IndexNow and `__tests__/every-public-page-is-discoverable.law.test.mjs` all
read that module. The inventory is `docs/seo/route-inventory.md`.

## 1. Training Game Entry Pages Defaulted To Noindex

**Why it broke.** `TrainingGameEntry` shipped with `indexable = false`. Only
`/hub/training/final-table-sim` and `/hub/training/gto-vs-exploitative` opted
in. Live Googlebot HTML on 2026-12-27 showed `/hub/training/spr-trainer`,
`/hub/training/ev-trainer` and `/hub/training/blind-defense` answering
`noindex, nofollow`, with no JSON-LD and about 160 words.

**How it broke.** A December hygiene law required the default to stay
noindex so unfinished games would not enter the sitemap. The public game
pages then stayed hidden even after they had a briefing a crawler could
read.

**Repair.** `TrainingGameEntry` now defaults to indexable, writes a unique
canonical, emits SoftwareApplication, FAQPage and BreadcrumbList schema, and
renders `PublicDiscoverySection` with an answer first lead, FAQ, facts and
related links. Each public entry page passes its own canonical.

**CI guard.** `__tests__/every-public-page-is-discoverable.law.test.mjs`
fails if the default returns to noindex, if a catalog path loses its
canonical, or if the page drops the discovery section.
`__tests__/sitemap-indexing-hygiene-20261203.law.test.mjs` now requires the
indexable default.

## 2. Catalog Exercise Names Replaced The Page Title

**Why it broke.** `/hub/training/gto-vs-exploitative` used game `adv-003`,
whose catalog name is Node Locking. `TrainingGameEntry` preferred
`game.name` for catalog exercises, so the live title was
`Node Locking | Smarter.Poker`.

**How it broke.** The document title was taken from the game packet instead
of the public page.

**Repair.** The discovery catalog owns the public title. The entry page
title is the fallback.

**CI guard.** The sitewide law requires each discovery path to keep its own
canonical, and the catalog titles are unique.

## 3. Cash, GTO, ICM And MTT Trivia Were Noindex Shells

**Why it broke.** Those four pages set `noindex={true}` and rendered only
the game console. Live HTML had 36 to 43 words and no JSON-LD.

**How it broke.** Strategy trivia was treated as a signed in game, so the
public URL never received a document a crawler could cite.

**Repair.** Each page now ships a public discovery section with an H1, FAQ
and facts, plus SoftwareApplication schema. The game console still mounts
for players who continue.

**CI guard.** The sitewide law fails if any of those pages regain
`noindex={true}` or drop `PublicDiscoverySection`.

## 4. Saved Posts And Daily Rewards Were Thin Indexable Pages

**Why it broke.** `/hub/saved-posts` was indexable with 33 words of private
bookmarks. `/hub/daily-rewards` had a title and 66 words, with no robots
directive.

**How it broke.** Personal dashboards were left on the default indexable
path.

**Repair.** Both routes, plus the daily rewards collection, now send
noindex. Saved posts and daily rewards are on `NOINDEX_HUB_ROUTES`.
`/hub/toke-tracker/shift` stays noindex.

**CI guard.** The sitewide law requires those noindex directives and the
allowlist entries.

## 5. New Public URLs Were Missing From llms Files And IndexNow

**Why it broke.** A page can be repaired in source and still stay invisible
to answer engines if llms.txt and the post deploy IndexNow ping never name
it.

**Repair.** Both llms files list every discovery path. The production
IndexNow job now runs `--sitewide` after Round 2.

**CI guard.** The sitewide law fails if a discovery path is missing from
either llms file, the sitemap sources, or the IndexNow workflow.

## 6. Room And Tournament Counts Were Marketing Floors

**Why it broke.** `/features/poker-near-me` rendered
`500+ Legal Poker Rooms` and `800+ Weekly Tournaments` while the live
directory held 524 listed rooms across 42 states. The same week the daily
tournament directory served 1,930 events. The public label was a rounded
floor, and the weekly figure was a November snapshot rounded down to 800+.

**How it broke.** `publicVenueTotalLabel` forced every national room claim
to `500+`, and many pages typed `800+` instead of reading the directory.

**Repair.** The public room label is the exact listed count from
`src/lib/server/venueStats.mjs`, with the `venueCount.mjs` snapshot when the
database cannot answer. Weekly tournaments use
`src/lib/server/tournamentStats.mjs`, which counts the same served week the
daily tournaments API serves. Pages, llms files and `/api/ai/facts` read
those figures.

**CI guard.** `__tests__/directory-counts-come-from-one-source.law.test.mjs`
fails if a page types `500+` rooms, `800+` weekly tournaments, or a state
count that does not come from the shared read.
