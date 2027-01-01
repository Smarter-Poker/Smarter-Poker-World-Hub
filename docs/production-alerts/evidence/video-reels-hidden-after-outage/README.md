# video-reels-hidden-after-outage

Alert 466441: `/cron/video-library-reels` failed its run of 2026-12-31 07:00Z with exit code 1.

All reads were read-only, on production, on 2026-12-31 between 09:16Z and 09:22Z.

## What the run did

| | December 30 | December 31 |
| --- | --- | --- |
| Database calls that did not answer 200 | 0 | 0 |
| `publish_video_library_reel` calls | 397 | 387 |
| Videos in the final visibility check | about 400 (4 pages of up to 100) | 4,326 (43 pages, the last of 26) |
| Exit | 0 | 1 |

At 06:00Z on December 31 the YouTube Data API refresh re-dated 3,967 catalogue videos. On the three days before it
re-dated 71 to 309. The publisher counted each one as already current and added it to its visibility check.

## The Reels that check could not find

17 Reels are private although their video is verified, nothing holds them and no failure is open. Four of them were
re-dated at 06:00Z, so they were in the check: `iDQrDO4qC4A`, `IGYA_OwBpYY`, `KmTq7HjkvlU`, `WknjmHKaMg0`.
Each was last changed between November 26 and December 3, and its failure record was resolved later.

The host's log and evidence file are not readable from the session that wrote this. That these four caused the exit is
inferred: every database call succeeded, and the code exits 1 when a checked Reel is private. The other reasons for
exit 1 that this session could not exclude are a failed checkpoint write and too many inconclusive YouTube answers.

## Test

`__tests__/test_video_library_publisher_resume.py`: 49 of 49 pass. On the old script the two new tests fail.
