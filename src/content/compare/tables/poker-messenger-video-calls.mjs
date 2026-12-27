import { comparisonTable } from './build.mjs';
import pokerup from '../competitors/pokerup.mjs';
import facts from '../../product/facts/poker-messenger-video-calls.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. PokerUp',
  ourName: 'Smarter.Poker',
  competitors: [pokerup],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Video', 'One-On-One Video Calls', 'video'],
    ['Devices', 'Any Browser On A Phone Or Computer', 'platforms'],
  ],
});
