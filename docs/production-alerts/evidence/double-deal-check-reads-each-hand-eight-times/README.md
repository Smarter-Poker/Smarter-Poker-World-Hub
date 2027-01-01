# The double-deal check reads each hand eight times

Alerts 462438, 462485 and 463050, and again 464934 (December 28, 04:52Z) and 465682 (December 30, 02:07Z), all `spin-sweep` with `double_deal_check_failed:57014`.

## It came back after a repair

Club Arena migration 20261223031647 made one join cheaper and was installed on December 24. The check still met its 8 second limit. Gateway log, `fn_detect_double_dealing`:

| 24 hours ending | calls that hit the limit | slowest that answered |
| --- | --- | --- |
| December 30, 18:20Z | 3 (in the 01:00Z, 02:00Z and 05:00Z hours) | 7,540 ms |
| December 31, 18:20Z | 0 | 6,942 ms |

## Cause

`spin-sweep` runs every 15 minutes and asked for the last two hours each time, so each hand was read eight times. In the evening those pages are no longer in memory.

Pages are estimated from row counts: about one per hand, 1.04 per Lightning hand formed (the function reads two more hours of those), and 2.7 per Lightning hand in the last 30 minutes for its players.

| run | hands, 120 min | hands, 45 min | pages before | pages after |
| --- | --- | --- | --- | --- |
| December 30, 02:07Z | 12,812 | 6,873 | 20,200 | 12,800 |
| December 30, 05:07Z | 14,373 | 3,725 | 21,500 | 9,000 |

At a quiet hour (December 31, 18:25Z, everything in memory) the whole call used 12,689 pages for 120 minutes and 9,935 for 45. The saving is smaller there because more of the work is the fixed part.

## Why 30 minutes of margin is enough

A hand is saved when it ends, so two overlapping hands are saved no further apart than the longer one lasted. Over 7,912 hands in three hours the longest took 188 seconds and the slowest save took 4 seconds.

## Not covered

The function reads two extra hours of Lightning hands, where the largest gap ever measured is 3 min 32 s. Shortening that needs a Club Arena migration. It is the next step if a call still passes 5 seconds.
