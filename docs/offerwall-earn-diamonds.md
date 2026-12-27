# Offerwall Earn Diamonds

Partner walls live on the existing Smarter Rewards page, Earn Diamonds tab (`/hub/smarter-rewards`). A wall is shown only when every env var for that provider is set. Nothing credits until the matching postback secret is configured.

Diamond rule used here: 1 diamond = $0.01 USD. The player receives `OFFERWALL_USER_SHARE` of the publisher payout (default 1), floored. $1.00 received is 100 diamonds. When a postback includes publisher USD, diamonds are computed from that USD amount at 100 diamonds per dollar. A provider currency amount is used only when USD is absent, and only matches that rule when the provider dashboard is set to 100 Diamonds per USD. If both amounts are present and disagree, the USD amount is credited and the ledger records `currency_usd_mismatch`. Offerwall credits have no daily limit unless `OFFERWALL_DAILY_DIAMOND_CAP` is set, and do not consume the catalog activity cap of 110 / 150. The terms page is unchanged. Diamonds have no cash value.

The signed-in player's Supabase user id is the stable offerwall user id. It is not an email address or username.

## Payout safety

- Every verified, non-test partner message is stored in `offerwall_postback_inbox` before it is settled. If settling fails, the partner still gets the failure and retries, and the stored message settles when that player's feed loads or another message for them arrives (`src/lib/offerwall/postbackInbox.mjs`). A reversal waits for an unsettled credit from the same partner.
- A partner reward of 5,000 Diamonds or more is written as `held` and credited 7 days later (`holdPolicy.mjs`, `payoutHold.mjs`, `fn_offerwall_release_due_holds`). The release happens on the player's feed load or in the daily Micro Task sync. A reversal in that time cancels it and takes nothing. An offer the player opened before `offerwall_hold_policy.holds_began_at` credits at once.
- `/api/offerwall/launch` does not open a one-time task that a linked account of the same person was already paid for (`samePerson.mjs`). It never refuses a payout the partner sent.
- A task is judged by distinct players who had time to finish: 7 days with steps, 24 hours without. Five such players and no payout keeps it out of Featured; ten hides it (`engine/learn.mjs`).
- Poker rooms, casinos, sportsbooks and sweepstakes casinos are never listed (`competitors.mjs`).

## Freshness

- The full sync runs at 4 AM Chicago. A light refresh runs at 01:07, 05:07, 13:07, 17:07 and 21:07 UTC through the same route and updates what is listed, its price and its steps (`engine/refresh.mjs`).
- `/api/offerwall/launch` and `/start` answer 410 `task_ended` when the partner no longer lists a task, and 403 `not_in_your_country` when it states other countries (`taskStanding.mjs`). A stated country list with an unknown player country is closed. Device mismatches answer 403 `not_on_your_device`. In store-safe mode, unknown country or device answers 403 `targeting_unknown`.
- `/api/offerwall/art?id=` serves the app picture stored in `micro_task_offers.app_image` from our own address (`appArt.mjs`).

## Survey screen-out

Survey entries show `SCREENOUT_DISCLOSURE` from `src/lib/offerwall/screenout.mjs`: `You may not qualify. When the partner reports a screen-out, you get 50% of the listed Diamonds, up to 500 a day.` It is not a guarantee: a partner that sends no screen-out callback pays nothing for one.

When a live postback reports screen-out, disqualification, or terminate, `fn_offerwall_settle` records ledger status and activity event `screened_out`, once per provider transaction id. House consolation is 50% of the listed Diamonds, floored. If the listed amount is missing, consolation is 0. A provider screen-out payout is added only when the provider actually paid. House consolation stops at 500 Diamonds per player per Chicago day; the partner-paid part does not. Both count inside `OFFERWALL_DAILY_DIAMOND_CAP` when it is set. Diamonds have no cash value.

Offerwall.GG documents postback status `credited` or `reversed` only. Placement currency name, including `GGs` on placement 10149, is a dashboard setting. Native lists in this app say Diamonds.

