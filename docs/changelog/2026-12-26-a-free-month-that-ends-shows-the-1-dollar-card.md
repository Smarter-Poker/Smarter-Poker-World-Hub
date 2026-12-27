# A free VIP month that ends shows the $1 card, once

Before: a member whose free month ended was told nothing. The card shown at the end of the free week
skipped them, because somebody who has held VIP has no free week.

After: on their first quiet visit after it ends they see that same card, titled "Your Free VIP Month Has
Ended", with the $1 first month. Once. Not Now, the close control and Escape each end it for good.

- **Who:** a free month that ended on or after December 24, 2026, and no paid VIP record of any kind.
- **Price:** `month_ended` is recorded only when checkout would sell the $1, now or after an email is verified.
- **Old tabs:** the page says which cards it can draw. A tab from before this is answered nothing, and the
  member's one showing is kept.

Order: this first, then Club Arena's migration `a_free_month_that_ends_shows_the_one_dollar_card_once`.
Until that is installed nothing is due and nothing changes.

Two copy laws list the title as what it is, the status of a term the member already held, not an offer.

The low chips PostgreSQL suite (`scripts/qualify-low-chips-pg17.mjs`) stopped this release once: it guessed its
port from its process number, and that port already belonged to another suite. It now asks the system for a
free one, like the other suites.
