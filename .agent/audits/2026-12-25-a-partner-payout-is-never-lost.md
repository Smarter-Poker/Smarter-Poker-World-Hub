# A Partner Payout Is Never Lost (2026-12-25)

| Fault | Cause | Fix |
|---|---|---|
| A real 10 Diamond reward was lost on 2026-12-22 | The database refused it six times, the partner stopped, and the only copy of the message was the partner's | Verified messages are stored before settling, and the live path settles what is left |
| A stored credit settled after its own reversal would have been paid | `fn_offerwall_settle` records an early reversal as `reversal_without_credit` and then accepts the credit | A reversal waits while that partner has an unsettled credit for the player |
| A reward could be taken back after it was spent | Partners reverse days later and every credit paid at once | 5,000 Diamonds or more is held 7 days |
| One launch counted as two starts | The page writes a start and a click, and `learn.mjs` counted both, for every open | Distinct players |
| A task was hidden while players were in the middle of it | With no result yet, the success rate was credits over starts, so 0 | Only players who have had time to finish are judged; no result is unknown, not 0 |
| Gambling products were listed | The gates looked for category words. "Worldwinner", "Modern Spin Quest" and "OG.com" have none | `competitors.mjs`, in both gates |

Activity rows store the offer id both as `offerwallgg:9` and as `9`. Any lookup by offer id must match both.

Pinned by `__tests__/a-partner-payout-is-never-lost.law.test.mjs`, `__tests__/offerwall-payout-safety-postgres.test.mjs` and `__tests__/micro-task-engine.test.mjs`.
