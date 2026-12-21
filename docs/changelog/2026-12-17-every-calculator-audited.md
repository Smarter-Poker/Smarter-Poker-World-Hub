# Every Calculator On /tools Was Audited Against An Independent Reference

Date: 2026-12-17. Branch: audit/calculator-math.

## What happened

A site owner we asked for a link (Find Poker Tournaments) tested the satellite
calculator, found seat percentages that could not be right, and declined. He was
correct. The satellite tool was fixed first (see
2026-12-17-satellite-seat-math-is-exact-icm.md). Because the same habits that
produced that defect were visible elsewhere, every calculator was then audited:
six read-only audits compared each tool, on every surface it is published on,
with an independent reference (brute force, full enumeration, or the closed
form). Nearly every tool needed a change. 48 corrections are recorded,
and each one is published at /corrections.

## Why they broke: seven causes, not fifty

1. **No single place for the arithmetic.** A tool is published on up to five
   surfaces: the page, its Markdown twin for AI crawlers, the share card, the MCP
   tool and the stream command. Each was written with its own copy of the math.
   A later fix to one left the rest wrong, and nothing compared them.
2. **Curves fitted by eye under exact labels.** Where the real computation was
   hard (ICM, Nash push ranges, PKO bounty value, c-bet mixes) a formula was
   tuned until its output looked plausible and was then labelled Exact, Nash,
   GTO or ICM.
3. **Typed-in result tables.** Reference tables (matchup equities, outs odds,
   ladders, benchmark rows) were typed as numbers instead of being computed, so
   they could not follow the formula when it changed and were often wrong from
   the start.
4. **Tests that pinned the output.** The existing tests asserted whatever the
   code printed at the time. They protected the wrong numbers, and correcting a
   number meant a failing test, which discouraged correction.
5. **Link keys that did not match the reader.** Pages wrote one set of URL keys,
   and the Markdown route and share card read another, so a shared link silently
   fell back to defaults and described a different spot.
6. **Zero treated as missing.** `Number(x) || default` replaced a typed 0 (no
   ante, no rake, no outs) with the default.
7. **Facts with a shelf life typed in without a date.** The tax tool carried
   2024 brackets and the pre-2026 loss rule with nothing saying when they were
   checked. Catalogue copy (titles, feeds, embeds, crawler files) was likewise
   written apart from the tools and kept claims the tools never met.

## How each cause is now closed

| Cause | Guard |
| :--- | :--- |
| 1 | One module per tool in `src/lib/poker/tools/`; every surface imports it. `__tests__/calculators-share-one-source-of-truth.law.test.mjs` fails if a calculator has no module, if its page does not import it, or if no machine surface does. |
| 2, 3, 4 | `__tests__/calculator-audit-*.law.test.mjs` (twelve files) compare every tool with a reference written separately from the module: brute-force ICM, full board enumeration with a second evaluator, closed forms. Nash and matchup tables are produced by committed generators (`scripts/tools/generate-heads-up-nash.mjs`, `scripts/tools/generate-hand-matchup-equities.mjs`), each with `--check`. Anything that is not computed exactly is labelled a rule of thumb with its rule stated. |
| 5 | The law tests drive the Markdown route and share card with the keys the page writes. |
| 6 | Zero-input cases in the law tests, plus a source check that forbids `Number(x) || default` in a tool module. |
| 7 | The tax module carries the tax year, the date checked, its sources and a list of figures that are still unsettled, and the page prints them. Retired claims are listed in the source-of-truth law test and cannot return to catalogue copy. |
| All | Every tool page states its method, what it does not model, and how to report a wrong number (`__tests__/tool-pages-state-their-method.law.test.mjs`). A new calculator without a method entry, a module and a law test fails CI. |

## Adding or changing a calculator

1. Put the arithmetic in `src/lib/poker/tools/<slug>.mjs`. Import it everywhere.
2. Write the law test against a reference you did not derive from the module.
3. Add the method entry in `src/content/tools/methods/`.
4. If a published number changes, add a record in `src/content/corrections/`.

## Every correction

### Blind Structure Calculator: Finish Estimate, Target Hours And Colour-Up Schedule

- Pages: /tools/blind-structure-calculator
- Was: The Schedule Was A Fixed 18-Level Ladder. When It Never Reached The Finish Big Blind The Tool Reported The Last Row As The Finish: The 80-Player 30,000-Chip Preset Showed "Level 18 (~9.0 Hrs)" With 53 Big Blinds Still In Play. Target Hours Had No Control And No Effect. The Colour-Up Table Removed 100 Chips After Level 6 Although Level 8 Was 600/1,200. The Page, Markdown And MCP Tool Printed Three Different Schedules For A 10,000 Stack, And The Markdown Link Ignored The Stack, Level Length And Ante In The Address.
- Now: One Module Builds The Ladder For Every Surface: Blinds Grow From 100/200 To The Finish Big Blind Across Your Target Hours, And The Ladder Always Reaches The Finish Level (The 80-Player Preset At 10 Hours Finishes At Level 20 With 24 Big Blinds In Play). Target Hours Is A Control. Colour-Ups Are Derived From The Generated Levels. The Finish Rule (About 25 Big Blinds In Play) Is Labelled A Rule Of Thumb.
- Guard: `__tests__/calculator-audit-A2.law.test.mjs`

### Blind Vs Blind: Minimum Defence Frequency Corrected And The Chart Labelled A Rule Of Thumb

- Pages: /tools/blind-vs-blind-calculator
- Was: Minimum Defence Frequency Was Computed As 1.5 / (Size + 0.5): 42.9% Against A 3.0 Big Blind Open, 50.0% Against 2.5 And 60.0% Against 2.0. A Hand-Score Chart Was Presented As Solver-Backed, Its First Preset Was Labelled 42.8% While Its Own Grid Counted 58.5%, And The FAQ Said A 2.0 Big Blind Open Lays The Big Blind 3.5 To 1.
- Now: Minimum Defence Frequency Is Pot / (Pot + Risk) = 1.5 / (Size + 1): 37.5%, 42.9% And 50.0% For Those Three Sizes. Pot Odds Are 3 To 1, 2 To 1 And 1.8 To 1 For 2.0, 3.0 And 3.5 Big Blind Opens. The Chart Is Labelled An Approximate Rule Of Thumb With Its Rule Stated, And Every Label And Table Shows The Number The Chart Itself Counts (58.5% For The First Preset).
- Guard: `__tests__/calculator-audit-B1.law.test.mjs`

### Bubble Factor: !bf Returned Two Constants, And The Share Card Valued A Bust At $0

- Pages: /tools/bubble-factor-calculator
- Was: The !bf Command Answered 1.62x Or 1.94x For Any Stacks (!bf 40 25 Gave 1.62x And 61.8%; !bf 90 5 Also Gave 1.62x). The Share Card For A Covered Player (32 BB Against 50 BB, Others 22 And 8, Prizes $45,000 / $30,000 / $18,000 / $11,000) Showed 3.61x And 78.3% Because A Bust Was Valued At $0 Instead Of 4th-Place Money. The Markdown Link With Only Two Stacks Used Different Default Stacks And Prizes From The Page And Showed 1.32x Where The Page Shows 1.37x.
- Now: The Page Itself Was Already Exact And Is Unchanged In Its Numbers. !bf Now Computes ICM For The Stacks Typed On The Page Default Table And Names That Table (!bf 40 25 Gives 1.35x And 57.5%; !bf 90 5 Gives 1.01x And 50.4%). The Share Card Shows 2.23x And 69.0%. Every Surface Uses The Same Default Table, So The Two-Stack Link Shows 1.37x And 57.8%.
- Guard: `__tests__/calculator-audit-A2.law.test.mjs`

### Chop Calculator: The Markdown Table Was Typed In, And !chop Was Not ICM

