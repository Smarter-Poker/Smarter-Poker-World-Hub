# Poker Academy: Coach Review Packet (Phases 3 to 5)

Prepared 2026-12-09 for an outside professional poker coach. **Status: not yet reviewed.** Nothing in this packet has been checked by a coach; it lists what the course currently teaches so a coach can approve, correct or flag it.

## How to use this packet

1. Read the one-page course structure and the global assumptions below.
2. Start with "Claims most worth debating": these are the places where reasonable coaches disagree or where the course simplifies hardest.
3. Then go lesson by lesson. Each lesson has its context and assumptions, the formula behind any number, and a table of every strategy-bearing sentence in the lesson. Tick **OK** or **Change** and write a comment. The "Type" column is tagged automatically (Range, Sizing, Percentage, Line, Claim) and is only a reading aid.
4. Wording in the tables is the exact text a learner sees, with computed numbers already filled in (for example 38.5% where the source says `priceOfCall(2.5, 4)`). The lesson source is `src/content/academy/phases/phase3.js`, `phase4.js` and `phase5.js`; the math helpers are in `src/lib/learn/pokerMath.js`.
5. Sentences with no strategic content (pure definitions of words, comprehension checks, product navigation) are left out of the tables only when they contain no number and no betting or hand-strength term, so the tables err on the side of including too much.

Graded questions (10 per course, phase exams and a 25-question final exam) live in a separate question bank and are not in this packet.

## The course on one page

A 30-day, 5-phase, 20-course, 100-lesson No-Limit Hold'em course for people with zero poker knowledge, ending with "Play Your First Real Session". Smarter.Poker itself uses play credits only; real cardrooms are discussed as the destination. Each course has 5 lessons and a 10-question course quiz; each phase ends with an exam; the course ends with a 25-question final exam.

**Phase 1: The Absolute Basics** (Days 1-5, 15 exam questions)

- 1.1 Cards, Blinds and Your First Hand: Meet the Cards; How a Hand Is Won; Find the Button and Blinds; Follow the Deal; Check, Bet, Call, Raise or Fold
- 1.2 Which Hand Wins?: Spot a Pair; Recognize the Stronger Hands; Pick Your Best Five Cards; Break a Tie; Where an Ace Fits
- 1.3 Chips, Raises and All-In: Count Your Chips; Read a Stack at a Glance; Size a Legal Raise; What All-In Means; Choose a Game Format
- 1.4 Where You Sit: Find Your Seat; Whose Turn Is It?; See Why Acting Last Helps; Play From the Button; Choose Hands by Position

**Phase 2: Lingo, Rules & Etiquette** (Days 6-10, 15 exam questions)

- 2.1 Words You’ll Hear: Read a Hand Name; Name the First Bets; Name the Bets After the Flop; Describe the Board; Understand Table Talk
- 2.2 Taking a Turn in a Live Game: Call With One Chip; Make Your Bet in One Motion; Say Exactly What You Mean; Protect Your Cards; Show a Hand for the Pot
- 2.3 Good Table Manners: Let Each Player Decide; Move Chips and Cards Clearly; Ask for a Ruling; Keep the Game Moving; Take Your Seat Online
- 2.4 Your First Live Game: Before Your First Visit; Join a Live Table; Stack and Count Chips; Ask About Optional Rules; Rehearse Your First Session

**Phase 3: Preflop Strategy & Core Math** (Days 11-16, 18 exam questions)

- 3.1 Choose Your Starting Cards: Read a Starting-Hand Chart; Compare Starting Hands; Look for Connected Cards; When a Pair Is Second Best; Fold and Wait for a Better Spot
- 3.2 When You Are First to Raise: Be First to Raise; Starting From Early Position; Add Hands in Middle Position; Open From Late Position; Choose an Opening Size
- 3.3 When Someone Raises: Face an Opening Raise; Understand a Re-Raise; Defend the Big Blind; Raise After a Raise and a Call; Think Before Calling
- 3.4 Draws and the Price to Call: Count Helpful Cards; Estimate a Draw; Work Out the Price of a Call; Look Beyond This One Result; Compare Stacks With the Pot

**Phase 4: Postflop Mastery** (Days 17-23, 20 exam questions)

- 4.1 Read the Flop: What Did the Flop Give You?; Read the Flop; Spot Paired and Single-Suit Boards; Who Can Have the Strongest Hand?; Think in Groups of Hands
- 4.2 Betting After the Flop: Give Your Bet a Purpose; Try a Small Flop Bet; When a Larger Bet Makes Sense; Check Behind; Play Against Several Opponents
- 4.3 When to Bet, Check or Fold: Decide Whether to Bet Again; Build a Pot With a Strong Hand; Find a Small River Value Bet; Keep a Medium Hand Manageable; Reconsider After a Big Raise
- 4.4 The Turn, Bluffs and the River: Read the Turn Card; Bluff With a Draw; Choose a Bluff Candidate; Choose Who to Bluff; Decide on the River

**Phase 5: Putting It Together** (Days 24-30, 17 exam questions)

- 5.1 Observe Your Opponents: Notice Playing Patterns; Play Against Frequent Callers; Play Against Selective Opponents; Play Against Frequent Raisers; Choose a Comfortable Table
- 5.2 Practice Tournament Decisions: Cash Games and Tournaments; Measure a Tournament Stack; When a Stack Gets Short; Understand the Money Bubble; Adjust at a Final Table
- 5.3 Manage Your Budget and Focus: Set a Play Budget; Expect Ups and Downs; Review the Decision; Know When to Pause; Prepare and Reflect
- 5.4 Review Hands and Play for Real: Use a Hand Checklist; Record a Hand; Practice Five Common Decisions; Practice Five New Situations; Play Your First Real Session


## Global assumptions behind the strategy

Unless a lesson says otherwise:

