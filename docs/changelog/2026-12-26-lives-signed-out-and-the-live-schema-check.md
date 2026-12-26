# Lives For Signed-Out Visitors, Four False Successes, And A Check Against The Live Database

| What A Visitor Or Player Saw | What Was True | Cause |
| --- | --- | --- |
| "No Lives Yet" when signed out | 11 posted recordings | The read joined `profiles`, which a signed-out visitor may not read, so the whole read was refused; the error was ignored |
| "Stream not found" on joining a live stream signed out | The stream was live | The same join in `LiveStreamService.joinStream` |
| A Friends or Store setting that looked saved | Only this browser had it | It was written to the browser first and the account's refusal was unhandled |
| "Report submitted" for a page | Nothing kept | The route logged the refusal and answered success |
| A saved post that vanished, then came back | Still saved | The refusal was logged and the card removed anyway |
| "Reported" on a hand | Nothing kept | The same |
| A message to a home game host that went nowhere | A conversation with nobody in it | A refused participant write was only logged |

The Lives and settings repairs were written on October 20 (#2512) and never merged.
They were found while clearing old pull requests; joining was still broken in both.

**The tutorial count.** New Player Screens said 2 tutorials. Every referred player who
got past the offer had been given one: only the no-code page recorded it. The server
now records it at the one place every start passes, `/api/hub/claim-tutorial`.

**The notification ask.** A brand-new account is asked after its first hand, not twenty
seconds after landing. A Not Now given to a stranger blocks the ask for a week.

**A check against the live database.** Pull requests are checked against a copy of the
schema, which goes stale the moment production changes. `the-app-matches-the-live-schema.mjs`
reads production itself every four hours (`hub-live-check.yml`, job `live-schema`). Run
against this morning's schema it names every column that was missing then.
