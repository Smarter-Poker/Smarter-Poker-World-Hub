# Owner ruling: agents publish their own work (2026-12-14)

The owner explicitly requested removal of the World Hub separate-agent-session review restriction and completion of the work blocked by it. The original policy was introduced in World Hub PR #3963 (commit 13b9d22c28ecc1d63867d7f3cc0f0dbb20393762) on December 11, 2026. Club Arena removed the same policy in PR #13373 on December 13.

This change removes only the mandatory separate-session approval step. The author-written Security review section is still required for every registered sensitive path, and the register, missing/placeholder review rejection, pinned-action and lockfile tests, all substantive security and money tests, existing branch protections, build checks, migration validation and deployment verification remain in force. It does not change runtime grants, policies, credentials, application behavior, or repository settings.

The author must record what was checked and ensure the required tests actually pass. Independent review remains valuable where available, but its absence is no longer a mandatory separate-session CI failure. Do not fabricate independent reviews, use an emergency override for ordinary work, or publish failed/unverified changes.

The new law is registered in the required Build Safety Gate and the aggregate test suite. It tests that sensitive paths refuse a missing or placeholder section and accept a filled author review without a separate session dependency.

Known blocked PRs at diagnosis: #4005 (Trivia), #4087 (Poker Near Me, also a separate browser failure), #4098 (Commander Phase 6). Reconcile each against main and obtain fresh normal CI before publishing; the policy fix does not prove their other tests or production deployment.
