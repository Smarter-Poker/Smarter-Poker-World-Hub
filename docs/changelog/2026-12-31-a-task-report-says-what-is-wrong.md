# 2026-12-31: a task report says what is wrong, and a launch that opens nothing is noticed

Help Ticket HELP-9EDBC5C2 ("Blast it!") said only "The Player Reported A Problem With This Offer".

| What broke | Why | Now |
| --- | --- | --- |
| The ticket said nothing | The button filed a ticket on one tap. The server accepted a report with no words and wrote its own sentence | The button opens a sheet that asks what went wrong. The server refuses a report with no reason |
| "Click Time" was not a click | With no click on record the route used the time the page sent, which was the time of the report | Reported, Reported From (read from the Referer), Started, Times Opened and Starts On Record, all from our own records |
| A second report was lost | An open ticket answered "duplicate" and dropped the new words | New words are added to the open ticket once |
| The player saw no answer | It was written above the list, out of sight of the key pressed | It is written on the sheet |
| Club Arena launches opened nothing | Club Arena refused `openIn: 'tab'` and `market://` listings (its changelog, same date) | Fixed there. This route now sends a Play or App Store listing as its https page |
| Nobody noticed for five days | A launch the server approved counted as success | The click receipt records how the task was told to open, and the daily Micro Task health check tells the owner when two or more players' launches open nothing |

Pinned by `__tests__/a-report-says-what-is-wrong.law.test.mjs` and `__tests__/a-task-opens-where-it-works.law.test.mjs`.
`__tests__/fixtures/micro-task-launch-answers.json` is the launch contract; Club Arena holds the same file and proves it
opens every answer in it. Change both together.
