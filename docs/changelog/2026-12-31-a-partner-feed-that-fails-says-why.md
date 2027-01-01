# A partner feed that fails says why

GemiAd's task list did not load on the mornings of December 28 and 30. The alert gave no reason, and the
partner row said "ok" with no error and 0 offers.

Every adapter is asked to call `onIncomplete(reason)` when a partner's answer is missing. GemiAd, Torox and
MyLead did not. A refused, slow or unreadable answer came back as an empty list.

Now each of them names the failure (for example `gemiad_rate_limited` or `torox_timeout`). The sync stores
it in `micro_task_providers.last_error` with health `no_answer`, and the morning alert includes it. A partner
that really has no tasks is still "ok". Players see no change: the last good list is still kept for two days.

This does not repair GemiAd's feed. The next failure will say what to repair.

Alert rows 465012 and 465954. Test: `__tests__/a-partner-feed-that-fails-says-why.law.test.mjs`.
