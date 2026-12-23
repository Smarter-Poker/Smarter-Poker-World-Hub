# Why The Hub Check, The Post Composer And The VIP Proof Broke (2026-12-22)

## 1. The World Hub live check reported a sign-in timeout (issue 4563)

- **How:** Auth accepted the password at 22:46:05 UTC. `/api/auth/front-door` answered `refused sign-in: bot verdict`, the page ended the session, and the check waited 45 seconds for a page that would never come.
- **Why:** the check signed in through the form players use. The front door (since 2026-12-14) refuses automated browsers. It was right to. The check's result depended on a bot score.
- **Also:** Playwright wrote the page, password field included, into a report the public repository publishes for seven days. The two reports from failed runs were deleted.
- **Fix:** the live check plays as a player with no password (#4552). Every other check that typed the test password now asks Supabase Auth for a session in Node: `e2e/fixtures/signedInSession.mjs`.
- **Cannot return:** `no-test-report-carries-a-password.law` reads every browser spec and every script a workflow runs, and every workflow step that holds the password.

## 2. The post composer lost what was typed

- **How:** the footer opens `/hub/social-media?compose=1`. The page removes `?compose=1` from its address. `_app.js` keyed the page by the full URL, so the whole page was destroyed and rebuilt about half a second after opening. Measured in WebKit: 23 of 75 runs hit it while typing.
- **Why it lasted:** the same key had cost nine other routes their state. Each was exempted by name when reported. The draft saver (#4531) saved the words but the page was still rebuilt under them.
- **Fix:** `usePageInstanceKey` in `PageErrorBoundary.jsx`. A shallow change, or a change of #hash alone, keeps the page. A real navigation builds a new one. A crashed page still recovers when its address changes. Restoring a draft no longer replaces words already typed.
- **Cannot return:** `a-page-is-not-rebuilt-by-its-own-address.law` runs the real hook; `e2e/024` proves in Chromium and WebKit that the composer is the same element afterwards.
- **Do not** add routes to the exemption list for this reason again.

## 3. The VIP deadlock proof failed at random

- **How:** PostgreSQL looks for a deadlock once per wait, `deadlock_timeout` after the wait begins. The proof gave the session it wants cancelled 40 ms. On a busy runner that one look came before the deadlock existed, and the other session was cancelled instead.
- **Proof:** a 100 ms pause fails the old proof every time and does not affect the new one.
- **Fix:** that session looks after 3 seconds and the other after 30. Product code was never wrong.

## 4. The club reminder could reach a phone at night

- **Why:** the reminder was written as a bell notification, but its type is mirrored to phones and its job runs every hour of the night.
- **Fix:** sent only from 10 AM to 8 PM Central (#4562), tested on both sides of each boundary in winter and summer time.
