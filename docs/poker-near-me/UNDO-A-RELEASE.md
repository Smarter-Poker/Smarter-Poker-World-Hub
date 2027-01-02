# Undo A Poker Near Me Release

One release is one commit on `main`, so one release can be taken out without touching anybody else's.

## The usual way (about 35 minutes, affects only that release)

1. Find its commit: `gh pr view <number> --json mergeCommit -q .mergeCommit.oid`
2. `git fetch origin main && git checkout -b claude/pnm-undo-<number> origin/main`
3. `git revert --no-edit <commit>`
   - A conflict in `docs/poker-near-me/WHY-IT-BROKE-*.md` or `supabase/history/installed-after-baseline.json`: keep what is on `main`. Those files only ever grow.
4. Put the migrations back: `git checkout origin/main -- supabase/`. What is installed stays installed; an undo never edits history.
5. `npm run check:pnm -- --quick`, push, open the pull request with a "## Security review:" section, and turn on auto-merge.

## When the whole site is down (about two minutes, takes out everybody's latest release)

Vercel, Deployments, the last good one, Instant Rollback. New releases stop reaching players until
somebody presses Undo Rollback there, so do the usual way straight after and then press it.

## If the database change is the problem

Every migration names its own ROLLBACK at the top. Write that as a new migration; never delete the old one.

## Practiced


- January 2, 2027: #5539 taken out on a practice branch in one step, no conflicts, all Poker Near Me tests passing. Not pushed.
