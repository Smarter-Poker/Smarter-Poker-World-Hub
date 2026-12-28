# The Merch Store While Nothing Is On Sale (2026-12-28)

**Why nothing is on sale.** It is a decision, not a fault. On October 17 the older items came off because nobody could make or ship them (20261017122737, 20261017123820). On December 27 the last of them were retired and only approved Signature designs may be shown or bought (#5000). The Signature designs are in the catalog with prices and Printful products, marked `billing_pending` and off sale. Players see them as "Coming Soon · Not For Sale".

Three faults this state exposed:

| What was wrong | Why | Now |
| --- | --- | --- |
| The marketplace health job failed every 15 minutes from 01:30Z and paged "supabase not_ready" | It counted items on sale and read zero as a dead database | Everything off sale is healthy (`catalog.nothingOnSale`). A catalog with no rows at all still fails, as `catalog_empty` |
| Saving or archiving a size while every size was off sale made the product stop asking for a size | `has_variants` was recounted from sizes on sale. Checkout reads false as "sold without a choice", with no stock limit | It is counted from all sizes |
| The only merch order ever placed has been "processing" since October 12 and no staff screen listed it | The staff queue asked for hand-fulfilled or flagged orders only | An automatic order with no shipment after 14 days is listed with its Printful order number |

No item was put on sale, and no stock or price was changed.

Pinned by `__tests__/marketplace-operations.test.mjs`, `__tests__/unfulfillable-merch-is-not-for-sale.test.mjs` and `__tests__/operator-writes-outside-the-console-need-the-second-factor.test.mjs`.
