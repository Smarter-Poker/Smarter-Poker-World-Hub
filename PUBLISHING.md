# Publishing through the restored providers

**Nothing in this repository waits for the poker engine (owner, December 22, 27 and 28, 2026).** Dan, December 28: "NO, THIS DOESN'T TOUCH THE POKER ENGINE! SO YOU ARE NOT REQUIRED TO WAIT". The World Hub, its pages, APIs, signup, promotions, rewards, VIP, referrals, messages and reports push, merge and publish as soon as their checks pass, at any hour. In Club Arena only two things wait for a cutover: the engine program, and a database file whose own "Migration merge window" check says "Engine DB change (name)". That one file waits, in a pull request of its own; publish everything else now, and never tell the owner that a non-engine change is waiting for a cutover.

**Non-engine delivery: push, publish, verify and finish without waiting for `:55`.** Apply the maintenance cutover only to an actual engine replacement or a specifically identified dependency on new engine behavior. A Club Arena client using existing engine APIs, an unrelated pending engine release, and a generic engine-health check do not create that dependency. Required checks and normal client publication/live proof still apply.

Read [AGENTS.md](AGENTS.md) and [the operating law](docs/agent-policy/OPERATING-LAW.md), including immediate failed-deployment recovery.

Current owner instruction, September 17, 2026. This is the active publication procedure for local and cloud agents. It supersedes older root-only authority, numbered delivery queues, stop-after-push directions, retired local-build procedures and reliance on disabled agent autopilot.

## Own the whole assigned delivery

Each agent authorized to push and publish completes its own submission, protected merge, publication and live verification. All assigned workstreams may proceed in parallel. Do not wait for the restoration task or an unrelated task to finish. Preserve actual code/schema dependencies, required technical checks, transactional safeguards, maintenance boundaries and provider concurrency controls. Those controls handle competing production publications; do not add an agent-managed queue.

Use an owned worktree and branch. Recover the existing PR, unmerged work, applied migrations and valid verification evidence before changing anything. Preserve unrelated changes and shared checkouts. Reading these instructions does not authorize another development phase or expand the assigned scope.

## Push and protected merge

1. Commit the intended files with the normal repository hooks and configured Git identity. A change to a path in `.github/CODEOWNERS` needs a paragraph that begins `Security review:` in one of its commits or in the pull request body. Never force-push main, bypass hooks or disable required checks.
2. Push the owned branch through the configured authenticated Git transport. If the exact commit is already on its remote branch, reuse it.
3. Find the existing PR for that branch. Create one only if absent. Do not assume a PR helper is enabled, and do not depend on disabled autopilot or release-repair workflows.
4. As soon as the finished work is pushed and its PR exists, tell GitHub to merge it when it is ready: `gh pr merge <number> --squash --auto`. GitHub then merges the moment the last required check passes; if they already passed, it merges at once. Do this only when nothing more will be pushed. To hold the PR again: `gh pr merge <number> --disable-auto`. If the exported token is refused, use `gh`'s own login: `env -u GH_TOKEN -u GITHUB_TOKEN gh pr merge <number> --squash --auto`. Where a session has no way to arm it, hand the PR number to the session that can. This is GitHub's own setting on one pull request, chosen by the agent that owns it. It is not a watcher or the retired autopilot, and no workflow may do it.
5. Every browser check counts towards the one required check `Required browser gates`. Do not wait by hand for any other check to finish before merging. An unreadable result is unknown, not passing: read Actions run/job evidence through the authenticated REST API when another interface cannot.
6. If a required check fails, GitHub does not merge. Fix the actual blocker with the smallest correct change, using the last successful equivalent as the baseline, and push it to the same branch; the merge stays armed. Reuse successful evidence for unchanged source and inputs; do not add duplicate suites or run unrelated checks. The agent owns the merge once its assigned release is authorized; an additional restoration-owner handoff is not required.
7. Read back that the PR merged and which commit it became, then verify publication below. An armed merge is not a merge.

Merge queue (December 1, 2026): every workflow behind a required check also runs on `merge_group`, guarded by `__tests__/required-checks-run-in-the-merge-queue.law.test.mjs`. The queue itself is not on. GitHub offers merge queues only to organization-owned repositories, and this repository belongs to a user account, so adding the `merge_queue` rule to the `main: no rewinds` ruleset is refused with HTTP 422. Do not retry it unless the repository has moved to an organization. Until then, required checks run on each pull request against the main of that moment, so two pull requests that each pass can still break main together; check main after a merge.

## World Hub

The protected main merge triggers the existing Vercel Git integration for **hub-vanguard**, project **prj_op66GkZyZcygXQKm76iyycfVFAQx**. Vercel builds from source and publishes production. Keep that integration enabled and use that existing project.

For a trusted verification command that needs provider variables, run `bash /absolute/path/to/World-Hub/scripts/vercel-safe.sh env run -e production -- <command>` from an empty task directory. The helper targets the existing project by ID. Never run project setup or link the scratch directory. Keep credentials out of files and logs.

Confirm the production deployment is **READY**, its Git commit is the intended protected revision, and **https://smarter.poker/api/health** reports the deployed commit. Verify the affected behavior as well as the version.

Do not substitute a local/prebuilt deployment, deploy hook, separate Vercel project, old shared-clone push script or background push service. Club Arena client changes do not require a World Hub rebuild.

## Club Arena client

