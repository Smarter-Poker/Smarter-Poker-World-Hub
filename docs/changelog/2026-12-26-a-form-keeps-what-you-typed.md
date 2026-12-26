# A form keeps what you typed, and four checks stop failing by chance

Read from every browser failure on World Hub pull requests, December 23 to 26.
Three of them were the site, not the test.

| What failed | Why | Fix |
| --- | --- | --- |
| Home Games "schedule a game" (2 pull requests) | A host's game name was missing from the saved game. Each field saved a copy of the form as last drawn, so two quick changes (autofill, a fast tab) lost the first | 25 updates in seven Home Games and venue forms now build on the current value |
| Home Games "saved searches" (2) | The panel was rebuilt while the player's searches were moving to their account; the next load found nothing left to move and never told them | Loads share one move, and the notice waits until a panel shows it |
| Live SEO Contract (after `2b36084d`) | A video was withdrawn between reading a page and checking its links | The page is read again; only a page that still has the link is broken |
| Video Library channel following (2) | The test clicked while Chromium was still loading the reloaded page | It waits for the load first |

The Trivia speed check, the most frequent of all, is its own change:
`2026-12-26-a-trivia-countdown-never-moves-the-page.md`.

Guards: `__tests__/a-form-keeps-what-you-typed.law.test.mjs` reads every Home
Games and venue form; the saved-search screen test rebuilds the panel mid-move
and fails on the old code; the SEO law covers the second read.
