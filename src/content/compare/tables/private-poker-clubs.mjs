import { comparisonTable } from './build.mjs';
import pokerbros from '../competitors/pokerbros.mjs';
import pppoker from '../competitors/pppoker.mjs';
import clubgg from '../competitors/clubgg.mjs';
import facts from '../../product/facts/private-poker-clubs.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. PokerBros Vs. PPPoker Vs. ClubGG',
  ourName: 'Smarter.Poker Arena',
  competitors: [pokerbros, pppoker, clubgg],
  rows: [
    ['Cost', facts.price, 'price'],
    ['Games', 'NLH, PLO4/5/6/8, Pineapple And Short Deck', 'games'],
    ['Where It Runs', 'Any Web Browser', 'platforms'],
  ],
});
