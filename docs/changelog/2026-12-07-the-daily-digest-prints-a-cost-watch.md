# The daily digest prints a Cost Watch card (2026-12-07)

The Club Arena database now returns a `cost_watch` block in
`fn_sp_daily_digest` (Club Arena migration 20261207170249): the previous
Chicago day's total hands, hands with and without a person, cash and
tournament hands, satellites dealt with no person, cash table hours against the
designed limit, database size, the change log written that day, and one line
naming the largest change for the worse above 15%. Each figure arrives ready to
print beside the day before and the same weekday last week.

`src/lib/dailyDigest/render.mjs` prints those rows as sent, in a "Cost Watch"
card under Platform Health (HTML) and a COST WATCH block (text). Nothing is
computed in the renderer, so the email and the database cannot disagree. A
figure that got worse is red; a failed nightly cost read is said, not hidden.

Until the database carries the key the card is simply absent: this change is
safe to publish before or after the Club Arena migration installs.

Test: `__tests__/daily-digest.test.mjs`, "the cost watch card prints the
database rows as sent, the worse ones in red".

Undo: revert this commit. The card disappears; the digest is otherwise
unchanged.
