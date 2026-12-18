/**
 * QUANTITATIVE HAND-VS-HAND MATCHUP MATH ENGINE
 * =============================================
 * Pure, deterministic combinatorial math module powering unique, hand-specific
 * pot-odds, 100BB all-in expected value, crack-rate, and stack-depth tables on
 * every /tools/odds/[matchup] page (150+ NLHE, PLO4, PLO5, and Short Deck spots).
 *
 * House style: Title Case, zero em dashes, zero en dashes.
 */

function formatRatio(equityPct) {
  const eq = Number(equityPct);
  if (!Number.isFinite(eq) || eq <= 0 || eq >= 100) return 'N/A';
  const against = (100 - eq) / eq;
  return `${against.toFixed(2)}:1`;
}

function formatOneIn(pct) {
  const value = Number(pct);
  if (!Number.isFinite(value) || value <= 0) return 'Rare';
  return `1 In ${(100 / value).toFixed(1)}`;
}

function classifyEdge(spread, game, category) {
  const lowerGame = String(game || 'nlhe').toLowerCase();
  if (lowerGame === 'plo4' || lowerGame === 'plo5') {
    if (spread >= 20) return 'Strong Omaha Preflop Advantage';
    if (spread >= 10) return 'Moderate Omaha Equity Edge';
    return 'High-Variance Omaha Preflop Race';
  }
  if (lowerGame === 'short_deck') {
    if (spread >= 20) return 'Strong Short Deck 6+ Equity Edge';
    return 'Close Short Deck 6+ Equity Battle';
  }
  if (spread >= 55) return 'Overwhelming Preflop Domination';
  if (spread >= 35) return 'Strong Favorite Domination Edge';
  if (spread >= 18) return 'Clear Preflop Equity Advantage';
  if (spread >= 8) return 'Slight Preflop Favorite Edge';
  return `Classic Coin-Flip Race (${String(category || 'Preflop Showdown')})`;
}

/**
 * Compute unique quantitative pot-odds, EV, crack frequency, and stack-depth
 * execution rows for any verified matchup object from TOOL_HAND_MATCHUPS.
 */
