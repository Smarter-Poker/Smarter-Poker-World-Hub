# Micro Tasks, second build: why each fault happened (2026-12-25)

The list, launch, country and money faults are in `2026-12-25-micro-task-list-stays-true.md`. These are the rest.

| Fault | Why it broke | Fix | What stops it returning |
| --- | --- | --- | --- |
| A task could open in the Diamond Store with no start on record, so its payment could not be matched | The page opened the partner without waiting for the start, and also after a launch error | `openTask.mjs`: nothing opens until the start is stored | `the-earn-list-is-one-row-of-keys.law` |
| Links to one task opened Overview | The link was read only when Earn was the remembered tab | The link chooses the tab | same law |
| Partner profit counted a reversed payment twice, ignored held and capped income, and showed unknown income as zero | Settlement writes two `reversed` rows for one payment, and the page summed rows, not payments | Dollars come from the credit row, Diamonds from the reversal row. Unknown stays unknown | `partner-profit-counts-each-payment-once.law` |
| Offery web tasks showed an empty frame | Their site was never on the browser's frame list, and the launch check kept its own idea of what can be framed | One list for both. A task the frame cannot show opens in its own tab from a link the player taps | `a-task-opens-where-it-works.law` |
| Web tasks that refuse frames were hidden for good | Hiding was the only answer before a tab existed | The rule is deleted | same law |
| A screenshot of a few megabytes crashed the shared picture check (found before release) | One expression matched the whole picture and keeps a step per character | Only the header is matched. The rest is searched for one bad character | `micro-task-proof-phone-and-reminders.law`, with a 9 MB picture |
| CPX: a player's own link could have served as a payment (no keys are set, so nothing was exposed) | CPX signs both with the same rule | A player id is never a transaction | `every-partner-practice-run.law` |
| The balance check in CI failed at random | It sorted two payments that race by the time each began | It checks that every payment starts from a balance another one left | the test itself |
| Easy task offers never reached a player who had been paid once (found before release) | The first version read only `starters`, which are empty after one payment | Starter, then a pick from what they finished, then the first easy task for the device | Club Arena `tasks-come-at-the-right-moment.law` |

Not proven here: a real partner payment on the new pages, a real push, and one RapidoReach survey from start to payment. RapidoReach stays off until then.

## The live check was left behind (2026-12-25, night)

| Fault | Why it broke | Fix | What stops it returning |
| --- | --- | --- | --- |
| Three Earn Diamonds live tests failed on phone and desktop from the first run after #4808, on a page that was right | They pressed the card's first button (now Save), looked for the removed Resume banner, and waited for the payment notice to leave by itself (it now waits for Dismiss). The live check only runs after a release, so the merge could not see it | The three tests follow the approved page | `the-earn-list-is-one-row-of-keys.law`: every word the live check looks for must still be drawn by its component |
