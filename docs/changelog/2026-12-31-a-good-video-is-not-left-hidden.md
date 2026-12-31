# A good video is not left hidden (2026-12-31)

**What was wrong.** 17 poker and slots Reels were hidden from players although their videos play. The nightly publisher
also failed on December 31 (alert 466441).

**Why.** When a video fails its check, its Reel is hidden. When a later check passes, only the catalogue is marked good.
The publisher then saw a recent good check and treated the Reel as up to date, without looking at whether it was public.

**What changed.** `scripts/video_library_to_reels.py` reads whether the Reel is public. A hidden Reel of a good video is
checked and published again, ahead of routine renewals. A Reel on a reconciliation hold, or with a confirmed playback failure, stays hidden.

Test: `__tests__/test_video_library_publisher_resume.py`.
