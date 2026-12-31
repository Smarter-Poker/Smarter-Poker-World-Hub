# Closed rooms, bad websites and stopped collection are caught by themselves

December 31, 2026

**Closed rooms.** PokerAtlas marks a room "Temporarily Closed" on the page our
collector reads every day, and nothing looked at it. Katy Poker stayed listed as
open for seven weeks after a raid, and WinStar read "24/7" with its room shut.
The collector now replaces the hours with "Listed as temporarily closed (call
before you go)" when the page says so in both places it does, keeps any note a
person already wrote about a closure, and puts the hours back when the notice
goes. Such a room is never counted as open.

**Bad websites.** A club's site can be sold or hacked after we link it. Each day a
seventh of the saved sites is read. A link is removed only when the page's own
title or a sale notice proves foreign gambling spam or a sale, on two separate
reads, and `venue_directory_enrichment_log` keeps what was removed. A site that is
down is left alone.

**Stopped collection.** The collectors run on one Mac and only that Mac watched
them. `/api/poker/scraper-health` now states when each last worked, and an hourly
check on the Open Claw server (`_internal/pnm-collectors`) sends one alert after
two checks agree, and one when it recovers.

Pinned by `__tests__/pnm-collectors-are-watched.law.test.mjs`,
`scripts/test_pnm_website_check.py` and `scripts/test_tournament_schedule_daemon.py`.