- Pages: /tools/chop-calculator
- Was: The Markdown "Exact ICM Chop" Table For 500,000 / 300,000 / 200,000 Chips And $50,000 / $30,000 / $20,000 Showed $38,333.33 / $33,214.29 / $28,452.38 And Never Changed With The Stacks. The !chop Command Used A Power Curve Labelled ICM And Paid A 900,000-Chip Leader $53,700, More Than The $50,000 First Prize. The MCP Save Figure ($10,727.27 For The Leader In The Default 4-Handed Spot With A $3,000 Save) Was A Different Deal From The Page ($9,992). The Page Reference Row Gave A 55% Chip Leader 38.5% To 41.2% By ICM.
- Now: Every Surface Computes From One Module. The Table Reads $38,392.86 / $32,750.00 / $28,857.14 And Follows The Stacks You Pass. !chop Pays The 900,000-Chip Leader $47,947. The Save Deal Is Defined Once ($9,992.43 On Every Surface). The Reference Row Is Computed: A 55% Leader Gets 33.0% By ICM And 38.8% By Chip Chop.
- Guard: `__tests__/calculator-audit-A2.law.test.mjs`

### Heads-Up Push Or Fold Ranges Are Now A Computed Nash Equilibrium

- Pages: /tools/heads-up-push-fold-calculator
- Was: The Page Was Titled A Nash Solver But Ranked Hands With A Hand-Score Formula. At 10 Big Blinds With No Ante It Showed A 64.1% Push And A 45.4% Call, And At 19 Big Blinds And Above It Showed The Big Blind Folding Every Hand, Aces Included (0.0% Call At 20 Big Blinds). Its Reference Table, Share Card, AI Tool And Stream Command Each Used A Different Formula (74% To 75% Push At 10 Big Blinds).
- Now: Every Surface Reads One Generated Table: The Nash Equilibrium Of Heads-Up Push Or Fold For 1 To 20 Big Blinds, Computed By Fictitious Play Over Exactly Enumerated Equity. At 10 Big Blinds With No Ante It Is A 58.1% Push And A 37.3% Call; At 20 Big Blinds The Big Blind Calls 21.7%. Limp-Trap Figures Were Removed Because That Game Is Not Solved Here.
- Guard: `__tests__/calculator-audit-B1.law.test.mjs`

### ICM Calculator: Share Card Dropped Unpaid Players, And The PKO Panel Was Hand-Tuned

- Pages: /tools/icm-calculator
- Was: For A 5-Handed Bubble (25,000 / 20,000 / 18,000 / 15,000 / 12,000 Chips, $2,000 / $1,350 / $950 / $700) The Share Card And Markdown Scenario Cut The Table To Four Players And Showed Player 1 At $1,359.22. The PKO Bounty Chip Value (28.86 BB In The Example) And A "+30.26% Calling Range Widening" Came From Hand-Tuned Terms With No Estimate Label. The PKO Bubble Factor Matrix Received Bounties As $1, So The Bounty Slider Moved It From 1.968 To 1.962, And It Was Clamped At 5.00. Above 12 Players The MCP Tool Returned A Simulation As Exact ICM.
- Now: Every Surface Keeps All Players And Shows Player 1 At $1,204.08. The PKO Chip Value Is A Stated Chip EV Rule Of Thumb (33.33 BB In The Example, One Third Of A Starting Stack Per Starting Bounty) And Is Labelled An Estimate; The Widening Figure Is Removed. The Matrix Takes Bounties In Dollars (1.94 To 1.74 Across The Slider At A $50 Starting Bounty) With No Clamp (5.90 On The Satellite Preset). A Sampled Result Is Labelled A Simulation Estimate With Its 4,000 Trials.
- Guard: `__tests__/calculator-audit-A2.law.test.mjs`

### M-Ratio Calculator: Zone Colour At Exactly M 10 And M 20, And The Average Stack In Markdown

- Pages: /tools/m-ratio-calculator
- Was: The M, Effective M And Q Formulas Were Correct. At An Effective M Of Exactly 10 (20,000 Chips At 400/800/800, 10-Handed) The Page Said Orange Zone While The Share Card, Markdown, MCP Tool And Stream Command Said Yellow; Exactly 20 Had The Same Split. The Markdown Link Ignored The Page Average-Stack Parameter And Printed A Q-Ratio Of 0.69 For A 24,000 Stack Against A 60,000 Average.
- Now: One Rule Everywhere: A Boundary Value Belongs To The Higher Zone, So Exactly 10 Is Yellow And Exactly 20 Is Green. The Markdown Link Reads The Average Stack And Prints A Q-Ratio Of 0.40. An Ante Of 0 Is Kept As 0.
- Guard: `__tests__/calculator-audit-A2.law.test.mjs`

### MTT Grind Planner Guessed Your ITM Rate From ROI And Mislabelled The 100 ABI Card

- Pages: /tools/mtt-grind-planner
- Was: Probability Of Zero Cashes Used An ITM Rate Guessed From ROI By A Hidden Curve Under A Solver Badge: 14 Tournaments Showed 10.3%, 6.5% Or 3.5% For ROI 0, 22 Or 50. The "100 / 200 ABI" Card Multiplied By A Field Factor, Showing $6,078 Or $8,938 As "100 ABI" At $55 + 30% Bullets. A Freezeout Link With Bullets 0 And ROI 0 Reopened As 30% Bullets And 22% ROI ($1,001 And +$220 Instead Of $770 And $0).
- Now: ITM Rate Is An Input (Default 15%) And The Card Shows (1 - ITM) ^ Tournaments: 10.3% For 14 Tournaments At 15%, Whatever The ROI. The Card Shows Exactly 100 And 200 Effective ABIs ($7,150 / $14,300), With The Field-Size Adjustment As A Separate Labelled Rule Of Thumb. Zero Values In A Link Are Kept.
- Guard: `__tests__/calculator-audit-F1.law.test.mjs`

### Poker Tax Calculator Used 2024 Brackets And The Old 100% Loss Deduction

- Pages: /tools/poker-tax-calculator
- Was: The Bracket Table Was The Tax Year 2024 Single Filer Table (10% Up To $11,600, 12% Up To $47,150, 22% Up To $100,525, 24% Up To $191,950, 32% Up To $243,725, 35% Up To $609,350) With No Tax Year Stated. Gambling Losses Were Deducted In Full Up To Winnings, So A Player Who Won $10,000 And Lost $10,000 Showed $0 Of Taxable Gambling Income. The $5,000 Form W-2G Poker Tournament Threshold Was Shown Without Saying It Was Unconfirmed.
- Now: The Calculator Uses Tax Year 2026 Single Filer Brackets From The IRS Inflation Adjustments Release: 10% Up To $12,400, 12% Up To $50,400, 22% Up To $105,700, 24% Up To $201,775, 32% Up To $256,225, 35% Up To $640,600 And 37% Above. The $16,100 Single Filer Standard Deduction Is Stated But Not Applied. For Tax Years Beginning After December 31, 2025 Only 90% Of Gambling Losses Are Deductible And Never More Than Winnings, So Winning $10,000 And Losing $10,000 Leaves $1,000 Taxable. Backup Withholding Is 24% Per The IRS Form W-2G Instructions. The $5,000 Poker Tournament Form W-2G Threshold And The Self-Employment Tax Figures Are Listed As Unverified, And Every Surface Says To Confirm The 2026 Poker Threshold In IRS Publication 1099 Or The Current Form W-2G Instructions Because A $2,000 Minimum Threshold Took Effect For 2026 Payments. The Default Example Moves From $26,000 Net Taxable And $5,930 Of Tax To $28,200 And $6,354. Not Tax Advice.
- Guard: `__tests__/calculator-audit-E2.law.test.mjs`

### Poker Trip Planner Expense Rake Used Two Different Denominators

