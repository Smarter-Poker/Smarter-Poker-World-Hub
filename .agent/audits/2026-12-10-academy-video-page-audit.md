# Academy video-to-page audit, 2026-12-10

Owner standard: the Academy is for brand-new players. Every page must be simple and make sense, and every video must match the course page it appears on. This audit maps every place the Academy shows a video, compares each video with its page, fixes what can be fixed in source, and lists exactly what needs a re-render. It follows `docs/academy-video-alignment-2026-12-09.md` (the December 9 re-shoot of 13 clips and two new clips) and checks the result.

Law test: `__tests__/academy-video-matches-page.law.test.mjs` (added to `.github/workflows/academy-regression-gate.yml`).

## Method

- Page text: Course 1 lessons from `src/content/academy/phases/phase1-5.js` (through `lessonsIndex.js`), Course 2 lessons from `src/content/academy/course2/unitA-D.mjs`; reader pages built with `buildLessonReaderPages` exactly as the reader does.
- Video words: worked-example and bonus transcripts (`lessonVideos.json`, `academyBonusVideos.json`; captions equal these, pinned by `training-poker-academy.law.test.mjs`), foundation `.vtt` captions, Course 2 scene data and cues in `scripts/academy-video/course2DemoScripts.mjs`.
- Video pictures: every clip poster in `public/academy/clips` was read (header text by OCR, plus visual checks of the `your-turn` and `semi-bluffs-blockers-and-river-reads` posters). The older clips bake a "Phase N · Lessons ..." header and their title into every frame; those were compared with the current lesson mapping. Full frame-by-frame review of every clip was not done.
- Placement: `lessonReaderPages.mjs` (foundation clips and Course 2 demos), `AcademyWorkedExample.jsx` (worked-example clip under "Worked Example & Video" on every Course 1 lesson), `PHASE_KICKOFF_VIDEO_SLUGS` in `pages/hub/training/academy/index.js` and `[phaseId]/[courseId].js`, `LAB_DEMO_VIDEO_SLUGS` in `labs/LabDispatcher.jsx`, and the video library (`AcademyVideoLibrarySection.jsx`).
- Spanish captions and transcripts were not changed or audited (owner: no Spanish work now). No English caption was changed, so no Spanish caption became wrong.

## Counts

| Surface | Pairings | Match | Fixed | Needs re-render |
| --- | --- | --- | --- | --- |
| Worked-example clip on each Course 1 lesson | 100 | 90 | 0 | 10 |
| Narrated card clips on Course 1 reader pages | 14 | 12 | 0 | 2 |
| Course 2 demonstrations on Course 2 reader pages | 20 | 20 | 0 | 0 |
| Phase kickoff videos (home chapter panel and course page) | 5 | 5 | 0 | 0 |
| Lab demo video above each interactive lab | 12 | 9 | 1 | 2 |
| Library-only bonus clips (library card title versus clip) | 12 | 11 | 0 | 1 |
| **Total** | **163** | **147** | **1** | **15** |

No Course 1 or Course 2 page text says "watch the video" (or similar) without a video; the law test now pins that.

## Fixes made in source

1. `labs/LabDispatcher.jsx`: the `table-flow` lab (Course 1.1, a step-by-step walk of one hand from the blinds to the pot, plus side pots and chip counting) played `lab-demo-six-max-orbit-simulator`, a clip about opening ranges widening seat by seat, a Phase 3 idea the lab never teaches. It now plays `deal-to-pot` ("One Hand From Deal To Pot"), the Course 1.1 clip of exactly what the lab walks through. The orbit clip stays in the video library.
2. `labs/LabDispatcher.jsx`: the button above every lab said "Watch Club Arena Demo", but the clips are lab quick-starts and lesson examples. It now says "Watch The Lab Demo".
3. `AcademyInlineVideoButton.jsx`: an open video's button always said "Hide Club Arena Demo", including the phase kickoff videos ("Watch Phase 1 Kickoff Video" became "Hide Club Arena Demo"). It now says "Hide Video"; the unused default label is "Watch The Video".

The lesson-clip mapping itself was not changed: every remaining mismatch is in the recorded clip (narration equals captions, and the older clips bake the lesson numbers and title into the picture), and the existing law in `academy-clips-teach-before-they-use.law.test.mjs` requires every lesson to keep exactly one clip. Moving a clip would leave its lesson without one or put a clip on a lesson it teaches less well.

## Worked-example clips (100 lesson pairings)

