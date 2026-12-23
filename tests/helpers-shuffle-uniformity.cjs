/**
 * Is the first card dealt equally likely to be any of the 52?
 *
 * The old check dealt 10,000 decks and allowed 25%. One card's count moves
 * about 7% by chance at that size, so a fair deck failed about 1 run in 50.
 * 104,000 decks bring that to 2.2%, which allows a tighter limit and still
 * fails a fair deck less than once in a hundred million runs.
 */
const SAMPLES = 104000;
const MAX_DEVIATION = 0.15;

function firstCardDeviation(dealFirstCard, samples = SAMPLES) {
  const freq = new Array(52).fill(0);
  for (let t = 0; t < samples; t++) freq[dealFirstCard(t)]++;
  const expected = samples / 52;
  return Math.max(...freq.map((f) => Math.abs(f - expected) / expected));
}

/** Upper bound on how often a fair deck fails: 52 cards, two tails, normal limit. */
function falseAlarmRate(samples = SAMPLES, limit = MAX_DEVIATION) {
  const z = limit / Math.sqrt(51 / samples);
  return (52 * 2 * Math.exp((-z * z) / 2)) / (z * Math.sqrt(2 * Math.PI));
}

module.exports = { SAMPLES, MAX_DEVIATION, firstCardDeviation, falseAlarmRate };
