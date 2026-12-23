// Rules, sources and how to edit: ./index.mjs
import { FREE_BUY_COUNT } from '../../../lib/freerolls/freeBuySchedule.mjs';

export default Object.freeze({
  id: 'freerolls',
  route: '/freerolls',
  items: [
    {
      question: 'Is A Freeroll Free If The Site Asks For A Deposit First?',
      answer: 'Read The Entry Rule, Not The Headline. Some Money Sites Limit Freerolls To Players Who Have Deposited. The Smarter.Poker Free Buys Have Zero Buy-In And No Deposit.',
      sources: [{ label: 'PokerNews On 888poker Freeroll Entry', href: 'https://www.pokernews.com/888-poker/freerolls.htm' }],
    },
    {
      question: 'What Are The Chips I Win Worth?',
      answer: 'They Are Club Chips With No Cash Value. You Use Them To Play In The Club. If You Want Cash Prizes, A Play-Chip Tournament Is The Wrong Place To Look.',
    },
    {
      question: `Which Of The ${FREE_BUY_COUNT} Daily Events Should I Pick?`,
      answer: 'The Morning Event Guarantees 250 Chips And The Afternoon Event Guarantees 500. The Other Three Build The Prize Pool From The Field. If You Want Practice With Fewer Distractions, Pick The Time You Can Play To The End.',
    },
  ],
  cluster: [
    { href: '/hub/daily-tournaments', label: 'Daily Tournament Schedules' },
    { href: '/guides/arena-events', label: 'A Tournament From Announcement To Results' },
    { href: '/tools/m-ratio-calculator', label: 'M-Ratio Calculator' },
    { href: '/tools/push-fold-calculator', label: 'Push Fold Calculator' },
  ],
});