The protected main merge triggers **publish-club-arena.yml**. GitHub builds and checks the client, and the existing publisher installs it on Hetzner's static origin with its immutable asset safeguards.

Require successful publication and matching client revision/build provenance at both:

- **https://ca-static.smarter.poker/build-info.json**
- **https://smarter.poker/hub/club-arena/build-info.json**

Record the actual publisher run and selected revision. Preserve the origin's append-only assets; do not create a second publisher or copy the bundle into World Hub.

## Club Arena engine and other changed components

For engine changes, use the existing **stage-engine-release.yml** followed by **auto-deploy-hetzner.yml**. Preserve the hosted engine checks, production-door checks, Hetzner build, maintenance cutover, concurrency, sealed receipt and applicable post-deployment verification.

Record the staging run, selected runtime component revision and receiving engine release run. The runtime component revision can differ from a later documentation-only main revision. Confirm the expected component revision at **https://engine.smarter.poker/health** together with the existing release proof. A health response alone is not proof that the changed feature works.

If the assigned change includes monitoring, use its existing **deploy-monitoring.yml** route and final loaded-configuration verification. If it includes a database change, qualify and apply the exact migration through the configured authorized installation path, then read back the installed state and migration history. A merged migration file is not an installation. Do not replay installed migrations or assume an engine deployment applies them automatically. Preserve any actual application compatibility/cutover prerequisites.

## Concurrent deliveries and completion

Continue other authorized work while provider jobs run. Keep the exact pending run/revision and inspect the result afterward; do not create a watcher, scheduler or repair loop. A provider may serialize a shared production resource or publish a newer protected revision containing several agents' changes. Record the actual selected revision and prove it contains your merged change; do not force an older revision over a newer release merely to obtain a matching number.

Report the PR, merged revision, applicable checks, installation evidence, successful publisher/deployment, actual live revision and affected-behavior result. Keep submitted, tested, merged, installed, published and verified live separate. Never claim the entire delivery is complete from a push or green build alone. Six minutes remains a performance target, not a guaranteed duration.

The restored production builds use GitHub, Vercel and Hetzner; reasonable provider compute is authorized. The M3/SSD can hold source and owned worktrees. Do not reactivate retired custom/local pipelines, release watchdogs, repair loops or the removed external error-telemetry integrations. A self-hosted build upgrade requires a later explicit owner instruction.

On the owner's Mac, also read /Users/smarter.poker/Documents/AGENTS.md and /Users/smarter.poker/Documents/AGENT-HARDENING-STANDARD.md. Preserve later owner instructions and the assigned scope. Never print credentials or copy values from .env files into commands or documents.

## Failed or interrupted deployment

Follow the operating law's failure classification immediately. Repair build/test/preflight failures without waiting for a maintenance hour; reattach to an unknown owning operation; verify or recover missing proof without restarting a healthy deployed version. A cutover needs the existing durable maintenance certificate and full proof/rollback budget. Record failure, fix-ready, retry submission, admission and verification times separately. The additional certified engine recovery opportunity is a required implementation improvement, not a capability supplied by these Markdown changes. Do not extend a freeze or reduce safety reserves to force a retry.

## Publication timing

Push ready changes, run checks, complete protected merge, build and stage as soon as their prerequisites pass, throughout the hour. Do not hold these stages until `:55`. World Hub and Club Arena client publication have no hourly gate. Only game-engine activation uses its certified maintenance window; the immutable image must be prepared beforehand, followed by immediate live identity, behavior and rollback-budget verification at cutover. Commander and shared-package delivery retain their own component rules above. See the operating law for failed-attempt recovery.

## Before submission

Run the applicable local prechecks on the final candidate before push, as required by `docs/agent-policy/OWNER-POLICY.md`. Include source contracts reading changed Markdown/workflows/scripts and qualification manifests, not only imported-code tests. Resolve missing or stale owned dependencies and actual failures before submission; never defer an available local check to the first hosted run. Record exact input and results in the task checkpoint. Hosted CI, protected merge, publisher admission and applicable live proof remain mandatory.

## Access prerequisites and continued ownership

Push before you wait on a person (2026-12-11). Before any step that waits for the owner or another person (a sign-in confirmation, an approval, a question), commit and push every finished change to its owned branch and record the head SHA in the PR or checkpoint. On 2026-12-10 an agent integrated the signup and message notification repairs, then stopped at a GitHub "Confirm access" prompt with the integrated commit only on its own machine; the next agent could not reach it and rebuilt the integration from the pushed branches. Work that exists only in one session's checkout is not handed off.

Check required provider access, reporter identity and secret-store metadata before dependent hosted work. Follow the owner policy for necessary credential repairs without another human approval. A missing input or tool-required handoff applies only to the steps that require it: continue local checks, integration, other running checks and independent publication yourself. Do not stop at a pending question or intermediate milestone; retain the exact owning operation and finish all executable work. Never print secrets or substitute a different reporter to satisfy a trusted check.

The pre-push hook takes a few seconds and runs no tests (owner order, December 27, 2026): the branch is still open, the pushed revision is the one on disk, and the changed files parse. Never add a test, a Python script or a scan of the whole tree to it. GitHub runs what the change can break: `scripts/ci/change-tier.mjs` calls a change simple (one build, one job) or full (money, sign-in, the database, every page, the checks themselves), and the check "What this change touches" says why. A new test needs no line in a workflow: list it nowhere and it runs by itself.
