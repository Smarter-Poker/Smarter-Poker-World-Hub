# CspViolationSpike: Google One Tap blocked (rows 461986, 462178, 462402, 462548, 462622)

Read 2026-12-22 about 18:10 UTC, read-only, from `smarter_private.csp_violation_shapes`:
564 enforced `connect-src` refusals of `https://accounts.google.com` since 2026-12-21 15:23:16 UTC,
on `/auth/login`, `/auth/signup`, `/`, `/hub` and public pages. The same visits report
`style-src-elem` refusals of the same host (677, report-only).

## Root cause

`script-src` allows Google's One Tap client, but `connect-src` and `frame-src` did not allow the
`/gsi/` calls and frame that client uses. The script loaded and its requests were refused.
The inventory test compared only `script-src` and `style-src` with the inventory, and no
workflow ran that test. Why reports begin on 2026-12-21 was not established.

## Fix

`https://accounts.google.com/gsi/` in `connect-src` and `frame-src`, and
`https://accounts.google.com/gsi/style` in `style-src`: the paths in Google's CSP guide, not the
whole host.

## Proof

`browser-proof.cjs` serves the configured headers in Chromium and stubs Google's answers:

| request | before | after |
| --- | --- | --- |
| `/gsi/status` | blocked | allowed |
| `/gsi/fedcm.json` | blocked | allowed |
| `/gsi/` frame | blocked | allowed |
| `/gsi/style` | reported | no report |
| `/o/oauth2/revoke` (outside `/gsi/`) | blocked | blocked |

Not executed: a real Google sign-in. After release, the enforced shape should stop growing.
