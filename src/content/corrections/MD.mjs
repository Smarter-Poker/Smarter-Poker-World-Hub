/**
 * Machine-readable descriptions of rule-of-thumb tools (2026-12-18): the
 * catalogue titles, feeds, embeds, discovery manifests and crawler files that
 * AI directories read. Checked by the guard test.
 */
const guard = '__tests__/machine-descriptions-match-the-tool-methods.law.test.mjs';
const date = '2026-12-18';

export default [
  {
    id: 'md-blind-vs-blind-catalogue-claimed-gto-equilibrium',
    date,
    title: 'Blind Vs Blind Tool Was Still Listed As A GTO Equilibrium Solver',
    affected: ['/tools/blind-vs-blind-calculator', '/tools/embeds', '/search'],
    whatWasWrong:
      'The Tool Page Labels Its Hand Chart An Approximate Rule Of Thumb, But The Tools Index, Search, Feeds, Embeds, The Crawler Files And The MCP Discovery Manifests Still Called It A GTO Equilibrium Matrix Solver, A GTO Range Matrix And Blind Vs Blind Equilibrium.',
    whatItSaysNow:
      'Every Listing Describes What The Tool Computes: Exact Big Blind Pot Odds And Minimum Defence Frequency Against A Small Blind Open, Plus An Approximate Rule-Of-Thumb Hand Chart.',
    guard,
  },
  {
    id: 'md-board-texture-catalogue-claimed-gto-c-bet',
    date,
    title: 'Board Texture Analyzer Was Still Listed With GTO And Solver C-Bet Sizing',
    affected: ['/tools/board-texture-analyzer', '/tools/embeds', '/search'],
    whatWasWrong:
      'Listings Outside The Tool Page Still Said Optimal GTO C-Bet Sizing, Solver C-Bet Sizing And Flop C-Bet Solver, And One AI Endpoint Stated That Raisers C-Bet 85% Or More At One Third Pot On A-7-2 Rainbow. The Analyzer States Its C-Bet Mix Is An Approximate Rule Of Thumb, Not Solver Output.',
    whatItSaysNow:
      'Listings Say Suit Texture, Pairing, Connectedness And Exact Draw Density, With An Approximate Rule-Of-Thumb C-Bet Guideline. The AI Endpoint Reads The A-7-2 Guideline From The Analyzer.',
    guard,
  },
  {
    id: 'md-push-fold-catalogue-called-every-seat-nash',
    date,
    title: 'Push/Fold Charts Were Listed As Nash Equilibrium For Every Seat, And The Heads-Up Table As 1BB To 25BB',
    affected: ['/tools/push-fold-calculator', '/tools/heads-up-push-fold-calculator', '/tools/embeds', '/search'],
    whatWasWrong:
      'Catalogue Titles Called The Push/Fold Calculator A Nash Equilibrium Chart Across Every Table Position. Only Small Blind Versus Big Blind Is A Nash Equilibrium; Every Other Seat Is An Approximate Single-Caller Chart. The Heads-Up Tool Carried A 1BB-25BB Badge And A Manifest Line Although Its Table Covers 1 To 20 Big Blinds.',
    whatItSaysNow:
      'Listings Read Short-Stack Push/Fold Chart By Seat: Heads-Up Nash For The Small Blind, Approximate For Other Seats. The Heads-Up Badge And Manifest Say 1BB-20BB.',
    guard,
  },
  {
    id: 'md-sizing-tools-catalogue-claimed-solver-and-optimal',
    date,
    title: '3-Bet And Isolation Sizing Were Listed As Solver-Approved And Optimal',
    affected: ['/tools/3bet-calculator', '/tools/iso-calculator', '/tools/rake-calculator', '/tools/embeds'],
    whatWasWrong:
      'Listings Called The 3-Bet Calculator GTO And Solver-Approved And The Isolation Calculator Optimal. Both Tool Pages State That The Sizes Follow A Standard Sizing Rule, A Convention. The Rake Calculator Share Card Was Badged A Solver Although The Page Calls Its Result An Estimate.',
    whatItSaysNow:
      'Listings Say Standard-Rule Sizing (A Convention) For Both Tools, And The Rake Card Is Badged An Estimate.',
    guard,
  },
  {
    id: 'md-mcp-manifests-claimed-exact-omaha-equity',
    date,
    title: 'MCP Discovery Manifests Promised Exact Omaha Equity',
    affected: ['/tools/poker-odds-calculator'],
    whatWasWrong:
      'The MCP Registry Manifest And The Agent Card Said The Server Computes Exact Hold\'em And Omaha Equity. Omaha Before The Flop Is A Random Sample, And The Tool Labels It As One.',
    whatItSaysNow:
      'Both Say Exact Enumeration, With Omaha Preflop A Labelled Sample. A Published File, /.well-known/mcp-tool-methods.json, Lists Which MCP Tools Return A Rule Of Thumb And Carries Worked Examples Computed By The Tools.',
    guard,
  },
];
