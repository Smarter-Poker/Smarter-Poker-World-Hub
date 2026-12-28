# Every position lesson links a real chart (2026-12-28)

`/learn/positions/bb` linked `/tools/preflop-ranges/bb`, which answered 404. The chart lab has no
big blind page, because nobody opens from the big blind. The lesson now links a chart that exists, and
the middle position lesson, which had a chart and did not link it, links its own.

Why it broke: the link is put together from the lesson's address against a second list of seats
that did not match the charts. The before-merge link check reads written links only, and the live
check reads a sample, so it was found by luck six days later. A test now builds the link of every
position lesson and compares it with the charts that exist.
