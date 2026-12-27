import { comparisonTable } from './build.mjs';
import bravo from '../competitors/bravo.mjs';
import pokeratlas from '../competitors/pokeratlas.mjs';
import facts from '../../product/facts/club-commander.mjs';

export default comparisonTable({
  title: 'Club Commander Vs. Bravo Poker Live Vs. PokerAtlas TableCaptain',
  ourName: 'Smarter.Poker Club Commander',
  competitors: [bravo, pokeratlas],
  rows: [
    ['Pricing', facts.price, 'roomPrice'],
    ['Waitlist', 'Players Can Add Themselves From Their Phones', 'roomWaitlist'],
    ['Tournaments', 'Registration And Clocks', 'roomTournaments'],
    ['Player Access', 'Any Web Browser', 'platforms'],
  ],
});
