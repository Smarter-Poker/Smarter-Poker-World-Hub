# Poker Academy video production guide

## Where video will help most

A first-time player needs to see who acts, what the action costs, which cards count and how the pot moves. Film those changes from the learner’s seat. Put the clip beside its matching worked example and end with a decision the learner can try on the practice table.

The published 100-lesson curriculum uses written explanations, worked examples, interactive diagrams, practice and quizzes. This is a production list. The separate Video Library contains footage of poker hands, including bluffs. A highlight reel gives a beginner little help unless the setup, legal options, price and result are explained.

### Worked-example video clips (28 clips covering all 100 lessons)

Every lesson plays exactly one optional narrated worked-example clip, and 26 bonus clips (intros, live-table guides and lab quick-starts) live in the video library. Each clip runs 60 seconds or less as a streamable H.264/AAC MP4 (1080x1414, moov before mdat) with a WebP poster, English WebVTT captions whose words equal the transcript exactly, Spanish captions with the same cue times, and speed control. Most legacy videos were rendered with Remotion. The December 9 edition adds two original worked examples and replaces thirteen recordings. Lesson mappings and spoken text are in `src/content/academy/lessonVideos.json`. The alignment audit is in `docs/academy-video-alignment-2026-12-09.md`.

| Clip | Title | Lessons |
| --- | --- | --- |
| `meet-the-cards` | Meet The Cards: Rank, Suit And Your Best Five | 1.1.1 |
| `deal-to-pot` | One Hand From Deal To Pot | 1.1.2, 1.1.3, 1.1.4 |
| `your-turn` | Your Turn And Your Price | 1.1.5, 1.3.3, 1.4.2, 3.3.3 |
| `best-five` | Which Five Cards Win? | 1.2.3, 1.2.4 |
| `poker-formats-and-goals` | Cash Tables, Tournaments, And Good Decisions | 1.3.5 |
| `chips-and-side-pots` | Count Chips And Build A Side Pot | 1.3.1, 1.3.2, 1.3.4 |
| `hand-rankings-ladder` | The Ten Poker Hands And Where An Ace Fits | 1.2.1, 1.2.2, 1.2.5 |
| `six-max-positions` | Six Seats And The Power Of Acting Last | 1.4.1, 1.4.3, 1.4.4, 1.4.5 |
| `table-talk-decoded` | Plain-English Table Talk From Deal To River | 2.1.1, 2.1.2, 2.1.3, 2.1.4, 2.1.5 |
| `first-live-table` | Your First Live Table | 2.2.1, 2.2.2, 2.2.3, 2.2.4, 2.2.5, 2.3.2, 2.4.1, 2.4.2, 2.4.5 |
| `etiquette-and-floor-safety` | Clean Etiquette, Straddles, And Calling The Floor | 2.3.1, 2.3.3, 2.3.4, 2.3.5, 2.4.3, 2.4.4 |
| `price-a-draw` | Price A Draw On The Turn | 3.4.1, 3.4.2, 3.4.3, 3.4.4 |
| `starting-hand-chart-and-dominance` | Reading The 13x13 Chart And Avoiding Dominated Hands | 3.1.1, 3.1.2, 3.1.3, 3.1.4, 3.1.5 |
| `open-raising-by-position` | First In: Expanding Ranges From UTG To Button | 3.2.1, 3.2.2, 3.2.3, 3.2.4, 3.2.5 |
| `facing-raises-3bets-and-squeezes` | Facing An Open: Fold, Call In Position, 3-Bet Or Squeeze | 3.3.1, 3.3.2, 3.3.4, 3.3.5 |
| `stack-to-pot-ratio-commitment` | Stack-To-Pot Ratio (SPR): When One Pair Is Committed | 3.4.5 |
| `flop-textures-and-range-advantage` | Dry Vs Wet Flops, Range Advantage And Hand Buckets | 4.1.1, 4.1.2, 4.1.3, 4.1.4, 4.1.5 |
| `continuation-betting-and-multiway` | Continuation Betting: Small Bets, Big Bets And Several Opponents | 4.2.2, 4.2.3, 4.2.4, 4.2.5, 4.3.1 |
| `value-betting-pot-control-and-raises` | Every Bet Needs A Job: Value, Pot Control & Facing Raises | 4.2.1, 4.3.2, 4.3.3, 4.3.4, 4.3.5 |
| `semi-bluffs-blockers-and-river-reads` | Semi-Bluffs, Blockers, Turn Shifts & River Verdicts | 4.4.1, 4.4.2, 4.4.3, 4.4.4, 4.4.5 |
| `player-archetypes-and-exploits` | Spotting Player Types And Adjusting Cleanly | 5.1.1, 5.1.2, 5.1.3, 5.1.4, 5.1.5 |
| `tournament-stacks-and-push-fold` | Tournament Stacks In Big Blinds And Short-Stack Push/Fold | 5.2.1, 5.2.2, 5.2.3 |
| `icm-money-bubble-and-final-tables` | ICM Survival: The Money Bubble And Final Tables | 5.2.4, 5.2.5 |
| `play-budget-variance-and-ev-review` | Play Budget, Variance And Decision-First Review | 5.3.1, 5.3.2, 5.3.3 |
| `tilt-reset-and-session-ritual` | Spotting Tilt Early, Pause Controls & Responsible Play | 5.3.4, 5.3.5 |
| `four-step-hand-checklist-and-logging` | Your Hand Checklist And Fifteen-Second Hand Notes | 5.4.1, 5.4.2 |
| `ten-graduation-spot-rehearsals` | Final Rehearsal: Five Common Decisions And Five New Situations | 5.4.3, 5.4.4 |
| `first-real-session` | Play Your First Real Session | 5.4.5 |

