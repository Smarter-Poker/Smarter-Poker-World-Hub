# Academy clip pipeline inventory, 2026-12-11

Question: which Poker Academy clips can be re-made from this repository when a lesson changes, and which still come from a recording nobody can regenerate?

Source for "every place the Academy shows a video": the 163 pairings of `.agent/audits/2026-12-10-academy-video-page-audit.md` (worked-example clips on the 100 Course 1 lessons, narrated card clips on 14 reader pages, 20 Course 2 demonstrations, 5 phase kickoffs, 12 lab demo videos, 12 library-only clips). Those 163 places play 88 video files: 54 in `public/academy/clips`, 14 in `public/academy/foundations` and 20 in `public/academy/course2`.

## Counts

| | Files | Before this change | After this change |
| --- | --- | --- | --- |
| Course 1 worked-example clips (`clips`, `lessonVideos.json`) | 28 | 9 in-house, 19 legacy | 28 in-house |
| Course 1 library clips (`clips`, `academyBonusVideos.json`) | 26 | 3 in-house, 23 legacy | 26 in-house |
| Course 1 narrated card clips (`foundations`) | 14 | 2 in-house, 12 legacy | 14 in-house |
| **Course 1 total** | **68** | **14 in-house, 54 legacy** | **68 in-house, 0 legacy** |
| Course 2 demonstrations (`course2`, `renderCourse2Demos.mjs`) | 20 | 20 in-house | 20 in-house |
| **All Academy video files** | **88** | **34 in-house, 54 legacy** | **88 in-house, 0 legacy** |

"Legacy" means the published MP4 was the output of the Remotion 4.0.547 project that is not in this repository (the 42 clips), or had no generator anywhere (the 12 card clips). "In-house" means the clip has a script in `scripts/academy-video/` and is drawn, narrated and published by code in this repository.

The lane brief counted the 42 legacy files in `public/academy/clips`. The 12 legacy card clips in `public/academy/foundations` were in the same position (the audit: "the foundation card clips have no generator in the repository either"), so they were moved too.

## How a clip is made now

1. A script entry in `scripts/academy-video/course1ClipScripts.mjs` (the fourteen audit re-makes), `course1ClipScriptsLessons.mjs` (19 worked-example clips) or `course1ClipScriptsLibrary.mjs` (23 library clips, 12 card clips): title, the lessons it plays in, and frames. Each frame is a picture (table, cards, hands, chart, tiles, list, formula, buttons, online) and the cues spoken over it. A cue is one caption and one narration recording, so captions, transcript and voice are the same words.
2. `.github/workflows/academy-course1-clips.yml` runs on a pull request that changes a script (or by `workflow_dispatch`): `narrateCourse1Clips.py` records every cue with Kokoro-82M, voice af_heart, the reader voice's pinned revision; `renderCourse1Clips.mjs` draws the frames (SVG, rsvg-convert), encodes H.264/AAC, writes the WebP poster and WebVTT captions, and writes title, seconds and transcript into the clip lists from the render itself; `--verify` decodes every clip; the Academy video laws run; then the files are committed to the pull request branch as `github-actions[bot]`.
3. `course1ClipRenders.json` records the hash of the whole script each clip was drawn from, and `src/content/academy/clipRevisions.mjs` (generated from it) is the `?v=` cache revision players request the file under. A re-render always changes it.
4. File names and lesson mappings did not move: every clip is still `public/academy/clips/<slug>.mp4` (or `foundations/<id>.mp4`) and `lessonVideos.json` topics are unchanged. One name exists in both folders (`clips/best-five.mp4`, the worked example of lessons 1.2.3 and 1.2.4, and `foundations/best-five.mp4`, the card clip of lesson 1.1.1), so the worked-example clip is scripted under the key `best-five-lesson` with `file: 'best-five'`.

## What changed in the words

The audit read every legacy clip against its page and judged it a match, so the scripts start from the published words.