| Lesson | Clip | Verdict | Reason |
| --- | --- | --- | --- |
| 1-1-1 Meet the Cards | `meet-the-cards` | match | Same hand as the page (A♣ 4♦ on A K K 7 2), rank, suit, exactly five cards. |
| 1-1-2 How a Hand Is Won | `deal-to-pot` | match | Shows winning at showdown and by everyone folding, the two ways the page teaches. |
| 1-1-3 Find the Button and Blinds | `deal-to-pot` | match | Defines the button and both blinds (1 and 2) as the page does. |
| 1-1-4 Follow the Deal | `deal-to-pot` | match | Flop, turn and river dealt in order, as the page teaches. |
| 1-1-5 Check, Bet, Call, Raise or Fold | `your-turn` | needs re-render | Baked header reads "Lessons 1.3.3, 1.3.5, 1.4.2 & 3.3.3", not 1.1.5; second half previews the minimum re-raise and heads-up order, which 1.1.5 leaves to later lessons (R1). |
| 1-2-1 Spot a Pair | `hand-rankings-ladder` | match | Hand ladder from high card up; pair, two pair, three of a kind in order. |
| 1-2-2 Recognize the Stronger Hands | `hand-rankings-ladder` | match | Straight, flush, full house, quads, straight flush, royal flush; flush beats straight. |
| 1-2-3 Pick Your Best Five Cards | `best-five` | match | Best five of seven; both players play a T-J-Q-K-A board. |
| 1-2-4 Break a Tie | `best-five` | match | Next card breaks the kings tie; split pot and odd chip. |
| 1-2-5 Where an Ace Fits | `hand-rankings-ladder` | match | Wheel and Broadway; no wrap-around, same as the page. |
| 1-3-1 Count Your Chips | `chips-and-side-pots` | match | Read the printed value because colors differ; counts columns. |
| 1-3-2 Read a Stack at a Glance | `chips-and-side-pots` | match | A column of twenty chips worth 5 is 100, the page method. |
| 1-3-3 Size a Legal Raise | `your-turn` | match | Raise from 2 to 6 is a jump of 4, minimum re-raise to 10: the page numbers exactly. |
| 1-3-4 What All-In Means | `chips-and-side-pots` | match | All-in, main pot and side pot built step by step (different stack sizes from the page example, same rule). |
| 1-3-5 Choose a Game Format | `poker-formats-and-goals` | needs re-render | Baked header reads "Lessons 1.1.1, 1.1.4 & 1.1.5"; opens on the 52-card deck; says you can leave a cash game "any time" where the page says between hands (R2). |
| 1-4-1 Find Your Seat | `six-max-positions` | match | Six seat names clockwise from the button, the page list. |
| 1-4-2 Whose Turn Is It? | `six-max-positions` | needs re-render | Content matches (UTG first preflop, small blind first after the flop) but the baked header lists 1.4.1, 1.4.3, 1.4.4 and 1.4.5, not 1.4.2 (R3). |
| 1-4-3 See Why Acting Last Helps | `six-max-positions` | match | Button acts last after the flop and gains information. |
| 1-4-4 Play From the Button | `six-max-positions` | match | Small blind first, button last after the flop. |
| 1-4-5 Choose Hands by Position | `six-max-positions` | match | UTG has five players behind, so play strongest hands early. |
| 2-1-1 Read a Hand Name | `table-talk-decoded` | match | Suited "s" and offsuit "o", as the page. |
| 2-1-2 Name the First Bets | `table-talk-decoded` | match | Limp, open and three-bet defined in order. |
| 2-1-3 Name the Bets After the Flop | `table-talk-decoded` | match | Continuation bet by the preflop raiser. |
| 2-1-4 Describe the Board | `table-talk-decoded` | match | K-7-2 rainbow dry, J-T-8 two hearts wet; cooler defined. |
| 2-1-5 Understand Table Talk | `table-talk-decoded` | match | Muck defined as the page does. |
| 2-2-1 Call With One Chip | `first-live-table` | match | Silent oversized chip facing a bet is a call; when nobody has bet it bets its value. |
| 2-2-2 Make Your Bet in One Motion | `first-live-table` | match | Say the amount, then move chips in one motion. |
| 2-2-3 Say Exactly What You Mean | `first-live-table` | match | Say "raise to" and the total first. |
| 2-2-4 Protect Your Cards | `first-live-table` | match | Cards on the felt, peek at corners, chip on top. |
| 2-2-5 Show a Hand for the Pot | `first-live-table` | match | Table both cards face up and let the dealer read them. |
| 2-3-1 Let Each Player Decide | `etiquette-and-floor-safety` | match | Stay quiet during hands you folded. |
| 2-3-2 Move Chips and Cards Clearly | `first-live-table` | match | Stack your bet in front of you. |
| 2-3-3 Ask for a Ruling | `etiquette-and-floor-safety` | match | Hands off your cards, say "Floor, please". |
| 2-3-4 Keep the Game Moving | `etiquette-and-floor-safety` | match | Wait until the action reaches you; partial (phones and pace not shown). |
| 2-3-5 Take Your Seat Online | `etiquette-and-floor-safety` | needs re-render | Page teaches online seats (turn indicator, amount to call, time bank); the clip is all live-room etiquette and never mentions online play (R4). |
| 2-4-1 Before Your First Visit | `first-live-table` | match | Check the game is No-Limit Hold'em, know the buy-in, bring photo ID. |
| 2-4-2 Join a Live Table | `first-live-table` | match | Name at the desk, chips at the cage, wait for the big blind. |
| 2-4-3 Stack and Count Chips | `etiquette-and-floor-safety` | match | Keep high-denomination chips visible, the page rule. |
| 2-4-4 Ask About Optional Rules | `etiquette-and-floor-safety` | match | Optional straddle of two big blinds; you never have to straddle. |
| 2-4-5 Rehearse Your First Session | `first-live-table` | match | Walks the first-visit steps the page rehearses. |
| 3-1-1 Read a Starting-Hand Chart | `starting-hand-chart-and-dominance` | match | Pairs on the diagonal, suited above, offsuit below. |
| 3-1-2 Compare Starting Hands | `starting-hand-chart-and-dominance` | match | Suited connected hands make straights and flushes; 9-3 rarely connects. |
| 3-1-3 Look for Connected Cards | `starting-hand-chart-and-dominance` | match | Connected suited 9-8 versus 9-3. |
| 3-1-4 When a Pair Is Second Best | `starting-hand-chart-and-dominance` | match | A7o dominated by AQ: the kicker decides, as A5 versus AK on the page. |
| 3-1-5 Fold and Wait for a Better Spot | `starting-hand-chart-and-dominance` | match | Fold weak offsuit aces early and wait for a better spot. |
| 3-2-1 Be First to Raise | `open-raising-by-position` | match | Open-raise instead of limping. |
| 3-2-2 Starting From Early Position | `open-raising-by-position` | match | UTG opens about 15% with five players behind. |
| 3-2-3 Add Hands in Middle Position | `open-raising-by-position` | match | Fewer players behind means a wider range (UTG to button; middle seats implied). |
| 3-2-4 Open From Late Position | `open-raising-by-position` | match | Button opens about 45% (page 43-45%). |
| 3-2-5 Choose an Opening Size | `open-raising-by-position` | match | 2.5 big blinds online, 3 live, plus one per limper. |
| 3-3-1 Face an Opening Raise | `facing-raises-3bets-and-squeezes` | match | Need a stronger hand to call than to open; respect early raises. |
| 3-3-2 Understand a Re-Raise | `facing-raises-3bets-and-squeezes` | match | Three-bet defined; 3x in position, 4x out of position. |
| 3-3-3 Defend the Big Blind | `your-turn` | match | Posted big blind counts toward the call (call 4 more to 6; page: 3 more to 5). |
| 3-3-4 Raise After a Raise and a Call | `facing-raises-3bets-and-squeezes` | match | Squeeze defined; add 2-3 big blinds per caller. |
| 3-3-5 Think Before Calling | `facing-raises-3bets-and-squeezes` | match | Small blind: three-bet or fold. |
| 3-4-1 Count Helpful Cards | `price-a-draw` | match | Nine hearts plus three fours: 12 clean outs. |
| 3-4-2 Estimate a Draw | `price-a-draw` | match | Turns outs into a percent (26%); rule-of-2 arithmetic not spoken. |
| 3-4-3 Work Out the Price of a Call | `price-a-draw` | match | 20 into 20 needs 33.3%. |
| 3-4-4 Look Beyond This One Result | `price-a-draw` | match | Judge the call over the long term, not this card. |
| 3-4-5 Compare Stacks With the Pot | `stack-to-pot-ratio-commitment` | match | SPR defined as the page does; SPR 2 versus 10. |
| 4-1-1 What Did the Flop Give You? | `flop-textures-and-range-advantage` | match | The same four buckets the page teaches. |
| 4-1-2 Read the Flop | `flop-textures-and-range-advantage` | match | Dry K-7-2 rainbow versus wet two-tone board. |
| 4-1-3 Spot Paired and Single-Suit Boards | `flop-textures-and-range-advantage` | needs re-render | Page teaches paired and single-suit (monotone) flops; the clip shows only dry versus wet boards (R5). |
| 4-1-4 Who Can Have the Strongest Hand? | `flop-textures-and-range-advantage` | match | Which board suits the raiser and which the big blind. |
| 4-1-5 Think in Groups of Hands | `flop-textures-and-range-advantage` | match | Picture the range and narrow it with each action. |
| 4-2-1 Give Your Bet a Purpose | `value-betting-pot-control-and-raises` | needs re-render | Content matches (the two questions before a bet) but the baked header reads "Lessons 4.3.1 To 4.3.5" (R6). |
| 4-2-2 Try a Small Flop Bet | `continuation-betting-and-multiway` | match | Small third-pot bet on dry A-8-3. |
| 4-2-3 When a Larger Bet Makes Sense | `continuation-betting-and-multiway` | match | About 70% pot on wet J-T-6 (page two-thirds to three-quarters). |
| 4-2-4 Check Behind | `continuation-betting-and-multiway` | match | Check medium hands on wet boards; shown by the betting player. |
| 4-2-5 Play Against Several Opponents | `continuation-betting-and-multiway` | match | Fewer bluffs against two or more opponents. |
| 4-3-1 Decide Whether to Bet Again | `continuation-betting-and-multiway` | needs re-render | Content matches (c-bet as the preflop raiser) but the baked header reads "Lessons 4.2.1 To 4.2.5" and the baked title differs from the listed title (R7). |
| 4-3-2 Build a Pot With a Strong Hand | `value-betting-pot-control-and-raises` | match | Bet so worse hands pay. |
| 4-3-3 Find a Small River Value Bet | `value-betting-pot-control-and-raises` | match | 40% river value bet (page one-third to one-half). |
| 4-3-4 Keep a Medium Hand Manageable | `value-betting-pot-control-and-raises` | match | "If neither, check" keeps a medium hand small. |
| 4-3-5 Reconsider After a Big Raise | `value-betting-pot-control-and-raises` | match | Passive player's big turn check-raise: fold one pair. |
| 4-4-1 Read the Turn Card | `semi-bluffs-blockers-and-river-reads` | needs re-render | Page teaches reading the turn card; the clip never discusses a turn card although its baked title promises "Turn Shifts" (R8). |
| 4-4-2 Bluff With a Draw | `semi-bluffs-blockers-and-river-reads` | match | Semi-bluff Q-J of hearts with nine outs. |
| 4-4-3 Choose a Bluff Candidate | `semi-bluffs-blockers-and-river-reads` | match | Ace of spades blocker makes the best bluff candidate. |
| 4-4-4 Choose Who to Bluff | `semi-bluffs-blockers-and-river-reads` | match | Never bluff a calling station. |
| 4-4-5 Decide on the River | `semi-bluffs-blockers-and-river-reads` | match | Check that the river story makes sense before calling. |
| 5-1-1 Notice Playing Patterns | `player-archetypes-and-exploits` | match | Two questions: how many hands, call or raise. |
| 5-1-2 Play Against Frequent Callers | `player-archetypes-and-exploits` | match | Value bet the calling station; avoid bluffs. |
| 5-1-3 Play Against Selective Opponents | `player-archetypes-and-exploits` | match | Steal from the nit, believe their raises. |
| 5-1-4 Play Against Frequent Raisers | `player-archetypes-and-exploits` | match | Against a maniac, let them bet into you. |
| 5-1-5 Choose a Comfortable Table | `player-archetypes-and-exploits` | match | Sit to the loose player's left when you can. |
| 5-2-1 Cash Games and Tournaments | `tournament-stacks-and-push-fold` | match | Stack in big blinds shrinks as levels rise. |
| 5-2-2 Measure a Tournament Stack | `tournament-stacks-and-push-fold` | match | 15,000 chips: 30, then 15, then 10 big blinds. |
| 5-2-3 When a Stack Gets Short | `tournament-stacks-and-push-fold` | match | At 12 big blinds an all-in beats raise-fold. |
| 5-2-4 Understand the Money Bubble | `icm-money-bubble-and-final-tables` | match | Bubble defined; ICM named as the model that prices it. |
| 5-2-5 Adjust at a Final Table | `icm-money-bubble-and-final-tables` | match | Medium stacks, chip leader and very short stack roles. |
| 5-3-1 Set a Play Budget | `play-budget-variance-and-ev-review` | match | Money you can afford to lose; guidelines are not guarantees. |
| 5-3-2 Expect Ups and Downs | `play-budget-variance-and-ev-review` | match | Aces versus kings win about 82%. |
| 5-3-3 Review the Decision | `play-budget-variance-and-ev-review` | match | Judge the decision by what you knew. |
| 5-3-4 Know When to Pause | `tilt-reset-and-session-ritual` | needs re-render | Sit out and warning signs agree; the first caption has no verb ("... Wanting To Get Even Fast Early Tilt Alarms") and the stop-loss and time limit the page teaches are absent (R9). |
| 5-3-5 Prepare and Reflect | `tilt-reset-and-session-ritual` | needs re-render | Page teaches a warm-up goal and a one-hand review; the clip is tilt signs and breathing only (R9). |
| 5-4-1 Use a Hand Checklist | `four-step-hand-checklist-and-logging` | match | Preflop checks, then the questions on every new card. |
| 5-4-2 Record a Hand | `four-step-hand-checklist-and-logging` | match | Stakes, stacks, seats, cards, board, every bet in order. |
| 5-4-3 Practice Five Common Decisions | `ten-graduation-spot-rehearsals` | match | Names the same five decisions as the page. |
| 5-4-4 Practice Five New Situations | `ten-graduation-spot-rehearsals` | match | Names the same five new situations as the page. |
| 5-4-5 Play Your First Real Session | `first-real-session` | match | Budget, stop time, stop-loss and one focus, as the page. |