### Course 2 Demonstration Videos (20 Clips, One Per Lesson)

Each Course 2 lesson has one short, narrated demonstration that opens on the first reader page of the section it shows. The mapping is `src/content/academy/course2/course2Demos.mjs`; the frame scripts and caption text are `scripts/academy-video/course2DemoScripts.mjs`.

- Files: `public/academy/course2/<slug>.mp4` (720x944, H.264, `-preset veryfast`, faststart, one mono 48 kHz AAC narration track at 64 kbps, loudness normalized to -16 LUFS), `<slug>.webp` poster, `<slug>.vtt` and `<slug>.es.vtt` captions with identical cue times, and `<slug>.transcript.json` holding both languages. Each MP4 stays under 400 KB.
- The captions are the transcript, and the narration speaks the English captions word for word: the renderer writes captions and transcript from the same script, and the narration script records each English cue from that same text. Every frame decodes completely before the render succeeds.
- Every figure on a frame or in a caption is copied from the lesson text, and `__tests__/academy-lesson-video-player.test.mjs` fails when one is not in the lesson. The same test checks that every clip has exactly one audio stream that runs past its last cue, that each cue's recording fits inside its caption window, and that the English and Spanish cue times are identical.

#### Narration: Kokoro-82M, Voice af_heart

The narration is recorded with the open Kokoro-82M text-to-speech model (Apache-2.0, `hexgrad/Kokoro-82M` on Hugging Face, pinned revision `f3ff3571791e39611d31c381e3a41a3af07b4987`, `kokoro` 0.9.4), American English voice `af_heart`, at 24 kHz and normal speed. Kokoro reads figures as a person would ("1/2" as "one two", "5%" as "five percent", "-9.3" as "minus nine point three"), so a caption never needs a spelled-out twin.

`scripts/academy-video/course2DemoNarration.json` records the spoken length of every cue. A frame holds for its authored length or, when its cue takes longer to say, for the whole seconds needed to start the recording 0.2 seconds into the frame and leave 0.4 seconds of quiet after it (`fitFramesToNarration` in `course2DemoTimeline.mjs`). The Spanish captions keep the English cue times.

To change a caption or regenerate the narration:

1. Edit the cue in `course2DemoScripts.mjs` (English and Spanish together).
2. Record the narration. Kokoro needs Python 3.10 to 3.12:
   ```
   uv venv -p python3.12 /tmp/ttsenv
   uv pip install -p /tmp/ttsenv/bin/python --index-url https://download.pytorch.org/whl/cpu \
     --extra-index-url https://pypi.org/simple --index-strategy unsafe-best-match torch kokoro==0.9.4 soundfile
   VIRTUAL_ENV=/tmp/ttsenv /tmp/ttsenv/bin/python scripts/academy-video/narrateCourse2Demos.py [slug ...]
   ```
   This writes one WAV per cue to `.cache/course2-narration/<slug>/` (ignored by Git, never deployed) and updates `course2DemoNarration.json`.
3. Update `seconds` for any clip whose length changed in `course2Demos.mjs` (the renderer refuses a mismatch).
4. Render with `node scripts/academy-video/renderCourse2Demos.mjs [slug ...]`, which needs ffmpeg and rsvg-convert with the Inter font. It places each cue recording at its frame, normalizes the mix with two-pass `loudnorm` and muxes it with the video.
5. Run `node --test __tests__/academy-lesson-video-player.test.mjs`.

To fix frame text only (a title or a list item) while every cue keeps its words and timing, run `node scripts/academy-video/renderCourse2Demos.mjs --keep-audio <slug>`: it redraws the frames and keeps the clip's recorded narration track unchanged.

### Reader Narration

Every reader page has a Listen control. The reader speaks exactly the text of `readerSpeechSegments()` (`lessonReaderPages.mjs`): the open page while a lesson is being worked through, every teaching page plus the myth, trap and habit once it is complete. `speakableNarration()` (`src/lib/academy/readerNarrationSpeech.mjs`) first turns the written page into spoken words in the course language: cards ("T♣" as "ten of clubs", Spanish "diez de tréboles"), suit symbols, stakes ("1/2 game" as "one two game"), fractions, stack sizes ("2.5BB"), hand names and ranges ("AQs-ATs", "QQ+"), math symbols and dotted lesson numbers. `__tests__/academy-reader-narration.test.mjs` reads every page of both courses that way and fails on any symbol or code left in the spoken text.

Playback, in order of preference:

