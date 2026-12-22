# The Magazine Runs Itself: Live Edition, Feature Wire, Gated Release, Press PDF

Date: 2026-12-21. Branch: claude/magazine-autopilot-20261221.

Dan, verbatim: "THE 'NEXT WEEKS / CURRENT WEEKS' NEEDS TO BE UPDATED DAILY WITH
THE LATEST POKER NEWS, UPGRADES AND ADD ON'S ANYWHERE ON SMARTER.POKER, NEW
FEATURES, WRITE UPS ABOUT FEATURES INSIDE SMARTER.POKER ETC, THIS NEEDS TO BE A
100% AUTOMATICALLY CREATED AND UPDATED MAGAZINE, THAT CAN BE VIEWED AND READ AT
ANY TIME, AND ON THE 1ST OF EVERY MONTH, IS 'PRINT READY' TO BE RELEASED ONLINE,
AND FOR PUBLICATION."

## What was already automatic

News scraping every 2 to 4 hours, the vault harvester every 6 hours, the
48-page compiler, the quality gate, the reader, the reader PDF and RSS.

## The four gaps and what closes each

| Gap | Fix |
| :--- | :--- |
| Readers saw nothing of the month until the 1st | `/hub/magazine/live` (The Live Edition) and a strip on the newsstand: This Week (past seven days, Central) and Next Week (next seven days), built from the vault on every read by `src/lib/magazine/magazineWeekBoard.mjs`, API `GET /api/news/magazine?board=1` |
| "New On Smarter.Poker" was typed by hand (last entry Dec 10) and feature write-ups came from a fixed list | `src/lib/magazine/featureWire.mjs`: twice a day reads merged PRs (World Hub, Club Arena), drops fixes, chores and internal work, has the writer (the site's existing Anthropic key and model) write a title, summary and 60 to 180 word write-up for player-facing changes, validates every rule (no dashes, no currency signs, no emoji, no links, only PRs it read, fixed areas, in-app path) and banks the note in `magazine_vault_items` as `platform_highlight` / `release_note`. The compiler merges banked notes with `RELEASE_NOTES`; a PR already cited never prints twice |
| The 1st stopped at a draft | `GET /api/news/magazine?action=monthly_release` (scheduled day 1, 15:00 UTC): drafts the month, publishes online only when the quality gate passes, never emails (the cover email stays an admin press), never overrides the gate, never touches an issue finished by hand. A failing draft stays private and the admins are belled with its fix count. MAG LAW 38 amended accordingly |
| The PDF was screen only | `GET /api/news/magazine-pdf?issue=<slug>&press=1`: every page on a 9.125 x 11.625 in sheet, 0.125 in bleed (trim-edge fills and photos run into it), registration crop marks outside the bleed, a printer's slug line, and PDF TrimBox / BleedBox on every page. The reader PDF and its cache are unchanged |

`GET /api/news/magazine?action=daily_refresh` (11:20 and 23:20 UTC) runs the
feature wire and rebuilds the month in progress as a private `accumulating`
draft so the admin preview is current. A month in `review` or `published` is
left alone. Drafts stay private: the issue reader and every public list still
read published rows only.

## Limits stated plainly

- The press PDF's photos are the vault's RGB JPEGs; the printer converts to
  CMYK. Crop marks and the slug use registration and CMYK black.
- The feature wire writes only from PR titles and descriptions. A note that
  breaks a rule is dropped, never repaired.

## Guards

`__tests__/magazine-autopilot.law.test.mjs` (AUTO 1 to AUTO 6) and the amended
MAG LAW 2 and MAG LAW 38 in `__tests__/smarter-poker-magazine.law.test.mjs`.
