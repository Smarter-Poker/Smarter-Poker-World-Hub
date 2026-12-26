# A match in play is not a late settlement

Alert 464159 (7:45 AM Central, December 26): the Trivia economy audit reported one settlement past its limit.

**Why.** Nothing was late. The check counted five minutes from when a match's stakes are locked, which is when it starts.
Players have 30 minutes. The nightly PvP check leaves a match unfinished on purpose, and that match was 20 minutes old.

**Fix.** Migration `20261226150500`: a match still in play falls due an hour after its deadline, when the hourly sweep has
had its turn; a finished one when it finished. The limits, tournaments and every other finding are unchanged.
