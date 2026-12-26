# Two Texts A Month Is Counted Under The Lock

Migration `20261226071745`. Finishes the World Hub half of the database work #4832 left.

| What was wrong | Why | What stops it now |
| --- | --- | --- |
| A text that chips had arrived used up the player's one promotional message that day | #4832 began to record every text, and the database counted every record | The database leaves out the news stages; a law compares its list with `MESSAGE_RULES` |
| Two jobs at the same instant could each send the second text of the month | The count was read before the claim, outside the lock | Both claims count under the player's lock, a text still being sent included; twenty at once give two |

`scripts/qualify-low-chips-pg17.mjs` proves both on PostgreSQL 17 (51 checks). Nobody was sent too
many: one promotional text is on record. The Club Arena half, the referral notice that rang at 3:37 AM,
is Club Arena migration `20261226071553`.