In-app navigation is described in [docs/offerwall-in-app-policy.md](offerwall-in-app-policy.md). Earn Diamonds shows a curated Top list ranked across providers. Hosted iframes stay off until a provider can filter categories server-side. Offers that require a purchase, deposit, wager, credit card, loan, insurance quote, or paid trial stay out of the curated list. External navigation is allowed only to the app stores.

The optional Suggested For You profile is stored in `offerwall_player_profile`. Authenticated players can read only their own row. The service role can read and save a profile. It cannot delete profile rows.

Survey matching is a separate opt-in on `earn_diamonds_consent.survey_match_opt_in`. Without it, partner adapters receive no Player Survey attributes. CPX may receive gender (`m`/`f` only), country, and zip. BitLabs may receive gender and zip when `BITLABS_S2S_TOKEN` is set. Birth-year ranges are never turned into a birthday. AdMantum, including Ipsos iSay install offers, documents no demographic pre-qualification fields.

`earn_diamonds_consent` revokes PUBLIC, anon, authenticated, and service_role, then grants authenticated SELECT and service_role SELECT, INSERT, UPDATE, DELETE. Account close deletes the row through the service role. The first draft granted ALL to service_role and left service_role out of the revoke, which the explicit table-access check refuses. The law test pins the revoke and the four service-role operations.

The Terms page copy is JSX text, so the Title Case gate reads every word in it. A bare `/diamonds-terms` path was cased as words, `Account Id` was not the acronym `ID`, and the brand spelling `iSay` starts with a lowercase letter. The page now links the Diamonds Terms page, writes Account ID, and names Ipsos Install Offers. The law test pins those three.

Diamonds terms (`/diamonds-terms`) must be accepted before the first partner offer. The Player Survey reward stays 1,000 Diamonds.

## Ratings and times

A star rating is the average of `micro_task_player_ratings`, and only a player who opened or finished the task can add one. With none, the feed sends `rating: null`, `ratingCount: 0` and `playerRatingsCount: 0`, and no screen shows stars. After a credit the player can also send a thumbs up or thumbs down, stored as 5 or 1. Eight votes with half or more thumbs down hide the offer. A partner's own score is used only by the quality gate.

`estimatedMinutes` is the measured median once five completions have a time, otherwise the partner's number, or `null`. A partner figure is labeled `Partner:`. Screens show no time for `null`, and it sorts last by time. Success rate follows the same rule: measured after ten starts, otherwise the partner figure labeled `Partner:`. The default list order is the first-party quality score: credit rate, credit speed, missing-credit rate and drop-off. Highest Pay still sorts by advertised Diamonds. Each offer records view, click, start and credit. When the same store listing is on two networks, the feed keeps the copy that pays more and credits more reliably, and only when identity is a store id, campaign id or destination.

## Progress, alerts and streak

A started task shows its reachable milestones, Diamonds already credited, and time left only when the partner published a day window. High-pay alerts stay off until the player turns on High Pay Task Alerts. The streak pays 5 Diamonds from day 2 of consecutive verified credits (cap 5 a day, 35 in seven days), plus the existing 50 at 3 days and 150 at 7 days. Amounts and caps live in `src/lib/offerwall/streakBonus.mjs`.

## Postback URLs

