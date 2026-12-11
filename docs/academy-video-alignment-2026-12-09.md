# Academy video alignment audit, 2026-12-09

Every narrated Academy clip was checked against the lesson or lessons it plays in, after the December 8 rewrite of the 100-lesson course. For each lesson-mapped clip the mapped lessons in `src/content/academy/phases/phaseN.js` were read next to the clip transcript (which is, word for word, its English captions and its audio). This document records what the narration says that the lesson no longer teaches, contradicts, says before the lesson teaches it, or teaches with a different number; what was fixed in this pass; and the exact re-shoot script for every clip whose audio has to change.

## Production completion

The December 9 edition contains all thirteen revised recordings and two new ones. It includes English narration, illustrated worked examples, posters and synchronized English and Spanish caption tracks. The first lesson and the graduation lesson have dedicated recordings. The completed set spans 28 worked examples and 26 bonus clips. Published transcripts and lesson mappings are in `src/content/academy/lessonVideos.json`. The original findings and pre-production scripts below are retained as the audit record.

## Original audit summary

- 26 worked-example clips (`src/content/academy/lessonVideos.json`), 14 narrated card clips (`public/academy/foundations/`) and 26 bonus clips (`src/content/academy/academyBonusVideos.json`) were checked.
- Nothing was re-rendered. No generator or narration source for these clips exists in this repository or its available history, and no text-to-speech engine is installed here (details below). Captions must equal the audio, so no caption or transcript text was edited.
- Fixed now, truthfully, by re-mapping clips to the lessons their existing narration teaches: `poker-formats-and-goals` no longer plays in lesson 1.3.2; `chips-and-side-pots` now covers 1.3.2 (chip values and columns are what that lesson teaches); `price-a-draw` no longer plays in lesson 3.1.5; `starting-hand-chart-and-dominance` now covers 3.1.5 (it ends on folding weak aces from early seats). Every lesson still has exactly one worked-example clip and the clip counts are unchanged (26 lesson clips, 26 bonus clips, 52 in all).
- 13 clips need a re-shoot and 2 new clips are needed: `meet-the-cards` for lesson 1.1.1 and `first-real-session` for the graduation lesson 5.4.5, which today borrows the hand-checklist clip. Their scripts are below and, as data, in `scripts/academy-video/reshootScripts.json`.
- New law test: `__tests__/academy-clips-teach-before-they-use.law.test.mjs`. It applies the lesson glossary matcher to every lesson-mapped clip, holds an explicit `AWAITING_RESHOOT` list that must match the real violations exactly (so it cannot go stale), and checks every re-shoot script with the same matcher, caption line length, capitalization, length and full lesson coverage.

## How the clips were produced

- Every MP4 in `public/academy/clips/` carries the container comment `Made with Remotion 4.0.547` (encoder `Lavf62.3.100`, H.264 1080x1414 video, AAC 48 kHz audio, `moov` before `mdat`). The 14 foundation clips carry no tool tag.
- This checkout is a shallow clone. The clips first appear in the squashed commit `0f128be6` (2026-12-06, "harden video players ..."), later edited only for captions (`6f47b8f4`, `8a4d7401`, `54e723b2`). No Remotion project, composition, narration audio, voice settings or text-to-speech script exists in the tree or in that history (`git log --all -S remotion`, `-S edge-tts`, `-S espeak`, `-S piper` and a search of `scripts/` found nothing). `scripts/upload-academy-clips-to-storage.mjs` only uploads finished files.
- In this environment `ffmpeg` and `ffprobe` are present, but there is no Remotion install, no `@remotion` package and no text-to-speech engine (no `edge-tts`, `gTTS`, `pyttsx3`, `espeak`, `piper` or `say`).
- So the clips cannot be re-rendered reproducibly here, and new narration audio cannot be made. Per the brief, no media was fabricated.

## Production pass checklist (when the Remotion project and voice are available)

