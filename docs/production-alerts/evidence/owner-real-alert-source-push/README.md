# owner-real-alert-source-push

Routing defect, Production Alerts fleet (PRIMARY, 2026-12-01). Supersedes the title-list
approach of draft #2872 (which this also covers: its three titles carry the same source).

## Read from production (read-only, 2026-12-01 ~21:50-22:10Z)

- Owner `push_outbox`, last 7 days: `system` 22 rows, all `sent`, among them
  "Unintended Delay Between Hands" (latest 2026-12-01 19:31Z) and
  "Merged Migration Not Installed" (17:20Z).
- Every such row's source notification (`push_outbox.related_entity_id = notifications.id`)
  carries `data.source = 'owner-real-alert'`, written by Club Arena's
  `fn_ca_a_real_alert_reaches_the_owner()`, whose title CASE now has eight titles.
- `fn_platform_push_recipient_guard` (md5 `8171ef1d7e87f03eecc3ba2517ae6404`) calls
  `fn_is_platform_operational_alert(NEW.event, NEW.title, '{}')` (md5
  `0d39501508fe6031984d9edf2dc5cb84`), whose `system` branch is a title list holding three of
  the eight. "Money Check Failed" and "Tables Have Stopped Dealing" from the same route were
  `skipped:routed_to_production_alerts`; the others were `sent`.
- `ca_incident_recipients` scope `platform`: the owner is the only active senior recipient.
- Excluded on purpose: `reliability_escalation` pushes (74 in 7 days) come from the
  owner-assigned reliability controller (Club Arena `20261110000020`, owner 2026-11-09), not a
  defect for this lane.

## Production probe (self-aborting DO block, pg_temp only, nothing committed)

```
PROBE anchors cls=1 grd=1 | owner-real-alert delay=t newtitle=t | money{}=t | new_message=f
weekly=f digest[]=f | live delay{}=f | 30d sent owner pushes now classified: 55
titles=4 AM Engine Update At Risk;Engine Update Missed At 4 AM;Merged Migration Not Installed;
Unintended Delay Between Hands
```

## Regression

`node --test __tests__/owner-real-alert-source-never-pushed.test.mjs` (PostgreSQL 16 locally,
17 in CI, unprivileged user): on the byte-for-byte preimage the owner page is queued `pending`;
after the migration all five titles (including an invented one) are
`skipped:routed_to_production_alerts`, the weekly statement, device-health notice and a push
with no source notification stay `pending`, the in-app rows are kept, and a replay is a no-op.
Together with the existing notification policy suites: 36/36 pass.
