# Offerwall in-app policy

Earn Diamonds shows a curated native list. Offers that require a purchase, deposit, wager, credit card, loan, insurance quote, or paid trial stay out of that list. Hosted iframes stay off until a provider can filter categories server-side.

The in-app navigation guard still applies to every offer click.

- A native offer click may open an in-app frame. Hosted partner walls stay hidden until they can be filtered.
- External navigation is allowed only to the app stores, and only for a credited app install: `apps.apple.com`, `itunes.apple.com`, `play.google.com`, `market://`, and `itms-apps://`.
- Every other external link or redirect is blocked and the player is sent back to the wall.

The web iframe is cross-origin, so the parent page cannot rewrite a click or a popup that happens inside the provider wall. The iframe sandbox allows scripts, forms, and same-origin for the provider, and it does not allow top navigation or popups. `/api/offerwall/out?u=` is the same-origin exit for a navigation our origin starts. It redirects only to the store allowlist. Any other URL returns a blocked page with a link back to the wall.

`lib/offerwall/allowedExternal.ts` is the shared allowlist. The future native app should call it from its webview `shouldStartLoad` or navigation handler before a URL is allowed to leave.
