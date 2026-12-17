/**
 * Corrections for calculator-audit batch A2 (2026-12-17). Each entry is a
 * number that was published wrong, with the before and after figures.
 */
const guard = '__tests__/calculator-audit-A2.law.test.mjs';

export default [
  {
    id: '2026-12-17-icm-calculator-twins-and-pko-panel',
    date: '2026-12-17',
    title: 'ICM Calculator: Share Card Dropped Unpaid Players, And The PKO Panel Was Hand-Tuned',
    affected: ['/tools/icm-calculator'],
    whatWasWrong:
      'For A 5-Handed Bubble (25,000 / 20,000 / 18,000 / 15,000 / 12,000 Chips, $2,000 / $1,350 / $950 / $700) The Share Card And Markdown Scenario Cut The Table To Four Players And Showed Player 1 At $1,359.22. The PKO Bounty Chip Value (28.86 BB In The Example) And A "+30.26% Calling Range Widening" Came From Hand-Tuned Terms With No Estimate Label. The PKO Bubble Factor Matrix Received Bounties As $1, So The Bounty Slider Moved It From 1.968 To 1.962, And It Was Clamped At 5.00. Above 12 Players The MCP Tool Returned A Simulation As Exact ICM.',
    whatItSaysNow:
      'Every Surface Keeps All Players And Shows Player 1 At $1,204.08. The PKO Chip Value Is A Stated Chip EV Rule Of Thumb (33.33 BB In The Example, One Third Of A Starting Stack Per Starting Bounty) And Is Labelled An Estimate; The Widening Figure Is Removed. The Matrix Takes Bounties In Dollars (1.94 To 1.74 Across The Slider At A $50 Starting Bounty) With No Clamp (5.90 On The Satellite Preset). A Sampled Result Is Labelled A Simulation Estimate With Its 4,000 Trials.',
    guard,
  },
  {
    id: '2026-12-17-chop-calculator-typed-table-and-stream-curve',
    date: '2026-12-17',
    title: 'Chop Calculator: The Markdown Table Was Typed In, And !chop Was Not ICM',
    affected: ['/tools/chop-calculator'],
    whatWasWrong:
      'The Markdown "Exact ICM Chop" Table For 500,000 / 300,000 / 200,000 Chips And $50,000 / $30,000 / $20,000 Showed $38,333.33 / $33,214.29 / $28,452.38 And Never Changed With The Stacks. The !chop Command Used A Power Curve Labelled ICM And Paid A 900,000-Chip Leader $53,700, More Than The $50,000 First Prize. The MCP Save Figure ($10,727.27 For The Leader In The Default 4-Handed Spot With A $3,000 Save) Was A Different Deal From The Page ($9,992). The Page Reference Row Gave A 55% Chip Leader 38.5% To 41.2% By ICM.',
    whatItSaysNow:
      'Every Surface Computes From One Module. The Table Reads $38,392.86 / $32,750.00 / $28,857.14 And Follows The Stacks You Pass. !chop Pays The 900,000-Chip Leader $47,947. The Save Deal Is Defined Once ($9,992.43 On Every Surface). The Reference Row Is Computed: A 55% Leader Gets 33.0% By ICM And 38.8% By Chip Chop.',
    guard,
  },
  {
    id: '2026-12-17-bubble-factor-stream-constants-and-share-card',
    date: '2026-12-17',
    title: 'Bubble Factor: !bf Returned Two Constants, And The Share Card Valued A Bust At $0',
    affected: ['/tools/bubble-factor-calculator'],
    whatWasWrong:
      'The !bf Command Answered 1.62x Or 1.94x For Any Stacks (!bf 40 25 Gave 1.62x And 61.8%; !bf 90 5 Also Gave 1.62x). The Share Card For A Covered Player (32 BB Against 50 BB, Others 22 And 8, Prizes $45,000 / $30,000 / $18,000 / $11,000) Showed 3.61x And 78.3% Because A Bust Was Valued At $0 Instead Of 4th-Place Money. The Markdown Link With Only Two Stacks Used Different Default Stacks And Prizes From The Page And Showed 1.32x Where The Page Shows 1.37x.',
    whatItSaysNow:
      'The Page Itself Was Already Exact And Is Unchanged In Its Numbers. !bf Now Computes ICM For The Stacks Typed On The Page Default Table And Names That Table (!bf 40 25 Gives 1.35x And 57.5%; !bf 90 5 Gives 1.01x And 50.4%). The Share Card Shows 2.23x And 69.0%. Every Surface Uses The Same Default Table, So The Two-Stack Link Shows 1.37x And 57.8%.',
    guard,
  },
  {
    id: '2026-12-17-m-ratio-zone-boundaries',
    date: '2026-12-17',
    title: 'M-Ratio Calculator: Zone Colour At Exactly M 10 And M 20, And The Average Stack In Markdown',
    affected: ['/tools/m-ratio-calculator'],
    whatWasWrong:
      'The M, Effective M And Q Formulas Were Correct. At An Effective M Of Exactly 10 (20,000 Chips At 400/800/800, 10-Handed) The Page Said Orange Zone While The Share Card, Markdown, MCP Tool And Stream Command Said Yellow; Exactly 20 Had The Same Split. The Markdown Link Ignored The Page Average-Stack Parameter And Printed A Q-Ratio Of 0.69 For A 24,000 Stack Against A 60,000 Average.',
    whatItSaysNow:
      'One Rule Everywhere: A Boundary Value Belongs To The Higher Zone, So Exactly 10 Is Yellow And Exactly 20 Is Green. The Markdown Link Reads The Average Stack And Prints A Q-Ratio Of 0.40. An Ante Of 0 Is Kept As 0.',
    guard,
  },
  {
    id: '2026-12-17-blind-structure-finish-and-color-up',
    date: '2026-12-17',
    title: 'Blind Structure Calculator: Finish Estimate, Target Hours And Colour-Up Schedule',
    affected: ['/tools/blind-structure-calculator'],
    whatWasWrong:
      'The Schedule Was A Fixed 18-Level Ladder. When It Never Reached The Finish Big Blind The Tool Reported The Last Row As The Finish: The 80-Player 30,000-Chip Preset Showed "Level 18 (~9.0 Hrs)" With 53 Big Blinds Still In Play. Target Hours Had No Control And No Effect. The Colour-Up Table Removed 100 Chips After Level 6 Although Level 8 Was 600/1,200. The Page, Markdown And MCP Tool Printed Three Different Schedules For A 10,000 Stack, And The Markdown Link Ignored The Stack, Level Length And Ante In The Address.',
    whatItSaysNow:
      'One Module Builds The Ladder For Every Surface: Blinds Grow From 100/200 To The Finish Big Blind Across Your Target Hours, And The Ladder Always Reaches The Finish Level (The 80-Player Preset At 10 Hours Finishes At Level 20 With 24 Big Blinds In Play). Target Hours Is A Control. Colour-Ups Are Derived From The Generated Levels. The Finish Rule (About 25 Big Blinds In Play) Is Labelled A Rule Of Thumb.',
    guard,
  },
];
