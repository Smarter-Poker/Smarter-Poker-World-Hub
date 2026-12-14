// Fixed reviewed inputs, not a generator of new unreviewed hands.
// [pot before bet, full bet to call, assumed equity % or null for break-even, choices].
// The four displayed values are frozen per slot. Derive the key from chip accounting.
export const EV_ARITHMETIC_REVISION = '_ev_math_v3';

const exercises = [
  [960, 120, 7, [-36, -60, -84, -108]],
  [816, 192, 9, [-60, -84, -36, -12]],
  [296, 52, 20, [28, 12, 44, -4]],
  [624, 288, null, [24, 18, 15, 21]],
  [180, 160, 38, [80, 30, 5, 55]],
  [720, 140, 18, [-10, 40, -60, 90]],
  [240, 380, 35, [10, 90, 50, -30]],
  [44, 78, 41, [8, 0, 4, 12]],
  [340, 330, null, [27, 30, 36, 33]],
  [456, 372, null, [25, 31, 34, 28]],
  [140, 180, 38, [30, 10, 50, -10]],
  [348, 126, null, [25, 27, 23, 21]],
  [220, 390, null, [30, 36, 39, 33]],
  [400, 300, 27, [-30, 50, 10, 90]],
  [408, 396, 26, [-264, -144, -204, -84]],
  [324, 138, null, [21, 27, 25, 23]],
  [312, 444, null, [31, 34, 40, 37]],
  [180, 60, 26, [48, 18, 3, 33]],
  [496, 152, null, [25, 19, 22, 28]],
  [192, 54, null, [18, 20, 19, 17]],
  [792, 204, 13, [-96, -72, -48, -120]],
  [500, 250, 27, [80, 20, 50, 110]],
  [148, 26, null, [11, 13, 12, 10]],
  [120, 90, null, [28, 30, 26, 32]],
  [216, 92, 15, [-32, -48, -24, -40]],
  [468, 66, null, [11, 8, 5, 14]],
  [608, 96, null, [6, 9, 12, 3]],
  [288, 56, null, [18, 16, 12, 14]],
  [360, 320, null, [32, 41, 38, 35]],
  [840, 180, 20, [-60, 0, -120, 60]],
  [250, 125, null, [25, 23, 22, 24]],
  [160, 20, null, [7, 13, 10, 4]],
  [198, 51, null, [23, 17, 20, 14]],
  [300, 350, null, [37, 35, 33, 31]],
  [156, 222, 44, [18, -6, 42, -30]],
  [620, 190, 15, [-120, -80, -160, -40]],
  [480, 160, null, [18, 17, 20, 19]],
  [128, 36, 20, [16, -2, 10, 4]],
  [260, 120, 24, [-20, -10, 10, 0]],
  [112, 144, null, [42, 40, 36, 38]],
  [384, 408, null, [34, 35, 36, 33]],
  [352, 224, 24, [-32, 0, 32, 64]],
  [152, 24, 9, [-2, -14, -6, -10]],
  [384, 208, null, [17, 20, 23, 26]],
  [276, 162, 21, [-60, -108, -84, -36]],
  [448, 176, 27, [16, -32, 40, -8]],
  [84, 58, 26, [2, 10, -6, -14]],
  [272, 64, null, [16, 18, 22, 20]],
  [234, 33, 15, [39, 30, 21, 12]],
  [120, 190, null, [32, 38, 41, 35]],
  [504, 348, null, [28, 29, 31, 30]],
  [264, 168, null, [26, 30, 32, 28]],
  [288, 156, 22, [-24, 66, 36, 6]],
  [350, 75, null, [17, 14, 15, 16]],
  [192, 204, 27, [-72, -12, -42, -102]],
  [368, 216, null, [27, 31, 29, 33]],
  [120, 140, 29, [-16, -32, -24, -8]],
  [304, 248, 36, [8, 40, 56, 24]],
  [174, 63, 21, [0, 15, 45, 30]],
  [280, 110, null, [31, 25, 22, 28]],
];

export function buildEvArithmeticQuestion(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= exercises.length) return null;
  const [pot, bet, equity, choices] = exercises[slot];
  const finalPot = pot + 2 * bet;
  const threshold = equity === null;
  const share = equity * finalPot / 100;
  const result = threshold ? 100 * bet / finalPot : share - bet;
  if (!Number.isInteger(result) || new Set(choices).size !== 4 || !choices.includes(result)) return null;
  const options = choices.map((value, i) => {
    const text = threshold ? `${value}%` : `${value < 0 ? "Minus " : ""}${Math.abs(value)} Chips`;
    return { id: 'abcd'[i], text, label: text };
  });
  const answer = options[choices.indexOf(result)];
  const task = threshold
    ? 'What Showdown Equity Makes Calling Break Even Against Folding?'
    : `Assume ${equity}% Showdown Equity. What Is The EV Of Calling Compared With Folding?`;
  const reasoning = threshold
    ? `Break Even When Your Share Covers The Call. Required Equity = ${bet} / ${finalPot} = ${answer.text}.`
    : `Your Expected Share Is ${equity}% Of ${finalPot} = ${share} Chips. Folding Has Zero EV From Here. Subtract Only The Call: ${share} - ${bet} = ${answer.text}.`;
  return {
    id: `curated_adv-006_L1_math_${slot}${EV_ARITHMETIC_REVISION}`,
    gameId: 'adv-006',
    level: 1,
    type: 'CONCEPT',
    source: 'CURATED_SCENARIO',
    dataQuality: 'CURATED',
    evidenceDisclosure: 'Exact pot arithmetic under the stated assumptions. No solver strategy or equity estimate.',
    question: `Heads-Up On The River With No Rake. The Pot Is ${pot} Chips Before Your Opponent Bets ${bet} Chips. Calling The Full Bet Closes The Action. ${task}`,
    scenario: {
      isConceptQuestion: true,
      isExactArithmetic: true,
      variant: 'nlh',
      street: 'river',
      description: threshold ? 'Break-Even Equity' : 'Call EV Relative To Folding',
    },
    options,
    correctAnswer: answer.id,
    correctAnswerText: answer.text,
    explanation: `Final Pot = ${pot} + ${bet} + ${bet} = ${finalPot} Chips. ${reasoning}`,
  };
}
