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

The schema/contracts source is now PR #3818 at `eba35affc97d3463a4d50c80fc328d1f93092298`; its GitHub tree exactly matches the local qualified tree. The complete ordinary pre-push passed on that precise commit. The separated schema candidate passed 33 checks, including native PostgreSQL and its workflow contracts. The application branch follows that contract without changing it. Club Arena downstream offline release checks additionally passed 6,160 assertions and 13 static guards; normal authenticated pre-push and hosted qualification remain pending.

## Installed reader and live performance gate

World Hub's existing shared-schema lineage gate requires genuine installation evidence before admitting ordinary new migrations. Its own maintained migration workflow permits qualified MCP installation; Club Arena's migration still follows its separate protected-main applier. The planned protected-source-first sequence for this World Hub function was therefore replaced with the owning repository's required install-first sequence, preserving all checks. No policy or lineage assertion was changed.

The exact reporting SQL was installed at 11:30:53 Central on December 9 as `20261209173053_reward_integrity_snapshot`. Source path remains `20261209165352_reward_integrity_snapshot.sql`; the existing history format explicitly supports this provider-assigned version alias. Source SHA-256 is `100fe7cc7f26304260f6a8a3c28b077ae1a7d68a2f3864f3ecda9e2fa1888c41`. At 11:31:05 Central, readback confirmed both function bodies match, exactly one signature each, no public/anonymous/authenticated execution, and service-only access to the public wrapper. The private implementation also denies direct service-role execution.

The first bounded service-role live read reached its statement timeout in the aggregate query. This is a failed live behavior check, not a verified release. The current application API has not been changed or deployed. A separately versioned, pinned forward migration is being prepared to correct the query plan; the installed original migration will remain byte-identical. No issuer, wallet, cap or historical payment was modified.

Hosted build parity also exposed a missing explicit deployment-list entry for the new required test. The entry was added and the affected 15-test marketplace operations contract passed. Required hosted checks will run again on the corrected source and truthful installed-history record.

## Verified bounded reader and release continuation

The timeout came from repeated native classification of identical receipt inputs, oversized intermediate receipt rows, and a second full wallet-journal scan for spend links. The forward migration retains native classifiers and exact arguments, evaluates each distinct argument tuple once, carries only needed receipt facts, and uses cached receipts with an indexed primary-key fallback. Windows, row limits, timeout budgets, cap rules, output, and privileges are unchanged. PostgreSQL qualification passed 13 tests, including full before/after JSON equality, 100,001 identical classifier inputs, 20,000 cached spend receipts, an out-of-window receipt, the query plan, and changed-body replay refusal. The installed-body guard passed seven tests.

The exact forward source was installed at 11:42:04 Central on December 9 as `20261209174204_reward_integrity_bounded_receipt_plan`. Source path is `20261209173628_reward_integrity_bounded_receipt_plan.sql`, SHA-256 `02033cd2e0079af8be561c28f5c7f5bb3aaec72af946dc4c21fe24eb3b0a991d`. At 11:42:28 Central, readback confirmed the expected private body MD5 `38d14663ba7bb1f1bff44b80cd21f4dd`, unchanged public definition MD5 `b8700cad7aa36815633899ae92b56701`, both actual migration registrations, and unchanged service-only wrapper access. The original installed migration remains byte-identical.

At 11:42:25 Central the complete service-role RPC passed against production under its seven-second statement timeout. Its bounded ledger sample reached 100,001 rows and truthfully reported incomplete global coverage rather than a healthy verdict. The historical reconciliation still showed three unpaid mission account-days totaling 12 diamonds, with zero duplicate credits, zero currency/progress mismatches, and zero new streak inconsistencies. Recovery migration registration and the private case table remained absent. This is real read-only backend behavior proof, not application publication or historical payment.

At 11:47 Central the maintained policy reader was run again in both release worktrees, and all required emitted policy content, this checkpoint, and applicable publication/migration instructions were read. Policy version and manifest hashes remain those recorded above. The World Hub schema PR is #3818; its corrected source and actual installation history are pending current-head hosted checks and protected integration. The application branch remains separate until that integration completes.

Club Arena's genuine Node 22 priority qualification now passes, completing all 378 selected server assertions. The reviewed accounting input inventory has exactly six additions and no removals; both native PostgreSQL qualification and the 12-test input-routing contract pass. The maintained workflow projections and all 1,856 source bindings also pass. Existing historical qualifications were preserved. The local release remains blocked by unavailable authenticated GitHub CLI access and a selected control-plane archive fixture that requires genuine Linux root privileges and passwordless sudo. Neither requirement was bypassed or declared passed.