1. Record each script below exactly as written. The transcript lines are the caption cues: one line per cue, wrapped at about 44 characters into two caption lines, as in the published VTT files.
2. Cue timing: the published clips run at about 2.6 spoken words a second. Start the first cue at about 0.3 seconds, leave about 0.38 seconds between sentences, keep cues in order without overlap, and end the last cue no later than the clip length plus 0.5 seconds. Every clip stays at or under 60 seconds.
3. Write `<slug>.mp4` (H.264/AAC, 1080x1414, faststart so `moov` precedes `mdat`), `<slug>.webp` poster, `<slug>.vtt` whose words equal the transcript exactly, and `<slug>.es.vtt` with the same cue times plus a `transcriptEs` entry per cue in `src/content/academy/videoCaptionsEs.json`.
4. Update `src/content/academy/lessonVideos.json`: the new transcript, `seconds`, title and the lessons listed with each script. Add `meet-the-cards` and `first-real-session`. Then the pinned counts change from 26 lesson clips and 52 clips in all to 28 and 54: `__tests__/training-poker-academy.law.test.mjs` (26 and 52), `__tests__/academy-ui-and-laws-fortress.test.mjs` (52 slugs, 208 assets), `__tests__/academy-reader-coverage.test.mjs` (52 Spanish tracks), `__tests__/world-hub-phase9-academy-cwv-ai-fortress.law.test.mjs` (`pokerAcademyVideosCount`), and the comments in `src/content/academy/videoSchema.js`.
5. Remove each re-rendered clip from `AWAITING_RESHOOT` in the new law test and its script from `reshootScripts.json`. The test fails until both are removed, so the list cannot be left behind.

## Findings per clip

Mapped lessons are shown after the 2026-12-09 remap. "Term early" means a glossary term (as matched by the lesson law) is said before the clip's first mapped lesson teaches it.

### Worked-example clips (`lessonVideos.json`)

