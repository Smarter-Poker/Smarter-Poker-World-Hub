# Messenger: root-cause and hardening ledger

Read this before changing the messenger composer, draft or reading-position
sync, the rate limiter, or anything under `pages/api/messenger/`. Add an entry
for every fix: what people saw, why it broke, the fix, and the guard that fails
if it comes back. Include this file in handoffs.

## Method

1. Reproduce first, on production where it is safe to, and keep the evidence.
2. Fix the cause, not the message. A fix that hides an error is not a fix.
3. For every cause, write down how it got in.
4. Add a guard that fails on the old code and passes on the new, and put it in
   a required check.

## 2026-12-20: "Too many requests / Retry" above the composer

**What people saw.** A strip reading "Too many requests" with a Retry button
above the composer while typing and sending. Messages themselves were sent.

**Causes.**

| # | Cause | How it got in |
|---|---|---|
| 1 | The limiter kept one counter per address. `/api/messenger/continuity` applies a read cap and a save cap to one address, so re-reads used up the save allowance. | The limiter was written when every route had one cap. Continuity later put two caps on one address. |
| 2 | Continuity used the generic write cap of 30 a minute. The composer is built to save a draft 600 ms after each pause and the reading position 400 ms after each scroll, up to 250 saves a minute. | The generic cap was reused without comparing it to how often the page saves. |
| 3 | The full-page messenger heard its own save notice and re-read the conversation after every save. | The notice was built for other tabs. A BroadcastChannel message also reaches other channel objects in the same page, and nothing marked the sender. |

**Fixes (World Hub #4406).**

- `src/lib/apiRateLimit.js`: the cap is part of the counter's name.
- `src/lib/messenger/continuityBudget.mjs`: the continuity caps are computed
  from the save delays (280 saves, 400 reads a minute).
- `src/lib/messenger/continuityRelay.mjs`: a surface ignores its own notices.

**Evidence.** Before: on production, 31 reads then 1 save from one session
left the save counter already part used. After: 60 reads then 40 saves, none
refused, and the save counter was untouched by the reads.

## 2026-12-20: quieter, cheaper full-page messenger

Owner instruction after the fix above.

| Change | Where | Why |
|---|---|---|
| A refused automatic save shows nothing and is sent again after the server's wait. After 5 refusals in a row it is shown. | `continuityDeferral.mjs`, `useMessengerContinuity.js`, `ContinuityStatus.js` | The text is already on the device and the person can do nothing useful. |
| The reading position is saved on leaving the conversation, hiding the tab or closing the page, not while scrolling. | `useMessengerContinuity.js` | Scrolling was the largest source of saves. |
| Save notices from other tabs are answered with one re-read per conversation per 750 ms. | `continuityRelay.mjs` | Ten quick saves elsewhere cost ten re-reads here. |
| A draft is saved to the account 1.5 s after typing pauses (was 600 ms). | `continuityBudget.mjs` | Fewer database writes. The draft is on the device from the first keystroke. |

The floating dock is unchanged: its files are byte-identical with Club Arena's
copy and are changed in both repositories together.

## Guards

- `__tests__/messenger-autosave-is-never-throttled.law.test.mjs`, in the
  required Build Safety Gate. It fails if reads can spend a save allowance, if
  the continuity caps stop following the save delays, if a client timer becomes
  faster than the caps assume, if the page hears its own notice, if a refused
  automatic save becomes visible, or if peer re-reads stop being batched.
- Audit markers: `RATELIMIT-ONE-COUNTER-PER-CAP-1`, `MSGR-AUTOSAVE-BUDGET-1`,
  `MSGR-CONTINUITY-NO-SELF-ECHO-1`, `MSGR-REFUSED-AUTOSAVE-IS-QUIET-1`,
  `MSGR-PEER-REREADS-ARE-BATCHED-1`.
- `scripts/test-messenger-continuity-browser.cjs`, case
  `refused-autosave-is-quiet-and-recovers`: a real browser against a local app
  with a fake server. Not run by CI; run it after changing the composer.

## Rules that follow

- A route that saves automatically gets a cap computed from the client's save
  delay, in one module both sides read. Never the generic `LIMITS.write`.
- Never show a person an error they cannot act on.
- A surface never re-reads in answer to its own save.
