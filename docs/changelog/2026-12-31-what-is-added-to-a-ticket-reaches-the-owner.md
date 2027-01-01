# What is added to a ticket reaches the owner, and Launch Task is pressed every day

## What was wrong

1. A player who reported a task again while a ticket was open had the new words or
   picture saved on the ticket, and nobody was told. The database messages the owner
   when a ticket is written (`zz_bug_report_reaches_owner`, AFTER INSERT) and never on
   an addition.
2. No live check pressed Launch Task. Club Arena refused the "own tab" answer from
   December 26 to 31 and every test passed, because its tests were changed with the code.

## What changed

- `src/lib/offerwall/ticketAddition.mjs` messages the owner after an addition is saved,
  through `fn_send_message_once`, which commits the message, notification and push
  together and sends one request id once. A failed message never changes the player's answer.
- `sendOwnerMessage` in `src/lib/ops/ownerMessenger.mjs` is the one sender; the critical
  pager uses it unchanged.
- `scripts/qualification/promotionsLaunchLive.mjs` runs in the existing daily phone check.
  It presses Launch Task on the published page for each way a task opens, using this
  repository's launch contract. Every answer is given inside the browser.

## What holds it

`a-report-says-what-is-wrong.law`, `promotions-phone-check-changes-nothing.law`,
`critical-alerts-reach-the-owner-in-messenger.law`.
