# Financial integrity and earned reward recovery

## Assignment and ownership

The owner directed implementation, integration, hardening and testing of the reward recovery and financial integrity work on December 9, 2026. Root owns integration and publication. Three delegated scopes cover the native recovery contract, the read-only financial snapshot/API, and the owner UI. Production observations remain read-only; local failure tests use disposable PostgreSQL only.

This delivery repairs the existing reward and reporting paths. It does not create another issuer, ledger, release system, repair schedule, or numerical health score. The existing read-only incident monitor remains independent and cannot treat an installation, proposal, approval, or registered case as payment.

## Acceptance criteria

- Accepted Daily Missions answers and the earned Mission Seal survive an expected wallet issuer refusal. A partial wallet mutation rolls back; an unexpected integrity error rolls back the original operation.
- Historical correction uses the existing Staff Desk, real independent authorized actors, native funding controls, dated journal, immutable receipt and exactly one four-diamond native wallet entry. Duplicate/native-versus-staff races cannot pay twice.
- The owner snapshot reads native records consistently, bounds work, distinguishes transfers/refunds from new issuance, and reports incomplete evidence as unavailable or unknown.
- Cap comparisons use the current Central calendar month and authoritative reward classifications. Shared engine budgets are forecasts, not a new basis for refusing earned rewards.
- The existing owner route renders coverage, outstanding earned obligations, receipt discrepancies, and manual refresh. Logout, account switching and denied authorization clear private data. Late requests cannot display the previous account's snapshot.
- The tests exercise actual PostgreSQL transaction behavior and mounted UI behavior, and run in the existing required workflow.
- Source, tests, protected merge, exact migration installation, publication and live verification are separate completion states.

## Existing authorities retained

| Requirement | Existing authority or maintained boundary |
| --- | --- |
| Native issuance and replay protection | `award_diamonds_v2`, its native reference keys, advisory/profile lock ordering and per-player issuer caps |
| Staff corrections | Existing Diamond Staff Desk proposal, approval, source configuration, settlement and immutable receipt pipeline |
| Mint and diamond wallet evidence | `ca_mint_ledger`, `diamond_transactions`, and their native link fields |
| Chip accounting | Existing chip journal and transaction owners; this diamond snapshot does not certify all chip or tournament accounting |
| Player transaction history | Existing Diamond Wallet history, receipt expansion/copy and native wallet summary APIs |
| Owner reporting | Existing `/api/admin/diamond-liability` and `/hub/admin/diamond-liability`, with existing admin and second-factor authorization |
| Production release | Protected GitHub integration; World Hub Vercel source build; Club Arena static publication; qualified migration installer |

## Root causes and repairs

1. The original mission transaction coupled accepted progress to an issuer call that could throw. The recovered migration records earned progress before the isolated issuer attempt, catches only the supported issuer refusal classes, and preserves atomic rollback for unexpected faults.
2. Historical corrections lacked a private link from the validated dated case to its immutable native receipt. The recovery migration adds that link within existing settlement, while preserving source funding, distinct actor, cap, date, progress and replay guards. Private intake remains separate from public source and never pays a case by itself.
3. The old owner API independently paged large profile and ledger tables and treated every positive entry as issuance. The new database snapshot uses native classification, one read snapshot and explicit coverage limits. Purchases, rewards, transfers, refunds and wallet movement have separate meanings.
4. The old cap display compared rolling activity to calendar limits and presented retired shared-budget payout blocking. The replacement reports the Central calendar period and forecast-only budgets.
5. The old owner UI could retain data during failed refreshes or an account change. The replacement uses account-bound request generations, cancellation, bounded reads, explicit stale/error states and server authorization outcomes.
6. The recovered local Staff Desk fixture omitted the native wallet credit even though production minting writes it. Qualification was strengthened to assert the wallet leg and receipt linkage. The new assertion failed with zero credits before the fixture repair, then passed with exactly one linked four-diamond credit. This was a test fidelity repair, not a claim of a live mint defect.

