# The Server Decides Every Gate; Watching Lives Is Free

Date: 2026-12-22. Branch: agent/cw-vip/hub-gates.

## Why

Two things were wrong with how World Hub decided who gets VIP features.

1. A value saved on the device could open a gate. The gates had been hardened
   once (2026-08-05) but four doors were left:
   - `AvatarContext` set `isVip` from `localStorage['sp-vip-proof']` whenever
     `/api/vip/check-status` failed or timed out, and skipped the request
     altogether when the proof was under five minutes old.
   - `checkFeatureAccess` returned `hasAccess: true` ("degraded") from the same
     proof once its two requests had failed. It also read `is_vip` with no
     expiry check and read the pass table through the browser client.
   - `useVIP` returned `isVip: true` from `localStorage['sp-vip-status']` while
     auth was settling.
   - `useFeatureGate` let every action through while it was loading and
     unlocked on a `vip-status-changed` or `feature-access-changed` window
     event, which anybody can dispatch from the console.
   - `DiamondEngine.isVIP()` answered from localStorage for a signed-in player
     when its read failed, which made the trivia pages skip the entry charge.
2. Lives was gated as a page. The gate map listed "Watch live streams" as a VIP
   feature with nothing free, the Lives page put one guard in front of like,
   chat and share, and neither paid action was enforced on the server:
   `/api/live/comment` and the broadcaster branch of `/api/live/token` never
   asked about VIP. Owner decision 2026-12-22: watching a stream is free for
   everyone; going live and live chat stay behind VIP or a pass.

## What Changed

### Gates

- New route `GET /api/gates/feature-access?featureKey=`. It identifies the
  caller from the session (never from a parameter), runs
  `checkServerFeatureAccess` and answers `granted`, `denied`, or HTTP 503
  `unknown` when the database could not answer.
- `checkFeatureAccess` (`vendor/commander-shared/src/lib/gates/premiumFeatureGate.js`)
  asks that route, three tries, and returns `unknown: true` when there is no
  answer. It no longer reads any cache and no longer queries tables from the
  browser.
- New `src/hooks/useServerFeatureAccess.js`: the one hook both gates stand on.
  States: loading, granted, denied, unknown. Window events make it ask again.
  While unknown it asks again after 4, 8, 15 and 30 seconds.
- `useFeatureGate`: opens only on granted; shows the upgrade popup only on
  denied; on loading or unknown the popup opens in a Try Again state (same
  frame, no purchase buttons) and runs the action if the server then says yes.
- `useVIPGate`: same source. Unknown is reported as loading, and the upgrade
  prompt opens only on a server no.
- `AvatarContext`: `isVip` is only ever the server's answer (HTTP or the
  realtime profile row). A failed request leaves `vipResolved` false, sets
  `vipCheckFailed`, and is retried (2, 5, 10, 20, then every 30 seconds). The
  device proof only feeds the new display-only `vipHint`.
- `useVIP`: no localStorage. Returns `vipHint` for drawing only.
- `DiamondEngine.isVIP()`: asks `/api/vip/check-status`; a failed read for a
  signed-in player is `null` (unknown). The charge still goes to
  `/api/diamonds/spend`, which decides VIP itself.
- `serverFeatureGate`: returns the diamond balance it already read, and exports
  `isGateUnavailable` so callers can tell "no" from "no answer".

### Lives

- `pages/hub/lives.js`: like and share are no longer gated. Live chat is the
  only gated action on the page.
- `src/lib/gates/livesAccess.js` (`refuseWithoutLivesAccess`) is called by
  `/api/live/comment` (chat), `/api/live/start-stream` and the broadcaster
  branch of `/api/live/token` (going live). Viewer and anonymous tokens are not
  asked. 403 `LIVES_ACCESS_REQUIRED`; 503 `LIVES_ACCESS_UNKNOWN` when the
  database could not answer.
- `GoLiveModal` asks the gate before the countdown (not for an invited
  co-host); `LiveStreamService.startBroadcast` asks before it writes the stream
  row; `LiveStreamViewer` asks before sending a chat line.
- Gate map: Lives is `MIXED`; watching, liking and sharing are free; the pass is
  labelled "Go Live And Live Chat" (25 diamonds, 24 hours, unchanged).

## Every Gate Caller

Enforced again by an API route (a forged screen gets nothing):

| Caller | Gate | Server enforcement |
|---|---|---|
| `pages/hub/bankroll-manager.js` | `useFeatureGate('bankroll_pro')` | `/api/bankroll/{export,export-pdf,tax-report,tax-packet,projection,scan-receipt,scan-dealer-document}` |
| `src/components/poker/PlayerNotes.js` | `useVIPGate('bankroll-manager')` | `/api/poker/player-notes` |
| `pages/hub/lives.js`, `LiveStreamViewer.jsx` (chat) | `useFeatureGate('lives')` | `/api/live/comment` (new) |
| `GoLiveModal.jsx`, `LiveStreamService.startBroadcast` | `useFeatureGate('lives')` | `/api/live/token`, `/api/live/start-stream` (new) |
| Trivia entry (`DiamondEngine.isVIP`) | VIP plays free | `/api/diamonds/spend` |