1. **Recorded narration.** When every piece the reader is about to say has a recording of its current text in `public/academy/narration/manifest.json`, it plays those files (Kokoro-82M, `af_heart` in English, `ef_dora` in Spanish, the same model and revision as the Course 2 demonstrations). Files are named by `narrationHash()` of the spoken text, so an edited page never plays an old recording; it falls back to the device voice until it is recorded again.
2. **The device's most natural voice.** `pickNarrationVoice()` chooses the installed voice for the course language that reads most like a person (Edge "Online (Natural)", Safari "Premium" or "Enhanced", Chrome "Google") instead of the device default, and the text is spoken in sentence-sized pieces because some browsers stop a long utterance part way through.

To record or refresh the narration (Hugging Face must be reachable; Spanish also needs espeak-ng):

```
node scripts/academy-video/exportReaderNarration.mjs
VIRTUAL_ENV=/tmp/ttsenv /tmp/ttsenv/bin/python scripts/academy-video/narrateReaderPages.py
node --test __tests__/academy-reader-narration.test.mjs
```

The recorder only records texts that have no file yet, deletes files whose text is no longer spoken anywhere, and rewrites the manifest. Both languages together are about 3,150 texts and 786,000 characters (roughly 14 hours of speech; about 300 MB at 48 kbit/s AAC).

### Lesson Video Player

`src/components/training/academy/AcademyLessonVideoPlayer.jsx` plays the card clips, the worked-example clips and the Course 2 demonstrations in the reader. It starts muted when opened (a narrated clip, including every Course 2 demonstration, shows the sound control; a clip marked `silent` shows a Silent Demonstration label instead), never starts by itself while lesson narration is speaking, and offers play and pause, replay, speed, sound, captions on or off in the course language, and a transcript. A failed video or caption file can be retried. Turning the page, leaving the page or hiding the tab stops it. `src/lib/academy/academyMediaCoordinator.mjs` keeps narration and video from playing over each other and points the lock-screen controls at whichever is playing. Media URLs must be same-origin Academy media folders or the configured Academy clips CDN (`src/lib/academy/lessonVideoPlayer.mjs`).

Offline chapter downloads save every lesson video, poster, caption file and transcript with the chapter pages (`src/lib/academy/lessonMediaManifest.mjs`), and the service worker answers video seeks from the saved file with byte ranges.

### Lesson-by-lesson shot list

All 100 lesson titles below come from the course in teaching order. **First** means film with the first batch (22 lessons). **Later** means a distinct follow-up demonstration (30). **Shared** means reuse a shot, alternate ending or chapter from another demonstration (42). **Reference** means retain the quick lookup or editable checklist and link the related clip where helpful (6). A shared recording can support several lessons.

### 1.1 · Cards, Blinds and Your First Hand

