import { TRIVIA_ENTRY_DIAMONDS } from '../passes.mjs';

const PAID = `${TRIVIA_ENTRY_DIAMONDS} Diamonds An Entry`;

export default Object.freeze({
  id: 'poker-trivia',
  access: 'mixed',
  name: 'Multiplayer Poker Trivia & Brain Training',
  price: `Daily, History, Rules And Pro Rooms Free; Other Rooms ${PAID} Or Free With VIP`,
  summary: '10,000+ Questions On Math, Strategy, History And Rules, With Survival, 30-Second Time Attack, Endless And 1v1 Games.',
  answer: `Daily Trivia, Poker History, The Rules Quiz And Pro Knowledge Are Free With An Account. Strategy And Challenge Rooms Cost ${PAID} And Are Free With VIP. A 1v1 Battle Has A Diamond Stake You Choose, And Your First Match Is Free.`,
  features: Object.freeze([
    { title: '10,000+ Questions', description: 'Questions On Pot Odds, Tournament Strategy, Poker History, Rules And Famous Players.' },
    { title: 'Survival, Time Attack And Endless', description: 'Climb Ten Survival Levels, Race A 30-Second Clock, Or Play Endless Until Your Third Miss.' },
    { title: '1v1 Battles', description: 'Challenge A Friend Or Get Matched For A Diamond Stake. You May Be Matched With An AI Opponent.' },
    { title: 'Leaderboards', description: 'Compare Scores For Today, The Last 7 Days, The Last 30 Days Or All Time.' },
    { title: 'Math And Strategy Rooms', description: 'Practice ICM, Cash Game, Tournament And GTO Questions, With An Explanation After Each One.' },
    { title: 'Four Free Rooms', description: `Daily Trivia, Poker History, Rules Quiz And Pro Knowledge Cost Nothing. Other Rooms Are ${PAID}, Or Free With VIP.` },
  ]),
});