| Provider | Postback URL |
| --- | --- |
| BitLabs | `https://smarter.poker/api/offerwall/bitlabs?uid=[%USER:UID%]&tx=[%TX%]&val=[%VALUE:CURRENCY%]&raw=[%VALUE:USD%]&type=[%ACTIVITY:TYPE%]&ref=[%REF%]` |
| ayeT-Studios | `https://smarter.poker/api/offerwall/ayet?transaction_id={transaction_id}&external_identifier={external_identifier}&currency_amount={currency_amount}&payout_usd={payout_usd}&is_chargeback={is_chargeback}` |
| CPX Research | `https://smarter.poker/api/offerwall/cpx?status={status}&trans_id={trans_id}&user_id={user_id}&amount_local={amount_local}&amount_usd={amount_usd}&hash={secure_hash}` (hash `md5(trans_id-CPX_SECURE_HASH)` and sender `157.90.97.92` or `2a01:4f8:d0a:30ff::2`; `status=2` reverses) |
| TheoremReach | `https://smarter.poker/api/offerwall/theoremreach?user_id={user_id}&tx_id={tx_id}&reward={reward}&currency={currency}&reversal={reversal}&debug={debug}` |
| AdGem | `https://smarter.poker/api/offerwall/adgem` |
| Lootably | `https://smarter.poker/api/offerwall/lootably?userID={userID}&transactionID={transactionID}&ip={ip}&revenue={revenue}&currencyReward={currencyReward}&status={status}&hash={hash}` |
| Offerwall.GG | `https://smarter.poker/api/offerwall/offerwallgg?user={userId}&tx={transactionId}&amount={currencyAmount}&status={status}&test={test}&sig={signature}&offerId={offerId}&goalId={goalId}` |
| Torox | `https://smarter.poker/api/offerwall/torox?id={id}&oid={oid}&amount={amount}&user_id={user_id}&payout={payout}&sig={sig}` |
| AdGate Media | `https://smarter.poker/api/offerwall/adgate?conversion_id={conversion_id}&user_id={s1}&point_value={points}&usd_value={payout}&state={state}` |
| RevU | `https://smarter.poker/api/offerwall/revu?uid=$uid$&actionid=$actionid$&status=$status$&currency=$currency$&rate=$rate$&currencytype=$currencytype$` |
| Monlix | `https://smarter.poker/api/offerwall/monlix?user_id={user_id}&transaction_id={transaction_id}&payout={payout}&virtual_currency_reward={virtual_currency_reward}&status={status}&secret={secretKey}` |
| inBrain.ai | `https://smarter.poker/api/offerwall/inbrain` |
| TimeWall | `https://smarter.poker/api/offerwall/timewall?userID={userID}&transactionID={transactionID}&revenue={revenue}&currencyAmount={currencyAmount}&hash={hash}&type={type}` |
| Prime (surveys and games) | `https://smarter.poker/api/offerwall/primesurveys?user={user}&tx_id={tx_id}&type={type}&reward={reward}&payout={payout}&task_id={task_id}` (survey dashboard has no `{status}` or `{task_uuid}`; empty status uses `{type}`: 1 and 3 credit, 2 screen-out, 4 reversal. `{task_uuid}` is still accepted. When `PRIME_SURVEYS_POSTBACK_SECRET` is unset, only `168.119.57.82`, `49.12.33.196` and `49.13.14.251` may call. Set the dashboard to 100 Diamonds per dollar) |
| RevBoost | `https://smarter.poker/api/offerwall/revboost?uid={uid}&campaign={campaign}&order={order}&event={event}&payout={payout}&s1={s1}&s2={s2}&s3={s3}` (GET from `3.210.230.219` only; idempotent on `order`+`event`; stays off until `REVBOOST_ENABLED=1`) |
| TapResearch | `https://smarter.poker/api/offerwall/tapresearch` |
| RapidoReach | `https://smarter.poker/api/offerwall/rapidoreach` |
| RewardTym | `https://smarter.poker/api/offerwall/rewardtym` |
| AdMantum | `https://smarter.poker/api/offerwall/admantum?offer_id={of_id}&user_id={uid}&amount={virtual_currency}&payout={payout}&transaction_id={transaction_id}&status={status}&hash={hash}` |
| OGAds | `https://smarter.poker/api/offerwall/ogads?user_id={aff_sub4}&payout={payout}&offer_id={offer_id}&offer_name={offer_name}&ip={session_ip}&datetime={datetime}&ts={ts}&aff_id={aff_id}&source={source}&ran={ran}` |

Enable reversal callbacks in each dashboard. AdGem must use postbacks v3 (signed POST).

## Environment variables

Shared:

- `OFFERWALL_USER_SHARE` default `1`
- `OFFERWALL_DAILY_DIAMOND_CAP` no limit when unset
- `OFFERWALL_SCREENOUT_CONSOLATION_DAILY_CAP` default `500`
- `OFFERWALL_<PROVIDER>_USER_SHARE` optional per-provider override

