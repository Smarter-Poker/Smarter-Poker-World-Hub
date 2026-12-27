# One magazine fault, one page

Read on production, December 25, 2026, 02:28Z. Alert row 463786.

The strategy desk's write-ups were refused for length from 00:41Z until World Hub #4742 to #4744 were live.
The refresh was retried by hand while that was being fixed. Each failed retry paged the owner's Messenger
and phone:

| page | failed run | message sent |
| --- | --- | --- |
| 906 | 00:41:14Z | 00:45:40Z |
| 911 | 01:09:01Z | 01:10:40Z |
| 912 | 01:12:50Z | 01:15:41Z |
| 917 | 01:37:29Z | 01:40:40Z |

The alert store held one alert for all four, because it opens one per problem. The page used the time of the
failed run as its key, so each run was a new page. In 30 days no other rule of this pager paged more than twice.

The page is now keyed by the last clean run, so a failing streak is one page however often it is retried. A
refresh that stays broken for 13.5 hours still sends its separate "going stale" page, then one a day.
