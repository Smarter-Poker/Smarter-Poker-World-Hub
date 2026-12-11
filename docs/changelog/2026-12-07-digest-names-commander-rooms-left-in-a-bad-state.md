# The daily digest names Club Commander rooms left in a bad state

Three things a card room never notices on its own, each seen on the Commander
review room on 2026-12-06: a tournament still marked live with no clock
activity for twelve hours; a business day still open twenty hours after it was
opened; seats still held in a room with no game running. The Daily Operations
Digest now lists them as one attention item (`commander_room_health`), next to
failed Commander saves. `loadCommanderRoomHealth` in
`src/lib/dailyDigest/assemble.mjs`; test
`__tests__/digest-commander-room-health.test.mjs`.
