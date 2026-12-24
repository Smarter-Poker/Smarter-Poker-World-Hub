# A diamond pack pays one bonus, decided by the server

Owner-approved 2026-12-22 (the VIP and diamond rewards plan). Needs Club Arena migration
`20261223112304` installed first: it adds `fn_diamond_pack_offers` and `fn_diamond_pack_freeze`,
which CHECK 26 (phantom RPCs) requires in production.

| Buyer | Bonus on a pack |
| --- | --- |
| Everyone | 5 percent from $25, 10 percent from $50 (was 5 percent from $100) |
| VIP | 10 percent on every pack; the better of the two, never both |
| First card purchase | Base diamonds doubled, up to 2,500 extra, once per person; the percentage when that is more (from $250) |

- The rules are one database row, `smarter_private.diamond_pack_bonus_terms`. The store reads the
  answer and works nothing out.
- `store-catalog` answers a signed-in request with that account's bonus and a short label
  (`+10% VIP`, `First Pack`). A visitor sees the ladder.
- Checkout freezes the bonus on the pending purchase before Stripe opens, and again when an open
  checkout is handed back, so it pays what the shopper was last shown. If it would pay less than
  they confirmed, they review it first.
- An older page still confirms the visitor's catalog. That is accepted: same price, and the
  purchase pays the account's own bonus.
- A Club Shop card quote uses the visitor's bonus, so it never depends on a double another purchase
  can use up. Settlement still pays the buyer's own.
- If the account's bonus cannot be read, the sale goes on and settlement decides from the same rules.

Guard: `__tests__/a-diamond-pack-pays-one-bonus.law.test.mjs`.
