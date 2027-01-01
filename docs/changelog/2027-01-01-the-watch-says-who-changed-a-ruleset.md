# The Watch Says Who Changed A Ruleset (2027-01-01)

**What was wrong.** On December 27 one more required check was added to this repository's ruleset by the
GitHub account every agent signs in as. The provider account watch reported it as a critical change and
could not say who made it, because it never asked.

**What changed.** Each ruleset item now carries `made_by`: when each version was made and by which
account, from GitHub's ruleset history. It is not part of the fingerprint. Club Arena migration
20270101194500 uses it to record, instead of page, a change our own account made that loosened nothing.
When the history cannot be read it is null, and the change is told as before. That read is kept apart from
the watched endpoints, so a refusal raises no coverage alert.

**What keeps it fixed.** `__tests__/provider-account-watch.test.mjs`.