- **Game:** No-Limit Hold'em cash game, 6-max online (including Smarter.Poker Club Arena) at about 100 big blinds, blinds 0.5/1 with no ante. Opening size 2.5BB online, 3BB from the small blind.
- **Live:** 9-handed 1/2 or 1/3 casino cash, opens of 3BB to 4BB (the course notes many live games open larger), players who call more often than online players.
- **Opponents:** beginner and low-stakes populations. Several lines rest on population reads rather than balanced play, chiefly: everyday players rarely bluff-raise the turn or river, calling stations rarely fold, and nits' re-raises are very strong.
- **Tournaments (Course 5.2):** big blind ante equal to 1BB, 9-handed, Nash-style push/fold charts simplified for about 10BB, ICM by the Malmuth-Harville model.
- **Rake:** not modelled in any number. It is mentioned qualitatively (small blind cold-calls, table selection).
- **Ranges:** the opening ranges in 3.2 and the push ranges in 5.2.3 are full hand lists. Automated tests check that each list counts to the percentage printed beside it and that the opening ranges nest (UTG inside HJ inside CO inside BTN). The tests check arithmetic only, not whether the ranges are good poker.
- **Teaching stance:** the course deliberately gives beginners simple rules (raise or fold when first in, 3-bet or fold from the small blind, value-bet callers, fold one pair to a quiet player's big raise) and names them as simplifications in places. Please judge whether each simplification is a sound default for a new player, not only whether it is solver-exact.

## Claims most worth debating

These are the author's picks for where a coach's judgment matters most, with the reason each is debatable.

1. **Small blind "3-bet or fold" (3.3.5, 5.4.1).** Modern solver play mixes small blind flat-calls, especially against button opens and at low rake. The course bans them for beginners except small pairs in deep, passive live games. Is a strict 3-bet-or-fold rule the right default?
2. **Big blind defence of about 45%-55% against a button 2.5BB open (3.3.3).** Solver defence at 100BB with low rake is often wider; with high live rake it can be tighter. The number is an estimate and the lesson gives no rake assumption.
3. **Never open-limp; small blind raise-or-fold at 35%-40% (3.2.1, 3.2.5).** Solver small blind strategies often limp a large share of hands against the big blind. The course treats limping as an advanced exception.
4. **UTG 6-max opening range of about 15% and 9-max of about 11%-13% (3.2.2).** Many current charts open a little wider at 6-max UTG (around 17%-19%). The list includes all suited aces A9s-A2s but folds KJo and ATo.
5. **Starting-hand tiers (3.1.2).** The five tiers are the author's grouping. Placement of hands such as AJo and KQo (Tier 2, "opens from every seat at six-handed"), A9s-A6s (Tier 3) and A5s-A2s (Tier 4) may not match a coach's own buckets. The early-position paragraph names 55 and A5s as occasional Tier 4 opens, while its table note lists only Tiers 1 through 3. Confirm which hands the beginner should open.
6. **Live opening size of 3BB to 4BB plus 1BB per limper (3.2.5).** Many live 1/2 games open 5BB or more; the lesson mentions this but keeps 3BB-4BB as the standard.
7. **Squeeze sizing of a normal 3-bet plus 2BB to 3BB per caller, and the bluff-squeeze candidates (3.3.4).**
8. **The 15-to-1 set-mining rule (3.4.4).** The lesson's own math needs about 18BB of extra winnings per hit on a 3BB call (6 times the call on top of 7.5 to 1 direct), and it notes some players prefer 20 to 1. Is 15 to 1 the right headline number?
9. **SPR bands (under 4 commit with top pair and overpairs; over 10 one pair rarely commits) (3.4.5).**
10. **Turn and river raises from "careful" players usually mean two pair or better, so fold one pair (4.3.5, 5.4.4 Hand 8 folding K-K on Q-8-5-3 to a tight-passive check-raise).** This is a population read (credited to Andrew Seidman's "Baluga Theorem") and the strongest exploit in the course.
11. **Slow-playing is "usually a mistake" (4.3.2)** and the two-thirds to three-quarters pot sizing for value on wet boards (4.2.3, 4.3.2).
12. **Small (about one-third pot) c-bets on dry high boards and "bet less often but bigger" on wet boards (4.2.2, 4.2.3).** Matches common solver trends but is stated as a rule.
13. **Exploit lines against player types (5.1.2-5.1.4):** bet bigger for value against calling stations, call down lighter against maniacs, sit to the maniac's left, isolate limpers with "ace-jack or better, king-queen, big pairs".
14. **Tournament stack bands and the shove threshold (5.2.2, 5.2.3).** Both lessons teach that moving all-in or folding becomes the main choice below about 12 big blinds, or up to about 14 with antes. Review where position, stack sizes behind and pressure from upcoming payouts would change that advice. The 10BB shove lists by seat (UTG about 14%, CO about 30%, BTN about 48%, SB about 65% or more) are simplified charts.
15. **Bubble example (5.2.4, 5.4.4 Hand 10).** The ICM numbers are exact for the stated stacks and payouts (independently recomputed: 75.8%), but the practical advice (medium stacks avoid close all-ins while a short stack is alive) is a general heuristic.
16. **Bankroll guidance of 20 to 30 buy-ins for cash and 50 to 100 or more for tournaments (5.3.1)** and the variance figures (5.3.2), which assume a 5BB/100 winner with an 80BB/100 standard deviation.

## Notes on how the numbers are produced

- Phases 3 to 5 use `src/lib/learn/pokerMath.js` for the calculations below. Some explanations also quote values directly. Check those values against the stated inputs when reviewing a hand.
  - Required equity facing a bet: bet / (pot before bet + 2 x bet). Price of a call: call / (pot before call + call).
  - Bluff break-even fold rate: bet / (pot + bet). Minimum defence frequency: pot / (pot + bet).
  - Hit chances: next card = outs / 47 (flop) or outs / 46 (turn); by the river = 1 - ((47 - outs)/47 x (46 - outs)/46). Rule of 4 and 2 as estimates.
  - EV of a call: equity x pot to win - (1 - equity) x call. Implied odds needed: call x (1 - equity) / equity - pot.
  - SPR: effective stack / flop pot. M: stack / (small blind + big blind + antes per orbit).
  - ICM: Malmuth-Harville finishing probabilities from stack shares.
  - Risk of ruin: exp(-2 x win rate x bankroll / sd^2). Sample outcome: normal approximation with mean = win rate x hands/100 and sd = sd per 100 x sqrt(hands/100).
- Equity figures that are **not** computed in code (taken from standard equity calculators) are: suited versus offsuit adding about 2 to 3 points, A5o versus AQ about 28%, AJo about 64% versus one random hand and about 29% versus four, K9s versus AQo nearly 4 in 10, AA versus KK about 18% for the kings, and a backdoor nut flush draw worth about 4%. These are worth a spot check.
- Large numbers in a few Phase 3 sentences print without a thousands separator (for example "1326 distinct two-card starting combinations") because they are filled in from code; headings write "1,326".

## Lesson-by-lesson claims

## Phase 3: Preflop Strategy & Core Math


### Course 3.1: Choose Your Starting Cards


#### Lesson 3.1.1: Read a Starting-Hand Chart

- **Context and assumptions:** Pure combinatorics; no stakes or opponent assumption.
- **Math source:** C(52,2) = 1,326 starting hands; pair = C(4,2) = 6 combos, suited = 4, offsuit = 4 x 3 = 12 (`choose`, `combosWithDead` in src/lib/learn/pokerMath.js). Blocker counts remove the seen card before counting.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.1.1-1 | S1 Turning 1,326 Card Combinations Into One Visual Map: paragraph | A standard 52-card deck deals 1326 distinct two-card starting combinations. Memorizing 1326 separate hands would be impossible, so poker players compress them into 169 strategically distinct hand classes arranged in a 13x13 grid from aces (top-left) down to deuces (bottom-right). | Claim | [ ] | [ ] |  |
| 3.1.1-2 | S1 Turning 1,326 Card Combinations Into One Visual Map: bullet | The Diagonal (Top-Left To Bottom-Right): All 13 pocket pairs (AA through 22). Every pocket pair has 6 exact combinations. | Claim | [ ] | [ ] |  |
| 3.1.1-3 | S1 Turning 1,326 Card Combinations Into One Visual Map: bullet | Upper-Right Triangle (Above The Diagonal): All 78 suited non-pair hands (AKs, QJs, 76s). Each suited hand has only 4 combinations (one per suit). | Range | [ ] | [ ] |  |
| 3.1.1-4 | S1 Turning 1,326 Card Combinations Into One Visual Map: bullet | Lower-Left Triangle (Below The Diagonal): All 78 offsuit non-pair hands (AKo, KQo, 72o). Each offsuit hand has 12 combinations, three times as many as its suited version. | Range | [ ] | [ ] |  |
| 3.1.1-5 | S1 Turning 1,326 Card Combinations Into One Visual Map: math box | 13 pairs × 6 + 78 suited × 4 + 78 offsuit × 12 / Pair = 6 combos \| Suited = 4 combos \| Offsuit = 12 combos / 78 + 312 + 936 = 1326 total starting hands | Claim | [ ] | [ ] |  |
| 3.1.1-6 | S2 How To Spot Strong Regions At A Glance: paragraph | The upper-left corner holds the strongest high-card hands (AA, KK, QQ, AKs, AKo). Moving right along the top row keeps an ace while lowering the kicker (AQs down to A2s). Moving down the diagonal tracks pocket pairs from aces to deuces. | Range | [ ] | [ ] |  |
| 3.1.1-7 | S2 How To Spot Strong Regions At A Glance: paragraph | A range is the full set of hands a player would play a certain way in a certain spot, such as every hand you would raise from the button. On a chart, a range is simply the group of shaded cells. | Line | [ ] | [ ] |  |
| 3.1.1-8 | S2 How To Spot Strong Regions At A Glance: paragraph | Notice why the upper-right triangle gets shaded much further out than the lower-left triangle on winning charts: suited hands stay playable far longer than offsuit hands, and because offsuit cells contain 12 combos each, adding weak offsuit hands widens your range quickly. | Claim | [ ] | [ ] |  |
| 3.1.1-9 | S2 How To Spot Strong Regions At A Glance: bullet | Check the combo weight: playing just one offsuit cell (12 combos) adds as many hands as three entire suited cells (4 combos each). | Line | [ ] | [ ] |  |
| 3.1.1-10 | S2 How To Spot Strong Regions At A Glance: bullet | Cards you can see change the count. Hold A♠ and only three aces remain for anyone else, so an opponent can have just 3 combinations of AA instead of 6. If the A♥ is also on the board, only 1 combination of AA is left. | Claim | [ ] | [ ] |  |
| 3.1.1-11 | S2 How To Spot Strong Regions At A Glance: bullet | Use the Smarter.Poker 169-Hand Matrix Lab in this course to practice clicking zones until reading a chart feels automatic. | Claim | [ ] | [ ] |  |
| 3.1.1-12 | Key takeaway | All 1326 starting hands compress cleanly into 169 cells on a 13x13 grid. | Claim | [ ] | [ ] |  |
| 3.1.1-13 | Key takeaway | Diagonal = pocket pairs (6 combos each); upper-right = suited (4 combos); lower-left = offsuit (12 combos). | Claim | [ ] | [ ] |  |
| 3.1.1-14 | Key takeaway | Offsuit hands occur 3 times more often than suited hands, so leaks in the lower-left triangle cost far more chips over time. | Claim | [ ] | [ ] |  |
| 3.1.1-15 | Myth / truth | Myth: Every square in a poker hand chart happens equally often at the table. Truth: Not even close. You are dealt AKo (12 combos) three times as often as AKs (4 combos) and twice as often as pocket aces (6 combos). | Claim | [ ] | [ ] |  |
| 3.1.1-16 | Beginner trap | Confusing the upper-right suited triangle with the lower-left offsuit triangle and accidentally opening hands like J8o or Q7o from early position because they looked near the middle of a chart. | Claim | [ ] | [ ] |  |
| 3.1.1-17 | Pro tip | When glancing at any preflop range chart, find three anchor points first: the lowest pocket pair, the lowest suited ace and the weakest offsuit broadway hand that is shaded. Those three cells let you rebuild most of the range from memory. | Claim | [ ] | [ ] |  |

#### Lesson 3.1.2: Compare Starting Hands

- **Context and assumptions:** Assumes a 6-max online cash game at about 100 big blinds, folded-to opening spots. The tier lists are the author's own grouping, not a solver output. Percentages are combo counts of the listed hands out of 1,326 (checked by __tests__/academy-range-labels.test.mjs within 1.5 points).
- **Math source:** Tier share = sum of listed combos / 1,326.
- **Reviewer note:** Tier labels keep the "Tier N - Name" format because a test pins the "Tier N - " prefix.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.1.2-1 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: paragraph | Winning beginners do not guess hand strength from scratch every deal. They sort their two hole cards into one of five tiers before checking their seat at the table. | Claim | [ ] | [ ] |  |
| 3.1.2-2 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: paragraph | Each tier has a different job: some hands can build big pots right away, some play well in position against several opponents, and the bottom tier is usually folded. | Claim | [ ] | [ ] |  |
| 3.1.2-3 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: paragraph | The lists for Tiers 1 through 4 below are complete, so you can count them: every starting hand not named there is Tier 5. | Claim | [ ] | [ ] |  |
| 3.1.2-4 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: paragraph | Charts and lists use range shorthand. A dash covers every hand between its two ends. With pairs, TT-88 means TT, 99 and 88. When the first card stays the same, the second card walks down: AQs-ATs means AQs, AJs and ATs. When both cards drop together, the dash walks down a run of connected cards: JTs-76s means JTs, T9s, 98s, 87s and 76s. A plus sign means that hand and every better one in the same line: 66+ means 66 through AA, A7s+ means A7s, A8s, A9s, ATs, AJs, AQs and AKs, and AQ+ with no letter means AQ and AK, suited and offsuit. | Range | [ ] | [ ] |  |
| 3.1.2-5 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: bullet | Tier 1 - Premium Hands (about 3% of hands): AA, KK, QQ, JJ, AKs, AKo. Raise from every seat; these hands are usually glad to play big pots. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.1.2-6 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: bullet | Tier 2 - Strong Broadways & High Pairs (about 7%): TT-88, AQs-ATs, KQs-KTs, QJs, QTs, JTs, AQo, AJo, KQo. Opens from every seat at a six-player table; strong enough to call or 3-bet (re-raise a raise, from Lesson 2.1.2) depending on seat. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.1.2-7 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: bullet | Tier 3 - Solid Playables (about 11%): 77, 66, A9s-A6s, K9s, K8s, Q9s, J9s, T9s, 98s, ATo-A8o, KJo, KTo, QJo, QTo, JTo. Good opens from middle and late position, and value hands on the button. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.1.2-8 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: bullet | Tier 4 - Speculative & Late-Position Hands (about 15%): 55-22, A5s-A2s, K7s-K2s, Q8s-Q4s, J8s-J6s, T8s, T7s, 97s, 87s, 86s, 76s, 75s, 65s, 54s, A7o, K9o, Q9o, J9o, T9o, 98o. Best in the cutoff and on the button, or when stacks are deep enough that hitting a straight, flush or set can win a big pot. | Range, Percentage | [ ] | [ ] |  |
| 3.1.2-9 | S1 Grouping The 169 Matrix Into 5 Playable Tiers: bullet | Tier 5 - Weak Hands & Usual Folds (about 64%): Everything else. Examples: offsuit weak aces (A6o-A2o), disconnected hands (K5o, Q4o, J3o, 94o, 72o). Fold these from every seat except two cases: a free check in the big blind, and a few of the best Tier 5 hands (such as A6o-A2o and small suited connectors like 64s) that become raises on the button when everyone folds to you (Lesson 3.2.4). | Range, Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.1.2-10 | S2 Why Tier Boundaries Shift With Your Seat: paragraph | Your hand tier never changes, but how many tiers you unlock expands as you move closer to the dealer button. Under the gun (UTG) at a six-player table unlocks Tiers 1 and 2 plus the pairs and suited hands of Tier 3 and a few Tier 4 hands such as 55 and A5s. On the button, you unlock Tiers 1 through 4 plus a handful of the best Tier 5 hands. Course 3.2 lists the exact hands for each seat. | Claim | [ ] | [ ] |  |
| 3.1.2-11 | S2 Why Tier Boundaries Shift With Your Seat: paragraph | Tier 5 stays folded in almost every seat. Cutting out Tier 5 calls is one of the fastest ways to stop losing chips at low-stakes tables. | Line | [ ] | [ ] |  |
| 3.1.2-12 | S2 Why Tier Boundaries Shift With Your Seat: table note | Tier Unlocks Expand Clockwise: UTG plays Tiers 1-2 + part of Tier 3; BTN unlocks Tiers 1-4 + a few Tier 5 hands; Tier 5 folds almost everywhere. | Line | [ ] | [ ] |  |
| 3.1.2-13 | Key takeaway | Sort every starting hand into one of 5 tiers before looking at the chips. | Claim | [ ] | [ ] |  |
| 3.1.2-14 | Key takeaway | Tier 1 (AA-JJ, AK) plays aggressively from every seat; Tier 5 (about 64% of all hands) is a fold from almost every seat. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.1.2-15 | Key takeaway | Speculative hands (small pairs, suited connectors, suited wheel aces) belong mostly in late position where you see how opponents act first. | Claim | [ ] | [ ] |  |
| 3.1.2-16 | Myth / truth | Myth: Any ace or any two face cards is automatically a strong hand worth playing from any seat. Truth: Offsuit weak aces like A6o and offsuit ragged kings like K7o sit firmly in Tier 5 from early and middle seats because they get dominated whenever they make top pair. | Claim | [ ] | [ ] |  |
| 3.1.2-17 | Beginner trap | Over-valuing offsuit broadway traps like KJo, QJo, or ATo from under the gun, where facing a 3-bet forces you to fold or lose chips out of position. | Line | [ ] | [ ] |  |
| 3.1.2-18 | Pro tip | When you look down at two cards, name the tier silently in one second ("Tier 2" or "Tier 5"). Fast categorization prevents emotional calls when you are bored. | Line | [ ] | [ ] |  |

#### Lesson 3.1.3: Look for Connected Cards

- **Context and assumptions:** Heads-up equity figures versus a random hand; deep stacks (80BB+) for suited connectors.
- **Math source:** Flop a flush = C(11,3)/C(50,3) = 0.84%; flop a four-flush = 10.9%; flush by river = 1 - (38/47 x 37/46) (`hitByRiver(9)`). "Suited adds 2 to 3 points" is a general preflop equity estimate (not computed in code).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.1.3-1 | Summary | Matching suits create flush possibilities. Nearby ranks create straight possibilities. Check the ranks and your position before deciding to enter. | Line | [ ] | [ ] |  |
| 3.1.3-2 | S1 The Real Math Behind "They Were Suited!": paragraph | First, one new word. Equity is your share of the pot based on how often your hand would win if all five shared cards were dealt and nobody folded. A hand with 48% equity against another hand would win about 48 times in 100 such deals. | Percentage | [ ] | [ ] |  |
| 3.1.3-3 | S1 The Real Math Behind "They Were Suited!": paragraph | Every poker room hears the same justification after a bad call: "I had to call, they were suited!" In reality, turning an offsuit hand into a suited hand adds only about 2 to 3 percentage points of preflop equity against a random hand (a little more for weak hands). For eight-seven, that is roughly the difference between winning 45% and 48% of the time. | Percentage, Line | [ ] | [ ] |  |
| 3.1.3-4 | S1 The Real Math Behind "They Were Suited!": paragraph | Why is the raw boost so modest? Because you flop a completed flush less than 1% of the time (about 0.84%), and even when you flop a four-card flush draw (about 10.9% of flops), you still need one of the 9 unseen cards of your suit to arrive. Cards that complete your hand like this are called outs; Course 3.4 teaches how to count them. | Percentage | [ ] | [ ] |  |
| 3.1.3-5 | S1 The Real Math Behind "They Were Suited!": bullet | Once you do flop a flush draw (9 outs), your chance to complete it by the river is 35% (19.1% on the turn alone). | Percentage | [ ] | [ ] |  |
| 3.1.3-6 | S1 The Real Math Behind "They Were Suited!": bullet | The real gift of suitedness is playability: even a backdoor flush draw (three cards of your suit after the flop, needing both the turn and river) gives you a reason to continue on flops where an offsuit hand must fold. | Line | [ ] | [ ] |  |
| 3.1.3-7 | S1 The Real Math Behind "They Were Suited!": bullet | Nut flush potential matters a lot: A5s can win a big pot with the ace-high flush, whereas 74s risks losing a stack to a higher flush. | Claim | [ ] | [ ] |  |
| 3.1.3-8 | S1 The Real Math Behind "They Were Suited!": math box | Flop flush draw (9 outs) equity by river = 1 − (38/47 × 37/46) / 9 clean flush outs with 47 unseen flop cards and 46 unseen turn cards / 35% by the river (19.1% on turn) / Rule of 4 estimate: 36% | Range, Percentage | [ ] | [ ] |  |
| 3.1.3-9 | S2 Connectivity & Gap Penalties: paragraph | Connected cards like 9♠ 8♠ can flop a made straight on four different rank combinations (Q-J-T down to 7-6-5), whereas a two-gapper like 9♠ 6♠ flops a straight on only two (T-8-7 and 8-7-5) and more often ends up with a fragile inside straight draw that only one rank completes (a gutshot). | Claim | [ ] | [ ] |  |
| 3.1.3-10 | S2 Connectivity & Gap Penalties: paragraph | Middle suited connectors (T9s, 98s, 87s, 76s) work best in position with deep stacks (80BB+) so you can win a big pot when you make a well-hidden straight or two pair. | Range, Sizing | [ ] | [ ] |  |
| 3.1.3-11 | S2 Connectivity & Gap Penalties: bullet | Zero-gap connectors (JTs, T9s, 98s, 87s) flop the most open-ended straight draws, where either of two ranks (8 cards) completes the straight. | Range, Line | [ ] | [ ] |  |
| 3.1.3-12 | S2 Connectivity & Gap Penalties: bullet | High cards still outrank connectivity: KQo has clearly more raw equity than 76s. | Claim | [ ] | [ ] |  |
| 3.1.3-13 | S2 Connectivity & Gap Penalties: bullet | Weak suited hands like 93s or J3s rarely make a straight, and their flushes and pairs are often second best. Keep folding them. | Claim | [ ] | [ ] |  |
| 3.1.3-14 | Key takeaway | Suitedness adds only about 2 to 3 percentage points of preflop equity, never enough to turn weak hands like Q3s or J4s into good ones. | Claim | [ ] | [ ] |  |
| 3.1.3-15 | Key takeaway | Suitedness shines through postflop playability: flush draws, backdoor draws, and chances to bet with a draw that can still improve. | Line | [ ] | [ ] |  |
| 3.1.3-16 | Key takeaway | Suited aces (A5s-A2s) and zero-gap suited connectors (JTs-76s) beat ragged suited hands because they make nut flushes and clean straights. | Range | [ ] | [ ] |  |
| 3.1.3-17 | Myth / truth | Myth: Any two suited cards (like K3s or 83s) are worth calling a raise because you can hit a flush. Truth: You flop a flush under 1% of the time and a flush draw only about 11% of the time. Calling raises with disconnected suited rags loses chips whenever you flop a weak pair or miss. | Percentage, Line | [ ] | [ ] |  |
| 3.1.3-18 | Beginner trap | Calling 3-bets out of position with hands like 65s or Q8s purely because they are suited, then check-folding 70%+ of flops. | Percentage, Line | [ ] | [ ] |  |
| 3.1.3-19 | Pro tip | Think of suitedness as a tie-breaker that upgrades a borderline playable hand (like A5o → A5s or KTo → KTs), not as something that turns a weak hand into a good one. | Range | [ ] | [ ] |  |

#### Lesson 3.1.4: When a Pair Is Second Best

- **Context and assumptions:** Heads-up, early-position raiser assumed tight. A5o vs AQ equity (about 28% with ties as half) is an equity-calculator figure, not computed in code.
- **Math source:** Turn five = 3 / 45 (both hands known).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.1.4-1 | S1 What Domination Means At The Table: paragraph | A hand is dominated when your opponent shares your high card but holds a bigger kicker: for example, your A♦ 5♣ versus their A♠ Q♠, or your K♥ 8♦ versus their K♠ J♠. | Claim | [ ] | [ ] |  |
| 3.1.4-2 | S1 What Domination Means At The Table: paragraph | Before the flop, A5o wins only about 28% of the time against AQ (counting split pots as half), roughly 5 to 2 against. Worse, the flop disguises your danger: when the flop comes A♣ 9♦ 3♠, you are pleased to see top pair, while your opponent holds the same pair with a better kicker. | Percentage | [ ] | [ ] |  |
| 3.1.4-3 | S1 What Domination Means At The Table: bullet | When you are dominated and miss the flop, you fold and lose a small pot. | Line | [ ] | [ ] |  |
| 3.1.4-4 | S1 What Domination Means At The Table: bullet | When you are dominated and hit your ace or king, you often lose a big pot because you cannot easily fold top pair. | Line | [ ] | [ ] |  |
| 3.1.4-5 | S1 What Domination Means At The Table: math box | Chance the turn is a five when both hands are shown / Seven cards are known: both players’ four private cards and the three flop cards. Three fives remain among 45 unseen cards. / 3 ÷ 45 = 6.7%. That is the chance of turning a five. The river can still change the winner. | Percentage | [ ] | [ ] |  |
| 3.1.4-6 | S2 Reverse Implied Odds: Winning Small Pots, Losing Giant Ones: paragraph | Implied odds measure the extra chips you expect to win on later betting rounds when you hit your hand (Lesson 3.4.4 puts numbers on this). Reverse implied odds are the mirror image: the extra chips you expect to lose when you make a good-looking second-best hand. | Claim | [ ] | [ ] |  |
| 3.1.4-7 | S2 Reverse Implied Odds: Winning Small Pots, Losing Giant Ones: paragraph | Offsuit broadway hands (KTo, QTo, JTo against early raises) and weak offsuit aces (A8o-A2o) carry heavy reverse implied odds. By contrast, a small pocket pair like 55 has clean implied odds: either you flop a set (three of a kind using your pair) and can win a big pot, or you miss and fold cheaply. | Range, Line | [ ] | [ ] |  |
| 3.1.4-8 | S2 Reverse Implied Odds: Winning Small Pots, Losing Giant Ones: bullet | Ask before calling a raise: "If I hit top pair, will I be happy playing a big pot?" If the answer is no, fold preflop. | Line | [ ] | [ ] |  |
| 3.1.4-9 | S2 Reverse Implied Odds: Winning Small Pots, Losing Giant Ones: bullet | Against an under-the-gun raise, hands like A9o, KJo, and QJo are classic domination traps. | Line | [ ] | [ ] |  |
| 3.1.4-10 | S2 Reverse Implied Odds: Winning Small Pots, Losing Giant Ones: bullet | Both suited and offsuit A-5 make a wheel on a 2-3-4 flop. With A♠ 5♠, three shared spades can also give you an ace-high flush. With A♠ 5♦, you need four shared spades for that flush. | Claim | [ ] | [ ] |  |
| 3.1.4-11 | Key takeaway | Domination happens when an opponent shares your high card with a stronger kicker (A5o vs AQ, K8o vs KJ). | Range | [ ] | [ ] |  |
| 3.1.4-12 | Key takeaway | Hands with high reverse implied odds win small pots when ahead and lose big pots when behind. | Claim | [ ] | [ ] |  |
| 3.1.4-13 | Key takeaway | Folding dominated offsuit aces (A8o-A2o) and weak kings (K9o-K2o) against raises saves more chips than almost any postflop trick. | Range, Line | [ ] | [ ] |  |
| 3.1.4-14 | Myth / truth | Myth: Calling a raise with A7o is fine because if an ace flops, you have top pair. Truth: When an ace flops against a tight raiser, top pair with a 7 kicker is often behind AK, AQ, AJ and AT. You then either pay off or fold the very pair you called to make. | Range, Line | [ ] | [ ] |  |
| 3.1.4-15 | Beginner trap | Calling raises in early or middle position with A9o, KTo, or QJo and then getting stacked whenever top pair hits the board. | Line | [ ] | [ ] |  |
| 3.1.4-16 | Pro tip | Compare how clean your postflop decisions will be: 77 and 87s know immediately where they stand on an A-K-4 flop, whereas A6o gets lured into paying off three streets. | Claim | [ ] | [ ] |  |

#### Lesson 3.1.5: Fold and Wait for a Better Spot

- **Context and assumptions:** 6-max and 9-max cash games, "standard" TAG player profile. VPIP bands (22%-26% 6-max, 17%-21% 9-max) are population descriptions, not derived.
- **Math source:** No formula.
- **Reviewer note:** Wording changed in this sweep: "Playing 50% of hands means half your range is Tier 5" became "many of your hands come from Tier 5", because 50% minus the 36% of Tiers 1-4 is 14 points of Tier 5, about 28% of that range, not half.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.1.5-1 | Summary | Folding before the flop is a normal part of poker. The decision depends on your cards, seat, stack and the action ahead of you. | Claim | [ ] | [ ] |  |
| 3.1.5-2 | Worked example | A player raises before your turn and you hold seven-two in different suits. Folding keeps your remaining chips for another deal. | Line | [ ] | [ ] |  |
| 3.1.5-3 | S1 The VPIP Range Most Winning Players Keep: paragraph | VPIP (from Lesson 2.1.5) stands for voluntarily put money in pot (also said as chips in pot): the percentage of hands where you choose to call or raise before the flop (posting a blind or checking for free in the big blind does not count). | Sizing, Line | [ ] | [ ] |  |
| 3.1.5-4 | S1 The VPIP Range Most Winning Players Keep: paragraph | At a standard 6-max table, strong tight-aggressive (TAG) players run a VPIP around 22% to 26%. At a 9-max full-ring table, they sit around 17% to 21%. That means roughly three out of every four hands go straight into the muck before you spend a single voluntary chip. | Percentage | [ ] | [ ] |  |
| 3.1.5-5 | S1 The VPIP Range Most Winning Players Keep: bullet | Playing 50% of hands means many of your hands come from Tier 5 and start behind before the flop. | Percentage | [ ] | [ ] |  |
| 3.1.5-6 | S1 The VPIP Range Most Winning Players Keep: bullet | Every fold of a hand that loses chips on average (like J5o or Q7o) is a good decision: over hundreds of hands, those folds save chips. | Line | [ ] | [ ] |  |
| 3.1.5-7 | S1 The VPIP Range Most Winning Players Keep: bullet | Tight preflop discipline also builds table image: when you finally enter a pot, opponents respect your raises. | Line | [ ] | [ ] |  |
| 3.1.5-8 | S1 The VPIP Range Most Winning Players Keep: table note | Healthy 6-Max TAG Baseline: Fold about 74%-78% of hands preflop overall; enter about 22%-26% aggressively with clear seat discipline. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.1.5-9 | S2 Using Folding Time Like A Pro: paragraph | Beginners feel bored when they fold four hands in a row, so they invent excuses to play T7o. Winning players use the hands they fold to gather free information. | Line | [ ] | [ ] |  |
| 3.1.5-10 | S2 Using Folding Time Like A Pro: paragraph | Watch who open-limps, who calls three streets with middle pair, and who folds every time someone 3-bets. That information pays off the next time you pick up a Tier 1 or Tier 2 hand. | Line | [ ] | [ ] |  |
| 3.1.5-11 | S2 Using Folding Time Like A Pro: bullet | Track who plays too many hands (calling stations) so you value-bet more against them later. | Line | [ ] | [ ] |  |
| 3.1.5-12 | S2 Using Folding Time Like A Pro: bullet | Spot who rarely raises without a strong hand (nits) so you steal their blinds and fold easily when they wake up. | Line | [ ] | [ ] |  |
| 3.1.5-13 | S2 Using Folding Time Like A Pro: bullet | Practice tight preflop discipline risk-free at Smarter.Poker play-credit Club Arena tables before ever playing live. | Claim | [ ] | [ ] |  |
| 3.1.5-14 | Key takeaway | Winning 6-max TAG players voluntarily enter roughly 22%-26% of hands (folding about 75% preflop); 9-max players enter about 17%-21%. | Percentage | [ ] | [ ] |  |
| 3.1.5-15 | Key takeaway | Folding a losing starting hand is a profitable, skill-based play, not passive weakness. | Claim | [ ] | [ ] |  |
| 3.1.5-16 | Key takeaway | Spend your folded hands profiling opponents so every pot you do enter starts with both card advantage and read advantage. | Claim | [ ] | [ ] |  |
| 3.1.5-17 | Myth / truth | Myth: You cannot win at poker if you fold 75% of your hands because the blinds will eat your stack. Truth: In cash games, the blinds move slowly enough that one solid value pot pays for dozens of orbits. Losing chips with dominated Tier 5 hands drains a stack much faster than posting blinds. | Percentage, Line | [ ] | [ ] |  |
| 3.1.5-18 | Beginner trap | Playing "boredom hands" after being card-dead for 20 minutes. The deck has no memory and does not owe you a lucky flop with Q6o. | Claim | [ ] | [ ] |  |
| 3.1.5-19 | Pro tip | Measure your session by decision quality, not hands played. Folding 12 weak hands in a row is 12 good decisions in a row. | Claim | [ ] | [ ] |  |

### Course 3.2: When You Are First to Raise


#### Lesson 3.2.1: Be First to Raise

- **Context and assumptions:** Folded-to spot, 6-max online at 2.5BB opens, blinds 0.5/1, no ante. "AJo 64% vs one random hand, about 29% vs four random hands" are equity-calculator figures.
- **Math source:** Steal break-even = risk / (risk + blinds) = 2.5 / (2.5 + 1.5) = 62.5% (`bluffBreakEven`).
- **Reviewer note:** The "never open-limp" rule is stated as a beginner simplification; the second section names over-limping and small blind completes as advanced exceptions.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.2.1-1 | Summary | When everyone folds to you, raising can win the blinds immediately or build a pot with a strong hand. Think about what a call would achieve before putting chips in. | Line | [ ] | [ ] |  |
| 3.2.1-2 | Worked example | Everyone folds to you and you hold two queens. A raise asks anyone who wants to continue to put more chips into a pot you often lead. | Line | [ ] | [ ] |  |
| 3.2.1-3 | S1 The 3 Mathematical Reasons Open-Limping Loses Chips: paragraph | Open-limping means being the first player to voluntarily enter the pot by merely calling 1BB instead of raising. It feels cheap and safe, which is why recreational players like it, and why most coaches tell beginners not to do it. | Sizing, Line | [ ] | [ ] |  |
| 3.2.1-4 | S1 The 3 Mathematical Reasons Open-Limping Loses Chips: paragraph | Every time you open-limp, you surrender all three core edges of poker before the flop is even dealt: | Line | [ ] | [ ] |  |
| 3.2.1-5 | S1 The 3 Mathematical Reasons Open-Limping Loses Chips: bullet | 1. Zero Fold Equity: Fold equity is the extra chance to win because everyone else folds. Raising first in (RFI) lets you win the blinds right now, usually with no rake taken and no showdown needed. A limp cannot win the pot before the flop, because the big blind can always check. | Sizing, Line | [ ] | [ ] |  |
| 3.2.1-6 | S1 The 3 Mathematical Reasons Open-Limping Loses Chips: bullet | 2. Multiway Equity Collapse: Limping invites more players to see a cheap flop. AJo wins about 64% of the time against one random hand, but only about 29% when four random hands see the flop with it, and the big blind sees a free flop with any two cards. | Sizing, Percentage | [ ] | [ ] |  |
| 3.2.1-7 | S1 The 3 Mathematical Reasons Open-Limping Loses Chips: bullet | 3. Surrendered Initiative & Capped Range: By limping, you hand the betting lead away and show a capped range, meaning a range that is missing the strongest hands (you would have raised those). Alert players behind you often attack your limp with an isolation raise (a raise over limpers, from Lesson 2.1.2) and play in position against you. | Line | [ ] | [ ] |  |
| 3.2.1-8 | S1 The 3 Mathematical Reasons Open-Limping Loses Chips: math box | Break-even fold rate = Risk / (Risk + Blinds you win) / Open to 2.5BB to win the 1.5BB already in the blinds / 2.5 / (2.5 + 1.5) = 62.5%. If both blinds fold that often, the raise profits from folds alone, and you still hold real cards with equity when someone calls. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.2.1-9 | S2 What About Limping Behind Or Completing The Small Blind?: paragraph | There is a small exception for advanced play: "over-limping" (calling behind 2+ existing limpers with a tiny pocket pair like 33 when a raise behind you is unlikely) or occasionally completing in the small blind in specific formats. | Line | [ ] | [ ] |  |
| 3.2.1-10 | S2 What About Limping Behind Or Completing The Small Blind?: paragraph | Even in those spots, beginners win more by sticking to a simple raise-or-fold rule whenever action folds to them. If your hand is good enough to play, it is good enough to raise. | Line | [ ] | [ ] |  |
| 3.2.1-11 | S2 What About Limping Behind Or Completing The Small Blind?: bullet | First to enter the pot? Raise first in (RFI) or fold; do not open-limp. | Line | [ ] | [ ] |  |
| 3.2.1-12 | S2 What About Limping Behind Or Completing The Small Blind?: bullet | Limping pocket aces to "be sneaky" usually backfires: you let several players in cheaply against your best hand and fail to build a pot. | Claim | [ ] | [ ] |  |
| 3.2.1-13 | S2 What About Limping Behind Or Completing The Small Blind?: bullet | Raising with every playable hand disguises your strongest hands because your KQs, 88, and AA all start with the exact same open size. | Line | [ ] | [ ] |  |
| 3.2.1-14 | Key takeaway | Do not open-limp: when folded to you, either raise first in (RFI) or fold. | Line | [ ] | [ ] |  |
| 3.2.1-15 | Key takeaway | Raising creates fold equity, thins the field so your equity holds up, and gives you postflop betting initiative. | Line | [ ] | [ ] |  |
| 3.2.1-16 | Key takeaway | Using one consistent raise size hides whether you hold AA or T9s. | Line | [ ] | [ ] |  |
| 3.2.1-17 | Myth / truth | Myth: Limping lets me "see a cheap flop" and fold if I miss without risking much. Truth: Limping lets the big blind see a free flop, invites isolation raises from position, and keeps pots tiny when you actually hit a strong hand. Cheap flops with weak equity lose chips steadily. | Line | [ ] | [ ] |  |
| 3.2.1-18 | Beginner trap | Open-limping AA or KK from early position hoping someone raises behind you, only for four players to limp along and crack your aces with 96o on a 9-6-2 flop. | Line | [ ] | [ ] |  |
| 3.2.1-19 | Pro tip | Tape a mental sticky note over the Call button whenever nobody has entered the pot before you: raise or fold only. | Line | [ ] | [ ] |  |

#### Lesson 3.2.2: Starting From Early Position

- **Context and assumptions:** 6-max online cash, 100BB, UTG first in. 9-max list = 6-max list minus the named drops. Percentages are combo counts (tested).
- **Math source:** Range share = combos / 1,326 (6-max list counts to about 15%, about 200 combos).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.2.2-1 | Summary | With several players still to act, someone may wake up with a strong hand. Begin with hands that can stand up to a raise. | Line | [ ] | [ ] |  |
| 3.2.2-2 | S1 Why Under The Gun Demands Strict Discipline: paragraph | When you sit under the gun (UTG) at a 6-max table, five players still wait behind you with unseen cards (eight players at a 9-max table). Every extra player behind you raises the chance that someone woke up with QQ+, AK, or another strong hand ready to 3-bet you. | Line | [ ] | [ ] |  |
| 3.2.2-3 | S1 Why Under The Gun Demands Strict Discipline: paragraph | Even when someone just calls from the cutoff or button, you will play the flop, turn, and river out of position (OOP), acting first with less information on every street. | Line | [ ] | [ ] |  |
| 3.2.2-4 | S1 Why Under The Gun Demands Strict Discipline: bullet | 6-Max UTG RFI Core (about 15% of hands, full list): Pairs 55+, Suited Broadways (AKs, AQs, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs), Offsuit High Broadways (AKo, AQo, AJo, KQo), Suited Aces (A9s-A2s), and top suited connectors (K9s, Q9s, J9s, T9s, 98s). | Range, Percentage | [ ] | [ ] |  |
| 3.2.2-5 | S1 Why Under The Gun Demands Strict Discipline: bullet | 9-Max UTG RFI Core (about 11%-13%): Tighten further: drop 66, 55, AJo, A7s, A6s, Q9s, J9s, T9s, and 98s so your early opens hold up against eight players. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.2.2-6 | S1 Why Under The Gun Demands Strict Discipline: bullet | Notice what is missing from UTG: ATo-A2o, KJo, KTo, QJo, JTo, and low offsuit hands. Each of those is a fold from UTG. | Range, Line | [ ] | [ ] |  |
| 3.2.2-7 | S1 Why Under The Gun Demands Strict Discipline: table note | Early Position RFI (about 15% 6-Max / about 12% 9-Max): High cards, strong pairs, and clean suited broadways only. Avoid dominated offsuit traps. | Range, Percentage | [ ] | [ ] |  |
| 3.2.2-8 | S2 How A Tight UTG Range Makes Postflop Easy: paragraph | When you open a tight core of about 15% from UTG, your range does well on high-card flops (A-high, K-high, Q-high). Thoughtful opponents know your range is full of AA, KK, QQ, AK, and AQ, so they respect your continuation bets (c-bets, from Lesson 2.1.3). | Range, Percentage, Line | [ ] | [ ] |  |
| 3.2.2-9 | S2 How A Tight UTG Range Makes Postflop Easy: bullet | At 6-max, opening about 15% means roughly 200 of the 1,326 total starting combinations. | Percentage | [ ] | [ ] |  |
| 3.2.2-10 | S2 How A Tight UTG Range Makes Postflop Easy: bullet | If you face a 3-bet after opening UTG, a strong core means you have plenty of hands that can comfortably call or 4-bet (re-raise the 3-bet) without guessing. | Line | [ ] | [ ] |  |
| 3.2.2-11 | Key takeaway | Open about 15% of hands from 6-max UTG (about 12% at 9-max) because the most players act behind you. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.2.2-12 | Key takeaway | Anchor your UTG core on 55+, suited broadways, suited aces, AKo-AJo, and KQo. | Range | [ ] | [ ] |  |
| 3.2.2-13 | Key takeaway | Folding KJo, QJo, and ATo from UTG prevents the most expensive out-of-position domination traps. | Claim | [ ] | [ ] |  |
| 3.2.2-14 | Myth / truth | Myth: Opening ATo or KJo from under the gun is standard tight poker. Truth: At a tough 6-max or 9-max table, KJo and ATo from UTG sit right on the dominated edge. Folding them UTG and opening them from middle position or the cutoff saves chips. | Range | [ ] | [ ] |  |
| 3.2.2-15 | Beginner trap | Opening small pairs (55-22) and weak suited aces (A7s-A6s) from 9-max UTG at aggressive tables where frequent 3-bets force you to fold your equity before seeing a flop. | Range, Line | [ ] | [ ] |  |
| 3.2.2-16 | Pro tip | Visualize the UTG block on the 13x13 grid as a compact block in the upper-left corner: everything stays clustered near the aces, kings, and queens. | Claim | [ ] | [ ] |  |

#### Lesson 3.2.3: Add Hands in Middle Position

- **Context and assumptions:** 6-max hijack and 9-max middle position, folded to. HJ = UTG list plus the named additions (tested as a strict superset and inside 20%-24%).
- **Math source:** Range share = combos / 1,326.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.2.3-1 | Summary | Fewer players remain behind you in middle position. Some pairs and high suited cards become easier to play when the action folds to you. | Line | [ ] | [ ] |  |
| 3.2.3-2 | Worked example | You have two nines in the hijack at a nine-player table and everyone before you has folded, so only four players are left to act. Compare this spot with holding nines under the gun, where eight other people still act after you. | Claim | [ ] | [ ] |  |
| 3.2.3-3 | S1 Expanding Smoothly From About 15% To About 20%-24%: paragraph | At a 6-max table, the hijack (HJ) is two seats to the right of the button, so only four players remain behind you. At a 9-max table, middle position (MP/LJ/HJ) means the early seats have already folded, lowering the odds of running into a very strong hand. | Claim | [ ] | [ ] |  |
| 3.2.3-4 | S1 Expanding Smoothly From About 15% To About 20%-24%: paragraph | Now you expand your opening core outward by one clean layer on the 13x13 matrix, moving from about 15% to about 20%-24% of starting hands. | Percentage | [ ] | [ ] |  |
| 3.2.3-5 | S1 Expanding Smoothly From About 15% To About 20%-24%: bullet | Pairs Unlocked: Add 44 and 33 (expanding down the pair diagonal from 55+; add 22 in the cutoff or at very passive tables). | Range | [ ] | [ ] |  |
| 3.2.3-6 | S1 Expanding Smoothly From About 15% To About 20%-24%: bullet | Suited Kings, Queens, Jacks & Tens Unlocked: Add K8s, K7s, Q8s, J8s, and T8s: suited cards that play well after the flop. | Range | [ ] | [ ] |  |
| 3.2.3-7 | S1 Expanding Smoothly From About 15% To About 20%-24%: bullet | Suited Connectors & One-Gappers Unlocked: Add 97s, 87s, 76s, 65s, and 54s. | Range | [ ] | [ ] |  |
| 3.2.3-8 | S1 Expanding Smoothly From About 15% To About 20%-24%: bullet | Offsuit Additions: Add ATo, KJo, and QJo cautiously, still keeping weaker offsuit aces (A9o-A2o) and weak kings (K9o-K2o) in the fold pile. | Range, Line | [ ] | [ ] |  |
| 3.2.3-9 | S1 Expanding Smoothly From About 15% To About 20%-24%: table note | Middle / Hijack RFI (about 20%-24%): Fewer players left to wake up with a strong hand: expand down the pair diagonal and the suited right edge. | Range, Percentage | [ ] | [ ] |  |
| 3.2.3-10 | S2 Why Suited Hands Expand Faster Than Offsuit Hands: paragraph | Notice the pattern as your range widens from UTG to the hijack: you add 10 new suited hands (K8s, K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s) alongside 44-33, and only three high offsuit broadways (ATo, KJo, QJo). | Range | [ ] | [ ] |  |
| 3.2.3-11 | S2 Why Suited Hands Expand Faster Than Offsuit Hands: paragraph | Each suited cell adds only 4 combos, and those hands keep winning chances on the turn and river through flush and straight draws, so they perform far better than offsuit filler when called by the cutoff, button, or big blind. | Sizing | [ ] | [ ] |  |
| 3.2.3-12 | S2 Why Suited Hands Expand Faster Than Offsuit Hands: bullet | Watch the players on your left (CO and BTN): if they 3-bet aggressively, stay closer to about 19% from HJ. | Percentage, Line | [ ] | [ ] |  |
| 3.2.3-13 | S2 Why Suited Hands Expand Faster Than Offsuit Hands: bullet | If CO and BTN are passive folders, comfortably open the full hijack range of about 22%. | Percentage, Line | [ ] | [ ] |  |
| 3.2.3-14 | Key takeaway | The hijack and middle position expand your RFI range to about 22% (20%-24%) because fewer players act behind you. | Percentage | [ ] | [ ] |  |
| 3.2.3-15 | Key takeaway | Expand along the pocket-pair diagonal (adding 44-33), suited upper-right cells (K8s-K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s), and ATo/KJo/QJo. | Range | [ ] | [ ] |  |
| 3.2.3-16 | Key takeaway | Keep folding dominated offsuit traps like A8o, K9o, and Q9o from middle position. | Claim | [ ] | [ ] |  |
| 3.2.3-17 | Myth / truth | Myth: Once UTG folds, you can open any two picture cards or any ace from middle position. Truth: Four players still sit behind the hijack (including the button and both blinds). Opening weak offsuit aces like A6o from HJ still runs into cutoff and button 3-bets and big blind defenses. | Sizing, Line | [ ] | [ ] |  |
| 3.2.3-18 | Beginner trap | Forgetting to notice who sits on the button and in the cutoff: opening wide speculative hands like 76s from HJ when a very aggressive 3-bettor sits directly on your left. | Claim | [ ] | [ ] |  |
| 3.2.3-19 | Pro tip | Think of seat expansion like peeling an onion from the upper-left corner of the 13x13 grid: each seat closer to the button peels back one thin, predictable ring. | Claim | [ ] | [ ] |  |

#### Lesson 3.2.4: Open From Late Position

- **Context and assumptions:** 6-max cutoff and button, folded to, 2.5BB open, 100BB. CO and BTN lists are full ranges (tested: CO 27%-30%, BTN 43%-45%, UTG subset of HJ subset of CO subset of BTN).
- **Math source:** Steal break-even 2.5 / 4 = 62.5% (`bluffBreakEven(2.5, 1.5)`).
- **Reviewer note:** Key takeaway keeps "the Cutoff ... and the Button about 44%" capitalised because a test pins "Button about 44%".

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.2.4-1 | Summary | Near the button, you often get to act last after the flop. This makes some hands playable that you would fold from an earlier seat. | Line | [ ] | [ ] |  |
| 3.2.4-2 | Worked example | You are on the button with ace-seven suited and everyone folds to you. Consider a raise, then plan what to do if a blind re-raises. | Line | [ ] | [ ] |  |
| 3.2.4-3 | S1 Why The Cutoff And Button Can Open More Hands: paragraph | When action folds to you in the cutoff (CO), only three players remain behind you. When action folds to you on the button (BTN), only the two blinds remain, and if either blind calls, you act last on the flop, turn, and river. | Line | [ ] | [ ] |  |
| 3.2.4-4 | S1 Why The Cutoff And Button Can Open More Hands: paragraph | Acting last on every postflop street lets you win more of your equity (you see free cards and avoid tough guesses), bluff when opponents show weakness, control pot size with medium pairs, and bet thin value cleanly. A late-position raise made mainly to win the blinds is called a steal. | Line | [ ] | [ ] |  |
| 3.2.4-5 | S1 Why The Cutoff And Button Can Open More Hands: bullet | Cutoff (CO) RFI (about 27%-30%, full list): All pocket pairs (22+), all suited Aces (A2s+), suited Kings down to K5s (KQs-K5s), suited Queens down to Q7s (QJs-Q7s), suited Jacks down to J7s (JTs-J7s), suited Tens down to T7s (T9s-T7s), suited connectors and gappers (98s, 97s, 87s, 86s, 76s, 75s, 65s, 64s, 54s), and offsuit broadways plus A9o (AKo-A9o, KQo-KTo, QJo, QTo, JTo). | Range, Percentage | [ ] | [ ] |  |
| 3.2.4-6 | S1 Why The Cutoff And Button Can Open More Hands: bullet | Button (BTN) RFI (about 43%-45%, full list): Nearly half the deck. All pairs (22+), all suited Aces (A2s+), all suited Kings (K2s+), suited Queens down to Q4s (QJs-Q4s), suited Jacks down to J6s (JTs-J6s), suited Tens down to T6s (T9s-T6s), suited connectors and gappers (98s-96s, 87s-85s, 76s, 75s, 65s, 64s, 54s, 53s, 43s), all offsuit Aces (A2o+), and offsuit high/connected hands (KQo-K9o, QJo-Q9o, JTo, J9o, T9o, T8o, 98o, 87o). | Range, Percentage | [ ] | [ ] |  |
| 3.2.4-7 | S1 Why The Cutoff And Button Can Open More Hands: math box | Steal break-even = Risk / (Risk + Dead Blinds) / 2.5BB Button open trying to win 1.5BB (SB + BB) / Breaks even immediately if SB + BB fold 62.5% of the time, and when called, you still play in position. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.2.4-8 | S1 Why The Cutoff And Button Can Open More Hands: table note | Late-Position Opens (CO about 28% \| BTN about 44.5%): Fewer players behind you, plus position after the flop on the button, make blind steals profitable. | Percentage, Line | [ ] | [ ] |  |
| 3.2.4-9 | S2 Adapting Your Button Width To The Blinds: paragraph | Your button range is not fixed: it changes with the two players in the small blind and big blind. | Claim | [ ] | [ ] |  |
| 3.2.4-10 | S2 Adapting Your Button Width To The Blinds: paragraph | If both blinds are tight nits (Lesson 2.1.5) who fold to steals 70%+ of the time, you can profitably open 50% or more from the button and win the blinds often. If both blinds 3-bet a lot, trim off the weakest offsuit hands (like Q9o or A7o) and keep your strong suited playables. | Percentage, Line | [ ] | [ ] |  |
| 3.2.4-11 | S2 Adapting Your Button Width To The Blinds: bullet | Check your own stats after sessions: for most winning players the button is the most profitable seat by a wide margin. | Line | [ ] | [ ] |  |
| 3.2.4-12 | S2 Adapting Your Button Width To The Blinds: bullet | Do not skip a button steal with hands like K5s, 86s, or A8o just because "it is not a premium hand." Skipping steals gives away one of your biggest edges. | Line | [ ] | [ ] |  |
| 3.2.4-13 | Key takeaway | When folded to, the Cutoff opens about 28% of hands and the Button about 44%. | Percentage, Line | [ ] | [ ] |  |
| 3.2.4-14 | Key takeaway | Button opens combine high immediate fold equity against only two blinds with guaranteed postflop position. | Line | [ ] | [ ] |  |
| 3.2.4-15 | Key takeaway | Widen even further against tight blinds; tighten the bottom offsuit fringe against aggressive 3-betting blinds. | Claim | [ ] | [ ] |  |
| 3.2.4-16 | Myth / truth | Myth: Playing 44% of hands on the button means you are a loose gambler. Truth: Opening about 44% on the button when folded to is standard tight-aggressive (TAG) play. Because you still fold about 85% UTG and about 78% HJ, your overall VPIP stays in the 22%-26% band from Lesson 3.1.5 while the button is usually your most profitable seat. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.2.4-17 | Beginner trap | Playing the exact same tight 15% range on the button that you play under the gun, giving up many easy blind steals. | Percentage, Line | [ ] | [ ] |  |
| 3.2.4-18 | Pro tip | Before folding on the button, pause and ask: "Would both blinds really defend often enough to stop a 2.5BB steal?" Usually the answer is no, so raise. | Sizing, Line | [ ] | [ ] |  |

#### Lesson 3.2.5: Choose an Opening Size

- **Context and assumptions:** Online / Club Arena 6-max (2.5BB, 3BB from the small blind) and live 1/2 or 1/3 casino cash (3BB-4BB, often larger). Small blind raise-or-fold range 35%-40% is the author's beginner simplification.
- **Math source:** Isolation raise = base open + 1BB per limper (+1BB out of position).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.2.5-1 | Summary | An opening raise sets the price to play. Measure it in big blinds and consider how many players have already entered. | Line | [ ] | [ ] |  |
| 3.2.5-2 | Worked example | At blinds of 1 and 2, a raise to 6 is three big blinds. Announce the total as “raise to six” so the table hears the price. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-3 | S1 Standard Open-Raise Sizing: Online vs. Live Rooms: paragraph | Beginners often change their raise size based on their cards: raising 2BB with 88 and 6BB with pocket aces. Alert opponents spot that sizing tell quickly: they fold when you go big and attack when you go small. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-4 | S1 Standard Open-Raise Sizing: Online vs. Live Rooms: paragraph | Instead, use one standardized open size for your entire range in each environment, and add 1BB for every limper already in the pot: | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-5 | S1 Standard Open-Raise Sizing: Online vs. Live Rooms: bullet | Online / Club Arena 6-Max Standard: 2.5BB from every seat (2.2BB-2.5BB works well; 3BB from the small blind so the big blind cannot call cheaply). | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-6 | S1 Standard Open-Raise Sizing: Online vs. Live Rooms: bullet | Live 1/2 or 1/3 Casino Cash Standard: 3BB to 4BB (e.g., 9-12 chips at 1/3 blinds) when folded to you, because live players usually call much wider than online players. Some live games open even larger; watch what the table calls before going bigger. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-7 | S1 Standard Open-Raise Sizing: Online vs. Live Rooms: bullet | Facing Limpers (Isolation Sizing): Standard Open + 1BB per limper (plus +1BB extra if you are out of position). Example: at 1/2 with two limpers (2 chips each), raise to 10-12 chips (6-8 base + 4 for two limpers), or 12-14 chips with the extra 2 chips when out of position. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-8 | S1 Standard Open-Raise Sizing: Online vs. Live Rooms: math box | Isolation Raise = Base Open + (1BB × Number of Limpers) / Live 3BB base open facing 2 limpers (in position) / 3BB + 2BB = 5BB raise (15 chips at 1/3 blinds). Online, the same rule from a 2.5BB base gives 4.5BB. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-9 | S2 Small Blind Strategy: Raise-Or-Fold Discipline: paragraph | When everyone folds to you in the small blind (SB), only the big blind remains. You have already posted 0.5BB, so calling another 0.5BB ("completing") looks tempting, yet you will play the rest of the hand out of position. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-10 | S2 Small Blind Strategy: Raise-Or-Fold Discipline: paragraph | For beginners, a simple raise-or-fold strategy from the small blind (about 35%-40% RFI using a 3BB open size) outperforms limping because it often wins the blinds outright, builds pots with strong hands, and simplifies your postflop tree. | Range, Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.2.5-11 | S2 Small Blind Strategy: Raise-Or-Fold Discipline: bullet | Open 3BB from SB (slightly larger than 2.5BB) to make the big blind’s call more expensive, since they will have position on you after the flop. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-12 | S2 Small Blind Strategy: Raise-Or-Fold Discipline: bullet | Fold weak disconnected hands like 93o, J4o, and K2o even though it only costs 0.5BB to complete; cheap calls out of position lose chips after the flop. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-13 | S2 Small Blind Strategy: Raise-Or-Fold Discipline: bullet | Remember: never vary your open size because you hold AA vs. 76s. Same seat, same size, every hand. | Line | [ ] | [ ] |  |
| 3.2.5-14 | S2 Small Blind Strategy: Raise-Or-Fold Discipline: table note | Small Blind Battle (SB vs BB): Use raise-or-fold (about 3BB open, about 35%-40% range) to win fold equity and avoid check-folding out of position. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.2.5-15 | Key takeaway | Use a consistent open size regardless of hand strength: about 2.5BB online/Club Arena, about 3BB-4BB in live cash rooms. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-16 | Key takeaway | Against limpers, add +1BB per limper (and +1BB extra out of position) to isolate and thin the field. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-17 | Key takeaway | In the small blind when folded to, prefer a 3BB raise-or-fold strategy (about 35%-40%) over passive limping. | Range, Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.2.5-18 | Myth / truth | Myth: Raising bigger with pocket aces or kings protects them so nobody cracks them. Truth: Raising 6BB with AA and 2.5BB with KQs tells observant opponents what you hold, so they fold everything except sets when you raise big. Standard sizing keeps their dominated hands calling you. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-19 | Beginner trap | Making a tiny 2BB raise over three live limpers, giving every limper a very cheap price to call and creating a five-way pot. | Sizing, Line | [ ] | [ ] |  |
| 3.2.5-20 | Pro tip | Practice your exact preflop raise sizing in Smarter.Poker play-credit Club Arena so clicking 2.5BB (or 3BB from SB) becomes a habit. | Sizing, Line | [ ] | [ ] |  |

### Course 3.3: When Someone Raises


#### Lesson 3.3.1: Face an Opening Raise

- **Context and assumptions:** Cold-calling outside the blinds against a 2.5BB open, 100BB, tight UTG range of about 15% (from 3.2.2).
- **Math source:** Price of call = call / (pot before call + call) = 2.5 / 6.5 = 38.5% (`priceOfCall(2.5, 4)`).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.3.1-1 | Worked example | Someone raises and you hold king-jack. Compare your hand with ace-king and king-queen, two stronger hands the raiser might have. | Line | [ ] | [ ] |  |
| 3.3.1-2 | S1 The Two Hidden Edges You Lose When Facing A Raise: paragraph | Suppose you gladly open-raise A♦ T♣ from the cutoff when folded to you. On the very next hand, the player under the gun opens to 2.5BB and action reaches you in the cutoff with that exact same A♦ T♣. Should you call? Usually not: it is a fold. | Sizing, Line | [ ] | [ ] |  |
| 3.3.1-3 | S1 The Two Hidden Edges You Lose When Facing A Raise: paragraph | That difference is the gap concept: you need a stronger hand to call a raise than to make a raise first in. Why? Because two advantages just switched against you: | Line | [ ] | [ ] |  |
| 3.3.1-4 | S1 The Two Hidden Edges You Lose When Facing A Raise: bullet | 1. Zero Preflop Fold Equity: When you open-raise, everyone can fold and hand you the blinds right now. When you call a raise, you cannot win the pot preflop; you must beat their cards after the flop. | Line | [ ] | [ ] |  |
| 3.3.1-5 | S1 The Two Hidden Edges You Lose When Facing A Raise: bullet | 2. Stronger Opponent Range: When you open, the blinds hold random cards, which are usually weak. An UTG raiser has already told you they hold one of the top 15% or so of hands from Lesson 3.2.2 (pairs 55 and up, AK, AQ, AJ, KQ and strong suited hands). Your ATo is often well behind AK, AQ, AJ, and big pairs. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.3.1-6 | S1 The Two Hidden Edges You Lose When Facing A Raise: bullet | Pot odds are the price of a call compared with the pot you could win. In one line: divide the chips you must call by the total pot after your call. That fraction is how often you must win just to break even. Lesson 3.4.3 teaches this in full; the box below uses it once. | Line | [ ] | [ ] |  |
| 3.3.1-7 | S1 The Two Hidden Edges You Lose When Facing A Raise: bullet | Suited versions hold up better: AJs can sometimes continue against an early raise in position where AJo should fold, because the flush chance adds equity when the ace or jack does not pair. | Line | [ ] | [ ] |  |
| 3.3.1-8 | S1 The Two Hidden Edges You Lose When Facing A Raise: math box | Price of cold-calling a 2.5BB open outside the blinds / Call 2.5BB into a pot of 4BB (0.5 SB + 1 BB + 2.5 opener), so the pot after your call is 6.5BB / 2.5 / 6.5 = 38.5% equity needed just to break even on pot odds, against a tight top-15% range. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.1-9 | S2 How Seat Position Widens Or Shrinks The Gap: paragraph | The tighter the opener’s seat, the wider the gap. Against a 15% UTG open, you should usually fold hands like KJo, QJo, ATo, and A9o even from the cutoff or button. Calling a raise when you have not already put chips in voluntarily is a cold call (Lesson 2.1.2), and these hands make poor cold calls. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.3.1-10 | S2 How Seat Position Widens Or Shrinks The Gap: paragraph | Against a wide button open of about 44% when you sit in the big blind, the opener’s range is much weaker and you get a discount, so the gap shrinks a lot. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.1-11 | S2 How Seat Position Widens Or Shrinks The Gap: bullet | Always ask "who raised?" before looking at your cards. An UTG raise means a strong range; a button raise means a wide one. | Line | [ ] | [ ] |  |
| 3.3.1-12 | S2 How Seat Position Widens Or Shrinks The Gap: bullet | Pocket pairs and suited connectors suffer less from domination when stacks are deep and you hold position. | Claim | [ ] | [ ] |  |
| 3.3.1-13 | Key takeaway | The gap concept: calling an opponent’s raise requires a significantly stronger hand than opening first in yourself. | Line | [ ] | [ ] |  |
| 3.3.1-14 | Key takeaway | Calling gives you zero preflop fold equity while forcing you to battle a narrowed, stronger raising range. | Line | [ ] | [ ] |  |
| 3.3.1-15 | Key takeaway | Always evaluate the opener’s seat before responding: an UTG raise calls for far tighter defense than a button steal. | Line | [ ] | [ ] |  |
| 3.3.1-16 | Myth / truth | Myth: If a hand like KJo is good enough for me to raise with, it must be good enough to call a raise with. Truth: Opening KJo attacks random hands with fold equity. Calling an UTG raise with KJo runs straight into AK, AQ, KQ, and JJ+ with zero fold equity and severe reverse implied odds. | Range, Line | [ ] | [ ] |  |
| 3.3.1-17 | Beginner trap | Cold-calling early-position raises with dominated offsuit broadways (ATo, KJo, QJo) because they "look too pretty to fold." | Line | [ ] | [ ] |  |
| 3.3.1-18 | Pro tip | Before calling any preflop raise, picture the top 15% UTG range on the 13x13 grid. Ask honestly: how does my exact hand perform against that grid, not against two random cards? | Percentage, Line | [ ] | [ ] |  |

#### Lesson 3.3.2: Understand a Re-Raise

- **Context and assumptions:** 100BB cash. Value 3-bet ranges and the 3x in position / 4x out of position sizing are common heuristics, not solver outputs.
- **Math source:** Blocker combos: AA with one ace seen = C(3,2) = 3; AK with one ace seen = 3 x 4 = 12 (`combosWithDead`).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.3.2-1 | Summary | Raising an opening raise is called a three-bet. Strong hands can welcome calls. A bluff instead needs opponents to fold often enough. | Line | [ ] | [ ] |  |
| 3.3.2-2 | Worked example | The big blind is 2. An opponent raises to 6 and you re-raise to 18 with two aces. Your re-raise is the three-bet. | Sizing, Line | [ ] | [ ] |  |
| 3.3.2-3 | S1 Value 3-Betting: Building Pots With Your Best Hands: paragraph | As Lesson 2.1.2 showed, the big blind counts as the first bet, the opening raise is the second, and a re-raise over an open is called a 3-bet. Your primary reason to 3-bet is value: getting more chips into the pot while your hand is usually ahead. | Sizing, Line | [ ] | [ ] |  |
| 3.3.2-4 | S1 Value 3-Betting: Building Pots With Your Best Hands: paragraph | Against an early/middle open, your core value 3-bets are QQ+, AKs, and AKo (plus JJ and AQs against cutoff and button opens). | Range, Line | [ ] | [ ] |  |
| 3.3.2-5 | S1 Value 3-Betting: Building Pots With Your Best Hands: bullet | Standard 3-Bet Sizing In Position (IP): 3x the open size (e.g., facing a 2.5BB open, 3-bet to 7.5BB-8BB). | Sizing, Line | [ ] | [ ] |  |
| 3.3.2-6 | S1 Value 3-Betting: Building Pots With Your Best Hands: bullet | Standard 3-Bet Sizing Out Of Position (OOP): 4x the open size (e.g., facing a 2.5BB open from SB or BB, 3-bet to 10BB) to deny cheap positional calls. | Sizing, Line | [ ] | [ ] |  |
| 3.3.2-7 | S1 Value 3-Betting: Building Pots With Your Best Hands: bullet | When you 3-bet QQ+, you also make it expensive for players behind you to come along, so you do not take four players to a flop with pocket queens. | Line | [ ] | [ ] |  |
| 3.3.2-8 | S1 Value 3-Betting: Building Pots With Your Best Hands: math box | Blocker combo reduction: holding A♠ removes aces from villain’s strongest hands / Full AA = 6 combos, Full AK = 16 combos / Holding A♠ cuts villain’s AA to 3 combos (−50%) and AK to 12 combos (−25%). | Range, Percentage | [ ] | [ ] |  |
| 3.3.2-9 | S2 3-Betting Light With Blockers (A5s, A4s, KTs): paragraph | If you only ever 3-bet AA, KK, QQ, and AK, observant opponents simply fold every medium hand when you 3-bet and never pay you off. Adding a handful of "light" 3-bets balances your range and wins the dead money, meaning the chips already in the pot from the opener and the blinds. A light 3-bet is a semi-bluff: a raise with a hand that is probably behind but can still improve if called. | Range, Line | [ ] | [ ] |  |
| 3.3.2-10 | S2 3-Betting Light With Blockers (A5s, A4s, KTs): paragraph | A blocker is a card in your hand that makes certain opponent hands less likely, because you hold one of the cards they would need. The single best beginner light 3-bet hands are suited wheel aces like A♠ 5♠ and A♥ 4♥. Their ace is a blocker (it cuts the opponent’s AA combos in half), and they still have good postflop playability (nut flush draws and wheel straights) when called. | Line | [ ] | [ ] |  |
| 3.3.2-11 | S2 3-Betting Light With Blockers (A5s, A4s, KTs): bullet | Choose light 3-bets just below your calling threshold: hands too weak to call comfortably, yet carrying an ace or king blocker and suitedness. | Line | [ ] | [ ] |  |
| 3.3.2-12 | S2 3-Betting Light With Blockers (A5s, A4s, KTs): bullet | Target wide late-position openers (cutoff and button) who must fold a large chunk of their 28%-44% opening range to a 3-bet. | Percentage, Line | [ ] | [ ] |  |
| 3.3.2-13 | S2 3-Betting Light With Blockers (A5s, A4s, KTs): bullet | Avoid light 3-betting against very tight UTG nits or loose calling stations who never fold preflop. | Line | [ ] | [ ] |  |
| 3.3.2-14 | Key takeaway | Value 3-bet QQ+, AKs, and AKo against every seat (expanding to JJ, AQs against late-position opens). | Range, Line | [ ] | [ ] |  |
| 3.3.2-15 | Key takeaway | Use about 3x the open size when 3-betting in position and about 4x when 3-betting out of position. | Sizing, Line | [ ] | [ ] |  |
| 3.3.2-16 | Key takeaway | Suited wheel aces (A5s, A4s) are good light 3-bets because the ace blocker cuts villain’s AA and AK combos while keeping nut-flush equity. | Range, Line | [ ] | [ ] |  |
| 3.3.2-17 | Myth / truth | Myth: A good bluff 3-bet can be any random weak hand like 83o as long as you act confident. Truth: Bluffing with 83o holds zero blockers to AA/KK/AK and flops horribly when called. Blockers (A5s, A4s, K5s) win more folds preflop and win more pots after the flop. | Range, Line | [ ] | [ ] |  |
| 3.3.2-18 | Beginner trap | Mini-3-betting (e.g., raising 2.5BB to 5BB), which gives the opener a cheap price to call with their entire range and strips away most of your fold equity. | Sizing, Line | [ ] | [ ] |  |
| 3.3.2-19 | Pro tip | At low-stakes live tables where players call 3-bets too loosely, lean heavier toward value (3-bet only your strongest hands, such as JJ+, AQ+ and KQs) and use fewer light bluffs. | Line | [ ] | [ ] |  |

#### Lesson 3.3.3: Defend the Big Blind

- **Context and assumptions:** Big blind versus a 2.5BB or 3BB single open, 100BB, no ante, rake not modelled. "Defend about 45%-55% versus a button 2.5BB open" is an author estimate.
- **Math source:** BB price = (open - 1) / (pot after call) = 1.5 / 5.5 = 27.3% versus 2.5 / 6.5 = 38.5% outside the blinds; 3BB open: 2 / 6.5 = 30.8% (`priceOfCall`).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.3.3-1 | Summary | Your posted big blind already counts toward the call. Check how much more you need, the size of the pot and whether another player can raise. | Line | [ ] | [ ] |  |
| 3.3.3-2 | Worked example | You posted 2 and face a raise to 5. You need 3 more to call. A player who has posted nothing would need all 5. | Line | [ ] | [ ] |  |
| 3.3.3-3 | S1 The Two Mathematical Perks Of The Big Blind: paragraph | In Lesson 3.3.1 you learned why cold-calling raises outside the blinds is dangerous. The big blind (BB) breaks that pattern for two mathematical reasons: | Sizing, Line | [ ] | [ ] |  |
| 3.3.3-4 | S1 The Two Mathematical Perks Of The Big Blind: paragraph | First, you already paid 1BB into the pot, so facing a 2.5BB open costs you only 1.5BB more to contest a 4BB pot. Second, you close the action preflop: once you call, you see the flop with no risk of a squeeze from someone behind you. | Sizing, Line | [ ] | [ ] |  |
| 3.3.3-5 | S1 The Two Mathematical Perks Of The Big Blind: bullet | Facing a 2.5BB open in the BB, you call 1.5BB to win the 4BB already in the pot. Using the pot-odds method from Lesson 3.3.1: 1.5 / (4 + 1.5) = 1.5 / 5.5 = 27.3% equity needed. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-6 | S1 The Two Mathematical Perks Of The Big Blind: bullet | By contrast, a player outside the blinds facing the exact same 2.5BB open calls 2.5BB into 4BB: 2.5 / 6.5 = 38.5% equity needed, and a 3-bet can still come from behind them. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-7 | S1 The Two Mathematical Perks Of The Big Blind: bullet | Facing a larger 3BB open in the BB, you call 2BB into a 4.5BB pot: 2 / 6.5 = 30.8%, so you tighten up accordingly. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-8 | S1 The Two Mathematical Perks Of The Big Blind: math box | BB Call Price = (Open Size − 1BB) / (Total Pot After Call) / Facing 2.5BB open (pot before call = 0.5 SB + 1 BB + 2.5 open = 4BB; call = 1.5BB) / 27.3% required equity in BB vs 38.5% outside the blinds | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-9 | S2 Defending With The Right Hands: paragraph | Getting a discount does not mean calling with every two cards. Remember you will play the entire postflop hand out of position, so you will win less often than your raw equity suggests: acting first makes it harder to see cheap cards, and you will fold some hands that would have won. | Line | [ ] | [ ] |  |
| 3.3.3-10 | S2 Defending With The Right Hands: paragraph | Defend hands that flop clean pairs, straights, and flushes: suited connectors (87s, 76s, 65s), suited gappers (97s, 86s), suited kings and queens (K7s, Q8s), and pocket pairs. Keep folding disconnected offsuit hands like J4o, T3o, and 83o. | Range, Line | [ ] | [ ] |  |
| 3.3.3-11 | S2 Defending With The Right Hands: bullet | Against a wide button 2.5BB open: defend broadly (about 45%-55% total via calls + 3-bets), including most suited cards and connected offsuit hands (T9o, 98o). | Range, Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-12 | S2 Defending With The Right Hands: bullet | Against a tight UTG 3BB open: tighten a lot. Fold weak offsuit broadways (KTo, QTo, A9o) and defend mostly suited cards, pairs, and strong value 3-bets. | Sizing, Line | [ ] | [ ] |  |
| 3.3.3-13 | S2 Defending With The Right Hands: bullet | Do not let "I already put 1BB in" pull you into a sunk-cost call. That 1BB now belongs to the pot; evaluate only the 1.5BB call in front of you. | Sizing, Line | [ ] | [ ] |  |
| 3.3.3-14 | S2 Defending With The Right Hands: table note | Big Blind Discount + Action Closer: Only 27.3% pot-odds price vs a 2.5BB open: defend suited and connected hands wide vs BTN, stay tight vs UTG. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-15 | Key takeaway | In the BB facing a 2.5BB open, you need only 27.3% raw equity (compared to 38.5% outside the blinds) and you close the action with no squeeze risk. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.3-16 | Key takeaway | Defend widest against small late-position opens (BTN/CO) and tightest against large early-position opens (UTG). | Line | [ ] | [ ] |  |
| 3.3.3-17 | Key takeaway | Prioritize suited and connected hands that retain postflop playability out of position; keep folding weak offsuit hands like Q4o or 93o. | Claim | [ ] | [ ] |  |
| 3.3.3-18 | Myth / truth | Myth: If you fold your big blind to steals, you are letting opponents run you over, so you should defend almost any two cards. Truth: Defending weak offsuit hands like 83o or J3o out of position loses more than folding. Losing 1BB by folding is better than losing 3BB check-folding or getting dominated after the flop. | Sizing, Line | [ ] | [ ] |  |
| 3.3.3-19 | Beginner trap | Using the same wide button-defense calling range against an UTG 4BB live open, losing chips out of position with weak offsuit hands. | Sizing, Line | [ ] | [ ] |  |
| 3.3.3-20 | Pro tip | Scale your BB defense to two variables: the opener’s raise size (smaller open = defend wider) and the opener’s seat (later seat = defend wider). | Line | [ ] | [ ] |  |

#### Lesson 3.3.4: Raise After a Raise and a Call

- **Context and assumptions:** Hijack open 2.5BB plus a cutoff flat-call, hero on the button (no blind posted) or in the blinds, 100BB.
- **Math source:** Pure bluff break-even = risk / (risk + pot) = 11 / (11 + 6.5) = 62.9% (`bluffBreakEven(11, 6.5)`). Squeeze size = normal 3-bet + 2BB to 3BB per caller.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.3.4-1 | Summary | A re-raise after one player opens and another calls is called a squeeze. Consider both opponents before committing chips. | Line | [ ] | [ ] |  |
| 3.3.4-2 | Worked example | A player raises to 6, another calls 6 and you raise to 24. Both the opener and the caller must now decide whether to continue. | Line | [ ] | [ ] |  |
| 3.3.4-3 | S1 Why A Squeeze Spot Is Valuable: paragraph | Picture this common scenario: the hijack opens to 2.5BB, the cutoff flat-calls 2.5BB (just calls instead of re-raising), and action reaches you on the button or in the blinds. Now there is 6.5BB of dead money (2.5 + 2.5 + the 1.5BB of blinds) in the middle. | Sizing, Line | [ ] | [ ] |  |
| 3.3.4-4 | S1 Why A Squeeze Spot Is Valuable: paragraph | The cutoff’s flat-call is also usually "capped" (Lesson 3.2.1): with AA, KK, QQ, or AK most players would have 3-bet themselves. And the original hijack opener is in a hard spot: if they call your big re-raise, the cutoff behind them might still wake up with a big hand and re-raise. | Range, Line | [ ] | [ ] |  |
| 3.3.4-5 | S1 Why A Squeeze Spot Is Valuable: bullet | Because the caller is capped and the opener is squeezed in the middle, a squeeze often gets more folds than an ordinary 3-bet against a single opener. | Line | [ ] | [ ] |  |
| 3.3.4-6 | S1 Why A Squeeze Spot Is Valuable: bullet | Squeeze Sizing Formula: Standard 3-bet size + 2BB to 3BB for each caller in between. Facing a 2.5BB open + 1 caller, squeeze to about 10BB-11BB IP or about 12BB-13BB OOP. | Sizing, Line | [ ] | [ ] |  |
| 3.3.4-7 | S1 Why A Squeeze Spot Is Valuable: bullet | Value Squeeze Core: QQ+, AKs, AKo, JJ, AQs (wider, adding TT, AJs, and KQs, from the button against loose openers and callers). | Range, Line | [ ] | [ ] |  |
| 3.3.4-8 | S1 Why A Squeeze Spot Is Valuable: bullet | Bluff/Semi-Bluff Squeeze Candidates: Suited aces (A5s-A2s, AJs, ATs) and suited broadways (KQs, KJs, QJs) that block strong hands and play smoothly if called. | Range, Line | [ ] | [ ] |  |
| 3.3.4-9 | S1 Why A Squeeze Spot Is Valuable: math box | Pure bluff break-even = Chips You Risk / (Chips You Risk + Pot Before Squeeze) / Squeeze to 11BB from the Button (no blind posted) into a 6.5BB pot (2.5 open + 2.5 call + 1.5 blinds) / 11 / (11 + 6.5) = 62.9%: if everyone folds that often, the squeeze profits even if you never won after the flop, and with A5s or KQs you still win some pots when called. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.3.4-10 | S2 When Not To Squeeze Light: paragraph | A squeeze bluff relies on fold equity. If the opener is a tight UTG nit and the caller is a live calling station who never folds any suited card preflop, keep your squeeze range strictly value-heavy (JJ+, AK, AQs). | Line | [ ] | [ ] |  |
| 3.3.4-11 | S2 When Not To Squeeze Light: paragraph | Do not size your squeeze too small. Squeezing to 7BB over a 2.5BB open and two callers invites a large four-way pot. | Sizing, Line | [ ] | [ ] |  |
| 3.3.4-12 | S2 When Not To Squeeze Light: bullet | Plenty of dead money plus a capped flat-caller makes a good squeeze spot. | Line | [ ] | [ ] |  |
| 3.3.4-13 | S2 When Not To Squeeze Light: bullet | Size up cleanly (+2BB to 3BB per caller) so opponents do not get profitable odds to flat-call your squeeze. | Sizing, Line | [ ] | [ ] |  |
| 3.3.4-14 | Key takeaway | A squeeze is a 3-bet over an open-raise plus one or more flat-callers in between. | Line | [ ] | [ ] |  |
| 3.3.4-15 | Key takeaway | Callers usually hold capped ranges (no AA/KK/QQ/AK), adding dead money and fold equity. | Range, Line | [ ] | [ ] |  |
| 3.3.4-16 | Key takeaway | Size your squeeze larger than a normal 3-bet (+2BB to +3BB per caller) so nobody gets cheap pot odds to call. | Sizing, Line | [ ] | [ ] |  |
| 3.3.4-17 | Myth / truth | Myth: When someone raises and another player calls, you should just call along with JJ or AQs to see a safe flop. Truth: Flat-calling with JJ or AQs invites even more callers behind you and lets weak hands outdraw you multiway. Squeezing isolates one opponent or wins the dead money immediately. | Range, Line | [ ] | [ ] |  |
| 3.3.4-18 | Beginner trap | Using a normal 3x 3-bet size (7.5BB) when there is an open plus two callers: once one player calls, everyone else gets a very good price to join. | Sizing, Line | [ ] | [ ] |  |
| 3.3.4-19 | Pro tip | Whenever you see an opener plus a loose flat-caller, look for a reason to squeeze (with value or strong suited blockers) rather than passively over-calling. | Line | [ ] | [ ] |  |

#### Lesson 3.3.5: Think Before Calling

- **Context and assumptions:** Small blind facing a cutoff 2.5BB open, 100BB, cash game with rake. "3-bet or fold" is the author's beginner rule; the only stated exception is small pairs in deep, passive live games.
- **Math source:** 3-bet size about 4x the open out of position.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.3.5-1 | Summary | Calling a raise with players still behind you leaves the betting open. A later player may raise again and change the price. | Line | [ ] | [ ] |  |
| 3.3.5-2 | Worked example | You call a raise from the small blind. The big blind can still raise, so your call did not guarantee seeing the flop at that price. | Line | [ ] | [ ] |  |
| 3.3.5-3 | S1 Why Cold-Calling From The Small Blind Loses Chips: paragraph | When the cutoff raises to 2.5BB and action reaches you in the small blind with hands like ATo, KJo, or 66, calling 2BB feels tempting because of the half-blind already posted. In practice, the small blind is the worst cold-calling seat at the table. | Sizing, Line | [ ] | [ ] |  |
| 3.3.5-4 | S1 Why Cold-Calling From The Small Blind Loses Chips: paragraph | Three problems hit small blind cold-callers at once: | Claim | [ ] | [ ] |  |
| 3.3.5-5 | S1 Why Cold-Calling From The Small Blind Loses Chips: bullet | 1. Small Discount, Open Action: Your posted chips are only 0.5BB (the big blind has 1BB), yet you still do not close the action: the big blind sits directly behind you and can squeeze or call cheaply too. | Sizing, Line | [ ] | [ ] |  |
| 3.3.5-6 | S1 Why Cold-Calling From The Small Blind Loses Chips: bullet | 2. Worst Postflop Position: You act first on the flop, turn, and river against every opponent who stays in the pot. | Claim | [ ] | [ ] |  |
| 3.3.5-7 | S1 Why Cold-Calling From The Small Blind Loses Chips: bullet | 3. Rake Drag (In Cash Games): Entering marginal multiway pots out of position pays rake on small edges, turning borderline calls into losing ones. | Line | [ ] | [ ] |  |
| 3.3.5-8 | S1 Why Cold-Calling From The Small Blind Loses Chips: table note | Small Blind Facing A Raise: 3-Bet Or Fold: Eliminating SB cold-calls avoids getting squeezed by BB and prevents playing capped ranges OOP. | Line | [ ] | [ ] |  |
| 3.3.5-9 | S2 The "3-Bet Or Fold" Plan: paragraph | Many winning online and live players use a near-pure "3-bet or fold" strategy from the small blind. From the hijack and cutoff against earlier opens they also lean toward 3-bet or fold, keeping only a few calls with pairs and strong suited hands such as AJs or KQs. | Line | [ ] | [ ] |  |
| 3.3.5-10 | S2 The "3-Bet Or Fold" Plan: paragraph | If your hand is strong enough to continue against the opener (e.g., TT+, AQs+, AKo, KQs, plus select suited wheel-Ace bluffs vs. late opens), 3-bet to about 4x the open size. If not, fold and keep your chips. | Range, Sizing, Line | [ ] | [ ] |  |
| 3.3.5-11 | S2 The "3-Bet Or Fold" Plan: bullet | The rare exception: cold-calling a tiny pocket pair (77-22) in a passive, low-3-bet live game when stacks are very deep (150BB+) and the big blind rarely squeezes. | Sizing, Line | [ ] | [ ] |  |
| 3.3.5-12 | S2 The "3-Bet Or Fold" Plan: bullet | In middle seats (HJ facing an UTG open), also keep cold-calls very tight: favor 3-betting premiums and folding dominated offsuit hands like AJo and KQo. | Line | [ ] | [ ] |  |
| 3.3.5-13 | S2 The "3-Bet Or Fold" Plan: bullet | Remember: the button and big blind are your primary calling seats; the small blind is your 3-bet-or-fold seat. | Sizing, Line | [ ] | [ ] |  |
| 3.3.5-14 | Key takeaway | The small blind is the worst seat to cold-call raises because you play OOP against everyone and face big blind squeezes. | Line | [ ] | [ ] |  |
| 3.3.5-15 | Key takeaway | Use a 3-bet-or-fold strategy from the small blind facing an open-raise. | Line | [ ] | [ ] |  |
| 3.3.5-16 | Key takeaway | Save most of your preflop flat-calling for the button (position after the flop) and the big blind (1BB discount, closes the action). | Sizing | [ ] | [ ] |  |
| 3.3.5-17 | Myth / truth | Myth: Since I already posted half a blind in the small blind, I am getting good pot odds to call raises with hands like KTo and QJo. Truth: That 0.5BB discount is nowhere near enough to offset acting first on all three postflop streets and risking a squeeze from the big blind behind you. | Sizing, Line | [ ] | [ ] |  |
| 3.3.5-18 | Beginner trap | Cold-calling 3BB raises from the small blind with A9o, KJo, or QTo, getting squeezed by the big blind, and folding away 3BB over and over. | Sizing, Line | [ ] | [ ] |  |
| 3.3.5-19 | Pro tip | Review your recent hands in Smarter.Poker Hand History. If you spot small blind cold-calls facing opens, converting them to 3-bet-or-fold is one of the quickest fixes a beginner can make. | Line | [ ] | [ ] |  |

### Course 3.4: Draws and the Price to Call


#### Lesson 3.4.1: Count Helpful Cards

- **Context and assumptions:** Flop spots, heads-up. Out counts are standard; the dirty-out discounts (2 outs on a two-tone board, overcards as 3-4 outs) are rules of thumb.
- **Math source:** Outs: flush 13 - 4 = 9; OESD 8; gutshot 4; set 2; combo 9 + 8 - 2 = 15. Combo by river = 1 - (32/47 x 31/46) = 54.1% (`hitByRiver(15)`).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.4.1-1 | S1 Five Out Counts To Memorize: paragraph | So far this phase has used a few percentages to choose hands before the flop. This course shows where those numbers come from, starting with outs: an out is an unseen card that would improve your hand to one you expect to win. | Claim | [ ] | [ ] |  |
| 3.4.1-2 | S1 Five Out Counts To Memorize: paragraph | On the flop, you see 5 cards (your 2 hole cards + 3 board cards), leaving 47 unseen cards. Opponents’ cards count as unseen too, because you cannot see them. On the turn, 46 unseen cards remain. Counting how many of those unseen cards are outs is the foundation of poker math. | Claim | [ ] | [ ] |  |
| 3.4.1-3 | S1 Five Out Counts To Memorize: bullet | Flush Draw (4 cards of one suit): 9 outs (13 cards of the suit minus the 4 you see). | Claim | [ ] | [ ] |  |
| 3.4.1-4 | S1 Five Out Counts To Memorize: bullet | Open-Ended Straight Draw / OESD (e.g., 8-7 on 9-6-2): 8 outs (any of four 5s or four Ts). | Line | [ ] | [ ] |  |
| 3.4.1-5 | S1 Five Out Counts To Memorize: bullet | Gutshot (Inside) Straight Draw (e.g., J-T on K-9-4): 4 outs (only the four queens). | Claim | [ ] | [ ] |  |
| 3.4.1-6 | S1 Five Out Counts To Memorize: bullet | Pocket Pair Hunting A Set (e.g., 7-7 on K-J-4): 2 outs (the two remaining sevens). | Claim | [ ] | [ ] |  |
| 3.4.1-7 | S1 Five Out Counts To Memorize: bullet | Combo Draw (Flush Draw + OESD, e.g., 8♠ 7♠ on 9♠ 6♠ 2♦): 15 outs (9 spades + 6 non-spade straight cards; do not count the 5♠ and T♠ twice). | Claim | [ ] | [ ] |  |
| 3.4.1-8 | S1 Five Out Counts To Memorize: math box | Combo Draw Outs = 9 Flush + 8 OESD − 2 Overlapping Cards / Holding 8♠ 7♠ on 9♠ 6♠ 2♦ (5♠ and T♠ complete both flush and straight) / 15 distinct cards complete a straight or flush. The chance of seeing at least one by the river is 54.1%. Completing a draw does not guarantee winning. | Percentage | [ ] | [ ] |  |
| 3.4.1-9 | S2 Spotting Dirty (Tainted) Outs Before They Trap You: paragraph | Suppose you hold J♦ T♦ on a Q♠ 9♠ 3♣ flop for an open-ended straight draw (8 raw outs). If your opponent holds A♠ 5♠ for the nut flush draw, two of your outs (the K♠ and 8♠) give you a straight while giving them a flush. You really have only 6 clean outs, not 8. | Line | [ ] | [ ] |  |
| 3.4.1-10 | S2 Spotting Dirty (Tainted) Outs Before They Trap You: bullet | Flush-completing straight outs: discount 2 outs from an OESD when a two-tone board (two cards of one suit) means the opponent (the villain, Lesson 2.1.5) may hold a flush draw. | Claim | [ ] | [ ] |  |
| 3.4.1-11 | S2 Spotting Dirty (Tainted) Outs Before They Trap You: bullet | Board-pairing flush outs: if an opponent may already have two pair or a set, cards that pair the board can give them a full house, so those cards can be dirty for your flush draw. | Claim | [ ] | [ ] |  |
| 3.4.1-12 | S2 Spotting Dirty (Tainted) Outs Before They Trap You: bullet | Overcard outs (e.g., A-K missing a J-9-4 flop): count the 6 raw outs (three aces and three kings) as about 3-4 outs, because an opponent may already have two pair or better, or an ace or king may help them too. | Claim | [ ] | [ ] |  |
| 3.4.1-13 | Key takeaway | Memorize the core five: flush draw = 9, OESD = 8, gutshot = 4, pocket pair to set = 2, flush plus OESD combo = 15. | Claim | [ ] | [ ] |  |
| 3.4.1-14 | Key takeaway | Subtract dirty outs: cards that complete your draw while making your opponent a higher flush, higher straight, or full house. | Claim | [ ] | [ ] |  |
| 3.4.1-15 | Myth / truth | Myth: If you hold a flush draw AND an open-ended straight draw, you have 9 + 8 = 17 outs. Truth: Two cards (one at each end of the straight) belong to your flush suit and were already counted in the 9 flush outs. Adding them twice is a common error: a flush plus OESD combo has 15 outs, not 17. | Line | [ ] | [ ] |  |
| 3.4.1-16 | Beginner trap | Counting all 8 outs of an open-ended straight draw on a two-tone flop or counting weak kicker outs when dominated, leading to bad calls with far less real equity than assumed. | Line | [ ] | [ ] |  |
| 3.4.1-17 | Pro tip | When in doubt against a big bet that looks strong, shave 1 to 2 outs off your raw count as a safety buffer for dirty outs and reverse implied odds. | Line | [ ] | [ ] |  |

#### Lesson 3.4.2: Estimate a Draw

- **Context and assumptions:** Flop and turn draws, heads-up, no future betting unless stated.
- **Math source:** Exact: by river = 1 - ((47-O)/47 x (46-O)/46); next card = O/47 (flop) or O/46 (turn). Rule of 4 = 4 x O, rule of 2 = 2 x O (`ruleOfFour`, `ruleOfTwo`). Big-draw tweak: 4 x O - (O - 8).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.4.2-1 | Summary | With one card to come, twice your number of outs gives a rough percentage chance to hit. With two cards to come, four times your outs is a rough guide for common draws. | Claim | [ ] | [ ] |  |
| 3.4.2-2 | Worked example | With nine outs and one card left, estimate about 18% using the rule of two. This is a quick approximation when making a decision. | Percentage | [ ] | [ ] |  |
| 3.4.2-3 | S1 One-Second Mental Equity At The Felt: paragraph | Exact deck math uses 47 unseen cards on the flop and 46 unseen cards on the turn. Dividing by 47 or 46 in your head under a 20-second shot clock is slow, so poker players use the rule of 4 and 2: | Range | [ ] | [ ] |  |
| 3.4.2-4 | S1 One-Second Mental Equity At The Felt: bullet | On The Flop (2 cards to come, e.g. facing an all-in): Outs × 4 ≈ % chance to hit by the river. | Claim | [ ] | [ ] |  |
| 3.4.2-5 | S1 One-Second Mental Equity At The Felt: bullet | On The Turn (1 card to come): Outs × 2 ≈ % chance to hit on the river. | Claim | [ ] | [ ] |  |
| 3.4.2-6 | S1 One-Second Mental Equity At The Felt: bullet | Important: if you face a flop bet and expect another big bet on the turn if you miss, use outs × 2 for just the next card. Use outs × 4 only when you will see both cards (all-in, or when you expect a free turn card). | Line | [ ] | [ ] |  |
| 3.4.2-7 | S1 One-Second Mental Equity At The Felt: math box | Rule of 4 (Flop→River) vs Exact 1 − ((47−O)/47 × (46−O)/46) / Compare exact pokerMath.js deck odds against Rule of 4 & 2 across the 4 core draws / Flush (9): 35% exact vs 36% R4 \| OESD (8): 31.5% exact vs 32% R4 \| Gutshot (4): 16.5% exact vs 16% R4 \| Set (2): 8.4% exact vs 8% R4 / Turn→River (1 card): Flush 19.6% vs 18% \| OESD 17.4% vs 16% \| Gutshot 8.7% vs 8% \| Set 4.3% vs 4% | Range, Percentage | [ ] | [ ] |  |
| 3.4.2-8 | S2 Where The Shortcut Bends (Big Draws): paragraph | Compare the exact numbers in the box above: up to 9 outs, the rule of 4 is accurate within about 1 percentage point (9 outs = 35% exact vs 36% rule of 4). That is close enough for mental math. | Percentage | [ ] | [ ] |  |
| 3.4.2-9 | S2 Where The Shortcut Bends (Big Draws): paragraph | With 10 or more outs, the rule of 4 starts over-estimating, because it counts the runouts where both the turn and the river are outs as two hits when you only need one. With a 15-out combo draw, the rule of 4 says 60%, while the chance of catching at least one of those cards by the river is 54.1%. Optional tweak for 9+ outs on the flop: (Outs × 4) − (Outs − 8). For 15 outs: 60 − 7 = 53%, within about 1 percentage point of 54.1%. | Percentage | [ ] | [ ] |  |
| 3.4.2-10 | S2 Where The Shortcut Bends (Big Draws): bullet | On the turn (1 card left), the rule of 2 slightly underestimates because 1/46 is 2.17%, not 2% (9 outs = 19.6% exact vs 18% R2). | Percentage | [ ] | [ ] |  |
| 3.4.2-11 | S2 Where The Shortcut Bends (Big Draws): bullet | Do not use the rule of 4 to call a flop bet if you plan to fold to a turn bet when you miss: you are only buying one card, so compare against outs × 2 plus implied odds. | Line | [ ] | [ ] |  |
| 3.4.2-12 | Key takeaway | Rule of 4 (Flop, seeing both cards): Outs × 4. Flush (9) ≈ 36% (35% exact); OESD (8) ≈ 32% (31.5% exact). | Percentage | [ ] | [ ] |  |
| 3.4.2-13 | Key takeaway | Rule of 2 (Turn, 1 card left): Outs × 2. Flush (9) ≈ 18% (19.6% exact); Gutshot (4) ≈ 8% (8.7% exact). | Percentage | [ ] | [ ] |  |
| 3.4.2-14 | Key takeaway | Use the rule of 4 only when all-in or sure of a free river; otherwise you pay for one card at a time. | Claim | [ ] | [ ] |  |
| 3.4.2-15 | Myth / truth | Myth: On the flop with a flush draw, you can always count on about 35% to make your flush when you call a flop bet, even when both players still have big stacks behind. Truth: You only get the full 35% flop-to-river chance if you see both the turn and river without paying extra. If your opponent will make a big turn bet when you miss, your single-street turn hit rate is only 19.1%. | Percentage, Line | [ ] | [ ] |  |
| 3.4.2-16 | Beginner trap | Using outs × 4 to justify calling a large pot-sized flop bet with a 4-out gutshot (thinking 16% is "close enough"), then folding on the turn after only seeing one card. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.4.2-17 | Pro tip | Drill the 4 core draws as exact chances with two cards to come / one card to come (9 outs: 35%/20%, 8: 31.5%/17%, 4: 16.5%/9%, 2: 8.4%/4%) in the Smarter.Poker Pot Odds Speed Lab until every draw decision feels automatic. | Percentage | [ ] | [ ] |  |

#### Lesson 3.4.3: Work Out the Price of a Call

- **Context and assumptions:** Any street, no further betting assumed.
- **Math source:** Required equity = bet / (pot before bet + 2 x bet) (`requiredEquity`): 1/3 pot 20%, 1/2 pot 25%, 2/3 pot 28.6%, pot 33.3%. Example: 33 / 166 = 19.9% versus flush on the river 9/46 = 19.6%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.4.3-1 | Summary | Divide the chips you must call by the pot after your call. That fraction tells you how often you need to win to break even when there is no further betting. | Line | [ ] | [ ] |  |
| 3.4.3-2 | Worked example | The pot already contains 30 chips after your opponent’s bet. Calling costs 10. You would invest 10 of a final 40, so your break-even chance is 25%. | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-3 | S1 Four Pot-Odds Numbers To Memorize: paragraph | Pot odds answer one simple question: "What percentage of the time must I win to break even on this call?" Divide your call by the pot after your call. The pot after your call is the pot before the bet, plus the bet, plus your call. Because your call matches the bet, the same price can be written as Bet ÷ (Pot Before Bet + 2 × Bet). | Line | [ ] | [ ] |  |
| 3.4.3-4 | S1 Four Pot-Odds Numbers To Memorize: paragraph | Because most bets fall near four standard fractions of the pot, memorizing these four numbers lets you skip most of the division: | Line | [ ] | [ ] |  |
| 3.4.3-5 | S1 Four Pot-Odds Numbers To Memorize: bullet | Facing a 1/3 pot bet → you need 20% equity (pot 3, bet 1: call 1 into a final pot of 5 = 1/5). | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-6 | S1 Four Pot-Odds Numbers To Memorize: bullet | Facing a 1/2 pot bet → you need 25% equity (pot 2, bet 1: call 1 into a final pot of 4 = 1/4). | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-7 | S1 Four Pot-Odds Numbers To Memorize: bullet | Facing a 2/3 pot bet → you need 28.6% equity (pot 3, bet 2: call 2 into a final pot of 7 = 2/7). | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-8 | S1 Four Pot-Odds Numbers To Memorize: bullet | Facing a full pot bet → you need 33.3% equity (pot 1, bet 1: call 1 into a final pot of 3 = 1/3). | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-9 | S1 Four Pot-Odds Numbers To Memorize: math box | Required Equity = Bet / (Pot Before Bet + 2 × Bet) / Standard bet sizes: 1/3 pot, 1/2 pot, 2/3 pot, and 1x full pot / 1/3 Pot = 20% \| 1/2 Pot = 25% \| 2/3 Pot = 28.6% \| Full Pot = 33.3% | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.4.3-10 | S2 Comparing Your Equity Against The Price In Two Seconds: paragraph | Step 1: Estimate your equity (the rule of 4 and 2 for draws, or estimated win-rate against villain’s range on the river). Step 2: Match villain’s bet size to the 4 cheat numbers. If your equity is higher than the required equity, the call makes chips on average when no more betting follows. | Line | [ ] | [ ] |  |
| 3.4.3-11 | S2 Comparing Your Equity Against The Price In Two Seconds: paragraph | Example: On the turn, the pot is 100 chips and villain bets 33 chips (1/3 pot). You hold a 9-out flush draw (19.6% chance to hit on the river). The price is 33 / (100 + 33 + 33) = 33 / 166 = 19.9%, about the 20% cheat number. You are almost exactly break-even on direct odds alone, so a few extra chips won later when you hit (implied odds, Lesson 3.4.4) make the call profitable. | Range, Percentage, Line | [ ] | [ ] |  |
| 3.4.3-12 | S2 Comparing Your Equity Against The Price In Two Seconds: paragraph | Now change villain’s turn bet to 100 chips (a full-pot bet). Calling now requires 33.3% equity, while your turn flush draw only hits 19.6% of the time: a clear fold unless large implied odds exist. | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-13 | S2 Comparing Your Equity Against The Price In Two Seconds: bullet | Watch for the most common beginner mistake: forgetting to include your own call in the denominator. Calling 50 into 100 (pot) + 50 (bet) is 50 / 200 = 25%, not 50 / 150 = 33.3%. | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-14 | S2 Comparing Your Equity Against The Price In Two Seconds: bullet | On the river facing a full-pot bet, you only need to catch a bluff more than 1 in 3 times (33.3%) for a bluff-catch to be profitable. | Percentage, Line | [ ] | [ ] |  |
| 3.4.3-15 | Key takeaway | Memorize the 4 cheat numbers: 1/3 Pot = 20%, 1/2 Pot = 25%, 2/3 Pot = 28.6%, Full Pot = 33.3%. | Percentage | [ ] | [ ] |  |
| 3.4.3-16 | Key takeaway | Always include your own call in the final pot: Call ÷ (Pot Before The Bet + Bet + Your Call). | Line | [ ] | [ ] |  |
| 3.4.3-17 | Key takeaway | Compare your hand’s equity directly to the required equity: when your equity is higher than the price, calling is profitable on average (Lesson 3.4.4 calls this +EV). | Line | [ ] | [ ] |  |
| 3.4.3-18 | Myth / truth | Myth: You need to win more than 50% of the time for a call to be profitable. Truth: Because existing pot chips are already in the middle, you rarely need 50% equity to call. Facing a half-pot bet, winning just over 25% (1 in 4 times) turns a long-term profit. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.4.3-19 | Beginner trap | Forgetting to add your own call to the denominator when computing pot odds, which makes every call look worse than it is. | Line | [ ] | [ ] |  |
| 3.4.3-20 | Pro tip | Say the four numbers out loud once a day: "Third is 20, half is 25, two-thirds is 29, pot is 33." Within a week you will know the price of the common bet sizes without working them out. | Sizing, Line | [ ] | [ ] |  |

#### Lesson 3.4.4: Look Beyond This One Result

- **Context and assumptions:** Flop all-in (both cards seen) versus a turn bet (one card); set-mining versus a 3BB open with 4.5BB in the pot.
- **Math source:** EV = equity x pot to win - (1 - equity) x call (`callEV`): flop all-in +19.9 chips; turn call -10.9 chips. Implied odds needed = call x (1 - p) / p - pot (`impliedOddsNeeded`): set on the flop p = 1 - C(48,3)/C(50,3) = 11.8%, needing about 18BB extra. Rule of thumb 15:1 (some use 20:1).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.4.4-1 | Summary | Expected value describes the average result of repeating a decision. Chips you might win later can matter, but those future calls are uncertain. | Line | [ ] | [ ] |  |
| 3.4.4-2 | Worked example | A call could be profitable on average even if it loses this particular hand. Write down both the possible wins and losses before judging it. | Line | [ ] | [ ] |  |
| 3.4.4-3 | S1 Expected Value (+EV): How Winning Players Keep Score: paragraph | Expected value (EV) is the average chip profit or loss a decision generates if you repeated that exact spot thousands of times. A decision with positive EV is called +EV; one with negative EV is -EV. A +EV decision makes money in the long run even when you lose the individual hand today. | Claim | [ ] | [ ] |  |
| 3.4.4-4 | S1 Expected Value (+EV): How Winning Players Keep Score: paragraph | Formula: EV(Call) = (% Win × Chips You Win) − (% Lose × Chips You Risk). Suppose you face a 50-chip all-in bet into a 100-chip pot on the flop (150 chips in the middle to win) holding a clean 9-out flush draw (35% to hit by the river). Assume the flush wins and every miss loses: | Percentage, Line | [ ] | [ ] |  |
| 3.4.4-5 | S1 Expected Value (+EV): How Winning Players Keep Score: bullet | Win 34.97% × 150 = +52.45 chips; Lose 65.03% × 50 = −32.52 chips. | Range, Percentage | [ ] | [ ] |  |
| 3.4.4-6 | S1 Expected Value (+EV): How Winning Players Keep Score: bullet | Net EV = 52.45 − 32.52 ≈ +19.9 chips per call on average. Even though you miss almost two-thirds of the time, the call gains about 19.9 chips each time you make it, averaged over many repeats. | Range, Sizing, Line | [ ] | [ ] |  |
| 3.4.4-7 | S1 Expected Value (+EV): How Winning Players Keep Score: bullet | Notice the turn contrast: if that same 50-chip bet into 100 happens on the turn (1 card left, equity = 19.6%), direct call EV is -10.9 chips: negative unless you win enough extra chips on the river when you hit. | Percentage, Line | [ ] | [ ] |  |
| 3.4.4-8 | S1 Expected Value (+EV): How Winning Players Keep Score: math box | EV = (Equity × Pot To Win) − ((1 − Equity) × Call) / Flop all-in call of 50 to win 150 with 9-out flush draw (35%) / +19.9 chips EV (a +EV call) \| On turn (19.6%): -10.9 chips direct EV (needs 55.6 extra river chips) | Percentage, Line | [ ] | [ ] |  |
| 3.4.4-9 | S2 Implied Odds & The 15-To-1 Set-Mining Rule: paragraph | Implied odds account for the future chips you expect to win on later streets when your draw lands. They are the reason calling a 3BB preflop raise with 5♠ 5♦ hoping to flop a set (called set-mining) can be profitable even though you only flop a set about 1 time in 8.5. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.4.4-10 | S2 Implied Odds & The 15-To-1 Set-Mining Rule: paragraph | Exact math: you flop a set (or better) with a pocket pair 11.8% of the time. Calling a 3BB raise into a 4.5BB pot (0.5 + 1 blinds + the 3BB raise) requires winning roughly 18BB in extra postflop chips, on average, each time you hit just to break even. Because you do not always win a big pot even when you hit, many players use a 15-to-1 rule of thumb (some prefer 20 to 1). | Sizing, Percentage, Line | [ ] | [ ] |  |
| 3.4.4-11 | S2 Implied Odds & The 15-To-1 Set-Mining Rule: bullet | The 15-to-1 Set-Mining Rule: Both you and the raiser should have stacks of at least 15 times the call size (e.g., 45BB+ deep to call a 3BB raise; 150BB+ deep to call a 10BB 3-bet). | Sizing, Line | [ ] | [ ] |  |
| 3.4.4-12 | Key takeaway | Expected value (EV) measures long-run average profit; a +EV call can still lose 65% of the time and make money over a large sample. | Percentage, Line | [ ] | [ ] |  |
| 3.4.4-13 | Key takeaway | A pocket pair flops a set only 11.8% of the time (about 1 in 8.5), so check the 15-to-1 stack rule before set-mining. | Percentage, Line | [ ] | [ ] |  |
| 3.4.4-14 | Myth / truth | Myth: If I called with a flush draw and missed the river, I made a bad call. Truth: Do not grade a decision by the river card. If your call was +EV given pot odds and implied odds, it was a winning decision even when you miss. | Line | [ ] | [ ] |  |
| 3.4.4-15 | Beginner trap | Set-mining a short-stacked opponent (only 25BB effective) against a 3BB raise: even when you flop a set, they do not have enough chips left to pay for the roughly 7.5 misses you have for every hit. | Sizing, Line | [ ] | [ ] |  |
| 3.4.4-16 | Pro tip | Before stretching direct pot odds with "implied odds," ask two questions: (1) Does my opponent have enough chips left? (2) Is my opponent actually the type who pays off big bets when my card hits? | Line | [ ] | [ ] |  |

#### Lesson 3.4.5: Compare Stacks With the Pot

- **Context and assumptions:** 100BB stacks, 2.5BB open, 9BB 3-bet, 24BB 4-bet, 1.5BB dead blinds; live example 188 into 27. SPR bands (under 4, 4-10, over 10) are common heuristics.
- **Math source:** SPR = effective stack / flop pot (`stackToPot`, `calledThreeBetPot`): SRP 97.5 / 5.5 = 17.7, 3-bet pot 91 / 19.5 = 4.7, 4-bet pot 76 / 49.5 = 1.5.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 3.4.5-1 | Summary | Divide the smaller remaining stack by the pot. A low ratio means there are fewer chips left to bet relative to what is already in the middle. | Line | [ ] | [ ] |  |
| 3.4.5-2 | Worked example | The pot is 20 chips and the shorter remaining stack is 60. The stack-to-pot ratio is three. A pot-sized bet would use one third of that stack. | Sizing, Line | [ ] | [ ] |  |
| 3.4.5-3 | S1 Computing SPR In One Second On The Flop: paragraph | SPR stands for stack-to-pot ratio. It is the smaller remaining stack (the effective stack from Lesson 1.3.4) divided by the pot when the flop arrives: SPR = Effective Stack ÷ Flop Pot. | Claim | [ ] | [ ] |  |
| 3.4.5-4 | S1 Computing SPR In One Second On The Flop: paragraph | Why does this one number shape every postflop street? Because the lower the SPR, the easier it is to get all the chips in by the river, which lowers the hand strength needed to commit your stack. | Claim | [ ] | [ ] |  |
| 3.4.5-5 | S1 Computing SPR In One Second On The Flop: bullet | Low SPR (under 4, e.g., 4-bet pots or short-stack 3-bet pots; 76BB into 49.5BB = SPR 1.5): top pair with a good kicker and overpairs (QQ, KK, AA) are usually happy to play for stacks. Speculative draws lose implied odds. | Range, Sizing, Line | [ ] | [ ] |  |
| 3.4.5-6 | S1 Computing SPR In One Second On The Flop: bullet | Medium SPR (4 to 10, e.g., 100BB 3-bet pots like 91BB into 19.5BB = SPR 4.7, or a live raised pot like 188 chips into 27 chips = SPR 7): strong top pairs and overpairs can still get all in on dry boards, but proceed carefully against big turn or river raises. | Sizing, Line | [ ] | [ ] |  |
| 3.4.5-7 | S1 Computing SPR In One Second On The Flop: bullet | High SPR (over 10, e.g., 100BB single-raised pot like 97.5BB into 5.5BB = SPR 17.7): one pair is rarely strong enough to play for 100BB or more. Deep stacks reward two pair or better: sets, straights, and nut flushes. | Sizing | [ ] | [ ] |  |
| 3.4.5-8 | S1 Computing SPR In One Second On The Flop: math box | SPR = Effective Remaining Stack ÷ Flop Pot Size / 100BB stacks: Single-Raised (97.5 / 5.5) \| 3-Bet Pot (91 / 19.5) \| 4-Bet Pot (76 / 49.5) / SRP = 17.7 (High) \| 3-Bet = 4.7 (Medium) \| 4-Bet = 1.5 (Low) | Sizing, Line | [ ] | [ ] |  |
| 3.4.5-9 | S2 Using SPR To Prevent Costly One-Pair Stack-Offs: paragraph | See how SPR clarifies confusing spots: you hold A♥ K♦ on a K♣ 8♠ 3♦ flop. In a 4-bet pot (SPR 1.5), getting all-in with top pair top kicker is almost always right; folding it there gives up too much. | Line | [ ] | [ ] |  |
| 3.4.5-10 | S2 Using SPR To Prevent Costly One-Pair Stack-Offs: paragraph | In a deep single-raised pot (SPR 17.7), if your opponent check-raises the turn and shoves 80BB on the river, your single pair of kings is usually behind a set or two pair. High SPR usually calls for two pair or better to commit your whole stack. | Sizing, Line | [ ] | [ ] |  |
| 3.4.5-11 | S2 Using SPR To Prevent Costly One-Pair Stack-Offs: bullet | Plan your SPR preflop: 3-betting QQ+ and AK lowers the SPR to a level where one big pair plays well. | Claim | [ ] | [ ] |  |
| 3.4.5-12 | S2 Using SPR To Prevent Costly One-Pair Stack-Offs: bullet | Suited connectors and small pairs prefer a high SPR (10+), so your well-hidden strong hands can win big pots. | Claim | [ ] | [ ] |  |
| 3.4.5-13 | S2 Using SPR To Prevent Costly One-Pair Stack-Offs: bullet | Calculate SPR with the effective (smaller) stack: extra chips above your opponent’s stack cannot be won or lost. | Claim | [ ] | [ ] |  |
| 3.4.5-14 | Key takeaway | SPR = Effective Remaining Stack ÷ Flop Pot Size. | Claim | [ ] | [ ] |  |
| 3.4.5-15 | Key takeaway | Low SPR (under 4): top pair and overpairs usually commit. Medium SPR (4-10): strong pairs bet for value but respect big raises. High SPR (over 10): one pair rarely commits; look for sets, two pair or better, and nut draws. | Line | [ ] | [ ] |  |
| 3.4.5-16 | Key takeaway | Hands like AA and KK like a low SPR (via 3-betting); hands like 66 and 87s like a high SPR (via deep stacks). | Range | [ ] | [ ] |  |
| 3.4.5-17 | Myth / truth | Myth: Pocket aces or top pair top kicker should always go all-in on the flop or turn regardless of stack depth. Truth: At SPR 1.5, yes: you are committed. At SPR 17.7+ (100BB-200BB deep in a single-raised pot), committing your stack with one pair against heavy turn and river aggression is one of the fastest ways to lose a buy-in. | Sizing | [ ] | [ ] |  |
| 3.4.5-18 | Beginner trap | Ignoring SPR in deep-stack cash games and putting 150BB into a 6BB single-raised pot with top pair and a weak kicker. | Sizing | [ ] | [ ] |  |
| 3.4.5-19 | Pro tip | Make checking SPR a habit the moment the flop lands: "Effective stack divided by pot: low, medium, or high?" | Claim | [ ] | [ ] |  |

## Phase 4: Postflop Mastery


### Course 4.1: Read the Flop


#### Lesson 4.1.1: What Did the Flop Give You?

- **Context and assumptions:** General postflop, heads-up unless stated. The four-bucket model is the course's own teaching device.
- **Math source:** Out counts as in 3.4.1.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.1.1-1 | Worked example | You hold ace-queen. On queen-seven-two, you have a pair of queens with an ace kicker, called top pair. On jack-ten-four, you have no pair, but a king would give you ace-king-queen-jack-ten, a straight. That one-card draw is called a gutshot. | Claim | [ ] | [ ] |  |
| 4.1.1-2 | S1 Name What You Have Right Now: paragraph | Phase 3 got you to the flop with sensible starting hands and taught you to count outs and work out the price of a call. From here on, shared cards are showing, and every decision starts with one plain question: what do my two cards make with this board? | Line | [ ] | [ ] |  |
| 4.1.1-3 | S1 Name What You Have Right Now: bullet | Top pair: one of your cards pairs the highest board card. Ace-queen on Q-7-2 is top pair with an ace kicker. | Claim | [ ] | [ ] |  |
| 4.1.1-4 | S1 Name What You Have Right Now: bullet | Overpair: a pocket pair higher than every board card, like jacks on 9-6-2. | Claim | [ ] | [ ] |  |
| 4.1.1-5 | S1 Name What You Have Right Now: bullet | Middle pair, bottom pair or an underpair: you pair a lower board card, or hold a pocket pair below the highest board card, like nines on K-7-2. | Claim | [ ] | [ ] |  |
| 4.1.1-6 | S1 Name What You Have Right Now: bullet | Very strong hands: two pair, a set, a straight, a flush or better. | Claim | [ ] | [ ] |  |
| 4.1.1-7 | S1 Name What You Have Right Now: bullet | Draws: four cards to a flush (a flush draw, 9 outs), four cards in a row open at both ends (an open-ended straight draw, 8 outs) or four cards needing one rank in the middle (a gutshot, 4 outs). | Line | [ ] | [ ] |  |
| 4.1.1-8 | S1 Name What You Have Right Now: bullet | Nothing: no pair and no real draw, often just high cards. Players call this air. | Line | [ ] | [ ] |  |
| 4.1.1-9 | S2 Sort Your Hand Into One of Four Buckets: paragraph | Once you can name your hand, sort it into a bucket. Each bucket has a simple job, so the bucket tells you roughly how big you want the pot to get. | Claim | [ ] | [ ] |  |
| 4.1.1-10 | S2 Sort Your Hand Into One of Four Buckets: paragraph | A bucket describes strength on this board, not in general. Top pair with an ace kicker on K♥ 7♦ 2♣ is a strong hand. The same top pair on J♠ 10♠ 9♥, where straights and flush draws are everywhere, is much more fragile. | Claim | [ ] | [ ] |  |
| 4.1.1-11 | S2 Sort Your Hand Into One of Four Buckets: bullet | Bucket 1, very strong (two pair, sets, straights, flushes and better): build the pot over several betting rounds. | Claim | [ ] | [ ] |  |
| 4.1.1-12 | S2 Sort Your Hand Into One of Four Buckets: bullet | Bucket 2, strong one pair (overpairs, top pair with a good kicker): bet for value, but slow down when an opponent makes a big raise. | Line | [ ] | [ ] |  |
| 4.1.1-13 | S2 Sort Your Hand Into One of Four Buckets: bullet | Bucket 3, medium (middle pair, weak top pair, underpairs): keep the pot small and try to reach showdown cheaply. | Claim | [ ] | [ ] |  |
| 4.1.1-14 | S2 Sort Your Hand Into One of Four Buckets: bullet | Bucket 4, draws and nothing: strong draws can bet (you will learn how in Course 4.4); weak hands usually check and give up to a bet. | Line | [ ] | [ ] |  |
| 4.1.1-15 | S3 Sort Again on Every New Card: paragraph | The bucket can change each time a card arrives. Hold Q♣ Q♦ on J♥ 8♠ 3♥ and you have an overpair, Bucket 2. If the turn is the 10♥, a third heart lets two-heart hands make a flush, and any nine now makes a straight. Your queens drop to Bucket 3. | Claim | [ ] | [ ] |  |
| 4.1.1-16 | S3 Sort Again on Every New Card: paragraph | The two classic mistakes are building a huge pot with a Bucket 3 hand, so only better hands stay in, and checking a Bucket 1 hand again and again, so weaker hands never pay you. | Claim | [ ] | [ ] |  |
| 4.1.1-17 | Key takeaway | Sort it into a bucket: very strong builds the pot, strong one pair bets for value, medium keeps the pot small, draws and nothing bet only for a clear reason. | Line | [ ] | [ ] |  |
| 4.1.1-18 | Beginner trap | Treating top pair with a weak kicker, like Q-5 on Q-J-8, as a very strong hand and putting your whole stack in. | Claim | [ ] | [ ] |  |
| 4.1.1-19 | Pro tip | Say your hand name and bucket silently on every flop, for example “second pair, Bucket 3, keep it small.” One sentence stops many expensive mistakes. | Claim | [ ] | [ ] |  |

#### Lesson 4.1.2: Read the Flop

- **Context and assumptions:** Board texture classification; heads-up single-raised pots.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.1.2-1 | Worked example | Compare K♠ 7♦ 2♣ with J♥ 10♥ 8♠. On the first flop nobody can hold a straight draw or a flush draw. On the second, two hearts allow flush draws, and the close ranks allow straights and straight draws, so many turn cards can change who is ahead. | Claim | [ ] | [ ] |  |
| 4.1.2-2 | S1 Dry Boards: Few Draws, Few Changes: paragraph | Board texture means how the flop cards fit together. Look at K♠ 7♦ 2♣. The three suits are all different, which players call a rainbow flop, so nobody has a flush draw. The ranks are far apart, so nobody has four cards toward a straight either. | Line | [ ] | [ ] |  |
| 4.1.2-3 | S1 Dry Boards: Few Draws, Few Changes: paragraph | A flop like this is called dry. Whoever is ahead now will usually still be ahead on the river, because few turn and river cards can change the order of hands. | Claim | [ ] | [ ] |  |
| 4.1.2-4 | S1 Dry Boards: Few Draws, Few Changes: bullet | Signs of a dry flop: three different suits, ranks with big gaps (K-7-2, A-8-3, Q-6-2), or a pair on the board (Q-Q-4). | Claim | [ ] | [ ] |  |
| 4.1.2-5 | S1 Dry Boards: Few Draws, Few Changes: bullet | On dry flops, players mostly have a pair or nothing. There are few draws for a bet to charge. | Line | [ ] | [ ] |  |
| 4.1.2-6 | S2 Wet Boards: Many Draws, Many Changes: paragraph | Now look at J♥ 10♥ 8♠. Two cards share a suit, which players call a two-tone flop, so anyone with two hearts has a flush draw. The ranks are close, so a player with Q-9 or 9-7 already has a straight, and hands like Q-K, 9-x or 7-x hold straight draws. | Line | [ ] | [ ] |  |
| 4.1.2-7 | S2 Wet Boards: Many Draws, Many Changes: paragraph | A flop like this is called wet. Any heart, and any queen, nine or seven, can change who is ahead on the turn. That means a hand that leads now can easily be passed later. | Claim | [ ] | [ ] |  |
| 4.1.2-8 | S2 Wet Boards: Many Draws, Many Changes: bullet | Signs of a wet flop: two or three cards of one suit, and ranks close together (J-10-8, 10-9-7, 9-8-6). | Claim | [ ] | [ ] |  |
| 4.1.2-9 | S2 Wet Boards: Many Draws, Many Changes: bullet | Course 4.2 shows how texture changes the size of your bets. | Line | [ ] | [ ] |  |
| 4.1.2-10 | Key takeaway | Dry flops (K-7-2 rainbow, A-8-3) have few draws, so the hand that leads now usually still leads later. | Claim | [ ] | [ ] |  |
| 4.1.2-11 | Key takeaway | Wet flops (J-10-8 two-tone, 9-8-6 two-tone) have many draws, so many turn cards can change who is ahead. | Claim | [ ] | [ ] |  |
| 4.1.2-12 | Key takeaway | Check suits and rank gaps on every flop to tell dry from wet. | Line | [ ] | [ ] |  |
| 4.1.2-13 | Myth / truth | Myth: A flop is just three random cards, so how it looks does not matter. Truth: The same hand can be strong on one flop and fragile on another. Top pair on K-7-2 rainbow rarely gets passed. Top pair on J-10-8 with two hearts can be passed by many turn cards. | Claim | [ ] | [ ] |  |

#### Lesson 4.1.3: Spot Paired and Single-Suit Boards

- **Context and assumptions:** Single-raised pots, preflop raiser versus caller. "Low paired flops suit the caller a little more" is a range-construction claim.
- **Math source:** Combinatorics only (two queens left on Q-Q-x).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.1.3-1 | S1 Paired Flops: paragraph | On a flop like Q♠ Q♦ 5♣, only two queens are left among the unseen cards, so it is hard for anyone to hold three queens. Most of the time both players have missed, and the player with a pocket pair or high cards often has the best hand. | Claim | [ ] | [ ] |  |
| 4.1.3-2 | S1 Paired Flops: paragraph | A pair on the board also makes full houses possible. A player holding 5-5 already has fives full of queens. When a player puts in a big raise on a paired board, take three of a kind or a full house seriously. | Line | [ ] | [ ] |  |
| 4.1.3-3 | S1 Paired Flops: bullet | High paired flops (Q-Q-5, K-K-4) are usually dry: few hands improved, and small bets often win the pot. | Line | [ ] | [ ] |  |
| 4.1.3-4 | S1 Paired Flops: bullet | Low paired flops (6-6-2, 4-4-2) suit the player who called before the flop a little more, because callers play more small cards. | Claim | [ ] | [ ] |  |
| 4.1.3-5 | S2 Monotone Flops: paragraph | A monotone flop has three cards of one suit, like J♠ 8♠ 4♠. Anyone holding two spades already has a flush. Anyone holding one spade has a flush draw that needs one more spade. | Claim | [ ] | [ ] |  |
| 4.1.3-6 | S2 Monotone Flops: paragraph | If you hold a strong pair with no spade, like K♥ K♦, you have no way to make a flush yourself, and every spade on the turn or river makes your hand weaker. Play these hands more carefully: smaller bets, more checks, and caution if someone raises. | Line | [ ] | [ ] |  |
| 4.1.3-7 | S3 Ace-High Flops: paragraph | On a flop like A♦ 9♣ 4♥, think about who is likely to hold an ace. The player who raised before the flop has many ace hands in their raising chart (A-K, A-Q, A-J, A-A). A player who just called often re-raised their best aces instead. | Claim | [ ] | [ ] |  |
| 4.1.3-8 | S3 Ace-High Flops: paragraph | An ace on the flop also changes your own hand. K♣ K♥ was an overpair before, but now any ace beats it. Treat it as a medium hand: keep the pot small rather than betting big three times. | Claim | [ ] | [ ] |  |
| 4.1.3-9 | Key takeaway | Paired flops are hard to hit, but a big raise there often means three of a kind or a full house. | Line | [ ] | [ ] |  |
| 4.1.3-10 | Key takeaway | Ace-high flops suit the preflop raiser, and they turn kings or queens into medium hands. | Claim | [ ] | [ ] |  |
| 4.1.3-11 | Myth / truth | Myth: On a monotone flop you must bet huge with an overpair to scare away flush draws. Truth: A huge bet folds out the worse hands you beat and keeps in the flushes that beat you. Smaller bets or checks lose less when you are behind. | Line | [ ] | [ ] |  |
| 4.1.3-12 | Beginner trap | Betting big on every street with pocket kings on an A-9-4 board because kings are a premium starting hand. After the ace arrives, mostly better hands will call. | Line | [ ] | [ ] |  |

#### Lesson 4.1.4: Who Can Have the Strongest Hand?

- **Context and assumptions:** Early-position tight raiser versus big blind caller; caller is assumed to 3-bet its strongest hands preflop (so its flatting range is capped).
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.1.4-1 | Worked example | An early-position player raises and the big blind calls. On A♠ K♦ 5♣, the raiser holds aces, kings and ace-king far more often. On 7♥ 6♣ 5♦, the big blind holds more straights and two pairs, because it calls with hands like 8-4 and 6-5 that a tight early raise folds. | Sizing, Line | [ ] | [ ] |  |
| 4.1.4-2 | S1 Whose Hands Like This Board Better?: paragraph | You almost never know an opponent’s exact two cards. Instead, think about the whole group of hands they could hold. Players call this group a range. In Phase 3 you saw ranges as starting-hand charts: the hands a player raises or calls with from each seat. | Line | [ ] | [ ] |  |
| 4.1.4-3 | S1 Whose Hands Like This Board Better?: paragraph | Suppose a player raises from early position with a tight chart and the big blind calls. The flop is A♠ K♦ 5♣. The raiser’s chart is full of A-A, K-K, A-K and A-Q. The big blind usually re-raises its very best hands before the flop, and calls with many hands like 8-7 suited and Q-9 that missed this flop completely. | Sizing, Line | [ ] | [ ] |  |
| 4.1.4-4 | S1 Whose Hands Like This Board Better?: paragraph | When one player’s range has more good hands on a board, that player has the range advantage. A player with the range advantage can bet small and often, because the opponent’s many weak hands struggle to continue. | Line | [ ] | [ ] |  |
| 4.1.4-5 | S2 Who Holds More of the Very Best Hands?: paragraph | A second question is who holds more of the very strongest hands: sets, two pairs, straights and flushes. That is called the nut advantage. The nuts means the best possible hand on the board. | Claim | [ ] | [ ] |  |
| 4.1.4-6 | S2 Who Holds More of the Very Best Hands?: paragraph | Change the flop to 7♥ 6♣ 5♦. The early raiser still has big pairs like A-A and K-K, and can have a set with 7-7 or 6-6. But the big blind calls with many more low connected hands: 9-8 and 8-4 make straights, and 7-6, 7-5 and 6-5 make two pair. On this flop the caller has the nut advantage. | Sizing, Line | [ ] | [ ] |  |
| 4.1.4-7 | S2 Who Holds More of the Very Best Hands?: bullet | When you hold more of the best hands, larger bets become possible, because your strongest hands want a big pot. | Line | [ ] | [ ] |  |
| 4.1.4-8 | S2 Who Holds More of the Very Best Hands?: bullet | When your opponent holds more of the best hands, check more often and avoid building a big pot with one pair. | Line | [ ] | [ ] |  |
| 4.1.4-9 | S2 Who Holds More of the Very Best Hands?: bullet | Rule of thumb: high, spread-out flops (A-K-5, K-Q-4) suit the preflop raiser; low, connected flops (8-7-5, 6-5-4) suit the big blind caller. | Sizing | [ ] | [ ] |  |
| 4.1.4-10 | Key takeaway | A range is the group of hands a player could hold. Think in ranges, not exact cards. | Claim | [ ] | [ ] |  |
| 4.1.4-11 | Key takeaway | Range advantage means more good hands overall. It allows small, frequent bets. | Line | [ ] | [ ] |  |
| 4.1.4-12 | Key takeaway | Nut advantage means more of the very best hands. High boards usually suit the raiser; low connected boards usually suit the caller. | Claim | [ ] | [ ] |  |
| 4.1.4-13 | Myth / truth | Myth: The player who raised before the flop has the advantage on every flop. Truth: On low connected flops like 8-7-5 or 6-5-4, the caller holds many straights and two pairs that a tight raiser folded before the flop. | Claim | [ ] | [ ] |  |
| 4.1.4-14 | Beginner trap | Firing big bets with A-K or Q-Q on 7-6-5 or 8-7-4 after raising from early position, straight into the caller’s straights and two pairs. | Line | [ ] | [ ] |  |
| 4.1.4-15 | Pro tip | Ask one question on every flop: “Who has more of the very strong hands here, the raiser or the caller?” If it is the caller, check more often. | Line | [ ] | [ ] |  |

#### Lesson 4.1.5: Think in Groups of Hands

- **Context and assumptions:** Button raise versus big blind call, A-K on K-9-4-2-7, one-third pot bets.
- **Math source:** 4-4 combos with one four on board = C(3,2) = 3.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.1.5-1 | Summary | You rarely know an opponent’s exact cards. Start with several plausible hands and narrow the group as they check, bet, call or raise. | Line | [ ] | [ ] |  |
| 4.1.5-2 | Worked example | A player raises before the flop and bets on king-seven-two. Consider strong kings, pairs and bluffs before deciding that they must hold ace-king. | Line | [ ] | [ ] |  |
| 4.1.5-3 | S1 Narrow the Range One Action at a Time: paragraph | Guessing one exact hand (“he has pocket jacks”) leads to bad decisions, because you stop noticing everything else they could hold. Instead, start with their range and remove hands as each action tells you more. Think of it as a funnel that gets narrower on every street. | Claim | [ ] | [ ] |  |
| 4.1.5-4 | S1 Narrow the Range One Action at a Time: paragraph | Follow one hand. You raise on the button with A♣ K♦ and the big blind calls. | Line | [ ] | [ ] |  |
| 4.1.5-5 | S1 Narrow the Range One Action at a Time: bullet | Before the flop: the big blind called instead of re-raising, so A-A, K-K and A-K are less likely. Many medium pairs, suited aces, high cards and suited connectors remain. | Claim | [ ] | [ ] |  |
| 4.1.5-6 | S1 Narrow the Range One Action at a Time: bullet | Flop K♠ 9♥ 4♦: they check, you bet a third of the pot, and they call. Hands that missed completely, like 7-6 or Q-3, usually fold. Kings, nines, fours, pocket pairs like 8-8, straight draws like Q-J, J-10 and Q-10, and a few sets remain. | Line | [ ] | [ ] |  |
| 4.1.5-7 | S1 Narrow the Range One Action at a Time: bullet | Turn 2♣: they check, you bet again, and they call. Many small pairs fold now. Their range leans toward kings, good nines, the straight draws and the rare set. | Line | [ ] | [ ] |  |
| 4.1.5-8 | S1 Narrow the Range One Action at a Time: bullet | River 7♣: no straight or flush arrived. Their range is mostly kings and nines you beat, a few sets that beat you, and missed straight draws. | Claim | [ ] | [ ] |  |
| 4.1.5-9 | S2 Use the Range to Decide: paragraph | Thinking in ranges stops “monster under the bed” folds. Yes, the big blind could hold 4-4, but there are only three ways to be dealt it here, since one four is on the board. Compare that with the many king and nine hands you beat. | Sizing, Line | [ ] | [ ] |  |
| 4.1.5-10 | S2 Use the Range to Decide: paragraph | It also stops wasted bluffs. If the range left by the river is mostly pairs that do not like to fold, a bluff will rarely work. | Line | [ ] | [ ] |  |
| 4.1.5-11 | S2 Use the Range to Decide: bullet | Remove what their actions make unlikely first: “They only called before the flop, so their very best hands are less likely.” | Claim | [ ] | [ ] |  |
| 4.1.5-12 | S2 Use the Range to Decide: bullet | Plan ahead: before you bet the flop, think about which turn cards you will bet again on and which ones will make you slow down. | Line | [ ] | [ ] |  |
| 4.1.5-13 | Key takeaway | Put opponents on a range that narrows after every action, not on one exact hand. | Claim | [ ] | [ ] |  |
| 4.1.5-14 | Myth / truth | Myth: Great players look into an opponent’s eyes and name their exact two cards. Truth: Strong players think in ranges and narrow them with each action. What looks like a perfect read is usually careful elimination. | Claim | [ ] | [ ] |  |
| 4.1.5-15 | Beginner trap | Deciding “he must have the set” and folding top pair with a top kicker against a range that holds far more weaker kings and missed draws. | Claim | [ ] | [ ] |  |
| 4.1.5-16 | Pro tip | When you review a hand, write the opponent’s river range in three parts: hands that beat me, hands I beat, missed draws. | Claim | [ ] | [ ] |  |

### Course 4.2: Betting After the Flop


#### Lesson 4.2.1: Give Your Bet a Purpose

- **Context and assumptions:** Heads-up. Protection example: 8-8 on 7-5-2 versus Q-J.
- **Math source:** Q-J 6 outs, two cards to come: 1 - (41/47 x 40/46) = 24.1% ("about one in four").

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.2.1-1 | Summary | Before betting, name a weaker hand that might call or a stronger hand that might fold. This helps you distinguish a value bet from a bluff. | Line | [ ] | [ ] |  |
| 4.2.1-2 | Worked example | You hold a strong pair and expect someone with a weaker pair to call. That is a value bet. A bluff instead needs a better hand to fold. | Line | [ ] | [ ] |  |
| 4.2.1-3 | S1 The Two Reasons to Bet: paragraph | Course 4.1 taught you to read your hand, the board and your opponent’s range. Now you start putting chips in. Before any bet, know why you are making it. There are only two main reasons. | Line | [ ] | [ ] |  |
| 4.2.1-4 | S1 The Two Reasons to Bet: bullet | A value bet: you expect a worse hand to call. If you win more than half the time when called, the bet earns chips. | Line | [ ] | [ ] |  |
| 4.2.1-5 | S1 The Two Reasons to Bet: bullet | A bluff: you expect a better hand to fold. It earns chips when the opponent folds often enough. | Line | [ ] | [ ] |  |
| 4.2.1-6 | S1 The Two Reasons to Bet: bullet | A small extra reason is protection. With 8-8 on 7-5-2, a bet can make Q-J fold. Q-J has 6 outs (three queens and three jacks), about one chance in four to pass you by the river, so it is better if it folds. Protection is a bonus, never the only reason to bet. | Line | [ ] | [ ] |  |
| 4.2.1-7 | S2 Test Every Bet Before You Make It: paragraph | Ask two questions: “If my opponent calls, which worse hands call?” and “If they fold, which better hands fold?” If you can answer neither, the bet has no purpose. | Line | [ ] | [ ] |  |
| 4.2.1-8 | S2 Test Every Bet Before You Make It: paragraph | Example: you hold J♠ 9♠ on K♦ 9♣ 4♥ 2♦ A♣ and your opponent checks the river. If you bet, hands worse than your pair of nines fold, and kings and aces call. Nothing worse calls and nothing better folds, so checking is better. Your nines can still win at showdown. | Line | [ ] | [ ] |  |
| 4.2.1-9 | S2 Test Every Bet Before You Make It: bullet | Worse hands will call: bet for value. | Line | [ ] | [ ] |  |
| 4.2.1-10 | S2 Test Every Bet Before You Make It: bullet | Better hands will fold often enough: a bluff can work. | Line | [ ] | [ ] |  |
| 4.2.1-11 | S2 Test Every Bet Before You Make It: bullet | Neither: check. “Betting to find out where I stand” costs chips, because only better hands keep playing. | Line | [ ] | [ ] |  |
| 4.2.1-12 | Key takeaway | Bet for value (a worse hand calls) or as a bluff (a better hand folds). | Line | [ ] | [ ] |  |
| 4.2.1-13 | Key takeaway | “Betting for information” loses chips: worse hands fold and better hands call or raise. | Line | [ ] | [ ] |  |
| 4.2.1-14 | Key takeaway | Before betting, name the worse hands that call or the better hands that fold. If you cannot, check. | Line | [ ] | [ ] |  |
| 4.2.1-15 | Myth / truth | Myth: Betting a medium pair to find out where you stand is careful poker. Truth: You learn little and pay for it. A check keeps the pot small and lets your pair win at showdown against hands you beat. | Line | [ ] | [ ] |  |
| 4.2.1-16 | Beginner trap | Betting the river with a medium hand that no worse hand will call and no better hand will fold, turning a showdown win into a loss. | Line | [ ] | [ ] |  |
| 4.2.1-17 | Pro tip | Before clicking Bet, say “value” or “bluff” to yourself. If neither word fits, click Check. | Line | [ ] | [ ] |  |

#### Lesson 4.2.2: Try a Small Flop Bet

- **Context and assumptions:** Button raiser versus big blind caller on dry high flops, heads-up.
- **Math source:** Caller price = call / pot after call = 10/50 = 20%; bluff break-even = bet / (pot + bet) = 10/40 = 25% (`requiredEquity`, `bluffBreakEven`). Half pot 33%, pot 50%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.2.2-1 | Summary | On some flops with few draws, a small bet can get called by weaker hands or make missed hands fold while risking fewer chips. | Line | [ ] | [ ] |  |
| 4.2.2-2 | Worked example | With 30 chips in the pot, a one-third-pot bet is 10. Ask which weaker hands might call and which missed hands might fold. | Sizing, Line | [ ] | [ ] |  |
| 4.2.2-3 | S1 Bets Are Measured Against the Pot: paragraph | Players describe bet sizes as a share of the pot. With 30 in the pot, a one-third-pot bet is 10, a half-pot bet is 15 and a pot-sized bet is 30. | Sizing, Line | [ ] | [ ] |  |
| 4.2.2-4 | S1 Bets Are Measured Against the Pot: paragraph | The size sets two prices. Your opponent’s price to call works the way Phase 3 taught: the call divided by the pot after the call. Your own price as a bluffer is your bet divided by the pot plus your bet. | Line | [ ] | [ ] |  |
| 4.2.2-5 | S1 Bets Are Measured Against the Pot: bullet | Bet 10 into 30: your opponent calls 10 to play for a final pot of 50, so they need to win 20% of the time. | Percentage, Line | [ ] | [ ] |  |
| 4.2.2-6 | S1 Bets Are Measured Against the Pot: bullet | The same bet as a bluff risks 10 to win the 30 already there, so it profits if they fold more than 10 out of 40, which is 25% of the time. | Percentage, Line | [ ] | [ ] |  |
| 4.2.2-7 | S1 Bets Are Measured Against the Pot: math box | Caller’s price = call ÷ pot after the call \| Bluff needs folds = bet ÷ (pot + bet) / Pot 30, bet 10 / Caller needs to win 20% \| Bluff needs 25% folds | Percentage, Line | [ ] | [ ] |  |
| 4.2.2-8 | S2 Why Small Bets Fit Dry, High Flops: paragraph | Suppose you raised on the button, the big blind called, and the flop is K♥ 8♣ 3♦. It is dry, and from Lesson 4.1.4 you know the raiser has more strong kings and big pairs here. | Sizing | [ ] | [ ] |  |
| 4.2.2-9 | S2 Why Small Bets Fit Dry, High Flops: paragraph | A bet by the preflop raiser on the flop is called a continuation bet, or c-bet. Course 4.3 covers when to make one. Here, a small one does two jobs at once. | Line | [ ] | [ ] |  |
| 4.2.2-10 | S2 Why Small Bets Fit Dry, High Flops: bullet | It makes hands that missed completely fold almost as often as a big bet would, while risking less. | Line | [ ] | [ ] |  |
| 4.2.2-11 | S2 Why Small Bets Fit Dry, High Flops: bullet | When you hold a strong king, it keeps weaker pairs like 8-x or 6-6 calling, where a big bet might make them fold. | Line | [ ] | [ ] |  |
| 4.2.2-12 | S2 Why Small Bets Fit Dry, High Flops: bullet | Use the same small size with your strong hands and your bluffs, so your bet size does not tell opponents which one you have. | Line | [ ] | [ ] |  |
| 4.2.2-13 | Key takeaway | Measure bets as a share of the pot: one-third, half, two-thirds or the whole pot. | Sizing, Line | [ ] | [ ] |  |
| 4.2.2-14 | Key takeaway | A one-third-pot bluff needs folds 25% of the time; a caller needs to win 20% of the time. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.2.2-15 | Key takeaway | On dry, high flops that suit your range, a small bet often wins the pot and keeps weaker pairs paying. | Line | [ ] | [ ] |  |
| 4.2.2-16 | Myth / truth | Myth: A small bet looks weak and invites opponents to raise you. Truth: If you bet the same small size with your strong hands, players who raise it will often run into those strong hands. | Line | [ ] | [ ] |  |
| 4.2.2-17 | Beginner trap | Betting small when you miss and big when you hit, which lets observant opponents read your hand from the size. | Claim | [ ] | [ ] |  |
| 4.2.2-18 | Pro tip | Do the bluff math once at the table: bet ÷ (pot + bet). One-third pot needs 25% folds, half pot 33%, a full pot 50%. | Sizing, Percentage, Line | [ ] | [ ] |  |

#### Lesson 4.2.3: When a Larger Bet Makes Sense

- **Context and assumptions:** Wet flops, heads-up, bet sizes one-third versus three-quarters pot.
- **Math source:** 3/4 pot price = 0.75 / (1 + 1.5) = 30%; flush draw next card = 9/47 = 19.1%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.2.3-1 | Summary | On connected boards, strong hands may want a bigger bet. Think about which weaker hands and draws can still call at that price. | Line | [ ] | [ ] |  |
| 4.2.3-2 | Worked example | You hold a set on a board with two diamonds. A larger bet can still get called by a pair or a draw. Pick a size those hands can continue against. | Line | [ ] | [ ] |  |
| 4.2.3-3 | S1 Make Draws Pay More on Wet Flops: paragraph | On a wet flop like Q♦ 9♦ 7♣, many hands your opponent calls with are draws. A tiny bet gives every draw a cheap price to see the next card. A larger bet makes the same draw pay more. | Line | [ ] | [ ] |  |
| 4.2.3-4 | S1 Make Draws Pay More on Wet Flops: paragraph | Compare the prices. Facing a one-third-pot bet, a caller needs to win 20% of the time. Facing a three-quarter-pot bet, they need 30%. A flush draw on the flop hits on the very next card only about 19.1% of the time. The small bet prices that draw close to fair; the bigger bet charges it well above what one card is worth. Draws can still win more chips later when they hit, so larger bets do not make every call wrong, but they do make draws pay. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.2.3-5 | S1 Make Draws Pay More on Wet Flops: math box | Caller’s price = call ÷ pot after the call / One-third-pot bet vs three-quarter-pot bet, against a flush draw with one card to come / One-third pot: caller needs 20% \| Three-quarter pot: caller needs 30% \| Flush draw hits the next card about 19.1% | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.2.3-6 | S2 Bet Less Often, but Bigger: paragraph | On wet flops your opponent connects more often, so bet fewer hands. When you do bet, use a size around two-thirds to three-quarters of the pot. | Sizing, Line | [ ] | [ ] |  |
| 4.2.3-7 | S2 Bet Less Often, but Bigger: paragraph | The hands that bet end up being strong hands and strong draws, while medium hands check. If your opponent calls a large flop bet, you know they likely have a real pair or a real draw, which makes the turn easier to plan. | Line | [ ] | [ ] |  |
| 4.2.3-8 | S2 Bet Less Often, but Bigger: bullet | Bet bigger for value: overpairs, top pair with a good kicker, two pair, sets and straights. | Line | [ ] | [ ] |  |
| 4.2.3-9 | S2 Bet Less Often, but Bigger: bullet | Bet bigger with strong draws: flush draws and open-ended straight draws (Course 4.4 explains this “semi-bluff”). | Line | [ ] | [ ] |  |
| 4.2.3-10 | S2 Bet Less Often, but Bigger: bullet | Check: weak middle pairs, small pocket pairs and hands with no pair and no draw. | Line | [ ] | [ ] |  |
| 4.2.3-11 | Key takeaway | On wet, connected flops, bet less often and bigger, around two-thirds to three-quarters of the pot. | Sizing, Line | [ ] | [ ] |  |
| 4.2.3-12 | Key takeaway | Bigger bets charge draws more: 30% to call a three-quarter-pot bet versus 20% against one-third pot. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.2.3-13 | Myth / truth | Myth: Betting big on wet boards is risky because you might get raised. Truth: Betting tiny on wet boards is riskier: it gives every draw a cheap look at the next card and invites cheap raises. | Line | [ ] | [ ] |  |
| 4.2.3-14 | Beginner trap | Betting three-quarters of the pot with nothing at all, like A♠ 3♣ on J♥ 10♥ 8♠, where your opponent connects often and rarely folds. | Sizing, Line | [ ] | [ ] |  |

#### Lesson 4.2.4: Check Behind

- **Context and assumptions:** In position, checked to, medium hands (Bucket 3).
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.2.4-1 | Summary | When everyone checks to you and you act last, you can check to end the round. This can be useful when your hand might win without a bigger pot. | Line | [ ] | [ ] |  |
| 4.2.4-2 | Worked example | You have a middle pair and the other player checks to you. Checking behind lets you see the turn without making a bigger pot. | Line | [ ] | [ ] |  |
| 4.2.4-3 | S1 What Checking Behind Gains: paragraph | When you act last and everyone checks to you, checking ends the betting round. Players call this checking behind or checking back. It is not giving up. With a medium hand from Bucket 3, it often beats betting. | Line | [ ] | [ ] |  |
| 4.2.4-4 | S1 What Checking Behind Gains: paragraph | Example: you hold A♥ 10♦ on K♠ 10♣ 5♦, second pair, and your opponent checks. | Line | [ ] | [ ] |  |
| 4.2.4-5 | S1 What Checking Behind Gains: bullet | It keeps the pot small. Medium hands rarely want three rounds of betting. | Claim | [ ] | [ ] |  |
| 4.2.4-6 | S1 What Checking Behind Gains: bullet | It keeps bluffs in. After you check, some opponents bet the turn or river with nothing, and your pair can call and win. | Line | [ ] | [ ] |  |
| 4.2.4-7 | S1 What Checking Behind Gains: bullet | It avoids a check-raise. If you bet and get raised, you may have to fold a hand that was ahead. | Line | [ ] | [ ] |  |
| 4.2.4-8 | S2 Do Not Only Check Your Worst Hands: paragraph | If you only ever check behind with nothing, observant opponents learn that your check means weakness, and they bet the turn every time to take the pot. A bet on the turn by the player who checked the flop is often called a probe bet. | Line | [ ] | [ ] |  |
| 4.2.4-9 | S2 Do Not Only Check Your Worst Hands: paragraph | Checking some medium hands, like second pair, weak top pair or J-J on Q-8-3, means your checks are not always weak, so those turn bets can run into a hand that calls. | Line | [ ] | [ ] |  |
| 4.2.4-10 | S2 Do Not Only Check Your Worst Hands: bullet | Good hands to check behind: second pair, weak top pair, pocket pairs below the top card, and ace-high that may still win. | Line | [ ] | [ ] |  |
| 4.2.4-11 | S2 Do Not Only Check Your Worst Hands: bullet | After checking the flop, you can often call a modest turn bet, or bet yourself if your opponent checks the turn again. | Line | [ ] | [ ] |  |
| 4.2.4-12 | Key takeaway | Acting last, checking behind with a medium hand keeps the pot small, lets opponents bluff and avoids check-raises. | Line | [ ] | [ ] |  |
| 4.2.4-13 | Key takeaway | Check some medium hands, not only your worst ones, so your checks are not an easy target. | Line | [ ] | [ ] |  |
| 4.2.4-14 | Key takeaway | If your opponent checks again on the turn, you can bet then with the new card in view. | Line | [ ] | [ ] |  |
| 4.2.4-15 | Myth / truth | Myth: Checking behind on the flop means you gave up the pot. Truth: You still hold your cards and often win the pot later, at showdown or by calling a bluff. | Line | [ ] | [ ] |  |
| 4.2.4-16 | Beginner trap | Betting second pair on the flop, getting check-raised, and folding the best hand. Checking behind would have avoided that. | Line | [ ] | [ ] |  |
| 4.2.4-17 | Pro tip | Before betting a medium pair in position, ask: “Will worse hands call me on three streets?” If not, checking behind is often cleaner. | Line | [ ] | [ ] |  |

#### Lesson 4.2.5: Play Against Several Opponents

- **Context and assumptions:** Multiway pot (three opponents), preflop raiser missed.
- **Math source:** Independent folds: 0.5^3 = 12.5% (simplifying assumption that folds are independent).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.2.5-1 | Summary | More players means more chances someone connected with the board. A bluff must get past every remaining player to win immediately. | Line | [ ] | [ ] |  |
| 4.2.5-2 | Worked example | You missed the flop against three opponents. Even if one would fold to a bet, two others might call. Checking deserves a look. | Line | [ ] | [ ] |  |
| 4.2.5-3 | S1 One Bet, Three Decisions: paragraph | You raised before the flop with ace-queen. Three opponents called. The flop comes ten-eight-five in three suits. Your ace and queen have not paired. | Claim | [ ] | [ ] |  |
| 4.2.5-4 | S1 One Bet, Three Decisions: paragraph | One opponent might fold seven-four. Another might call with a ten. A third might hold nine-seven, which needs a six or a jack for a straight, and want to see the turn. The first fold alone cannot win the pot for you. | Line | [ ] | [ ] |  |
| 4.2.5-5 | S2 Why Bluffs Fail More Often: paragraph | Each extra opponent is another chance that someone connected with the board. If each of three players would fold half the time on their own, all three fold together only about one time in eight (half of a half of a half, 12.5%). | Percentage, Line | [ ] | [ ] |  |
| 4.2.5-6 | S2 Why Bluffs Fail More Often: paragraph | So against several opponents, bet mostly for value with strong hands, and check more of your misses. If nobody has bet, you may check. A player behind you can still bet. If everyone checks, the turn is dealt with no more chips added. | Line | [ ] | [ ] |  |
| 4.2.5-7 | S2 Why Bluffs Fail More Often: bullet | Count the players still holding cards before you bet. | Line | [ ] | [ ] |  |
| 4.2.5-8 | S2 Why Bluffs Fail More Often: bullet | With a strong hand, ask which of them could call with a worse hand. | Line | [ ] | [ ] |  |
| 4.2.5-9 | S2 Why Bluffs Fail More Often: bullet | If someone raises, include that new action before deciding what to do next. | Line | [ ] | [ ] |  |
| 4.2.5-10 | Key takeaway | A bet wins immediately only when everyone else folds. | Line | [ ] | [ ] |  |
| 4.2.5-11 | Key takeaway | Against several opponents, bluff less and bet mostly with strong hands. | Line | [ ] | [ ] |  |
| 4.2.5-12 | Key takeaway | Checking gives the next player a decision unless you act last. | Claim | [ ] | [ ] |  |
| 4.2.5-13 | Myth / truth | Myth: Raising before the flop obliges me to bet when I miss. Truth: Each betting round starts a new decision. You can check when nobody has bet. | Line | [ ] | [ ] |  |
| 4.2.5-14 | Beginner trap | Counting the first fold as a successful bluff while two opponents still have cards. | Line | [ ] | [ ] |  |
| 4.2.5-15 | Pro tip | Before betting, count the hands that are still live. | Claim | [ ] | [ ] |  |

### Course 4.3: When to Bet, Check or Fold


#### Lesson 4.3.1: Decide Whether to Bet Again

- **Context and assumptions:** Heads-up c-bet decisions; in position versus out of position.
- **Math source:** Unpaired hand misses the flop (no pair or better) about 67.6% of the time ("about two times in three").

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.3.1-1 | Summary | After raising before the flop, look at the shared cards and your opponent before betting again. Checking is a legal option when no one has bet. | Line | [ ] | [ ] |  |
| 4.3.1-2 | Worked example | You raised with ace-queen and missed a low connected flop. Before betting again, ask which hands your opponent called with before the flop. | Claim | [ ] | [ ] |  |
| 4.3.1-3 | S1 Why the Preflop Raiser Often Bets Again: paragraph | Course 4.2 gave every bet a job. Now put those tools to work on the most common flop decision. You raised before the flop, one player called, and they check to you. A bet now is a continuation bet, or c-bet. | Line | [ ] | [ ] |  |
| 4.3.1-4 | S1 Why the Preflop Raiser Often Bets Again: paragraph | Two facts make c-bets useful. First, two unpaired cards miss the flop, with no pair or better, about two times in three. Second, your preflop raise already told a story of strong cards, so a bet on a flop that fits your range is believable. | Percentage, Line | [ ] | [ ] |  |
| 4.3.1-5 | S1 Why the Preflop Raiser Often Bets Again: bullet | Acting last (in position): you choose between betting and taking a free turn card, and you act last on later streets too. | Claim | [ ] | [ ] |  |
| 4.3.1-6 | S1 Why the Preflop Raiser Often Bets Again: bullet | Acting first (out of position): be more selective. If you bet and get called, your opponent still acts after you on every later street. | Line | [ ] | [ ] |  |
| 4.3.1-7 | S1 Why the Preflop Raiser Often Bets Again: bullet | Checking is always allowed when nobody has bet. A preflop raise never forces you to bet again. | Line | [ ] | [ ] |  |
| 4.3.1-8 | S2 Three Questions Before Every C-Bet: paragraph | Run three quick checks, each from an earlier lesson. | Line | [ ] | [ ] |  |
| 4.3.1-9 | S2 Three Questions Before Every C-Bet: bullet | Whose range does this board suit (Lesson 4.1.4)? A-K-4 suits the raiser; 8-7-5 suits the big blind. | Sizing | [ ] | [ ] |  |
| 4.3.1-10 | S2 Three Questions Before Every C-Bet: bullet | How many opponents are left (Lesson 4.2.5)? Against two or more, bet mostly strong hands. | Line | [ ] | [ ] |  |
| 4.3.1-11 | S2 Three Questions Before Every C-Bet: bullet | What is the bet’s job (Lesson 4.2.1)? Value, a bluff that can make better hands fold, or a strong draw. If none fits, check. | Line | [ ] | [ ] |  |
| 4.3.1-12 | Key takeaway | A c-bet is a flop bet by the preflop raiser. Unpaired hands miss the flop about two times in three, so c-bets often win. | Percentage, Line | [ ] | [ ] |  |
| 4.3.1-13 | Key takeaway | C-bet more freely when you act last and on flops that suit your range; be more selective when you act first. | Line | [ ] | [ ] |  |
| 4.3.1-14 | Key takeaway | Never c-bet every flop. Check when the board suits your opponent or several players remain. | Line | [ ] | [ ] |  |
| 4.3.1-15 | Myth / truth | Myth: If you raised before the flop, you must always bet the flop so you do not look weak. Truth: Betting every flop loses chips on boards like 8-7-5 and in pots with several players. Checking there is part of winning play. | Line | [ ] | [ ] |  |
| 4.3.1-16 | Beginner trap | Betting big with missed overcards, acting first, on a 9-8-6 two-tone flop, then facing a raise you must fold to. | Line | [ ] | [ ] |  |
| 4.3.1-17 | Pro tip | Think of the c-bet as chapter two of the story your preflop raise started. If the flop does not fit that story, check. | Line | [ ] | [ ] |  |

#### Lesson 4.3.2: Build a Pot With a Strong Hand

- **Context and assumptions:** Value betting very strong hands; pot geometry example in big blinds.
- **Math source:** Pot 6 -> bet 4 -> 14 -> bet 10 -> 34 -> bet 25 -> 84 (each 67%-74% of pot); checking flop: 6 -> 4 -> 14 -> 10 -> 34.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.3.2-1 | Summary | When weaker hands can call, betting gives them a price to continue. Recheck the board before you bet the next round. | Line | [ ] | [ ] |  |
| 4.3.2-2 | Worked example | You flop three of a kind against a player who often calls with a pair. Betting now can collect chips while their pair still looks good to them. | Line | [ ] | [ ] |  |
| 4.3.2-3 | S1 Bet Your Strong Hands Early: paragraph | When beginners flop a set, like 7♠ 7♥ on K♦ 7♣ 4♠, they often check to avoid scaring anyone away. Checking a strong hand to lure opponents in is called slow-playing, and it is usually a mistake. | Line | [ ] | [ ] |  |
| 4.3.2-4 | S1 Bet Your Strong Hands Early: paragraph | Pots grow quickly when each bet is a share of a bigger pot. Start with 6 big blinds in the pot. Bet 4 on the flop, 10 on the turn and 25 on the river, each about two-thirds to three-quarters of the pot. If you are called each time, the pot ends at 84. Check the flop and make the same-sized bets on the turn (4) and river (10), and it ends at only 34. | Sizing, Line | [ ] | [ ] |  |
| 4.3.2-5 | S1 Bet Your Strong Hands Early: bullet | Opponents call flop bets with top pair, middle pair and draws. Each call adds to the pot you expect to win. | Line | [ ] | [ ] |  |
| 4.3.2-6 | S1 Bet Your Strong Hands Early: bullet | Many hands that would call a bet, like K-Q or K-J here, will call anyway. Checking just lets them pay less. | Line | [ ] | [ ] |  |
| 4.3.2-7 | S2 The Rare Time to Slow-Play: paragraph | Slow-playing can work on very dry boards where your own cards make it hard for the opponent to have anything worth calling with. For example, with K♠ K♥ on K♦ 7♣ 2♠ you hold two of the kings, so your opponent rarely has a king. Against a player who likes to bluff when checked to, a check can win more. | Line | [ ] | [ ] |  |
| 4.3.2-8 | S2 The Rare Time to Slow-Play: paragraph | On boards with flush or straight draws, against players who call a lot, and in pots with several players, bet your strong hands. | Line | [ ] | [ ] |  |
| 4.3.2-9 | Key takeaway | Bet your Bucket 1 hands on flop, turn and river so the pot grows while weaker hands call. | Line | [ ] | [ ] |  |
| 4.3.2-10 | Key takeaway | Checking the flop can leave the final pot less than half as big and gives draws a free card. | Claim | [ ] | [ ] |  |
| 4.3.2-11 | Key takeaway | Slow-play only on very dry boards where your cards block your opponent’s calling hands. | Line | [ ] | [ ] |  |
| 4.3.2-12 | Myth / truth | Myth: Trapping with sets and flushes is how good players win big pots. Truth: Big pots are built one bet at a time. Betting strong hands early collects from top pairs, overpairs and draws. | Line | [ ] | [ ] |  |
| 4.3.2-13 | Beginner trap | Checking a set on J♥ 9♥ 6♣ to be sneaky, then watching the 8♥ turn complete straights and flushes for free. | Claim | [ ] | [ ] |  |
| 4.3.2-14 | Pro tip | Think backwards from the river: “How big must the pot be by then for my river bet to win a lot?” Then start betting on the flop. | Line | [ ] | [ ] |  |

#### Lesson 4.3.3: Find a Small River Value Bet

- **Context and assumptions:** River, heads-up, opponent checks; assumes a population that rarely bluff-raises the river.
- **Math source:** Value condition: beat more than 50% of the calling range. Sizing one-third to one-half pot.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.3.3-1 | Summary | With no cards left to come, think about the weaker hands that could call. A close value bet depends on what your opponent will pay with. | Line | [ ] | [ ] |  |
| 4.3.3-2 | Worked example | You hold top pair on the river. Picture the weaker pairs that would call a small bet, then compare them with the better hands that would call too. | Line | [ ] | [ ] |  |
| 4.3.3-3 | S1 What a Thin Value Bet Is: paragraph | Lesson 4.2.1 said a value bet wants a worse hand to call. On the river no more cards come, so the test is simple: of the hands that would call your bet, do you beat more than half? If yes, the bet earns chips even though you will sometimes lose to a better hand. A close value bet like this is called a thin value bet. | Line | [ ] | [ ] |  |
| 4.3.3-4 | S1 What a Thin Value Bet Is: paragraph | Example: you hold A♠ J♦ on J♣ 8♠ 4♦ 2♥ 6♣. Your opponent checks the river. Weaker jacks (K-J, Q-J, J-10), eights and pocket pairs like 9-9 or 10-10 may call. Better hands such as two pair, a set, or the rare 7-5 straight exist, but there are fewer of them. | Line | [ ] | [ ] |  |
| 4.3.3-5 | S1 What a Thin Value Bet Is: bullet | You do not need to be sure you are ahead. You need to beat most of the hands that call. | Line | [ ] | [ ] |  |
| 4.3.3-6 | S1 What a Thin Value Bet Is: bullet | Use a smaller size, around one-third to one-half of the pot. Weaker pairs call small bets that they would fold to a pot-sized bet. | Sizing, Line | [ ] | [ ] |  |
| 4.3.3-7 | S2 Bet, Then Fold If Raised: paragraph | Many beginners skip thin value bets because they fear a raise. But you can bet and then fold if a cautious opponent suddenly raises. This is called a bet-fold. | Line | [ ] | [ ] |  |
| 4.3.3-8 | S2 Bet, Then Fold If Raised: paragraph | Many players rarely raise the river as a bluff. So a small river bet collects from their worse pairs, and when they do raise, you can usually let the hand go (Lesson 4.3.5 covers that decision). | Line | [ ] | [ ] |  |
| 4.3.3-9 | S2 Bet, Then Fold If Raised: bullet | Best targets: players who call down with any pair. | Line | [ ] | [ ] |  |
| 4.3.3-10 | S2 Bet, Then Fold If Raised: bullet | Skip thin value against very aggressive players who raise rivers as bluffs, and on rivers that complete four-card straights or flushes, where worse pairs will not call. | Line | [ ] | [ ] |  |
| 4.3.3-11 | Key takeaway | Bet the river for thin value when your hand beats more than half of the hands that will call. | Line | [ ] | [ ] |  |
| 4.3.3-12 | Key takeaway | Use a modest size, about one-third to one-half of the pot, so weaker pairs can still call. | Line | [ ] | [ ] |  |
| 4.3.3-13 | Key takeaway | Bet-fold: make the small value bet and fold if a cautious opponent raises. | Line | [ ] | [ ] |  |
| 4.3.3-14 | Myth / truth | Myth: If your river value bet gets called by a better hand, betting was a mistake. Truth: A bet that wins two times out of three when called still earns chips. Losing sometimes is part of a good value bet. | Line | [ ] | [ ] |  |
| 4.3.3-15 | Beginner trap | Checking back top pair with a good kicker on a quiet river “just to see a showdown,” and missing chips a weaker pair would have paid. | Claim | [ ] | [ ] |  |
| 4.3.3-16 | Pro tip | When checked to on a quiet river, ask: “Would a worse pair call a bet of a third or half the pot?” If yes, bet, and be ready to fold to a raise. | Line | [ ] | [ ] |  |

#### Lesson 4.3.4: Keep a Medium Hand Manageable

- **Context and assumptions:** Medium hands, pot control by skipping one street, in position preferred.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.3.4-1 | Summary | With a hand that can win at showdown, checking can keep the pot small. Reassess if your opponent bets or the board changes. | Line | [ ] | [ ] |  |
| 4.3.4-2 | Worked example | You have second pair and act last on the turn. A check lets you see the river for the current pot, provided no one else remains to act. | Line | [ ] | [ ] |  |
| 4.3.4-3 | S1 Match the Pot to Your Hand: paragraph | Lesson 4.3.2 showed how fast pots grow when you bet every street. That is great with a very strong hand and dangerous with a medium one. If a Bucket 3 hand, like Q-J on Q-9-4 or 9-9 on J-7-2, bets three times, by the river mostly better hands are still calling. | Line | [ ] | [ ] |  |
| 4.3.4-4 | S1 Match the Pot to Your Hand: paragraph | Keeping the pot small on purpose is called pot control. The usual way is to skip one betting round, often by checking behind on the flop or the turn when you act last, so a medium hand plays a two-bet pot instead of a three-bet pot. | Line | [ ] | [ ] |  |
| 4.3.4-5 | S1 Match the Pot to Your Hand: bullet | Bet the flop, check the turn, then bet or call the river: good when you want to charge draws on the flop but avoid a big pot later. | Line | [ ] | [ ] |  |
| 4.3.4-6 | S1 Match the Pot to Your Hand: bullet | Check the flop, then call or bet later: good on dry boards with second pair or a pocket pair, like 10-10 on K-7-2. | Line | [ ] | [ ] |  |
| 4.3.4-7 | S1 Match the Pot to Your Hand: bullet | Acting first: check and call a modest bet instead of betting or raising, so the pot stays small and your opponent’s bluffs stay in. | Line | [ ] | [ ] |  |
| 4.3.4-8 | S2 Why Acting Last Helps: paragraph | When you act last and your opponent checks, your own check ends the round. You decide whether the pot grows. When you act first, you cannot stop your opponent from betting, which is one reason Phase 3 suggested playing fewer hands from early seats. | Line | [ ] | [ ] |  |
| 4.3.4-9 | S2 Why Acting Last Helps: paragraph | Pot control is not passive. You keep the pot medium so you can comfortably call a river bluff or make a thin value bet on a safe river (Lesson 4.3.3). | Line | [ ] | [ ] |  |
| 4.3.4-10 | Key takeaway | Pot control means keeping the pot small with a medium hand, usually by skipping one betting round. | Claim | [ ] | [ ] |  |
| 4.3.4-11 | Key takeaway | Acting last makes pot control easy: your check ends the round. | Line | [ ] | [ ] |  |
| 4.3.4-12 | Key takeaway | Checking back the turn with a medium top pair avoids a check-raise and keeps weaker pairs around for the river. | Line | [ ] | [ ] |  |
| 4.3.4-13 | Myth / truth | Myth: If you bet the flop with top pair and a weak kicker, you must keep betting the turn. Truth: Betting every street with a weak top pair mostly gets called by better top pairs and two pairs. Checking the turn keeps the pot manageable. | Line | [ ] | [ ] |  |
| 4.3.4-14 | Beginner trap | Betting three times with Q-10 on Q-8-4-2-7 against a careful player who keeps calling with K-Q, A-Q and sets. | Claim | [ ] | [ ] |  |
| 4.3.4-15 | Pro tip | Before betting the turn with one pair, ask: “Would I be happy if they raise right now?” If not, check behind. | Line | [ ] | [ ] |  |

#### Lesson 4.3.5: Reconsider After a Big Raise

- **Context and assumptions:** Turn check-raise or river raise from a "careful" or "cautious" everyday opponent. Population read credited to Andrew Seidman ("Baluga Theorem").
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.3.5-1 | Summary | A raise changes the price and what your opponent might hold. A strong-looking pair can still be a reasonable fold. | Line | [ ] | [ ] |  |
| 4.3.5-2 | Worked example | You have one pair. A player who has only called suddenly raises a large turn bet. Reassess the hand before matching the raise. | Line | [ ] | [ ] |  |
| 4.3.5-3 | S1 A Turn Raise Is a Loud Signal: paragraph | Poker coach Andrew Seidman popularized a rule often called the Baluga Theorem: when an opponent raises you on the turn, think hard about whether one pair is still good. | Line | [ ] | [ ] |  |
| 4.3.5-4 | S1 A Turn Raise Is a Loud Signal: paragraph | The reason is how most everyday players behave. Many of them bluff on the flop, but far fewer bluff-raise the turn or river, where the bets are bigger. When a player who has only been calling suddenly raises the turn, their range is usually two pair, a set, a straight or a flush. | Line | [ ] | [ ] |  |
| 4.3.5-5 | S1 A Turn Raise Is a Loud Signal: bullet | Example: you hold A♥ K♠ on K♦ 9♣ 6♠ and bet; a careful opponent calls. On the 4♦ turn you bet again and they check-raise. Hands like K-9, 6-4, 9-9 or 6-6 beat you, and against them your top pair has only a handful of outs. | Line | [ ] | [ ] |  |
| 4.3.5-6 | S1 A Turn Raise Is a Loud Signal: bullet | Calling one pair against a turn or river raise makes more sense when the stacks left are small compared with the pot, when this opponent has shown big bluffs before, or when you also hold a strong draw. | Line | [ ] | [ ] |  |
| 4.3.5-7 | S2 Three Questions Before You Call: paragraph | A chip you save is worth the same as a chip you win. Folding a strong-looking pair is not fear: it is reading what the raise means. | Line | [ ] | [ ] |  |
| 4.3.5-8 | S2 Three Questions Before You Call: bullet | Does this player ever raise big as a bluff? | Line | [ ] | [ ] |  |
| 4.3.5-9 | S2 Three Questions Before You Call: bullet | Which draws or missed hands could they be bluffing with on this board? | Claim | [ ] | [ ] |  |
| 4.3.5-10 | S2 Three Questions Before You Call: bullet | Does my hand beat any of the hands they would raise for value? | Line | [ ] | [ ] |  |
| 4.3.5-11 | S2 Three Questions Before You Call: bullet | If the player is cautious and you beat none of their value hands, fold. | Line | [ ] | [ ] |  |
| 4.3.5-12 | Key takeaway | Facing a turn or river raise, reassess one pair; against cautious players it is often a fold. | Line | [ ] | [ ] |  |
| 4.3.5-13 | Key takeaway | Most everyday players rarely bluff-raise the turn or river, so those raises usually mean two pair or better. | Line | [ ] | [ ] |  |
| 4.3.5-14 | Key takeaway | Call more when stacks are small, the player bluffs a lot, or you also hold a strong draw. | Line | [ ] | [ ] |  |
| 4.3.5-15 | Myth / truth | Myth: You can never fold pocket aces or top pair with a top kicker. Truth: Refusing to fold one pair against a cautious player’s big raise is one of the most expensive habits in poker. | Line | [ ] | [ ] |  |
| 4.3.5-16 | Beginner trap | Saying “he probably has a set, but I have to see it,” and paying a large call out of curiosity. | Line | [ ] | [ ] |  |
| 4.3.5-17 | Pro tip | Keep a note of your best folds when you review sessions. A correct fold saved chips just like a win earned them. | Line | [ ] | [ ] |  |

### Course 4.4: The Turn, Bluffs and the River


#### Lesson 4.4.1: Read the Turn Card

- **Context and assumptions:** Single-raised pots; turn card classes.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.4.1-1 | S1 Four Kinds of Turn Card: paragraph | Course 4.3 showed how to play strong, medium and weak hands. The rest of this phase follows a hand to the end: the turn, bluffing, and the river. When the fourth card arrives, sort it into one of four kinds, then sort your hand into its bucket again (Lesson 4.1.1). | Claim | [ ] | [ ] |  |
| 4.4.1-2 | S1 Four Kinds of Turn Card: bullet | A blank (also called a brick), like 2♣ on K♠ 9♦ 5♥: nothing changes. Hands that were ahead stay ahead. | Claim | [ ] | [ ] |  |
| 4.4.1-3 | S1 Four Kinds of Turn Card: bullet | A high card, like A♦ on J♣ 8♠ 4♦: it fits the preflop raiser’s range better than the caller’s, and it makes flop pairs like a jack or an eight feel weaker. | Claim | [ ] | [ ] |  |
| 4.4.1-4 | S1 Four Kinds of Turn Card: bullet | A draw-completing card, like 9♥ on Q♥ 8♥ 6♣: a third heart allows flushes, and 10-7 or J-10 now make straights. Slow down with one pair; the caller’s range has many of those draws. Players call this a scare card. | Line | [ ] | [ ] |  |
| 4.4.1-5 | S1 Four Kinds of Turn Card: bullet | A board-pairing card, like 8♦ on Q♠ 8♣ 3♥: three eights and full houses become possible. A low or middle card pairing tends to help the caller, who plays more of those ranks. | Claim | [ ] | [ ] |  |
| 4.4.1-6 | S2 Plan the Turn Before You Bet the Flop: paragraph | Lesson 4.1.5 asked you to plan ahead. Do it whenever you bet the flop. Say you bet Q♠ 10♠ on J♣ 8♦ 4♠: you have a gutshot (any nine makes a straight) and one spade. Good turns to bet again include a nine (your straight), a spade (now a flush draw too), a king (now an open-ended straight draw), and a queen (a pair). A blank like the 2♥ is a reason to slow down. | Line | [ ] | [ ] |  |
| 4.4.1-7 | S2 Plan the Turn Before You Bet the Flop: paragraph | Turn bets are often bigger than dry-flop bets, around two-thirds to three-quarters of the pot, because only one card is left and draws should pay to see it. | Sizing, Line | [ ] | [ ] |  |
| 4.4.1-8 | S2 Plan the Turn Before You Bet the Flop: bullet | Keep betting on cards that help your range or your hand. | Claim | [ ] | [ ] |  |
| 4.4.1-9 | Key takeaway | A high card on a low flop helps the preflop raiser and is a good card to keep betting. | Claim | [ ] | [ ] |  |
| 4.4.1-10 | Key takeaway | When the turn completes a flush or straight, check more with one pair to keep the pot small. | Line | [ ] | [ ] |  |
| 4.4.1-11 | Myth / truth | Myth: When a flush card hits the turn, bet big to scare your opponent away. Truth: If your opponent called the flop on a two-tone board, they hold more flush draws than a random hand. Betting big with one pair pays off their flushes and folds only worse hands. | Line | [ ] | [ ] |  |
| 4.4.1-12 | Beginner trap | Checking every turn after a flop bet even when an ace or king arrives, one of the best cards to keep betting as the preflop raiser. | Line | [ ] | [ ] |  |
| 4.4.1-13 | Pro tip | On a low flop like 9-7-3, an ace, king or queen turn helps the preflop raiser; a 6, 8, 10 or third card of a suit helps the caller. | Claim | [ ] | [ ] |  |

#### Lesson 4.4.2: Bluff With a Draw

- **Context and assumptions:** Semi-bluffs, heads-up, opponent able to fold.
- **Math source:** Flush 9 outs by river 35.0% (rule of 4: 36%); turn to river 9/46 = 19.6%; OESD 31.5%; combo 15 outs 54.1% (`hitByRiver`, `hitOnRiver`).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.4.2-1 | Summary | A bet with a draw can win when opponents fold. If called, an unseen card may still complete your hand. This is called a semi-bluff. | Line | [ ] | [ ] |  |
| 4.4.2-2 | Worked example | You have four hearts with one shared card still to come. A bet might win now. If called, a fifth heart could still improve you to a flush. | Line | [ ] | [ ] |  |
| 4.4.2-3 | S1 Two Ways to Win: paragraph | Lesson 4.2.1 called a bet that wants better hands to fold a bluff. A pure bluff with nothing loses whenever it is called. A semi-bluff is a bet or raise with a hand that is behind now but can improve, usually a draw. It wins in two ways. | Line | [ ] | [ ] |  |
| 4.4.2-4 | S1 Two Ways to Win: bullet | Fold now: your opponent folds a better hand, like a small pair or ace-high, and you win the pot at once. | Line | [ ] | [ ] |  |
| 4.4.2-5 | S1 Two Ways to Win: bullet | Improve later: if called, you can still make your hand. Phase 3’s rule of 4 says 9 outs is about 36% with two cards to come; the exact figure is 35%. On the turn, with only the river to come, it is about 19.6%. | Percentage | [ ] | [ ] |  |
| 4.4.2-6 | S2 Which Draws to Bet: paragraph | Bet draws that cannot win by checking and have many outs. Be careful betting weak draws, and remember that a semi-bluff only works against players who can fold. | Line | [ ] | [ ] |  |
| 4.4.2-7 | S2 Which Draws to Bet: bullet | Good semi-bluffs: flush draws (best with the ace of the suit), open-ended straight draws like J-10 on Q-9-3 (8 outs, 31.5% by the river), and combo draws like 8♠ 7♠ on 9♠ 6♠ 2♦, a flush draw plus an open-ended straight draw (15 outs, 54.1% by the river). | Percentage, Line | [ ] | [ ] |  |
| 4.4.2-8 | S2 Which Draws to Bet: bullet | Better to call: a pair plus a weak draw, like 8♠ 7♠ on 10♥ 8♣ 6♠. You can already win at showdown, so avoid getting raised off your hand. | Line | [ ] | [ ] |  |
| 4.4.2-9 | S2 Which Draws to Bet: bullet | Usually not: a small gutshot (4 outs) against a player who never folds. | Line | [ ] | [ ] |  |
| 4.4.2-10 | Key takeaway | A semi-bluff bets a draw: it wins when the opponent folds now or when the draw hits later. | Line | [ ] | [ ] |  |
| 4.4.2-11 | Key takeaway | With two cards to come, a flush draw hits about 35% of the time and an open-ended straight draw about 31.5%. | Percentage, Line | [ ] | [ ] |  |
| 4.4.2-12 | Key takeaway | Semi-bluff strong draws against players who can fold; call with weaker draws that already have a pair. | Line | [ ] | [ ] |  |
| 4.4.2-13 | Myth / truth | Myth: Always just call with draws to see the next card as cheaply as possible. Truth: Calling every draw gives up the chance to win the pot right away, and leaves the pot small on the times you hit. | Line | [ ] | [ ] |  |
| 4.4.2-14 | Beginner trap | Moving all-in with a 4-out gutshot against a player who never folds top pair. | Line | [ ] | [ ] |  |
| 4.4.2-15 | Pro tip | Count your outs before you bet a draw. Eight or more outs with no pair is a good starting point for a semi-bluff. | Line | [ ] | [ ] |  |

#### Lesson 4.4.3: Choose a Bluff Candidate

- **Context and assumptions:** River bluff selection; blocker logic.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.4.3-1 | Summary | Consider whether your cards can improve and whether they remove strong hands your opponent might hold. Also ask which better hands could actually fold. | Line | [ ] | [ ] |  |
| 4.4.3-2 | Worked example | You missed an open-ended straight draw. Before bluffing, name a better hand that might fold and check whether your prior bets fit the hand you represent. | Line | [ ] | [ ] |  |
| 4.4.3-3 | S1 A Three-Part Bluff Checklist: paragraph | When your draw misses, or you never had one, you may think about a bluff on the turn or river. Check your hand against three tests. If it fails two of them, check instead. | Line | [ ] | [ ] |  |
| 4.4.3-4 | S1 A Three-Part Bluff Checklist: bullet | It cannot win by checking. Bluff with missed hands like 8-7 or Q-J high, never with a pair like 9-9 that can already win at showdown. | Line | [ ] | [ ] |  |
| 4.4.3-5 | S1 A Three-Part Bluff Checklist: bullet | It holds a card that removes your opponent’s best hands. On K♠ 9♦ 6♠ 3♣ 2♠, holding the A♠ means nobody else can have the ace-high flush, the best possible hand. A card that does this is called a blocker. | Claim | [ ] | [ ] |  |
| 4.4.3-6 | S1 A Three-Part Bluff Checklist: bullet | It tells a believable story. Your earlier bets should fit the strong hand you are pretending to have. If you checked the flop and turn on a dry board, a sudden big river bet is hard to believe. | Line | [ ] | [ ] |  |
| 4.4.3-7 | S2 Blockers Work Both Ways: paragraph | You want to block hands that would call you, and you want to avoid blocking hands that would fold. | Line | [ ] | [ ] |  |
| 4.4.3-8 | S2 Blockers Work Both Ways: paragraph | On J♦ 9♦ 4♣ 2♠ 7♣, the diamond draw missed. Bluffing with K♦ 10♦ means you hold two of the diamonds, so your opponent has fewer missed diamond draws, which are hands that would fold. Q♠ 10♠, another missed straight draw, leaves all those missed diamond draws in their range, so a bluff gets more folds. | Line | [ ] | [ ] |  |
| 4.4.3-9 | S2 Blockers Work Both Ways: bullet | Good river bluff: the ace of a completed flush suit, which blocks the best flush. | Line | [ ] | [ ] |  |
| 4.4.3-10 | S2 Blockers Work Both Ways: bullet | Good river bluff: a missed draw that does not block your opponent’s missed draws. | Line | [ ] | [ ] |  |
| 4.4.3-11 | S2 Blockers Work Both Ways: bullet | Poor river bluff: ace-high or a medium pair that could win at showdown. | Line | [ ] | [ ] |  |
| 4.4.3-12 | Key takeaway | Good bluffs cannot win by checking, hold useful blockers and tell a believable story. | Line | [ ] | [ ] |  |
| 4.4.3-13 | Key takeaway | Do not turn a hand that can win at showdown into a bluff. | Line | [ ] | [ ] |  |
| 4.4.3-14 | Myth / truth | Myth: The best hand to bluff with is always the worst hand you could hold. Truth: Missed hands differ. One with the right blocker gets more folds than a random one. | Line | [ ] | [ ] |  |
| 4.4.3-15 | Beginner trap | Bluffing a missed diamond draw on a quiet river and forgetting that your two diamonds remove the missed diamond draws that would have folded. | Claim | [ ] | [ ] |  |
| 4.4.3-16 | Pro tip | Before a river bluff, ask: “What strong hand am I representing, and would I have played it this way on the flop and turn?” If not, check. | Line | [ ] | [ ] |  |

#### Lesson 4.4.4: Choose Who to Bluff

- **Context and assumptions:** Bluffing frequent callers versus tight players; capped-range example J-8-4-2-A.
- **Math source:** Bluff break-even = bet / (pot + bet): 1/3 pot 25%, 1/2 pot 33.3%, 2/3 pot 40%, pot 50%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.4.4-1 | Summary | A bluff gains value when opponents fold enough hands. If a player frequently calls with weak pairs, strong hands make better betting candidates. | Line | [ ] | [ ] |  |
| 4.4.4-2 | Worked example | A player has called several river bets with weak pairs. Before trying to bluff them, consider whether you have seen them fold similar hands. | Line | [ ] | [ ] |  |
| 4.4.4-3 | S1 Do Not Bluff a Player Who Will Not Fold: paragraph | Lesson 4.2.2 gave the bluff price: bet ÷ (pot + bet). A two-thirds-pot bluff needs your opponent to fold more than 40% of the time; a pot-sized bluff needs 50%. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.4.4-4 | S1 Do Not Bluff a Player Who Will Not Fold: paragraph | Some players call almost every bet with any pair. Players call them calling stations. Against them, no blocker or story helps: the fold you need rarely comes. | Line | [ ] | [ ] |  |
| 4.4.4-5 | S1 Do Not Bluff a Player Who Will Not Fold: bullet | Against frequent callers: bluff very rarely, and value-bet more, even with top pair and a weak kicker or a good second pair. | Line | [ ] | [ ] |  |
| 4.4.4-6 | S1 Do Not Bluff a Player Who Will Not Fold: bullet | Against tight players who fold a lot: bluff more often, especially when a scary turn or river arrives. | Line | [ ] | [ ] |  |
| 4.4.4-7 | S2 Bluff When Their Range Is Capped: paragraph | Even a solid player is a good bluff target when their earlier actions make strong hands unlikely. A range with few strong hands at the top is called a capped range. | Line | [ ] | [ ] |  |
| 4.4.4-8 | S2 Bluff When Their Range Is Capped: paragraph | Example: you raised before the flop and bet J♦ 8♣ 4♠; your opponent called. On the 2♥ turn, both of you checked. The river is the A♠. Most players would have bet or raised sets and two pairs by now, so their range is mostly a jack, an eight or a pocket pair. Your preflop raise includes many aces, so a large river bet tells a believable story and puts their one-pair hands in a tough spot. | Line | [ ] | [ ] |  |
| 4.4.4-9 | S2 Bluff When Their Range Is Capped: bullet | Signs of a capped range: they only called before the flop, they checked or called rather than raising on a board where they would usually raise strong hands, or they checked back when they could have bet. | Line | [ ] | [ ] |  |
| 4.4.4-10 | S2 Bluff When Their Range Is Capped: bullet | When your range still holds strong hands and theirs mostly holds one pair, a large bet puts the most pressure on them. | Line | [ ] | [ ] |  |
| 4.4.4-11 | Key takeaway | Do not bluff calling stations; value-bet them instead. | Line | [ ] | [ ] |  |
| 4.4.4-12 | Key takeaway | Bluff tight players and opponents whose earlier checks and calls make strong hands unlikely. | Line | [ ] | [ ] |  |
| 4.4.4-13 | Key takeaway | Compare how often they will fold with your price: 25% for one-third pot, 33.3% for half pot, 40% for two-thirds pot, 50% for a pot-sized bet. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.4.4-14 | Myth / truth | Myth: If someone called my flop and turn bets, I need a big river bluff to finally push them off. Truth: A player who already called twice often holds a hand they like. Against frequent callers, give up the bluff and value-bet them in later hands. | Line | [ ] | [ ] |  |
| 4.4.4-15 | Beginner trap | Trying a three-street bluff against a player who called down with bottom pair a few hands ago. | Line | [ ] | [ ] |  |
| 4.4.4-16 | Pro tip | Before any river bluff, label the player: “frequent caller: give up” or “folds a lot, or capped: consider the bluff.” | Line | [ ] | [ ] |  |

#### Lesson 4.4.5: Decide on the River

- **Context and assumptions:** River decisions, heads-up, polarized betting assumption for everyday players.
- **Math source:** Price = call / pot after call: 20 / 80 = 25% (half pot), pot bet 33.3%. Bluff share at indifference = bet / (pot + 2 x bet) (`indifferentBluffShare`).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 4.4.5-1 | Summary | There are no more shared cards to come. Facing a bet, compare the price of a call with how often your hand could beat the hands your opponent would bet. | Line | [ ] | [ ] |  |
| 4.4.5-2 | Worked example | There are 60 chips in the middle after your opponent’s river bet. A call costs you 20. You need to win at least one time in four to break even. | Percentage, Line | [ ] | [ ] |  |
| 4.4.5-3 | S1 On the River, Hands Are Finished: paragraph | Because medium hands prefer to check and reach showdown cheaply, river bets usually come from two kinds of hands: strong hands betting for value and missed hands bluffing. Players call this a polarized range. Bets that look the same can come from either end, which is why your price matters. | Line | [ ] | [ ] |  |
| 4.4.5-4 | S2 Your River Routine When It Is Your Turn to Bet: paragraph | First name your hand’s bucket again (Lesson 4.1.1), then follow the matching line. | Claim | [ ] | [ ] |  |
| 4.4.5-5 | S2 Your River Routine When It Is Your Turn to Bet: bullet | Strong hand: bet for value. Choose a size the worse hands you beat will call. | Line | [ ] | [ ] |  |
| 4.4.5-6 | S2 Your River Routine When It Is Your Turn to Bet: bullet | Close hand, like top pair: ask “Would worse hands call a bet of a third or half the pot?” If yes, make a thin value bet (Lesson 4.3.3). If no, check. | Line | [ ] | [ ] |  |
| 4.4.5-7 | S2 Your River Routine When It Is Your Turn to Bet: bullet | Medium hand that can win at showdown: check. It is too weak to get called by worse and too strong to bluff with. | Line | [ ] | [ ] |  |
| 4.4.5-8 | S2 Your River Routine When It Is Your Turn to Bet: bullet | Nothing: bluff only if all three hold: your story is believable, this opponent folds enough (Lesson 4.4.4), and your hand passes the bluff checklist (Lesson 4.4.3). Otherwise check and give up. | Line | [ ] | [ ] |  |
| 4.4.5-9 | S3 Your River Routine When You Face a Bet: paragraph | A medium hand that beats your opponent’s bluffs but loses to their value bets is called a bluff-catcher. Facing a river bet with one, use the pot-odds math from Phase 3. | Line | [ ] | [ ] |  |
| 4.4.5-10 | S3 Your River Routine When You Face a Bet: paragraph | Step 1, the price: divide your call by the pot after your call. Facing a half-pot bet you need to win 25% of the time; facing a pot-sized bet, 33.3%. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.4.5-11 | S3 Your River Routine When You Face a Bet: paragraph | Step 2, the bluffs: think about how often this opponent bets here with a hand you beat. Did obvious draws miss? Does this player bluff? A cautious player who rarely bluffs makes the call worse; a player with many missed draws makes it better. | Line | [ ] | [ ] |  |
| 4.4.5-12 | S3 Your River Routine When You Face a Bet: paragraph | Step 3, decide: if your hand wins more often than the price, call. If not, fold. Raise only when your hand is strong enough that worse hands can call the raise. | Line | [ ] | [ ] |  |
| 4.4.5-13 | S3 Your River Routine When You Face a Bet: bullet | Example: you hold Q♣ J♣ on Q♥ 9♥ 5♣ 2♦ 3♠. The heart draw missed. Your opponent bets 20 into 40. You must call 20 to make an 80-chip pot, so you need to win one time in four, 25%. | Percentage, Line | [ ] | [ ] |  |
| 4.4.5-14 | S3 Your River Routine When You Face a Bet: bullet | If you can name enough missed heart draws and bluffs among their bets to reach one in four, call. If this player only bets the river with two pair or better, fold. | Line | [ ] | [ ] |  |
| 4.4.5-15 | S3 Your River Routine When You Face a Bet: bullet | A useful link: if a player bets half the pot, they can bluff with about one bet in four (25%) before calling becomes profitable for you; with a pot-sized bet, about one in three (33.3%). | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.4.5-16 | S3 Your River Routine When You Face a Bet: math box | Break-even = your call ÷ pot after your call / Pot 40, river bet 20, your call 20 / 20 ÷ 80 = 25%: call if you win more than one time in four | Percentage, Line | [ ] | [ ] |  |
| 4.4.5-17 | S4 Ready for Phase 5: paragraph | You now have a plan for every street: read the flop, give each bet a job, manage the pot, read the turn, and finish with the river routine. Phase 5 puts it all together: reading opponents, tournament decisions, managing your budget and reviewing full hands. | Line | [ ] | [ ] |  |
| 4.4.5-18 | Key takeaway | Your turn to bet: value-bet strong hands, thin value-bet close hands that worse hands will call, check medium hands, and bluff only when the story, the opponent and the checklist all agree. | Line | [ ] | [ ] |  |
| 4.4.5-19 | Key takeaway | Facing a bet: price = call ÷ pot after the call. 25% against a half-pot bet, 33.3% against a pot-sized bet. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 4.4.5-20 | Key takeaway | Call with a bluff-catcher when draws missed and the player bluffs; fold against cautious players or when the draws came in. | Line | [ ] | [ ] |  |
| 4.4.5-21 | Myth / truth | Myth: A huge river bet must be a bluff, because a strong hand would bet small to get called. Truth: Most everyday players make their biggest river bets with their strongest hands. Check for missed draws and the player’s habits before calling a big bet. | Line | [ ] | [ ] |  |
| 4.4.5-22 | Beginner trap | Calling big river bets after the flush completes against a cautious player “just to keep them honest.” | Line | [ ] | [ ] |  |
| 4.4.5-23 | Pro tip | Facing a tough river bet, name three realistic bluffs your opponent could hold. If you cannot name even two, fold. | Line | [ ] | [ ] |  |

## Phase 5: Putting It Together


### Course 5.1: Observe Your Opponents


#### Lesson 5.1.1: Notice Playing Patterns

- **Context and assumptions:** Player typing for beginner and low-stakes live or online games.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.1.1-1 | Summary | Watch how often a player enters pots and whether they usually call or raise. Treat early observations as clues that can change. | Line | [ ] | [ ] |  |
| 5.1.1-2 | Worked example | Over several hands, someone joins many pots but rarely raises. Record those two observations separately. Neither tells you their exact cards this hand. | Line | [ ] | [ ] |  |
| 5.1.1-3 | S1 Two Questions About Every Player: paragraph | Phase 4 taught you to think about the group of hands an opponent might hold. Now you will narrow that group by watching how each person plays. You only need to answer two questions. | Claim | [ ] | [ ] |  |
| 5.1.1-4 | S1 Two Questions About Every Player: paragraph | Question one: how many hands do they play? A player who folds most hands before the flop is tight. A player who joins many pots is loose. Players track this as VPIP, the share of hands where someone chooses to put chips in before the flop. Posting a blind does not count. | Line | [ ] | [ ] |  |
| 5.1.1-5 | S1 Two Questions About Every Player: paragraph | Question two: how do they play once they are in? A player who mostly checks and calls is passive. A player who often bets and raises is aggressive. | Line | [ ] | [ ] |  |
| 5.1.1-6 | S2 Four Common Player Types: bullet | Calling station (loose and passive): Plays many hands, often limps, and calls bets with weak pairs and draws. Rarely raises unless the hand is very strong. | Line | [ ] | [ ] |  |
| 5.1.1-7 | S2 Four Common Player Types: bullet | Nit, also called a rock (tight and passive): Folds most hands, waits for very strong cards and gives up easily when the flop misses. | Line | [ ] | [ ] |  |
| 5.1.1-8 | S2 Four Common Player Types: bullet | Maniac (very loose and aggressive): Plays many hands and bets and raises often, including with weak hands and bluffs. A milder version is called a LAG, short for loose-aggressive. | Line | [ ] | [ ] |  |
| 5.1.1-9 | S2 Four Common Player Types: bullet | TAG (tight and aggressive): Plays a fairly small set of good hands and usually raises or bets with them. This is the style this course has taught you. | Line | [ ] | [ ] |  |
| 5.1.1-10 | S3 Watch While You Wait: paragraph | You fold most hands before the flop, so use that time. Watch who enters, who raises and who shows down weak hands. Write a short note, or remember one word per player. | Line | [ ] | [ ] |  |
| 5.1.1-11 | S3 Watch While You Wait: bullet | Limps three hands in a row and calls to the river with a small pair: probably a calling station. | Line | [ ] | [ ] |  |
| 5.1.1-12 | S3 Watch While You Wait: bullet | Folds for a long time, then raises from an early seat: probably a nit with a strong hand. | Line | [ ] | [ ] |  |
| 5.1.1-13 | S3 Watch While You Wait: bullet | Raises and re-raises several players in one round of the table: probably a maniac. | Line | [ ] | [ ] |  |
| 5.1.1-14 | S3 Watch While You Wait: bullet | Raises from late seats, folds weak hands and rarely limps: probably a solid TAG. | Line | [ ] | [ ] |  |
| 5.1.1-15 | S4 Why This Matters: paragraph | Some players study a strategy designed to be hard to beat no matter who sits across from them. It is often called GTO, short for game theory optimal. At most beginner and low-stakes tables, you can gain more by noticing one clear habit and adjusting to it. Adjusting to a specific player is called exploitative play. | Claim | [ ] | [ ] |  |
| 5.1.1-16 | S4 Why This Matters: paragraph | The next three lessons show the adjustment for each type: calling stations, selective players and frequent raisers. | Claim | [ ] | [ ] |  |
| 5.1.1-17 | Key takeaway | Ask two questions about each player: how many hands do they play, and do they mostly call or mostly bet and raise? | Line | [ ] | [ ] |  |
| 5.1.1-18 | Key takeaway | The four rough types are calling station (loose and passive), nit (tight and passive), maniac (loose and aggressive) and TAG (tight and aggressive). | Claim | [ ] | [ ] |  |
| 5.1.1-19 | Key takeaway | Use the hands you fold to watch the table, and treat every label as a clue you can revise. | Line | [ ] | [ ] |  |
| 5.1.1-20 | Myth / truth | Myth: You should play exactly the same way against every opponent. Truth: A sound basic strategy is your starting point. When a player shows a clear habit, such as never folding, adjusting to it usually earns more. | Claim | [ ] | [ ] |  |
| 5.1.1-21 | Beginner trap | Labeling a player after one hand. Someone who raises twice in a row may simply have been dealt two strong hands. Wait until you see the same pattern several times. | Line | [ ] | [ ] |  |
| 5.1.1-22 | Pro tip | Write observations as actions you saw, such as “called three river bets with one pair,” not guesses such as “always bluffs.” Actions are easier to check and update. | Line | [ ] | [ ] |  |

#### Lesson 5.1.2: Play Against Frequent Callers

- **Context and assumptions:** Versus a loose-passive calling station, cash game.
- **Math source:** Isolation size = normal open + 1BB per limper (as 3.2.5).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.1.2-1 | Summary | When an opponent often calls with weak hands, look for value bets with stronger hands. Bluffs need enough folds to pay for themselves. | Line | [ ] | [ ] |  |
| 5.1.2-2 | Worked example | An opponent often calls with bottom pair. With top pair on a safe board, consider a value bet they can call. Reconsider if their action suddenly changes. | Line | [ ] | [ ] |  |
| 5.1.2-3 | S1 Bet Your Good Hands, Bluff Less: paragraph | A calling station’s main mistake is calling too often. You profit from that mistake by betting when your hand is good and checking when it is not. | Claim | [ ] | [ ] |  |
| 5.1.2-4 | S1 Bet Your Good Hands, Bluff Less: bullet | Value bet more: Bet top pair with a good kicker, overpairs, two pair and better on each street. Weaker pairs that this player calls with are paying you. | Line | [ ] | [ ] |  |
| 5.1.2-5 | S1 Bet Your Good Hands, Bluff Less: bullet | Bet a little bigger: A calling station often calls a large bet about as readily as a small one, so a bigger value bet can win more. | Line | [ ] | [ ] |  |
| 5.1.2-6 | S1 Bet Your Good Hands, Bluff Less: bullet | Bluff much less: A bluff only works when the opponent folds enough, and this player rarely folds. When you miss, check and give up the pot cheaply. | Line | [ ] | [ ] |  |
| 5.1.2-7 | S1 Bet Your Good Hands, Bluff Less: bullet | Believe their raises: When a passive player suddenly raises on the turn or river, it usually means a very strong hand. Lesson 4.3.5 showed why one pair can fold here. | Line | [ ] | [ ] |  |
| 5.1.2-8 | S2 An Example Hand: paragraph | You hold A♥ K♦. The board is A♦ 7♥ 2♣. A calling station has already called to the river with weaker aces and with small pairs in earlier hands. | Claim | [ ] | [ ] |  |
| 5.1.2-9 | S2 An Example Hand: paragraph | Bet for value on each street. Weaker aces and pairs of sevens or twos may keep calling. If the station suddenly raises, slow down, because that is unusual for them. | Line | [ ] | [ ] |  |
| 5.1.2-10 | S3 When They Limp First: paragraph | When a calling station limps (just calls the big blind) and you hold a good hand such as a big pair, ace-jack or better, or king-queen, raise instead of limping behind. This is called an isolation raise. It tries to make the other players fold so you can play the station alone, ideally with position. | Line | [ ] | [ ] |  |
| 5.1.2-11 | S3 When They Limp First: paragraph | A common size is your normal opening raise plus one more big blind for each limper. | Line | [ ] | [ ] |  |
| 5.1.2-12 | S3 When They Limp First: bullet | Missed the flop against a station? Checking is fine. Your bluff would rarely make them fold. | Line | [ ] | [ ] |  |
| 5.1.2-13 | S3 When They Limp First: bullet | Lost a pot to a weak call? That call is the mistake that pays you over many hands. Stay calm and keep value betting. | Line | [ ] | [ ] |  |
| 5.1.2-14 | Key takeaway | Against a calling station, value bet more often and a little larger with good hands. | Line | [ ] | [ ] |  |
| 5.1.2-15 | Key takeaway | Bluff much less, because a bluff needs folds and this player rarely folds. | Line | [ ] | [ ] |  |
| 5.1.2-16 | Key takeaway | A sudden raise from a passive player usually means a very strong hand. One pair can fold. | Line | [ ] | [ ] |  |
| 5.1.2-17 | Myth / truth | Myth: You cannot beat calling stations because they never fold and keep catching lucky cards. Truth: Their calls are the mistake. Stop bluffing them, bet your good hands, and over many hands their weak calls pay you more than their lucky wins cost. | Line | [ ] | [ ] |  |
| 5.1.2-18 | Beginner trap | Getting frustrated after a station calls with bottom pair and wins, then bluffing even bigger to “teach them a lesson.” That plays into their one strength. | Line | [ ] | [ ] |  |
| 5.1.2-19 | Pro tip | On a safe river against a station, a pair you might check against a careful player, such as top pair with a weak kicker, can often be a value bet. | Line | [ ] | [ ] |  |

#### Lesson 5.1.3: Play Against Selective Opponents

- **Context and assumptions:** Versus a tight-passive nit, cash game.
- **Math source:** Steal break-even 2.5 / 4 = 62.5%. Set on the flop about 1 in 8 (11.8%).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.1.3-1 | Summary | Someone who enters few pots may fold often, but a raise deserves attention. Check the current action before relying on a label. | Line | [ ] | [ ] |  |
| 5.1.3-2 | Worked example | An opponent has entered few pots and now re-raises. Compare your hand with their plausible strong hands before paying the new price. | Line | [ ] | [ ] |  |
| 5.1.3-3 | S1 Take the Small Pots: paragraph | A nit folds a lot. That habit gives you small pots you can win without a showdown. | Line | [ ] | [ ] |  |
| 5.1.3-4 | S1 Take the Small Pots: bullet | Steal their blinds: When a nit is in the small or big blind and everyone folds to you in a late seat, raise with more hands than usual. They will often fold. | Line | [ ] | [ ] |  |
| 5.1.3-5 | S1 Take the Small Pots: bullet | Bet when they miss: If a nit calls your raise and then checks a flop that probably missed them, a small continuation bet often wins the pot. | Line | [ ] | [ ] |  |
| 5.1.3-6 | S1 Take the Small Pots: math box | Price of a blind steal / You raise 2.5 big blinds to win the 1.5 big blinds already posted / The steal breaks even if the blinds fold 62.5% of the time (2.5 ÷ 4), even before counting the pots you win after a call. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.1.3-7 | S2 Respect Their Strong Moves: paragraph | The other half of the plan matters just as much. When a nit finally raises or re-raises, believe them. A raise of a raise is called a three-bet, and a raise of a three-bet is a four-bet. From a very tight player, these usually mean big pairs or ace-king, and a four-bet is often just aces or kings. | Line | [ ] | [ ] |  |
| 5.1.3-8 | S2 Respect Their Strong Moves: paragraph | Against that narrow group, even queens or ace-queen can be a fold. After the flop, a sudden raise from a nit usually means two pair or better, so one pair can fold. | Line | [ ] | [ ] |  |
| 5.1.3-9 | S2 Respect Their Strong Moves: bullet | Do not try to bluff a nit off a hand they have raised with. Their strong range rarely folds. | Line | [ ] | [ ] |  |
| 5.1.3-10 | S2 Respect Their Strong Moves: bullet | With a small pocket pair and deep stacks, calling a nit’s raise to try to hit three of a kind can work. You make it on the flop only about 1 time in 8, so you need plenty of chips behind to win when you do. | Percentage, Line | [ ] | [ ] |  |
| 5.1.3-11 | Key takeaway | Steal blinds from nits and take small pots when they miss. | Line | [ ] | [ ] |  |
| 5.1.3-12 | Key takeaway | When a nit raises or re-raises, give them a strong hand and fold hands that are only good, such as one pair. | Line | [ ] | [ ] |  |
| 5.1.3-13 | Key takeaway | Their action this hand matters more than the label. Check what they are doing now. | Line | [ ] | [ ] |  |
| 5.1.3-14 | Myth / truth | Myth: Nits are hard to play against because they only play good hands. Truth: Their tight style makes them predictable. You can win many small pots from them and avoid paying them off when they finally show strength. | Claim | [ ] | [ ] |  |
| 5.1.3-15 | Beginner trap | Calling a very tight player’s re-raise with ace-queen or jacks because “they can’t always have it.” Against this player, they usually do. | Line | [ ] | [ ] |  |
| 5.1.3-16 | Pro tip | A nit sitting in the blinds while you hold the button is one of the best spots at the table for raising first in. | Claim | [ ] | [ ] |  |

#### Lesson 5.1.4: Play Against Frequent Raisers

- **Context and assumptions:** Versus a very loose-aggressive maniac, cash game.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.1.4-1 | Summary | A player who raises often can still have strong cards. Choose hands that can handle pressure and compare the price with the hands you can beat. | Line | [ ] | [ ] |  |
| 5.1.4-2 | Worked example | A frequent raiser bets again. You can give their range more bluffs while still allowing for made hands. Compare the price before deciding to call. | Line | [ ] | [ ] |  |
| 5.1.4-3 | S1 Let Them Do the Betting: paragraph | Beginners make two opposite mistakes against a maniac. Some fold every decent hand because the bets feel scary. Others try to out-bluff the maniac with weak cards. Both lose chips. | Line | [ ] | [ ] |  |
| 5.1.4-4 | S1 Let Them Do the Betting: paragraph | A calmer plan works better: | Claim | [ ] | [ ] |  |
| 5.1.4-5 | S1 Let Them Do the Betting: bullet | Play stronger hands: Enter pots with hands that make good top pairs, such as ace-jack or better, king-queen and medium or big pairs. The maniac plays many weaker hands, so your top pair is often ahead. | Claim | [ ] | [ ] |  |
| 5.1.4-6 | S1 Let Them Do the Betting: bullet | Check and call with strong hands: Against someone who bets almost every time you check, checking a strong hand lets them keep betting their bluffs into you. | Line | [ ] | [ ] |  |
| 5.1.4-7 | S1 Let Them Do the Betting: bullet | Call down a little lighter: Their bets include many bluffs, so a decent pair can be worth calling more often than against a careful player. Still compare the price with the hands you beat. | Line | [ ] | [ ] |  |
| 5.1.4-8 | S2 Expect Bigger Swings: paragraph | Pots get bigger when a maniac is at the table, and sometimes their weak hand will hit and beat you. That is part of playing against them, not a sign your plan is wrong. | Claim | [ ] | [ ] |  |
| 5.1.4-9 | S2 Expect Bigger Swings: bullet | Seat choice: Sitting to the maniac’s left means they act before you on most hands, so you see their raise before you decide. | Line | [ ] | [ ] |  |
| 5.1.4-10 | S2 Expect Bigger Swings: bullet | Cut back your own bluffs. A player who loves to bet also tends to call and re-raise. | Line | [ ] | [ ] |  |
| 5.1.4-11 | Key takeaway | Against a maniac, play stronger starting hands and let them bet into you. | Line | [ ] | [ ] |  |
| 5.1.4-12 | Key takeaway | Their betting includes many bluffs, so call down a little lighter with decent pairs, while still checking the price. | Line | [ ] | [ ] |  |
| 5.1.4-13 | Myth / truth | Myth: You have to bluff a maniac back so they respect you. Truth: Bluffing a player who loves to bet and call puts you in their favorite kind of hand. Patient value betting and careful calling beat them more often. | Line | [ ] | [ ] |  |
| 5.1.4-14 | Beginner trap | Folding a strong pair, such as K-J on K-8-4-2-7, to a maniac’s river bet after watching them bluff several pots in a row. | Line | [ ] | [ ] |  |
| 5.1.4-15 | Pro tip | When a maniac sits down, remind yourself: more checking and calling with strong hands, fewer bluffs. | Line | [ ] | [ ] |  |

#### Lesson 5.1.5: Choose a Comfortable Table

- **Context and assumptions:** Table and seat selection, live cardroom.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.1.5-1 | Summary | Check the game, pace, blinds and stack sizes before sitting down. Pick a setting where you can follow the action and stay within your budget. | Line | [ ] | [ ] |  |
| 5.1.5-2 | Worked example | Two practice tables have the same blinds. One is moving too quickly for you to follow. At the slower table, you have time to read each action. | Claim | [ ] | [ ] |  |
| 5.1.5-3 | S1 Check the Game Before Taking a Seat: paragraph | Read the game name, the blinds and the buy-in. If a table says Omaha and you came to play Hold’em, pick a Hold’em table. Choose blinds that fit the budget you will set in Course 5.3. | Sizing | [ ] | [ ] |  |
| 5.1.5-4 | S1 Check the Game Before Taking a Seat: paragraph | Watch one hand. Can you tell who acts next, how much they have bet and who is still playing? A slower table gives you time to practice these habits. | Line | [ ] | [ ] |  |
| 5.1.5-5 | S2 Choose the Players, Too: paragraph | Use what you learned in this course. A table with several loose, relaxed players who limp and call a lot is usually easier than a table full of tight, focused players. Choosing your game this way is called table selection. | Line | [ ] | [ ] |  |
| 5.1.5-6 | S2 Choose the Players, Too: bullet | Seat choice: When you can choose, sit to the left of the most aggressive player so you act after them. Tight, predictable players are less of a problem on your left. | Claim | [ ] | [ ] |  |
| 5.1.5-7 | S2 Choose the Players, Too: bullet | Real cardrooms also take a fee from most pots, called the rake. It is one more reason to avoid calling with hands you would usually fold. | Line | [ ] | [ ] |  |
| 5.1.5-8 | S3 Find Your Position: paragraph | The button moves around the table. A player on your right often acts before you, but the blinds and the button can change that order. Find the button again at the start of every hand. | Claim | [ ] | [ ] |  |
| 5.1.5-9 | S3 Find Your Position: table note | Who Acts Before You?: With you on the button, the cutoff acts before you after the flop. The blinds usually act earlier still. | Claim | [ ] | [ ] |  |
| 5.1.5-10 | Key takeaway | When you have a choice, prefer looser tables and sit to the left of aggressive players. | Claim | [ ] | [ ] |  |
| 5.1.5-11 | Beginner trap | Sitting down before checking the game and the size of the big blind. | Claim | [ ] | [ ] |  |

### Course 5.2: Practice Tournament Decisions


#### Lesson 5.2.1: Cash Games and Tournaments

- **Context and assumptions:** Cash game versus multi-table tournament (MTT) structure. "Top 10% to 15% paid" and "2 to 2.5BB opens" are typical-structure claims.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.2.1-1 | Summary | Cash-game blinds usually stay fixed. Tournament blinds rise on a schedule, so the same pile of chips can buy fewer rounds later. | Claim | [ ] | [ ] |  |
| 5.2.1-2 | Worked example | A tournament level changes from 50/100 to 100/200. Your untouched 2,000-chip stack drops from 20 big blinds to 10 big blinds. | Sizing | [ ] | [ ] |  |
| 5.2.1-3 | S1 Five Ways Tournaments Differ: paragraph | Lesson 1.3.5 introduced both formats. In a cash game, the chips stand for money, the blinds stay the same and you can buy more chips between hands. In a tournament, everyone pays an entry fee for a starting stack and plays until they run out of chips or the event ends. | Claim | [ ] | [ ] |  |
| 5.2.1-4 | S1 Five Ways Tournaments Differ: bullet | Stacks shrink: Blinds rise every level, so a stack that starts deep is measured in fewer and fewer big blinds unless it grows. | Claim | [ ] | [ ] |  |
| 5.2.1-5 | S1 Five Ways Tournaments Differ: bullet | Antes: Many tournaments add an ante, often a big blind ante, where the big blind player posts one extra big blind for the whole table. More chips sit in the middle before anyone acts, so winning the blinds is worth more. | Claim | [ ] | [ ] |  |
| 5.2.1-6 | S1 Five Ways Tournaments Differ: bullet | Fees: Tournaments usually charge one fee with the entry. Cash games usually take a little rake from each pot. | Claim | [ ] | [ ] |  |
| 5.2.1-7 | S1 Five Ways Tournaments Differ: bullet | Prizes: Only the top finishers win prizes, often about the top 10% to 15%. Running out of chips ends your event, so tournament chips are not worth a fixed amount of money. | Percentage | [ ] | [ ] |  |
| 5.2.1-8 | S1 Five Ways Tournaments Differ: bullet | Raise sizes: As stacks get shorter, tournament players often open smaller, around two to two and a half big blinds. | Line | [ ] | [ ] |  |
| 5.2.1-9 | S2 Switch Your Mindset: paragraph | In a tournament, play solid poker early while the blinds are small. As blinds and antes grow, you need to win pots more often to keep up. Near the prizes, surviving starts to matter, which Lesson 5.2.4 explains. | Claim | [ ] | [ ] |  |
| 5.2.1-10 | Key takeaway | Cash games keep blinds fixed and let you leave or add chips between hands. | Claim | [ ] | [ ] |  |
| 5.2.1-11 | Key takeaway | Tournament blinds and antes rise, so your stack measured in big blinds shrinks unless it grows. | Claim | [ ] | [ ] |  |
| 5.2.1-12 | Myth / truth | Myth: Good poker is good poker, so cash games and tournaments should be played the same way. Truth: The basics are the same, but rising blinds, antes and prize payouts change how much each chip is worth and which hands are worth playing. | Claim | [ ] | [ ] |  |
| 5.2.1-13 | Beginner trap | Playing very loosely in the first level of a tournament, when the blinds are tiny and pots are worth little, and then freezing later when the blinds are big. | Claim | [ ] | [ ] |  |
| 5.2.1-14 | Pro tip | Glance at the blind level and your stack in big blinds at the start of every round of the table. Lesson 5.2.2 shows why that number guides your choices. | Sizing | [ ] | [ ] |  |

#### Lesson 5.2.2: Measure a Tournament Stack

- **Context and assumptions:** Tournament with big blind ante. Stack bands (60+, 25-60, 10-25, under 10 BB) are author heuristics.
- **Math source:** M = stack / (SB + BB + antes per orbit) (`mRatio`): 500/1,000 with 1,000 BBA costs 2,500, so 15,000 -> M 6, 10,000 -> M 4.
- **Reviewer note:** Lessons 5.2.2 and 5.2.3 use the same threshold. Would a first-time tournament player understand when an ante makes a shove attractive with a slightly larger stack?

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.2.2-1 | Summary | Divide your chips by the current big blind. This tells you how much room you have to raise, call or wait as the blinds rise. | Line | [ ] | [ ] |  |
| 5.2.2-2 | Worked example | With 3,000 chips and a 100-chip big blind, you have 30 big blinds. If the next level doubles the big blind, you will have 15 without playing a hand. | Sizing | [ ] | [ ] |  |
| 5.2.2-3 | S1 Four Stack Sizes: paragraph | Raw chip counts mean little on their own. Divide your stack by the big blind, as you learned in Lesson 1.3.1. Then use the result to choose a style. These ranges are rough guides: | Sizing | [ ] | [ ] |  |
| 5.2.2-4 | S1 Four Stack Sizes: bullet | Deep (about 60 big blinds or more): Play much like a cash game. Small pairs and suited connectors can be worth playing because a big hand can win a big pot. | Sizing | [ ] | [ ] |  |
| 5.2.2-5 | S1 Four Stack Sizes: bullet | Medium (about 25 to 60 big blinds): Open a little smaller, around two big blinds. Strong high cards gain value. Against a player who opens very often, moving all-in over their raise can win the pot. This is called a re-steal. | Sizing, Line | [ ] | [ ] |  |
| 5.2.2-6 | S1 Four Stack Sizes: bullet | Short (about 10 to 25 big blinds): Pairs and strong high cards matter most. Hands that need help from the board lose value. Below about 12 big blinds (up to about 14 with antes), moving all-in or folding becomes the main choice. | Sizing | [ ] | [ ] |  |
| 5.2.2-7 | S1 Four Stack Sizes: bullet | Danger (under 10 big blinds): There is no room to raise and then fold. When everyone folds to you, moving all-in with a reasonable hand is usually better than waiting. | Sizing, Line | [ ] | [ ] |  |
| 5.2.2-8 | S1 Four Stack Sizes: math box | M = stack ÷ (small blind + big blind + all antes in one round) / Blinds 500/1,000 with a 1,000 big blind ante cost 2,500 per round: 15,000 chips vs 10,000 chips / 15,000 chips gives M = 6. 10,000 chips gives M = 4. That is how many rounds of the table you can survive without winning a pot. | Sizing | [ ] | [ ] |  |
| 5.2.2-9 | S2 Why Speculative Hands Lose Value: paragraph | Holding 7♠ 6♠ with 100 big blinds is fine because, when you make a straight, there are plenty of chips left to win. With 18 big blinds, you will usually miss the flop and, even when you hit, there are not enough chips behind to repay the times you missed. | Sizing | [ ] | [ ] |  |
| 5.2.2-10 | S2 Why Speculative Hands Lose Value: paragraph | With shorter stacks, prefer hands like ace-nine, king-jack or queen-ten, which make strong top pairs and do well when all the chips go in before the flop. | Claim | [ ] | [ ] |  |
| 5.2.2-11 | S2 Why Speculative Hands Lose Value: bullet | Check the effective stack: the smaller of your stack and your opponent’s. A big stack playing against a 12-big-blind player is really playing a 12-big-blind hand. | Line | [ ] | [ ] |  |
| 5.2.2-12 | S2 Why Speculative Hands Lose Value: bullet | With about 11 big blinds, avoid raising to three and then folding to an all-in. You would lose a large share of your stack. | Sizing | [ ] | [ ] |  |
| 5.2.2-13 | Key takeaway | Always measure your tournament stack in big blinds, and recheck it when the blinds rise. | Claim | [ ] | [ ] |  |
| 5.2.2-14 | Key takeaway | Deep stacks can play more like a cash game. Short stacks move toward all-in or fold. | Line | [ ] | [ ] |  |
| 5.2.2-15 | Key takeaway | High cards and pairs gain value as stacks shrink, while suited connectors and small pairs lose value. | Claim | [ ] | [ ] |  |
| 5.2.2-16 | Myth / truth | Myth: When your stack drops to 12 big blinds, wait patiently for aces or kings. Truth: Waiting lets the blinds and antes shrink you to a few big blinds, and then your all-in no longer makes anyone fold. Moving in earlier with reasonable hands keeps that pressure. | Sizing, Line | [ ] | [ ] |  |
| 5.2.2-17 | Beginner trap | Raising to 3.5 big blinds from a 14-big-blind stack, facing an all-in and folding away a quarter of your chips. | Sizing | [ ] | [ ] |  |
| 5.2.2-18 | Pro tip | Many players treat about 12 big blinds as the last stack size where an all-in still scares bigger stacks into folding. Use it before it is gone. | Sizing | [ ] | [ ] |  |

#### Lesson 5.2.3: When a Stack Gets Short

- **Context and assumptions:** Tournament, about 10-12BB, big blind ante (1BB), folded to hero, 9-handed. Shove lists are "simplified" Nash-style charts; counts are tested against their printed bands and anchors.
- **Math source:** Steal gain = 2.5 / 11 = 23% (2.5 / 10 = 25%). BB call price = 11 / 25.5 = 43.1% (`priceOfCall`). K9s vs AQo about 39% is an equity-calculator figure.
- **Reviewer note:** The push/fold bullets keep a spaced hyphen ("%) - ") because a test slices the hand list at that exact text.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.2.3-1 | Summary | With few big blinds left, a small raise may commit much of your stack. Compare an all-in, a smaller action and a fold in the actual situation. | Line | [ ] | [ ] |  |
| 5.2.3-2 | Worked example | With eight big blinds, a raise to three uses a large fraction of your stack. Decide in advance how you would respond if someone moved all-in. | Line | [ ] | [ ] |  |
| 5.2.3-3 | S1 Why Moving All-In Often Beats a Small Raise: paragraph | Picture 11 big blinds on the button, with a big blind ante in play. The blinds and ante already put 2.5 big blinds in the middle. If you raise to 2.5 with A♣ 7♦ and get re-raised all-in, you must fold a big part of your stack or call with a hand you did not choose to play for everything. | Sizing, Line | [ ] | [ ] |  |
| 5.2.3-4 | S1 Why Moving All-In Often Beats a Small Raise: paragraph | Moving all-in yourself, called a shove, avoids that problem and gives you two ways to win: | Line | [ ] | [ ] |  |
| 5.2.3-5 | S1 Why Moving All-In Often Beats a Small Raise: bullet | They fold: The blinds must risk a big part of their own stacks to call, so they fold often. Winning the 2.5 big blinds already in the middle grows an 11-big-blind stack by about 23% with no showdown. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.2.3-6 | S1 Why Moving All-In Often Beats a Small Raise: bullet | You see every card: When someone calls, you see all five shared cards and nobody can bet you off your hand. Even K♠ 9♠ called by A♦ Q♣ still wins nearly 4 times in 10. | Percentage, Line | [ ] | [ ] |  |
| 5.2.3-7 | S1 Why Moving All-In Often Beats a Small Raise: bullet | They pay a price: Facing a 12-big-blind shove with 14.5 big blinds already in the middle, the big blind must call 11 more and needs to win 43.1% of the time just to break even. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.2.3-8 | S1 Why Moving All-In Often Beats a Small Raise: math box | Big blind’s price to call a 12-big-blind button shove (with a big blind ante) / Call 11 more into 14.5 (shove 12 + small blind 0.5 + big blind 1 + ante 1). Final pot 25.5. / 11 ÷ 25.5 = 43.1%. Many hands cannot win that often, so they fold. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.2.3-9 | S2 Which Hands to Shove at About 10 Big Blinds: paragraph | Computers have worked out shove-or-fold charts for short stacks. Here is a simplified version for about 10 big blinds with antes when everyone folds to you. Each list is the full shoving range for its seat. | Sizing, Line | [ ] | [ ] |  |
| 5.2.3-10 | S2 Which Hands to Shove at About 10 Big Blinds: paragraph | Reading the lists: a plus sign means that hand and every better one of the same kind. 33+ means threes or any higher pair. A7s+ means suited ace-seven up to suited ace-king. ATo+ means offsuit ace-ten up to ace-king. | Claim | [ ] | [ ] |  |
| 5.2.3-11 | S2 Which Hands to Shove at About 10 Big Blinds: bullet | Early Position (UTG, 8 players behind): Tight (about 12%-16%) - 33+, A7s+, ATo+, KTs+, KQo, QTs+, JTs. | Range, Percentage | [ ] | [ ] |  |
| 5.2.3-12 | S2 Which Hands to Shove at About 10 Big Blinds: bullet | Hijack / Cutoff (3-4 players behind): Medium-Wide (about 24%-34%) - 22+, A2s+, A2o+, K5s+, KTo+, Q9s+, QTo+, J9s+, JTo, T9s. | Range, Percentage | [ ] | [ ] |  |
| 5.2.3-13 | S2 Which Hands to Shove at About 10 Big Blinds: bullet | Button (Only 2 blinds left): Very Wide (about 42%-52%) - 22+, A2s+, A2o+, K2s+, K2o+, Q2s+, Q8o+, J5s+, J9o+, T7s+, T9o, 97s+, 86s+, 76s, 65s. | Range, Percentage | [ ] | [ ] |  |
| 5.2.3-14 | S2 Which Hands to Shove at About 10 Big Blinds: bullet | Small Blind (Only 1 blind left): Very wide (about 60%-75%) - most aces, kings, queens, pairs, suited cards and connected offsuit hands. | Range, Percentage | [ ] | [ ] |  |
| 5.2.3-15 | S2 Which Hands to Shove at About 10 Big Blinds: table note | Shove More Hands As Fewer Players Remain: UTG about 14%, CO about 30%, BTN about 48%, SB about 65% or more. The fewer players left to act, the more hands you can shove. | Percentage, Line | [ ] | [ ] |  |
| 5.2.3-16 | S3 Calling Is Different From Shoving: paragraph | When you shove, opponents can fold and give you the pot. When you call someone else’s shove, nobody can fold, so you only win by having the better hand at showdown. That is why calling ranges are much tighter than shoving ranges. | Line | [ ] | [ ] |  |
| 5.2.3-17 | S3 Calling Is Different From Shoving: paragraph | Near the prizes, both lists get tighter. The next lesson explains why. | Claim | [ ] | [ ] |  |
| 5.2.3-18 | Key takeaway | Below about 12 big blinds (up to about 14 with antes), shoving is usually better than a small raise you might have to fold. | Sizing, Line | [ ] | [ ] |  |
| 5.2.3-19 | Key takeaway | A shove wins when everyone folds and still has a chance to win when called. Winning the blinds and ante grows a 10-big-blind stack by about 25%. | Percentage, Line | [ ] | [ ] |  |
| 5.2.3-20 | Key takeaway | Shove more hands from later seats, and call shoves with far fewer hands than you would shove yourself. | Line | [ ] | [ ] |  |
| 5.2.3-21 | Myth / truth | Myth: Shoving king-eight or ace-three on the button with 10 big blinds is reckless. Truth: Shove-or-fold charts show these are profitable shoves in that spot. Folding them and letting the blinds shrink your stack is usually the bigger mistake. | Sizing, Line | [ ] | [ ] |  |
| 5.2.3-22 | Beginner trap | Calling a 10-big-blind shove with every hand you would shove yourself. Shoving earns folds. Calling does not. | Line | [ ] | [ ] |  |
| 5.2.3-23 | Pro tip | Practice short-stack spots in the Smarter.Poker tournament training games until the seat-by-seat lists feel familiar. | Claim | [ ] | [ ] |  |

#### Lesson 5.2.4: Understand the Money Bubble

- **Context and assumptions:** Four players left, three paid, payouts 50/30/20, stacks 3,000 (hero) / 4,500 / 2,000 / 500. ICM (Malmuth-Harville).
- **Math source:** ICM equities (`icmEquities`): hero 30.8 now, 40.6 after winning, 0 after losing. Break-even = (now - lose) / (win - lose) = 30.8 / 40.6 = 75.8% (`icmCallThreshold`). Four equal stacks: 65.2%. Verified independently for this packet.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.2.4-1 | Summary | Near the paid places, surviving can have value beyond your chip count. Stack sizes and the payout schedule can change the cost of a close call. | Line | [ ] | [ ] |  |
| 5.2.4-2 | Worked example | Six players remain and five places pay. Losing your whole stack has a different consequence from losing a small pot. Look at the other stacks first. | Claim | [ ] | [ ] |  |
| 5.2.4-3 | S1 What the Bubble Is: paragraph | In a cash game, doubling your chips doubles their value. In a tournament, it does not. Doubling your stack cannot win you more than first prize, but losing your stack drops your prize to nothing. | Claim | [ ] | [ ] |  |
| 5.2.4-4 | S2 Turning Chips Into Prize Value: paragraph | Players use a model called ICM, short for Independent Chip Model, to estimate what each stack is worth in prize money. Here is an example with four players left, three places paid, and a prize pool of 100 units split 50, 30 and 20. | Claim | [ ] | [ ] |  |
| 5.2.4-5 | S2 Turning Chips Into Prize Value: bullet | Today: You have 3,000 chips, worth about 30.8 units. Even the 500-chip short stack is worth about 7.6 units just by staying alive. | Claim | [ ] | [ ] |  |
| 5.2.4-6 | S2 Turning Chips Into Prize Value: bullet | If you call the 4,500-chip big stack’s all-in and win: You grow to 6,000 chips, worth about 40.6 units, a gain of about 9.8. | Line | [ ] | [ ] |  |
| 5.2.4-7 | S2 Turning Chips Into Prize Value: bullet | If you call and lose: You finish fourth with nothing, a loss of about 30.8 units. | Line | [ ] | [ ] |  |
| 5.2.4-8 | S2 Turning Chips Into Prize Value: bullet | So you need to win about 75.8% of the time to break even on the call, not the 50% you would need for an even chip fight. | Percentage, Line | [ ] | [ ] |  |
| 5.2.4-9 | S2 Turning Chips Into Prize Value: math box | Break-even win rate = (value now − value if you lose) ÷ (value if you win − value if you lose) / Stacks 3,000 (you), 4,500, 2,000 and 500. Payouts 50/30/20. You face the 4,500 stack’s all-in. / Even chip fight: 50%. Bubble call: about 75.8%. With four equal stacks it would still be about 65.2%. | Percentage, Line | [ ] | [ ] |  |
| 5.2.4-10 | S3 How Each Stack Plays the Bubble: paragraph | The extra win rate you need is sometimes called the risk premium. It explains the plan for each stack size. | Claim | [ ] | [ ] |  |
| 5.2.4-11 | S3 How Each Stack Plays the Bubble: bullet | Big stack: Can raise and shove more often, because medium stacks cannot afford to call without very strong hands. | Line | [ ] | [ ] |  |
| 5.2.4-12 | S3 How Each Stack Plays the Bubble: bullet | Medium stack: Avoid close all-in fights with stacks that cover you, especially while a much shorter stack might be knocked out first. | Claim | [ ] | [ ] |  |
| 5.2.4-13 | S3 How Each Stack Plays the Bubble: bullet | Short stack (under about 8 big blinds): Do not wait until you run out. Look for a good spot to shove when everyone folds to you. | Sizing, Line | [ ] | [ ] |  |
| 5.2.4-14 | Key takeaway | Near the prizes, chips you lose cost you more prize value than the same chips won would add. | Claim | [ ] | [ ] |  |
| 5.2.4-15 | Key takeaway | In this lesson’s example, calling the big stack’s all-in needs about 75.8% to break even, compared with 50% in a plain chip fight. | Percentage | [ ] | [ ] |  |
| 5.2.4-16 | Key takeaway | Big stacks can press on the bubble. Medium stacks avoid close fights with stacks that cover them. | Claim | [ ] | [ ] |  |
| 5.2.4-17 | Myth / truth | Myth: On the bubble, a hand that wins 55% of the time against a big stack’s all-in is an easy call. Truth: A 55% hand would win chips on average, but on this bubble it loses prize value because the call needs about 75.8%. Folding can be correct. | Percentage, Line | [ ] | [ ] |  |
| 5.2.4-18 | Beginner trap | Calling off a comfortable medium stack with ace-jack or nines against the chip leader’s shove while two tiny stacks are about to be knocked out. | Line | [ ] | [ ] |  |
| 5.2.4-19 | Pro tip | Before a big bubble decision, look at the shortest stacks. The closer they are to being knocked out, the more careful a medium stack should be. | Claim | [ ] | [ ] |  |

#### Lesson 5.2.5: Adjust at a Final Table

- **Context and assumptions:** Final-table ICM heuristics; seat renaming as players bust.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.2.5-1 | Summary | With fewer players, the blinds reach you more often. Check who has the shorter stacks and how the next finishing place changes the prize. | Line | [ ] | [ ] |  |
| 5.2.5-2 | Worked example | At a four-person table, you post blinds more often than at a nine-person table. Recheck both the blind pressure and the next payout before acting. | Claim | [ ] | [ ] |  |
| 5.2.5-3 | S1 Pay Jumps: paragraph | When a very short stack is still in, medium stacks should avoid close all-in fights with bigger stacks until that short stack is knocked out. | Claim | [ ] | [ ] |  |
| 5.2.5-4 | S1 Pay Jumps: bullet | Chip leader: Put pressure on the medium stacks, who have the most to lose from a close fight. | Claim | [ ] | [ ] |  |
| 5.2.5-5 | S1 Pay Jumps: bullet | Medium stack with a short stack still in: Avoid marginal all-ins against bigger stacks, then open up again once the short stack is out. | Line | [ ] | [ ] |  |
| 5.2.5-6 | S2 Fewer Players Means More Hands: paragraph | As players are knocked out, the early seats disappear first. With four players left, the first player to act sits in what would be the cutoff at a full table, with only three players behind. Lesson 1.4.5 showed that fewer players behind means you can play more hands. | Claim | [ ] | [ ] |  |
| 5.2.5-7 | S2 Fewer Players Means More Hands: paragraph | The blinds also come around much faster, so waiting for premium hands costs more. | Claim | [ ] | [ ] |  |
| 5.2.5-8 | S2 Fewer Players Means More Hands: bullet | Five players: The first seat to act is the hijack, then the cutoff, button, small blind and big blind. | Claim | [ ] | [ ] |  |
| 5.2.5-9 | S2 Fewer Players Means More Hands: bullet | Four players: The first seat to act is the cutoff, then the button and the blinds. | Claim | [ ] | [ ] |  |
| 5.2.5-10 | S2 Fewer Players Means More Hands: bullet | Three players: The button acts first before the flop, then the small and big blind. | Claim | [ ] | [ ] |  |
| 5.2.5-11 | S2 Fewer Players Means More Hands: bullet | Two players: The button posts the small blind, acts first before the flop and last after it. Play many hands. | Claim | [ ] | [ ] |  |
| 5.2.5-12 | Key takeaway | Respect pay jumps while a short stack is still in, and press as the chip leader. | Claim | [ ] | [ ] |  |
| 5.2.5-13 | Key takeaway | With fewer players, early seats vanish, so open more hands from every seat. | Line | [ ] | [ ] |  |
| 5.2.5-14 | Key takeaway | With two players left, the bubble effect disappears and chip value becomes simple again. | Claim | [ ] | [ ] |  |
| 5.2.5-15 | Myth / truth | Myth: At a four-handed final table, the first player to act should still play a tight early-position range. Truth: With only three players behind, that seat is like the cutoff at a full table. Playing too tightly lets the fast blinds shrink your stack. | Claim | [ ] | [ ] |  |
| 5.2.5-16 | Beginner trap | Getting nervous about the prize jumps three-handed and folding almost every hand while others take your blinds. | Claim | [ ] | [ ] |  |

### Course 5.3: Manage Your Budget and Focus


#### Lesson 5.3.1: Set a Play Budget

- **Context and assumptions:** Real-money budget guidance; cash and MTT bankroll rules of thumb. Risk of ruin assumes a known 5BB/100 win rate and 80BB/100 standard deviation.
- **Math source:** Risk of ruin = exp(-2 x winrate x bankroll / sd^2) (`riskOfRuin(5, 80, 2000)` = 4.4%; 3,000BB = 0.9%).

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.3.1-1 | S1 Start With What You Can Afford to Lose: paragraph | Smarter.Poker uses play credits only, with no real-money gambling, so you can practice here without financial risk. The habits in this lesson are for the day you play a real-money game in a cardroom or online. Real-money gambling is for adults only. Most US cardrooms and casinos require players to be 21, some allow 18, and the rules differ by state and country, so check the local law before you play anywhere for money. | Line | [ ] | [ ] |  |
| 5.3.1-2 | S2 Buy-In Guidelines: paragraph | Players often keep a poker budget, called a bankroll, that is many times the size of one buy-in. Swings are large, so risking a big share of your budget in one session can end it on one bad night. | Sizing | [ ] | [ ] |  |
| 5.3.1-3 | S2 Buy-In Guidelines: bullet | Cash games: A common guideline is 20 to 30 buy-ins for the stakes you play. A 1/2 game with a 200 buy-in would call for 4,000 to 6,000. | Sizing, Line | [ ] | [ ] |  |
| 5.3.1-4 | S2 Buy-In Guidelines: bullet | Tournaments: A common guideline is 50 to 100 buy-ins or more, because only a few players finish in the prizes and long stretches without a prize are normal. | Sizing | [ ] | [ ] |  |
| 5.3.1-5 | S2 Buy-In Guidelines: math box | Chance of losing the whole bankroll, for a strong winning player / A player who wins 5 big blinds per 100 hands on average, with typical swings, keeping 20 buy-ins vs 30 buy-ins / About 4.4% with 20 buy-ins and 0.9% with 30. A player who is not yet winning will lose any bankroll over time. | Sizing, Percentage | [ ] | [ ] |  |
| 5.3.1-6 | S3 Guidelines Are Not Guarantees: paragraph | A comfortable budget has another benefit. When one buy-in is a small part of it, you can make the right call or bet without fear of the money, sometimes called playing with scared money. | Sizing, Line | [ ] | [ ] |  |
| 5.3.1-7 | Key takeaway | Common guidelines are 20 to 30 buy-ins for cash games and 50 to 100 or more for tournaments. | Sizing | [ ] | [ ] |  |
| 5.3.1-8 | Myth / truth | Myth: A winning player only needs 3 to 5 buy-ins, because they will win most sessions. Truth: Even strong players regularly lose 5 to 10 buy-ins in a row through normal bad luck. A small budget can run out before skill has time to show. | Sizing | [ ] | [ ] |  |
| 5.3.1-9 | Beginner trap | Moving up to higher stakes after losing two buy-ins to try to win them back quickly. That is called chasing losses. | Sizing | [ ] | [ ] |  |

#### Lesson 5.3.2: Expect Ups and Downs

- **Context and assumptions:** Variance illustration: 5BB/100, 80BB/100 standard deviation, normal approximation; 30 hands per hour live.
- **Math source:** After N hands: mean = 5 x N/100, sd = 80 x sqrt(N/100), 95% band = mean +/- 1.96 sd, P(behind) = Phi(-mean/sd) (`sampleOutcome`): 10,000 hands -> 500 +/- 1,568, behind 26.6%; 100,000 -> behind 2.4%. AA vs KK: kings win about 18%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.3.2-1 | S1 Favorites Lose Often: paragraph | The short-term ups and downs of poker are called variance. A coin that lands heads 55% of the time is a good bet, but in ten flips you could easily see more tails than heads. Poker works the same way. | Percentage, Line | [ ] | [ ] |  |
| 5.3.2-2 | S1 Favorites Lose Often: bullet | Aces against kings before the flop: The kings still win about 18% of the time, a little less than 1 time in 5. | Percentage | [ ] | [ ] |  |
| 5.3.2-3 | S1 Favorites Lose Often: bullet | A flush draw on the flop: It completes by the river about 35% of the time, so your top pair loses to it about 1 time in 3. | Percentage | [ ] | [ ] |  |
| 5.3.2-4 | S2 Even Over Many Hands: paragraph | Players measure results in big blinds won per 100 hands. Here is what happens to a strong player who wins 5 big blinds per 100 hands on average, with typical swings. | Sizing | [ ] | [ ] |  |
| 5.3.2-5 | S2 Even Over Many Hands: bullet | After 10,000 hands (roughly 330 hours of live play): They expect to be up 500 big blinds, but results commonly land anywhere from -1068 to +2068. They are still behind about 26.6% of the time. | Sizing, Percentage | [ ] | [ ] |  |
| 5.3.2-6 | S2 Even Over Many Hands: bullet | After 100,000 hands: The chance of being behind falls to about 2.4%. | Percentage | [ ] | [ ] |  |
| 5.3.2-7 | S2 Even Over Many Hands: math box | Chance a strong winning player is still behind / Wins 5 big blinds per 100 hands on average, with typical swings / After 10,000 hands: about 26.6%. After 100,000 hands: about 2.4%. | Sizing, Percentage | [ ] | [ ] |  |
| 5.3.2-8 | S3 Why Luck Keeps Games Going: paragraph | In chess, a beginner almost never beats a master, so beginners rarely keep playing masters. In poker, anyone can win on a given night. That luck keeps games lively, and it is why good decisions only show their value over a long time. | Claim | [ ] | [ ] |  |
| 5.3.2-9 | Key takeaway | Strong hands lose often. Aces lose to kings about 1 time in 5. | Percentage | [ ] | [ ] |  |
| 5.3.2-10 | Key takeaway | Even a strong player can be behind after 10,000 hands, about 26.6% of the time in this lesson’s example. | Percentage | [ ] | [ ] |  |
| 5.3.2-11 | Beginner trap | Making angry changes after two bad beats, such as calling everything or refusing to play strong draws at a good price. | Claim | [ ] | [ ] |  |

#### Lesson 5.3.3: Review the Decision

- **Context and assumptions:** Decision review framework; no numeric strategy beyond price checks.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.3.3-1 | Worked example | You called on the turn with good odds but missed on the river. Review the price and the cards left to come at the moment you called. | Claim | [ ] | [ ] |  |
| 5.3.3-2 | S1 Decisions and Results Are Different: paragraph | Each hand has two parts: the decision you made and the result you got. They do not always match. Judging a decision only by its result is called results-oriented thinking, and it slows learning. | Claim | [ ] | [ ] |  |
| 5.3.3-3 | S1 Decisions and Results Are Different: bullet | Bad decision, bad result: You call a big raise with a weak hand and lose. Note the mistake and fix it. | Line | [ ] | [ ] |  |
| 5.3.3-4 | S1 Decisions and Results Are Different: bullet | Bad decision, good result: You call a huge bet with a 4-out draw at a terrible price and hit on the river. This is the most dangerous box, because winning makes the mistake feel right. | Line | [ ] | [ ] |  |
| 5.3.3-5 | S2 How to Grade a Hand: bullet | Did my bet have a purpose, value or bluff, and did my call pass the price check from Lesson 3.4.3? | Line | [ ] | [ ] |  |
| 5.3.3-6 | Myth / truth | Myth: If I folded jacks to a very tight player’s four-bet and a jack came on the flop, my fold was a mistake. Truth: You could not know the flop. Against a range of mostly aces and kings, the fold was sound. | Line | [ ] | [ ] |  |
| 5.3.3-7 | Beginner trap | Asking to see the cards that would have come after you folded, called rabbit hunting, and then blaming yourself for cards you could not have known. | Claim | [ ] | [ ] |  |

#### Lesson 5.3.4: Know When to Pause

- **Context and assumptions:** Tilt and responsible-gambling guidance. The 1-800-GAMBLER helpline text is fixed wording and is not for strategy review.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.3.4-1 | Worked example | You notice you want to raise the next hand just to win back the last pot. Use the sit-out button and take a break before another decision. | Line | [ ] | [ ] |  |
| 5.3.4-2 | S1 Four Kinds of Tilt: bullet | Bad-beat tilt: You lose a big pot to a lucky card and feel the chips are owed back to you. This leads to angry bluffs and loose calls. | Line | [ ] | [ ] |  |
| 5.3.4-3 | S3 When Playing Stops Being Fun: paragraph | Poker for real money is gambling. Only play with money you can afford to lose, and never with money meant for rent, bills, food or savings. A limit only works if you set it before you sit down and keep it when you are losing. Real-money gambling is also for adults only: most US cardrooms and casinos require players to be 21, and some allow 18, so check the local law. Smarter.Poker itself uses play credits only. | Line | [ ] | [ ] |  |
| 5.3.4-4 | S3 When Playing Stops Being Fun: paragraph | Some signs that play has become a problem: chasing losses, hiding how much you play or spend, borrowing to play, or feeling unable to stop. If any of these sound familiar, or you are worried about someone close to you, talk to someone. In the United States, the National Problem Gambling Helpline is free and open 24 hours a day: call 1-800-GAMBLER, text 800GAM, or chat at ncpgambling.org/chat. Outside the United States, search for the problem gambling helpline in your country. | Line | [ ] | [ ] |  |
| 5.3.4-5 | Key takeaway | Only play with money you can afford to lose. If play stops being fun or feels hard to control, free help is available at 1-800-GAMBLER. | Claim | [ ] | [ ] |  |
| 5.3.4-6 | Beginner trap | Winner’s tilt: loosening up after a good first hour because “I’m playing with profit,” then giving it all back. | Claim | [ ] | [ ] |  |

#### Lesson 5.3.5: Prepare and Reflect

- **Context and assumptions:** Session routine.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.3.5-1 | Summary | Before playing, pick one skill to practice. After the session, write down one hand you would like to understand better. | Claim | [ ] | [ ] |  |
| 5.3.5-2 | Worked example | Before sitting down, choose one goal, such as checking the amount to call. Afterwards, find one hand where that habit made a difference. | Line | [ ] | [ ] |  |
| 5.3.5-3 | S1 A Five-Minute Warm-Up: bullet | Check yourself: Are you rested, fed and calm? If you are exhausted, angry or distracted, skip the session or do some practice drills instead. | Line | [ ] | [ ] |  |
| 5.3.5-4 | S1 A Five-Minute Warm-Up: bullet | Pick one focus: Choose one habit for today, such as “fold weak hands from early seats” or “count the pot before every call.” One clear goal is easier to practice than several vague ones. | Line | [ ] | [ ] |  |
| 5.3.5-5 | S1 A Five-Minute Warm-Up: bullet | Warm up: Try a few quick spots in Smarter.Poker training, such as starting hands or pot odds. | Claim | [ ] | [ ] |  |
| 5.3.5-6 | S1 A Five-Minute Warm-Up: bullet | Set your limits: Choose a stop time and the stop-loss from Lesson 5.3.4 before the first hand. | Claim | [ ] | [ ] |  |
| 5.3.5-7 | S2 During and After the Session: paragraph | About every 30 minutes, ask yourself: “Am I still thinking through each decision, or am I playing on autopilot?” | Claim | [ ] | [ ] |  |
| 5.3.5-8 | S2 During and After the Session: bullet | Pick two or three hands where you were unsure. You will learn how to record them in Lesson 5.4.2. | Claim | [ ] | [ ] |  |
| 5.3.5-9 | Key takeaway | Before you play: check how you feel, pick one focus and set your limits. | Line | [ ] | [ ] |  |
| 5.3.5-10 | Key takeaway | During play: check every 30 minutes that you are still thinking, not on autopilot. | Line | [ ] | [ ] |  |
| 5.3.5-11 | Myth / truth | Myth: Getting better at poker takes hours of study every night. Truth: A short warm-up and an honest review of a few hands after each session add up quickly. | Claim | [ ] | [ ] |  |

### Course 5.4: Review Hands and Play for Real


#### Lesson 5.4.1: Use a Hand Checklist

- **Context and assumptions:** Course checklist (summary of Phases 3-5).
- **Math source:** Pot-odds cheat numbers as 3.4.3.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.4.1-1 | Summary | Before acting, check your seat, the price, the pot and the hands that could beat you. Repeat the check whenever a new shared card arrives. | Line | [ ] | [ ] |  |
| 5.4.1-2 | Worked example | On the flop, say your position, your hand and the price aloud. On the turn, repeat the check with the new card before acting. | Line | [ ] | [ ] |  |
| 5.4.1-3 | S1 Before the Flop: paragraph | This checklist gathers the course into a few questions you can ask on every hand. You do not need fancy plays to do well against beginner and low-stakes players. Avoiding big mistakes is most of the job. | Claim | [ ] | [ ] |  |
| 5.4.1-4 | S1 Before the Flop: bullet | Where am I sitting? Early seats need stronger hands. Late seats can play more (Course 3.2). | Claim | [ ] | [ ] |  |
| 5.4.1-5 | S1 Before the Flop: bullet | What happened before me? Folds, limps or a raise change what you need (Course 3.3). | Line | [ ] | [ ] |  |
| 5.4.1-6 | S1 Before the Flop: bullet | Is my hand good enough for this seat and this action? If everyone folded to you, raise or fold rather than limp. Avoid weak hands that are easily dominated, such as king-eight facing a raise. | Line | [ ] | [ ] |  |
| 5.4.1-7 | S1 Before the Flop: bullet | How deep are the stacks? Count your stack and your opponent’s in big blinds. | Claim | [ ] | [ ] |  |
| 5.4.1-8 | S2 On Every New Card: bullet | What do I have now, and what could beat me? Read the board for pairs, straights and flushes (Course 4.1). | Claim | [ ] | [ ] |  |
| 5.4.1-9 | S2 On Every New Card: bullet | What does it cost? Compare the call with the pot. Cheat numbers: a one-third pot bet needs you to win 20% of the time, half pot 25%, two-thirds pot 28.6% and a full pot bet 33.3%. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.4.1-10 | S2 On Every New Card: bullet | Who am I playing against? Adjust for calling stations, nits and maniacs (Course 5.1). | Claim | [ ] | [ ] |  |
| 5.4.1-11 | S2 On Every New Card: bullet | Why would I bet? Name a worse hand that calls (value) or a better hand that folds (bluff). If you cannot name either, check (Course 4.2). | Line | [ ] | [ ] |  |
| 5.4.1-12 | S3 Three Habits That Win the Most: bullet | Start with good hands: Tighter starting hands keep you out of trouble. | Claim | [ ] | [ ] |  |
| 5.4.1-13 | S3 Three Habits That Win the Most: bullet | Bet your strong hands: Let weaker hands pay you, especially calling stations. | Line | [ ] | [ ] |  |
| 5.4.1-14 | S3 Three Habits That Win the Most: bullet | Respect big raises: When a quiet player suddenly raises big, one pair is often beaten (Lesson 4.3.5). | Line | [ ] | [ ] |  |
| 5.4.1-15 | Key takeaway | Before the flop, check your seat, the action before you, your hand and the stacks. | Line | [ ] | [ ] |  |
| 5.4.1-16 | Key takeaway | On every new card, check your hand, what could beat you, the price, your opponent and the purpose of any bet. | Line | [ ] | [ ] |  |
| 5.4.1-17 | Key takeaway | Start with good hands, bet your strong ones and respect big raises. | Line | [ ] | [ ] |  |
| 5.4.1-18 | Beginner trap | Abandoning solid fundamentals to copy wild bluffs from televised high-stakes games. | Line | [ ] | [ ] |  |
| 5.4.1-19 | Pro tip | Keep this checklist in your Pocket Cheat Sheet and read it during your warm-up until the questions come automatically. | Claim | [ ] | [ ] |  |

#### Lesson 5.4.2: Record a Hand

- **Context and assumptions:** Hand-recording example, 1/3 blinds, 300-chip stacks.
- **Math source:** Pot arithmetic only: 12 + 12 + 1 = 25; 25 + 18 + 18 = 61.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.4.2-1 | Summary | Write down the positions, stack sizes, cards and actions in order. Include the amount of each bet so you can reconstruct your decision later. | Line | [ ] | [ ] |  |
| 5.4.2-2 | Worked example | Record “button raises to 6, big blind calls.” This preserves both who acted and the amount. “I had a big pot” leaves too little to review. | Sizing, Line | [ ] | [ ] |  |
| 5.4.2-3 | S1 Record the Action in Order: paragraph | A good hand note takes about 15 seconds to write between hands. Here is a full example. | Claim | [ ] | [ ] |  |
| 5.4.2-4 | S1 Record the Action in Order: paragraph | The blinds are 1 and 3. You and the big blind start with 300 chips each. You raise to 12 from the cutoff with the ace of hearts and queen of diamonds. The big blind calls and everyone else folds. | Sizing, Line | [ ] | [ ] |  |
| 5.4.2-5 | S1 Record the Action in Order: paragraph | The pot is 25 chips, counting the folded small blind. The flop is queen of spades, nine of spades and four of diamonds. The big blind checks. You bet 18 and the big blind calls. The pot is now 61. | Sizing, Line | [ ] | [ ] |  |
| 5.4.2-6 | S2 Stop the Note at Your Decision: paragraph | The turn is the two of clubs. The big blind checks, you bet 45 and the big blind raises to 135. It costs 90 more to call. Your note now contains enough information to replay that decision. | Sizing, Line | [ ] | [ ] |  |
| 5.4.2-7 | S2 Stop the Note at Your Decision: bullet | Include the stakes, both stacks, the seats, your cards, the board and the amount of each bet. | Line | [ ] | [ ] |  |
| 5.4.2-8 | S2 Stop the Note at Your Decision: bullet | Write a raise as its total, such as “raises to 135.” | Line | [ ] | [ ] |  |
| 5.4.2-9 | S2 Stop the Note at Your Decision: bullet | Add a short note on the opponent, such as “quiet, rarely raises.” | Line | [ ] | [ ] |  |
| 5.4.2-10 | Key takeaway | Record the stakes, starting stacks, seats, cards and actions in order. | Claim | [ ] | [ ] |  |
| 5.4.2-11 | Key takeaway | Log the hands where you were unsure, not just the biggest pots. | Claim | [ ] | [ ] |  |
| 5.4.2-12 | Myth / truth | Myth: The winner and the size of the final pot tell the whole story. Truth: Bet sizes and stack sizes at the time tell you which choices each player had. | Line | [ ] | [ ] |  |
| 5.4.2-13 | Beginner trap | Writing “big raise” without an amount makes it hard to work out the price later. | Line | [ ] | [ ] |  |

#### Lesson 5.4.3: Practice Five Common Decisions

- **Context and assumptions:** Five practice hands, mostly heads-up cash at 100BB.
- **Math source:** Hand 1: 12 / 46 = 26.1% versus price 10 / 50 = 20%. Hand 2: c-bet 1.8 into 5.5, break-even 1.8 / 7.3 = 24.7%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.4.3-1 | Summary | Work through five hands and choose an action before reading the explanation. In each one, name the price or the weaker hand that could call you. | Line | [ ] | [ ] |  |
| 5.4.3-2 | S1 Hand 1: A Draw and a Price: paragraph | You have A♥ 5♥ on K♥ 9♦ 4♥ 2♣. The pot was 30 big blinds and your opponent bets 10. Calling 10 would make the pot 50, so you need to win 20% of the time to break even if there is no more betting. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.4.3-3 | S1 Hand 1: A Draw and a Price: math box | Hand 1: count cards that complete a flush or a straight / Four hearts are visible. Count the nine remaining hearts and only the three non-heart threes, since the three of hearts already counts. / 12 of 46 unseen cards complete a flush or straight, about 26.1%. The chance of completing a draw and the chance of winning the pot can differ. | Percentage | [ ] | [ ] |  |
| 5.4.3-4 | S2 Hand 2: A Small Bet on a Dry Flop: paragraph | You raise A♠ J♦ from the hijack to 2.5 big blinds and the big blind calls. The pot is 5.5. The flop is K♦ 7♣ 2♠: no flush draw and few straight draws. | Sizing, Line | [ ] | [ ] |  |
| 5.4.3-5 | S2 Hand 2: A Small Bet on a Dry Flop: paragraph | You missed, but the big blind often missed too. A small bet of about one-third pot (1.8) only needs them to fold 25% of the time to break even, and many of their hands will fold. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.4.3-6 | S3 Hand 3: Three of a Kind on a Busy Board: paragraph | You call a raise on the button with 8♥ 8♣. The flop is J♠ 9♠ 8♦, and you have three eights. The raiser bets 4 into 6.5. | Line | [ ] | [ ] |  |
| 5.4.3-7 | S3 Hand 3: Three of a Kind on a Busy Board: paragraph | Raise. Jacks, nines, straight draws and spade draws may all call, and the next card could complete a draw. Building the pot now gets paid by those hands. Some hands, such as queen-ten, already beat you, so watch how the opponent responds. | Line | [ ] | [ ] |  |
| 5.4.3-8 | S4 Hands 4 and 5: Keep the Pot Small, Then Bet the River: paragraph | Hand 4: You open Q♠ T♠ on the button and the big blind calls. The flop is Q♦ 8♣ 3♠. You bet small and get called. The turn is the 4♥ and the big blind checks. Checking back keeps the pot manageable with top pair and a medium kicker, as Lesson 4.3.4 taught. | Sizing, Line | [ ] | [ ] |  |
| 5.4.3-9 | S4 Hands 4 and 5: Keep the Pot Small, Then Bet the River: paragraph | Hand 5: The river is the 2♦ and the big blind checks again. Ace-five and six-five now make straights, but weaker queens, eights and small pairs can still call. A medium value bet of about half the pot is reasonable. If this passive player suddenly raises, fold. | Sizing, Line | [ ] | [ ] |  |
| 5.4.3-10 | Key takeaway | Hand 1: Count only unseen cards that help, then compare that chance with the price. | Claim | [ ] | [ ] |  |
| 5.4.3-11 | Key takeaway | Hand 2: On a dry flop the preflop raiser can often win with a small bet. | Line | [ ] | [ ] |  |
| 5.4.3-12 | Key takeaway | Hands 3 to 5: Build the pot with strong hands on busy boards, keep it small with medium hands, and look for a river value bet when worse hands can call. | Line | [ ] | [ ] |  |
| 5.4.3-13 | Myth / truth | Myth: Every poker hand needs its own memorized answer. Truth: These five hands used the same few ideas: the price of a call, board texture, betting for value and keeping the pot small with medium hands. | Line | [ ] | [ ] |  |
| 5.4.3-14 | Beginner trap | Just calling the flop with three eights on J♠ 9♠ 8♦ and letting a spade or a ten arrive for free. | Claim | [ ] | [ ] |  |

#### Lesson 5.4.4: Practice Five New Situations

- **Context and assumptions:** Hands 6-8 cash (multiway, calling station, tight-passive), hands 9-10 tournament (10BB shove; ICM bubble call from 5.2.4).
- **Math source:** Hand 9: 2.5 / 10 = 25% growth. Hand 10: ICM threshold 75.8%.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.4.4-1 | Summary | Compare how your choice changes against different opponents and stack sizes. A fold is a decision you can explain, too. | Line | [ ] | [ ] |  |
| 5.4.4-2 | Worked example | In one practice hand a frequent caller bets, and in another a selective player raises. Explain what new information each action gives you. | Line | [ ] | [ ] |  |
| 5.4.4-3 | S1 Hands 6 to 8: Read the Players: paragraph | These hands use Phase 4 and Course 5.1 together. | Claim | [ ] | [ ] |  |
| 5.4.4-4 | S1 Hands 6 to 8: Read the Players: bullet | Hand 6: You raise A♣ K♠ from an early seat and three players call. The flop is T♦ 8♥ 6♦ and it is checked to you. Check. With three opponents on a connected board, someone probably has a pair or a strong draw, and a bluff needs all three to fold. | Line | [ ] | [ ] |  |
| 5.4.4-5 | S1 Hands 6 to 8: Read the Players: bullet | Hand 7: Against a calling station, you hold A♦ J♣ on A♠ 9♣ 4♦ 6♥ 2♠. They called your flop and turn bets and check the river. Bet big for value. Weaker aces and nines will often call. | Line | [ ] | [ ] |  |
| 5.4.4-6 | S1 Hands 6 to 8: Read the Players: bullet | Hand 8: You hold K♠ K♥ on Q♦ 8♣ 5♠ 3♥ with deep stacks. A tight, passive player called your flop bet, then check-raises your turn bet. Folding is often right. This player rarely raises without two pair or three of a kind. | Line | [ ] | [ ] |  |
| 5.4.4-7 | S2 Hands 9 and 10: Tournament Spots: paragraph | These two hands use Course 5.2. | Claim | [ ] | [ ] |  |
| 5.4.4-8 | S2 Hands 9 and 10: Tournament Spots: bullet | Hand 9: In a tournament with a big blind ante, everyone folds to you on the button with K♥ 8♥ and 10 big blinds. Shove. Winning the 2.5 big blinds in the middle grows your stack by 25%, and if called you still see all five cards. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.4.4-9 | S2 Hands 9 and 10: Tournament Spots: bullet | Hand 10: Four players remain and three are paid. You have 3,000 chips in the big blind, a short stack has 500, and the 4,500-chip chip leader shoves from the button. You hold A♦ J♠. Fold. Ace-jack would be a fine call in a plain chip fight, but here you need to win about 75.8% of the time, and the short stack may be knocked out first. | Sizing, Percentage, Line | [ ] | [ ] |  |
| 5.4.4-10 | Key takeaway | Hands 6 and 7: Give up with nothing against several opponents, and bet big for value against a calling station. | Line | [ ] | [ ] |  |
| 5.4.4-11 | Key takeaway | Hand 8: A sudden raise from a tight, passive player can mean one pair, even kings, is beaten. | Line | [ ] | [ ] |  |
| 5.4.4-12 | Key takeaway | Hands 9 and 10: Shove short stacks from late seats, and fold close calls on the bubble when they need about 75.8%. | Percentage, Line | [ ] | [ ] |  |
| 5.4.4-13 | Myth / truth | Myth: Winning poker is mostly about big bluffs and amazing reads. Truth: Look at these hands again: most of the profit came from steady habits, such as giving up with nothing, value betting callers, folding to quiet players’ raises and respecting the bubble. | Line | [ ] | [ ] |  |
| 5.4.4-14 | Beginner trap | Calling with ace-jack in Hand 10 because it feels too strong to fold, and finishing fourth with nothing while the 500-chip stack reaches the prizes. | Line | [ ] | [ ] |  |

#### Lesson 5.4.5: Play Your First Real Session

- **Context and assumptions:** Graduation checklist for a first real-money session at the smallest available stakes.
- **Math source:** No formula.

| # | Where | Exact current wording | Type | OK | Change | Coach comment |
|---|---|---|---|---|---|---|
| 5.4.5-1 | Summary | Bring the whole course to one real game. Plan your budget, stakes and focus before you sit down, run your checklist on every hand, stop at your limits and review a few decisions afterward. | Claim | [ ] | [ ] |  |
| 5.4.5-2 | Worked example | Before a 1/2 cash game, you set aside money you can afford to lose, decide to stop after two hours or after losing one buy-in, and choose one focus: fold weak hands from early seats. You play, stop on time and write down two hands to review. | Sizing, Line | [ ] | [ ] |  |
| 5.4.5-3 | S1 The Whole Course in One Session: bullet | Phase 1: The cards, hand rankings, blinds, the deal, the five actions, chips in big blinds and where you sit. | Sizing | [ ] | [ ] |  |
| 5.4.5-4 | S1 The Whole Course in One Session: bullet | Phase 2: The language of the table, how to act clearly in a live game, good manners and what to expect on your first visit. | Claim | [ ] | [ ] |  |
| 5.4.5-5 | S1 The Whole Course in One Session: bullet | Phase 3: Which starting hands to play from each seat, what to do when someone raises, and how to work out the price of a call. | Line | [ ] | [ ] |  |
| 5.4.5-6 | S1 The Whole Course in One Session: bullet | Phase 4: Reading the flop, turn and river, betting with a purpose, and knowing when to slow down or fold. | Line | [ ] | [ ] |  |
| 5.4.5-7 | S1 The Whole Course in One Session: bullet | Phase 5: Reading opponents, tournament stacks, budgets, tilt and reviewing your hands. | Claim | [ ] | [ ] |  |
| 5.4.5-8 | S2 Before You Sit Down: bullet | Budget: Use the budget from Lesson 5.3.1. For a real-money game, it must be money you can afford to lose, never money meant for rent, bills, food or savings. | Claim | [ ] | [ ] |  |
| 5.4.5-9 | S2 Before You Sit Down: bullet | Game and stakes: Choose the smallest game that is available to you, where one buy-in is a small part of that budget. A cash game lets you leave between hands. A tournament needs several free hours. | Sizing | [ ] | [ ] |  |
| 5.4.5-10 | S2 Before You Sit Down: bullet | One focus: Pick one skill for the session, such as folding weak hands from early seats. | Claim | [ ] | [ ] |  |
| 5.4.5-11 | S2 Before You Sit Down: bullet | Readiness: Real-money poker is for adults only. Most US cardrooms and casinos require players to be 21, and some allow 18, so check the local law and bring photo ID. Everything you practiced on Smarter.Poker used play credits, never real money. If you are tired, upset or rushed, wait for another day. | Line | [ ] | [ ] |  |
| 5.4.5-12 | S3 At the Table: paragraph | Choose a comfortable table and watch a hand before you take your seat (Lesson 5.1.5). Then follow the same routine on every hand: | Claim | [ ] | [ ] |  |
| 5.4.5-13 | S3 At the Table: bullet | Run the hand checklist from Lesson 5.4.1 before every action. | Claim | [ ] | [ ] |  |
| 5.4.5-14 | S3 At the Table: bullet | Play tight from early seats and open more hands near the button, where you act last after the flop. | Line | [ ] | [ ] |  |
| 5.4.5-15 | S3 At the Table: bullet | Value bet your good hands against calling stations, and do not bluff them. | Line | [ ] | [ ] |  |
| 5.4.5-16 | S3 At the Table: bullet | Facing big, unexpected aggression without a strong hand, fold. A quiet player’s sudden raise usually means strength. | Line | [ ] | [ ] |  |
| 5.4.5-17 | S3 At the Table: bullet | Track the pot so you always know the price before you call. | Line | [ ] | [ ] |  |
| 5.4.5-18 | S3 At the Table: bullet | Say your action clearly, move your chips in one motion, and ask the dealer whenever you are unsure of a rule or the amount (Phase 2). | Claim | [ ] | [ ] |  |
| 5.4.5-19 | S4 When to Stop: paragraph | Stop when you reach your stop time or your stop-loss, whatever just happened. Stop early if you notice tilt: chasing a lost pot, acting fast, feeling angry, or feeling unbeatable after a big win (Lesson 5.3.4). | Claim | [ ] | [ ] |  |
| 5.4.5-20 | S4 When to Stop: paragraph | You can play well and still lose a session. Variance is real, and one session tells you almost nothing about your skill (Lesson 5.3.2). If playing stops being fun or feels hard to control, take a break. Lesson 5.3.4 lists free, confidential help. | Claim | [ ] | [ ] |  |
| 5.4.5-21 | S5 After the Session: bullet | Record two or three hands where you were unsure, using the format from Lesson 5.4.2. | Claim | [ ] | [ ] |  |
| 5.4.5-22 | S5 After the Session: bullet | Grade each one by the decision you made with what you knew, not by the result (Lesson 5.3.3). | Claim | [ ] | [ ] |  |
| 5.4.5-23 | Key takeaway | At the table, run your checklist on every hand, play tight from early seats, value bet callers and respect big raises. | Line | [ ] | [ ] |  |

## Reviewer sign-off

| Field | Entry |
|---|---|
| Reviewer name |  |
| Credentials / games coached |  |
| Date reviewed |  |
| Overall verdict (approve / approve with changes / needs rework) |  |
| Top three changes requested |  |

Return the marked-up packet to the Smarter.Poker Academy team. Changes are applied to the lesson source and re-checked by the automated content tests before release.
