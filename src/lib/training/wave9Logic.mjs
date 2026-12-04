/**
 * PURE WAVE 9 / WAVE 10 DETERMINISTIC TRAINING ENGINES
 * -----------------------------------------------------------------------------
 * Zero network, zero DB, 100% pure deterministic helpers shared across APIs,
 * Arena UI, Spot Lab, Drill Builder, Diagnostic, and unit/law tests:
 *
 *  1. Strict RNG Mixed-Strategy Grading (`gradeStrictRngAction`)
 *  2. Club Arena Hand-History -> Closest Validated PioSOLVER 3.8.0 Node Matcher
 *     (`matchClubHandToSolverNode`)
 *  3. Post-Session Coach Dossier CSV / JSON Export (`formatCoachDossierCsv`,
 *     `formatCoachDossierJson`)
 *  4. 52-Card Turn/River Runout Class Classifier (`classifyRunoutCard`)
 */

const RANKS = '23456789TJQKA';
const SUITS = 'cdhs';
const KNOWN_BOARD_TEXTURES = new Set([
  'Paired',
  'Monotone',
  'HighTwoTone',
  'HighRainbow',
  'LowTwoTone',
  'LowRainbow',
]);

/**
 * 1. Strict RNG Mixed-Strategy Grading.
 * Given a pre-action roll in [0, 100) and the node's action frequency map
 * (either `[{ id, label, frequency }]` where frequency is 0..1 or 0..100, or
 * `frequencyPct`), assigns contiguous bands in descending solver-frequency
 * order and grades whether the player's chosen action matches the exact rolled
 * frequency band. Fails closed on non-finite rngRoll.
 */
export function gradeStrictRngAction(actions, chosenActionId, rngRoll) {
  const numericRoll = Number(rngRoll);
  if (rngRoll === null || rngRoll === undefined || rngRoll === '' || !Number.isFinite(numericRoll)) {
    return {
      ok: false,
      reason: 'invalid_rng_roll',
      roll: null,
      bandHit: false,
      expectedActionId: null,
      expectedActionLabel: null,
      bands: [],
    };
  }
  const roll = Math.min(99.999, Math.max(0, numericRoll));
  const rawList = Array.isArray(actions) ? actions : [];
  // Detect whether `frequency` values are 0..1 proportions or already 0..100 percentages
  const maxRawFreq = rawList.reduce((m, a) => {
    if (a?.frequencyPct !== undefined) return m;
    const f = Number(a?.frequency || 0);
    return Number.isFinite(f) ? Math.max(m, f) : m;
  }, 0);
  const freqScale = maxRawFreq > 1.001 ? 1 : 100;

  const list = rawList
    .map((a) => {
      const rawFreq = a?.frequencyPct !== undefined
        ? Number(a.frequencyPct)
        : Number(a?.frequency || 0) * freqScale;
      return {
        id: String(a?.id || a?.code || ''),
        label: String(a?.label || a?.text || a?.id || ''),
        frequencyPct: Number.isFinite(rawFreq) ? Math.max(0, rawFreq) : 0,
      };
    })
    .filter((a) => a.id && a.frequencyPct > 0);

  if (list.length === 0) {
    return {
      ok: false,
      reason: 'no_actions',
      roll: Math.floor(roll),
      bandHit: false,
      expectedActionId: null,
      expectedActionLabel: null,
      bands: [],
    };
  }

  const total = list.reduce((s, a) => s + a.frequencyPct, 0) || 100;
  const sorted = [...list].sort((a, b) => b.frequencyPct - a.frequencyPct || a.id.localeCompare(b.id));
  let cursor = 0;
  const bands = sorted.map((a, idx) => {
    const pct = (a.frequencyPct / total) * 100;
    const start = cursor;
    const end = idx === sorted.length - 1 ? 100 : +(cursor + pct).toFixed(2);
    cursor = end;
    return {
      id: a.id,
      label: a.label,
      frequencyPct: +pct.toFixed(1),
      startPct: +start.toFixed(2),
      endPct: +end.toFixed(2),
    };
  });

  const expected = bands.find((b) => roll >= b.startPct && roll < b.endPct) || bands[bands.length - 1];
  const normalizedChoice = String(chosenActionId || '').toLowerCase();
  const bandHit = expected.id.toLowerCase() === normalizedChoice;

  return {
    ok: true,
    roll: Math.floor(roll),
    bandHit,
    expectedActionId: expected.id,
    expectedActionLabel: expected.label,
    expectedBandLabel: `${Math.round(expected.startPct)}-${Math.round(expected.endPct)}`,
    bands,
  };
}

/**
 * 2. Compute canonical board texture classification for a 3-5 card board.
 */