export function computeMatchupMathInsights(matchup) {
  if (!matchup) return null;
  const eqA = Number(matchup.equityA) || 0;
  const eqB = Number(matchup.equityB) || 0;
  const winA = Number(matchup.winA) || 0;
  const winB = Number(matchup.winB) || 0;
  const tie = Number(matchup.tie) || 0;
  const spread = Math.abs(eqA - eqB);
  // Hand A's net EV when each player has 50BB in a 100BB pot: eqA * 100 - 50 = (eqA - eqB) / 2.
  // (This was eqA - eqB, the gap between the two pot shares, which is twice the net EV.)
  const netEv100BB = (eqA - eqB) / 2;
  const game = String(matchup.game || 'nlhe').toLowerCase();
  const isOmaha = game === 'plo4' || game === 'plo5';
  const isShortDeck = game === 'short_deck';

  const breakEvenRatioA = formatRatio(eqA);
  const breakEvenRatioB = formatRatio(eqB);
  const underdogCrackRate = formatOneIn(winB);
  const favoriteHoldRate = formatOneIn(winA);
  const edgeClassification = classifyEdge(spread, game, matchup.category);

  const stackDepthPlaybook = [
    {
      depth: '10BB Short Stack (MTT Push/Fold)',
      favoritePlan:
        eqA >= 65
          ? `${matchup.handA} Snap-Calls Or Jams Every Position With ${eqA.toFixed(1)}% Equity (${netEv100BB >= 0 ? '+' : ''}${netEv100BB.toFixed(1)} BB Net EV With 50BB Each In A 100BB Pot).`
          : `${matchup.handA} Prefers First-In Shove Fold Equity To Realize ${eqA.toFixed(1)}% Showdown Equity Without Postflop Guessing.`,
      underdogPlan:
        eqB >= 38
          ? `${matchup.handB} Needs Only ${breakEvenRatioB} Pot Odds (${eqB.toFixed(1)}% Equity) And Often Calls Off Profitably With Dead Blinds And Antes.`
          : `${matchup.handB} Must Rely On Fold Equity When Shoving First; Calling Off Against ${matchup.handA} Requires At Least ${breakEvenRatioB} Pot Odds.`,
    },
    {
      depth: '25BB To 40BB Tournament Mid-Stack',
      favoritePlan:
        isOmaha
          ? `${matchup.handA} Builds Low-SPR Flops Where Its ${eqA.toFixed(1)}% Omaha Equity Realizes Cleanly Across Connected Textures.`
          : `${matchup.handA} Uses 3-Bet Or 4-Bet Value Sizing To Isolate ${matchup.handB} And Deny Free Equity Realization On Disconnected Boards.`,
      underdogPlan:
        isOmaha
          ? `${matchup.handB} Avoids Bloated 4-Bet Pots Out Of Position And Targets Multi-Component Wrap And Flush Flops (${eqB.toFixed(1)}% Raw Equity).`
          : `${matchup.handB} Plays Primarily As A Position-Dependent Flat Rather Than Stacking Off Light Against ${matchup.handA}'s ${winA.toFixed(1)}% Outright Win Rate.`,
    },
    {
      depth: '100BB+ Deep Cash Game',
      favoritePlan:
        isShortDeck
          ? `${matchup.handA} Protects Equity On Connected 6+ Boards Where Straights And Flushes Invert Equities Rapidly (${tie.toFixed(2)}% Chop Rate).`
          : `${matchup.handA} Balances Value Bets With Pot Control On Danger Turn Cards Because ${matchup.handB} Still Cracks ${matchup.handA} ${underdogCrackRate} All-In Runouts.`,
      underdogPlan:
        eqB >= 30
          ? `${matchup.handB} Gains Implied Odds Deep-Stacked In Position, Realizing Stronger Playability When Hitting Two-Pair, Set, Or Straight Outs.`
          : `${matchup.handB} Relies On Strict Implied-Odds Discipline Deep-Stacked, Continuing Only When Stack-To-Call Ratios Exceed ${Math.max(8, Math.round(100 / Math.max(eqB, 10)))}:1.`,
    },
  ];

  const recommendedComparisons = isOmaha
    ? [
        {
          href: '/compare/plo4-vs-plo5',
          label: 'PLO4 Vs PLO5 Equity And Variance Comparison',
        },
        {
          href: '/compare/smarter-poker-vs-equilab',
          label: 'Smarter.Poker Vs Equilab Equity Calculator Comparison',
        },
        {
          href: '/compare/decision-matrix',
          label: '20-Scenario Poker Tools Decision Matrix',
        },
      ]
    : [
        {
          href: '/compare/smarter-poker-vs-equilab',
          label: 'Smarter.Poker Vs Equilab Equity Calculator Comparison',
        },
        {
          href: '/compare/smarter-poker-vs-piosolver',
          label: 'Smarter.Poker Vs PioSOLVER GTO Training Comparison',
        },
        {
          href: '/compare/decision-matrix',
          label: '20-Scenario Poker Tools Decision Matrix',
        },
      ];

  return {
    breakEvenRatioA,
    breakEvenRatioB,
    underdogCrackRate,
    favoriteHoldRate,
    edgeClassification,
    spreadPct: Number(spread.toFixed(2)),
    evShareA100BB: Number(eqA.toFixed(2)),
    evShareB100BB: Number(eqB.toFixed(2)),
    netEv100BB: Number(netEv100BB.toFixed(2)),
    stackDepthPlaybook,
    recommendedComparisons,
    editorialDesk: {
      name: 'Quantitative Solver Desk',
      href: '/authors/quantitative-solver-desk',
      methodology:
        'Computed From Exhaustive Combinatorial Runouts And Audited By The Smarter.Poker Quantitative Solver Desk.',
    },
  };
}

/**
 * A number with its true sign: "+1.25", "-0.40", "0.00". Callers print this
 * instead of a typed "+" in front of a value that can be negative (the Academy
 * matchup widget did, and showed "+-0.4 BB").
 */
export function formatSigned(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Not Available';
  const fixed = Math.abs(n).toFixed(digits);
  if (Number(fixed) === 0) return (0).toFixed(digits);
  return `${n > 0 ? '+' : '-'}${fixed}`;
}

/** The same, with the big blind unit: "+1.25 BB". */
export function formatSignedBb(value, digits = 2) {
  const s = formatSigned(value, digits);
  return s === 'Not Available' ? s : `${s} BB`;
}
