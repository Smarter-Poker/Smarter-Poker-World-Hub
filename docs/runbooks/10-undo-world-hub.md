# 10: Put World Hub Back On An Earlier Release

Use this when World Hub's own latest release stops players: sign-in pages, the terms route or other `/api/*` routes. If the Club Arena client is at fault, use Club Arena's `docs/runbooks/players-locked-out.md` instead; `/hub/club-arena/*` is a separate publisher and does not move with World Hub.

Vercel keeps earlier production deployments of `hub-vanguard` and serves one again at once, without a build. The database does not go back with them, so check first.

1. **Pick a release.** List production deployments that can be rolled back to, newest first, and take the newest one from before the trouble. With the Vercel tools: `list_deployments` (team `smarter-poker`, project `hub-vanguard`, target `production`, state `READY`). Only ones marked as rollback candidates can be used. Note its deployment id and its full commit SHA.

2. **Check it against the live database.** On the ops Mac, from a World Hub checkout with current `origin/main`:

   ```bash
   node scripts/release/check-world-hub-undo.mjs <full sha>
   ```

   `GO`: no function or table it calls was taken away since that release, and its terms route accepts the terms the published Club Arena client sends. `NO-GO` names what is missing: take the next older release, or fix forward. `UNKNOWN`: treat as `NO-GO`. Any release before `b4fd1b170` (December 24, 1:09 PM Chicago) keeps its own list of terms and is refused once the client moves past it.

3. **Go back.** Vercel tool `request_rollback` with the project, the deployment id from step 1, and a description that says who and why; or `vercel rollback <deployment id> --scope smarter-poker`. Confirm `https://smarter.poker/api/health` answers and the next `table-socket-probe` run in `probe_heartbeats` is `ok` (it runs every five minutes and goes through sign-in, terms, lobby and a table).

4. **Record it.**

   ```bash
   node scripts/release/check-world-hub-undo.mjs <full sha> --record "<who>" "<why>"
   ```

5. **Come forward again.** After a rollback Vercel stops giving new production builds the domain. Merge the fix, wait for its deployment to be `READY`, then promote that deployment (`request_promote`, or `vercel promote <deployment id> --scope smarter-poker`). Until then every later merge is built and not served.

## Rehearse

Steps 1 and 2 change nothing and can be run any time. Never do step 3 as a test.
