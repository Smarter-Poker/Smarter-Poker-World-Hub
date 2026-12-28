# Earn Diamonds Never Opens On The Survey Alone (2026-12-28)

Issue 4966. The phone check failed on December 27 and 28: "the page lists the player survey and no other task".

**What a player saw.** The Easy key was lit and held one card, our own survey. The reviewed partner tasks (17 on Android) were under the next key and nothing said so. The feed had sent them.

**Cause.** Easy was lit whenever the feed weighed effort, and Easy always holds our survey. Since #4867 (December 26) only human-reviewed partner tasks are listed, and none of them is weighed as easy: medium or long, on both phones.

**Now.** Both lists (Poker Arena's Micro Tasks, Club Arena #14892, and Earn Diamonds here) open on Easy only when it holds a partner task this device can do, and otherwise on Highest Pay with the survey first. The "Next Task" key after a payment follows the same rule; it had found nothing for the same reason.

**The check** still fails whenever no partner card is on the page. It now says whether the feed held none or the page hid them, because the first issue text left that open.

Pinned by `the list never opens on Easy when it holds nothing but our own survey` in `__tests__/the-earn-list-is-one-row-of-keys.law.test.mjs` and by `__tests__/promotions-phone-check-changes-nothing.law.test.mjs`.
