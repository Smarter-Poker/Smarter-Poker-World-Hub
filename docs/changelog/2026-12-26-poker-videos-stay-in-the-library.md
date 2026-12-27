# Poker Videos Stay In The Library

**What broke.** 3,340 of 5,942 healthy poker and slots videos were hidden from players on December 26.

**Why.** The library shows a video only if it was checked in the last 7 days. The one job that renewed checks opens one player page at a time, 750 a day, and shares them with the sports pool. That was enough for the 2,200 videos of September. The library grew, each video was reached about every 18 days, and the test guarding this compared the limit with September's count, so it stayed green.

**The fix.** The daily ingest first asks YouTube's own service about every poker and slots video checked more than 4 days ago. One request covers 50 videos, so the whole library costs about 120 of the 9,000 daily units, and a library five times larger still fits. Only a yes is written. A video that is gone, private, restricted or no longer embeddable is left to expire on time, and the strict verifier still records why.

**What holds it.** The run counts healthy videos that are still hidden and fails if there is one; this job already pages. `scripts/test_video_source_registry_ingest.py` runs December's library through one renewal. `__tests__/video-library-freshness-contract.test.mjs` keeps the renewal inside the expiry with room for two missed days.

Sports clips are left as they were on purpose: 3,150 recent ones show in the Sports tab and 20,675 older checks are hidden. Bringing those back would make every library query read five times as many rows.
