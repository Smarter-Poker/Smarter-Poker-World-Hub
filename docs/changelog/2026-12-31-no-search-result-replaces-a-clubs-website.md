# No Search Result Replaces A Club's Website Without Proof

**What broke.** On December 31, 2026 seven listed rooms lost their own websites
overnight. The Fort Card Room and The Game linked to the British Council, Oxford
Downs and Final Table to dictionaries, Action's Card House to a sports news site,
Caesars Palace to an online sportsbook and Casino 99 to a gambling affiliate.

**Why.** The rule of December 30 (`pageIsThisVenue`: the page prints the room's
phone or street) was added to the step that fills a *missing* website. A second
step, "self-heal", looks for a new website whenever a saved one fails to load or
does not look like poker, and it still accepted a page that shared one word with
the name. It runs three times an hour and overwrote good links with bad ones. The
test read only the first step.

**What changed.** The proof is now inside the search both steps use.
`discoverVerifiedPokerWebsiteViaBing` returns nothing unless its caller supplies
`isTheirs`, and refuses any page that fails it, so a future caller cannot forget.
A room with no phone and no address keeps the link it has. The tournament series
search has the same proof.

**Put back.** All seven rooms, from the directory copy of December 30, each with a
history row in `venue_directory_enrichment_log`. Five unrelated links were removed
from hidden series rows. No email had been sent to any of these sites.

**Also: a room page asked for three things twice.** The page draws the room it was
sent and then reads it again. The second copy is a new object for the same room,
and it re-ran the schedule, the tournaments and the nearby rooms. They now depend
on the room, not on the copy.

Pinned by `__tests__/a-website-is-saved-only-when-the-page-is-this-room.law.test.mjs`
and `__tests__/pnm-search-on-every-page.law.test.mjs`.