Note: `your-turn` (1.3.3, 3.3.3), `six-max-positions`, `price-a-draw` (also lists 3.1.5), `etiquette-and-floor-safety`, `continuation-betting-and-multiway` and `value-betting-pot-control-and-raises` all bake an older lesson list into the header. The rows above are marked re-render only where the header leaves out the lesson the learner is on.

## Narrated card clips (14 pairings, `public/academy/foundations`)

| Clip | Page | Verdict | Reason |
| --- | --- | --- | --- |
| `read-card` | 1.1.1 page 1, Meet the Cards | match | Q♠ read as rank then suit, as the page; adds 8♥. |
| `ranks` | 1.1.1 page 2, Reading Card Ranks | match | 13 ranks, two to ace, letters J Q K A. |
| `suits` | 1.1.1 page 3, The Four Suits | match | Four queens, shapes not colors. |
| `deal` | 1.1.1 page 4, Your Cards And The Board | match | Hole cards, flop, turn, river. |
| `best-five` | 1.1.1 page 5, Build A Hand Of Exactly Five | needs re-render | First example matches the page (A♣ with A K K 7). The next two examples say "These five cards make a full house" and "an ace-high straight" on lesson 1.1.1, which leaves the hand ladder to Course 1.2 (R10). |
| `pair` | 1.1.1 page 6, Hands Climb A Ladder | needs re-render | Pair of nines matches the page, but the last line, "The three other cards are kickers", uses a word lesson 1.2.1 teaches. The clip glossary law misses it because it matches "kicker" word-bounded and the clip says "kickers" (R11). |
| `high-card` | 1.2.1, High card | match | Ace-high, no pair, straight or flush (different five cards from the page example). |
| `two-pair` | 1.2.1, Two pair | match | Two different pairs and a kicker (kings and fours; page uses kings and sevens). |
| `three-kind` | 1.2.1, Set or Trips | match | Set with a pocket pair, trips with a board pair. |
| `straight` | 1.2.2, Straight | match | Five in a row, wheel, Broadway, no wrap. |
| `flush` | 1.2.2, Flush | match | Five of one suit; shape not color. |
| `full-house` | 1.2.2, Full house | match | Three plus two, name the three first. |
| `quads` | 1.2.2, Four of a kind | match | All four of one rank plus a kicker. |
| `straight-flush` | 1.2.2, Straight flush | match | Straight flush and royal flush. |

