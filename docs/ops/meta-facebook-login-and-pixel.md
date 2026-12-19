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
4. **Mirror expiring Meta avatars into `avatars/${userId}/oauth-facebook.<ext>`.**
   `src/lib/auth/mirrorOAuthAvatar.mjs` copies expiring `platform-lookaside.fbsbx.com` URLs into permanent Supabase Storage under the exact folder prefix cleaned up by `pages/api/auth/delete-account.js`.
5. **Fail closed on Meta compliance webhooks.**
   `POST /api/auth/facebook-data-deletion` and `POST /api/auth/facebook-deauthorize` verify `signed_request` via constant-time HMAC-SHA256 (`src/lib/meta/signedRequest.mjs`) using `FACEBOOK_APP_SECRET`.

## Required Vercel Production Environment Variables (`hub-vanguard`)

Never commit values to git. Configure in Vercel Production & Preview:

- `META_CAPI_TOKEN` — Conversions API system-user token generated in Events Manager for Dataset `1146750628163022` (enables `/api/meta/complete-registration` and `/api/meta/track-event`).
- `FACEBOOK_APP_SECRET` — App Secret for App `838993589254717` (enables signed-request verification on `/api/auth/facebook-data-deletion` and `/api/auth/facebook-deauthorize`).
- `NEXT_PUBLIC_META_PIXEL_ID` — Optional override; defaults to `1146750628163022` in `src/lib/meta/pixelId.mjs`.

## Annual Compliance Renewal Schedule

- **Annual Data Use Checkup (App `838993589254717`):** Last completed **December 18, 2026** (`Action ID: 1043771088776965`). **Next due: December 2027.**
- **Notification Email:** `support@smarter.poker` is configured under App `838993589254717` → Advanced → Security → `Update notification email`. Also keep the Business Portfolio contact email confirmed so Meta renewal notices are never missed.
- **Backup Admin Continuity:** Maintain at least two unrestricted Administrators on Business Portfolio `30085043304518637` and App `838993589254717` with 2FA enabled.
