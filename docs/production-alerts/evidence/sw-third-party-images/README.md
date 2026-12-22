# The service worker broke YouTube and Giphy pictures

No alert row: found while investigating 462463. The shape never reached the
`CspViolationSpike` threshold.

## Measured (PokerIQ-Production, 2026-12-22 about 19:35 UTC, read-only)

`smarter_private.csp_violation_shapes`, enforced `connect-src`, page `/sw.js`:

| blocked | total | first seen | last seen |
| --- | --- | --- | --- |
| `https://img.youtube.com` | 689 | 2026-12-13 14:18 | 2026-12-22 18:49 |
| `https://i.ytimg.com` | 221 | 2026-12-12 23:15 | 2026-12-22 16:05 |
| `https://media0/1/3/4.giphy.com` | 9 | 2026-12-22 06:47 | 2026-12-22 06:47 |

## Browser proof

`CHROMIUM_PATH=... node browser-proof.cjs <old next.config.js>`: a real service
worker in Chromium, each config's own rule and CSP, picture hosts stubbed:

```
before {"img.youtube.com":"broken","i.ytimg.com":"broken","media0.giphy.com":"broken","kuklfnapbkmacvwxktbh.supabase.co":"drawn"}
after  {"img.youtube.com":"drawn","i.ytimg.com":"drawn","media0.giphy.com":"drawn","kuklfnapbkmacvwxktbh.supabase.co":"drawn"}
```

Not tested: the built `sw.js` (no local `next build`).
