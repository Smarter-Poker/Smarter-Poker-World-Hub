import { comparisonTable } from './build.mjs';
import upswing from '../competitors/upswing.mjs';
import pokercoaching from '../competitors/pokercoaching.mjs';
import facts from '../../product/facts/preflop-charts-matrix.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. Upswing Poker Vs. PokerCoaching',
  ourName: 'Smarter.Poker Charts',
  competitors: [upswing, pokercoaching],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Charts', 'Color-Coded Interactive Grid', 'charts'],
    ['Devices', 'Any Browser', 'platforms'],
  ],
});
