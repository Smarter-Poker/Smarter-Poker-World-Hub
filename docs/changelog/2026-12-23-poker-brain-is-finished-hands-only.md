# Poker Brain is finished hands only (2026-12-23)

- Removed: the screen-capture HUD (`/hub/poker-brain`), its card reader and engine, `POST /api/poker-brain/decide`, the calibration and retired migration routes, and the launch buttons on `/pokerbrain` and the horse operator console.
- Kept: past sessions, stats and the finished-hand audit on `/pokerbrain`, which now links to Hand History Upload. `/hub/poker-brain` redirects there.
- Untouched: saved session data (`pb_*` tables), the horse decision engine for our own tables, and screen sharing in video calls.
- Why: it read a live PokerBros table and suggested the play during the hand, which most poker sites ban and our own AI coach page says we do not do.
- Guard: `__tests__/no-real-time-help-during-a-hand.law.test.mjs`. All five cases fail on the code before this change.
