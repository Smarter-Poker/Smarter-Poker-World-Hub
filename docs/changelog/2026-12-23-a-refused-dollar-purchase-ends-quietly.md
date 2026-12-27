# A refused $1 purchase ends quietly

A player whose card had already had a $1 month was refused, refunded and canceled, as intended. Stripe sent four events for that purchase in the same second. One handler canceled the subscription; the other three were told "No such subscription" and failed. The player then opened a second checkout, which took over the claim, and every later Stripe retry failed as "conflicts with its claimed Checkout Session".

- A cancel that Stripe refuses as missing now counts as done, but only when a fresh read shows that exact subscription canceled.
- A canceled subscription whose full refund is proved is finished, even when a newer checkout holds the claim. The newer claim is not touched. Without that proof it still fails loudly.

Tests: `__tests__/marketplace-phase-7-webhook-execution.test.mjs`.
