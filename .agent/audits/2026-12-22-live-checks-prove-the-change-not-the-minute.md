# Live Checks Prove The Change, Not The Minute (2026-12-22)

**Bankroll and Social Feed live checks failed twice on a healthy site.** They
required production to serve exactly the pinned commit, before and after the
run. Merges land several times an hour, so a newer deployment was often live by
the time the browser was installed. The rule is now "serves the pinned commit
or one that contains it", answered by GitHub's compare API
(`e2e/fixtures/servedRevision.mjs`). An unreadable answer fails.
Pinned by `__tests__/a-newer-deployment-still-proves-the-change.law.test.mjs`.

**The nightly Academy check had never walked the Academy** (issue #3904). It
needed a password a person had to invent, install and store. Nobody did, and
the four newer fixtures had already stopped using passwords. The learner is now
created without one by a manual run with `identity_setup`, and each run mints
one session in a step that alone holds the service credential.

**The full Chromium and WebKit suite blocked nothing.** It caught the lost-draft
defect in Safari and that change merged anyway. Of its last 37 finished pull
request runs, 10 passed (about 23 minutes each), 25 were superseded and 2 failed
within 6 minutes. It now runs in the merge queue and is on this repository's
expected list; the GitHub ruleset itself still has to name it, which only the
owner's own GitHub session can do.

**The live room camera was keyed by the whole address**, the pattern that
rebuilt the social page mid-typing. Nothing changes that address today; it is
now keyed by room and role, and the law scans every page and component.

**The Academy walk could never pass (2026-12-23).** It recorded `passed` in its
evidence file and returned nothing, so the nightly wrapper read "status unknown"
and filed a defect. The wrapper's tests used a fake walk that did return a
result. The walk now returns its report and the real file is pinned.
