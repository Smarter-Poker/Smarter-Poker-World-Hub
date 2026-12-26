# Promotions Are True, In The Day, And Reach Who Is Due

| Fault | Why | Fix | Guard |
| --- | --- | --- | --- |
| No ticket expiry warning could ever be sent | The sweep looked for tickets marked `active`; the table only allows `issued`, `redeemed`, `cancelled`, and read errors were ignored | `issued`, and a failed read is reported | `kings-club-ad-offer-autopayout.law` |
| A broadcast could email muted players | A failed read of their preferences was swallowed | It stops the broadcast | `every-promo-sender-passes-the-gate.law` |
| "You have not played a hand yet" reached 44 players in a week who had played | Written when chips were paid a day after signup; they are now paid at signup | The email and text say only that the chips were added | `welcome-back.test` |
| "Finish Setting Up Your Page" rang phones at 3:30 AM | It wrote its own bell row, which the database also sends to the phone; the law looked only for texts and emails | 17:30 UTC, through the gate; the law now names every file that writes a bell row | `every-promo-sender-passes-the-gate.law` |
| New players were about to be shut out of the KINGS CLUB invite emails | Finished offers kept places in the 50 a run (37 of 38 on December 25) | Only offers with something left to send take a place | `world-hub-phase24...law` |
| A text that timed out was sent again | A timeout was treated as "not sent" | Only a refusal by Twilio itself is tried again | `world-hub-phase24...law`, `wave4...law` |
| More than two promotional texts a month were possible | The chip notices counted only their own, and `news` texts were not recorded | Every text is recorded, and both senders ask one count | `one-promotional-message-a-day.law`, `low-chips-notice.test` |
| Promo codes answered success and gave nothing | Reward types nobody pays fell through to "applied" | One list of paid types (`PAID_PROMO_REWARD_TYPES`); others are refused at sign-up, refused at redemption with the use given back, and cannot be created | `promo-code-cap-and-vip-date...test` |
| A self-excluded player could be sent a promotion | Only the chip notices read `responsible_gaming_limits` | The gate and the broadcast read it too, and stop when it cannot be read | `every-promo-sender-passes-the-gate.law` |
| Settings paid a code of 500 Diamonds or more without a verified phone | Only the sign-up route asked | One rule in `promoRedemption.js`, asked by both | `promo-code-cap-and-vip-date...test` |

**Database work left**

1. World Hub, `supabase/migrations/20261225164550_day_one_notice_and_one_promo_message_a_day.sql`:
   - `public.fn_promo_told_today(uuid, uuid)`: leave out rows that do not take the day, `AND x.stage NOT IN ('welcome_back_chips', 'ad_offer_paid', 'ad_offer_verify', 'ad_offer_expiring', 'ticket_ready')`. Until then a recorded `news` text also uses the player's one message that day.
   - `public.fn_low_chips_claim(uuid, text, uuid)`: answer whether a text may go, under its lock, from the same count: `(SELECT count(*) FROM public.low_chip_notices x WHERE x.user_id = p_user AND x.channels ->> 'sms' = 'sent' AND x.created_at > now() - interval '30 days') < 2`. Until then the count is read just before the claim, so two jobs at the same instant could each send one.
2. Club Arena, `smarter_private.notify_unverified_referrals_batch(integer, uuid)`, called at :37 every hour by the pg_cron job `ca-referral-unverified-phone-notice-hourly`: it rang a phone at 3:37 AM on December 25. The newest definition is `supabase/migrations/20261224224733_a_referral_notice_never_stops_a_payout.sql`; confirm that against the live body. Add to the outer `WHERE` of the loop, around the two existing cases: `extract(hour FROM now() AT TIME ZONE 'America/Chicago') BETWEEN 9 AND 19`. Nothing is written for a player who waits, so the first run after 9 finds them. It must install from Club Arena's main.

Deploy: `bash scripts/deploy-openclaw.sh` moves the page nudge. Until then the gate holds it at 3:30 AM and nobody is told.
