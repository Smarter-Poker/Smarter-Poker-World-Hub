// Call-or-fold nodes: villain_action '<seat>_push' is "this seat moved all-in
// first in, everyone between folded, nobody has called yet, and the hero (a
// blind) calls or folds". The seat is lower case with '+' written as 'p'
// ('utgp1_push', 'mpp1_push'). 'sb_push' is the original node and keeps its
// meaning: the big blind facing the small blind's jam, two players left.
// Every other opener is a multi-way solve
// (scripts/nash-pushfold/solver_multiway.py, its 'facing_jam:<seat>' charts)
// that exists only for a named table size, so those nodes are valid only
// under the table-size game types and only for seats that table has. When the
// hero is the small blind the big blind is still to act behind; when the hero
// is the big blind the small blind has folded and the call closes the action.
const CHART_JAM_OPENER_SEATS = Object.freeze(['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB']);
export const chartFacingJamNode = (seat) =>
  `${String(seat ?? '').trim().toLowerCase().replace('+', 'p')}_push`;
const CHART_JAM_OPENER_BY_NODE = new Map(
  CHART_JAM_OPENER_SEATS.map((seat) => [chartFacingJamNode(seat), seat])
);
/** Opener seat of a call-or-fold chart node, or null for any other node. */
export const chartJamOpenerSeat = (villainAction) =>
  (typeof villainAction === 'string' && CHART_JAM_OPENER_BY_NODE.get(villainAction)) || null;

// The audited matrix omits pure folds. Grading and the post-answer range
// display must interpret sparse rows and single-sided frequencies identically.
export function chartHandMix(entry, facingJam) {
  const number = value =>
    value == null || value === '' || typeof value === 'boolean' || !Number.isFinite(Number(value))
      ? null
      : Number(value);
  const played = number(facingJam ? entry?.call : (entry?.push ?? entry?.shove));
  const folded = number(entry?.fold);
  const play = Math.max(0, played ?? (folded === null ? 0 : 1 - folded));
  const fold = Math.max(0, folded ?? (played === null ? 1 : 1 - played));
  const total = play + fold;
  return total > 0 ? { play: play / total, fold: fold / total } : { play: 0, fold: 1 };
}

// The tournament builders encode unstable decisions as two-sided mixes,
// including 0.89/0.11 for folded-card sensitivity. These are not measured
// action frequencies. Preserve each withheld key: omission means pure fold.
// Older single-sided frequencies are not that encoding.
export function chartReferenceWithheld(entry, facingJam, gameType) {
  if (entry === undefined) return false;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || entry.withheld) return true;
  const play = facingJam ? entry.call : (entry.push ?? entry.shove);
  const fold = entry.fold;
  const values = [play, fold].filter(value => value !== undefined);
  if (!values.length || values.some(value => !Number.isFinite(value) || value < 0 || value > 1)) return true;
  if (values.length === 2 && Math.abs(play + fold - 1) > 1e-9) return true;
  if (!gameType?.endsWith('_bba')) return false;
  if (values[0] === 0.89 || values[0] === 0.11) return true;
  // The unsized blind-versus-blind solve has genuine mixed frequencies.
  // Only the named table-size builders clamp unstable results into this band.
  return gameType !== 'Tournament_bba' && values.length === 2 && play >= 0.11 && play <= 0.89;
}

export function chartReferenceMatrix(matrix, facingJam, gameType) {
  if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix) || !Object.keys(matrix).length) return null;
  return Object.fromEntries(Object.entries(matrix).map(([hand, entry]) => [
    hand, chartReferenceWithheld(entry, facingJam, gameType) ? { withheld: true } : entry,
  ]));
}