## Initial evidence and remaining release steps

At the December 9 read-only observation, the remaining historical mission liability was three account-days totaling 12 diamonds. The recovery migration was not registered and its private case table was absent. Existing closed receipts had no new inconsistency. These are dated observations, not a current payment guarantee.

The native recovery contract passed on isolated PostgreSQL 17.12, including issuer refusal after a wallet write, unknown-error rollback, replay, historical recovery, unauthorized/session/source/date/cap refusal, duplicate correction, simultaneous settlement and native-versus-staff contention. The related client/law suites passed 41 tests across seven files. Final aggregate/API/UI/operator verification passed 38 tests. The real PostgreSQL snapshot suite passed 12 tests, including missing receipt, duplicate, currency mismatch, nullable VIP profile data, Central month boundaries and 100,001-row truncation. Actual component browser checks passed at 393, 768 and 1280 pixels, including keyboard access, failed refresh, incomplete totals, authorization loss and account changes.

World Hub base: `4d6117f2ab09a4bc60e2316c3053cc6e81b2116c`. Club Arena base: `bc3357af7c9a8cdf8977431bffcc8477f8c5b9d0`. The original recovery contribution was preserved from `fee53260a5d46b53a2b66cf98ff02054ef34c3c2`, including migration identity `20261207235143`. Migration preimage hashes were checked against production before qualification.

Owned source directories are under `/workspace/scratch/98673001fbd5`. Final commits use linked `world-hub-release` and `club-arena-release` worktrees and ordinary repository hooks. No shared checkout, other task's dependency tree, or production player is a test fixture.

On resumption December 9 at 10:58 Central, the maintained policy reader emitted policy version 2.9 in both repositories. The shared operating-law hash was `a8bc3c04dce3354ebdd51a89c0b7d715af3344edcc794d33f6b3ad64506961d5`; hardening hash was `d5fc451ce5caf6d6b5e64597a13883e1246581678fe53c962339d0a66136993e`. Repository publishing and applicable financial rules were read again. Later release evidence will update this same checkpoint.

The independent API/privacy and database/receipt reviews are complete. Sensitive server-only production cohort configuration is present in the existing Vercel project and is absent from public source. The original recovery form was brought into current title-case rules and its behavioral tests passed. Its additive PostgreSQL CI step required a regenerated accounting projection and reviewed dependent hash updates; existing financial certifications and admission rules were preserved. Pending: final hooked commits and provider checks, protected integration, exact migration installation/readback, publication identity and affected behavior. Actual historical payment still requires a valid settled native receipt; no receipt has been manufactured or inferred from registration.

## Release preparation update

At 11:18 Central on December 9, the four maintained policies were read again from both release worktrees, together with this checkpoint and the applicable publishing, financial and migration instructions. Policy version remains 2.9. World Hub manifest SHA-256: `e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`; Club Arena manifest SHA-256: `dc5f397ae48569c86bcdfd7597f51705d5f42af82e903aa4c712f5371e14d038`.

World Hub implementation commit `d55a3a2` passed the complete ordinary pre-push hook after two required tracked public-copy files were hydrated into the sparse checkout. Club Arena implementation and qualification commits are `11a21afdb`, `31c873d91` and `1e54dd74d`. Its full client TypeScript check passed with a 3 GiB Node heap. The CI projection and all 1,856 source pins passed. Its ordinary pre-push hook currently stops at the trusted-destination check because the local GitHub CLI has no authenticated session. This is a specific access prerequisite, not a passed release gate.

No source has yet been merged, no migration has been installed, and no new historical payment has been verified for this delivery. Hosted checks and publication are still pending. Existing source commits and exact local evidence remain retained while the eligible World Hub submission proceeds.

The independent database reader is submitted first, with its real PostgreSQL contract, normalizer and enforced CI. Its exact protected source will be installed and read back before the application API/UI branch is merged. This preserves the protected-source installation rule and prevents the current page from depending on an absent RPC.
