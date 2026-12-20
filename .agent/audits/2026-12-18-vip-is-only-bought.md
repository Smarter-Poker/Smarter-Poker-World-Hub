# VIP is only ever bought (2026-12-18)

## The ruling

Dan, 2026-12-17 22:46 CT, verbatim: "$1 VIP ONLY COVERS EVERYTHING". Earlier
the same evening: "eliminate the 'verify your phone number' for one month free
vip, that doesn't exist anymore, its $1 VIP Only." and "they can still get 500
diamonds for verifying there phone number".

You can only get VIP by buying it: the $1 first month, the $10 comeback and $20
monthly Card subscription, paid Diamond terms, paid gift cards, in-app purchases
and Lifetime. No promotion, signup bonus, welcome-back offer, Reddit /start
bonus, referral, promo code, trial or giveaway may grant VIP time. No copy may
advertise free VIP. Those promotions keep their Diamonds and promo chips.
Anyone who already holds VIP keeps every second of it. Nothing in this change
shortens or revokes `vip_expires_at` or any other entitlement.

Phone verification is handled by PR #4296
(`wip/phone-verify-pays-diamonds-v4`), which pays 500 Diamonds and no VIP and
rewrites the phone-offer copy. This branch is built on top of it and does not
repeat that work.

## Every grant and advert found, and what was done

### Grants (code or database that wrote VIP for free)

| # | Where | What it did | Why it existed | Change |
|---|-------|-------------|----------------|--------|
| 1 | `src/lib/redditStart/welcomeBonus.mjs` step 7 | Gave 30 days of VIP (`is_vip`, `vip_tier 'monthly'`, `vip_expires_at +30d`) to Reddit /start signups and wrote a 0-diamond "30 Days Free VIP" row | The Reddit bonus was copied from the old "every signup gets a 30-Day VIP Card" package | Removed. The bonus is now 500 Diamonds + 25 chips. `REDDIT_START_VIP_DAYS = 0`, and the grant row records `vip_days 0` |
| 2 | `src/lib/promoCampaigns/welcomeBackOffer.mjs` step 4 (`/api/promo/accept-welcome-back`) | The 3-week welcome-back offer gave 30 days of VIP | Dan's 2026-11-23 campaign: "25 FREE CHIPS, 500 DIAMONDS AND ONE MONTH VIP" | Removed. The offer is 25 chips + 500 Diamonds. `WELCOME_BACK_VIP_DAYS = 0`, and its receipt reports no VIP. Its lazily created claim row is created `diamonds`/500, inactive |
| 3 | `src/lib/promo/promoRedemption.js` `grantVipUntil`, used by `/api/promo/redeem` (`vip_days`, `free_trial`) and `/api/promo/redeem-promo-code` (`vip_days`, `vip_trial`) | Promo codes gave VIP days | A general promo-code system, with VIP as one reward type (production code VIP30) | `grantVipUntil` was deleted. Both routes run `promoRewardGrantsVip` right after the claim. A VIP reward type gets a 410 refusal ("Promo Codes No Longer Include VIP..."), the use is given back through `fn_promo_code_release`, and the profile is not touched |
| 4 | `pages/api/promo/redeem-promo-code.js` `lifetime_commander_club_vip` | A promo code (TODDERFORLIFE) gave Lifetime VIP | A one-off Commander giveaway | Refused through the same guard |
| 5 | `pages/api/promo/admin-promo-codes.js` `VALID_REWARD_TYPES` plus the `/horses` PromoPanel default list | Operators could create `vip_days`, `free_trial` and `lifetime_commander_club_vip` codes | Same system as #3 | All three were removed from the allowlist and from the panel fallback |
| 6 | DB `public.initialize_player_profile` | Inserted every profile as a 30-day VIP. Its ON CONFLICT branch turned any non-VIP profile it touched into a 30-day VIP | "Every signup gets a 30-Day VIP Card" era | Migration 20261218045322: born with no VIP, and the ON CONFLICT branch never writes a VIP column. No app caller exists (service_role only, zero calls), so this grant was latent |
| 7 | DB `public.heal_auth_integrity` (`/api/cron/auth-integrity-audit?heal=1`) | Healed missing profiles as 30-day VIPs | Same era | Same migration: a healed profile is born with no VIP, like `handle_new_user` |
| 8 | DB `promo_codes` rows | VIP30 (`vip_days` 30, active). TODDERFORLIFE (lifetime, active, 1/1 used). `WELCOME_BACK_3WK_202611` (`vip_days` 30, active, unlimited). This last row is the welcome-back claim lock, but because it was active, **anyone could type it into /api/promo/redeem and get 30 days of VIP** | #2 and #3 | Same migration: VIP30 and TODDERFORLIFE are deactivated. The welcome-back row becomes `diamonds`/500, inactive. The offer takes its lock on `promo_code_redemptions` directly and never reads `is_active` |
| 9 | `src/contexts/AvatarContext.jsx` + `src/components/gates/NewUserWelcomeModal.jsx` | Opened the welcome popup, whose art (`public/images/welcome-popup.jpg`) shows a "30-Day VIP Card", and dispatched `vip-status-changed {vipGranted:true}` | Welcome-package era | The popup never opens. Its alt and aria text no longer name a VIP card. No non-VIP welcome art exists to swap in, and no new art was drawn. The image file still depicts a VIP card but is never shown |
| 10 | `pages/api/live/gift.js` new-account cool down | The rule was already account age (`senderAgeDays < 30`). Only the copy called it the "30-Day VIP Card window" | Written when every signup got the card | Copy now reads "during their first 30 days" / "Your Cool Down Ends In N Days". The duration, condition and protection are unchanged |

