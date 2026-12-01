# Tournament collector: what the 2,463 daily "source errors" are, and when a room is really empty (2026-11-28)

Follow-up to `2026-11-28-venue-schedule-freshness-is-the-collectors-read.md`
(PR #3298). Collector: `scripts/tournament-schedule-daemon.py`, the Mac
LaunchAgent installed under
`SmarterArchives/.../production-runtimes/pnm/tournaments` (release
`9eed7682`, installed 2026-11-17). Everything below was read, not changed:
the 2026-11-17 and 2026-11-27 daemon logs, the per-venue and per-page
evidence files (7,526), the saved PokerAtlas page for Lodge Austin, and
production `poker_venues` / `venue_daily_tournaments` (read-only SQL).

## 1. What the errors were

The daemon counted every error in one integer and logged no cause for most
of them. Reconstructed for the 2026-11-27 cycle (447 venues, 2,463 errors)
from the log lines, the evidence files and a replay of the URL candidate
list for each cohort venue against the production catalog:

| Cause | Per cycle | Was it a failure? | Example venues |
| --- | ---: | --- | --- |
| PokerAtlas guessed or seeded slug returned 404 | ~1,547 | No: a valid negative probe, counted through `note_source_error_once` because the fetch layer (rightly) did not count it | Foxwoods (`foxwoods-resort-casino-mashantucket`), every confirmed-empty room's six extra guesses |
| Venue website guessed path is another page (`room_name_identity_mismatch`) | 412 | No: the identity guard working | bestbet Jacksonville, Harrah's Cherokee, Horseshoe Tunica |
| Venue website redirects to another domain (`redirect_origin_mismatch`) | 145 | No: a moved site (catalog finding) | Graton -> graton.com, Potawatomi (paysbig.com -> potawatomi.com), Hollywood Morgantown -> pennentertainment.com |
| PokerAtlas guessed slug redirected to a different room (`final_room_path_mismatch`) | 47 | No | Saracen, Empire Poker Club, Spades Poker House |
| PokerAtlas page identity (JSON-LD state/name) rejected | 13 | Mostly no | Silks Tampa Bay Downs, Peppermill, Binions |
| Venue name has no identity tokens (`venue_name_has_no_identity_tokens`) | 11 | No | Poker 1, The Casino, The D |
| PDF with no text layer (image-only) | 25 | Yes: a real schedule we cannot read (no OCR) | Seminole Hard Rock Hollywood (12), Coushatta (10), Choctaw Durant (2) |
| HendonMob / CardPlayer parser returned 0 rows | 2 | Yes: both global sources yield nothing every day | global |
| Real fetch failures not logged per request (HTTP 403/429/5xx/0, timeouts, challenge pages, empty bodies) | ~261 (remainder) | Yes | 38 circuit-breaker restarts in the cycle |

So about 2,180 of 2,463 (89%) were the guards and probes doing their job.
The real failures are about 290 a cycle.

## 2. Root causes fixed

1. **Seeded slug tried first.** `pokeratlas_slug` was inserted ahead of the
   daemon's own verified `scrape_url` / `schedule_scrape_url`. 82 cohort
   venues carry a seeded guess beside a correct URL, so they began every
   day with a 404. `pokeratlas_candidate_urls()` now orders verified URLs,
   then catalog URLs, then the slug, then generated guesses, each marked
   configured or guessed.
2. **The PokerAtlas loop never stopped on an empty room.** It broke only
   when rows were found, so a room that was proven (slug, final URL,
   canonical, JSON-LD) but listed nothing went on to fetch every remaining
   guess with a 25 s `networkidle` budget. It now stops at the first
   identity-checked room page. Replay: 1,963 -> 808 PokerAtlas fetches a
   cycle, 1,155 fewer.
3. **Negative answers were counted as errors.** A 404 on a guessed slug, a
   guessed slug that lands on another room, and a guessed website path that
   is not the room's page are now `probe_outcomes`, not `source_errors`.
   A stored URL that 404s is logged `PA CONFIGURED URL NOT FOUND` (catalog
   finding). A stored URL that lands on another room is still an error.
4. **No cause anywhere.** The session now records `failure_causes`
   (`http_403_blocked`, `http_429_rate_limited`, `http_5xx`,
   `http_status_0`, `timeout`, `access_challenge`, `empty_body`,
   `dns_dead_host`, `pdf_image_only_no_text`, ...) and `probe_outcomes`;
   both go to the heartbeat, the cycle-done log lines, and `status_reason`
   (`...;causes=timeout:40,http_403_blocked:12`).
5. **No retry for transient failures.** `fetch_page` retries once inside
   the same request for status 0, 429 (5 s) and 500/502/503/504 or a
   timeout / connection reset (2 s). Blocks (401/403), 404/410 and closed
   browsers are never retried. No new schedule, loop or job.
6. **Confirmed-empty rooms dropped out of the daily cohort.** #3298 stamps a
   confirmed-empty read, but the unproven-venue cohort
   (`has_tournaments` not true) excluded anything read in the last 14 days,
   so an unproven room confirmed empty today would not be read again for
   14 days and its page would say "May Be Out Of Date" after 7. The cohort
   now also includes `scrape_status = no_tournaments`.
7. **Parser cut nested schedules short.** `parse_pa_html` captured the
   schedule with a non-greedy `(.*?)</section>`. It now matches the section
   by balanced nesting, and the explicit-empty short-circuit applies only to
   a marker inside a schedule section that holds no rows (it used to fire on
   a `no-tournaments` class anywhere on the page).

## 3. The 102 "pending" venues

- 86 are `venue_type` series (73) or tour (13). The daily room collector
  skips those types by design (`SKIP_TYPES`); they are not its cohort.
- 16 are card rooms, and all 16 are read every day. 14 are PokerAtlas
  confirmed empty, so #3298 stamps them `no_tournaments` once installed.
  Seminole Classic (3452) has a catalog PokerAtlas URL that yields no room
  page. One (3485) is a member-submitted row with no URL, slug or website;
  the daemon now labels such a row `scrape_status = no_url` (existing value;
  no freshness stamp), so the page keeps "No Tournament Schedule Is
  Available For This Venue Yet."
- Ameristar St. Charles (3499) was not in the 2026-11-27 cycle; it has
  `has_tournaments = true` and enters the next one.

## 4. Confirmed-empty audit of big rooms

All 25 checked rooms below were "confirmed empty" from an identity-checked
PokerAtlas room page (correct slug, final URL and JSON-LD state/name), not
a redirect, block page or generic page. Page hashes differ for every room
and every day (no shared generic page among 3,494 PokerAtlas page hashes).
The only saved copy of the marker (Lodge Austin) is PokerAtlas' sentence
inside `section.tournament-schedule`: "We are told that Lodge Austin does
not currently run any poker tournaments."

| Room (venue id) | Last PokerAtlas row | Note |
| --- | --- | --- |
| Thunder Valley (1824) | 2026-09-06 | verified (labelled) rows until 2026-08-01, then only heuristic rows |
| The Bicycle Casino (2505) | 2026-09-06 | verified rows until 2026-05-25 |
| Wynn (3361) | 2026-09-06 | verified rows until 2026-04-27 |
| Lodge Poker Club (1828) | 2026-09-06 | saved page: room "Temporarily Closed", marker present |
| Hustler (3350), Capitol (1931), bestbet St. Augustine (1952), Ocean's 11 (2878), Rivers Schenectady (1877) | 2026-09-06 | same cliff |
| Encore Boston Harbor (3458), Harrah's AC (3455) | 2026-08-31 | |
| Coushatta (3065) | 2026-08-14 | |
| Golden Nugget AC (2293) | 2026-06-17 | |
| WinStar (1842), Choctaw Durant (1840), Choctaw Pocola (3042), The Venetian (3348), Horseshoe Black Hawk (3031), IP Biloxi (3060), Golden Nugget Lake Charles (3066), Ameristar Vicksburg (3057), Oaks (1927) | never | |
| Lucky Chances (1930) | 2026-11-11 | |

106 venues wrote their last row on 2026-09-06 and most of those rows were
`scraped_inferred` (the generic text heuristic). That is when the daemon
stopped letting page copy become rows on a page carrying the marker. So the
"cliff" is the end of heuristic rows, and the marker is real PokerAtlas
markup. Whether PokerAtlas itself is right that Wynn or WinStar list
nothing could not be checked from here.

The rule is now stricter (`pokeratlas_schedule_confirms_empty`): the marker
must be inside the room's schedule section, the section must hold no
tournament rows, and the marker must be PokerAtlas' sentence naming this
room (a token of the venue name or the page's own room name). A marker on
another part of the page, an unrecognized marker text, or a marker naming
another room never confirms empty. Website and Bravo pages need a
`no-tournaments` element whose own text says there are no tournaments.

## 5. Not fixed, and why

- **74 identity-checked PokerAtlas rooms return 0 rows with no empty
  marker** (Foxwoods, Aria, The Orleans, Harrah's Cherokee, Palm Beach
  Kennel Club, MGM National Harbor and others). The page is the right room
  but the parser reads nothing, and no copy of such a page exists anywhere
  on the archive drive. The per-page evidence now records
  `schedule_section`, `schedule_blocks` and `exception_blocks`, and the
  latest page for each such room is kept gzipped (one file per room,
  overwritten) under `scrape-evidence/tournament-daemon/snapshots/`. The
  next cycle after install will show whether these are weekly blocks with
  "exception" days (skipped by design) or markup the parser does not read.
- **HendonMob and CardPlayer** return 0 rows every day from real 0.8 MB /
  1.2 MB pages. Same: the page is now kept as `hendonmob_global.html.gz` /
  `cardplayer_global.html.gz` so the parser can be fixed from a fixture.
- **Image-only PDFs** (25 a cycle) need OCR; still counted as errors, now
  under `pdf_image_only_no_text`.
- **Moved venue websites** (145 redirects off origin) are catalog data;
  cross-origin redirects stay refused.

No cron, sweep, backfill or repair job was added.

## Expected effect after install

- Source errors per cycle: about 2,460 -> about 290 (the real failures),
  less whatever the single transient retry recovers.
- PokerAtlas fetches per cycle: about 1,960 -> about 810.
- Venues refreshed per cycle: about 148 with rows plus about 222 confirmed
  empty (from #3298) = about 370 of 447, plus unproven confirmed-empty rooms
  now re-read daily instead of every 14 days. Rows are unchanged until the
  parser-silent rooms are fixed from the new snapshots.

## Tests

`scripts/test_tournament_schedule_daemon.py`: 114 tests (24 new). Fixture
`LODGE_EMPTY_PAGE` is trimmed from the saved Lodge Austin page with member
names, phone, street address and tokens removed.
