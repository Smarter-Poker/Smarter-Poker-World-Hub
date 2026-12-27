# Autopilot is deleted (2026-12-24)

Agent Autopilot is gone. The owner retired it on 2026-09-17, and it had been dead since 2026-12-02, when GitHub began
refusing `pull_request_target` in public repositories by default: 2,500 or more runs ended `startup_failure`, with no
job, no log and nothing red that anybody reads. It was not missed: over the 120 most recently merged pull requests
the median wait between the last required check and the merge was 2.3 minutes, because agents merge their own work.

Switching the event back on was the other option and was rejected: that event runs with this repository's secrets on
behalf of a pull request, which is why GitHub now blocks it.

`tests/unfinished-work-is-never-auto-merged.test.mjs` fails if any workflow merges a pull request, arms auto-merge,
or waits for an event GitHub refuses to deliver.
