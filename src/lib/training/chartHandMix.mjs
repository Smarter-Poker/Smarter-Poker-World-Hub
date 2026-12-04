// The audited matrix omits pure folds. Grading and the post-answer range
// display must interpret sparse rows and single-sided frequencies identically.
export function chartHandMix(entry, facingJam) {
  const number = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  const played = number(entry?.[facingJam ? 'call' : 'push']);
  const folded = number(entry?.fold);
  const play = Math.max(0, played ?? (folded === null ? 0 : 1 - folded));
  const fold = Math.max(0, folded ?? (played === null ? 1 : 1 - played));
  const total = play + fold;
  return total > 0 ? { play: play / total, fold: fold / total } : { play: 0, fold: 1 };
}
