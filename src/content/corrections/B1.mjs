export default [
  {
    id: '2026-12-17-heads-up-push-fold-is-a-real-nash-table',
    date: '2026-12-17',
    title: 'Heads-Up Push Or Fold Ranges Are Now A Computed Nash Equilibrium',
    affected: ['/tools/heads-up-push-fold-calculator'],
    whatWasWrong: 'The Page Was Titled A Nash Solver But Ranked Hands With A Hand-Score Formula. At 10 Big Blinds With No Ante It Showed A 64.1% Push And A 45.4% Call, And At 19 Big Blinds And Above It Showed The Big Blind Folding Every Hand, Aces Included (0.0% Call At 20 Big Blinds). Its Reference Table, Share Card, AI Tool And Stream Command Each Used A Different Formula (74% To 75% Push At 10 Big Blinds).',
    whatItSaysNow: 'Every Surface Reads One Generated Table: The Nash Equilibrium Of Heads-Up Push Or Fold For 1 To 20 Big Blinds, Computed By Fictitious Play Over Exactly Enumerated Equity. At 10 Big Blinds With No Ante It Is A 58.1% Push And A 37.3% Call; At 20 Big Blinds The Big Blind Calls 21.7%. Limp-Trap Figures Were Removed Because That Game Is Not Solved Here.',
    guard: '__tests__/calculator-audit-B1.law.test.mjs',
  },
  {
    id: '2026-12-17-push-fold-chart-says-which-numbers-are-nash',
    date: '2026-12-17',
    title: 'Push/Fold Calculator And Spot Pages: One Number Per Spot, And Only Heads-Up Is Called Nash',
    affected: ['/tools/push-fold-calculator', '/tools/push-fold/10bb-sb-vs-bb-push-fold', '/tools/push-fold/10bb-btn-push-fold'],
    whatWasWrong: 'Numbers Labelled Exact Nash Came From A Curve Fitted To Typed-In Constants. For The Button At 10 Big Blinds With An Ante The Calculator Said 48.2%, The Spot Page 49.3%, The Markdown Twin 39.8% And The Stream Command About 44%. For Small Blind Vs Big Blind At 10 Big Blinds The Calculator Said A 64.8% Push And A 36.0% Call And The Spot Page 63.5% And 42.4%. A Shared Link With stack=15 And pos=SB Rendered 10 Big Blinds From The Button.',
    whatItSaysNow: 'Small Blind Vs Big Blind Is The Heads-Up Nash Table: With A One Big Blind Ante At 10 Big Blinds, A 71.0% Push And A 53.2% Call. Every Other Seat Is Labelled An Approximate Single-Caller Chart, Not Nash (Button At 10 Big Blinds: 43.3%), And The Calculator, Spot Pages, Markdown, Share Card And Stream Command All Read The Same Module. Shared Links Open The Spot They Name.',
    guard: '__tests__/calculator-audit-B1.law.test.mjs',
  },
  {
    id: '2026-12-17-blind-vs-blind-mdf-and-chart-label',
    date: '2026-12-17',
    title: 'Blind Vs Blind: Minimum Defence Frequency Corrected And The Chart Labelled A Rule Of Thumb',
    affected: ['/tools/blind-vs-blind-calculator'],
    whatWasWrong: 'Minimum Defence Frequency Was Computed As 1.5 / (Size + 0.5): 42.9% Against A 3.0 Big Blind Open, 50.0% Against 2.5 And 60.0% Against 2.0. A Hand-Score Chart Was Presented As Solver-Backed, Its First Preset Was Labelled 42.8% While Its Own Grid Counted 58.5%, And The FAQ Said A 2.0 Big Blind Open Lays The Big Blind 3.5 To 1.',
    whatItSaysNow: 'Minimum Defence Frequency Is Pot / (Pot + Risk) = 1.5 / (Size + 1): 37.5%, 42.9% And 50.0% For Those Three Sizes. Pot Odds Are 3 To 1, 2 To 1 And 1.8 To 1 For 2.0, 3.0 And 3.5 Big Blind Opens. The Chart Is Labelled An Approximate Rule Of Thumb With Its Rule Stated, And Every Label And Table Shows The Number The Chart Itself Counts (58.5% For The First Preset).',
    guard: '__tests__/calculator-audit-B1.law.test.mjs',
  },
];