- Pages: /tools/poker-trip-planner
- Was: The Page Divided Travel Overhead By Total Action Including Re-Entry Bullets, While The Share Card, Markdown, Stream Command And MCP Tool Divided By Base Buy-Ins. The Default Trip ($2,980 Overhead, $12,000 Buy-Ins x 1.35 Bullets) Read 18.4% On The Page And 24.8% On Its Share Card. A Drive-In Link With Flight 0 And Hotel 0 Reopened As $480 And $165 A Night ($1,125 Overhead Instead Of $150). The Benchmark Table Was Typed In.
- Now: Every Surface Divides By Total Action Including Re-Entry Bullets And Says So In The Label: 18.4% Everywhere, Break-Even $19,180. Zero Values In A Link Are Kept. The Table Is Computed From The Four Presets.
- Guard: `__tests__/calculator-audit-F1.law.test.mjs`

### Push/Fold Calculator And Spot Pages: One Number Per Spot, And Only Heads-Up Is Called Nash

- Pages: /tools/push-fold-calculator, /tools/push-fold/10bb-sb-vs-bb-push-fold, /tools/push-fold/10bb-btn-push-fold
- Was: Numbers Labelled Exact Nash Came From A Curve Fitted To Typed-In Constants. For The Button At 10 Big Blinds With An Ante The Calculator Said 48.2%, The Spot Page 49.3%, The Markdown Twin 39.8% And The Stream Command About 44%. For Small Blind Vs Big Blind At 10 Big Blinds The Calculator Said A 64.8% Push And A 36.0% Call And The Spot Page 63.5% And 42.4%. A Shared Link With stack=15 And pos=SB Rendered 10 Big Blinds From The Button.
- Now: Small Blind Vs Big Blind Is The Heads-Up Nash Table: With A One Big Blind Ante At 10 Big Blinds, A 71.0% Push And A 53.2% Call. Every Other Seat Is Labelled An Approximate Single-Caller Chart, Not Nash (Button At 10 Big Blinds: 43.3%), And The Calculator, Spot Pages, Markdown, Share Card And Stream Command All Read The Same Module. Shared Links Open The Spot They Name.
- Guard: `__tests__/calculator-audit-B1.law.test.mjs`

### Rake Calculator Used A Hidden Factor And Ignored The Rake Percentage

- Pages: /tools/rake-calculator
- Was: Hourly Rake Was Pots Won x (Cap x 0.82 + Promo), A Factor Shown Nowhere. The Rake Percentage Input Was Never Used, So 10% And 2% Both Gave $24.22 Per Hour At $2/$5. A Promo Drop Of $0 Was Charged As $2 And A Cap Of $0 As $6. The MCP Tool Used 0.86 ($22.91) And The Markdown Page 1.00 ($28.00) For The Same Game, And The !rake Command Quoted $13.80 Per Hour For A Game Whose Own Formula Gave $16.96.
- Now: An Estimate Built Only From Inputs You Can See: Rake Per Raked Pot = Min(Average Raked Pot x Rake %, Cap) + Promo Drop, Times Hands Per Hour x Share Of Hands Raked, Split Equally Across The Players (Or Your Own Raked Pots Won). $2/$5 At 10% To $6 + $2, $80 Pots, 28 Hands, 70% Raked, 9 Players Is $17.42 Per Hour (12.44 BB/100); At 2% It Is $7.84; With No Promo Drop $13.07. Every Surface Prints The Same Figure.
- Guard: `__tests__/calculator-audit-D2.law.test.mjs`

### Satellite Calculator Seat Probabilities Were Not Exact ICM

- Pages: /tools/satellite-calculator
- Was: The Seat Percentage, Bubble Factor And Required Calling Equity Came From A Hand-Tuned Curve, Not From A Poker Model, And The Reference Table Was Typed In. On A Six-Player Table Paying Five Seats, The Table Showed A 30,000-Chip Stack At 15% To 28% Where Exact ICM Gives 56.9%. The Markdown Version, Share Card, MCP Tool And Stream Command Each Used A Different Formula.
- Now: Every Surface Uses One Module That Enumerates The Malmuth-Harville Model Exactly. You Can Enter Every Remaining Stack For An Exact Table, And The Page States Its Equal-Opponents Assumption When You Enter Only Your Own.
- Guard: `__tests__/satellite-seat-math-is-exact-icm.law.test.mjs`

### Session Planner Markdown Read BB Per Hour As Dollars, And The Benchmark Table Was Typed In

- Pages: /tools/session-planner
- Was: The Markdown Version Of The Page Read The Win Rate In Big Blinds Per Hour As Dollars Per Hour. For $2/$5 At 9 BB/Hr It Said Net $8.00/Hr And $9,216 A Year Where The Page Said $44.00/Hr And $50,688. The API Markdown Route Ignored The Link And Printed $44.50/Hr For Every Scenario. The Benchmark Table Was Typed In: Three Of Five Annual Figures Were $350 To $425 Off The Page Formula ($21,500 At $1/$2 Where The Formula Gave $21,850), And Two Rows Showed A 2.5 Buy-In Stop-Loss Where The Calculator Gives 3.0.
- Now: The Page, Markdown, Share Card And MCP Tool Use One Module. The Same Link Reads $44.00/Hr And $50,688 Everywhere. The Benchmark Table Is Generated By The Planner At 1,152 Hours ($21,888 At $1/$2, $50,688 At $2/$5), And The Stop-Loss And Bankroll Range Are Labelled As Rules Of Thumb.
- Guard: `__tests__/calculator-audit-F1.law.test.mjs`

### Straddle Calculator Steal Breakeven Counted Money That Was Not In The Pot

- Pages: /tools/straddle-calculator
- Was: The Steal Breakeven Added An Invented Table VPIP x 2 x Straddle Term To The Pot, Showing 50.4% At $2/$5/$10 Where The $17 Actually In The Pot Gives 59.5%. The MCP Tool Showed 63.8% For A Different, Unstated Raiser. Reference Tables Listed Typed-In Flop SPRs (5.5 To 6.5, About 11.5, About 6.2) That No Stated Line Reproduced, And The Shared-Link Markdown Ignored The Chosen Straddle Type, Ante And Player Count ($120 Pool And 4.88 SPR Where The Link Said 9 x $25 = $225 And 2.56).
- Now: Steal Breakeven = Risk / (Risk + Dead Money In The Pot) For A Stated Raise: A Straddler Raising To $35 Risks $25 To Win $17 And Needs 59.5% Folds. Limpers Are An Explicit Count. Flop SPR Examples Are Computed With The Players Stated: $2/$5 Opened To $15 Heads Up Is 30.78, Straddled To $10 And Opened To $30 Is 14.48 Heads Up And 7.64 Four Ways. Shared Links Honour Type, Ante And Players.
- Guard: `__tests__/calculator-audit-D2.law.test.mjs`

### Table Selection Calculator Graded One Table Four Different Ways And Called An Estimate A Projected Win Rate

- Pages: /tools/table-selection-calculator
- Was: The Page, Share Card, Markdown, MCP Tool And Stream Command Used Four Different Scoring Formulas. A $2/$5 Table With 3 Recreational Players, 150 BB Stacks And A $5 Rake Cap Was Graded B On The Page, C/D (45/100) On The Share Card, S-Tier (91/100) In Markdown And Chat, And A (77) By The MCP Tool. The Page Showed A Rule Of Thumb As "Projected Net Hourly Winrate" With No Sign It Was An Estimate.
- Now: Every Surface Uses One Rule And Shows It As A Rule-Of-Thumb Estimate With The Rule Written Beside The Number: That Table Reads 6.5 BB/Hr, Tier B, Everywhere. The 0-100 Score And Winrate Multiplier Are Retired.
- Guard: `__tests__/calculator-audit-F1.law.test.mjs`

### 3-Bet Pot Odds No Longer Subtract The Open Twice

- Pages: /tools/3bet-calculator
- Was: Pot Odds Offered To The Opener Were Too High: 35.7% For A 7.5 BB In-Position 3-Bet Over A 2.5 BB Open, And 39.5% For A 10 BB Out-Of-Position 3-Bet. The Reference Table Was Typed In (Pot Odds 29.4 / 33.3 / 31.9 / 35.7 / 32.3, MDF 40.0 / 33.3 / 36.4 / 31.0 / 35.0) And Matched Neither The Page Nor The Math. Shared Markdown Links Ignored The Page Inputs.
- Now: Pot Odds Are Call / (Pot Before The Call + Call): 30.3% (5 / 16.5) And 34.9% (7.5 / 21.5). The Table Is Generated: Pot Odds 30.3 / 34.9 / 31.3 / 34.5 / 32.3 And MDF 34.8 / 28.6 / 39.4 / 34.2 / 40.3. Sizes Are Labelled As A Standard Sizing Rule, Not Solver Output.
- Guard: `__tests__/calculator-audit-B2.law.test.mjs`

