# Critical alerts go to the owner's Messenger, not to a phone

2026-12-24. The morning summary said "2 texts did not reach the phone". Dan: "it shouldn't text me, it should get messaged to my messenger on smarter.poker (kingfish)".

## What happened

All four undelivered texts of December 22 to 24 were critical pages to the owner's own alert phone (pages 313, 458, 475 and 763; each receipt is within a second of its page). The carrier has refused that number since November 6 (30005). `sendSms` checked the carrier-refused list only when a caller named a number, so the owner default skipped it on purpose, and the page was recorded as texted because Twilio had accepted it.

## The fix

`critical-pager` sends each page to KingFish from the SmarterPoker account with `fn_send_message_once`, which commits the message, the notification and the phone push together or raises. The request id comes from the page id, so a retry is replayed and never sent twice. Email is unchanged. Tournament pages still go to the alert-fixing chat only.

`sendSms` has no default number any more: a call without one sends nothing, and every number is checked against the refused list. `sp_critical_pages.sms_at` keeps its name and now records the message. A closed Twilio account no longer costs the owner a page; it is still reported, because players get texts from it.

## Proof

`__tests__/critical-alerts-reach-the-owner-in-messenger.law.test.mjs`, and the pager can no longer import a way to text (`__tests__/sms-carrier-refused-numbers.test.mjs`). The two database calls were run on production in a transaction that was rolled back: sent, replayed on the second call, push row pending.
