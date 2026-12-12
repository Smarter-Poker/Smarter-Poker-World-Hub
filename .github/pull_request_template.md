## Description
<!-- Brief description of what this PR does -->

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Performance improvement
- [ ] CI/CD improvement
- [ ] Documentation update

## Checklist
- [ ] TypeScript compiles without errors (`npx tsc --noEmit`)
- [ ] Build succeeds (`npm run build`)
- [ ] Tested locally on smarter.poker
- [ ] No console errors introduced
- [ ] No new `alert()` calls (use toast system)
- [ ] Supabase queries use `.maybeSingle()` not `.single()`
- [ ] No raw `createClient()` at module scope (use `getSupabase()`)

## Auth-Critical Path Checklist
*Required if this PR modifies any of: `pages/auth/**`, `pages/api/auth/**`,
`middleware.ts`, `config/geo-blocks.json`, `next.config.js`, the auth-trigger
functions, or the `__tests__/auth-routes-exist*` / `signup-hardening*` tests.*

The Sentinel Tripwire workflow will auto-comment if you touched any of these.

- [ ] I ran `node --test __tests__/auth-routes-exist.test.mjs __tests__/signup-hardening.test.mjs` locally and all 9 pass
- [ ] If I changed `geo-blocks.json` or `middleware.ts`, I added a test that proves `/auth/*` is still reachable from a restricted-state region
- [ ] If I removed a guard, I added a replacement that protects the same failure class
- [ ] If I touched a trigger function, I queried `signup_health_view` after to confirm `errors_1h = 0`
- [ ] I read `docs/SIGNUP_RUNBOOK.md` and understand the historical failure modes
- [ ] Auth-Owner has been requested as a reviewer

## Security review:

<!-- REQUIRED when this pull request touches a path listed in .github/CODEOWNERS
(migrations, auth and sessions, money, workflows, headers, engine settlement,
lockfiles). The sensitive-paths-reviewed check fails without it. Name what you
checked: who can call the changed code, what it can move or expose, which
grants, policies or guards apply, and which test proves the refusal. Leave the
section out (or write "not applicable") only when no listed path is touched. -->

<!-- INDEPENDENT REVIEW (2026-12-11): for money, sign-in / sessions / second
factor, roles and permissions, .github/, the CI guardrails, and migrations whose
change touches those, the section above is not enough. A DIFFERENT agent session
(not the one in this PR's Claude-Session / Agent-Session commit trailers) reads
the diff and comments, on its own line:
  Independent security review: ACCEPT <current head SHA> - session <its session id>
Every push needs a fresh review of the new head; then re-run the job. Active
outage only: "Emergency security review override: <head SHA> - <what is down
and why it cannot wait>" passes and is recorded with who used it; the
independent review is still owed afterwards. Rules:
scripts/ci/independent-security-review.mjs. -->

## Screenshots
<!-- If UI changes, paste screenshots here -->