### Adverts (copy that promised free VIP and was not covered by #4296)

- Reddit `/start` (`src/lib/redditStart/document.mjs`, `style.mjs`, `public/start/boot.mjs`): the "30 Days VIP" headline, offer strip, reward tile and meta description. The page now shows two rewards (Diamonds and Chips).
- Welcome-back offer: draft copy in `welcomeBackOffer.mjs`, the `/horses` newsletter preset in `pages/admin/newsletter.js`, the lifecycle email and SMS in `src/lib/promoCampaigns/lifecycleEngine.mjs`, the Weekly Wire inactive block in `src/lib/newsletter/weeklyWireEngine.mjs`, and the `/promo/welcome-back` page ("1-Month VIP" tile and the success line).
- `src/components/seo/Day0IntentRouter.jsx`: the referral milestone read "3 Friends: +30 Days VIP", which nothing ever paid. It now reads "3 Friends: 1,500 Diamonds", which is 3 x `REFERRAL.referrer` 500.
- `src/lib/geevesKB/worldHub.js`: Geeves listed "VIP trial hours" as a prize wheel prize. `fn_trivia_prize_wheel_spin` never writes VIP, so the claim was false and has been removed.
- `src/components/trivia/TriviaResult.jsx`: "Play Again (Free VIP)" now reads "Play Again (Free For VIP)". It always meant that VIPs play free, but it read like a free-VIP offer.
- `src/components/seo/SmarterMobileStickyCta.jsx`: aria-label "Free VIP Signup Bar" is now "Free Account Signup Bar".
- Stale comments in `ensure-profile.js`, `_app.js` and `accept-welcome-back.js` / `start-signup.js` headers were updated.

### Kept on purpose (reported, not changed)

