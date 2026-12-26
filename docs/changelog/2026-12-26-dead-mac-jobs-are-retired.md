# Dead Mac jobs are retired (2026-12-26)

Found while clearing dead background jobs from the owner's Mac.

| What was wrong | Why it happened | What stops it coming back |
|---|---|---|
| The Bravo estimator ran every 15 minutes from 2026-09-18 and never published a row. | It needs observed Bravo history, and the Bravo live scraper has been off by owner policy since 2026-08-01. Its empty result counted as healthy, so nothing flagged it. | `disabledScrapers.mjs` declares it off. The law test fails if a health route scores, or the watchdog restarts, a switched-off scraper. |
| Stopping it turned the public scraper health route "critical". | The public route kept its own hard-coded source list, separate from the admin route's off list. | One shared list, plus the rule to publish the entry before stopping a daemon. |
| A Mac cron job tried to sign in to Google every 3 hours and copy the session to the YouTube worker. The Mac's copy still targeted 5.161.49.206, compromised in August. | The rights-gated worker stopped using cookies, but the Mac job was never removed. A later fix in the repository never reached the Mac's copy. | The script, its installer and its LaunchAgent are deleted, and the worker safety test refuses their return. |
| Test runs wrote simulated failures into the Mac's real `openclaw-cron.log` and `video-library-to-reels.log`. | Both scripts opened `~/.smarter-poker` at import time. | An import now uses a private temporary directory. The law test imports both and fails if the home directory is touched. |

The running services are unchanged: they start as scripts and set `SP_LOG_DIR`.
