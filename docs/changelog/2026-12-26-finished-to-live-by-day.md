# How long a finished change takes to go live, by day

`node scripts/push-to-live.mjs` prints one line per Central day: changes, then the median
minutes in testing, waiting to merge and publishing, the total, and the slowest one. `--list`
shows each change of the last day. It reads what GitHub already keeps, so there is no timer
and any past day can be asked for. Club Arena has had the same figures since December 25.
