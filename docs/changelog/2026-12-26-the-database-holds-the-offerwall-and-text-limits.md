# The Database Holds The Offerwall And Text Limits

The code already refused each of these. It read first and acted second, so two jobs at the same instant could both pass. The rule now sits under the lock that already orders them.

| Fault | Why | Fix | Guard |
| --- | --- | --- | --- |
| One partner transaction could be paid as a credit and as a screen-out at the same instant | The ledger is unique per transaction AND kind, and the code's check ran before the player's lock | `fn_offerwall_settle` asks under the lock | `offerwall-pays-a-transaction-once-postgres` runs four sessions at once: 100 Diamonds before, 50 after |
| A credit already taken back could be paid when the reversal came first | Only a finished reversal was looked for | `reversal_without_credit` refuses it too, except from MyLead, which approves after rejecting | same |
| A player could read their own ledger rows, partner messages included | The table was opened to its owner, and no page ever read it | Only the server reads `offerwall_ledger` | same, and the migration checks it as it installs |
| "Your Chips Arrived" used the player's one promotion that day | Every text is recorded, and every record took the day | `fn_promo_told_today` leaves out the news stages | `qualify-low-chips-pg17` reads the stages from `promoLimit.mjs`, so a new one cannot be missed |
| Two jobs could each send the month's last text | The count was read before the claim | `fn_promo_texts_used_up`, asked by both claims under the lock | same, twenty jobs at once: one sends |
| Pre-made promo codes offered free hours, rebuys and doubled earnings nothing gives | The list was written before the redeem routes, and nothing compared them | Only the two that pay Diamonds are left | `promo-code-cap-and-vip-date...test` |
| The page nudge read 200 pages in no order | No `order` before `limit` | Never told first, then longest ago | `every-promo-sender-passes-the-gate.law` |

`scripts/qualify-low-chips-pg17.mjs` was only ever run by hand. It is now a required check.

The referral verification notice that rang a phone at 3:37 AM is Club Arena's, `referral_verification_notices_wait_for_morning`.
