import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';
import { lessons } from './catalogLessons.mjs';
import { reviewedStudyChoices } from './curriculumLite.mjs';
import { reviewedGameId } from './trainingReviewCoverage.mjs';

// Read the public topic list only. The exercise builder and approval ledger
// contain grading information and must stay out of the lobby bundle.
const topics = {
  jam: 'All-In Pot Odds', steal: 'Break-Even Steals', jamEV: 'All-In Call EV',
  first: 'First Place', second: 'Second Place', prize: 'Prize Equity',
  risk: 'Payout Thresholds', satellite: 'Eliminations', premium: 'Risk Premium',
  ladder: 'Payout Jumps', bounty: 'Bounty Splits', cover: 'Stack Coverage',
  knockout: 'Knockout Rewards', short: 'Chips Remaining', orbit: 'Orbit Costs',
  depth: 'Effective Stacks', spr: 'Stack-To-Pot Ratio', deep: 'Deep Stack Ratio',
  resteal: 'Resteal Profit', squeeze: 'Squeeze Profit', threeBet: 'Three-Bet Pots',
  ante: 'Blinds And Antes', blind: 'Blind Calls', headsUp: 'Heads-Up Prize Equity',
  huLimp: 'Heads-Up Limps', call: 'Pot Odds', side: 'Side Pots',
  defend: 'Blind Defense', raise: 'Pot After A Raise', clock: 'Hands Per Level',
  levels: 'Blind Increases', fees: 'Entry Fees', entry: 'Prize Pool Overlay',
  barrel: 'Three Streets Of Bets', bluff: 'Break-Even Bluffs', size: 'Bet Size',
  open: 'Opening Pot Size', combos: 'Hand Combinations', ev: 'River Call EV',
  called: 'Extra Value From Calls', value: 'Value When Called', plo: 'Pot-Limit Raises',
  ploRaise: 'Calling A Pot Raise', ploHands: 'Omaha Card Pairs', fourBet: 'Four-Bet Pots',
  lead: 'Calling A Flop Lead', outs: 'River Outs', catch: 'Bluff Catching',
  probe: 'Probe Size', price: 'Calling A Raise', over: 'Overbet Size',
  overCall: 'Calling An Overbet', overFold: 'Folds Against Overbets', multi: 'Multiway Pots',
  rake: 'Capped Rake', net: 'Net Profit Per Hand', rakedCall: 'Pot Odds After Rake',
  limp: 'Calling After A Limp', straddle: 'Straddle Profit', straddleDepth: 'Straddle Depth',
  straddleCall: 'Straddle Calls', sample: 'Raise Frequency', denial: 'Equity Denial',
  check: 'Stack Ratio After Checks', jackpot: 'Jackpot Prizes', topTwo: 'Top Two Finishes',
  mix: 'Expected Bets', weighted: 'Weighted Equity', lock: 'Changes In Folds',
  bluffEV: 'Bluff EV', range: 'Card Removal', nut: 'Nut Combinations',
  rate: 'Bet Frequency', mdf: 'Minimum Defense', gap: 'Equity Gap',
};

function topicName(gameId, id) {
  const match = /^curated_([a-z0-9-]+)_L1_exercise_([0-9]|[12][0-9])_v1$/.exec(id);
  if (!match || match[1] !== gameId || !Object.hasOwn(lessons, gameId)) return null;
  const [, ...kinds] = lessons[gameId];
  return topics[kinds[Number(match[2]) % kinds.length]] || null;
}

function questionBreakdown(gameId, sessions) {
  const questions = new Map();
  const skills = new Map();
  for (const session of sessions) {
    const hands = session.hand_history;
    // Old level-only results, partial histories and multi-decision hands do
    // not have a one-to-one correspondence to the summary's graded hands.
    if (!Array.isArray(hands) || hands.length !== session.hands_played
      || hands.filter(hand => hand?.isCorrect === true).length !== session.correct_count) return null;
    for (const hand of hands) {
      if (typeof hand?.questionId !== 'string' || !hand.questionId.trim()
        || typeof hand.isCorrect !== 'boolean' || (hand.decisionOrdinal ?? 1) !== 1) return null;
      const answers = questions.get(hand.questionId) || [];
      answers.push(hand);
      questions.set(hand.questionId, answers);
      const name = topicName(gameId, hand.questionId);
      if (!name) continue;
      const skill = skills.get(name) || { name, correct: 0, total: 0 };
      skill.total++;
      if (hand.isCorrect) skill.correct++;
      skills.set(name, skill);
    }
  }

  const repeated = { total: 0, first: 0, latest: 0 };
  for (const answers of questions.values()) {
    if (answers.length < 2) continue;
    const policy = answers[0].policyChecksum;
    if (typeof policy !== 'string' || !policy.trim() || !answers.every(answer =>
      answer.policyChecksum === policy && typeof answer.answeredAt === 'string'
      && Number.isFinite(Date.parse(answer.answeredAt)))) continue;
    const times = answers.map(answer => Date.parse(answer.answeredAt));
    if (new Set(times).size !== times.length) continue;
    repeated.total++;
    if (answers[times.indexOf(Math.min(...times))].isCorrect) repeated.first++;
    if (answers[times.indexOf(Math.max(...times))].isCorrect) repeated.latest++;
  }
  return {
    distinct: questions.size,
    repeated: repeated.total ? repeated : null,
    skills: [...skills.values()].sort((a, b) => a.correct / a.total - b.correct / b.total),
  };
}

// get-sessions returns completed, non-practice attempts newest first. Keep
// comparisons inside that window and inside a game, even for shared topics.
export function skillReview(sessions) {
  if (!Array.isArray(sessions)) return [];
  const seen = new Set();
  const recent = sessions.slice(0, 10).filter(session => {
    const key = session?.attempt_id || session?.id;
    if (!key || typeof session.game_id !== 'string' || seen.has(key) || session.practice_only || session.trainer_config?.practiceOnly
      || !Number.isSafeInteger(session.hands_played) || session.hands_played < 1
      || !Number.isSafeInteger(session.correct_count) || session.correct_count < 0
      || session.correct_count > session.hands_played) return false;
    seen.add(key);
    return true;
  });
  return reviewedStudyChoices(TRAINING_LIBRARY.filter(game => reviewedGameId(game.id)), recent)
    .filter(choice => choice.score)
    .map(({ game, score }) => ({
      game,
      ...score,
      breakdown: questionBreakdown(game.id, recent.filter(session => session.game_id === game.id)),
    }));
}