- 13 worked-example clips and all 12 card clips keep their published English words cue for cue (`spanish: true`). For these the existing Spanish caption track still translates the clip, so it was kept and the renderer only moves its cues onto the new recording's timing (`retimeVtt`); no Spanish word was written or edited.
- 6 worked-example clips were re-cut because their captions were cut in mid-sentence (each cue is now one whole sentence, which a per-cue recording needs) or stated something the page does not: `table-talk-decoded`, `price-a-draw` (now the page's own method, twelve outs times two is about 24%, in place of an unexplained 26%), `open-raising-by-position`, `stack-to-pot-ratio-commitment`, `tournament-stacks-and-push-fold` (plain words in place of "fold equity" and "big blind ante"), `icm-money-bubble-and-final-tables` (the unsupported "about seventy-six percent" became "a much stronger hand than usual").
- The 23 library clips were re-cut the same way, with em dashes, "#1", "TDA" and product claims nobody could verify removed ("Felt Lab Live Rules Mode", "Checklist HUD", "GTO Trainer Drills", "Verifiable Diploma" became the certificate and badge the welcome clip already names).
- Those 29 re-worded clips are English-only, like the fourteen re-made on 2026-12-10: their Spanish tracks and transcripts described the old words and were removed (`englishOnlyClips.mjs`). Spanish caption tracks on clips: 42 before, 13 after; on card clips: 12 before, 12 after. The removed tracks are in git history at the parent of this change.

## What is checked before release

`scripts/ci/check-academy-clips.mjs` (Academy regression gate) and `__tests__/academy-clip-frame-check.test.mjs`:

- every table scene (24 across the scripts): each seat's chips behind, bet and chips already in the pot equal its starting stack; the pot label equals what went in; "Bet N", "Call N", "Raise To N", "All In N" and "Facing A Bet Of N" agree with the chips drawn; no card is on a table twice;
- every sum written on screen (38): "20 / 60 = 33.3%", "25 + 15 + 4 = 44", "Side Pot: 20 + 20 = 40" are recomputed, in tiles, lists, formulas and table labels;
- every showdown and named hand (54): the hand a row or card picture says it makes ("One Pair", "Flush") is computed from the cards drawn by a five-card evaluator, the winner marked is the real best hand, ties are both marked, and no card is dealt twice;
- every chart mark is a real hand of the 13x13 chart.

`__tests__/academy-course1-clips.test.mjs`: every clip file in both folders has a script and no script is left over; caption-sized cues, house casing, no dashes, at most 60 seconds; only words the clip's first lesson has taught; each clip is the narrated render of its current script with captions timed to the recording, its real length in the clip list and its render's cache revision.

## Inventory

### Worked-example clips (28 files, 100 lesson pairings)

| File | Script key | Where the Academy shows it | Source | Pictures | Cues | Spanish captions |
| --- | --- | --- | --- | --- | --- | --- |
| `clips/your-turn.mp4` | `your-turn` | lessons 1.1.5, 1.3.3, 3.3.3 | in-house since 2026-12-10 (R1) | 3 | 8 | English only |
| `clips/poker-formats-and-goals.mp4` | `poker-formats-and-goals` | lessons 1.3.5 | in-house since 2026-12-10 (R2) | 4 | 7 | English only |
| `clips/six-max-positions.mp4` | `six-max-positions` | lessons 1.4.1, 1.4.2, 1.4.3, 1.4.4, 1.4.5 | in-house since 2026-12-10 (R3) | 4 | 8 | English only |
| `clips/etiquette-and-floor-safety.mp4` | `etiquette-and-floor-safety` | lessons 2.3.1, 2.3.3, 2.3.4, 2.3.5, 2.4.3, 2.4.4 | in-house since 2026-12-10 (R4) | 5 | 8 | English only |
| `clips/flop-textures-and-range-advantage.mp4` | `flop-textures-and-range-advantage` | lessons 4.1.1, 4.1.2, 4.1.3, 4.1.4, 4.1.5; board-texture lab | in-house since 2026-12-10 (R5) | 4 | 9 | English only |
| `clips/value-betting-pot-control-and-raises.mp4` | `value-betting-pot-control-and-raises` | lessons 4.2.1, 4.3.2, 4.3.3, 4.3.4, 4.3.5 | in-house since 2026-12-10 (R6) | 5 | 8 | English only |
| `clips/continuation-betting-and-multiway.mp4` | `continuation-betting-and-multiway` | lessons 4.2.2, 4.2.3, 4.2.4, 4.2.5, 4.3.1 | in-house since 2026-12-10 (R7) | 4 | 7 | English only |
| `clips/semi-bluffs-blockers-and-river-reads.mp4` | `semi-bluffs-blockers-and-river-reads` | lessons 4.4.1, 4.4.2, 4.4.3, 4.4.4, 4.4.5; villain-story lab | in-house since 2026-12-10 (R8) | 5 | 8 | English only |
| `clips/tilt-reset-and-session-ritual.mp4` | `tilt-reset-and-session-ritual` | lessons 5.3.4, 5.3.5 | in-house since 2026-12-10 (R9) | 5 | 7 | English only |
| `clips/meet-the-cards.mp4` | `meet-the-cards` | lessons 1.1.1 | moved in-house 2026-12-11 | 5 | 9 | kept, re-timed (words unchanged) |
| `clips/deal-to-pot.mp4` | `deal-to-pot` | lessons 1.1.2, 1.1.3, 1.1.4; table-flow lab | moved in-house 2026-12-11 | 6 | 9 | kept, re-timed (words unchanged) |
| `clips/best-five.mp4` | `best-five-lesson` | lessons 1.2.3, 1.2.4 | moved in-house 2026-12-11 | 5 | 8 | kept, re-timed (words unchanged) |
| `clips/chips-and-side-pots.mp4` | `chips-and-side-pots` | lessons 1.3.1, 1.3.2, 1.3.4 | moved in-house 2026-12-11 | 4 | 8 | kept, re-timed (words unchanged) |
| `clips/hand-rankings-ladder.mp4` | `hand-rankings-ladder` | lessons 1.2.1, 1.2.2, 1.2.5 | moved in-house 2026-12-11 | 4 | 8 | kept, re-timed (words unchanged) |
| `clips/table-talk-decoded.mp4` | `table-talk-decoded` | lessons 2.1.1, 2.1.2, 2.1.3, 2.1.4, 2.1.5 | moved in-house 2026-12-11 | 5 | 7 | English only (words changed) |
| `clips/first-live-table.mp4` | `first-live-table` | lessons 2.2.1, 2.2.2, 2.2.3, 2.2.4, 2.2.5, 2.3.2, 2.4.1, 2.4.2, 2.4.5 | moved in-house 2026-12-11 | 7 | 8 | kept, re-timed (words unchanged) |
| `clips/price-a-draw.mp4` | `price-a-draw` | lessons 3.4.1, 3.4.2, 3.4.3, 3.4.4 | moved in-house 2026-12-11 | 4 | 7 | English only (words changed) |
| `clips/starting-hand-chart-and-dominance.mp4` | `starting-hand-chart-and-dominance` | lessons 3.1.1, 3.1.2, 3.1.3, 3.1.4, 3.1.5 | moved in-house 2026-12-11 | 5 | 7 | kept, re-timed (words unchanged) |
| `clips/open-raising-by-position.mp4` | `open-raising-by-position` | lessons 3.2.1, 3.2.2, 3.2.3, 3.2.4, 3.2.5 | moved in-house 2026-12-11 | 4 | 6 | English only (words changed) |
| `clips/facing-raises-3bets-and-squeezes.mp4` | `facing-raises-3bets-and-squeezes` | lessons 3.3.1, 3.3.2, 3.3.4, 3.3.5 | moved in-house 2026-12-11 | 6 | 8 | kept, re-timed (words unchanged) |
| `clips/stack-to-pot-ratio-commitment.mp4` | `stack-to-pot-ratio-commitment` | lessons 3.4.5 | moved in-house 2026-12-11 | 3 | 5 | English only (words changed) |
| `clips/player-archetypes-and-exploits.mp4` | `player-archetypes-and-exploits` | lessons 5.1.1, 5.1.2, 5.1.3, 5.1.4, 5.1.5 | moved in-house 2026-12-11 | 4 | 8 | kept, re-timed (words unchanged) |
| `clips/tournament-stacks-and-push-fold.mp4` | `tournament-stacks-and-push-fold` | lessons 5.2.1, 5.2.2, 5.2.3 | moved in-house 2026-12-11 | 2 | 5 | English only (words changed) |
| `clips/icm-money-bubble-and-final-tables.mp4` | `icm-money-bubble-and-final-tables` | lessons 5.2.4, 5.2.5 | moved in-house 2026-12-11 | 3 | 7 | English only (words changed) |
| `clips/play-budget-variance-and-ev-review.mp4` | `play-budget-variance-and-ev-review` | lessons 5.3.1, 5.3.2, 5.3.3 | moved in-house 2026-12-11 | 4 | 8 | kept, re-timed (words unchanged) |
| `clips/four-step-hand-checklist-and-logging.mp4` | `four-step-hand-checklist-and-logging` | lessons 5.4.1, 5.4.2 | moved in-house 2026-12-11 | 3 | 7 | kept, re-timed (words unchanged) |
| `clips/ten-graduation-spot-rehearsals.mp4` | `ten-graduation-spot-rehearsals` | lessons 5.4.3, 5.4.4 | moved in-house 2026-12-11 | 2 | 7 | kept, re-timed (words unchanged) |
| `clips/first-real-session.mp4` | `first-real-session` | lessons 5.4.5 | moved in-house 2026-12-11 | 5 | 8 | kept, re-timed (words unchanged) |

### Library clips: kickoffs, lab quick-starts, live-room guides (26 files)

| File | Script key | Where the Academy shows it | Source | Pictures | Cues | Spanish captions |
| --- | --- | --- | --- | --- | --- | --- |
| `clips/lab-demo-floor-director-ruling-quiz.mp4` | `lab-demo-floor-director-ruling-quiz` | floor-ruling lab | in-house since 2026-12-10 (R12) | 3 | 6 | English only |
| `clips/omaha-two-cards.mp4` | `omaha-two-cards` | plo-variant-trap lab | in-house since 2026-12-10 (R13) | 3 | 5 | English only |
| `clips/academy-welcome-zero-to-hero.mp4` | `academy-welcome-zero-to-hero` | video library | in-house since 2026-12-10 (R14) | 3 | 6 | English only |
| `clips/phase-1-intro-absolute-basics.mp4` | `phase-1-intro-absolute-basics` | Phase 1 kickoff | moved in-house 2026-12-11 | 4 | 4 | English only (words changed) |
| `clips/phase-2-intro-lingo-and-live-etiquette.mp4` | `phase-2-intro-lingo-and-live-etiquette` | Phase 2 kickoff | moved in-house 2026-12-11 | 4 | 4 | English only (words changed) |
| `clips/phase-3-intro-preflop-and-math.mp4` | `phase-3-intro-preflop-and-math` | Phase 3 kickoff | moved in-house 2026-12-11 | 4 | 4 | English only (words changed) |
| `clips/phase-4-intro-postflop-mastery.mp4` | `phase-4-intro-postflop-mastery` | Phase 4 kickoff | moved in-house 2026-12-11 | 4 | 4 | English only (words changed) |
| `clips/phase-5-intro-exploits-tournaments-mindset.mp4` | `phase-5-intro-exploits-tournaments-mindset` | Phase 5 kickoff | moved in-house 2026-12-11 | 4 | 4 | English only (words changed) |
| `clips/graduation-bridge-first-20-hands.mp4` | `graduation-bridge-first-20-hands` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-shielded-peek-and-card-protector.mp4` | `live-cam-shielded-peek-and-card-protector` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-oversized-chip-call-vs-raise.mp4` | `live-cam-oversized-chip-call-vs-raise` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-one-motion-vs-string-bet.mp4` | `live-cam-one-motion-vs-string-bet` | video library | moved in-house 2026-12-11 | 2 | 3 | English only (words changed) |
| `clips/live-cam-twenty-chip-barrels-and-big-chips-front.mp4` | `live-cam-twenty-chip-barrels-and-big-chips-front` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-burn-and-turn-dealer-procedure.mp4` | `live-cam-burn-and-turn-dealer-procedure` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-prompt-showdown-vs-slowroll.mp4` | `live-cam-prompt-showdown-vs-slowroll` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-calling-floor-calmly.mp4` | `live-cam-calling-floor-calmly` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/live-cam-cardroom-arrival-to-first-big-blind.mp4` | `live-cam-cardroom-arrival-to-first-big-blind` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-felt-lab-training-wheels.mp4` | `lab-demo-felt-lab-training-wheels` | felt-lab lab | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-showdown-judge-speed-arena.mp4` | `lab-demo-showdown-judge-speed-arena` | showdown-judge lab | moved in-house 2026-12-11 | 3 | 5 | English only (words changed) |
| `clips/lab-demo-chip-stack-five-second-count.mp4` | `lab-demo-chip-stack-five-second-count` | chip-stack-speed lab | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-six-max-orbit-simulator.mp4` | `lab-demo-six-max-orbit-simulator` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-position-radar-drill.mp4` | `lab-demo-position-radar-drill` | position-radar lab | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-lingo-decoder-challenge.mp4` | `lab-demo-lingo-decoder-challenge` | lingo-decoder lab | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-hand-matrix-snap-drill.mp4` | `lab-demo-hand-matrix-snap-drill` | hand-matrix lab | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/lab-demo-pot-odds-rule-of-4-and-2.mp4` | `lab-demo-pot-odds-rule-of-4-and-2` | pot-odds-outs lab | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |
| `clips/reel-challenge-a-friend-five-hand-duel.mp4` | `reel-challenge-a-friend-five-hand-duel` | video library | moved in-house 2026-12-11 | 3 | 4 | English only (words changed) |

### Narrated card clips (14 files, 14 reader pages)

| File | Script key | Where the Academy shows it | Source | Pictures | Cues | Spanish captions |
| --- | --- | --- | --- | --- | --- | --- |
| `foundations/best-five.mp4` | `best-five` | lesson 1.1.1 reader page | in-house since 2026-12-10 (R10) | 4 | 12 | English only |
| `foundations/pair.mp4` | `pair` | lesson 1.1.1 reader page | in-house since 2026-12-10 (R11) | 3 | 6 | English only |
| `foundations/read-card.mp4` | `read-card` | lesson 1.1.1 reader page | moved in-house 2026-12-11 | 4 | 12 | kept, re-timed (words unchanged) |
| `foundations/ranks.mp4` | `ranks` | lesson 1.1.1 reader page | moved in-house 2026-12-11 | 4 | 11 | kept, re-timed (words unchanged) |
| `foundations/suits.mp4` | `suits` | lesson 1.1.1 reader page | moved in-house 2026-12-11 | 4 | 12 | kept, re-timed (words unchanged) |
| `foundations/deal.mp4` | `deal` | lesson 1.1.1 reader page | moved in-house 2026-12-11 | 4 | 10 | kept, re-timed (words unchanged) |
| `foundations/high-card.mp4` | `high-card` | lesson 1.2.1 reader page | moved in-house 2026-12-11 | 2 | 5 | kept, re-timed (words unchanged) |
| `foundations/two-pair.mp4` | `two-pair` | lesson 1.2.1 reader page | moved in-house 2026-12-11 | 3 | 8 | kept, re-timed (words unchanged) |
| `foundations/three-kind.mp4` | `three-kind` | lesson 1.2.1 reader page | moved in-house 2026-12-11 | 4 | 11 | kept, re-timed (words unchanged) |
| `foundations/straight.mp4` | `straight` | lesson 1.2.2 reader page | moved in-house 2026-12-11 | 4 | 9 | kept, re-timed (words unchanged) |
| `foundations/flush.mp4` | `flush` | lesson 1.2.2 reader page | moved in-house 2026-12-11 | 3 | 9 | kept, re-timed (words unchanged) |
| `foundations/full-house.mp4` | `full-house` | lesson 1.2.2 reader page | moved in-house 2026-12-11 | 4 | 6 | kept, re-timed (words unchanged) |
| `foundations/quads.mp4` | `quads` | lesson 1.2.2 reader page | moved in-house 2026-12-11 | 3 | 6 | kept, re-timed (words unchanged) |
| `foundations/straight-flush.mp4` | `straight-flush` | lesson 1.2.2 reader page | moved in-house 2026-12-11 | 3 | 8 | kept, re-timed (words unchanged) |

### Course 2 demonstrations (20 files, already in-house)

`c2-bankroll-buy-ins`, `c2-shot-budget`, `c2-win-rate-range`, `c2-rake-per-100`, `c2-seat-selection`, `c2-narrow-range`, `c2-blockers`, `c2-betting-patterns`, `c2-stat-sample-size`, `c2-isolate-recreational`, `c2-tournament-stages`, `c2-icm-who-covers`, `c2-satellite-bounty`, `c2-plo-starting-hands`, `c2-pot-sized-raise`, `c2-tilt-reset-plan`, `c2-session-plan`, `c2-weekly-study`, `c2-hand-review-routine`, `c2-process-goals`: scripted in `scripts/academy-video/course2DemoScripts.mjs`, rendered by `renderCourse2Demos.mjs`, narrated by `narrateCourse2Demos.py`. Not changed here.

## Render record

The 54 clips were recorded (Kokoro-82M, voice af_heart) and rendered on a GitHub runner by `academy-course1-clips.yml`, started by the pull request itself (the `pull_request` trigger on the script paths, as in PR #3900), run 48849908599, which committed them to PR #3937 as `bb7ac1c6`. Narration took about 8 minutes and rendering about 13.

Checked on the committed files: all 54 decode, carry an AAC narration track, have captions equal to their script, end their last caption inside the clip, and state their real length (15 to 41 seconds). Stills were pulled from the committed MP4s (`ffmpeg -ss` before `-i`) for `deal-to-pot` (blinds, calls, 6-chip pot; showdown aces over fives and sevens), `chips-and-side-pots` (all-in 10 and 30 against 50; main pot 30, side pot 40, 20 back), `price-a-draw` (bet 20 into 20, pot 40, 20 / 60 = 33.3% against 24%), `best-five` (queen over jack), `stack-to-pot-ratio-commitment` (40 behind, pot 20, SPR 2) and the card clip `three-kind`, and each matches its script.

An earlier run, 48845092491, rendered the same clips but committed nothing because one new test assertion was wrong (it took a Spanish track with no accented letter for English); the assertion was corrected.

## Frame review after merge (PR #3940)

Stills (ffmpeg `-ss` before `-i`, 540 wide) were read for every frame of 26 clips across the three kinds: worked-example (`facing-raises-3bets-and-squeezes`, `tournament-stacks-and-push-fold`, `icm-money-bubble-and-final-tables`, `play-budget-variance-and-ev-review`, `hand-rankings-ladder`, `starting-hand-chart-and-dominance`, `first-live-table`, `open-raising-by-position`, `table-talk-decoded`, `ten-graduation-spot-rehearsals`, `meet-the-cards`), library (`lab-demo-showdown-judge-speed-arena`, `lab-demo-pot-odds-rule-of-4-and-2`, `live-cam-oversized-chip-call-vs-raise`, `lab-demo-chip-stack-five-second-count`, `phase-1-intro-absolute-basics`, `lab-demo-hand-matrix-snap-drill`, `live-cam-twenty-chip-barrels-and-big-chips-front`) and card (`two-pair`, `full-house`, `straight`, `quads`, `straight-flush`, `flush`, `high-card`, `suits`). All 68 English caption tracks equal their scripts cue for cue, and every clip ends 0.7 to 1.7 seconds after its last caption (the `END_HOLD` of 0.7 s, rounded up to a whole second).

Two kinds of mistake were found and fixed:

- `suits`, `flush` and `meet-the-cards` say "Both are red", "Both are black" and "Hearts And Diamonds Are Both Red", but `public/cards` is the house four-colour deck, so the frames showed a blue diamond and a green club under those words. These three clips set `deck: 'two-color'`, and the renderer draws them with red diamonds and black clubs. The words did not change, so their Spanish tracks are kept and only re-timed.
- `starting-hand-chart-and-dominance` labelled ace-seven "Pair Of Aces, Seven Next" on an A-9-4-J-2 board, where the jack and nine play before the seven. The labels now say "Seven Kicker" and "Queen Kicker: Wins".

## Four-colour deck (follow-up to PR #3940)

The owner's standing rule is that the four-colour deck (spades black, hearts red, diamonds blue, clubs green) is the Smarter.Poker standard; players can switch to the traditional deck in Club Arena table settings. Every card picture in the Academy is four-colour, so drawing `suits`, `flush` and `meet-the-cards` with a recoloured two-colour deck made them the only red-and-black cards in the Academy. Their words were changed instead: they now name the four-colour deck the learner sees ("Here hearts are red and diamonds are blue", "The blue diamond is a different suit") and mention the traditional deck once. The renderer's `deck: 'two-color'` option and its recolouring were removed. Because their words changed, the three clips are English-only (`englishOnlyClips.mjs`); their Spanish tracks were removed and wait for the paused Spanish work.

Rendered by `academy-course1-clips.yml` run 48871651576 (meet-the-cards, suits, flush). Stills pulled from the committed MP4s (ffmpeg `-ss` before `-i`, 540 wide) were read: `suits` "Here spades are black and clubs are green" over a black spade queen and green club queen, "Here hearts are red and diamonds are blue" over a red heart queen and blue diamond queen; `meet-the-cards` "Here Each Suit Has Its Own Color" over black, red, blue and green aces; `flush` "The blue diamond is a different suit" over four red hearts and a blue two of diamonds.