Decided by the server answer now, but the data or action behind them is not
refused by its own API route (open, see below):

| Caller | Gate | What it opens |
|---|---|---|
| `src/components/bankroll/JarvisLeakInsights.jsx` | `useVIPGate('bankroll-manager')` | leak insights sheet |
| `src/components/training/LevelSelector.tsx` | `useVIPGate('gto-training')` | training levels above 3 |
| `pages/hub/training/preflop-charts.js` | `useVIPGate('gto-training')` | charts other than RFI |
| `pages/hub/training/autopilot.js` | `useFeatureGate('gto_training')` | autopilot run |
| `pages/hub/hand-history.js` | `useVIPGate('hand-history')` | 1,000 saved hands instead of 50 (the browser picks the limit) |
| `pages/hub/personal-assistant/index.js`, `leaks.js` | `useFeatureGate('personal_assistant')` | leak detection, drills, audits |
| `src/world/components/Jarvis/JarvisMessengerWidget.tsx` | `useFeatureGate('personal_assistant')` | messages past the tenth |
| `pages/hub/poker-near-me/[pnmTab].js`, `pages/hub/venues/[id].js` | `useFeatureGate('poker_near_me')` | Poker Near Me Pro actions |
| `src/components/poker/PeakHoursHeatmap.js` | `useVIPGate('poker-near-me')` | peak hours heatmap |
| `src/components/avatars/CustomAvatarBuilder.jsx` | `useFeatureGate('custom_avatar')` | custom avatar generation |
| `src/components/profile-edit/CardDeckPreferenceSection.js` | `useFeatureGate('custom_avatar')` | premium card decks |

## Why It Broke

- 2026-03-05 (10a1adb9) introduced `useVIP` with an "optimistic" localStorage
  seed, and 2026-03-06 (f3ae5928) moved gating from the page to the action with
  a "triple-fallback VIP check" and "let the action through while loading". The
  aim was right (never paywall a real VIP on a slow load); the means was to
  trust the device.
- 2026-08-05 (3c81ea6c) removed the string-match switch but kept the cache as a
  grant "when the server is unreachable". Whoever holds the browser decides
  whether the server is reachable.
- 2026-12-06 (#3735, 4b94228b) added "handoff dedupe": a proof under five
  minutes old skipped `/api/vip/check-status` entirely, to save a round trip.
- Every one of these had two answers, VIP and not VIP, so a failed read had to
  be forced into one of them. There was no "unknown".
- Lives: the gate map (460380a7, 2026-03-29) wrote "Watch live streams" under
  VIP; the page gate was one hook for the whole page; `/api/live/comment`
  (3843849c, 2026-05-01) and `/api/live/token` were written for identity and
  moderation and never given an entitlement check.

## What Guards It Now

- `__tests__/no-gate-grants-from-the-device.law.test.mjs`: sweeps the app for
  VIP read from device storage or auth metadata, pins the two hooks and
  AvatarContext to server answers, and runs the real `checkFeatureAccess`
  against a device full of forged VIP values with the server down, refusing,
  denying and granting.
- `__tests__/watching-lives-is-free.law.test.mjs`: fails if the Lives page, the
  viewer, a viewer token route or `joinStream` asks the gate, and if either paid
  action stops being refused on the server.
- Both run in `prebuild`. Updated to the new rule:
  `phase2-egress-pooling-resume` (a fresh proof no longer skips the server; a
  forged proof with the server down stays unknown), `avatar-auth-followups` (a
  timed-out VIP request stays unknown and is retried).
- CLAUDE.md 10.48 and 10.49.

## Still Open

- The second table above: those features are decided by the server answer on
  screen but their own API routes do not call `checkServerFeatureAccess`.
- Buying a pass in the popup cannot work in production today:
  `purchaseFeatureAccess` runs in the browser, and `authenticated` has neither
  EXECUTE on `deduct_diamonds` nor INSERT on `premium_feature_access` (read
  2026-12-22; the table holds one row ever). It needs a server purchase route.
  It is diamond-ledger work and was left out of this change.
  Done 2026-12-23: `2026-12-23-a-pass-is-bought-on-the-server.md`.
- The two vendored files carry the same change upstream in
  `Smarter-Poker/commander-shared` pull request 221. Until it merges, a vendor
  sync from upstream would undo the vendored copy (the law test here fails if
  it does).
- `/api/livekit/token` (table and room sessions, a different system from
  Lives) was not changed.
- A header badge may now draw a moment later on page load, because the device
  proof no longer settles `isVip`. `vipHint` exists for that and is not wired
  into any badge yet.