| Clip | Lessons | Finding | Action |
| --- | --- | --- | --- |
| `deal-to-pot` | 1.1.2, 1.1.3, 1.1.4 | Term early: plays first in 1.1.2 but says dealer button, small blind, big blind (taught 1.1.3) and "king kicker" (taught 1.2.1), and "pocket fives" before pocket pairs are taught (1.2.1). The hand itself (3 players, blinds 1/2, a 6-chip pot, A-7-2-4-9 board) is correct. | Re-shoot |
| `your-turn` | 1.1.5, 1.3.3, 1.4.2, 3.3.3 | Numbers agree with the lessons (call 4 more to make 13; a minimum re-raise to 10 puts in 8 from the big blind; heads-up order). In 1.1.5 it previews the minimum re-raise, which 1.1.5 leaves to course 1.3, but it works the number out on screen. | None |
| `best-five` | 1.2.3, 1.2.4 | Term early and not taught anywhere: the second half teaches "counterfeited" pocket fives on K-K-7-7-A. The rewritten course has no counterfeiting lesson and never introduces the glossary term. The kicker and play-the-board examples agree with the lessons. | Re-shoot |
| `poker-formats-and-goals` | 1.3.5 (was 1.3.5 and 1.3.2) | Was attached to 1.3.2 "Read a Stack at a Glance", which it does not teach, and there it said "cash game" before 1.3.5 teaches it. On 1.3.5 alone it agrees (fixed versus rising blinds, table stakes from 1.3.4). Small wording difference: "leave any time" where the lesson says "between hands". | Remapped |
| `chips-and-side-pots` | 1.3.1, 1.3.2, 1.3.4 (1.3.2 added) | Term early: plays first in 1.3.1 but says "all-in" (taught 1.3.3) without defining it. States white 1, red 5, green 25 as facts while 1.3.1 teaches that colors differ by room and to read the printed value. Side-pot numbers (30 main, 40 side, 20 returned) agree with 1.3.4. | Remapped, re-shoot |
| `hand-rankings-ladder` | 1.1.1, 1.2.1, 1.2.2, 1.2.5 | Says a "ten-rung ladder" but names nine hands: the royal flush, which 1.2.2 teaches as the top hand, is missing. Plays in lesson 1.1.1, which deliberately teaches only the deck, the deal, the best five and the pair and leaves the ladder to course 1.2. Term early: "showdown" in 1.1.1 (taught 1.1.2). The title promises "counterfeit boards" that the clip never shows. | Re-shoot; 1.1.1 gets `meet-the-cards` |
| `six-max-positions` | 1.4.1, 1.4.3, 1.4.4, 1.4.5 | Agrees: seat order, button moving clockwise, UTG first preflop with five behind, small blind first and button last after the flop. | None |
| `table-talk-decoded` | 2.1.1 to 2.1.5 | Agrees, and defines each term it uses (limp, open, three-bet, continuation bet, muck, cooler). | None |
| `first-live-table` | 2.2.1 to 2.2.5, 2.3.2, 2.4.1, 2.4.2, 2.4.5 | Contradicts 2.2.1: "one oversized chip silently is always a call". The lesson teaches that it is a call only facing a bet (including the big blind) and a bet of the chip's full value when nobody has bet. Coverage gap: nothing for 2.4.1 (check the game is Hold'em, buy-in, age and ID). | Re-shoot |
| `etiquette-and-floor-safety` | 2.3.1, 2.3.3, 2.3.4, 2.3.5, 2.4.3, 2.4.4 | Agrees on acting in turn, big chips visible, silence after folding, the optional straddle and "Floor, please". Coverage gap only: nothing about online play (2.3.5). | None (optional future scene) |
| `starting-hand-chart-and-dominance` | 3.1.1 to 3.1.5 (3.1.5 added) | Term early: "three seven outs" in 3.1.1, before 3.1.3 introduces outs. Chart layout, domination of A7o by AQ and suited connectors agree. Its closing "fold weak offsuit aces from early seats" is the lesson 3.1.5 decision, so 3.1.5 moved here. | Remapped, re-shoot |
| `open-raising-by-position` | 3.2.1 to 3.2.5 | Agrees: raise or fold first in, UTG about 15%, button about 45% (lesson 43% to 45%), 2.5 big blinds online, plus one big blind per limper. It gives 3 big blinds for live play where 3.2.5 says 3 to 4; within the lesson's range. | None |
| `facing-raises-3bets-and-squeezes` | 3.3.1, 3.3.2, 3.3.4, 3.3.5 | Different number: squeeze size "four times the open plus one extra open per caller" for every seat. Lessons 3.3.2 and 3.3.4 teach three times the open in position and four times out of position, plus 2 to 3 big blinds per caller (about 10 to 11 big blinds in position over a 2.5 open and one caller; the clip's formula gives 12.5). Omits 3.3.5's small-blind 3-bet-or-fold rule. Says "the blinds are the first bet" where 2.1.2 and 3.3.2 say the big blind. | Re-shoot |
| `price-a-draw` | 3.4.1 to 3.4.4 (was also 3.1.5) | Agrees: 9 hearts plus 3 non-heart fours is 12 outs, 20 into 20 needs 33.3%, 12 of 46 is about 26%. Was attached to 3.1.5, a preflop fold, while the clip is a turn decision with outs and equity. | Remapped |
| `stack-to-pot-ratio-commitment` | 3.4.5 | Agrees: SPR 2 commits top pair, SPR 10 slows down against big raises (medium SPR in the lesson). | None |
| `flop-textures-and-range-advantage` | 4.1.1 to 4.1.5 | Contradicts 4.1.1: its four buckets are "strong value, medium showdown, draw, air". The lesson's four buckets are very strong, strong one pair, medium, and draws and nothing, each with its own job. Dry and wet examples and range thinking agree. | Re-shoot |
| `continuation-betting-and-multiway` | 4.2.2 to 4.2.5, 4.3.1 | Agrees: small third-pot bets on dry A-8-3, about 70% pot on wet J-T-6 two-tone (lesson two-thirds to three-quarters), fewer bluffs multiway. | None |
| `value-betting-pot-control-and-raises` | 4.2.1, 4.3.2 to 4.3.5 | Agrees: the two questions before betting, a 40% river value bet (lesson one-third to one-half), folding one pair to a passive player's big turn check-raise. | None |
| `semi-bluffs-blockers-and-river-reads` | 4.4.1 to 4.4.5 | Agrees: semi-bluff with nine flush outs, ace-of-suit blocker, never bluff a calling station. Little on reading the turn card (4.4.1). | None |
| `player-archetypes-and-exploits` | 5.1.1 to 5.1.5 | Contradicts 5.1.1: "every opponent falls into four core styles" with invented names (Passive Pete, Tight Tina, Maniac Mike, Solid Sam) where the lesson teaches calling station, nit, maniac and TAG as rough labels to revise; "Solid Sam plays balanced" is not how the course describes a TAG. Contradicts 5.1.5: sitting to a loose player's left puts you in position "on every single street", while the lesson says the blinds and button change that order. | Re-shoot |
| `tournament-stacks-and-push-fold` | 5.2.1 to 5.2.3 | Agrees: 15,000 chips is 30, 15, then 10 big blinds as levels rise; raising 3 of 12 big blinds then folding loses a quarter; shove under about 15 big blinds (5.2.2). | None |
| `icm-money-bubble-and-final-tables` | 5.2.4, 5.2.5 | Calls the bubble asymmetry itself "ICM"; 5.2.4 teaches ICM as the model that prices stacks, and the extra win rate as the risk premium. The final-table line can be heard as telling a 4-big-blind stack to fold and wait, which 5.2.4 contradicts (short stacks under about 8 big blinds shove before they run out). | Re-shoot |
| `play-budget-variance-and-ev-review` | 5.3.1 to 5.3.3 | Contradicts 5.3.1: twenty and fifty buy-ins mean swings "never knock you out of your game". The lesson gives 20 to 30 and 50 to 100 or more buy-ins as guidelines that cannot guarantee your money will last, and says real-money play is for adults with money they can afford to lose. The 82% aces-versus-kings figure agrees with 5.3.2. | Re-shoot |
| `tilt-reset-and-session-ritual` | 5.3.4, 5.3.5 | Agrees on warning signs, sitting out, breathing and 1-800-GAMBLER. The first sentence has no verb ("... Wanting To Get Even Fast Early Tilt Alarms"); the captions match the audio, so this can only change in a re-shoot. It does not mention the stop-loss or time limit 5.3.4 teaches. | Optional polish |
| `four-step-hand-checklist-and-logging` | 5.4.1, 5.4.2, 5.4.5 | Contradicts 5.4.2: log "right after any big pot", and the five facts leave out your cards. The lesson says log the hands where you were unsure, not just the biggest pots, with stakes, stacks, seats, your cards, board and every bet. Its four checks differ from the 5.4.1 checklist. Borrowed by 5.4.5, the graduation lesson, which it does not teach. | Re-shoot; 5.4.5 gets `first-real-session` |
| `ten-graduation-spot-rehearsals` | 5.4.3, 5.4.4 | Lists ten spots that are not the ten hands of 5.4.3 and 5.4.4: it adds button steals, folding to tight three-barrels, "spotting counterfeited boards" and "catching busted bluffs", and leaves out raising a set on a busy board, checking back a medium top pair, value betting a calling station and folding kings to a check-raise. "Counterfeited" is never taught. | Re-shoot |

### Narrated card clips (`public/academy/foundations/`)

These 14 clips were made with the December 8 rewrite and play on the reader pages of lessons 1.1.1 (`read-card`, `suits`, `ranks`, `deal`, `best-five`, `pair`) and course 1.2 (`high-card`, `two-pair`, `three-kind`, `straight`, `flush`, `full-house`, `quads`, `straight-flush`). Every caption was read against its lesson: each teaches only what its page teaches, the worked hands agree (for example `best-five` keeps the ace, both kings and the seven, as lesson 1.1.1 does), and no glossary term is said before it is taught. No action.

### Bonus clips (`academyBonusVideos.json`)

Bonus clips play in the video library and inline buttons, not in a lesson's worked example, so they are not bound to one lesson. Findings against the course as a whole, for the next production pass:

- `lab-demo-showdown-judge-speed-arena`: "Train Kickers, Counterfeits, And Split Pots": the course does not teach counterfeiting.
- `lab-demo-floor-director-ruling-quiz`: "One oversized chip without a verbal raise is always a call": same overstatement as `first-live-table`; lesson 2.2.1 limits it to facing a bet.
- `academy-welcome-zero-to-hero`: "take complete beginners to confident winning players in thirty days" reads as a promise of results; lesson 5.4.5 says no course can promise profit.
- `phase-5-intro-exploits-tournaments-mindset` and `graduation-bridge-first-20-hands`: describe graduation as a ten-hand Felt Lab match, the first twenty play-credit hands and GTO drills; the course now ends with lesson 5.4.5 "Play Your First Real Session".
- `live-cam-prompt-showdown-vs-slowroll`, `live-cam-one-motion-vs-string-bet`, `lab-demo-pot-odds-rule-of-4-and-2`: their transcripts contain em dashes, which the copy rules no longer allow. The captions mirror the audio, so change them only with a re-shoot.
- The other bonus clips agree with the lessons they echo (Omaha two-card rule 2.4.1, the 44-chip count, KJo fold under the gun and open on the button, nine outs times two against a pot-sized bet, the odd chip clockwise from the button).

## Re-shoot and new-clip scripts

Each script was checked with the lesson glossary matcher at its first mapped lesson, so it says no term the learner has not been taught (terms it needs early are defined in the narration, for example "A Round Disc Called The Dealer Button"). The lesson lists show the mapping after the production pass: every one of the 100 lessons keeps exactly one worked-example clip.

#### New clip: `meet-the-cards`

- Title: Meet The Cards: Rank, Suit And Your Best Five
- Lessons after the production pass: 1.1.1
- Target length: about 52 seconds, 8 cues
- Why: Lesson 1.1.1 has no worked-example clip of its own: it borrows hand-rankings-ladder, which teaches the whole hand ladder that lesson 1 deliberately leaves to course 1.2 and says "showdown" before lesson 1.1.2 teaches it.

```text
01  A Deck Has Fifty-Two Cards: Thirteen Ranks, From Two Up To Ace, In Each Of Four Suits.
02  Read The Rank In The Corner First, Then The Suit. Q With A Spade Is The Queen Of Spades,
03  And Ten Is Written As T. No Suit Ranks Above Another, So Read The Shape, Not The Color:
04  Hearts And Diamonds Are Both Red. You Get Two Private Cards, And The Dealer Turns Up
05  Five Shared Cards On The Board. You Hold The Ace Of Clubs And Four Of Diamonds. The
06  Board Is Ace, King, King, Seven, Two. Keep Both Aces, Both Kings And The Seven. Your
07  Four And The Shared Two Stay Out, Because A Hand Is Always Exactly Five Cards. Two Cards
08  Of The Same Rank Make A Pair, The First Step Up The Ladder Of Hands.
```

#### Re-shoot: `deal-to-pot`

- Title: One Hand From Deal To Pot
- Lessons after the production pass: 1.1.2, 1.1.3, 1.1.4
- Target length: about 50 seconds, 8 cues
- Why: Plays first in lesson 1.1.2 but names the dealer button, small blind and big blind (taught 1.1.3) and a king kicker (taught 1.2.1) without defining them, and says "pocket fives" before pocket pairs are taught.

```text
01  A Round Disc Called The Dealer Button Marks Where The Deal Starts. The Next Two Seats
02  Clockwise Post Forced Bets Called Blinds. The Small Blind Is The First Of Those Seats
03  And Posts One Chip. The Big Blind Is The Second And Posts Two. You Hold Ace-King On The
04  Button. You Put In Two, The Small Blind Adds One, And The Big Blind Adds Nothing: Six
05  Chips In The Pot. The Flop Brings Three Shared Cards: Ace, Seven, Two. The Turn Adds A
06  Four And The River A Nine. Nobody Bets. At Showdown, Your Pair Of Aces Beats A Pair Of
07  Fives And A Pair Of Sevens, And You Win Six Chips. Replay The Flop: You Bet Four, Both
08  Opponents Fold, And The Pot Is Yours Without A Showdown.
```

#### Re-shoot: `best-five`

- Title: Which Five Cards Win?
- Lessons after the production pass: 1.2.3, 1.2.4
- Target length: about 50 seconds, 8 cues
- Why: Half the narration teaches "counterfeited" pocket fives on K-K-7-7-A. No lesson in the rewritten course teaches counterfeiting, and the glossary term is never introduced.

```text
01  At Showdown You Can Use Seven Cards: Your Two Private Cards And The Five On The Board.
02  Only Your Best Five Count. On King, King, Seven, Five, Two, Ace-Queen Faces Ace-Jack.
03  Both Have A Pair Of Kings And An Ace, So Compare The Next Card: Your Queen Beats The
04  Jack. On Ten, Jack, Queen, King, Ace In Mixed Suits, Neither Nine-Eight Nor Six-Four
05  Beats The Board. Both Players Play The Board And Split Twenty Chips, Ten Each. On King,
06  Nine, Six And Two Of Hearts With The Queen Of Clubs, One Heart In Your Hand Makes A
07  Flush, And The Ace Of Hearts Makes The Highest One. When Tied Hands Cannot Split The Pot
08  Evenly, The Odd Chip Goes To The First Tied Player Clockwise From The Button.
```

#### Re-shoot: `hand-rankings-ladder`

- Title: The Ten Poker Hands And Where An Ace Fits
- Lessons after the production pass: 1.2.1, 1.2.2, 1.2.5
- Target length: about 33 seconds, 6 cues
- Why: Says "a ten-rung ladder" but names only nine hands (no royal flush), and is mapped to lesson 1.1.1, which deliberately leaves the ladder to course 1.2. Re-shot with all ten hands and moved off lesson 1.1.1 (meet-the-cards takes that lesson). The current title promises "counterfeit boards", which the clip never shows.

```text
01  Every Showdown Is Judged On A Ladder Of Ten Hands, From Weakest To Strongest. High Card,
02  One Pair, Two Pair, Three Of A Kind, Straight, Flush, Full House, Four Of A Kind,
03  Straight Flush, And The Royal Flush At The Top. A Flush Beats A Straight Because Five
04  Cards Of One Suit Are Harder To Make Than Five Ranks In A Row. An Ace Plays Low In
05  Ace-Two-Three-Four-Five, Called The Wheel, Or High In Ten-Jack-Queen-King-Ace, Called
06  Broadway. It Never Wraps Around: Queen-King-Ace-Two-Three Is Just Ace-High.
```

#### Re-shoot: `chips-and-side-pots`

- Title: Count Chips And Build A Side Pot
- Lessons after the production pass: 1.3.1, 1.3.2, 1.3.4
- Target length: about 42 seconds, 7 cues
- Why: Plays first in lesson 1.3.1 but says "all-in" (taught 1.3.3) without defining it, and states chip colors as fixed values while lesson 1.3.1 teaches that colors differ between rooms and to read the printed value.

```text
01  Check The Value Printed On Each Chip, Because Colors Differ Between Rooms. Here White Is
02  One, Red Is Five, And Green Is Twenty-Five. Three Reds Plus Two Whites Make Seventeen,
03  And A Column Of Twenty Reds Is One Hundred. Going All-In Means Putting In Every Chip You
04  Have Left. Seat Two Is All-In For Ten, Seat Three Puts In Thirty, And You Cover With
05  Fifty. Ten From Each Of The Three Players Builds A Thirty-Chip Main Pot That All Three
06  Can Win. Twenty More From Seat Three And You Builds A Forty-Chip Side Pot For Just The
07  Two Of You. Your Extra Twenty Comes Back, Because Nobody Matched It.
```

#### Re-shoot: `first-live-table`

- Title: Your First Live Table
- Lessons after the production pass: 2.2.1, 2.2.2, 2.2.3, 2.2.4, 2.2.5, 2.3.2, 2.4.1, 2.4.2, 2.4.5
- Target length: about 46 seconds, 7 cues
- Why: Says one silent oversized chip "is always a call". Lesson 2.2.1 teaches that it is a call only when facing a bet; when nobody has bet it is a bet of the chip's full value. The clip also says nothing that lesson 2.4.1 (checking the game, buy-in and ID before the visit) teaches.

```text
01  Before You Go, Check That The Game Is No-Limit Hold'em, Know The Buy-In, And Bring Photo
02  ID. Give Your Name At The Desk, Buy Chips At The Cage, And Tell The Dealer You Will Wait
03  For The Big Blind. Facing A Bet, One Oversized Chip Put Out Silently Is A Call. When
04  Nobody Has Bet, It Is A Bet Of That Chip's Full Value. To Raise, Say Raise To And The
05  Total First, Then Move Your Chips In One Motion. Keep Your Cards On The Felt, Peek At
06  The Near Corners, Rest A Chip On Top, And Stack Your Bet Neatly In Front Of You. At
07  Showdown, Table Both Cards Face Up And Let The Dealer Read Them.
```

#### Re-shoot: `starting-hand-chart-and-dominance`

- Title: Reading The 13x13 Chart And Avoiding Dominated Hands
- Lessons after the production pass: 3.1.1, 3.1.2, 3.1.3, 3.1.4, 3.1.5
- Target length: about 29 seconds, 6 cues
- Why: Plays first in lesson 3.1.1 but counts "three seven outs" before lesson 3.1.3 introduces outs. Now also the clip for lesson 3.1.5 (fold and wait), so the re-shoot ends on that fold.

```text
01  On The Thirteen-By-Thirteen Chart, Pocket Pairs Run Down The Diagonal, Suited Hands Sit
02  Above It, And Offsuit Hands Sit Below It. Ace-Seven Offsuit Looks Tempting, But Against
03  Ace-Queen It Is Dominated: When You Both Pair The Ace, Their Queen Beats Your Seven.
04  Connected Suited Hands Like Nine-Eight Of Spades Can Make Straights And Flushes, While
05  Nine-Three Rarely Connects. From Early Seats, Fold Weak Offsuit Aces, Watch The Table,
06  And Wait For A Better Spot.
```

#### Re-shoot: `facing-raises-3bets-and-squeezes`

- Title: Facing An Open: Fold, Call In Position, 3-Bet Or Squeeze
- Lessons after the production pass: 3.3.1, 3.3.2, 3.3.4, 3.3.5
- Target length: about 45 seconds, 7 cues
- Why: Teaches squeeze sizing as "four times the open plus one extra open per caller" for every seat. Lessons 3.3.2 and 3.3.4 teach three times the open in position and four times out of position, plus two to three big blinds per caller (about 10 to 11 big blinds in position over a 2.5 open and one caller). Also omits the small-blind 3-bet-or-fold rule of lesson 3.3.5.

```text
01  Facing A Raise, You Need A Stronger Hand To Call Than To Open, And An Early-Position
02  Raise Deserves The Most Respect. The Big Blind Is The First Bet, The Open Is The Second,
03  And A Re-Raise Of The Open Is A Three-Bet. Three-Bet Queens Or Better And Ace-King For
04  Value, About Three Times The Open In Position And Four Times Out Of Position. After An
05  Open And A Call, A Three-Bet Is A Squeeze. Add Two To Three Big Blinds For Each Caller,
06  So Over A Two-And-A-Half Open And One Caller, Squeeze To About Ten In Position. In The
07  Small Blind, Three-Bet Or Fold, And Save Most Calls For The Button And The Big Blind.
```

#### Re-shoot: `flop-textures-and-range-advantage`

- Title: Dry Vs Wet Flops, Range Advantage And Hand Buckets
- Lessons after the production pass: 4.1.1, 4.1.2, 4.1.3, 4.1.4, 4.1.5
- Target length: about 33 seconds, 6 cues
- Why: Names four buckets as "strong value, medium showdown, draw, or air". Lesson 4.1.1 teaches four different buckets: very strong, strong one pair, medium, and draws and nothing, each with its own job.

```text
01  Name Your Hand, Then Sort It Into One Of Four Buckets: Very Strong, Strong One Pair,
02  Medium, Or Draws And Nothing. Very Strong Hands Build The Pot, Strong One Pair Bets For
03  Value, Medium Hands Keep The Pot Small, And Weak Hands Usually Check. King-Seven-Two
04  Rainbow Is Dry And Suits The Preflop Raiser. Nine-Eight-Six Two-Tone Is Wet And Suits
05  The Big Blind's Calling Hands. Never Guess One Exact Hand. Picture The Range Your
06  Opponent Could Hold, And Narrow It With Every Check, Call, Or Raise.
```

#### Re-shoot: `player-archetypes-and-exploits`

- Title: Spotting Player Types And Adjusting Cleanly
- Lessons after the production pass: 5.1.1, 5.1.2, 5.1.3, 5.1.4, 5.1.5
- Target length: about 42 seconds, 7 cues
- Why: Says "every opponent falls into four core styles" with invented names (Passive Pete, Tight Tina, Maniac Mike, Solid Sam). Lesson 5.1.1 teaches four rough types (calling station, nit, maniac, TAG) as labels you revise. Also says sitting to a loose player's left puts you in position "on every single street"; lesson 5.1.5 teaches that the blinds and button change that order.

```text
01  Ask Two Questions About Each Player: How Many Hands Do They Play, And Do They Mostly
02  Call Or Mostly Bet And Raise? Most Players Fit A Rough Type. A Calling Station Calls Too
03  Much, A Nit Folds Too Much, A Maniac Bets And Raises With Almost Anything, And A TAG
04  Plays Few Hands Aggressively. Value Bet The Calling Station And Do Not Bluff Them. Steal
05  From The Nit, But Believe Their Raises. Against A Maniac, Play Stronger Hands And Let
06  Them Bet Into You. When You Can, Sit To The Maniac's Left So They Usually Act Before
07  You, And Treat Every Label As A Clue You Can Revise.
```

#### Re-shoot: `icm-money-bubble-and-final-tables`

- Title: ICM Survival: The Money Bubble And Final Tables
- Lessons after the production pass: 5.2.4, 5.2.5
- Target length: about 36 seconds, 7 cues
- Why: Calls the bubble asymmetry itself "ICM"; lesson 5.2.4 teaches ICM as a model that puts prize values on stacks. The final-table line ("when a four-big-blind micro-stack is about to blind out, fold marginal hands") can be heard as advice to the micro-stack, which lesson 5.2.4 tells to shove before it runs out.

```text
01  With Six Players Left And Five Paid, The Next Player Out Wins Nothing. That Point Is
02  Called The Money Bubble. Near The Prizes, Losing Your Stack Costs More Prize Value Than
03  Doubling It Adds. The Independent Chip Model, Or ICM, Puts Numbers On That. In This
04  Course's Example, Calling A Bigger Stack's All-In Needs About Seventy-Six Percent To
05  Break Even, Not Fifty. At A Final Table, Medium Stacks Avoid Close All-Ins While A Short
06  Stack Is Still In, The Chip Leader Applies Pressure, And A Very Short Stack Shoves
07  Before It Runs Out.
```

#### Re-shoot: `play-budget-variance-and-ev-review`

- Title: Play Budget, Variance And Decision-First Review
- Lessons after the production pass: 5.3.1, 5.3.2, 5.3.3
- Target length: about 38 seconds, 7 cues
- Why: Says twenty and fifty buy-ins mean normal swings "never knock you out of your game". Lesson 5.3.1 teaches 20 to 30 and 50 to 100 or more buy-ins as guidelines that cannot guarantee your money will last, and that real-money play is for adults with money they can afford to lose.

```text
01  Only Play For Real Money With Money You Can Afford To Lose, And Only As An Adult Where
02  The Local Law Allows It. Smarter.Poker Itself Uses Play Credits Only. Common Guidelines
03  Are Twenty To Thirty Buy-Ins For Cash Games And Fifty To One Hundred For Tournaments,
04  But No Guideline Guarantees Your Money Will Last. Pocket Aces All-In Against Pocket
05  Kings Before The Flop Win About Eighty-Two Percent Of The Time, So The Kings Still Win
06  Almost One Time In Five. If A King Comes On The River, Your Decision Was Still Right.
07  Judge The Decision, Not The Result.
```

#### Re-shoot: `four-step-hand-checklist-and-logging`

- Title: Your Hand Checklist And Fifteen-Second Hand Notes
- Lessons after the production pass: 5.4.1, 5.4.2
- Target length: about 31 seconds, 5 cues
- Why: Says to log hands "right after any big pot" and leaves your cards out of the five facts. Lesson 5.4.2 teaches logging the hands where you were unsure, not just the biggest pots, with stakes, stacks, seats, your cards, the board and every bet. The checklist also differs from lesson 5.4.1. It is also borrowed by lesson 5.4.5, which gets its own clip (first-real-session).

```text
01  Before The Flop, Check Your Seat, The Action Before You, Your Hand, And The Stacks. On
02  Every New Card, Ask What You Have, What Could Beat You, What It Costs, Who You Are
03  Playing, And Why You Would Bet. After The Hand, Take Fifteen Seconds To Note The Stakes,
04  Both Stacks, The Seats, Your Cards, The Board, And Every Bet In Order. Log The Hands
05  Where You Were Unsure, Not Just The Biggest Pots, And Write The Result Last.
```

#### Re-shoot: `ten-graduation-spot-rehearsals`

- Title: Final Rehearsal: Five Common Decisions And Five New Situations
- Lessons after the production pass: 5.4.3, 5.4.4
- Target length: about 31 seconds, 5 cues
- Why: Lists ten spots that are not the ten hands of lessons 5.4.3 and 5.4.4 (it adds button steals, folding to three-barrels, "spotting counterfeited boards" and "catching busted bluffs", which those lessons never practice, and leaves out the set on a busy board, checking back a medium top pair, value betting a calling station and folding kings to a check-raise). "Counterfeited" is never taught anywhere in the course.

```text
01  Five Common Decisions: Price A Flush Draw Before You Call, Bet Small On A Dry Flop,
02  Raise Three Of A Kind On A Busy Board, Check Back A Medium Top Pair, And Value Bet The
03  River When Worse Hands Can Call. Five New Situations: Give Up With Nothing Against Three
04  Opponents, Bet Big For Value Against A Calling Station, Fold Kings To A Quiet Player's
05  Check-Raise, Shove Ten Big Blinds From The Button, And Fold Ace-Jack On The Bubble.
```

#### New clip: `first-real-session`

- Title: Play Your First Real Session
- Lessons after the production pass: 5.4.5
- Target length: about 44 seconds, 8 cues
- Why: The graduation lesson 5.4.5 currently borrows the hand-checklist clip, which never mentions planning a session, limits, age rules or reviewing by decisions.

```text
01  Plan At Home, Before Anything Is At Stake: A Budget You Can Afford To Lose, The Smallest
02  Stakes, A Stop Time, A Stop-Loss, And One Focus. For Example, At A One-Two Cash Game,
03  Stop After Two Hours Or After Losing One Buy-In. Real-Money Poker Is For Adults Only, So
04  Check The Local Law And Bring Photo ID. At The Table, Run Your Checklist Every Hand,
05  Play Tight From Early Seats, Value Bet Callers, And Respect Big Raises. Stop At Your
06  Limits Or At The First Sign Of Tilt, Whatever Just Happened. Afterward, Grade Two Or
07  Three Hands By The Decision, Not The Result. Nobody Wins Every Session, And No Course
08  Can Promise Profit.
```

