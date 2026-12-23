# 459819, 461484, 462463: Facebook profile photos refused by our own CSP

Alerts: `operational_alert_events` 459819, 461484, 462463 (`CspViolationSpike`, `worldhub.csp-report`), 2026-12-20 to 2026-12-22 05:52 UTC.

## Measured (PokerIQ-Production, 2026-12-22 about 19:20 UTC, read-only)

`smarter_private.csp_violation_shapes`, `img-src`:

| blocked | disposition | total | first seen | last seen |
| --- | --- | --- | --- | --- |
| `https://platform-lookaside.fbsbx.com` | enforce | 253 | 2026-12-19 01:43 | 2026-12-22 18:30 |
| `https://platform-lookaside.fbsbx.com` | report | 368 | 2026-12-19 01:43 | 2026-12-22 18:30 |
| `https://scontent-sea5-1.xx.fbcdn.net` | enforce | 4 | 2026-12-20 16:32 | 2026-12-22 06:52 |

Sample pages: `/hub`, `/hub/messenger`, `/hub/training`, `/hub/verify-phone`, `/hub/club-arena/...`.

`ensure-profile` had mirrored 16 Facebook photos into our storage; 3 profiles
still held Meta's URL. The session (`user_metadata.avatar_url`) keeps Meta's
URL in every case, and avatar fallbacks draw it.

## Browser proof

`CHROMIUM_PATH=... node browser-proof.cjs <old next.config.js>`, hosts stubbed:

```
before {"platform-lookaside.fbsbx.com":"blocked","scontent-sea5-1.xx.fbcdn.net":"blocked","fbcdn.net.evil.example":"blocked"}
after  {"platform-lookaside.fbsbx.com":"drawn","scontent-sea5-1.xx.fbcdn.net":"drawn","fbcdn.net.evil.example":"blocked"}
```

Not tested: a real Facebook sign-in, and Meta's live redirect. Why 3 photos
were not mirrored is unknown: the failure reason was discarded. It is now logged.