- **1.1.1 · [Meet the Cards](https://smarter.poker/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1)** — Start with the card-reading film and its labeled card face. Show the two private cards and the shared board, then the selected five cards for each hand pattern. Ask the learner to identify a pair and build a set before the showdown lesson.
- **1.1.2 · [How a Hand Is Won](https://smarter.poker/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2)** — First. Play the same opening twice. Everyone folds in the first hand. Two players reach showdown in the second. Follow where the pot goes.
- **1.1.3 · [Find the Button and Blinds](https://smarter.poker/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-3)** — First. Follow the button and both forced bets across two hands. Label the chips and indicate the first player to act.
- **1.1.4 · [Follow the Deal](https://smarter.poker/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-4)** — First. Film a complete deal from the player's seat. Pause on two private cards, then on each reveal of three, one and one community cards.
- **1.1.5 · [Check, Bet, Call, Raise or Fold](https://smarter.poker/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-5)** — First. Show the action on the real Arena controls. Branch on facing a bet versus no bet. For each legal choice, show exactly how many additional chips move.

### 1.2 · Which Hand Wins?

- **1.2.1 · [Spot a Pair](https://smarter.poker/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-1)** — Shared. Place a matching board card beside a hole card, then switch it out. Ask when the pair disappears.
- **1.2.2 · [Recognize the Stronger Hands](https://smarter.poker/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-2)** — Later. Build a straight, flush and full house from the same seven-card layout. End on the existing hand-ranking reference.
- **1.2.3 · [Pick Your Best Five Cards](https://smarter.poker/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-3)** — First. At showdown, move exactly five of seven cards forward, then dim the unused two. Repeat with the board playing.
- **1.2.4 · [Break a Tie](https://smarter.poker/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-4)** — First. Run two showdowns side by side. Compare kickers in order in one and divide a genuinely tied pot in the other.
- **1.2.5 · [Where an Ace Fits](https://smarter.poker/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-5)** — Shared. Slide an ace to the ends of A–2–3–4–5 and 10–J–Q–K–A. Show the gap in Q–K–A–2–3.

### 1.3 · Chips, Raises and All-In

- **1.3.1 · [Count Your Chips](https://smarter.poker/hub/training/academy/phase-1/course-1-3?lesson=lesson-1-3-1)** — First. Overhead, make 17 from labeled denominations and move one stack to the pot. Pause before the count appears.
- **1.3.2 · [Read a Stack at a Glance](https://smarter.poker/hub/training/academy/phase-1/course-1-3?lesson=lesson-1-3-2)** — Shared. Break a tall stack into equal piles, then count a mixed stack. Ask for the total before revealing it.
- **1.3.3 · [Size a Legal Raise](https://smarter.poker/hub/training/academy/phase-1/course-1-3?lesson=lesson-1-3-3)** — First. Display the current bet, last full raise and new minimum total. Move only the extra chips the raiser owes.
- **1.3.4 · [What All-In Means](https://smarter.poker/hub/training/academy/phase-1/course-1-3?lesson=lesson-1-3-4)** — First. Use unequal stacks. Separate matched chips, a side pot and any uncalled chips. Label which players are eligible for each pot.
- **1.3.5 · [Choose a Game Format](https://smarter.poker/hub/training/academy/phase-1/course-1-3?lesson=lesson-1-3-5)** — Reference. Keep the cash-versus-tournament comparison readable at a glance. Reuse the buy-in and blinds comparison from 5.2.1.

### 1.4 · Where You Sit

- **1.4.1 · [Find Your Seat](https://smarter.poker/hub/training/academy/phase-1/course-1-4?lesson=lesson-1-4-1)** — Shared. Seat the learner at one position. Move the dealer button and relabel that same chair on the next hand.
- **1.4.2 · [Whose Turn Is It?](https://smarter.poker/hub/training/academy/phase-1/course-1-4?lesson=lesson-1-4-2)** — First. Highlight the next seat before the flop, after the flop and heads-up. Freeze before each change so viewers can point to the next player.
- **1.4.3 · [See Why Acting Last Helps](https://smarter.poker/hub/training/academy/phase-1/course-1-4?lesson=lesson-1-4-3)** — Shared. Replay the same flop from early and late position. Pause on the information available when each player acts.
- **1.4.4 · [Play From the Button](https://smarter.poker/hub/training/academy/phase-1/course-1-4?lesson=lesson-1-4-4)** — Shared. Show a button hand before and after the flop. Keep the button marker visible while the decision moves.
- **1.4.5 · [Choose Hands by Position](https://smarter.poker/hub/training/academy/phase-1/course-1-4?lesson=lesson-1-4-5)** — Later. Overlay the starting-hand grid on two identical deals from different seats. Ask which additional hand the later seat can open.

### 2.1 · Words You’ll Hear

- **2.1.1 · [Read a Hand Name](https://smarter.poker/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-1)** — Reference. Retain the searchable hand-name glossary. Reuse the card close-up from 1.1.1 for suited and offsuit examples.
- **2.1.2 · [Name the First Bets](https://smarter.poker/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-2)** — Shared. Replay one preflop sequence. Caption the open, call and re-raise at the moment each happens.
- **2.1.3 · [Name the Bets After the Flop](https://smarter.poker/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-3)** — Shared. Continue the same hand to the flop. Identify who made the earlier raise before labeling a continuation bet.
- **2.1.4 · [Describe the Board](https://smarter.poker/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-4)** — Shared. Reveal one flop two ways. Highlight rank connections first and suits second, then let the player describe it.
- **2.1.5 · [Understand Table Talk](https://smarter.poker/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-5)** — Later. Play three short dealer/player exchanges with captions. Pause after the table phrase and reveal its plain-English meaning.

### 2.2 · Taking a Turn in a Live Game

- **2.2.1 · [Call With One Chip](https://smarter.poker/hub/training/academy/phase-2/course-2-2?lesson=lesson-2-2-1)** — First. Film the same oversized chip facing a bet twice. Compare a silent placement with a clear raise declaration made first, under the stated house rule.
- **2.2.2 · [Make Your Bet in One Motion](https://smarter.poker/hub/training/academy/phase-2/course-2-2?lesson=lesson-2-2-2)** — First. Show chips brought forward together, then a second reach for more chips. Let the dealer explain a string bet under the demonstrated rules.
- **2.2.3 · [Say Exactly What You Mean](https://smarter.poker/hub/training/academy/phase-2/course-2-2?lesson=lesson-2-2-3)** — First. With captions and clear audio, show the player stating an unambiguous amount before moving chips. Pause so the learner can say it aloud.
- **2.2.4 · [Protect Your Cards](https://smarter.poker/hub/training/academy/phase-2/course-2-2?lesson=lesson-2-2-4)** — First. Show from the seated player's view how to peek, keep cards visible to the dealer, protect them, and release them for a fold.
- **2.2.5 · [Show a Hand for the Pot](https://smarter.poker/hub/training/academy/phase-2/course-2-2?lesson=lesson-2-2-5)** — First. Film tabling both cards face up and waiting for the dealer to read the hand. Contrast the motion of releasing cards to the muck.

### 2.3 · Good Table Manners

- **2.3.1 · [Let Each Player Decide](https://smarter.poker/hub/training/academy/phase-2/course-2-3?lesson=lesson-2-3-1)** — Shared. Role-play two players in a hand and one observer. Freeze when the observer is tempted to advise. Resume with the action staying with the player.
- **2.3.2 · [Move Chips and Cards Clearly](https://smarter.poker/hub/training/academy/phase-2/course-2-3?lesson=lesson-2-3-2)** — First. Overhead, show the dealer's sight line as chips are placed clearly and folded cards are released. Show how splashing hides the amount.
- **2.3.3 · [Ask for a Ruling](https://smarter.poker/hub/training/academy/phase-2/course-2-3?lesson=lesson-2-3-3)** — Later. Rehearse a disagreement. Stop moving chips, ask for the floor, describe the action and wait for the ruling.
- **2.3.4 · [Keep the Game Moving](https://smarter.poker/hub/training/academy/phase-2/course-2-3?lesson=lesson-2-3-4)** — Shared. Show the interval between receiving cards and taking a turn. Indicate when to prepare, when to act and how to request time.
- **2.3.5 · [Take Your Seat Online](https://smarter.poker/hub/training/academy/phase-2/course-2-3?lesson=lesson-2-3-5)** — Later. Record the mobile practice flow from selecting a seat to seeing the action buttons and leaving the practice table.

### 2.4 · Your First Live Game

- **2.4.1 · [Before Your First Visit](https://smarter.poker/hub/training/academy/phase-2/course-2-4?lesson=lesson-2-4-1)** — Reference. Keep the room-specific ID, buy-in and preparation checklist scannable. Reuse the entrance scene from 2.4.2.
- **2.4.2 · [Join a Live Table](https://smarter.poker/hub/training/academy/phase-2/course-2-4?lesson=lesson-2-4-2)** — First. Follow one first-time player from check-in and the waiting list through buying chips, finding the assigned seat and joining their first deal.
- **2.4.3 · [Stack and Count Chips](https://smarter.poker/hub/training/academy/phase-2/course-2-4?lesson=lesson-2-4-3)** — Shared. Use the chip-counting footage with a dealer-eye view of stacked denominations. Pause before the count.
- **2.4.4 · [Ask About Optional Rules](https://smarter.poker/hub/training/academy/phase-2/course-2-4?lesson=lesson-2-4-4)** — Later. Film a player asking about a straddle or optional rule before posting. Caption the answer as specific to that room.
- **2.4.5 · [Rehearse Your First Session](https://smarter.poker/hub/training/academy/phase-2/course-2-4?lesson=lesson-2-4-5)** — Shared. Assemble the check-in, seating, declaration and showdown clips into one chaptered first-session rehearsal. Pause for the learner at each decision.

### 3.1 · Choose Your Starting Cards

- **3.1.1 · [Read a Starting-Hand Chart](https://smarter.poker/hub/training/academy/phase-3/course-3-1?lesson=lesson-3-1-1)** — Later. Zoom from two hole cards to their cell in the 13×13 chart, then change one suit to show why the cell changes.
- **3.1.2 · [Compare Starting Hands](https://smarter.poker/hub/training/academy/phase-3/course-3-1?lesson=lesson-3-1-2)** — Shared. Deal two starting hands, ask which is usually stronger, and flip the comparison after showing one plausible flop.
- **3.1.3 · [Look for Connected Cards](https://smarter.poker/hub/training/academy/phase-3/course-3-1?lesson=lesson-3-1-3)** — Shared. Deal connected and disconnected holdings onto the same flop. Trace the actual ranks needed to complete each straight.
- **3.1.4 · [When a Pair Is Second Best](https://smarter.poker/hub/training/academy/phase-3/course-3-1?lesson=lesson-3-1-4)** — Later. Replay a pair against a stronger pair. Hide the opponent until the decision and reveal why one pair can be second best.
- **3.1.5 · [Fold and Wait for a Better Spot](https://smarter.poker/hub/training/academy/phase-3/course-3-1?lesson=lesson-3-1-5)** — First. Show a sound fold, keep the opponent's cards hidden and move immediately to the next hand. Offer the possible river only in replay.

### 3.2 · When You Are First to Raise

- **3.2.1 · [Be First to Raise](https://smarter.poker/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-1)** — Shared. Follow action past folded seats to the first voluntary raise. Distinguish posted blinds from an open.
- **3.2.2 · [Starting From Early Position](https://smarter.poker/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-2)** — Shared. Hold the starting cards constant. Freeze on the number of players still to act from an early seat.
- **3.2.3 · [Add Hands in Middle Position](https://smarter.poker/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-3)** — Shared. Repeat the earlier deal from a middle seat. Remove the players who already folded before showing the next decision.
- **3.2.4 · [Open From Late Position](https://smarter.poker/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-4)** — Shared. Finish the seat comparison from late position. Highlight who is left to act and the blinds still in the pot.
- **3.2.5 · [Choose an Opening Size](https://smarter.poker/hub/training/academy/phase-3/course-3-2?lesson=lesson-3-2-5)** — Later. Tap two opening sizes on the Arena controls. Show the total wager, additional chips and resulting pot for each.

### 3.3 · When Someone Raises

- **3.3.1 · [Face an Opening Raise](https://smarter.poker/hub/training/academy/phase-3/course-3-3?lesson=lesson-3-3-1)** — Later. Pause after an opening raise. Label the price to call, available raise and fold before showing sample outcomes.
- **3.3.2 · [Understand a Re-Raise](https://smarter.poker/hub/training/academy/phase-3/course-3-3?lesson=lesson-3-3-2)** — Shared. Use the preflop betting footage to distinguish a raise from a re-raise. Count the blind as the initial bet in the betting terminology.
- **3.3.3 · [Defend the Big Blind](https://smarter.poker/hub/training/academy/phase-3/course-3-3?lesson=lesson-3-3-3)** — First. Follow a posted big blind through a limp or a raise. Show the free check in the first case and the additional price in the second.
- **3.3.4 · [Raise After a Raise and a Call](https://smarter.poker/hub/training/academy/phase-3/course-3-3?lesson=lesson-3-3-4)** — Later. Show an open, a call and the learner's possible re-raise in order. Keep every contribution visible.
- **3.3.5 · [Think Before Calling](https://smarter.poker/hub/training/academy/phase-3/course-3-3?lesson=lesson-3-3-5)** — Shared. Freeze with the call button highlighted. Count the extra chips and show the players who may still act behind.

### 3.4 · Draws and the Price to Call

- **3.4.1 · [Count Helpful Cards](https://smarter.poker/hub/training/academy/phase-3/course-3-4?lesson=lesson-3-4-1)** — First. On one turn card, count unseen outs once each. Reveal a card that appears helpful but can also improve the opponent.
- **3.4.2 · [Estimate a Draw](https://smarter.poker/hub/training/academy/phase-3/course-3-4?lesson=lesson-3-4-2)** — Shared. Reuse the drawing hand. Show the difference between one card to come and two before displaying approximate odds.
- **3.4.3 · [Work Out the Price of a Call](https://smarter.poker/hub/training/academy/phase-3/course-3-4?lesson=lesson-3-4-3)** — First. Move a bet into the pot, pause, then add the call. Show call divided by final pot and let the learner compare it with their chance of winning.
- **3.4.4 · [Look Beyond This One Result](https://smarter.poker/hub/training/academy/phase-3/course-3-4?lesson=lesson-3-4-4)** — Shared. Replay the same decision with a favorable and unfavorable river. Reveal the price before showing either result.
- **3.4.5 · [Compare Stacks With the Pot](https://smarter.poker/hub/training/academy/phase-3/course-3-4?lesson=lesson-3-4-5)** — Later. Keep the same pot visible and change the effective stack. Show how many pot-sized bets each remaining stack can support.

### 4.1 · Read the Flop

- **4.1.1 · [What Did the Flop Give You?](https://smarter.poker/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-1)** — Shared. Deal one flop onto two different starting hands. Trace which cards make a pair, draw or neither.
- **4.1.2 · [Read the Flop](https://smarter.poker/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-2)** — Later. Change one flop card at a time from disconnected to connected. Point to the new possible draws as they appear.
- **4.1.3 · [Spot Paired and Single-Suit Boards](https://smarter.poker/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-3)** — Shared. Transform the flop from three suits to one suit, then pair a rank. Pause on the hands each board permits.
- **4.1.4 · [Who Can Have the Strongest Hand?](https://smarter.poker/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-4)** — Later. Compare two preflop action histories on the same flop. Show examples of the strongest plausible holdings without declaring the opponent's cards.
- **4.1.5 · [Think in Groups of Hands](https://smarter.poker/hub/training/academy/phase-4/course-4-1?lesson=lesson-4-1-5)** — Later. Fan a small set of plausible hands. Remove combinations as public cards and actions arrive, keeping more than one possibility visible.

### 4.2 · Betting After the Flop

- **4.2.1 · [Give Your Bet a Purpose](https://smarter.poker/hub/training/academy/phase-4/course-4-2?lesson=lesson-4-2-1)** — Later. Pause before betting. Show one worse hand that may call or one better hand that may fold, then choose a size for the stated goal.
- **4.2.2 · [Try a Small Flop Bet](https://smarter.poker/hub/training/academy/phase-4/course-4-2?lesson=lesson-4-2-2)** — Shared. Reuse the flop-betting hand. Slide a small wager into the pot and show the opponent's price.
- **4.2.3 · [When a Larger Bet Makes Sense](https://smarter.poker/hub/training/academy/phase-4/course-4-2?lesson=lesson-4-2-3)** — Shared. Repeat with a larger wager and a clearly identified goal. Keep the before-and-after pot totals on screen.
- **4.2.4 · [Check Behind](https://smarter.poker/hub/training/academy/phase-4/course-4-2?lesson=lesson-4-2-4)** — Shared. Show two players checking in order, advance the board, and point out who acts first on the next street.
- **4.2.5 · [Play Against Several Opponents](https://smarter.poker/hub/training/academy/phase-4/course-4-2?lesson=lesson-4-2-5)** — Later. Add a third player to a familiar heads-up flop. Trace the extra turn and show why one opponent folding does not end the hand.

### 4.3 · When to Bet, Check or Fold

- **4.3.1 · [Decide Whether to Bet Again](https://smarter.poker/hub/training/academy/phase-4/course-4-3?lesson=lesson-4-3-1)** — Later. Replay one preflop raise into two contrasting flops. Freeze before the decision to continue betting or check.
- **4.3.2 · [Build a Pot With a Strong Hand](https://smarter.poker/hub/training/academy/phase-4/course-4-3?lesson=lesson-4-3-2)** — Shared. Follow a value hand over two streets with stack and pot totals visible. Ask which worse hands can continue.
- **4.3.3 · [Find a Small River Value Bet](https://smarter.poker/hub/training/academy/phase-4/course-4-3?lesson=lesson-4-3-3)** — Later. Play a thin river value decision twice with plausible opposing holdings. Pause before the bet and show its downside.
- **4.3.4 · [Keep a Medium Hand Manageable](https://smarter.poker/hub/training/academy/phase-4/course-4-3?lesson=lesson-4-3-4)** — Shared. Compare betting versus checking the same medium-strength hand. Track the next-street pot without promising a cheap showdown.
- **4.3.5 · [Reconsider After a Big Raise](https://smarter.poker/hub/training/academy/phase-4/course-4-3?lesson=lesson-4-3-5)** — Later. Follow a bet with a large raise. Stop before revealing the raiser's cards and ask the learner to reassess the price and plausible hands.

### 4.4 · The Turn, Bluffs and the River

- **4.4.1 · [Read the Turn Card](https://smarter.poker/hub/training/academy/phase-4/course-4-4?lesson=lesson-4-4-1)** — Later. Replace one turn card. Re-evaluate the made hands and draws before tapping the next action.
- **4.4.2 · [Bluff With a Draw](https://smarter.poker/hub/training/academy/phase-4/course-4-4?lesson=lesson-4-4-2)** — Later. Show a draw winning immediately when the opponent folds, then replay against a call and deal the next card.
- **4.4.3 · [Choose a Bluff Candidate](https://smarter.poker/hub/training/academy/phase-4/course-4-4?lesson=lesson-4-4-3)** — Shared. Compare two bluff candidates on the same board. Highlight a card that removes an opposing holding and any available outs.
- **4.4.4 · [Choose Who to Bluff](https://smarter.poker/hub/training/academy/phase-4/course-4-4?lesson=lesson-4-4-4)** — Shared. Replay the same bluff against two observed response patterns. State the small sample and uncertainty.
- **4.4.5 · [Decide on the River](https://smarter.poker/hub/training/academy/phase-4/course-4-4?lesson=lesson-4-4-5)** — Later. Freeze at a river decision with no cards to come. Walk through strength, bet size and plausible hands, then reveal.

### 5.1 · Observe Your Opponents

- **5.1.1 · [Notice Playing Patterns](https://smarter.poker/hub/training/academy/phase-5/course-5-1?lesson=lesson-5-1-1)** — Later. Watch three short hands from the same seat. Distinguish a repeated action from a single surprising showdown.
- **5.1.2 · [Play Against Frequent Callers](https://smarter.poker/hub/training/academy/phase-5/course-5-1?lesson=lesson-5-1-2)** — Shared. Replay the same value hand against an opponent observed calling often. Show which weaker hands could continue.
- **5.1.3 · [Play Against Selective Opponents](https://smarter.poker/hub/training/academy/phase-5/course-5-1?lesson=lesson-5-1-3)** — Shared. Use the same table and a selective opponent. Pause on a rare raise and distinguish observation from certainty.
- **5.1.4 · [Play Against Frequent Raisers](https://smarter.poker/hub/training/academy/phase-5/course-5-1?lesson=lesson-5-1-4)** — Shared. Replay a frequent raiser's actions with two different holdings. Show why aggression alone does not identify the hand.
- **5.1.5 · [Choose a Comfortable Table](https://smarter.poker/hub/training/academy/phase-5/course-5-1?lesson=lesson-5-1-5)** — Reference. Keep the comfort and stakes checklist available at the table. Reuse the lobby walkthrough if players need help reading a listing.

### 5.2 · Practice Tournament Decisions

- **5.2.1 · [Cash Games and Tournaments](https://smarter.poker/hub/training/academy/phase-5/course-5-2?lesson=lesson-5-2-1)** — Later. Compare a cash stack and a tournament stack over two blind levels. Show what happens to the value of the same chip count.
- **5.2.2 · [Measure a Tournament Stack](https://smarter.poker/hub/training/academy/phase-5/course-5-2?lesson=lesson-5-2-2)** — Shared. Freeze at a blind increase and convert one stack to big blinds before and after, using the displayed big blind.
- **5.2.3 · [When a Stack Gets Short](https://smarter.poker/hub/training/academy/phase-5/course-5-2?lesson=lesson-5-2-3)** — Later. Replay a short-stack decision from two positions and show the players yet to act before displaying any advice.
- **5.2.4 · [Understand the Money Bubble](https://smarter.poker/hub/training/academy/phase-5/course-5-2?lesson=lesson-5-2-4)** — Later. Follow two adjacent tournament tables near the bubble. Keep remaining players and paid places visible as one player busts.
- **5.2.5 · [Adjust at a Final Table](https://smarter.poker/hub/training/academy/phase-5/course-5-2?lesson=lesson-5-2-5)** — Shared. Reuse the bubble footage with a final-table payout ladder. Pause when a shorter stack changes the decision.

### 5.3 · Manage Your Budget and Focus

- **5.3.1 · [Set a Play Budget](https://smarter.poker/hub/training/academy/phase-5/course-5-3?lesson=lesson-5-3-1)** — Reference. Keep budget entry, session limit and stop point private and editable. Reuse the pause demonstration if needed.
- **5.3.2 · [Expect Ups and Downs](https://smarter.poker/hub/training/academy/phase-5/course-5-3?lesson=lesson-5-3-2)** — Later. Animate a sequence of ordinary wins and losses in practice chips. Keep individual hand results separate from decision quality.
- **5.3.3 · [Review the Decision](https://smarter.poker/hub/training/academy/phase-5/course-5-3?lesson=lesson-5-3-3)** — Shared. Replay the good fold or priced draw with the outcome covered. Grade the decision before revealing the river.
- **5.3.4 · [Know When to Pause](https://smarter.poker/hub/training/academy/phase-5/course-5-3?lesson=lesson-5-3-4)** — Later. Role-play noticing frustration, sitting out and taking a break. Show the actual practice controls and a calm return.
- **5.3.5 · [Prepare and Reflect](https://smarter.poker/hub/training/academy/phase-5/course-5-3?lesson=lesson-5-3-5)** — Reference. Keep the before/after checklist editable. Reuse the break and decision-review clips for examples.

### 5.4 · Review Hands and Play for Real

- **5.4.1 · [Use a Hand Checklist](https://smarter.poker/hub/training/academy/phase-5/course-5-4?lesson=lesson-5-4-1)** — Shared. Run the full hand with four pauses for position, price, hand strength and next action. Leave the checklist visible after playback.
- **5.4.2 · [Record a Hand](https://smarter.poker/hub/training/academy/phase-5/course-5-4?lesson=lesson-5-4-2)** — Later. Record one sample hand from the first action through the river. Rebuild it from the notes to expose missing information.
- **5.4.3 · [Practice Five Common Decisions](https://smarter.poker/hub/training/academy/phase-5/course-5-4?lesson=lesson-5-4-3)** — Shared. Put five decision points from existing Arena examples into a chaptered rehearsal. Pause before each and open the matching practice.
- **5.4.4 · [Practice Five New Situations](https://smarter.poker/hub/training/academy/phase-5/course-5-4?lesson=lesson-5-4-4)** — Shared. Present five unseen variations using the same decision prompts. Reveal the explanation after the learner commits.
- **5.4.5 · [Play Your First Real Session](https://smarter.poker/hub/training/academy/phase-5/course-5-4?lesson=lesson-5-4-5)** — Shared. Reuse the four-step checklist and hand-logging film as the session routine: plan at home, run the checklist at the table, stop at the limit, review two hands. The Omaha two-card clip now lives in the Live Cardroom guides and is linked from 2.4.1.

## Practice, navigation and review

- **Home and first lesson.** A short, optional screen recording can show Start, Learn, Practice, Check and returning to the home. Record the guest and signed-in states separately so the save indicator is accurate.
- **Felt Lab and free play.** Record one guided hand with real Arena assets and practice chips. Show how to replay the decision, switch to free play and return to the exact lesson. Keep practice fully operable by touch.
- **Hand Matrix and Position Radar.** Record one seat change and one grid selection, then invite the learner to predict the second. Keep the full matrix zoomable and available for reference.
- **Board Texture, Villain Story and variant drills.** Pause before each newly dealt card. Show how it changes the possible hands. Keep hidden information hidden until a labeled reveal.
- **Daily hand, duels and first-table challenges.** A single shared example can demonstrate making a choice, reading feedback and moving to the next round. Avoid previewing the live puzzle’s answer.
- **Missed checks and Mistake Vault.** Use the applicable worked clip after the answer is submitted, followed by a fresh example. Keep quiz questions blind and preserve the learner’s place on return.
- **Roadmaps, glossary, certificates and progress.** Keep these navigable and searchable. A learner looking for a definition or their next lesson should be able to get there in one tap.

## Mobile production and acceptance

Use the real #SMARTERDESIGN table skin, card faces, dealer button and seat positions. For live etiquette, film the physical action from the seated player’s view, then cut overhead only when it clarifies the motion. Keep the phone in portrait. Crop to the acting seat, relevant cards and pot without hiding anyone who still has a decision.

Aim for one decision per clip, about 20–45 seconds. Chapter longer demonstrations, such as the first live visit. Display real chip amounts, caption all speech and identify the actor and street in words. Allow replay, pause, captions, speed controls and a transcript. Start playback on tap. Load the poster first and defer video bytes until requested.

Accept each clip on a narrow phone viewport with captions on and sound off. A learner should be able to identify whose turn it is, the legal choices, the extra chips required and what happens next. Have a poker reviewer check the deal, chip totals, action order and result. End in the matching practice with a clear return to the lesson. Five observed sessions with first-time players on their own phones are the next way to test which clips actually reduce confusion.
