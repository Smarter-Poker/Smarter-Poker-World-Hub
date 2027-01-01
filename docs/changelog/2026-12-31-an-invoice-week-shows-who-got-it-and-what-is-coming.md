# An invoice week shows who got it, and what is coming (2026-12-31)

Owner order: "FULLY BUILD, FIX AND ENHANCE ALL OF THESE AND MAKE SURE THEY ARE FULLY WIRED IN AND
TESTED ... figure out why it broke and how. then harden each and every one".

| What was wrong | Why | What holds it now |
| --- | --- | --- |
| Nobody could see who had been sent or had opened a statement (on the first look, 8 of 24 sent had been opened and 53 had never been sent) | Delivery was written to several tables and no screen read them | `fn_invoice_week_book`, the Weekly tab, `__tests__/invoice-week.test.mjs`, `__tests__/sql/invoice-week-book.sql` |
| A lost statement could not be sent again | The only writer was the Monday run | One writer, `smarter_private.send_agent_weekly_statement`, used by both; issuer only, once an hour, two taps |
| The week's numbers were first seen on the invoice | Nothing read the open week | `fn_invoice_running_week` (always marked Not Final), and the Monday Preview notice (Club Arena 20270101014852) |
| Nothing said when the Monday check itself stopped | Every check lived in the scheduler it watched | `push-dispatch` (Open Claw) asks `fn_weekly_close_check_ran` |
| A question about one line had to be typed out | Only the whole invoice had a link | Ask on each line; the words wait unsent in the message box |
| A big owner statement sent every row at once | The wire cut the people under each agent but not the lines | 50 lines a page, downloads still carry everyone |
| Colours and frames were repeated in every card | Each card built its own | `src/lib/invoiceSkin.mjs` is the one place |
| The rule that only the issuer marks an invoice paid was proved once, by hand | No check read the live documents | `invoiceChecks` in `scripts/ci/player-actions-live.mjs`, every four hours, read only |

Corrections were already their own line on an invoice (`Credit Note`), so nothing was added there.
A reminder the day before an invoice is due is built and switched off
(`invoice_reminder_settings.before_due_enabled`) until the owner approves its words.
