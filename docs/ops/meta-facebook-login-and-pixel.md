# Meta Facebook Login, Pixel, CAPI & Compliance Operations Guide

Last updated: December 18, 2026.

## Authoritative Verified Meta Asset Inventory

All active Smarter.Poker Meta assets live under the single **Verified** Business Portfolio owned by **SMARTER SOFTWARE INC**:

| Asset | Name | ID | Status / Notes |
| --- | --- | --- | --- |
| Business Portfolio | `Smarter Poker` (`SMARTER SOFTWARE INC`) | `30085043304518637` | **Verified** (Dec 18, 2026) |
| Website Login App | `Smarter Poker` (Consumer) | `838993589254717` | **Live**, Graph API `v25.0`, `public_profile` + `email` **Advanced access granted** |
| Lead Alerts App | `Smarter Poker Lead Alerts` | `3097921623904863` | Owned by `30085043304518637` |
| Active Ad Account | `Smarter Poker Ads` | `2138826413405736` | Connected to Dataset `1146750628163022` |
| Active Dataset / Pixel | `Smarter Poker` | `1146750628163022` | Default in `src/lib/meta/pixelId.mjs` (replaced legacy `2162276821049992` from restricted `Smarter Software` portfolio) |
| Official Facebook Page | `Smarter Poker` | `1426450423895828` | Linked as App Page & Business Primary Page |
| Verified Domain | `smarter.poker` | `1847193113179999` | Meta-tag verified via `pages/_app.js` (`4biffukm6rd9wm7ogpjnepwrimua7c`) |

## Hard Invariants (Never Regress)

1. **Keep `Require app secret` OFF in App `838993589254717` → Advanced → Security.**
   Supabase Auth (GoTrue) performs server-side Facebook token exchanges without sending `appsecret_proof`. Turning `Require app secret` ON immediately breaks Facebook Login with `API calls from the server require an appsecret_proof argument`.
2. **Never pass duplicate `email` in Supabase `signInWithOAuth` `scopes`.**
   Use `FACEBOOK_OAUTH_SCOPES` (`'public_profile'`) from `src/lib/auth/inAppBrowser.mjs`. GoTrue appends `email` automatically, producing exact `scope=email public_profile`.
3. **Never send Meta In-App Browser users into Google OAuth.**
   `detectInAppBrowser()` promotes **Continue With Facebook** above Google inside Facebook/Messenger/Instagram WebViews and guards Google clicks against Google's `403 disallowed_useragent` block.
4. **Mirror expiring Meta avatars into `avatars/${userId}/oauth-facebook.jpg`.**
   `src/lib/auth/mirrorOAuthAvatar.mjs` copies expiring `platform-lookaside.fbsbx.com` URLs into permanent Supabase Storage under the exact folder prefix cleaned up by `pages/api/auth/delete-account.js`.
   The bytes are decoded and stored as JPEG, whatever type Meta names (it sends `image/avif`). A 404 or an expired link means the player has no photo: they get their own table portrait.
   The session still carries Meta's URL and avatar fallbacks draw it, so the CSP `img-src` in `next.config.js` must keep `https://platform-lookaside.fbsbx.com` and its redirect target `https://*.fbcdn.net`.
5. **Fail closed on Meta compliance webhooks.**
   `POST /api/auth/facebook-data-deletion` and `POST /api/auth/facebook-deauthorize` verify `signed_request` via constant-time HMAC-SHA256 (`src/lib/meta/signedRequest.mjs`) using `FACEBOOK_APP_SECRET`.

## Required Vercel Production Environment Variables (`hub-vanguard`)

Never commit values to git. Configure in Vercel Production & Preview:

- `META_CAPI_TOKEN` — Conversions API system-user token generated in Events Manager for Dataset `1146750628163022` (enables authenticated, DB-idempotent `/api/meta/complete-registration`, `/api/meta/track-event`, and Stripe webhook `StartTrial`/`Purchase` CAPI).
- `META_CAPI_APP_SECRET` — Optional, normally unset. The secret of the app that issued `META_CAPI_TOKEN`; when set, each Conversions API event carries an `appsecret_proof`. Never the Login app's secret: Meta refuses an event whose proof comes from another app.
- `FACEBOOK_APP_SECRET` — App Secret for App `838993589254717` (enables signed-request verification on `/api/auth/facebook-data-deletion` and `/api/auth/facebook-deauthorize`).
- `META_LEADS_VERIFY_TOKEN`, `META_LEADS_APP_SECRET`, `META_LEADS_ACCESS_TOKEN` — Optional for `/api/webhooks/meta-leads` (`Smarter Poker Lead Alerts`, App `3097921623904863`) to ingest Facebook Lead Ads `leadgen_id` for CRM CAPI matching and send instant Resend abandoned-lead recovery emails.
- `NEXT_PUBLIC_META_PIXEL_ID` — Optional override; defaults to `1146750628163022` in `src/lib/meta/pixelId.mjs`.

## Daily Automated Canary (`meta-oauth-canary`)

- Route: `pages/api/cron/meta-oauth-canary.js` (scheduled daily at `13:23 UTC` via `scripts/openclaw-cron-dispatcher.py`, never `vercel.json`).
- Checks anonymous `FBAN/FBIOS` OAuth redirect (`client_id=838993589254717`, deduplicated `scope=email+public_profile`, zero `"App not active"` / `"Feature Unavailable"`), monitors `facebook-api-version` deprecation drift, checks homepage `fb:app_id` + domain verification tag + absence of retired pixel `2162276821049992`, and verifies `/data-deletion` HTTP 200 and that both compliance callbacks refuse an unsigned request with 400 (a 503 means `FACEBOOK_APP_SECRET` is not set, so no request from Meta can be honoured). Failures write `probe_heartbeats` and fire critical alerts to `operational_alert_events`.

## Annual Compliance Renewal Schedule

- **Annual Data Use Checkup (App `838993589254717`):** Last completed **December 18, 2026** (`Action ID: 1043771088776965`). **Next due: December 2027.**
- **Notification Email:** `support@smarter.poker` is configured under App `838993589254717` → Advanced → Security → `Update notification email`. Also keep the Business Portfolio contact email confirmed so Meta renewal notices are never missed.
- **Backup Admin Continuity:** Maintain at least two unrestricted Administrators on Business Portfolio `30085043304518637` and App `838993589254717` with 2FA enabled.
