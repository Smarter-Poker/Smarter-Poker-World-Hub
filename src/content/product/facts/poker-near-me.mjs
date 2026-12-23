import { vipOrPass, vipOrPassSentence } from '../passes.mjs';

export default Object.freeze({
  id: 'poker-near-me',
  access: 'mixed',
  name: 'Live Poker Near Me & Cardroom Directory',
  price: `Directory And Schedules Free; Trip Tools With ${vipOrPass('poker_near_me')}`,
  answer: `Venue Listings, Tournament Schedules And The Map Are Free, And A Room Pays Nothing To Be Listed. The Road Trip Planner And Trip Cost Calculator Need ${vipOrPassSentence('poker_near_me')}.`,
  feature: Object.freeze({
    title: 'Free Directory',
    description: `Browse Every Room, Schedule And Map Free. The Road Trip Planner And Trip Cost Calculator Need ${vipOrPassSentence('poker_near_me')}.`,
  }),
});