export function boardTextureOf(boardCards) {
  const cards = (Array.isArray(boardCards) ? boardCards : [])
    .map((c) => String(c || '').trim())
    .filter((c) => c.length === 2 && RANKS.includes(c[0].toUpperCase()) && SUITS.includes(c[1].toLowerCase()))
    .map((c) => c[0].toUpperCase() + c[1].toLowerCase());
  if (cards.length < 3) return 'Unknown';
  const flop = cards.slice(0, 3);
  const ranks = flop.map((c) => RANKS.indexOf(c[0])).sort((a, b) => b - a);
  const suits = new Set(flop.map((c) => c[1]));
  if (new Set(ranks).size < 3) return 'Paired';
  if (suits.size === 1) return 'Monotone';
  if (ranks[0] >= 10) return suits.size === 2 ? 'HighTwoTone' : 'HighRainbow'; // Q-high+
  return suits.size === 2 ? 'LowTwoTone' : 'LowRainbow';
}

/**
 * Match one Club Arena / imported hand against a pool of validated PioSOLVER
 * `solved_spots_gold` candidates and return the closest validated node with
 * transparent deterministic similarity breakdown (0-100).
 */
export function matchClubHandToSolverNode(hand, candidateSpots) {
  if (!hand || !Array.isArray(candidateSpots) || candidateSpots.length === 0) return null;
  const handStreet = String(hand.street || 'flop').toLowerCase();
  const handPos = String(hand.heroPosition || hand.position || 'BTN').toUpperCase();
  const handStack = Number(hand.effectiveStackBb || hand.stackDepth || 100);
  const handBoard = Array.isArray(hand.boardCards) && hand.boardCards.length > 0
    ? hand.boardCards
    : (Array.isArray(hand.board) ? hand.board : []);
  const handTexture = boardTextureOf(handBoard);
  const handTopRank = handBoard.length >= 3
    ? Math.max(...handBoard.slice(0, 3).map((c) => RANKS.indexOf(String(c || '')[0]?.toUpperCase() || '2')))
    : -1;

  let best = null;
  let bestScore = -1;
  for (const spot of candidateSpots) {
    if (!spot || !spot.id) continue;
    let score = 0;
    const spotStreet = String(spot.street || 'flop').toLowerCase();
    if (spotStreet === handStreet) score += 30;
    else if ((spotStreet === 'flop' && handStreet === 'preflop') || (spotStreet === 'turn' && handStreet === 'river')) score += 10;

    const spotPos = String(spot.heroPosition || '').toUpperCase();
    if (spotPos && spotPos === handPos) score += 25;
    else if (spotPos && ((['BTN', 'CO', 'HJ', 'MP'].includes(spotPos) && ['BTN', 'CO', 'HJ', 'MP'].includes(handPos)) || (['SB', 'BB'].includes(spotPos) && ['SB', 'BB'].includes(handPos)))) score += 12;

    // Always prefer boardTextureOf(spot.board) so Pio 4-char codes like "Arud" match our canonical vocabulary
    const computedSpotTexture = Array.isArray(spot.board) && spot.board.length >= 3
      ? boardTextureOf(spot.board)
      : 'Unknown';
    const spotTexture = computedSpotTexture !== 'Unknown'
      ? computedSpotTexture
      : (KNOWN_BOARD_TEXTURES.has(String(spot.textureClass || '')) ? String(spot.textureClass) : 'Unknown');
    if (handTexture !== 'Unknown' && spotTexture === handTexture) score += 25;
    else if (handTexture.startsWith('High') && spotTexture.startsWith('High')) score += 14;
    else if (handTexture.startsWith('Low') && spotTexture.startsWith('Low')) score += 14;

    const spotStack = Number(spot.stackDepth || 100);
    const stackDiff = Math.abs(spotStack - handStack);
    if (stackDiff <= 15) score += 12;
    else if (stackDiff <= 40) score += 6;

    if (handTopRank >= 0 && Array.isArray(spot.board) && spot.board.length >= 3) {
      const spotTopRank = Math.max(...spot.board.slice(0, 3).map((c) => RANKS.indexOf(String(c || '')[0]?.toUpperCase() || '2')));
      const rankDiff = Math.abs(spotTopRank - handTopRank);
      if (rankDiff === 0) score += 8;
      else if (rankDiff <= 2) score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      best = spot;
    }
  }

  if (!best) return null;
  const matchedTexture = Array.isArray(best.board) && best.board.length >= 3
    ? boardTextureOf(best.board)
    : (best.textureClass || 'Unknown');
  return {
    artifactId: best.id,
    scenarioHash: best.scenarioHash || null,
    matchedBoard: Array.isArray(best.board) ? best.board.join(' ') : String(best.board || ''),
    matchedStreet: best.street || 'flop',
    matchedHeroPosition: best.heroPosition || null,
    matchedVillainPosition: best.villainPosition || null,
    matchedStackDepth: Number(best.stackDepth || 100),
    matchedTexture,
    similarityScore: Math.min(100, Math.max(0, Math.round(bestScore))),
    spotLabHref: `/hub/training/spot-lab?artifactId=${encodeURIComponent(best.id)}`,
  };
}

/**
 * 3. Post-Session Coach Dossier CSV / JSON Export.
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on text cells.
 */
function csvCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let s = value === null || value === undefined ? '' : String(value);
  // Neutralize formula injection on non-numeric strings (keep plain numeric strings like "-1.25" safe)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatCoachDossierCsv(session) {
  const hands = Array.isArray(session?.hands) ? session.hands : [];
  const header = [
    'Hand_Index',
    'Game_Id',
    'Street',
    'Hero_Position',
    'Board',
    'Hero_Cards',
    'Chosen_Action',
    'Solver_Best_Action',
    'Correct',
    'EV_Loss_BB',
    'RNG_Roll',
    'RNG_Band_Hit',
    'Artifact_Id',
  ];
  const rows = [header.join(',')];
  hands.forEach((h, idx) => {
    rows.push([
      idx + 1,
      h.gameId || session?.gameId || '',
      h.street || '',
      h.heroPosition || '',
      Array.isArray(h.board) ? h.board.join(' ') : (h.board || ''),
      Array.isArray(h.heroCards) ? h.heroCards.join(' ') : (h.heroCards || ''),
      h.chosenAction || '',
      h.bestAction || '',
      h.correct ? 'YES' : 'NO',
      (h.evLossBb !== null && h.evLossBb !== undefined && h.evLossBb !== '' && Number.isFinite(Number(h.evLossBb)))
        ? Number(h.evLossBb).toFixed(2)
        : '',
      h.rngRoll ?? '',
      h.rngBandHit === undefined || h.rngBandHit === null ? '' : (h.rngBandHit ? 'YES' : 'NO'),
      h.artifactId || '',
    ].map(csvCell).join(','));
  });
  return rows.join('\n');
}

export function formatCoachDossierJson(session) {
  const hands = Array.isArray(session?.hands) ? session.hands : [];
  const measuredHands = hands.filter((h) => h.evLossBb !== null && h.evLossBb !== undefined && Number.isFinite(Number(h.evLossBb)));
  const totalEvLossBb = measuredHands.reduce((sum, h) => sum + Number(h.evLossBb), 0);
  const correctCount = hands.filter((h) => h.correct).length;
  return JSON.stringify({
    schema: 'smarter-poker.coach-dossier.v1',
    exportedAt: new Date().toISOString(),
    gameId: session?.gameId || null,
    gameTitle: session?.gameTitle || null,
    summary: {
      handsReviewed: hands.length,
      measuredEvHands: measuredHands.length,
      accuracyPct: hands.length > 0 ? +((correctCount / hands.length) * 100).toFixed(1) : 0,
      totalEvLossBb: +totalEvLossBb.toFixed(2),
      avgEvLossPer100Bb: measuredHands.length > 0 ? +((totalEvLossBb / measuredHands.length) * 100).toFixed(1) : 0,
    },
    ...(session?.diagnosticSummary ? { diagnosticSummary: session.diagnosticSummary } : {}),
    hands,
  }, null, 2);
}

/**
 * 4. Classify any turn card relative to a 3-card flop into one of 5 strategic
 * runout classes for the 52-Card Turn/River Runout Shift Matrix.
 * Uses true poker 3-to-a-straight window detection (including wheel Ace) so dry
 * Ace/King-high flops accurately classify non-connecting cards as `brick`.
 */
export function classifyRunoutCard(flopCards, turnCard) {
  const flop = (Array.isArray(flopCards) ? flopCards : []).map((c) => String(c || '').trim());
  const card = String(turnCard || '').trim();
  if (flop.length < 3 || card.length !== 2) return 'brick';
  const fRanks = flop.slice(0, 3).map((c) => RANKS.indexOf(c[0]?.toUpperCase() || ''));
  const fSuits = flop.slice(0, 3).map((c) => (c[1] || '').toLowerCase());
  const tRank = RANKS.indexOf(card[0].toUpperCase());
  const tSuit = card[1].toLowerCase();
  if (tRank < 0 || !SUITS.includes(tSuit) || fRanks.some((r) => r < 0)) return 'brick';

  if (fRanks.includes(tRank)) return 'board_pairing';
  const suitMatches = fSuits.filter((s) => s === tSuit).length;
  if (suitMatches >= 2) return 'flush_completing';
  const maxFlopRank = Math.max(...fRanks);
  if (tRank > maxFlopRank) return 'overcard';

  // True 3-to-a-straight window check: does tRank combine with >= 2 flop ranks
  // inside any 5-rank straight span [low, low+4] (allowing Ace as both 12 and -1)?
  const flopExpanded = [...fRanks, ...(fRanks.includes(12) ? [-1] : [])];
  const turnExpanded = tRank === 12 ? [12, -1] : [tRank];
  for (const tr of turnExpanded) {
    for (let low = Math.max(-1, tr - 4); low <= Math.min(8, tr); low += 1) {
      const high = low + 4;
      const inWindow = new Set(flopExpanded.filter((r) => r >= low && r <= high));
      inWindow.delete(tr);
      if (inWindow.size >= 2) return 'straight_completing';
    }
  }
  return 'brick';
}