## Course 2 demonstrations (20 pairings)

Each opens on the first reader page of the section named in `course2Demos.mjs`, after the earlier sections it recaps. Every figure in each English cue is already pinned to its lesson by `academy-lesson-video-player.test.mjs`; this audit read every demo's frames against its lesson.

| Demo | Lesson and page | Verdict | Reason |
| --- | --- | --- | --- |
| `c2-bankroll-buy-ins` | A.1, A Smaller Edge Needs Far More Money | match | Buy-ins, 19.2 and 29.5 buy-ins, 73.7 at a 2 win rate, 30 and 20. |
| `c2-shot-budget` | A.2, Move Down Without Shame | match | 6,000 bankroll, 1,500 shot, 4,500 left, both lines written. |
| `c2-win-rate-range` | A.3, Why Honesty Matters More Than the Number | match | Per hour and per 100, the 12,000-hand range from section 1, honest logs. |
| `c2-rake-per-100` | A.4, Tournament Fees | match | Cap, 150 per 100 hands, 16.7 per seat, 10.7% and 7% fees. |
| `c2-seat-selection` | A.5, Know When to Leave | match | Watch first, loose player to your right, change tables. |
| `c2-narrow-range` | B.1, Keep the Range Honest | match | 88 to 77 to 27 combos; never one hand. |
| `c2-blockers` | B.2, Using Blockers in Decisions | match | Combo counts, ace blocker, 34 to 21; breaks close spots only. |
| `c2-betting-patterns` | B.3, Online Tables: Timing and Settings | match | Sizes first, timing a weak clue. |
| `c2-stat-sample-size` | B.4, Write Notes That Stay True | match | VPIP and PFR, sample margins, notes. |
| `c2-isolate-recreational` | B.5, Against Regulars | match | Isolate the limper, value bet, standard play against a regular. |
| `c2-tournament-stages` | C.1, Late: Short Stacks and Push or Fold | match | 100, 15 big blinds, M of 6, push or fold below 15. |
| `c2-icm-who-covers` | C.2, Playing a Final Table | match | 40% of chips versus 26.2% of money; who covers whom. |
| `c2-satellite-bounty` | C.3, Bounty Tournaments | match | Satellite fold, bounty lowers 46.5% to 37.7%. |
| `c2-plo-starting-hands` | C.4, Draw to the Best Hand | match | Double-suited, exactly two, nut flush draw 36.4%. |
| `c2-pot-sized-raise` | C.5, Big Draws: Count the Outs | match | Raise to 7, raise to 80, 13-card wrap, 28.9% and 49.9%. |
| `c2-tilt-reset-plan` | D.1, A Reset Plan You Decide in Advance | match | Stop, move, breathe, check, write. |
| `c2-session-plan` | D.2, Sleep, Food and Movement | match | Stop time, three-hour plan, end early, body is preparation. |
| `c2-weekly-study` | D.3, Study What Your Play Shows | match | Four blocks, 120 minutes, one focus. |
| `c2-hand-review-routine` | D.4, Tools on Smarter.Poker | match | Two or three hands, five steps, equity calculator. |
| `c2-process-goals` | D.5, Know the Warning Signs | match | Result range, process goals, responsible play, 1-800-GAMBLER. |

