import { vipOrPass, vipOrPassSentence } from '../passes.mjs';

export default Object.freeze({
  id: 'virtual-poker-sandbox',
  access: 'mixed',
  name: 'Virtual Poker Study Lab, Leak Finder & Odds Calculator',
  price: `Sandbox, Hand Replay And Odds Free; Leak Audits With ${vipOrPass('personal_assistant')}`,
  summary: 'Set Up Seats, Stacks, Boards And Opponent Ranges And Read The Equity, Replay Finished Hands, And Use The Free Odds Calculator.',
  answer: `The Sandbox, Hand Replay And The Odds Calculator Are Free. Running A Leak Audit And Its Drills Needs ${vipOrPassSentence('personal_assistant')}. Saving A Study Needs An Account.`,
});
