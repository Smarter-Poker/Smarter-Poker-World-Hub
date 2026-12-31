# 2026-12-31 - A Room Page No Longer Redraws Itself Near Closing Time

Opening a room within an hour of closing could draw the page twice. The server
wrote "Closes In 38m" into HTML the CDN keeps for up to an hour; the browser then
computed a different number, and React discarded the page and rebuilt it. The same
cached line could also say Open Now for a room that had closed.

The room page and the game and tournament landing pages now show the open status
once the browser has a clock, and the room page updates it every minute. Found by
opening all 18 Poker Near Me page types in the iPhone browser engine. Pinned by
`__tests__/pnm-open-status-needs-a-clock.law.test.mjs`.
