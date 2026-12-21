// Calculator audit, batch F2: the method each tool uses and what it leaves out.
export default {
  'home-game-director': {
    method:
      'Prize Pool Is (Entries + Rebuys + Add-Ons) x Buy-In. Places Paid Fit The Field By A Stated House Split, Rounded By Largest Remainder So They Add Up To The Pool. M Is Average Stack / (SB + BB + Ante).',
    notModelled: 'Rake Or Dealer Fees, Bounties, Chops And Deals, And Add-Ons Priced Or Sized Differently From A Buy-In.',
  },
  'home-game-kit': {
    method:
      'Each Starting Tube Is Solved From The Buy-In And Denominations To Add Up Exactly. The Case Split Adds Up To The Case. Hand Odds Are Counted From The 52-Card Deck For 5 And 7 Cards.',
    notModelled: 'Rebuys, Add-Ons And Color-Up Races. The 35/35/20/10 Bank Split And The 25% Reserve Are Rules Of Thumb, Not Mathematics.',
  },
  'shot-clock': {
    method:
      'A Countdown In Whole Seconds. One Time-Bank Card Adds Its Seconds And Costs The Seat One Card; A Seat With Zero Cards Cannot Extend.',
    notModelled: 'Floor Rulings, Clock Calls By Other Players, And The Dead-Hand Ruling When The Clock Expires.',
  },
  'mixed-game-placards': {
    method:
      'The Game In Play Is Floor((Hand - 1) / Hands Per Game) Modulo The Rotation Length. The Markdown Twin Now Reads The Same Orbit Value The Page Writes To The Link.',
    notModelled: 'Timed Levels Are Tracked With An 8-Hand Counter; Clock Time Is Not Measured.',
  },
};
