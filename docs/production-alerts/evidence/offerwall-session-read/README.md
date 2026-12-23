# offerwall-session-read (2026-12-23)

`src/components/diamond-store/OfferwallEarnPanel.jsx` reached `main` in #4537 with a raw
`supabase.auth.getSession()`. CHECK C of `scripts/hooks/pre-commit-core.sh` refuses that call, so
any branch that had to commit a merge of `main` was refused too (#4540, 2026-12-22T23:04Z run).

The read was also outside the `try`: if it rejected, the panel stayed on "Loading Offer Walls...".

| tree | `browser-session-reads-use-auth-utils.law.test.mjs` |
| --- | --- |
| `main` b5bed42cc + test only | 0 of 2 pass |
| this branch | 2 of 2 pass |

## 2026-12-23: main fixed the panel itself

#4571 moved the panel to `getFreshAccessToken()` with a time limit and a Try Again button. This branch now keeps
main's panel unchanged. What it still adds is the CI rule: the test fails on `362a2d3d`, the commit before #4571,
and passes on main.
