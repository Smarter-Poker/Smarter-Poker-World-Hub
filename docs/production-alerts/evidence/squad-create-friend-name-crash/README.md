# squad-create-friend-name-crash (operational_alert_events 450503)

Read 2026-11-29T07:05Z by the Production Alerts PRIMARY lane (cloud).

- Alert: `DailyDigest.client_crash` for CT day 2026-11-28, count 77.
- `client_crash_log` since 2026-11-27T17:00Z, grouped by route:
  - `/hub/commander/squads/create`: 66 rows, 2026-11-28 17:32Z to 2026-11-29 06:49Z, on every
    production build in that span including current main `bf3e567a` (26 rows). Message:
    `TypeError: Cannot read properties of undefined (reading 'toLowerCase')`, stack in
    `Array.filter` inside the page component.
  - `/hub/commander/profile/achievements`: 15 rows (`f.filter is not a function`), last
    2026-11-28 19:37Z. Already fixed by #3382 (merged 19:29Z); no row since.
  - Trivia `Cannot access 'rF' before initialization`: 3 rows, last 17:41Z; none since.
  - `auth/login` "Invalid login credentials": 4 rows, a user typo, not a crash.
- Root cause: `pages/hub/commander/squads/create.js` filtered with `f.name.toLowerCase()`.
  `/api/friends` (default list) selects `id, display_name, username, avatar_url, is_vip`:
  no `name` field exists, so the first render with any friend threw.
- Test, pre-fix vs post-fix: `node --test __tests__/squad-create-survives-real-friend-rows.law.test.mjs`
  passes 4/4 with the fix and fails 1/4 (the page pin) against main's `create.js`.
