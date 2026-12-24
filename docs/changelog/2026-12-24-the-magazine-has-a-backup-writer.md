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