- Purchase paths, which are allowlisted by name in the law: `apply_vip_subscription_projection`, `settle_vip_lifetime_card_purchase_atomic` and `reconcile_vip_lifetime_card_reversal_atomic` (`pages/api/store/webhooks/stripe.js`); `purchase_vip_with_diamonds_atomic_v3` (`pages/api/store/purchase-vip-with-diamonds.js`); `settle_vip_gift_atomic` (`src/lib/store/vipGiftStripe.js`); `redeem_vip_gift_atomic` (`pages/api/store/vip-gifts.js`, a paid gift); `fn_iap_settle_event` (`pages/api/store/webhooks/revenuecat.js`).
- `public.fn_ca_certification_vip_grant`: the Club Arena certification fixture. It is limited to reserved `ca-customization-cert-postdeploy-*@example.invalid` accounts, lasts 1 to 180 minutes, runs as service role, and is audited in `ca_certification_vip_grants`. It is a test tool, not a player grant, and has no app caller. The law forbids naming it in app source.
- `public.activate_vip`: a legacy Stripe projection with no app caller. The law forbids naming it.
- Club Arena `server/src/services/HorseOnboarding.ts`: creates horses with Lifetime VIP. This is fleet plumbing under HORSES ARE PLAYERS section 10.5 ("the horse-specific plumbing that creates ... the fleet"). It is not a promotion to a person, and changing it is a product call about horse identity, so it was left alone and flagged for the lead.
- Status labels for members who already hold a complimentary term from before the ruling: "Free VIP Month" in Settings and Manage, and "Your Free VIP Runs Until" in the Diamond Store. These describe what the member already holds and keep it. The law allowlists these exact strings.
- `_legacy_backups/callback.js` (a not-routed backup) still contains the old "30-day VIP trial" code. Nothing serves it.

## Why it kept existing

For months "every signup gets a 30-Day VIP Card" was the product. Each new promotion copied it by writing `is_vip` / `vip_expires_at` itself: the Reddit bonus, the welcome-back offer, promo codes, the profile seed and heal functions. Funnel copy across SEO bars, emails and SMS kept advertising it. Nothing said who may write VIP. When phone verification stopped paying the month on 2026-12-14 and 2026-12-17, the other grants were still live, and one of them (`WELCOME_BACK_3WK_202611`) was an unlimited public promo code.

## What stops it returning

`__tests__/vip-is-only-ever-bought.law.test.mjs` is registered in `__tests__/_test-guards-exist.test.mjs`, so CHECK 8 runs it on every PR. It enforces six things:

1. No file in `pages/` or `src/` writes `is_vip`, `vip_tier` or `vip_expires_at` onto `profiles` except with the non-VIP birth values (`false`, `null`). It catches inline payloads and `obj.key = ...` assignments to a written object. A self-check proves the scanner still sees the shapes that shipped.
2. Every database function that grants VIP may be named only by its purchase file. Admin and fixture functions may not be named at all.
3. Promo codes: `grantVipUntil` cannot return. Both redeem routes refuse VIP reward types before paying anything, and the admin allowlist and the `/horses` form offer no VIP type.
4. Reddit /start and welcome-back: VIP days are 0, and the copy and drafts carry no VIP. The 30-Day VIP Card popup never opens, and the gift cool down stays an account-age window.
5. No code-level string in pages, src, /start or the Jarvis knowledge base matches free-VIP phrasing ("free VIP", "VIP trial", "30 days VIP", "1-month free VIP", "30-Day VIP Card", "Days VIP"). Comments may quote history.
6. Migration 20261218045322 keeps its assertions.

Measured against `origin/main` (279db388): 7 of 9 law tests fail, with 179 free-VIP copy lines and 12 profile VIP writes. Against #4296's head (448dc148), the base of this branch: 7 of 9 fail, with 33 copy lines and 10 profile writes. On this branch all 9 pass.

The database migration asserts that no active promo code carries a VIP reward type, that neither function grants VIP, and that every profile's VIP state is byte-identical before and after (`REPEATABLE READ` fingerprint). It also refuses to run if either function body changed since it was read (md5 pre-flight).

## Migration to install (lead)

`supabase/migrations/20261218045322_vip_is_only_ever_bought_signup_and_heal_grant_no_vip_vip_pro.sql`

It is one transaction: two `CREATE OR REPLACE FUNCTION` statements plus DML on three `promo_codes` rows. It was not installed by this branch. It was syntax- and behaviour-checked on a scratch PostgreSQL 16 with stub tables (pre-flight md5 block removed for that run only). Results: promo rows were retired, `initialize_player_profile` created a non-VIP profile and left an existing non-VIP profile non-VIP, `heal_auth_integrity` healed a non-VIP profile, and an existing 5-day VIP was unchanged.

Install it outside the :50-:03 UTC window and the 23:45-04:15 Central freeze.
