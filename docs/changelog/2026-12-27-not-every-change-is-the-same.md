# Not every change is the same

Owner, December 27: "YOU CAN NOT TREAT EVERY SINGLE MERGE THE SAME!" A change of three files ran 34 checks and 131
machine minutes, after the hook had run up to 400 test files on a shared external drive.

- No test runs before a push. The hook takes a few seconds and protects the push itself.
- `scripts/ci/change-tier.mjs` reads what a change touches. Money, sign-in, the database, the frame of every page and
  the checks themselves are full. Everything else is simple: one build and one job.
- A full change runs only the parts it can break.

Why it broke, what was given up and the guard: `docs/ops/delivery-speed.md`, section 14.
