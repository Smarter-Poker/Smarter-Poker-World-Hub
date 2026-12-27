import { comparisonTable } from './build.mjs';
import equilab from '../competitors/equilab.mjs';
import icmizer from '../competitors/icmizer.mjs';
import facts from '../../product/facts/poker-equity-calculators.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. Equilab Vs. ICMIZER',
  ourName: 'Smarter.Poker Tools',
  competitors: [equilab, icmizer],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Games', '6 Games (NLH, PLO4/5/6, Stud, Razz)', 'games'],
    ['Devices', 'Web, Mac, iPhone, Android, PC', 'platforms'],
    ['Practice Tools', 'Links To Training Games', 'training'],
  ],
});
