# 2026-12-25: The table probe is now the all-day player check

## Why

On December 24 every player who had to accept the terms was locked out from 4:24 to 8:12 AM Chicago. The published client asked for terms the database refused. `/api/cron/table-socket-probe` signed in and opened a table every five minutes the whole time and stayed green: it never read the client players were given and never accepted its terms.

## What changed

The same probe, on the same schedule and account (no new job, host, account or cost), now goes through every door:

1. signs in;
2. reads the page and scripts players are served, and the terms revision in them (`published_client`);
3. sends that revision to the accept endpoint (`accept_terms`);
4. opens the club lobby as the player (`lobby`);
5. asks the seat door for a seat with 0.01 chips and requires the "below table minimum" refusal (`seat_door`);
6. watches a table with no person seated until it moves (`socket`), then leaves.

Two failures in a row open one critical `PlayerCheckFailing` alert that names the step; the next good run closes it. A run skipped for a break neither counts nor closes. Steps 2 to 5 pause from 04:00 to 06:00 Chicago.

## What it does not do

It never takes a seat, moves a chip or plays a hand, so it adds nothing to player statistics, promos, jackpots or signups. A played hand is certified daily by Club Arena's Rabbit Hunt Certification in a club made for it. It reads the served files; it does not draw the page in a browser.

## What stops it coming back

`__tests__/the-all-day-player-check.law.test.mjs` replays the December 24 refusal through to the alert and its recovery.
