# Earn Pages Tell The Truth

| Fault | Why | Fix | Guard |
| --- | --- | --- | --- |
| Editing a survey answer in Settings erased it and said "Answers Saved." | A choice was edited as raw JSON text, and the server cleaned a wrong shape down to nothing | Settings shows the real choices and sends only what changed; the server refuses an answer it cannot keep whole | `player-survey-quality`, `player-survey-placement.law` |
| Answers that could not be loaded read as "No Player Survey Answers Yet" | The response was never checked | It says so, with Try Again | `player-survey-placement.law` |
| The credit message asked about another task, and its stars did nothing visible | It named the newest finished task, whatever had paid; the result was drawn only in the task sheet | It asks only about the task this payment finished; the stars light and the result is shown | `micro-tasks-tell-the-truth.law` |
| A payment taken back read "+500 Diamonds" | Every finished row got a plus | Only Diamonds that arrived do | `micro-tasks-tell-the-truth.law` |
| One player's started and saved tasks were shown to, or sent up for, the next player on the browser | The keys named no player | Each key carries the player | `the-earn-list-is-one-row-of-keys.law` |
| A history that could not be read looked like an empty one | The feed's word for it was not read | `historyKnown: false` keeps what is on screen, or says so with Try Again | `the-earn-list-is-one-row-of-keys.law` |
| Titles and prizes on /hub/promotions were near-white on a white card; a failed refresh hid the list; an empty search said there were no promotions | Inks were left from a dark design, and one branch answered three cases | Readable inks, the list stays, Try Again, and "No Promotions Match" | `house-ads-hub-promotions` |
| Green and yellow were used as decoration | No law read these files | Ice blue and slate | `the-earn-list-is-one-row-of-keys.law`, `house-ads-hub-promotions` |

Tasks saved in a browser before they were kept per player go once to the first player who opens the list there.