### Bankroll Buy-In Table Now Comes From The Risk Of Ruin Formula

- Pages: /tools/bankroll-calculator
- Was: The Reference Table Was Typed In And Disagreed With The Calculator Above It. 25 Buy-Ins Was Listed As 5% Risk Of Ruin For A 4.0 BB/100, 85 SD Player (The Formula Gives 6.28%), And 90 Buy-Ins As Under 1% For PLO4 (It Is 1.17%). Shared Links Using wr, sd And bi Rendered The Default 1.57% In Markdown.
- Now: Every Row Is Computed From The Winrate And Standard Deviation It States: 42 And 28 Buy-Ins For 6-Max, 15 And 10 For Live, 94 And 61 For PLO4, 126 And 82 For PLO5. Tournament Rows With No Formula Were Removed. A Shared 8 BB/100, 70 SD, 25 Buy-In Link Shows Under 0.05% Everywhere.
- Guard: `__tests__/calculator-audit-E1.law.test.mjs`

### PKO Bounty Chip Equivalent Is Now Computed From The Prize Split On Every Surface

- Pages: /tools/bounty-calculator
- Was: The Page Used A Fixed One Third Of A Starting Stack Whatever The Prize Split, And The Other Surfaces Used Different Formulas. For A $50 Bounty In A 50/50 Knockout With A 20,000 Stack The Page Showed 6,667 Chips, The Markdown Version 3,333 And The MCP Tool 10,000. The Stage Table Was Typed In And Did Not Match Any Formula (7,400, 14,800, 32,000 And 48,000 Chips).
- Now: Every Surface Computes Cash Won Now / Dollars Per Chip, Where A Chip Is Priced On The Regular Prize Pool Plus The Bounty Money Not Paid Out On Elimination. The Standard 50/50 Spot Is 6,667 Chips Everywhere, One Third Of A Starting Stack By Derivation, And It Changes When The Split Does (5,263 Chips With $70 Of Each Entry In The Regular Pool). The Table Is Generated, And The Page Has Inputs For Regular Pool Per Entry And The Share Paid Now.
- Guard: `__tests__/calculator-audit-B2.law.test.mjs`

### Bluff-Catching Share Card And Markdown Now Match The Calculator

- Pages: /tools/bluff-catching-calculator
- Was: The Share Card And Markdown Applied The Blocker Percent To Villain Bluffs While The Page Applied It To Value Hands. Pot 100, Bet 75, 18 Value, 14 Bluffs And 25% Blocker Showed 50.9% Bluffs And +52.27 On The Page But 36.8% And +17.11 On The Shared Link.
- Now: Every Surface Removes Value Combos With The Blocker Percent And Shows 50.9% Bluffs And +52.27, With The Same Defaults (14 Bluff Combos, 25% Blocker).
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Board Texture C-Bet Frequencies Relabelled As A Rule Of Thumb

- Pages: /tools/board-texture-analyzer
- Was: Hand-Tuned C-Bet Frequencies, A Hand-Tuned Connectedness Score And Equity Ranges Were Labelled GTO And Solver-Approved, And Five Surfaces Gave Five Different Answers. For A-K-7 Rainbow The Page Showed 90% Betting While Others Showed 75% Or 85%; The Page Table Showed 18 / 100 While Its Own Formula Gave 10 / 100.
- Now: Suit Texture, Pairing And Draw Density Are Exact Counts Over All 1,176 Holdings. The C-Bet Mix Is One Shared Rule Of Thumb, Labelled Approximate Guideline And Not Solver Output On Every Surface (A-K-7 Rainbow: About 10% Check, 80% Small, 10% Big Everywhere). Invented Equity Ranges Were Removed.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Hand Matchup Odds Pages Now Show Exact Enumerated Equities

- Pages: /tools/poker-odds-calculator, /learn/matchups
- Was: The Matchup Pages Carried Typed-In Win, Loss And Tie Figures Labelled Exact. 153 Of 175 Entries Changed When Regenerated By Full Enumeration. AKo Vs 22 Showed 49.23% Win And 49.56% Equity For Ace-King; AKs Vs AQo Showed 71.52 / 23.68 / 4.80; A3s Vs A Random Hand Showed 59.3%; 55 Vs KTs Showed Pocket Fives As The Favorite.
- Now: Every Figure Is Generated By Dealing Every Board For The Listed Cards. AKo Vs 22 Is 46.67% Win And 46.96% Equity; AKs Vs AQo Is 73.35 / 22.24 / 4.41; A3s Vs A Random Hand Is 58.22%; KTs Is A 50.22% Favorite Over 55 Averaged Across Suits. The One Sampled Entry (Omaha Against A Random Hand) Says So On The Page.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Stream Command And Assistant Matchup Lookups Corrected

- Pages: /tools/poker-odds-calculator, /learn/matchups
- Was: The Stream Command Quoted A Flush Draw At 19.6% On The Turn And An Open-Ended Draw At 17.4% (Those Are The River-Card Figures), And A JJ Vs AKs Lookup Returned The AQs Vs JJ Matchup. The Matchup Page Showed A Net Advantage Equal To The Gap Between Pot Shares, Twice The Real Net EV.
- Now: A 9-Out Draw Hits The Turn 19.1% And An 8-Out Draw 17.0%. JJ Vs AKs Returns JJ Vs AKs. Net EV With 50BB Each Is Half The Gap Between The Two Pot Shares (82% Vs 18% Is +32 BB, Not +64 BB).
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Multiway All-In Calculator Now Computes Side Pot Equity Instead Of Rescaling

- Pages: /tools/multiway-all-in-calculator
- Was: Side Pot Shares Were The Three-Way Equities Rescaled. With AA 35 BB, KK 80 BB And QQ 110 BB It Gave KK 54.27% Of The Side Pot And A Net EV Of -12.02 BB, Under An Exact Label. The Reference Table Was Typed In (AA / KK / QQ Shown As 67.2 / 17.8 / 15.0).
- Now: With Hole Cards Entered, All 1,370,754 Boards Are Dealt And Each Pot Goes To The Best Eligible Hand. KK Wins The Side Pot Against QQ 81.05% Of The Time And Has A Net EV Of +13.24 BB. The Table Shows 66.51 / 18.88 / 14.62. Typed Equities Need A Separate Side Pot Equity.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Outs Calculator No Longer Prices A Normal Flop Call With Two Cards To Come

- Pages: /tools/outs-calculator
- Was: On The Flop, The Two-Card Probability Was Compared With The Price Of A Single Call. With 9 Outs, A 100 Pot And A 50 Call It Showed 34.97% Against 33.33% Needed And Called It A +EV Direct Call Needing $0 Implied.
- Now: One Call Buys The Turn Card: 19.15% Against 33.33% Needed, So The Call Needs $111 More On Later Streets. The 34.97% Two-Card Figure Is Shown Only Under An Explicit All-In On The Flop Label.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### PLO Outs Table, Example Hands And Equity Claims Corrected

- Pages: /tools/plo-outs-calculator
- Was: A 13-Out Wrap Was Listed At 50.1% By The River (That Is The Miss Rate) And Described As 49% Equity Against A Set. Example Hands Did Not Have The Stated Outs (A 17-Out Example Had 13; A 24-Out Example Had 19). Non-Nut Outs Were Discounted By A Fixed 50%, And The Default Spot Printed A Max Call Of $1200, Which Was Just Pot x 10.
- Now: A 13-Out Draw Hits 49.9% By The River, And That Example Has 41.0% Equity Against Top Set Over All 820 Runouts. Out Counts Are Enumerated From The Cards (13, 17, 13, 20 And 19). Hit Probability Is No Longer Called Equity, No Discount Is Applied, And A Hit Rate Of 50% Or More Shows Any Size.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Pot Odds Table Bluff Column Corrected

