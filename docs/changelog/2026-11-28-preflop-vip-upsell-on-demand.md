# Preflop Charts: The VIP Upsell Loads On Demand, And The Guest Prompt Is Browser-Tested (2026-11-28)

## The VIP checkout leaves the first load

The "Go VIP" panel on the Preflop Charts menu only renders for a signed-in player the header stats confirmed is not VIP, but its whole Stripe checkout stack shipped in every visitor's first load of `/hub/preflop-charts`: checkout authorization, durable checkout request ids, verified checkout URLs, the VIP kit and its stylesheet, and the store catalog (about 79 KB minified, 24 KB gzip, plus 3 KB of CSS, measured by bundling exactly those modules).

The panel, the `useVipIntroOffer` read and the checkout handler moved unchanged into `src/components/memory-games/PreflopVipUpsell.jsx`, which `pages/hub/memory-games.js` loads with `next/dynamic` only when `isVIP === false`. Signed-out players and VIP members no longer download any of it, and VIP members no longer make the intro-offer request. The page still owns the shared notice, so starting checkout clears a menu notice exactly as before.

`__tests__/preflop-vip-upsell-loads-on-demand.law.test.mjs` fails if any of that stack comes back as a static import of the page. The commerce tests that list checkout callers (marketplace, Diamond Store, VIP first month, phone offer) now name the upsell module, which is where the call lives.

## The guest save prompt is in the browser check

`e2e/036-preflop-charts.spec.ts` gains two tests at phone width, run in the footer contract job:
- Signed out: an empty Level 1 Range Lab submit scores 0 and shows nothing; the retry paints exactly the missed hands, scores 100, and shows one "Save Your Progress" prompt whose "Create Free Account" opens the quick-signup sheet. A second strong run in the same session stays quiet.
- Signed in, not VIP: the on-demand Go VIP panel mounts, and the guest prompt never appears.

## Correction

`docs/changelog/2026-11-27-preflop-charts-smarterdesign.md` said Preflop Charts is also opened inside Club Arena's "+" tab. It is not; a dated correction is appended there.
