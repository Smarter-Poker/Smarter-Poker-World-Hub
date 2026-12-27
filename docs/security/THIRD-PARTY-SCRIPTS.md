# Third-Party Scripts And Styles On smarter.poker

Inventory of every outside script, stylesheet and font the site loads, taken on
2026-12-11 (front door security lane) from `pages/`, `pages/_document.js`,
`pages/_app.js`, `next.config.js` (the Content Security Policy), `src/`, the
Club Arena and Club Commander apps that are rewritten onto this origin
(`/hub/club-arena`, `/commander/*`) and `public/`. Every host below is checked
against the CSP by `__tests__/third-party-scripts-are-inventoried.test.mjs`: a
host in `script-src` or `style-src` that is not in this file fails the build,
and so does a source file that injects a script from an unlisted host.

Self-hosted at build time (no outside request at runtime): every Google Font in
`pages/_app.js` (`next/font/google`), Leaflet and Leaflet.markercluster (npm,
stylesheets and marker images under `public/vendor/leaflet`), the OCR engine
(npm `tesseract.js`, worker/core/English data copied to `/tesseract/<version>`
by `scripts/copy-tesseract-assets.mjs`), LiveKit (`livekit-client`,
`@livekit/components-react`, bundled), and Vercel BotID's challenge script
(served same-origin through the `withBotId` rewrite).

## Still Loaded From Outside

| Source | What It Is | Where It Is Loaded | Still Needed (Real Usage) | Version Pinning / SRI |
|---|---|---|---|---|
| `https://www.youtube.com/iframe_api` (script) | YouTube IFrame Player API | `src/lib/loadReelYouTubeAPI.mjs`, used by `src/components/reels/ReelYouTubePlayer.jsx` on `/hub/reels` and the social Reels feed | Yes: Reels play YouTube videos with the player API (the video frame itself is `youtube-nocookie.com`) | Google serves one evergreen loader that pulls the current player build. No versioned URL exists, so no SRI is possible. |
| `https://connect.facebook.net/en_US/fbevents.js` (script) | Meta Pixel | `src/lib/meta/pixel.js`, booted from `pages/_app.js` on page views (on unless `NEXT_PUBLIC_META_PIXEL_ID=off`) | Yes: ad attribution for signups | Evergreen vendor loader, no versioned URL, no SRI possible. |
| `https://www.redditstatic.com/ads/pixel.js` (script) | Reddit Pixel | `src/lib/reddit/pixel.js`, booted from `pages/_app.js` only when `NEXT_PUBLIC_REDDIT_PIXEL_ID` is set | Yes: Reddit ad attribution (Reddit Start funnel) | Evergreen vendor loader, no SRI possible. |
| `https://accounts.google.com/gsi/client` (script), `https://accounts.google.com/gsi/style` (style), `https://accounts.google.com/gsi/` (connect, frame) | Google Identity Services (One Tap) | `src/components/seo/SmarterGoogleOneTap.jsx` via `GuestConversionBar` | Yes: signed-out visitors get One Tap | Google does not publish versioned GSI builds; no SRI possible. |
| `https://us-assets.i.posthog.com/static/array.js`, `https://us.i.posthog.com` (script, connect) | PostHog analytics loader and ingestion | `src/lib/analytics.js` (snippet, lazy on first capture), `src/lib/guideAnalyticsConsent.mjs` (npm `posthog-js`, consent-gated) | Yes: activation funnel and SEO funnel metrics | The snippet loads PostHog's current `array.js`. Follow-up: move `src/lib/analytics.js` to the pinned npm `posthog-js` (already a dependency) and drop `us-assets` from `script-src`; not done here because the npm build lazy-loads its own extensions from the same host and needs a separate check. |
| `https://commander.smarter.poker` (script, style, font) | Club Commander's own Next build (our app) | Proxied pages under `/commander/*` set an absolute asset prefix | Yes | Our own build; content-hashed chunk names. |
| `https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js`, `https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js` (script) | jsQR QR decoder | Club Commander `pages/commander/player/[tableNumber].js` (`next/script`, proxied onto this origin — lives in `Smarter-Poker/smarter-poker-commander`, not World Hub) | Yes: table QR check-in | Pinned to 1.4.0; World Hub's CSP allows only these exact jsQR 1.4.0 paths on jsDelivr (both kept during Commander's transition). Note (2026-12-12): jsDelivr dynamically minifies `jsQR.min.js` on the fly with Terser and embeds `Do NOT use SRI with dynamically generated files!`; Commander is switching to the immutable npm file `https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js` with `integrity="sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx"` and `crossOrigin="anonymous"`. |
| `https://fonts.googleapis.com` (style), `https://fonts.gstatic.com` (font) | Google Fonts CSS and files | Club Commander `pages/commander/dashboard.js` and `pages/commander/tablet/[tableNumber].js` (`@import`), `public/training-ui/index.html` | Yes, for those proxied/static pages only. Every World Hub page uses `next/font` (self-hosted). | Google Fonts CSS is generated per browser; SRI is not possible. Follow-up in the Commander repo: switch those two `@import`s to `next/font`. |
| `https://*.supabase.co`, `wss://*.supabase.co` (connect) | Supabase database, auth, storage, realtime | Everywhere (npm `@supabase/supabase-js`) | Yes | Bundled npm client. |
| `https://api.giphy.com` (connect), `https://media.giphy.com` (img) | GIPHY search and GIF images | Messenger and social GIF picker; search goes through `pages/api/messenger/gif-search.js` | Yes | API calls and images only, no script. |
| `https://*.livekit.cloud`, `wss://*.livekit.cloud` (connect) | LiveKit voice and video | `src/components/calls/CallScreen.jsx`, live streams | Yes | Bundled npm client. |
| Stripe Checkout (`checkout.stripe.com`, `billing.stripe.com`) | Payments | Full-page redirects from the VIP store, gifts and Commander billing | Yes | A redirect, not a script on our pages: no `js.stripe.com` is loaded or allowed. |

