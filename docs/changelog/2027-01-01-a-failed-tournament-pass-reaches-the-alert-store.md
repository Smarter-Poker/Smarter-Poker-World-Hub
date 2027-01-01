# A failed tournament schedule pass reaches the alert store

**What was wrong.** `scripts/tournament-schedule-daemon.py` reported a failed pass only to a public `ntfy.sh` topic.
Nothing was written to `operational_alert_events`, so the fleet that fixes alerts never saw one, and a recovery was only
a line in a log on the Mac. `scraper_metrics` holds 24 partial passes in the 45 days to January 1, 2027, the latest on
December 31 (`write_failures=2`). The alert store holds none of them.

**What changed.** A failed or partial pass is recorded through `scripts/operational_alerts.py`, as the charity and tour
collectors already do, with the fleet's `target_task_id`. The next clean full pass ends it, also after a restart. A
pass over chosen venues ends nothing. The `ntfy.sh` post is gone. If the store cannot be reached the collector logs it
and keeps collecting.

**What did not change.** The Open Claw check that says a collector has stopped.

**Live only after** the Mac collector runs a release that contains this.

**Not touched.** `scripts/pnm-freshness-watchdog.py` also posts to that topic. It was retired on October 17 and nothing
schedules it.