- Pages: /tools/pot-odds-calculator
- Was: The Polarized River Bluff / Value Split Column Held Bet / (Pot + Bet), Which Is How Often A Bluff Must Work. A Pot-Sized Bet Showed 50.0% Bluffs / 50.0% Value And A Half-Pot Bet 33.3% Bluffs, Disagreeing With The Calculator Above It.
- Now: The Column Is Computed As Bet / (Pot + 2 x Bet): 33.3% Bluffs / 66.7% Value For A Pot-Sized Bet And 25.0% Bluffs For Half Pot. Entering 0 Outs Is No Longer Replaced By 9.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Showdown Judge Refuses Duplicate Cards And Fixes A Mislabelled Preset

- Pages: /tools/who-wins-calculator
- Was: A Board Of Five Aces Of Spades Was Accepted And Ruled Four Of A Kind. The Full House Over Full House Preset Gave Player 2 Four Eights. The Assistant Tool Ignored player1_cards And player2_cards And Judged Its Default Hands Instead.
- Now: Any Card Used Twice Is Refused With A Message. The Preset Is Queens Full Of Eights Against Kings Full Of Queens. Both Sets Of Input Names Are Read.
- Guard: `__tests__/calculator-audit-C1.law.test.mjs`

### Geometric Bet Calculator Labelled Alpha As The Balanced Bluff Ratio

- Pages: /tools/geometric-bet-calculator
- Was: G / (1 + G), The Fold Frequency A Bluff Needs, Was Shown As The Balanced Bluff Ratio: 50.0% For A Pot-Sized Bet And 51.6% For The Default Spot. The Markdown Route Ignored The 2-Street Mode And Showed 106.8% Instead Of 227.7%.
- Now: Balanced Bluff Share Of The Betting Range Is G / (1 + 2G): 33.3% For A Pot-Sized Bet And 34.1% For The Default Spot. Alpha Is Shown Separately Under Its Own Name, And Shared Links Keep Their Mode.
- Guard: `__tests__/calculator-audit-D1.law.test.mjs`

### Home Game Director Payouts Now Fit The Field And Add Up To The Prize Pool

- Pages: /tools/home-game-director
- Was: A 2-Player Game Was Shown Three Paid Places (A $100 Pool Paid 50 / 30 / 20). Each Place Was Rounded Alone, So 69 Of 195 Tested Pools Were Off By $1: 3 Players At $15 Paid 23 + 14 + 9 = $46 From A $45 Pool. A Freezeout Link With Rebuys=0 Reopened As 3 Rebuys, And The Share Card Said $900 Where The Page Said $800.
- Now: Heads-Up The Winner Takes All, 3 Players Pay 2 Places (65 / 35), 4 To 14 Pay 3 (50 / 30 / 20), 15 Or More Pay 4 (45 / 27 / 16 / 12). Amounts Use Largest-Remainder Rounding: 3 Players At $15 Pay 29 + 16 = $45. Zero Rebuys Stay Zero, And Page, Share Card And Markdown Share One Set Of Defaults ($800).
- Guard: `__tests__/calculator-audit-F2.law.test.mjs`

### Royal Flush Odds Are Now Labelled For 5 Cards And 7 Cards Separately

- Pages: /tools/home-game-kit
- Was: The Hand Rankings Card Showed "Royal Flush 1 In 649,740 (7-Card)". 649,740 Is The 5-Card Figure. Three Neighbouring 7-Card Figures Were Slightly Off: Straight Flush 3,590, Flush 33.0, Straight 21.7.
- Now: Two Columns Counted From The Deck: 5 Cards Dealt (Royal Flush 1 In 649,740) And Best 5 Of 7 (4,324 Of 133,784,560 Hands, 1 In 30,940). 7-Card Straight Flush 1 In 3,591, Flush 1 In 33.1, Straight 1 In 21.6.
- Guard: `__tests__/calculator-audit-F2.law.test.mjs`

### Home Game Chip Tubes Now Add Up To The Buy-In They Name

- Pages: /tools/home-game-kit
- Was: The $0.25/$0.50 "$50 Buy-In" Tube Was 12 x $0.25 + 17 x $1 + 4 x $5 = $40. The Markdown Version Listed Different Tubes, One Needing 208 Red Chips From 200. A 300-Chip Set For 10 Players Showed 395 Recommended Chips And No Shortfall. T25,000 Was Labelled 250 BB.
- Now: The Tube Is Solved As 12 x $0.25 + 17 x $1 + 6 x $5 = $50, And Page, Markdown And MCP Use The Same Solver. The Case Split Always Adds Up To The Case; 10 Players On A 300-Chip Set Reads 60 Chips Short, Seats 8 At Most. T25,000 Is 125 BB At 100/200.
- Guard: `__tests__/calculator-audit-F2.law.test.mjs`

### Isolation Raise Sizing Is One Rule On Every Surface

- Pages: /tools/iso-calculator
- Was: For 2 Limpers Out Of Position In A Live Game The Page Showed 7.5 BB (Pot 16.5, SPR 5.61) While The MCP Tool Showed 7.0 BB (Pot 15.5, SPR 6.00). The Stream Command Showed A 11.5 BB Pot And SPR 8.3 Where The Page Showed 10.5 And 9.05. Table Rows Were Typed In: 3 Limpers Out Of Position Live Read 20.5 BB And SPR 4.46.
- Now: One Function Feeds The Page, Markdown, MCP Tool And Stream Command: 7.5 BB, Pot 16.5, SPR 5.61, And 10.5 BB / 9.05. Both Tables Are Generated (3 Limpers Out Of Position Live: 19.5 BB, SPR 4.69). The Size Is Labelled Standard Sizing Rule.
- Guard: `__tests__/calculator-audit-B2.law.test.mjs`

### Late-Registration Stack Value Is Now Exact ICM, Not A Fitted Curve

- Pages: /tools/late-reg-calculator
- Was: The Page Labelled A Fitted Curve (Field Remaining To The Power -0.235) As Malmuth-Harville ICM And Ignored Entries And Payouts. A $500 Entry With 200 Of 400 Left Showed $529.61 (+17.7%). Four Other Surfaces Used Four Other Formulas.
- Now: Exact Malmuth-Harville ICM With Equal Opponent Stacks On The Chosen Payout Ladder: The Same Entry Is Worth $464.76 (+3.3%). The Page, Markdown, Share Card, MCP Tool And Stream Command All Use One Module And State The Assumption.
- Guard: `__tests__/calculator-audit-A1.law.test.mjs`

### Mixed Game Markdown Now Keeps The Hands Per Game From A Shared Link

- Pages: /tools/mixed-game-placards
- Was: The Markdown Route Dropped The Orbit Value, So A Link Shared With 6 Hands Per Game Read "Switching Every 8 Hands".
- Now: A Link With Orbit=6 Reads "Switching Every 6 Hands", Matching The Page.
- Guard: `__tests__/calculator-audit-F2.law.test.mjs`

### Multi-Street Barrel Reference Tables Did Not Match The Calculator

- Pages: /tools/multi-street-ev-calculator
- Was: The Page Table Showed 16.25x Pot Growth For A 50% / 75% / 125% Line. The Markdown Benchmark Showed 40.9, 65.3 And 82.0 BB Risked With 24.4%, 17.8% And 19.2% Reaching Showdown. A Shared Link With A 0% Fold Rate Was Restored As 32%.
- Now: Tables Are Computed: 17.50x Growth, And For A 10 BB Pot 43.1, 67.6 And 75.7 BB Risked With 25.9%, 19.1% And 18.1% Reaching Showdown At Minimum Defence Frequency. Zero Is Kept As Zero.
- Guard: `__tests__/calculator-audit-D1.law.test.mjs`

