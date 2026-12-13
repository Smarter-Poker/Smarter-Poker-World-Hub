// This exercise deliberately holds postflop effective depth constant. Neither
// the player's preflop stack nor the opponent's covering stack is a solve input
// that can be varied to manufacture another board.
export const FLOP_PRACTICE_DATASET = 'training.cash.six.srp.80.20261213';
export const FLOP_PRACTICE_TERMS = '80 BB effective on the flop, no rake, conditional on authored preflop ranges.';

export function isFixedFlopPractice(question) {
  const policy = question?.solverPolicy;
  const key = policy?.key;
  const source = policy?.sourceArtifact;
  const scenario = question?.scenario;
  if (question?.gameId !== 'cash-002' || !Array.isArray(key?.stackVector)) return false;
  const players = key.stackVector.filter(seat => seat?.active);
  return policy?.kind === 'exact'
    && source?.system === 'solved_spots_gold_v31' && source.machineId === 'M1'
    && typeof source.scenarioHash === 'string' && source.scenarioHash.startsWith('v31:' + FLOP_PRACTICE_DATASET + ':')
    && scenario?.scenarioHash === source.scenarioHash
    && typeof question.question === 'string' && question.question.includes(FLOP_PRACTICE_TERMS)
    && policy.node?.sourceNode === 'r:0:c' && key?.street === 'flop'
    && Array.isArray(key.board) && key.board.length === 3 && key.tableSize === 6 && key.rake?.percent === 0
    && key.tournamentUtility?.mode === 'cash' && key.tournamentUtility.model === 'chip_ev'
    && key.positions?.hero && players.length === 2 && key.blinds?.bigBlind === 100
    && Math.min(...players.map(seat => seat.stackChips - seat.committedChips)) === 8000
    && players.every(seat => (seat.stackChips - seat.committedChips) / 100 ===
      (seat.position === key.positions.hero ? scenario.heroStack : scenario.villainStack));
}

// At r:0:c, the only decision between the authored flop root and Hero
// is OOP checking. The probability is conditional on the dealt flop and
// holding. Remove those five cards before summing both range vectors.
export function validFixedFlopEvidence(question, evidence) {
  const source = question?.solverPolicy?.sourceArtifact;
  const reach = evidence?.reach;
  if (!isFixedFlopPractice(question) || !reach ||
      evidence.convergence?.unit !== 'percent_of_root_pot' || evidence.convergence.maximum > 1 ||
      reach.manifestChecksum !== source.manifestChecksum ||
      reach.condition !== 'holding_and_flop' ||
      ![reach.ipWeight, reach.oopCompatibleOnBoard, reach.oopCompatibleAfterCheck]
        .every(n => Number.isFinite(n) && n > 0) ||
      reach.ipWeight > 1 || reach.oopCompatibleAfterCheck > reach.oopCompatibleOnBoard ||
      reach.oopCompatibleOnBoard > 1081) return false;
  return Number.isFinite(evidence.pathProbability) &&
    Math.abs(reach.oopCompatibleAfterCheck / reach.oopCompatibleOnBoard - evidence.pathProbability) < 1e-10;
}