## Phase kickoff videos (5 pairings)

Shown on the Academy home chapter panel ("Watch Chapter N Kickoff Video") and the course page ("Watch Phase N Kickoff Video"); both pages use the same map.

| Phase | Clip | Verdict | Reason |
| --- | --- | --- | --- |
| 1 The Absolute Basics | `phase-1-intro-absolute-basics` | match | Deck, ten hand ranks, kickers, the five actions; Days 1 To 5. |
| 2 Lingo, Rules & Etiquette | `phase-2-intro-lingo-and-live-etiquette` | match | Table lingo, live rules, joining a waitlist; Days 6 To 10. |
| 3 Preflop Strategy & Core Math | `phase-3-intro-preflop-and-math` | match | Ranges UTG to button, outs, rule of 4 and 2, pot odds; Days 11 To 16. |
| 4 Playing After the Flop | `phase-4-intro-postflop-mastery` | match | Board textures, c-bet size, value, pot control, bluffs; Days 17 To 23. |
| 5 Putting It Together | `phase-5-intro-exploits-tournaments-mindset` | match | Player types, push-fold, ICM, tilt, the 10-hand Felt Lab challenge (Phase 5 tier); Days 24 To 30. It does not mention lesson 5.4.5 (first real session); optional polish. |

## Lab demo videos (12 pairings)

