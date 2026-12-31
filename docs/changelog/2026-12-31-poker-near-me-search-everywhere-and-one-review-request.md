# Search on every Poker Near Me page, and one request for review scores

December 31, 2026

**Search had no button.** The header slot that used to open search was removed
with the approved header design, and nothing replaced it: on the Venues page the
only way in was a link that already carried a search. The shared Poker Near Me
navigation now has a Search button on every page that shows it. The lobby and the
Venues tabs open their own search, already set to the player's area; every other
page opens the same search in place.

**Review scores cost 13 requests a visit.** The page asked about all 520 rooms,
50 at a time, although almost none has a review. One request now returns every
reviewed room.

**Not a fault:** the room list was suspected of loading twice. It loads once. The
second entry in the browser's list is the browser refreshing its own saved copy
(300 bytes), which the page's own calls confirm.

Pinned by `__tests__/pnm-search-on-every-page.law.test.mjs`.
