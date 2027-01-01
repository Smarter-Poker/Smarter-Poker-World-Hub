# The Monday rakeback job no longer fails while the weekly close is still paying

**What happened.** `/api/cron/rakeback-period-settle` answered 500 again on Monday, December 28 at 10:30 UTC, after #4553 fixed its first false failure. No player was missed: all 1,225 periods of that week (202,280.42 chips) were paid by 10:35.

**Cause.** The database pays each week itself, one book at a time. It was still working through the last small clubs when this job asked. The settle function then answers `skipped: already_running`; the job ignored that, saw the periods still unpaid and called it a failure.

**Fix.** Periods from the week that has just ended are left to the close while it says it is working, and the answer counts them as `left_to_weekly_close`. An older unpaid week, a refusal, or a skip for any other reason still fails the job.

**Hardened January 1.** The periods left to the close are counted again at the end. The first version used the opening list, so periods the close paid in the meantime could hide an older unpaid week.
