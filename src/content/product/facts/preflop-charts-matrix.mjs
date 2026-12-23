import { vipOrPass, vipOrPassSentence } from '../passes.mjs';

const PASS = vipOrPassSentence('gto_training');

export default Object.freeze({
  id: 'preflop-charts-matrix',
  access: 'mixed',
  name: 'Preflop Charts & Range Matrix',
  price: `Opening Charts Free; Vs 3-Bet And Big Blind Defense With ${vipOrPass('gto_training')}`,
  summary: '6-Max Opening Ranges At 100 Big Blinds For All 169 Starting Hands, Push Or Fold Charts For Short Stacks, And Range Drills.',
  answer: `No Subscription Is Needed For Opening Charts, Push Or Fold Charts Or Range Lab Practice. The Vs 3-Bet And Big Blind Defense Charts, And Side-By-Side Compare, Need ${PASS}.`,
  features: Object.freeze([
    { title: 'Opening Ranges For Every Seat', description: 'See Which Of The 169 Starting Hands Open From Each 6-Max Seat At 100 Big Blinds.' },
    { title: 'Mixed Hands Show A Frequency', description: 'Color Shows Raise Or Fold. Hands You Play Only Sometimes Show How Often.' },
    { title: 'Push Or Fold Charts', description: 'See Which Hands To Push From Each Seat With A Short Stack, With Or Without A Big Blind Ante.' },
    { title: 'Range Lab Drills', description: 'Practice Opening, 3-Betting And Defending, Then Repeat The Hands You Missed.' },
    { title: 'Vs 3-Bet And Big Blind Defense', description: `Charts For Facing A 3-Bet And Defending The Big Blind. They Need ${PASS}.` },
    { title: 'Free Opening Charts', description: 'Opening Charts And Push Or Fold Charts Are Free And Need No Account.' },
  ]),
});
