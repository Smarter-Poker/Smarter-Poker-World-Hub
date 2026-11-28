# 2026-11-28 — "Study A Chart" Diamond Reward Installed & Wired

- **Installed migrations** on `PokerIQ-Production` (`kuklfnapbkmacvwxktbh`):
  - `20261128182700_gto_chart_study_sessions.sql` (`public.chart_study_sessions` with RLS and read-only grants; writes restricted to the `SECURITY DEFINER` RPC).
  - `20261128182701_gto_chart_study_is_awarded.sql` (`public.fn_chart_study_event(uuid, text, uuid, text)`, `service_role`-only, server-clock 180s across 3 distinct charts within 30 minutes, paying `gto_chart_study` once per qualifying session via `award_diamonds_v2`).
  - Recorded both installed versions in `supabase_migrations.schema_migrations` and `supabase/history/installed-after-baseline.json`.
- **Wired app surface**:
  - `pages/api/training/chart-study.js` + `src/lib/training/chartStudy.js`: JWT-authenticated POST endpoint forwarding only event/session/chart (no client duration, amount, or user ID).
  - `src/components/training/ChartStudyProgress.jsx` mounted on `pages/hub/training/preflop-charts.js`: pings every 20s only while visible and active, showing progress toward the 5-diamond reward (max 2/day, resets midnight Central).
  - `__tests__/gto-chart-study-is-awarded.law.test.mjs` registered in `__tests__/_test-guards-exist.test.mjs`.
