# The VIP Funnel Is Measured

Date: 2026-12-23. Branch: agent/cw-vip/vip-funnel. VIP plan improvement 1.

## Why

Nothing could say how many players who started a free week used it, saw the $1
offer, paid it, renewed at $20 or left. The facts sat in separate tables, and
views of the $1 offer were stored by browser session only, so they could not be
joined to who paid.

## What Changed

- `/horses?tab=vip-funnel` (permission `money.read`): the free week target (5
  percent of finished free weeks pay $1 within 30 days), every stage in total
  and by Chicago week of first seat, cancellation reasons, diamond checkouts.
- `GET /api/horses/vip-funnel` reads one function, `fn_vip_funnel_report()`,
  service_role only, counts only, real people only
  (`smarter_private.sp_real_humans`).
- One new event, `store_vip_offer_seen`, on the existing store funnel route. The
  server takes the player from the verified sign-in, keeps one row per player
  per Chicago day (the event id is made from both) and stores the player id and
  nothing else about them.
- A stage nothing has recorded is NULL and prints Not Measured Yet, never 0.
  Percentages are cut, never rounded.

## Install Order

`__tests__/fixtures/20261223112133_vip_funnel_report.sql` installs BEFORE this
merges, then moves to `supabase/migrations/` with its entry in
`supabase/history/installed-after-baseline.json` (the lineage check admits a
migration only once production records it). Until it is installed the page says
the funnel could not be read. It does not need the free week migration (Club
Arena 20261223065216): it looks for `vip_trials` each time it runs.

## Known Limits

- Used A Gated Feature counts rabbit hunts, time banks and throwables, the three
  the database meters. Squeeze, auto time bank and the HUD leave no trial count.
- A closed account leaves the counts, because the real people list no longer
  holds it.
- The native app and Club Arena send the offer event only once their client does.

## Guard

`__tests__/the-vip-funnel-is-measured.law.test.mjs` and
`__tests__/vip-funnel-postgres.test.mjs` (the SQL on a real PostgreSQL).