Providers:

- BitLabs: `BITLABS_API_TOKEN`, `BITLABS_APP_SECRET`. Surveys are asked for per player. BitLabs must allow server calls, `client_ip` and `client_useragent` for the account
- ayeT-Studios: `AYET_ADSLOT_ID`, `AYET_API_KEY`
- CPX Research: `CPX_APP_ID`, `CPX_SECURE_HASH`. Surveys are asked for per player and never stored in the shared catalog
- TheoremReach: `THEOREMREACH_API_KEY`, `THEOREMREACH_SECRET`
- AdGem: `ADGEM_APP_ID`, `ADGEM_POSTBACK_KEY`, optional `ADGEM_POSTBACK_IPS`
- Lootably: `LOOTABLY_PLACEMENT_ID`, `LOOTABLY_POSTBACK_SECRET`
- Offerwall.GG: `OFFERWALLGG_PUBLIC_KEY`, `OFFERWALLGG_SECRET_KEY`, `OFFERWALLGG_PLACEMENT_ID`
- Torox: `TOROX_PLACEMENT_ID`, `TOROX_APP_TOKEN`
- AdGate Media: `ADGATE_WALL_CODE`, optional `ADGATE_POSTBACK_IPS`
- RevU: `REVU_WALL_ID`, `REVU_POSTBACK_IPS`
- Monlix: `MONLIX_APP_KEY`, `MONLIX_APP_ZONE_ID`, `MONLIX_SECRET_KEY`
- inBrain.ai: `INBRAIN_WALL_URL` (include `{userId}`), `INBRAIN_CALLBACK_SECRET`
- TimeWall: `TIMEWALL_WALL_URL` (include `{userId}`), `TIMEWALL_SECRET`, optional `TIMEWALL_POSTBACK_IPS`
- Prime: `PRIME_SURVEYS_APP_KEY`. Optional `PRIME_SURVEYS_API_TOKEN` for the per-player Surveys API; without it the iframe wall `https://monetize.primeearn.com/?app=&uuid=` is used. Optional `PRIME_SURVEYS_POSTBACK_SECRET`; without it the published Prime IPs authenticate the postback.
- TapResearch: `TAPRESEARCH_API_TOKEN`, `TAPRESEARCH_SECRET`, `TAPRESEARCH_WALL_URL` (the dashboard hosted link; `{userId}` is replaced, or `uid` is added)
- RapidoReach: `RAPIDOREACH_APP_ID`, `RAPIDOREACH_APP_KEY`, `RAPIDOREACH_SECRET`. Surveys are asked for per player and never stored, and only while `RAPIDOREACH_ENABLED` is `1`, `true`, `yes`, or `on`. The hosted wall is never shown. The postback stays active while the three keys are set.
- RewardTym: `REWARDTYM_PARTNER_ID`, `REWARDTYM_WEBHOOK_SECRET`
- AdMantum: `ADMANTUM_APP_ID`, `ADMANTUM_SECRET_KEY`
- OGAds: `OGADS_API_KEY`, `OGADS_AFFILIATE_ID`, `OGADS_API_ENDPOINT`. Optional `OGADS_POSTBACK_IPS` (comma-separated) and `OGADS_POSTBACK_SECRET`. The signed player subid is the primary check.

TapResearch sends a GET with `api_token`, `cpid`, `tid`, `uid`, `payout_amount`, `payout_currency`, `payout_type`, `revenue`, and a trailing `sig`. `sig` is HMAC-MD5 of the percent-decoded query string before `sig`, keyed with `TAPRESEARCH_SECRET`. Credit uses `cpid`, and `revenue` is publisher USD.

