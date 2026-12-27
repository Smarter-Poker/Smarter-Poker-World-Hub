import { TRAINING_FREE_LEVELS, vipOrPass, vipOrPassSentence } from '../passes.mjs';

const PASS = vipOrPassSentence('gto_training');

export default Object.freeze({
  id: 'poker-training-games',
  access: 'mixed',
  name: 'GTO Poker Training Games & Decision Drills',
  price: `Levels 1 To ${TRAINING_FREE_LEVELS} Free; Higher Levels With ${vipOrPass('gto_training')}`,
  summary: '107 Training Games Across Cash, Tournaments, Spins, Mental Game And Advanced Spots, Graded On The Server.',
  answer: `Levels 1 To ${TRAINING_FREE_LEVELS} Of Every Game Are Free With An Account. Higher Levels, Autopilot And Some Chart Sets Need ${PASS}.`,
  features: Object.freeze([
    { title: '107 Training Games', description: 'Practice Cash Games, Tournaments, Spins, Mental Game And Advanced Spots.' },
    { title: 'Graded On The Server', description: 'Solver Drills Use The Solved Strategy For The Hand And Ranges Shown. Math Drills Use The Numbers In The Question.' },
    { title: 'Solved Flop Decisions', description: 'Choose Your Action On A Solved Flop, Then See How Often The Solver Takes Each One.' },
    { title: 'Practice Your Weak Spots', description: `Autopilot Picks Hands From The Positions And Streets Where You Miss Most. It Needs ${PASS}.` },
    { title: 'Review After The Session', description: 'See Your Accuracy And The Hands You Missed. EV Loss Appears Only Where It Was Measured.' },
    { title: `Levels 1 To ${TRAINING_FREE_LEVELS} Are Free`, description: `Play The First ${TRAINING_FREE_LEVELS} Levels Of Every Game Free. Higher Levels Need ${PASS}.` },
  ]),
});