At 11:48:35 Central, the actual full production RPC payload passed the unmodified source normalizer: all 15 check records, 10 top-earner records and nine forecast-engine records validated. No malformed fields were found. Incomplete coverage and the attention verdict remained explicit. This checks the real SQL-to-API contract without logging identities or performing writes. The application branch now includes the exact verified schema and its forward performance correction, with all three required application test files retained in the deployment manifest.

## Application integration guard repair

Application PR #3819 exposed one obsolete contract assertion: the retired Daily Pass test searched the former API implementation for its inline `vip_daily` classification. Native classification now belongs to the database snapshot. The failure was reproduced locally (seven passed, one failed). Every storefront retirement, 410 tombstone and order-ledger assertion remains. The updated guard verifies actual RPC/normalizer wiring after removing comments; an API behavior test proves historical receipt type and amount survive normalization, and a real PostgreSQL test proves historical Daily Pass debits remain redemption and classified outflows without reviving the product.

The affected legacy suite passed eight tests. The financial PostgreSQL suite passed 14 tests with no skips. The complete marketplace command passed after exactly 70 omitted tracked assets were hydrated into this sparse checkout: its main suite reported 873 passed, zero failed, and one existing optional PostgreSQL skip; its pretest reported 71 passed, zero failed, and one existing optional PostgreSQL skip. Those optional general marketplace and complimentary-VIP checks were not configured in that command; they are not represented as executed. No application behavior, installed migration, guard or workflow was weakened by this integration repair.

Club Arena's final committed source is `0d68f238e31b01881666ab1d420c067fc3f935b7`. A supported Vercel sandbox demonstrated genuine root execution, but automatic approval review refused transfer of four private unchanged test/control files without explicit source-disclosure authorization. That sandbox was stopped, deleted and independently confirmed absent. A local user namespace executed two of three unchanged archive tests; its single mapped UID cannot perform the required foreign-owner operation, so the remaining assertion is still unverified. An explicit limited-upload authorization question is pending. Local GitHub CLI authentication and the ordinary protected release route remain separate prerequisites. No refusal was bypassed, no failed assertion was marked passed, and no historical wallet payment was made.

Schema PR #3818 passed all nine required contexts and merged as `3a0054b1f5928e35849c06b2b63a7a33572451e0`. Its protected tree exactly matches qualified `c01813edcd252fd6e62ae5a026cff0c388bbf60c`. The application branch integrated that protected main before the final ordinary pre-push and hosted rerun; conflicts were limited to its added tests, deployment entries and checkpoint, with incoming schema bytes independently compared to the already reviewed source. No concurrent main change was discarded.

## Protected backend publication and final privacy inventory repair

At 12:15 Central on December 9, the maintained policy reader and all applicable World Hub instructions, publication procedure, financial rules, migration safety protocol and this checkpoint were read again. Policy version and manifest hashes remain unchanged. Application candidate `e499ed42cbff4e2247c3f85fac4c829e4dbb52be`, tree `857b1646ab9dfeae794f4065fc3af5cd8c18bf04`, passed the complete ordinary pre-push against protected main `3a0054b1f5928e35849c06b2b63a7a33572451e0`. Its package scripts and deployment manifest are verification and deployment configuration; they introduce no engine behavior or activation dependency.

The protected backend deployment `dpl_2rejCRdyZXdpFj4LgT5ZFX2DVC1o` reached READY. At 12:16:06 Central, the public health endpoint reported the exact protected schema revision and deployment identity, with a successful database check. This publishes the backend contract source and installed-history record; it is not evidence that application PR #3819 is published or that a historical account-day was paid.

The current application's hosted build parity passed. Its broad safety suite then reported 8,108 passed, one failed and zero skipped at 12:21:18 Central. The single failure was an obsolete private-column review exception: the old API directly selected private profile fields, while the new authorized route selects only the caller's `is_admin` flag and delegates the financial snapshot to the gated RPC. The existing privacy law correctly rejects unnecessary exceptions. Removing that one obsolete entry reproduces five passed/one failed before the repair and passes the privacy law, API behavior and normalizer suites afterward: 24 passed, zero failed, zero skipped. Every privacy assertion remains. Existing API tests already prove denied callers cannot invoke the RPC and that private cohort configuration is not returned. Directly related route-reference contracts were inspected for the same stale inline assumption; no additional repair was indicated.

Club Arena's normal pre-push selects `tests/engine-release-seal.law.test.ts`, which directly executes the three archive-custody tests in the same checkout. It does not accept a separate sandbox result as a substitute. The previously proposed four-file sandbox upload could qualify only that isolated Python fixture; it cannot satisfy the complete local hook. Complete admission requires the unchanged hook in an authorized full checkout with genuine Linux ownership privileges or the fixture's supported Mac parity, plus authenticated GitHub destination access. The historical Counselors Mac bridge is not exposed by this ChatGPT session, and plugin discovery found no supported connector to enable it here. The source and evidence are retained; no failed gate, credential requirement or source-transfer refusal has been bypassed.
