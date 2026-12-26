# The dead Commander rollup is off the Open Claw schedule

`/api/cron/commander-daily-aggregate` ran every day at 4 AM Chicago and answered 200 without storing anything: the worker filtered `poker_venues` on `status`, a column that does not exist, and took the error for "no active venues". Club Commander now stores each room's finished days inside its nightly cage reconciliation, which pages when a day cannot be stored (smarter-poker-commander #888). The job and its worker route are removed.
