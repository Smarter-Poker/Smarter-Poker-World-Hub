# Every referral test runs in the gate (2026-12-22)

`every-shared-link-keeps-its-referrer.law.test.mjs` pins the bug that placed agents' players under the club owner. It
merged with its fix (#4514) and no required check ever ran it: `build-safety-gate.yml` lists tests by hand. Reading every
test named referral, invite or signup against the workflows and `package.json` found it and others in the same state.

Fix: one step in the required Pre-Deploy Safety Checks job runs them all by name
(`scripts/ci/run-referral-signup-tests.mjs`). The law of the same name keeps the step there, unconditional.
