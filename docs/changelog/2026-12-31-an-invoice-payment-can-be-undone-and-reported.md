# An invoice payment can be undone, a sent payment can be reported, and the owner sees the week

Owner, 2026-12-31: "FULLY BUILD, FIX AND ENHANCE ALL OF THESE". Migrations 20261231193028 (tables) and
20261231194028 (functions). Follows `2026-12-31` issuer-only invoices.

| What was wrong | Why | What holds it now |
|---|---|---|
| A wrong Mark As Paid could not be taken back | The Correct Receipt form shipped December 4 with no server action and no database function; no reader ever returned `can_correct`, so nobody saw the button and nothing failed | `fn_accounting_correct_received_payment`, issuer only, with a reason. The first entry is never edited: a correction is its own entry holding the difference, so every sum of receipts stays right. The API, the form and the database are each tested, and the real browser check presses the button |
| Marking an undone invoice paid again would have answered "already recorded" | The repeat check matched on the reference text alone | An undone payment is history, not a repeat |
| A release-test account held authority over real clubs' money | Release tests borrow an admin seat for minutes, and authority was read from the seat | `smarter_private.test_identity_in_real_club`, asked inside the one authority function every door uses |
| A union invoice message offered Mark As Paid to a person who also runs the union | The card used the person's rights, not the side the message was sent to | `clubSideRow`: a union invoice is decided only in the union's Invoices folder |
| A zero week alerted the agent | Every statement sent the same notice | A week with nothing in it is delivered read, with no notice |
| Print printed the whole messenger | `window.print()` prints the page it is on | `accountingDocument.mjs` builds one document; a law forbids `window.print(` in the cards |
| A big statement was slow to open | Every person in the downline travelled with every statement | Lines travel with a count; a branch is read when it is opened |

Also new: I Sent This Payment (never changes a balance), the closed week per club on the Balance Board, this week
against the week before, a Club Data link for the same club and days, and a spreadsheet of any invoice or statement.

**The 28 cash-out records are left alone.** They were listed as clutter in error. Each is the permanent receipt of a
hold, with its own final receipt beside it, and the database refuses to change one. The fault was a reader that
counted them as unpaid invoices, fixed earlier the same day.

**Install note.** Production refused the first, combined file: table changes in a message that also names members or
clubs could queue every hand behind them. Tables and functions ship apart, with no foreign key to `profiles`.
Pinned in `only-the-issuer-marks-an-invoice-paid.law.test.mjs`.
