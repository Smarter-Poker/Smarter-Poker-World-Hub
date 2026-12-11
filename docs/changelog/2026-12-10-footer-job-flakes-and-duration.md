# The footer browser job: three races fixed at the test, and the job split in two (2026-12-10)

## Measured (public jobs API, 85 completed runs of global-footer-e2e.yml)

"Chromium and WebKit footer contract" failed 21 times. Excluding real build
breaks (5), the failing steps were Video Library pause quizzes (8), Video
Library channels (3), footer routes (3), Personal Assistant (1) and Poker Near
Me (1). A failed Video Library step took 70-84 s against a 34-45 s pass: one
case running into the 30 s Playwright test timeout, the signature of an action
waiting on something that never happens. Healthy runs took a median 29.5
minutes; Poker Near Me alone was a median 505 s.

## Causes and fixes

`e2e/026-video-library-learning.spec.ts`
- The provider iframe's own `load` event reaches the PAGE separately from the
  frame document load Playwright waits for (a cross-origin frame is out of
  process). Landing after the first provider message, it reset PauseQuiz and
  WatchPlaybackTools to not-ready, and the quiz button stayed disabled. An
  init script now records every iframe load the page has dispatched, and
  `provider()` waits for that fact.
- The fixture provider emitted its playing state once. A message sent before
  hydration attached the listeners was lost (a real provider keeps streaming
  `infoDelivery`, so the product recovers; the fixture did not). `ready()` now
  re-sends the same idempotent state until the page shows it heard it (the
  quiz button and the seek slider enabled), bounded at 15 s.
- `nativeClick` clicked without checking the control was enabled, so a
  disabled button hung for the whole test timeout and reported only "Test
  timeout of 30000ms exceeded". It now asserts enabled first (5 s, names it).
- The player page's "?" could be clicked before hydration (the page may come
  from a full load started pre-hydration) and the click did nothing. It is
  now clicked until the explanation opens, never twice once it has.

`e2e/022-video-library-channels.spec.ts`
- "Load More" was clicked inside a retry with no action timeout: landing on
  the button while the first load was in flight (disabled) and then removed
  (nothing more to load), the click waited the whole test timeout. Every
  action in the retry is now bounded.
- The 44 px touch-target loop awaited `boundingBox()` on each `nth` locator of
  an `.all()` snapshot; a follow-state re-render that removes one waits 30 s.
  It now measures all targets in one `evaluateAll`.

## Duration

Poker Near Me, the three Trivia gates and Diamond Marketplace share nothing
with the footer job but the build, so they moved to a parallel job,
`pnm-trivia-marketplace` ("Poker Near Me, Trivia and Marketplace browser
gates", not required, same events). Every gate still runs exactly once.
Expected wall time per job about 17-20 minutes instead of ~29.5. The footer
job's ceiling drops from 55 to 40 minutes.

Not changed: the Poker Near Me spec swallows a 15 s `networkidle` wait per
page and uses fixed scroll sleeps; that is most of its 505 s but changing it
needs a measured run of its own.
