# 2026-11-28 Global Footer E2E Red-Build Fixes (WebKit Scroll Anchor & macOS Dock Case Collision)

Fixes two root causes behind red `Global Footer E2E` runs and local macOS browser-gate crashes:

## 1. Mini-Player scroll-anchor runaway on mobile WebKit (`src/styles/worlds/video-library.css`)
- **Cause:** Switching `.vl-watch-page-player` into `.is-mini-player` moves it out of flow (`position: fixed`). When WebKit chose the playing iframe as its scroll anchor, it repeatedly adjusted scroll position (+458px/frame) to the bottom of the page, swallowing the tap on Close Player in `e2e/028-video-library-watch-tracking.spec.ts` on `mobile-webkit`.
- **Fix:** Added `overflow-anchor: none` to `.vl-watch-page-player` so the player stage never becomes a scroll anchor while content below it continues to anchor normally.
- **Guard:** `__tests__/the-mini-player-is-never-a-scroll-anchor.law.test.mjs` (registered in `__tests__/_test-guards-exist.test.mjs`).

## 2. Case-only module collision in Messenger dock (`src/components/messenger/dock/`)
- **Cause:** `MessengerDock.jsx` and `messengerDock.mjs` shared the same case-insensitive stem. On macOS APFS, webpack resolved extensionless `./dock/MessengerDock` to `.mjs` before `.jsx`, importing `undefined` as the default component in `_app` and crashing every page with React error #130 during local production browser runs.
- **Fix:** Renamed `src/components/messenger/dock/messengerDock.mjs` to `src/components/messenger/dock/dockState.mjs` and updated all callers (`pages/hub/messenger.js`, `MessengerChat.jsx`, `MessengerDock.jsx`, `__tests__/messenger-dock.test.mjs`).
- **Guard:** `__tests__/a-module-name-is-unique-without-its-case.law.test.mjs` (registered in `__tests__/_test-guards-exist.test.mjs`) prevents any folder from holding two importable modules whose names differ only by case.

## 3. `e2e/027` mobile-webkit pre-stylesheet tap race (`e2e/027-video-library-owner-tools.spec.ts`)
- **Cause:** The member clip deep-link test navigated with `waitUntil: 'commit'` and immediately measured and clicked the server-rendered `Upload Poker Clip` link before stylesheets/hydration settled on slower CI runners, occasionally leaving `mobile-webkit` on `/hub/video-library`.
- **Fix:** Wait for `domcontentloaded` and poll `upload.boundingBox().height >= 44` before tapping, matching the pattern already used in the same spec's owner sign-in check.