### Mystery Bounty Chip Value No Longer Carries A Hidden Multiplier

- Pages: /tools/mystery-bounty-tracker
- Was: For A $5,000 Average Envelope (1,000 Entries, 40,000 Stack, $300 Regular Pool Per Entry) The Page Showed 520,000 Chips (An Unexplained 0.78 Multiplier), The Shared-Link Summary 233,333 (0.35) And The MCP Tool 666,667. The Calling Discount Tile Used A Hidden Pot And Shove The User Never Entered, And The Markdown Table Listed 11.8%, 18.4% And 34.8% Required Equity That Fit No Spot.
- Now: All Surfaces Show 666,667 Chips ($5,000 / $0.0075 Per Chip). The Calling Tile Uses The Pot And Call You Enter (Default 100,000 Into 140,000: 41.7% To 11.0%). The Markdown Table Is Generated: 29.7%, 35.3% And 43.5% For A 150,000 Call Into 175,000.
- Guard: `__tests__/calculator-audit-B2.law.test.mjs`

### Payout Curve Relabelled As A House Estimate; Payouts Now Sum To The Pool

- Pages: /tools/payout-calculator
- Was: A House Curve Was Labelled Official TDA Standard. Payouts Could Exceed The Pool ($205 Paid From A $200 Pool With 2 Entries). The Money Bubble ICM Factor Was An Invented Formula (1.8x For A 9-Player SNG). One Link Gave Pools Of $5,825, $6,500 And $4,500 On Three Surfaces.
- Now: The Curve Is Named The Smarter.Poker Default Payout Curve, An Estimate. Payouts Always Sum Exactly To The Pool (2 Entries Pay $200). The Bubble Factor Is Exact Equal-Stack ICM (1.50x For That SNG). Every Surface Shows $5,825 For That Link.
- Guard: `__tests__/calculator-audit-A1.law.test.mjs`

### Pot-Limit Raise Understated When The Raiser Already Had Chips In, And Blind Presets Overstated

- Pages: /tools/plo-bet-calculator
- Was: The Markdown And MCP Versions Subtracted Twice The Raiser's Chips: An Opener Facing A 12 BB 3-Bet Was Told 30.5 BB. The Page's Blind Presets Counted The Big Blind Twice (4.5 BB For A Pot Open) And One Table Row Said 8.5 BB.
- Now: One Function Gives 37.5 BB For The 4-Bet, 3.5 BB For A Pot Open, 4.5 BB Over One Limper, 19.0 BB For The Squeeze And A 7.5 BB Pot When The Big Blind Calls An Open. Every Table Row Is Computed.
- Guard: `__tests__/calculator-audit-D1.law.test.mjs`

### Poker Tax Estimate Now Taxes Profit Bracket By Bracket And Labels Its Figures As Illustrative

- Pages: /tools/poker-tax-calculator
- Was: The Whole Poker Profit Was Multiplied By The Single Top Bracket Rate: $40,000 Other Income Plus $26,000 Poker Profit Showed $5,720, And $90,000 Plus $120,000 Showed $38,400. The MCP Tool Turned An Entered $0 Of Losses Into $22,000, So $30,000 Of Wins With No Losses Returned $8,000 Net. The Page Promised Federal And State Tax But Computed No State Tax, And Its Thresholds And Rates Named No Tax Year.
- Now: The Estimate Is The Extra Tax The Profit Adds On The Same Bracket Table: $5,005 And $30,034 For Those Two Examples, And $30,000 Net For $30,000 Of Wins With No Losses. The State Claim Is Removed. The Bracket Table, Form W-2G Threshold, Withholding Rate And Self-Employment Rate Are Unchanged But Are Now Labelled Illustrative, With No Tax Year Stated, To Be Verified Against Current IRS Publications. Not Tax Advice.
- Guard: `__tests__/calculator-audit-E2.law.test.mjs`

### Poker Winrate Markdown Now Computes What The Page Computes

- Pages: /tools/poker-winrate-calculator
- Was: The Markdown Version Was A Different Calculator With Different Parameters. A $9,000 Profit At A $5 Big Blind Over 300 Hours At 28 Hands Per Hour Rendered 8 BB/100 And $11.20/Hr Beside A Live Block Saying 21.43 BB/100 And $30.00/Hr. Two Table Cells Named 25.5 And 19.5 BB/100 As Crusher Winrates.
- Now: Markdown, Share Card And Page All Report 21.43 BB/100 And $30.00/Hr For That Input. Both Reference Tables Are Computed, With Crusher Benchmarks Of 10.0 And 8.0 BB/100 As On The Page, And One Loss Chance Corrected From 22.9% To 22.8%.
- Guard: `__tests__/calculator-audit-E1.law.test.mjs`

### Bad Beat Jackpot Odds Are Now Counted Over Every Board And The Breakeven Table Comes From The Calculator

- Pages: /tools/promo-ev-calculator
- Was: Qualifier Odds Were Typed-In Figures Presented As Exact, And Differed On Every Surface: Quad 8s Beaten Was 1 In 68,000 Hands On The Page And 1 In 98,000 In The MCP Tool. The Breakeven Table Said $244,800 For Quad 8s At A $1 Drop While The Calculator Beside It Used A Different Formula, And The Share Card Reported A Breakeven Of $139,200 For Every Tier Without Dividing By Players. Payout Shares Could Total 190% Of The Pool.
- Now: Odds Are Counted By Walking All 2,598,960 Boards And Are Labelled As A Showdown Ceiling (Every Hand Reaches Showdown, Both Hole Cards Play): 9-Handed, Quad 8s Beaten Is At Most 1 In 238,294 Hands And Aces Full Of Tens Beaten 1 In 19,552. One Formula Serves Every Surface, So The Quad 8s Breakeven Is $202,550 At A $1 Drop And $405,100 At $2 With No High Hand. Shares Above 100% Are Scaled Down To 100%.
- Guard: `__tests__/calculator-audit-E2.law.test.mjs`

### Shot-Taking Stick Probability Now Uses The Stated Formula With Every Input Visible

- Pages: /tools/shot-taking-calculator
- Was: Stick Probability Used A Hidden 88 BB/100 Standard Deviation, Showed 15.0% For Any Shot Winrate Of Zero Or Less, And Was Clamped Between 5% And 95%. The Page, Share Card And MCP Tool Gave Three Different Move-Down Floors ($2,500, $0 And $10,000 For A $2,000 Bankroll Taking A 3 Buy-In Shot At $1,000), And The Reference Table Listed About 50 Rebuild Hours Where The Calculator Itself Gave 167.
- Now: Stick Probability Is The Chance Of Gaining Your Target Before Losing The Stop-Loss For A Brownian Bankroll, With Winrate, Standard Deviation And Target As Inputs: A Zero Winrate With 3 Buy-Ins Down And 5 Up Gives 37.5%. The Floor Is Bankroll Minus Stop-Loss Everywhere, And A Stop-Loss Larger Than The Bankroll Is Shown As Not Affordable. Hands Per Hour Is An Input, And The Table Is Generated By The Calculator (167 Hours For The $1/$3 To $2/$5 Row).
- Guard: `__tests__/calculator-audit-E2.law.test.mjs`

### Side Pot Calculator Put Every Folded Chip Into The Main Pot

- Pages: /tools/side-pot-calculator
- Was: All Dead Money Was Added To The Main Pot. With All-Ins Of 100, 500 And 500 Plus A Player Who Folded After Putting In 300, The Page Showed A 600 Main Pot And An 800 Side Pot. The MCP Tool Also Refunded 200 To A Folded Player.
- Now: Folded Chips Are Layered Like Any Others: Main Pot 400, Side Pot 1,000. Each Player Can Be Marked Folded, A Folded Player Is Never Refunded, And Only The Unmatched Excess Returns To The Live Player Who Bet It.
- Guard: `__tests__/calculator-audit-D1.law.test.mjs`

### SPR Reference Table Had Three Wrong 3-Street Sizes

