# The chips screen opens a game the chips cover

- **What a player saw.** Chips landed, a receipt stayed for two seconds, and a second plain page named a game. Of the 220
  players paid since December 26, 53 had never played a hand, and 51 of those had a game they could afford at that moment.
- **Now.** One screen on the vault artwork: the amount, the game by name with what it costs, and one button that opens it.
  It waits for the tap. The phone step, the email step and every older chips link show the same screen
  (`src/components/gates/ChipsLanded.jsx`).
- **Phone alerts.** One line on that screen turns on seat and tournament alerts. It is hidden on a device that is already
  on, blocked, unable, or whose player turned alerts off.
- **First-stop card.** Kings Club opens that game for a player whose chips are in. It used to ask a member to join again.

**Cause.** Where a verified player goes was decided inside the button, so the screen could not know it was announcing chips
with a seat waiting, and left by itself.

**Prevention.** `stopAfterVerify()` in `src/lib/firstStops.mjs` decides the next stop once, for the button and the screen, and
`a-new-player-is-offered-a-game-they-can-afford.law.test.mjs` holds the order, the wait and the single button.