| Lab (courses) | Clip | Verdict | Reason |
| --- | --- | --- | --- |
| `table-flow` (1.1) | `deal-to-pot` | fixed | Was the six-max orbit/opening-range clip; now the deal-to-pot hand the lab walks. |
| `showdown-judge` (1.2) | `lab-demo-showdown-judge-speed-arena` | match | K-K-7-7-A puzzle is one of the lab's spots, and the lab teaches counterfeited two pair. |
| `chip-stack-speed` (1.3, 2.4) | `lab-demo-chip-stack-five-second-count` | match | 25 + 15 + 4 = 44, as the lab drills. |
| `position-radar` (1.4) | `lab-demo-position-radar-drill` | match | UTG first preflop, small blind first after the flop. |
| `lingo-decoder` (2.1) | `lab-demo-lingo-decoder-challenge` | match | Decoding a table-talk sentence. |
| `floor-ruling` (2.2, 2.3) | `lab-demo-floor-director-ruling-quiz` | needs re-render | Says one oversized chip "is always a call"; lesson 2.2.1 says it usually is, in most live rooms (R12). |
| `hand-matrix` (3.1-3.3) | `lab-demo-hand-matrix-snap-drill` | match | KJo fold UTG, open on the button. |
| `pot-odds-outs` (3.4, 5.2) | `lab-demo-pot-odds-rule-of-4-and-2` | match | 9 outs x 2 = 18% versus 33% for a pot bet. |
| `board-texture` (4.1-4.4, 5.1) | `flop-textures-and-range-advantage` | match | Dry versus wet boards, as the lab. |
| `felt-lab` (5.3, 5.4) | `lab-demo-felt-lab-training-wheels` | match | Training wheels levels and the 10-hand match. |
| `plo-variant-trap` (arcade link) | `omaha-two-cards` | needs re-render | Two-card rule matches the lab, but the baked header reads "Phase 5 Bonus - Lesson 5.4.5", and lesson 5.4.5 is now Play Your First Real Session (R13). |
| `villain-story` (arcade link) | `semi-bluffs-blockers-and-river-reads` | match | Ends on checking that the flop, turn and river story makes sense. |

Observation outside video scope: Course 5.1 (Observe Your Opponents) uses the board-texture lab and Course 5.2 (tournaments) uses the pot-odds lab. Each video matches its lab; whether those labs fit those courses is a curriculum decision.

## Library-only bonus clips (12 pairings)

