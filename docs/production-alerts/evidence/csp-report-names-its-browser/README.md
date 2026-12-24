# csp-report-names-its-browser

Row 463319 (`inline`, script-src-elem, December 23 18:37Z). Also waiting on the same fact: 460589, 462262 and 463152
(`properties`) and 456001 (`eval`).

## Read on 2026-12-24

- The alert and every enforced inline refusal logged from 18:37Z to 23:17Z name `about` as the script. They are spread
  over unrelated pages: sign-up, login, `/compare/*`, `/hub/club-arena`.
- Local Chromium, a page with `script-src 'self'`, one inline script added three ways:

| who added it | `source-file` in the report |
|---|---|
| injected code with no name | absent |
| injected code named `about:blank` | `about` |
| our own page's `about:blank` frame | absent |

So `about` means the running script was itself named `about:blank`. Nothing in our pages is. Something in the visitor's
browser adds it, and the policy refuses it as intended. Which app does this is not known: no report recorded the browser.

## What this changes

The log line gains `browser=` and the alert gains `browser`, as `Facebook/Android`: a fixed list of names, never the user
agent, a version or a device model. The table and what is sent to it are unchanged.

This finds the cause; it does not fix the refusals. The rows stay open until an alert names the browser.

## Tests

`__tests__/csp-report-names-its-script.test.mjs`, already run by `build-safety-gate.yml`: 5 of 5 here. With `main`'s two
source files, the two new tests fail.
