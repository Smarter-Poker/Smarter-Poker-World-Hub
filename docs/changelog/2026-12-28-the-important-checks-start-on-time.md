# The important GitHub checks start on time (2026-12-28)

**What was wrong.** GitHub drops most scheduled runs of the Club Arena repository. Measured for December 27:

| Check | Should run | Ran |
| --- | --- | --- |
| Production audit (live matches main, main is green, database changes have files) | 24 | 5 |
| Security audit of the database functions | 25 | 5 |
| Estate rules | 6 | 3 |

World Hub's own scheduled checks all ran, within five minutes of their time, so nothing moves for them.

**Why.** GitHub does not promise scheduled runs and thins them out on a busy repository. Nothing on our side can change that.

**What changed.** Open Claw, which keeps time, calls `/api/internal/scheduled-github-check?check=<name>` at the minute each workflow already names. The route sends the `repository_dispatch` the workflow already accepts. It takes three names and nothing else, sends one request, and never retries, repairs, publishes or releases. GitHub's own schedules stay as a backup.

If a check cannot be started three hours running, Open Claw pages.

**Credential.** `GH_PAT`, already in this project's production settings and already used by the provider account watch. It must have write access to the Club Arena repository, which is what GitHub asks for a `repository_dispatch`. GitHub answering 401 means it expired; 403 or 404 means it lacks that access.

**Turning it on.** Merging this file set does both parts: Vercel publishes the route, and `deploy-openclaw.yml` publishes the dispatcher, because `scripts/openclaw-cron-dispatcher.py` changed. The first runs may reach the route before Vercel has published it; one or two failures do not page.

Pinned by `__tests__/the-important-github-checks-start-on-time.law.test.mjs`.
