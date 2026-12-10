# Daily digest preserves reviewed synthetic drill evidence

## Scope and cause

The December 9 critical-alert cohort includes original inbox records 455204 and
455208 for intentional engine crash alarm drills. Both have source boolean
`payload.drill = true` and a substantive, timestamped `investigation_status = test`
review. Their historical IDs/counts must remain auditable. They are not repaired
production outages.

The Arena database owns classification and cohort calculation. Its companion
change supplies canonical `kind = synthetic_drill`, `reviewed`, and review
reference. World Hub previously discarded non-fix proof details and always
rendered a group as `0 of 2 verified fixed`, even for reviewed drills. This change
retains and displays the canonical synthetic review separately.

## Behavior and safeguards

Exact original event linkage and existing proof validation remain mandatory.
An alert name containing `Drill` does not establish a synthetic event. A synthetic
proof cannot claim a production fix or recovery, and a reviewed synthetic proof
must include its canonical review reference. Missing or inconsistent proof fails
closed through the existing fallback.

All-synthetic groups display how many drills were reviewed. Mixed groups retain
the historical total while displaying the production repair/recovery denominator
separately from synthetic reviews. This does not mark an unreviewed drill reviewed,
change signup data, alter alert thresholds, send a digest, or change original rows.

## Validation and delivery checkpoint

Owned branch `fix/digest-room-and-signup-evidence`, initial main
`3b3a2cf12387f2528b029cd211f7a779ad08d9e7`. Portable policies version 2.9 were
read; no Mac storage paths apply to this remote workspace. New tests cover the
reviewed historical pair, unreviewed drills, name-only classification refusal,
mixed cohorts, and contradictory proof. The existing required safety workflow
now runs this suite with the Commander room-health regression suite.

Local `node --test __tests__/digest-shows-the-fix.test.mjs
__tests__/daily-digest.test.mjs __tests__/digest-commander-room-health.test.mjs`
passed 97 tests on the final source. Both changed modules pass `node --check`.
Protected CI, merge, Vercel publication and installed database proof remain
separate delivery evidence owned by the parent incident task. No production
mutation was executed from this checkout.