- Pages: /tools/spr-calculator
- Was: A Typed-In Table Showed 70.1% At SPR 6.5, 99.3% At SPR 13 And 121.0% At SPR 20, And Described SPR 1.0 With Numbers That Make SPR 1.73. The Markdown Route Ignored The Stack In A Shared Link And The MCP Tool Used Different Zone Bands.
- Now: The Table Is Computed From The Formula: 70.5%, 100.0% And 122.4%. Shared Links Keep Their Stack, And Every Surface Uses The Same Rule Of Thumb Bands At SPR 2.5 And 6.5.
- Guard: `__tests__/calculator-audit-D1.law.test.mjs`

### Staking Calculator Keeps A 0% ROI And $0 Cashes

- Pages: /tools/staking-calculator
- Was: An Explicit True Player ROI Of 0% Was Replaced By 25% On Link Load And In The API, So A 10% Share Of A $10,000 Package At 1.15x Showed +$100 Investor EV. Gross Cashes Of $0 In A Shared Link Became $24,000.
- Now: Zero Is Kept: The Same Share At 0% ROI Shows -$150 Investor EV, And $0 Cashes Settles At $0. The Core Staking Formulas Were Already Correct And Are Unchanged.
- Guard: `__tests__/calculator-audit-E1.law.test.mjs`

### Variance Sample Sizes Recomputed And The Downswing Card Relabelled

- Pages: /tools/variance-calculator
- Was: The Page Quoted 137,088 Hands And A 12.0% Loss Chance For A 4.5 BB/100, 85 SD Player; Its Own Formula Gives 137,064 Hands And 11.8%. The Table Mixed Winrates Without Showing Them (522,000 Hands For PLO5 Matched No Stated Winrate). A Card Called An Ever-Reached Drop A Career Downswing Risk.
- Now: Quoted Figures Are Computed: 137,064 Hands And 11.8%. Each Table Row Shows Its Winrate And Standard Deviation (PLO5 At 5.0 BB/100 And 165 SD Is 418,350 Hands). The Card Reads Chance Of Ever Dropping This Far Below Today's Bankroll.
- Guard: `__tests__/calculator-audit-E1.law.test.mjs`

### Winrate Confidence Links, Hourly Share Cards And Sample Size Corrected

- Pages: /tools/winrate-confidence-calculator
- Was: The Markdown Route Read winrate While The Page Wrote wr, So A 9 BB/100, 95 SD, 15,000-Hand Link Printed 5 BB/100 And [-10.20, +20.20]. The Share Card Ignored Hourly Mode And Showed [-16.98, +106.98] BB/100 For A $45/Hr Result. The FAQ Said 694,300 Hands; The Formula Gives 693,889.
- Now: The Same Link Prints 9 BB/100 And [-6.20, +24.20]. The Hourly Share Card Shows [-5.92, 95.92] $/Hr, Matching The Page. The FAQ And Table Say 693,889 Hands. In Hourly Mode The Sample Card No Longer Uses A Hidden 85 BB/100.
- Guard: `__tests__/calculator-audit-E1.law.test.mjs`

## What the merge itself caught

The batch agents ran the unit tests for their tools but not the repository's
own CI scripts, so the integrated branch failed four checks the first time.
Each was fixed at its cause, not waived:

- **Dead duplicate math.** Six functions were left behind with no caller,
  among them a private ICM routine in the share-card engine and an unused
  matchup accessor emitted by the generator. A second copy of math with no
  caller is cause 1 waiting to happen, so each was deleted (the generator no
  longer emits its accessor), not added to an allowlist. The Training surface
  inventory (`scripts/training-surface-inventory.mjs`) is what finds these.
- **A discovery loop with no floor.** The method-note test loops over
  `pages/tools`; it now asserts at least 45 pages, so a moved folder fails
  instead of passing over nothing
  (`__tests__/a-test-that-reads-nothing-fails.law.test.mjs`).
- **Crawler file out of sync.** `public/llms-full.txt` is generated; after
  renaming catalogue titles run `node scripts/generate-llms-full.mjs --write`.
- **Title case.** Formula copy used a lowercase `x`; it is now the
  multiplication sign, and statute references read `165(D)` as elsewhere on
  the site (`node scripts/ci/check-title-case.mjs`).

Before pushing a calculator change, run those three scripts as well as the
law tests.

## Second round: the surfaces around the calculators

The first round fixed the calculators. The same seven habits were still
present in the surfaces that quote them: AI endpoints, learn guides, matchup
prose and tax copy. Each was fixed at its cause.

| What was wrong | Why it broke | Guard |
| :--- | :--- | :--- |
| The MCP odds tool said "exact" but sampled every preflop spot with an unseeded generator; the public odds API sampled 5,000 deals | The tools were written against the interactive engine, which samples when more than two board cards are missing, and the description was written from intent rather than behaviour | One exact function (`exactSpotEquity`) serves both; every answer carries `method`. `calculator-surfaces-state-their-method.law.test.mjs` |
| `/api/ai/icm` switched to simulation above 12 players without saying so | It called the raw engine instead of the shared module | The route reads `solveIcm` and returns `method` and `method_label`; same law test |
| The Academy matchup widget printed "+" before a net EV that can be negative | A typed sign in JSX | `formatSignedBb`; same law test |
| `/learn/board-textures` stated typed "GTO" c-bet frequencies, sizes, check-raise rates and range equities; some disagreed with the analyzer and several board facts were wrong | A second dataset written apart from the analyzer, with no source for its numbers | The guides read `analyzeFlop`; `board-texture-guides-match-the-analyzer.law.test.mjs` |
| The MCP board texture guide returned no c-bet data after the dataset changed | It read field names that no longer existed and JSON silently dropped the undefined values | A test asserts every guideline field is present and filled |
| Matchup prose carried about 2,000 typed numbers (flop hit rates, deltas, "1 In N") and some claims about suit layouts that cannot exist | Prose was written by hand next to headline numbers that were later made exact | Prose holds tokens rendered from 334 enumerated facts; `matchup-prose-numbers-are-computed.law.test.mjs` and the generator's `--check` |
| The MCP matchup fallback carried typed flop notes (55 vs JTs named the wrong favourite) and linked to pages that do not exist | A hand-written backup table nobody compared with anything | No typed prose; links resolve to the page that carries the matchup; same law test as the odds tools |
| 59 lines stated a $5,000 poker W-2G threshold as settled for 2026; one guide misstated the 90% loss rule; 13 labels implied 24% is withheld from every tournament win | Tax facts typed into each page, with no date or source | Every page takes the wording from the tax module; `tax-figures-have-one-source.law.test.mjs` scans the site |
| Catalogue text called the Home Game Director a seat-draw and settlement ledger | Blurbs written apart from the tool | Retired phrases listed in `calculators-share-one-source-of-truth.law.test.mjs` |

What these share: a number or a claim written in a second place, by hand,
with nothing that compares it with the first. The guards above all do the
same thing: they recompute the number, or they fail when the second copy
exists.

## Third round, 2026-12-18: satellite wording in the lessons, the research page and the quiz

The satellite calculator was fixed on 2026-12-17, and that change said
plainly that the lessons and the satellite research page had not been
re-derived. They have been now. Every satellite seat percentage, calling
threshold and bubble factor outside the calculator was found and compared with
`src/lib/poker/satelliteIcm.mjs`.

### What was found

