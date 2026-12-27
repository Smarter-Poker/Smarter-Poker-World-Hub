# The VIP wall prints the price a player without VIP pays

The wall went live on 2026-12-24 at 18:14 UTC reading `feature_pricing.diamond_cost`, the member's price past the allowance. It showed a rabbit hunt and a time bank at 5 diamonds and "30 Free, Then 1" for throwables. The server had charged 10, 15 and "10 free, then 2" since 16:40 UTC.

**Why:** the wall and the non-member prices were built at the same time. The wall's test used a price row with one column, so it could not tell the two prices apart.

**Now:** the wall and the member's savings read `diamond_cost_without_vip` and `monthly_free_without_vip`, the columns `fn_feature_price` charges from. A test uses production's own rows, and `scripts/check-reward-catalog-drift.mjs`, a required check, compares the printed copy with production on every pull request.

The VIP pack bonus is live since the same day, so its row is shown.
