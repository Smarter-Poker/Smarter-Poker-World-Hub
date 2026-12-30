# VIP says when it can be canceled

Dan, December 30, 2026: the VIP page must say "Cancel Anytime After The First 10 Days Of Activation"
"(and make sure that is how its coded and works for cancellations)".

The cancel route has refused a cancellation in the first ten days since #5223 (December 29), and the
card update link cannot reach Stripe's own cancel button. The checkout page, plan cards, prompts,
emails, search text and help answers still promised a plain "Cancel Anytime". They now all state the
ten days. The first renewal reminder, sent after the ten days are over, is unchanged.

The Manage page counted from the day its row was written, which a late webhook can put after the
paid month began. It now counts from the earlier of the two, as the route does.

Law: `__tests__/vip-cancel-terms-match-the-code.law.test.mjs`.
