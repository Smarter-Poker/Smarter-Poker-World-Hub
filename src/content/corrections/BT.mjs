const guard = '__tests__/board-texture-guides-match-the-analyzer.law.test.mjs';
const date = '2026-12-17';

export default [
  {
    id: 'bt-board-texture-guides-read-the-analyzer',
    date,
    title: 'Board Texture Guides Now Show The Analyzer C-Bet Guideline Instead Of Typed Solver Figures',
    affected: ['/learn/board-textures', '/tools/board-texture-analyzer'],
    whatWasWrong:
      'The 12 Flop Board Texture Guides Carried Typed-In C-Bet Frequencies, Bet Sizes, Check-Raise Percentages And Range Equity Splits Labelled GTO And Solver, Separately From The Board Texture Analyzer, So They Disagreed With It. A-5-4 Two-Tone Showed 38% To 52% C-Bets Where The Analyzer Gives About 90%; Q-J-T Showed 72% To 82% At 75% Pot Where It Gives About 58% Bet, Mostly Big; 9-5-2 Rainbow Showed 72% To 84% At 33% To 50% Pot. Figures Such As +58% To 42% Equity And KK Retains Over 68% Equity Were Not Computed Anywhere. K-7-2 Rainbow Was Said To Have Three Straight Combinations; It Has None.',
    whatItSaysNow:
      'Every Guide Reads Its C-Bet Frequency And Size From The Analyzer For Its Example Board, Labelled Approximate Guideline (Rule Of Thumb, Not Solver Output): A-7-2 Rainbow About 90% Bet, Mostly Small; Q-J-T About 58% Bet, Mostly Big; 8-7-6 Two-Tone About 32% Bet, 68% Check. Board Facts Are Computed (On Ks 9s 4s, 3.8% Of Holdings Already Hold A Flush). Range Advantage And Check-Raise Notes Are Qualitative Advice With No Invented Percentages, And No Title, Heading Or Answer Claims GTO Or Solver Output.',
    guard,
  },
];