## Removed On 2026-12-11

| Removed | Why |
|---|---|
| Google Maps JavaScript API (`https://maps.googleapis.com/maps/api/js`) and `src/components/maps/GoogleMapPicker.js` | No importer: Home Game creation moved to `LeafletLocationPicker`. `maps.googleapis.com` left `script-src` and `connect-src` (static map images stay in `img-src` for Messenger location shares). |
| `https://unpkg.com/leaflet@1.9.4/...` (stylesheet and marker images) in `src/components/bankroll/LocationMapPicker.jsx` | The same files are already self-hosted under `public/vendor/leaflet` (licence included). `unpkg.com` left `script-src` and `style-src`. |
| `https://cdn.jsdelivr.net/npm/tesseract.js@5/...` in `src/lib/poker-brain/ocr.js` (Poker Brain HUD) | An unpinned major version that then pulled its worker and core from jsDelivr. It now uses the pinned npm `tesseract.js` and the same-origin engine the receipt scanner uses. |
| Google Fonts `<link>` in `pages/hub/settings.js` | Orbitron and Inter are already self-hosted by `next/font` in `pages/_app.js`; the page now names `var(--font-orbitron)` first. |
| `src/components/poker-series/PokerSeriesCard.jsx` and `.css` (Google Fonts `@import`) | No importer anywhere. |
| `src/lib/stripeClient.js` and the `@stripe/stripe-js` dependency | No importer: payments use Stripe Checkout redirects, so Stripe.js was never loaded. |

## Subresource Integrity

No World Hub page now loads a fixed third-party file: everything outside is an
evergreen vendor loader (YouTube, Meta, Reddit, Google Identity, PostHog), for
which the vendor publishes no stable hash. The one fixed file reachable on this
origin is Club Commander's jsQR 1.4.0 (loaded in the separate
`Smarter-Poker/smarter-poker-commander` repository); its SRI belongs in the
Commander repo (using immutable `jsQR.js` SHA-384
`sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx` or
bundling `jsqr` via npm, because jsDelivr dynamically generates `jsQR.min.js`),
and the CSP already narrows jsDelivr to that exact path. `__tests__/wave3-csp-headers-redirect-pins.law.test.mjs`
pins that no World Hub page or component adds an external CDN `<script>` without
SHA-384 `integrity` and `crossOrigin="anonymous"`.

## Reading A CspViolationSpike Alert

`blocked` is what was refused, `script` is what the browser says asked for it, and `browser` is the kind of browser.

- `script` is one of our files: our code asks for something the policy does not list.
- `script` is another site: a vendor on this page changed, or something was injected.
- `script` is `about`, or an extension scheme: something in the visitor's browser added it, not our page. `browser` says
  which app. A policy change is not the answer to these.
- `not reported`: the browser did not say. That proves nothing either way.
