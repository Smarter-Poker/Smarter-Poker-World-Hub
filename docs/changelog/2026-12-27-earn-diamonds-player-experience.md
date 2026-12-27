# Earn Diamonds player experience (2026-12-27)

Payment rules are unchanged: $1 = 100 Diamonds, rewards of 5,000 or more stay
on the 7-day hold, screen-out consolation stays capped at 500 a day, and the
Player Survey still pays 1,000 Diamonds. `fn_purchase_chips` stays revoked.

## What a player gets

- Weekly Kings Club top earners, username and Diamonds only, with opt-out.
- Earn Diamonds paints the last good feed from this browser, then refreshes.
- Spend Diamonds on Kings Club promo chips, club-shop perks, and trivia prize
  tournament entry (the trivia page still owns that debit). VIP is not sold.
- Comeback reminders for unfinished tasks, in-app and SMS only with text
  consent, one in-app a day and one SMS a week, with opt-out.
- Featured offer of the day under the Player Survey while that survey is open,
  with a 25 Diamond first-party bonus after the partner confirms.
- Chip conversion milestones at 500, 2,000, 5,000 and 10,000 credited task
  Diamonds. Live rate: 100 Diamonds = 1 chip.
- Problem With This Offer on every card, prefilled with offer id, click time,
  provider and player, linked to an open missing-credit ticket when one exists.

## Why these were missing

The catalog, holds, reminders and missing-credit tickets shipped first. Rank,
speed, spend, daily feature, conversion and a card-level problem button were
never given an owner on the Earn Diamonds page.

Production recorded the install as version `20261227173739`, name
`earn_diamonds_player_experience`. The same SQL lives in
`supabase/migrations/20261227183000_earn_diamonds_player_experience.sql`.

## Failures while building

| What broke | Why | Guard |
| --- | --- | --- |
| Featured-day pick returned nothing | The picker ran `publishedReviewedOffer` first, which dropped `measured_success_rate`, so no offer counted as well-rated | The law picks from reviewed catalog rows and requires a published payout of at least 500 |
| MCP refused the first migration | The conversion function named `club_members` and `profiles`, and live-table DDL from the management API is refused | The migration never names those tables. Conversion runs in `convertChips.mjs` through `deduct_diamonds` |
| The first featured-day test expected the raw partner payout | Reviewed publication withholds unreachable milestones, so the listed Diamonds are not the raw catalog number | The law asserts the published offer id, not the raw payout |
| Shared-schema lineage refused the pull request | The migration was installed as version `20261227173739`, while the file is named `20261227183000`, and `installed-after-baseline.json` had no entry | The law requires that file recorded under the version production kept |
| Chip conversion could lose a concurrent credit | The credit read `promo_balance` and wrote back a computed total, so two conversions could overwrite each other | The update matches the balance that was read, and a miss retries |
| A claimed milestone still looked open on the feed | The feed published `claimedIds: []` even after a conversion receipt existed | The feed reads `micro_task_chip_conversions` and the law requires that read |
| Problem With This Offer could open a ticket with no notice | The notice lived inside the Spend Diamonds section, which is hidden when that list is empty | The notice is rendered on its own |
| A held featured reward could miss its bonus | The bonus paid on the partner message, and hold release never called it | Hold release pays the same once-only bonus |
| Browser build contracts and safety tests refused the pull request | `convertChips.mjs` and `featuredOfferOfTheDay.mjs` call `deduct_diamonds` and `add_diamonds_to_balance`. The pass law treats every `src/` module as browser code unless it is listed as a server module that only uses the client the route hands it | Both files are listed in `SERVER_CLIENT_GIVEN`, and the Earn Diamonds law requires that listing and forbids a browser client import |
