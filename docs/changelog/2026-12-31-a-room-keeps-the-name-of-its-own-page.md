# A Room Keeps The Name Of Its Own Page

Momo's Poker Room (Taylor, MI) is marked Temporarily Closed on its own PokerAtlas
page, and our page still showed it as open. The collector read that page every
night. It saves hours and closures only when the page's name equals the name we
saved for the room, and ours was a guess made from the room's title. When the two
differed it saved nothing and said nothing.

Ten listed rooms had a wrong or missing name: 1830, 1962, 1965, 1981, 1993, 2281,
2439, 2468, 3372 and 3723. All ten were corrected to the page the collector reads,
with a history row each in `venue_directory_enrichment_log`. The same fault was
corrected by hand for other rooms on November 28, and came back because only the
rows were fixed.

Now the collector corrects a wrong name itself, once the page has passed the room
identity check (`persist_room_slugs`). It writes a history row, and a failed
correction counts as a failure of the run. Pinned in
`scripts/test_tournament_schedule_daemon.py`.
