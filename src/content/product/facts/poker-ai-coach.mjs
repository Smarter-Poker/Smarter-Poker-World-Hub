import { vipOrPass, vipOrPassSentence } from '../passes.mjs';

export default Object.freeze({
  id: 'poker-ai-coach',
  access: 'mixed',
  name: 'Jarvis AI Poker Coach And Leak Finder',
  price: `Hand Replay And Sandbox Free; Leak Audits With ${vipOrPass('personal_assistant')}`,
  summary: 'Replay Finished Hands Street By Street And Drill Repeated Mistakes. A Decision Is Graded Only When It Matches A Solved Spot.',
  answer: `Opening It, Replaying Hands And Using The Sandbox Are Free. Live Spot Analysis And Leak Audits Need ${vipOrPassSentence('personal_assistant')}.`,
});
