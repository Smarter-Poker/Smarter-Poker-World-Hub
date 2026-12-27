import { comparisonTable } from './build.mjs';
import pokercoaching from '../competitors/pokercoaching.mjs';
import pokercode from '../competitors/pokercode.mjs';
import facts from '../../product/facts/interactive-video-coaching.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. PokerCoaching Vs. Pokercode',
  ourName: 'Smarter.Poker',
  competitors: [pokercoaching, pokercode],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Quizzes', 'Pause Quizzes At Your Own Marks Or Creator Chapters', 'quizzes'],
    ['Trying It Free', 'No Card Needed', 'free'],
  ],
});
