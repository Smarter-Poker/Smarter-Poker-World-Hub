# Only the issuer marks an invoice paid (2026-12-31)

Owner: clubs cannot mark a union invoice paid and agents cannot mark a club
invoice paid; "THAT COMES FROM THE ACCOUNT WHO ISSUES IT ONLY". Also: every club
gets all its numbers, every agent gets a full weekly breakdown of their own
account and downlines, the red count must clear, and Refresh must answer.

## Causes

- Every payment door asked who RECEIVES the money. In a week the union owed the
  club, the club could mark the union's invoice paid and the union could not.
- The Invoices red count added one for each read thread that "required action",
  and two union credit notes require action for ever: nobody pays a credit note.
- Refresh reloaded only the list, never the inbox that owns the count, and
  showed nothing when it finished.

## Changes

- `fn_accounting_issuer_authority` (migration 20261231170133) governs Mark As
  Paid everywhere: the union for its square-ups, the club for its agent bills,
  and never the person billed. The receiving side can still read the invoice,
  and a club can still choose to carry a small balance to the next week.
- The union invoice card lists cash game and tournament results, rake generated,
  union fee kept, rakeback, each promo part, ECO by game and advances.
- The weekly agent statement adds cash and tournament rake, players won or lost,
  and every person under each sub agent. An agent with a quiet week gets one too.
- The red count is the unread count. Marking paid also reads the marker's copy.
- Refresh shows Refreshing, then the time it finished or the error.

Club Arena 20261231170531 corrects the attention readers and removes Pay Now.

Pinned by `__tests__/only-the-issuer-marks-an-invoice-paid.law.test.mjs`,
`__tests__/invoice-mark-paid.test.mjs` and `__tests__/sql/issuer-marks-paid.sql`.
