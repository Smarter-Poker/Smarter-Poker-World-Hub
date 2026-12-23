# csp-report-names-its-script

Rows 456001 (`eval`, script-src), 460589 and 462262 (`properties`, connect-src),
source `worldhub.csp-report`, alertname `CspViolationSpike`.

## Read on 2026-12-22

- `smarter_private.csp_violation_shapes`, enforced: `eval` 206 reports since
  2026-12-12 16:27Z, mostly `/hub/training/arena/*`; `properties` 358 reports
  since 2026-12-12 20:40Z, on sign-up, callback and many Hub pages. Both are
  still arriving.
- `eval`: bundling the arena page and the video watch page with `_app` (1,186
  and 1,061 modules) found no `eval` or `new Function` in our code. The one
  match, a lodash global-object fallback, does not run in a browser. The bundle
  stubbed server modules, styles and the Commander shared header; scripts loaded
  at runtime (Meta, Reddit, PostHog, YouTube, Google) were not in it.
- `properties`: the string is not in `src/`, `pages/` or `public/`. In the last
  three hours of logs it appears once, seconds before a refused Facebook profile
  photo. That suggests a Facebook in-app browser; it does not prove it.

## Cause of the gap

Browsers name the script behind a refusal in `source-file`. `/api/security/csp-report`
discarded it, so an alert about a refusal with no host cannot be traced.

## What this changes

The log line gains `src=` and the spike alert gains `script`. Our own files keep
path and position; other hosts are an origin; an extension is a scheme. Queries
are never kept. The table and what is sent to it are unchanged.

This does not fix either refusal. The rows stay open until an alert names the script.

## Tests

`__tests__/csp-report-names-its-script.test.mjs`: 0 of 3 on `6cef43dc`, 3 of 3
here. It runs in `build-safety-gate.yml`.
