import { comparisonTable } from './build.mjs';
import pokeratlas from '../competitors/pokeratlas.mjs';
import bravo from '../competitors/bravo.mjs';
import facts from '../../product/facts/poker-near-me.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. PokerAtlas Vs. Bravo Poker Live',
  ourName: 'Smarter.Poker Near Me',
  competitors: [pokeratlas, bravo],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['What It Lists', '1,800+ Tournaments Listed Weekly, Rooms And Series', 'coverage'],
    ['Devices', 'Any Web Browser', 'platforms'],
  ],
});
