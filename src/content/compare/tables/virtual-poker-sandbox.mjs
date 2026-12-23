import { comparisonTable } from './build.mjs';
import flopzilla from '../competitors/flopzilla.mjs';
import equilab from '../competitors/equilab.mjs';
import facts from '../../product/facts/virtual-poker-sandbox.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Study Lab Vs. Flopzilla Pro Vs. Equilab',
  ourName: 'Smarter.Poker',
  firstColumn: 'Capability',
  competitors: [flopzilla, equilab],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Study Tools', 'Spot Study, GTO Drills And A Leak Finder', 'training'],
    ['Devices', 'iPhone, iPad, Android And PC Browsers', 'platforms'],
  ],
});
