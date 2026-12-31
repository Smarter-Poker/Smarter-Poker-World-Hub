# Late registration times, and searches beyond the player's area

December 30, 2026

## Late registration was empty on almost every tournament

Five of 8,339 upcoming tournaments showed a late registration cut-off, although
PokerAtlas prints one publicly on most event pages.

**Why it broke.** After every nightly read the schedule collector opened event
pages to pick up these details. The calendar reader had saved the room's page,
not the event's own link, as each row's address. The pass therefore had to match
a page back to a row by name, date and price. None matched: on December 29 it
visited 244 rooms in 3.5 hours, saved 0 records and reported success.

**What changed.**

- Each calendar row keeps its event's own link, and the event number in that
  link is the only identity the pass uses. The page must name the same event and
  agree on the start time and buy-in.
- One read fills every date of a weekly event. A new date takes the saved
  cut-off without a request, and each event is read again weekly.
- A value is stored only as a clean time or level. The old pattern had stored
  fragments such as "ISTRATION".
- A pass that reads 20 pages and recognises none is reported as a failure.

Starting stacks and blind levels stay blank for these rooms. PokerAtlas shows
them only to signed-in members.

## A search for another place found nothing

"Show me poker series in Florida next month" returned nothing, with seven Florida
January series published.

**Why it broke.** The December 28 nearby-discovery change applied the selected
radius to every search, including one that names another state. With no area
chosen, the distance check dropped every series and tour.

The pages also handed the search a narrowed list: the lobby passed only nearby
series, and the other tabs asked the server for the player's whole sentence as a
series name. A live check found this after the first fix was published.

**What changed.**

- The search reads the published series and tour lists itself. If they cannot be
  read it offers Try Again instead of saying nothing was found.
- A named state replaces the player's area. "Near me" and "within 30 miles" keep it.
- With no area chosen, nothing is dropped for distance.
- "reno, nv" is read as Reno in Nevada in any letter case.
- A room, tour or city with no match nearby is looked for everywhere, and the
  results say so.
- "Did You Mean" suggests cities again. It had been reading a field that the
  city list does not have.

Pinned by `scripts/test_tournament_schedule_daemon.py` and
`__tests__/poker-near-me-console-search.test.mjs`.

## No area chosen was reported as nothing found

A first-time visitor who had shared no location was told "No Venues Found" and
"0 Tournaments", with 520 rooms in the directory. Lists are limited to an area on
purpose, so with none chosen they are empty by rule, and the panels printed their
no-match message. They now ask for an area or offer Browse By State. Pinned by
`__tests__/pnm-no-area-is-not-no-results.law.test.mjs`.
