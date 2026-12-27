# A Check Can Raise Its Own Alert

The nightly Trivia 1v1 check failed on six nights (December 20 to 25) and no issue was opened.

| Fault | Why | Fix | Guard |
| --- | --- | --- | --- |
| The alert was never raised | `last night's` stood inside a single-quoted `printf`, so bash refused the whole step. The step runs only on a failure, so nothing showed it | The words carry no apostrophe | `every-workflow-script-parses.law`: `bash -n` over every script in every workflow |
| A right settlement was called wrong | The check wanted a score. A player who leaves forfeits, and a forfeit records none | A forfeit must have no score; anything else must have one | the Trivia proof law |
| The same match was read every night and none was played | The check stopped at the old match, so it never left a new one behind | The old match's failure is kept and thrown after tonight's games | same law |
| The Video Library width check failed on a page that fits | It measured once, before the stylesheet applied (the page is opened with `waitUntil: 'commit'`) | It waits for the width to settle, as the footer check beside it does | A page that is really too wide still fails |

Match 417c3d03 itself was settled correctly: a forfeit, 34 minutes after its deadline, 10 Diamonds lost by the player who left.
