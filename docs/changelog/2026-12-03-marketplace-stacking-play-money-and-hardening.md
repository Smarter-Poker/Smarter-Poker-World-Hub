# 2026-12-03 Marketplace Stacking, Safe-Area, Play-Money Parity & Hardening

Root-cause forensic audit and permanent hardening across the Diamond Store / Marketplace surfaces after `#SMARTERDESIGN` Waves 1–3 (`#3201`, `#3285`, `#3295`, `#3374`), single-render Global Header (`#3396`, `#3443`), and Play-Money Diamonds (`#3404`):

## 1. Modal & Overlay Stacking Above Global Header (`10050`) and Bottom Nav (`900`)
- **Root cause:** `#3396`/`#3443` lifted `UniversalHeader` to `z-index: 10050` and `BottomNavBar` sits at `BOTTOM_NAV_Z = 900`, while Marketplace modals/popups remained at legacy z-indexes (`89/90`, `100`, `1000–1002`, `1200`, `9000–9999`, `10000`, `10020`). As a result, `BottomNavBar` painted over `DiamondWalletModal` (`90`), and `UniversalHeader` painted over `CapHitPopup` (`100`), the `MarketplaceDetailExperience` image lightbox close button (`10000`, `top: 18px`), `MerchPurchaseDialog` (`10020`), `VipMembershipConsole` (`10020`), `fulfillment.module.css` dialogs (`1200`), all three `diamond-store.js` confirmation dialogs (`9999`), `CelebrationManager` (`9000–10000`), and `ShoppingCart` (`1000–1002`).
- **Source fixes:**
  - `DiamondWalletModal.module.css`: `.backdrop` `10010`, `.dialog` `10020` (above `BottomNavBar` `900`, docked cleanly under `UniversalHeader` `10050` via `top: var(--sp-header-height, calc(env(safe-area-inset-top, 0px) + 60px))`).
  - `CapHitPopup.module.css`: `.backdrop` `10150` (above `UniversalHeader`, `DiamondWalletModal`, and `BottomNavBar`).
  - `MarketplaceDetailExperience.module.css`: `.mediaDialog` `10120` with safe-area padding and `.closeMedia` `top: calc(env(safe-area-inset-top, 0px) + 18px)`.
  - `MerchPurchaseDialog.module.css`, `VipMembershipConsole.module.css`, `fulfillment.module.css`, `pages/hub/diamond-store.js` (3 confirmation dialogs), `diamondStoreStyles.js`, `CelebrationManager.tsx`, and `ShoppingCart.jsx`: lifted above `10050` with safe-area top/bottom padding.

## 2. Play-Money Merch Compliance Parity (`#3404` Gaps)
- **Root cause:** `#3404` closed diamond purchases of physical merch on the server (`403 DIAMOND_MERCH_PURCHASES_CLOSED`) and removed the Diamond buttons on `MerchStore.jsx` and `cart.js`, but left Diamond-for-merch copy/pricing on `pages/hub/merch-store/[productId].js`, `pages/hub/diamond-store/wishlist.js`, `pages/hub/diamond-store/cart.js` description, `MerchStore.jsx` shipping footer, `ShoppingCart.jsx` (which also had unreadable `#000` on `#02070b` text), and `scripts/render-marketplace/states.mjs`.
- **Source fixes:** Removed `diamondPrice` and Diamond-for-merch copy from merch detail, scoped wishlist Diamond price to VIP items only, updated cart description and MerchStore shipping footer, removed the stale `Pay with Diamonds` merch button from `ShoppingCart.jsx`, and updated `scripts/render-marketplace/states.mjs` to render the live `merch-image-lightbox` state.

## 3. Whole-Dollar Savings Formatting & `CapHitPopup` Accessibility
- `pages/hub/vip-membership/compare.js`: replaced `Saves $${Number(plan.savings).toFixed(2)}` with shared `formatUsd(plan.savings)`.
- `src/components/diamonds/CapHitPopup.jsx`: guarded `useEffect` on `(!open || !data)`, stopped `Escape` propagation in capture phase, restored focus to the previously focused control on close, and clamped `aria-valuemax={Math.max(1, cap)}`.

## 4. Permanent Hardening
- Added `__tests__/marketplace-stacking-and-play-money-integrity.law.test.mjs`, registered in `__tests__/_test-guards-exist.test.mjs`, `package.json` (`test:marketplace`), and `.vercelignore`.
