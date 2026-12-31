# A website is saved only when the page is this room (2026-12-30)

The hourly lead scraper (Phase 13, #5260) filled in missing room websites from a
web search and accepted a result when one word of the room's name appeared in
its title. Within two runs 101 Poker Club linked to a cinema chain, Lone Star
Social to the Cambridge Dictionary, Spades Poker House to a card game and River
Spirit to river.com. The card game's support address was then saved as the
club's and sent one outreach email.

`pageIsThisVenue` now reads the page itself: it must be about poker, carry every
distinctive word of the name, and print the room's own phone or street address.
Pinned by `__tests__/a-website-is-saved-only-when-the-page-is-this-room.law.test.mjs`,
which holds the four real mistakes.
