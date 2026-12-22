# Magazine: Why Each Problem Happened And What Now Stops It (2026-12-22)

Each row: what was wrong, why it happened, the fix at the root, and the law that fails if it comes back.

| # | Problem | Root Cause | Fix | Law |
|---|---|---|---|---|
| 1 | Live Edition and newsstand box looked flat | Built with inline panel styles before the #SmarterDesign standard existed for it | Rebuilt on the shared image header, `sd-panel` and `sd-button` | AUTO 7 (no banned hues, one image header, panels, no inline frame) |
| 2 | A failed daily update went unnoticed | `daily_refresh` answered 200 even when it failed, and nothing watched the job | The run is recorded in `cron_health_log`, failure answers 500, and the critical pager watches for a stale or failed run and a late 1st-of-month release | SAFE 1-3, plus the alert-producer law (declared resolve contract) |
| 3 | Write-ups could name pages players cannot see | The writer was told "use /hub when unsure" and never checked the pull request's files or whether the page exists | Only player pages that the pull request changed and that answer live today can be named | SAFE 4 |
| 4 | Print photos were soft | The vault keeps owned images at 960 px and outlet images at 2400 px, and the press file placed whatever it had | Press mode places a photo only at 300 dpi or better at its printed size; otherwise our own vector art | PRINT 2, PRINT 3 |
| 5 | Nothing recorded who may print a photo | Rights were never stored on vault rows | Rights come from the source type or the row's own record; unknown means third party and never prints in the press file | PRINT 1 |
| 6 | Outlet sentences could reach print | The compiler printed an outlet's deck and body as written | The own-words desk retells each story; print uses our words or facts only; the quality gate blocks any 12-word run copied from an outlet | OWN 1-3 |
| 7 | Our retold stories vanished on every harvest | The harvest merge rebuilt `metadata_json` and dropped `ourWords` | The merge keeps it; print still drops it if the outlet's story changed | OWN 4 |
| 8 | Zero rooms ever signed up for print copies | The room form wrote an integer venue id into a uuid column, so every matched room got a 500 | It writes `poker_venue_id` (new column) | Rooms and players laws |
| 9 | Strategy pages repeated | A small fixed catalog, picked the same way each month, and a default 68% verdict that came from nowhere | A 62-spot pool with sources, no repeat within 12 months, a writer whose figures must come from the spot, no invented verdict number | STRAT 1-6 |
| 10 | Printers would flag the press PDF | Standard fonts were referenced, not embedded | Liberation fonts embedded in press mode; the build stops if any font is not embedded | PRINT 4 |
| 11 | The combined branch failed to build for the browser | The renderer imported the feature wire for one regex, and the wire reaches server-only modules | The route check moved to a browser-safe module | FL C1 (walks every magazine component's imports) |
| 12 | Player stories could print without consent, or after a withdrawal | There was no consent record | Consent table with row-level security; only granted stories survive the manifest, and every read re-checks consent | Feature links and player story laws |
| 13 | Sponsor pages did not exist | Ad pages were fixed house ads | Approved placements replace only their own page, tracked redirect, admin approval, gate checks | Sponsor laws |
| 14 | The magazine's print design was sent to every page of the site | `magazine-print.css` (44 KB) was imported by `_app`, and growing it pushed the site over its CSS budget | The sheet is imported only by the pages that render magazine markup | site-wide-payload-budget (users law and scope law) |
| 15 | The new permission page had no site header | New hub pages must either draw the shared header or be listed for the app root to draw it, and this page did neither | Listed for the app root header | global-header-approved (page inventory) |
| 16 | The Club Champion request said "more than any other player" when others had cashed just as often | The pick breaks a tie on cashes by prize chips so it is stable, but the words were written for a sole leader. Found on the first real December pick (four players on 3 cashes) | The pick records how many players are level and whether the champion leads them on prize chips, and the request and story say "tied for the most" and claim a prize lead only when it is true | LAW 3b in magazine-rooms-players.law.test.mjs (fails on the old wording) |

## Process Lessons

- A test harness that copies the pager's dependencies broke when the pager gained one (Pre-Deploy failure). The new dependency was added to both harnesses; new pager dependencies must be added there too.
- One commit carried unrelated files because everything was staged at once. Commits now stage named files only.
- Local tests never bundle for the browser, which hid problem 11 until a preview build. Law FL C1 now catches it before CI.
- Checks stopped running on the first pull request for over an hour because the branch had fallen into a conflict with main, and GitHub starts no pull request checks on a conflicted branch. A pull request that shows no new checks after a push is now first checked for a conflict with main.
