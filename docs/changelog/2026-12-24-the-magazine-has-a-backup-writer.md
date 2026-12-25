# The magazine has a backup writer

The magazine's write-ups stopped on 2026-12-22 because its one writer account
ran out of credit. Every desk (feature wire, own words, strategy) already
writes through `callWriter`, so the backup lives there.

- The main writer is unchanged. When it answers with an error (no credit, a
  refused key, an overload), the same rules and text go to xAI, an account the
  site already uses, and the answer passes the same checks, copied text included.
- A healthy main writer never spends on the backup. A timeout is not retried.
- When both refuse, the main writer's reason comes first, so the alert still
  names the account to fix.

Guard: `__tests__/magazine-autopilot.law.test.mjs`, AUTO 11.

## The first live run timed out (same day)

Run at 5:54 PM Central, the backup accepted the work and every desk ran out of
time: the model chosen always reasons first. The backup is now a model that can
answer without that step, with 60 seconds a call. The own-words desk runs three
batches side by side and starts none after 50 seconds, so the slowest refresh
still ends inside its five minutes; the rest waits for the next run.
Guard: AUTO 13.
