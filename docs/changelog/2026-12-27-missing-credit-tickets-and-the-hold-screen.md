# Missing-credit tickets and the hold screen

December 27, 2026.

## What players see

On Earn Diamonds (`/hub/diamond-store`) and, after the Club Arena change, Kings Club Micro Tasks:

- A started partner task past the 24-hour credit window shows **I Finished It But Didn't Get Paid**.
- The press opens a Help Ticket. The player sees the ticket reference and whether it is Open, Being Looked At, or Closed.
- A **Holds** tab lists Diamonds the ledger still holds, is checking, or the partner took back, with the offer and the unlock date.

A claim never credits Diamonds. Payment still needs a verified partner postback.

## Why the gaps existed

1. **The claim stopped at an activity row.** `/api/offerwall/missing-claim` wrote `missing_claim` and returned `claim_submitted`. The Help Ticket path (`/api/offerwall/help`) was a separate "Need Help?" form. Staff looking at Help Tickets did not see the missing-credit report, and the player only saw "We Have Your Missing Diamonds Report" with no ticket number or status.

2. **The click and partner transaction were not on a ticket.** `parseClickReceipt` already stored `clk_<id>` on the click row, and the claim answer returned that receipt to the browser. Nothing wrote the click id, offer, partner and timestamps onto the ticket the owner receives.

3. **No partner support route was recorded.** Each approved partner was investigated on 2026-12-27. Offerwall.GG has a read-only conversions lookup. None of Offerwall.GG, AdMantum, OGAds, Torox, CPX, Offery or RewardTym exposes a publisher ticket-create API this site can call without sending the player off-site. The old claim did not record that finding, so every report looked the same.

4. **The claim route used only the in-memory write cap.** Help tickets already use the database cap because each one reaches a person. Missing-credit claims did not, so a new server instance started the count at zero.

5. **Held Diamonds were a sentence on In Progress.** The ledger already stores `held`, `pending`, `reversed` and `release_at`. The feed used that for a stage note. There was no list of which Diamonds, for which offer, and the date each hold unlocks.

## What now holds

- `submitMissingDiamondsClaim` opens one `Missing Credit:` Help Ticket per player and task.
- The ticket carries click id, transaction id, offer, partner, start time and claim time.
- Offerwall.GG claims run the read-only conversions lookup and write the answer on the ticket. A found conversion still does not pay.
- Every partner routes to the owner queue.
- The route counts claims in the database: 5 an hour per account.
- The feed returns `holds` from `offerwall_ledger` and stamps ticket status on in-progress tasks.

Pinned by `__tests__/missing-credit-ticket-and-hold-screen.test.mjs` and `__tests__/a-missing-credit-never-pays-itself.law.test.mjs`.