RapidoReach sends a GET with `transactionId`, `endUserId`, `status`, `currencyAmt`, `amt`, `offerHash`, `txnHash`, and `test`. `offerHash` is lowercase MD5 of `transactionId + RAPIDOREACH_APP_KEY`. `txnHash` is lowercase MD5 of `transactionId + RAPIDOREACH_SECRET`. The compare ignores hex case. Those hashes cover only the transaction id, so the callback must also come from `62.171.147.161`, `161.97.78.55`, `173.212.227.149`, `75.119.139.250`, `75.119.139.251`, or `89.250.70.73`. The client IP is Vercel's `x-vercel-forwarded-for` or `x-real-ip`, otherwise the rightmost `x-forwarded-for` hop. Status `C` or `credit` credits, `R` or `reversal` reverses, and `F` or `P` records a screenout. Any other status is recorded and does not credit. `test=1` or a `TEST-` transaction id does not credit and still returns 200 after processing. A duplicate `transactionId` returns 200 without a second credit. The wall is `https://www.rapidoreach.com/ofw/?userId=` plus the URL-encoded UID `internalUserId-appId-checksum`, where the checksum is the lowercase MD5 of `internalUserId-appId-appKey` and is computed on the server. The wall UID uses a hyphen-free user id because RapidoReach splits the UID on hyphens. The callback accepts that hyphen-free id or the full UID and restores the account UUID.

RewardTym sends a POST JSON body, and the same fields are accepted as GET query params: `event_name`, `user_id`, `lt_campaign_id`, `campaign_name`, `lt_milestone_id`, `level_number`, `total_levels`, `level_status`, `is_campaign_completed`, `status`, `reason_code`, `payout_amount`, `currency_name`, `payout_usd`, `publisher_payout_usd`, `conversion_id`, `country`, `device`, `click_id`, `ip`, `timestamp`, and `signature`. `signature` is HMAC-SHA256 hex of the JSON object of every other field, with keys sorted alphabetically and null fields omitted, keyed with `REWARDTYM_WEBHOOK_SECRET`. The hex compare ignores case. Credit only `status=approved`, using `publisher_payout_usd`. `status=reversed` reverses the earlier credit. `conversion_id` is the idempotency key. `pending` and `rejected` are recorded and do not credit. A `payout_amount` that disagrees with `publisher_payout_usd` is flagged `currency_usd_mismatch`. The wall is `https://rewardtym.online/offerwall?partnerid=...&userid=...` and the card stays hidden until both env vars are set.

AdMantum sends a POST. The same fields are accepted from the body or the query: `user_id`, `amount`, `payout`, `transaction_id`, `status`, `offer_id`, and `hash`. `hash` is MD5 of `user_id + offer_id + amount + ADMANTUM_SECRET_KEY` with no separators. The hex compare ignores case. Status `1` credits `payout` at 100 diamonds per dollar, or `amount` when `payout` is missing. Status `0` reverses the earlier credit for that user and offer. The reversal has its own `transaction_id`, and a repeated `transaction_id` does not pay or debit twice. The response body is `OK`. The wall is `https://www.admantum.com/offers?appid=...&uid=...` and the card stays hidden until both env vars are set.

OGAds has no hosted wall. The Earn Diamonds tab loads offers from `OGADS_API_ENDPOINT` on the server with `Authorization: Bearer` and the API key. The request sends the player's IP, user agent, `site=smarter.poker`, language, and `aff_sub4=<uid>.<hmac>`. The hmac is the first 16 hex characters of HMAC-SHA256 of the user id, keyed from the API key. `ctype` is left unset. The list shows each returned offer that pays more than $0: name, description, payout times 100 Diamonds, and icon. OGAds sends `payout` as a decimal string. A `$` prefix or a nested amount is accepted. An offer whose payout is missing, unreadable, or `0.00` is hidden, because it cannot credit Diamonds. A click opens a store URL through `/api/offerwall/out`. Every other offer link opens in the in-app frame. The postback is a GET. The hmac in `user_id` is the primary check, and `aff_id` must be `50752`. When `OGADS_POSTBACK_IPS` is set, the call must also come from one of those comma-separated addresses, unless it carries `secret` equal to `OGADS_POSTBACK_SECRET`. OGAds does not publish postback IPs, so none are hardcoded. A call that fails the allowlist is held as `pending` once per player and offer, raises `OfferwallConversionHeld`, and never credits. The credit uses payout at 100 Diamonds per dollar, the daily cap applies, and the idempotency key is `(offer_id, uid, ran)`, or `ts` when `ran` is empty. The response body is `1`.

