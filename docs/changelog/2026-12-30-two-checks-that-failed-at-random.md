# Two Checks That Failed At Random

## What Was Wrong
From December 28 to 30, required checks failed on good code and passed when they were simply run again. Five times it was the PostgreSQL 17 install, once the 320-pixel Game Desk check.

## Why It Broke
- Every database job downloaded the full Ubuntu package lists and 32 MB of packages. When the mirror was slow (104 kB/s) the lists alone took 2 minutes 38 seconds of a four-minute limit.
- The Game Desk check tapped a player's row once. If the page was still moving the tap missed, the row stayed shut, and the check waited for buttons that could not appear.

## What Changed
- `scripts/ci/install-postgres-17.sh` installs from packages kept per runner image, with no download at all. Main keeps them for every pull request. A damaged or missing set falls back to the mirror, with eight minutes.
- The check taps until the row is open. What it asks of the buttons is unchanged.

## What Stops It Coming Back
`__tests__/shared-dependency-cache.test.mjs` refuses a gate job that installs PostgreSQL 17 any other way or before restoring the kept packages, and requires main to keep them.