| Where | What it said | What the module gives | What was done |
| :--- | :--- | :--- | :--- |
| Poker IQ Test (`/tools/poker-iq-test`), satellite question | A seat "98%" locked by folding means the bubble factor "Exceeds 6.5x" and the call "Exceeds 86%"; a wrong answer gave kings "82%" against "a wide range". No stacks | With a covering stack and a 98% seat the call needs at least 98% and the bubble factor is at least 49. On the stated table (11 left, 10 seats, 20,000 facing 25,000, eight at 9,000, one at 2,000): seat 99.5%, call 99.5%; kings 82.4% against a random hand | Question, both options and the explanation are built from the module |
| Money bubble playbook FAQ (`/learn/tournament-stages`) | "You Need 99%+ Equity" in a "Milestone Satellite", third in chips, two 2 BB stacks all in. No stacks, and a milestone satellite is a different format | Same stated table: 99.5% | Answer is built from the module and says it applies to that table only |
| Weekly Wire spot `satellite-stone-bubble-kk-fold-math-202611` | Typed: 99.8%, 0.2 points, "about 82%", "about $195" | 99.8%, 0.2 points, 82.4%, $191 | Computed; the dollar figure moved because kings are 82.4%, not 82% |
| `src/components/training/BubbleFactorCalc.jsx` | Typed satellite bubble factors 3.0, 1.2 and 2.5 under a "Simplified bubble factor estimation" comment | Not a model | Deleted. No page imported it |
| Poker Academy satellite lesson, its two graded questions, and `/learn/satellite-strategy` | 99.5% and 99.5%; 98.8%, 97.6%, 94.4%, 64.4%, 44.8% and 78.6% | The same figures | Correct, but computed by a second ICM routine (`pokerMath.icmCallThreshold` with a flat payout array). They now call the module |
| Satellite research page | No figures; told readers to use the ICM calculator | The six-player, five-seat table: 99.1%, 97.4%, 93.5%, 83.4%, 69.8%, 56.9%; 75.9% for the 100,000 stack to call the 60,000 all-in | Basis changed from editorial to computed; the table, findings and the fold-aces answer are read from the module, and it links the satellite calculator |
| Academy demonstration video captions, VTT and transcript | 99.5% | 99.5% | Correct; now checked against the module |

Five typed claims were wrong or could not be computed (the three IQ Test
figures, the FAQ's "99%+" and the Weekly Wire dollar figure), three typed
factors were removed with the dead component, and three surfaces that were
right now read the module instead of a second routine.

Not changed: the field guides bundle states no satellite figure. Spanish
Academy content was not edited (Spanish work is on hold); the Spanish caption
cues carry the same 99.5%. Money-bubble figures in the tournament-stage
playbooks that are not about satellites (for example "Average Bubble Factor
1.65 - 2.45") were outside this change and are still typed.

### Why it broke

Cause 1 and cause 3 again: a number written in a second place with nothing
comparing it with the first. The 12-17 fix made five machine surfaces import
the module, but prose is not a surface the source-of-truth test lists, so the
quiz, the FAQ and the newsletter kept their own figures, and the lessons kept
their own ICM routine. The IQ Test figures were also never a computation: they
were lower bounds that sounded safe ("Exceeds"), which is how a wrong number
survives review.

### The guard

`src/lib/research/satelliteFacts.mjs` holds the worked examples: only stacks
and seats are typed there, and every figure comes from the module.
`__tests__/satellite-content-matches-the-module.law.test.mjs`:

- recomputes every example with a brute-force walk of the finishing orders
  written in the test;
- reads the rendered Academy lesson and questions, the `/learn` lesson, the
  FAQ, the research page and its Markdown, the Weekly Wire spot and the video
  captions, and fails on any percentage that no example produces;
- scans the content, SEO, MCP, crawler and caption files for a sentence that
  mentions a satellite next to a typed percentage or bubble factor (it reads
  at least 400 files and fails if it finds fewer than 40 that mention
  satellites);
- fails if the retired wording or the deleted component returns, or if a
  lesson goes back to a flat payout array;
- proves the scan itself fires on the four retired claims.

Three records were added to `/corrections` (`src/content/corrections/SAT2.mjs`).

To state a new satellite figure in content: add the table to
`satelliteFacts.mjs`, add its outputs to `publishedSatelliteFigures()`, and
import the string. Do not type the number.

## Fourth round, 2026-12-18: what machines read about the tools

The tool pages have stated their method since 12-17. The copies that AI
directories, crawlers, feeds and embeds read had not been brought into line,
and neither had the separate `smarter-poker-mcp` repository, whose offline
fallback still carried the pre-audit formulas.

### What was found in this repository

About 60 lines across 29 files still described a rule-of-thumb tool as exact:

| Tool | Old wording (examples) | Now |
| :--- | :--- | :--- |
| Blind vs blind | "Small Blind Vs Big Blind (BvB) GTO Equilibrium Matrix Solver", "GTO Range & Limp-Raise Matrix", badge "SB Vs BB Equilibrium", manifest "Blind vs Blind Equilibrium" | "Pot Odds, MDF & Approximate Chart" |
| Board texture | "GTO C-Bet Strategy Analyzer", "Optimal GTO C-Bet Sizing", "solver C-bet sizing", badge "Flop C-Bet Solver"; `/api/ai/rag-chunks` said raisers c-bet "85%+" on A-7-2 | "C-Bet Guideline", "approximate rule-of-thumb C-bet guideline"; the A-7-2 line reads the analyzer |
| Push/fold | "Short-Stack Push/Fold Nash Equilibrium Chart ... across every table position" | "Push/Fold Chart By Seat: heads-up Nash for the small blind, approximate for other seats" |
| Heads-up push/fold | Badge and manifest "1BB-25BB"; embed SDK "Heads-Up & 3-Max Spin Push/Fold Nash Equilibrium Solver" | "1BB-20BB"; "Heads-Up Push/Fold Nash Equilibrium Chart" |
| 3-bet, isolation | "GTO", "Solver-Approved", "Solver-Backed", "Optimal" | "Standard-rule sizing (a convention)" |
| Rake | Share card badge "LIVE CASH RAKE SOLVER" | "LIVE CASH RAKE ESTIMATE" |
| Odds (MCP registry manifest, agent card) | "exact Holdem/PLO equity" | "exact enumeration; Omaha preflop is a labelled sample" |

The MCP tool descriptions in `src/lib/mcp/mcpServer.mjs` had already been
corrected on 12-17; one prompt ("GTO C-Bet sizing") and one instruction line
("optimal" isolation sizing) had not.

### Why it broke

Cause 7 of the audit: catalogue copy written apart from the tools. The 12-17
guard for it (`retired claims do not return in catalogue copy`) lists nine
exact phrases and scans `pages`, `src/lib/seo`, `src/lib/mcp` and the llms
files. A list of phrases only stops the phrases someone thought of, and it did
not read `public/.well-known`, `public/embed-sdk.js` or `public/api/openapi.json`.

### The guard

`src/lib/mcp/toolMethodLabels.mjs` lists the tools whose headline output is a
rule of thumb, and the test holds that list to the method entries the pages
print: a tool whose page says "Rule Of Thumb", "Approximate", "A Convention"
or "Estimate" must be on it.
`__tests__/machine-descriptions-match-the-tool-methods.law.test.mjs` then:

- fails an MCP tool, prompt or instruction that describes such a tool as GTO,
  Nash, Solver, Equilibrium or Optimal, and requires its description to say
  what it is;
- scans every catalogue surface (pages, SEO and MCP libraries, the embed SDK,
  llms files) for those words in the title, description, badge or summary of
  an entry that points at such a tool, and proves the scan fires on six of the
  corrected lines;
- scans the static manifests, `openapi.json` and the llms files for the
  retired claims, including the old example numbers (64.1%, half bluffs);
- recomputes the published worked examples from the shared modules.

`/.well-known/mcp-tool-methods.json` (written by
`node scripts/generate-mcp-tool-methods.mjs --write`, checked by the test)
publishes the labels and five worked examples computed by the tools: heads-up
10 BB with no ante 58.1%, a pot-sized bet 33.33% bluffs, AKo against 22 46.96%
to 53.04%, and the satellite table 56.9%, 93.5% and 75.9%. The
`smarter-poker-mcp` repository checks its README and embedded descriptions
against that file.

Not changed: tools the site still labels GTO (the preflop range charts, the
position guides, the HUD benchmarks) were not relabelled here; that would be
a product decision about those datasets, not a wording fix. `/api/ai/rag-chunks`
still carries typed population claims ("population check-raises only 6.5%")
with no stated basis; only its board texture line was corrected.

Five records were added to `/corrections` (`src/content/corrections/MD.mjs`).
