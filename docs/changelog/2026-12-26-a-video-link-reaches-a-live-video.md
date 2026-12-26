# A video link reaches a live video

Live SEO Contract failed on main at 07:03 UTC on December 26 (run 51912528112):
a watch page linked to a video whose address redirected to the library.

**What the other failures were.** Of the 40 latest runs, 25 failed. The other 24
were all one venue page linking `st.-petersburg`, fixed in #4830. This was the
only one about a video.

**Why it broke.** The page was not wrong. The watch page lists related videos
with the same rule it uses to decide whether a video is in the library, so a
page never links to a video that is already gone when it is drawn. But the live
check collects its links first and follows about 800 of them afterwards. This
run started at 07:00:18 UTC, as the daily 07:00 video re-check began. The video
fits one that left the library between the two reads: minutes later its page no
longer linked to it. The check compared two different moments and called the
difference a broken link.

**Fix.** When a watch link answers "not in the library", the check reads the page
that had the link again. If the link is gone and the page still lists other
videos, the run prints that the video left and carries on. If the link is still
there, the check fails as before. Every other link, status and destination fails
exactly as before.

**How it is held.** `__tests__/a-video-link-reaches-a-live-video.law.test.mjs`
runs the check against a small pretend site for each of those cases, and requires
every file that reads the public video catalog to ask both halves of the watch
page's rule. The two reads of a player's own saved videos are named exceptions.
