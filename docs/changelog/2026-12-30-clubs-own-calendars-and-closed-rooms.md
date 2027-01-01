# Clubs' own calendars, closed rooms and parked names (2026-12-30)

What was wrong, why, and what now stops it coming back.

- **Clubs with a published calendar showed no schedule.** The collector looked for
  dates in the page HTML. Just Jacks, Suits, Ship It, Phoenix and Lake Erie draw
  their calendar in the browser from a public feed or on CardOpz, so every read
  was logged as a failure. `scripts/pnm_club_calendars.py` reads the feed itself.
  Pinned by `scripts/test_pnm_club_calendars.py`.
- **A cancelled tournament could stay up for 14 days.** A club read never said
  whether it had read everything. It now does: a complete read retires what the
  club no longer lists, and one event we cannot read stops any retirement.
- **Katy Poker was listed as open daily after deputies sealed it on November 12.**
  No directory we read had changed, and nobody had read the news. Its hours now say so.
- **Lake Erie Poker Room was missing.** Neither directory we sweep lists it.
- **An unverified self-registration page was open to search engines.** The page
  removed `source` before asking whether it may be indexed, so the rule could not
  fire. `is_unlisted` is set before that. Pinned by
  `__tests__/pnm-club-calendars-and-unlisted-pages.law.test.mjs`.
- **The review queue never emptied.** A chip collectors' catalogue lists clubs that
  made chips, not clubs that are open. Reviewed names with no proof either way are
  parked for 60 days (`HELD_ROOMS`) and return at once if another directory lists them.
- **A tournament with no stated game was printed as "No Limit Hold'em".** A Crazy
  Pineapple event was one of them. The page now says "Game Not Listed". Pinned by
  the same law test.
- **The Reserve (Toledo) had only undated weekly rows, so it showed none.** Its
  dated CardOpz calendar is read now.
