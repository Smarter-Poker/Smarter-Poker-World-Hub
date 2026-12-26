# Micro Tasks Money Audit

Found by reading the whole path and proved by running it. The payment table held two rows, both real, so nothing here had been used.

| Fault | Why | Fix |
| --- | --- | --- |
| A partner's signature was kept in the payment row, which its player may read, and could be sent again with a new amount | The postback was stored as it came | `withoutProof` removes every signature and secret before anything is stored |
| One Offerwall.GG payment could be paid again as a screen-out, past the 7 day hold | The ledger is unique per transaction AND kind, and partners do not sign the kind | A transaction already paid under the other kind is a duplicate |
| A credit was paid after the reversal that cancelled it, when the reversal came first | Only a finished reversal was looked for | `reversal_without_credit` refuses it too. MyLead can approve after rejecting, so it is excepted |
| Anybody could hide any task from every player | A 404 on any address of a partner's host counted | Only a signed-in player opening the link we built for that task is evidence |
| A payment taken back paid the 3 and 7 day streak bonuses again | The streak's name was its first day, and that day moved | The run keeps its name when a day in it is taken back |
| The one-payout-per-person check could be switched off in the request | `repeatable` came from the browser | The feed signs it into the listing proof; the catalog decides otherwise |
| Mark Resolved recorded an unpaid task as one that pays | It writes a payout of 0 and the learner counted events | Only a payout above 0 counts |
| A refresh that could not read what players did brought hidden tasks back as Featured | The error was ignored, and 5,000 rows were read in no order | Every row is read in one order, and an unread table stops the refresh |
| Players abroad were told an open task had ended | The refresh reads each list as a player in the United States | That verdict is used only for the United States |
| A failed history read looked like an empty history | It returned an empty list | It is null, and the feed says `historyKnown: false` |
| One failed write locked a player out of the survey retake | The attempt was stored, then counted, and the next try hit the stored one | The stored attempt is carried on with |
| The daily referral sweep could stop at 100 paid friends, and an unread check paid the chips | It cut the list before removing the paid ones, and ignored errors | Paid friends are removed first; an unread check pays nobody |

Pinned by `micro-tasks-money-audit.law`, `a-task-opens-where-it-works.law` and `micro-task-list-stays-true.law`; each new case fails on the code before this change.

**Still to install:** players' direct read of `offerwall_ledger` (no page uses it) should be taken away in the database as well.