| Clip | Verdict | Reason |
| --- | --- | --- |
| `academy-welcome-zero-to-hero` | needs re-render | Promises to take beginners "to confident winning players in thirty days" (lesson 5.4.5: no course can promise profit) and counts "eight interactive mini-labs" (ten labs are used in the course) (R14). |
| `graduation-bridge-first-20-hands` | match | Graduate handoff to the first twenty play-credit hands, as titled. |
| `live-cam-shielded-peek-and-card-protector` | match | As titled. |
| `live-cam-oversized-chip-call-vs-raise` | match | Facing a 5 bet, a silent 25 chip is a call (agrees with 2.2.1). |
| `live-cam-one-motion-vs-string-bet` | match | As titled (transcript has an em dash; style only). |
| `live-cam-twenty-chip-barrels-and-big-chips-front` | match | As titled. |
| `live-cam-burn-and-turn-dealer-procedure` | match | As titled. |
| `live-cam-prompt-showdown-vs-slowroll` | match | As titled (em dash; style only). |
| `live-cam-calling-floor-calmly` | match | As titled. |
| `live-cam-cardroom-arrival-to-first-big-blind` | match | As titled. |
| `lab-demo-six-max-orbit-simulator` | match | A seat-by-seat orbit and opening ranges, as titled; no longer shown above the table-flow lab. |
| `reel-challenge-a-friend-five-hand-duel` | match | As titled. |

## Re-render items

None of these can be fixed by editing text: the captions are the recorded narration, and the older clips bake their lesson list and title into every frame. The worked-example and bonus clips were made with Remotion 4.0.547 outside this repository (see `docs/academy-video-alignment-2026-12-09.md`); the foundation card clips have no generator in the repository either. Only the Course 2 demonstrations have a renderer here (`scripts/academy-video/renderCourse2Demos.mjs`), and none of them needs one. Nothing was rendered on this machine.

- **R1 `your-turn`** (lessons 1.1.5, 1.3.3, 3.3.3): header should read "Phase 1 & 3 · Lessons 1.1.5, 1.3.3 & 3.3.3". For 1.1.5, keep the check-versus-call scenes; the minimum re-raise and heads-up scenes run ahead of that lesson (optionally split 1.1.5 off with a short check/bet/call/raise/fold clip).
- **R2 `poker-formats-and-goals`** (1.3.5): header "Phase 1 · Lesson 1.3.5". Drop the opening deck-and-suits scene. Say "In a cash game, blinds stay the same and you can leave between hands" (not "any time"), "In a tournament, blinds rise until you are out or the event ends". Keep table stakes and the decision line.
- **R3 `six-max-positions`**: header should list 1.4.1 to 1.4.5 (1.4.2 is missing).
- **R4 `etiquette-and-floor-safety`** (2.3.5): add an online scene: "Online, check that your seat is highlighted and read the amount to call before you press a button. Use the time bank if you need longer." Header should list 2.3.1, 2.3.3 to 2.3.5, 2.4.3 and 2.4.4.
- **R5 `flop-textures-and-range-advantage`** (4.1.3): add "A paired flop makes full houses possible. Three cards of one suit mean someone may already have a flush."
- **R6 `value-betting-pot-control-and-raises`** (4.2.1): header should read "Lessons 4.2.1 & 4.3.2 To 4.3.5".
- **R7 `continuation-betting-and-multiway`** (4.3.1): header should read "Lessons 4.2.2 To 4.2.5 & 4.3.1", and the baked title "Continuation Betting: Small Range Bets, Big P..." should match the listed title "Continuation Betting: Small Bets, Big Bets And Several Opponents".
- **R8 `semi-bluffs-blockers-and-river-reads`** (4.4.1): add a turn-card scene, for example "The flop has two clubs. A third club on the turn makes a flush possible: recheck who could have it." Otherwise change the baked title so it no longer promises "Turn Shifts" (then the listed title must change with it).
- **R9 `tilt-reset-and-session-ritual`** (5.3.4, 5.3.5): first line "Rushing, calling out of frustration and wanting to get even fast are early signs of tilt." Add the stop-loss and time limit set before play (5.3.4) and "Before you play, pick one habit to practise. Afterwards, write down one hand where it mattered" (5.3.5).
- **R10 foundation `best-five`** (1.1.1 page 5): keep the first example; replace "full house" and "ace-high straight" with neutral wording, for example "Here both private sevens help" / "Here the five shared cards are already your best five".
- **R11 foundation `pair`** (1.1.1 page 6): end with "The king, six and two fill the other three spots", as the page says; no "kickers" until lesson 1.2.1.
- **R12 `lab-demo-floor-director-ruling-quiz`**: "In most rooms, one oversized chip without a verbal raise is a call."
- **R13 `omaha-two-cards`**: header "Graduate Bonus · PLO Trap Lab" (no lesson number).
- **R14 `academy-welcome-zero-to-hero`**: drop the "winning players in thirty days" promise and the lab count, for example "built to take complete beginners to confident, well-prepared players".

When a clip is re-rendered, remove its lessons from `AWAITING_RERENDER` in `__tests__/academy-video-matches-page.law.test.mjs`; that test fails until the list equals the real gaps.

## Re-made (2026-12-10, same day)

