# 462783: the magazine's daily refresh did not finish (2026-12-22 23:20 UTC)

`cron_health_log` magazine-daily-refresh: "feature wire: github Smarter-Poker/Smarter-Poker-Club-Arena: http 422; feature
wire writer answered 400 | own words: ... 400 | strategy desk: ... 400".

1. **422, fixed.** Club Arena's owner is now `Smarter-Software-PIQ`. GitHub redirects the old name for ordinary requests
   but refuses it in a search. Checked shortly after 23:30 UTC: `repo:Smarter-Poker/Smarter-Poker-Club-Arena is:pr is:merged`
   returns 422, and the same search under `Smarter-Software-PIQ` returns 11,836. Since the rename the magazine has seen no
   Club Arena change.
2. **400, cause not known.** All three writer jobs share one Anthropic call and all were refused. The code kept only the
   status and threw away the provider's message, so a rejected request and an empty balance look the same. The run now
   reports that message. This does not repair the writer.

`__tests__/magazine-feature-wire-names-its-failure.law.test.mjs`: 0 of 3 pass on `6d2f8db19`, 3 of 3 pass with the fix.
Not tested: the production GitHub token's access to the repository under its new owner.
