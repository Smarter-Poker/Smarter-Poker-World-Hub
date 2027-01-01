# A Failed Facebook Sign-In Is Checked Twice (2027-01-01)

**What was wrong.** The Facebook canary runs once a day, at 7:23 AM Central. One bad answer was the verdict of
the day, and a second failure in a row could only be known a day later. So a broken Facebook sign-in reached
the owner in the 8 AM list at best.

**What changed.** When signing in itself fails, the same run waits 15 seconds and tries once more. If that
works, its answer is the report. If it fails again, the alert carries `failures_in_a_row: 2`, and Club Arena
migration 20270101213000 sends it to the owner at once. The two callbacks Facebook posts to, the home page
tags and the invite checks are not signing in: they are reported as before. No job was added.

**What keeps it fixed.** `__tests__/a-failed-facebook-sign-in-is-checked-twice.test.mjs`.