All fourteen items were re-made from scripts in `scripts/academy-video/course1ClipScripts.mjs`, each teaching what its page teaches with only words its first lesson has taught. The Remotion project is not available, so the clips are drawn by `scripts/academy-video/renderCourse1Clips.mjs` (SVG frames with real card art and seat avatars, rsvg-convert, ffmpeg H.264/AAC with faststart), narrated by `narrateCourse1Clips.py` (Kokoro-82M, voice af_heart, the reader voice's pinned revision) and recorded and rendered on a GitHub runner by `.github/workflows/academy-course1-clips.yml`, which commits the finished files to the pull request. Burned-in headers are generated from the lessons each clip plays in.

| Item | Clip | Plays in | Now teaches |
| --- | --- | --- | --- |
| R1 | `your-turn` | 1.1.5, 1.3.3, 3.3.3 | Check or bet when nobody has bet; fold, call or raise facing a bet; the posted big blind counts toward the call; the minimum re-raise (labelled as a later lesson). Heads-up order removed. |
| R2 | `poker-formats-and-goals` | 1.3.5 | Cash game: same blinds, leave between hands; tournament: blinds rise, prizes by finishing place, chips cannot be cashed. Deck scene removed. |
| R3 | `six-max-positions` | 1.4.1 to 1.4.5 | Seat names from the button, action order before and after the flop, acting last, five players behind under the gun. |
| R4 | `etiquette-and-floor-safety` | 2.3.1, 2.3.3 to 2.3.5, 2.4.3, 2.4.4 | Adds the online scene: highlighted seat, amount to call, time bank. |
| R5 | `flop-textures-and-range-advantage` | 4.1.1 to 4.1.5 | Adds paired flops (full houses possible) and three cards of one suit. |
| R6 | `value-betting-pot-control-and-raises` | 4.2.1, 4.3.2 to 4.3.5 | Header fixed; same lessons, re-recorded. |
| R7 | `continuation-betting-and-multiway` | 4.2.2 to 4.2.5, 4.3.1 | Header and baked title fixed; opens on whether to bet again (4.3.1). |
| R8 | `semi-bluffs-blockers-and-river-reads` | 4.4.1 to 4.4.5 | Adds the turn card scene: a third club makes a flush possible. |
| R9 | `tilt-reset-and-session-ritual` | 5.3.4, 5.3.5 | Complete first sentence; stop-loss and time limit; one focus before and one hand written down after. |
| R10 | foundation `best-five` | 1.1.1 page 5 | No hand names: both private sevens help; the five shared cards are already your best five. |
| R11 | foundation `pair` | 1.1.1 page 6 | Ends "The king, six and two fill the other three spots" (no "kickers"). |
| R12 | `lab-demo-floor-director-ruling-quiz` | floor-ruling lab | "In most rooms" one silent oversized chip is a call; with no bet it is a bet of its value. |
| R13 | `omaha-two-cards` | plo-variant-trap lab | Header "Graduate Bonus · PLO Trap Lab"; no lesson number. |
| R14 | `academy-welcome-zero-to-hero` | library | No promise of winning; no lab count; "no course can promise profit". |

The re-made clips carry English captions only (owner: no Spanish work now). Their old Spanish tracks and transcripts were removed and `src/content/academy/englishOnlyClips.mjs` keeps every player, offline download, SEO entry and the video library from asking for one. They also have a new cache revision (`?v=20261210`, `videoEdition.mjs`). The narrated files were recorded and rendered by workflow run 48709129747 (commit 24216344 on PR #3900); every clip decodes cleanly, has a 48 kHz mono AAC narration track and runs 18 to 42 seconds. `AWAITING_RERENDER` is empty. `__tests__/academy-course1-clips.test.mjs` pins the scripts, the English-only list, and for every published clip that the transcript equals the captions and the stated seconds equal the MP4 length.

Update 2026-12-11: the other 54 Course 1 clips (42 in `public/academy/clips`, 12 card clips) were moved onto the same pipeline, so no clip is left that cannot be re-made from this repository. See `.agent/audits/2026-12-11-academy-clip-pipeline-inventory.md`.

## What the law test pins

`__tests__/academy-video-matches-page.law.test.mjs`:

1. Every worked-example clip has its files, plays only in lessons that exist and have a worked example, and every Course 1 lesson has exactly one clip.
2. Each lesson's clip says the idea the lesson teaches: one concept phrase per lesson topic (100), found in the lesson text and in the clip transcript; `AWAITING_RERENDER` must equal the real gaps (now 2.3.5, 4.1.3, 4.4.1, 5.3.5).
3. The remapped clips stay on the lessons they teach.
4. Every narrated card clip opens on exactly one page, its page and captions both name the same idea, and no card clip is orphaned.
5. Each Course 2 demonstration opens on the first page of its section, one per lesson, its lesson and frames share its concept, its files exist, and there is no orphan Course 2 media.
6. Both pages use the same kickoff map, and each kickoff is "Phase N Kickoff" with that phase's days.
7. Each lab plays the clip of what it practises (pinned map; table-flow plays deal-to-pot; no lab plays the orbit clip; the button does not say "Club Arena Demo").
8. Every file in `public/academy/clips` belongs to a listed clip, and the library shows every clip.
9. No reader page asks the learner to watch a video it does not have.