Offerwall.GG accepts GET and POST. The placement URL uses `user`, `tx`, `amount`, `status`, `test`, and `sig`. The full names `userId`, `transactionId`, `currencyAmount`, `payoutUsd`, and `signature` are accepted too. `sig` is HMAC-SHA256 of `userId:transactionId:currencyAmount`, keyed with `OFFERWALLGG_SECRET_KEY`, compared in constant time and without regard to hex case. `amount` is already Diamonds. Fractional amounts are floored, and the daily cap still applies. Status `credited` credits. Status `reversed` debits, and the amount arrives negative. `test=1` returns `OK` and does not credit. A repeated `(transactionId, status)` does not pay or debit twice. The wall is `https://offerwall.gg/wall/{publicKey}?userId=...`. The card stays hidden until `OFFERWALLGG_PUBLIC_KEY`, `OFFERWALLGG_SECRET_KEY`, and `OFFERWALLGG_PLACEMENT_ID` are set. Domain verification is the meta tag in the document head and `public/offerwall.txt`. `/offerwall.txt` is on the geo allow list, and `www` redirects to the apex with the same path.

## Not integrated

- Pollfish: publisher signup now lands on BitLabs.
- Adscend Media: developer portal refused the public docs request, so the postback signature was not verified.
- Notik: public pages describe an iframe and postbacks, but the parameter and signature contract is not published.
- adjoe Playtime, Mistplay, Google AdMob, Meta Audience Network, AppLovin, Unity Ads, ironSource: mobile SDK products, not a website wall with a documented web postback.
- DT Offer Wall: documented web mode is an in-app browser mode and requires a store listing.
- Unity Tapjoy web offerwall: public docs were not confirmed for this web credit path.
- Kiwiwall, Wannads, Revlum, OfferDaddy, Appreciate, Mode Earn, BitcoTasks: public web postback docs were missing or the sites did not load.
- GemiAd: `GEMIAD_API_KEY`, `GEMIAD_SECRET_KEY`, `GEMIAD_PLACEMENT_ID_API`, `GEMIAD_ENABLED`. Feed `GET https://api.gemiwall.com/api/offers/static?placementId=&apiKey=`. Postback `/api/offerwall/gemiad`.
- MyLead stays off while `MYLEAD_ENABLED=0`.
- CPX Research stays off until `CPX_ENABLED=1`.
- Torox stays off until `TOROX_ENABLED=1`. Campaigns API plus signed click redirect. When it is on, Torox offers stock `micro_task_offers` and `micro_task_providers`, then pass the same screening, cross-account matching and publication rules as every other catalog partner. An unreviewed Torox offer stays unpublished.
- Prime Surveys stays off until `PRIMESURVEYS_ENABLED=1`. Needs `PRIME_SURVEYS_APP_KEY`. `PRIME_SURVEYS_API_TOKEN` is optional.
- RevBoost / Bradium stays off until `BRADIUM_ENABLED=1`. Wall only: `BRADIUM_WALL_ID`, `BRADIUM_WHSEC`, `BRADIUM_PUBLISHER_ID`. Postback `/api/offerwall/bradium`.
- RevBoost ClickGo postback stays off until `REVBOOST_ENABLED=1`. Postback `/api/offerwall/revboost`.
- PerkOX stays off until `PERKOX_ENABLED=1`. Mobile SDK only; nothing in the feed shows it while the flag is off. `PERKOX_API_TOKEN`, `PERKOX_APP_ID`, `PERKOX_POSTBACK_SECRET`. Postback `/api/offerwall/perkox`.

Signup for publisher accounts needs the `support@smarter.poker` mailbox. That mailbox was not available in this environment, so no provider account was created and no keys were invented.
