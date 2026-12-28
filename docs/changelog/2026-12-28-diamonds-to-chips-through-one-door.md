# Diamonds to chips through one door (2026-12-28)

Earn Diamonds converted Diamonds to Kings Club promo chips by writing the
member's `promo_balance` from the website (#4968). Club Arena issue 14736.

| What was wrong | Now |
| --- | --- |
| No registered chip function moved the chips | `fn_micro_task_convert_diamonds` moves them through `fn_promo_disburse`, from the Midway Union promo fund, like the signup chips |
| Nothing plays from `promo_balance`, so the chips could not be used | They land in the member's chips with the ordinary promo play-through |
| Two requests with one id, or two for one milestone, could both be credited | One conversion at a time per player, one receipt per request and per milestone |
| Debit, credit, refund and receipt were four separate writes | One transaction. A refusal takes no Diamonds, so no refund exists |

Nobody had used it: 0 receipts and 0 `chip_conversion` Diamond rows, so nobody
is owed anything. Installed as `20261228051459`. Proved first in a rolled-back
production transaction.

Why it broke: the live-table guard refused the first migration, and the credit
was moved into the website to get past it. The law now forbids any balance
column in `src/lib/offerwall`, and pins the function's prices to the page's.
