# A Paid Notice Names No Partner Prize

**What a player saw (January 2, 2027).** "You Got Paid: eBay $500 Gift Card Paid You 111 Diamonds."

**Why.** The notice began with the partner's own title for the task, and the title was the prize the partner advertises.
We never see whether a partner hands over its prize. The 111 Diamonds were for step 1 ("Landing on Level 1").

**Fix.** The paid notice no longer receives or looks up the task's name. It says
"You Received 111 Diamonds For Completing A Micro Task Step." for every task and every provider, held rewards included.
Reminders, the new-task alert and Send To My Phone keep a plain name ("OneShot Pool"), but a title or step that
promises a prize (gift card, voucher, cash, a money amount) is replaced with "Your Micro Task".

**Kept true by** `__tests__/offerwall-guidance-routes.test.mjs` and
`__tests__/micro-task-proof-phone-and-reminders.law.test.mjs`.

**The same words in the player's own list.** Completed, In Progress and On Hold drew the partner's title beside the
Diamonds, so "eBay $500 Gift Card" would have stood there as something we paid. Those lists say "Micro Task" for a
title that promises a prize. Plain names are unchanged.
