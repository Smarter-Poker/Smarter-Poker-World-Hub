# Google is told only what was stated (January 2, 2027)

Found beside the charity headlines (2027-01-02-a-headline-is-not-a-charity-event.md): places that
answered an empty field with a value of their own.

| Page | What it told Google when nobody stated it | Now |
| --- | --- | --- |
| `/league/<code>` | an event on January 15, 2027, or on the day the row was last saved, in "United States" | no event |
| `/hub/commander/leagues/<id>` | a season from January 1, 2026; league nights without a day on that same day | no event |
| `/daily-tournaments/<state>/<city>` | a price of 0 when no buy-in is on file (none today: the 13 rows at 0 are freerolls, a stated 0) | no price |
| `/clubs/<slug>` | the same price of 0 | no price |
| `/hub/venues/<id>` | 12:00 noon when the start hour is not on file | the day alone |
| Commander discovery pages | the day the row was created as the event's day | no day |
| `/poker-series/2027/<tour>` | January 1 to December 31, 2027 for every tour | no dates |
| `/freerolls` | our own daily freerolls ending December 31, 2026, so since January 1 all five read as over | the year we are in |

For half an hour on January 2 the first version of this (#5531) also dropped the 13 freerolls' true
price of 0. The rule asks whether a buy-in is on file, not whether it is above zero.

Nothing was unpublished. Every page still shows what it showed; only the data for search engines changed.

Also here: `/api/og/tool-card` read a trivia result with no time limit and once waited 300 seconds.
It now waits 2.5 seconds, like the other share images.

Guards: `__tests__/google-is-told-only-what-was-stated.law.test.mjs`,
`__tests__/a-share-image-never-waits-for-ever.law.test.mjs`.
