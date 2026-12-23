# The bot-timing scan ran at the busiest minute of the hour (alerts 462626, 462627)

- **Symptom:** `/cron/anti-cheat-bot-timing` failed 42 runs in five days with `detect_bot_timing_v1: canceling statement due to statement timeout`.
- **Measured, read-only, 2026-12-23 01:54 UTC:** `detect_bot_timing_v2` over the same 20,000 hands took 2.3 s. Its limit is 10 s.
- **Cause:** it was scheduled at :00. In the previous 24 hours 38 different jobs started in that minute and averaged 7.0 s, against 1.2 to 1.7 s in most other minutes. The scan's own successful runs at :00 took 3.0 to 10.2 s.
- **Rejected:** a single-pass rewrite of the scan. It read 30% fewer pages but took 1.8 s against 2.3 s, so it would not have saved the :00 runs. Raising the limit would only have made the pile-up longer.
- **Fix:** the job runs at :47. What it scans, its threshold and its hourly cadence are unchanged; Horses are still scanned like everyone else.
- **Same cause, same fix:** `/cron/anti-cheat-multi-account` (alerts 460955, 462488) takes 2.8 to 3.7 s called directly and averaged 9.5 s at :00 and :30, with two runs stopped by its 18 s limit in four days. It now runs at :13 and :43.
- **Pinned by:** `__tests__/openclaw-bot-timing-runs-off-the-hour.law.test.mjs`.
