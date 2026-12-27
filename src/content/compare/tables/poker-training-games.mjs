import { comparisonTable } from './build.mjs';
import dto from '../competitors/dto.mjs';
import fearlessRiver from '../competitors/fearless-river.mjs';
import facts from '../../product/facts/poker-training-games.mjs';

export default comparisonTable({
  title: 'Smarter.Poker Vs. DTO Poker Vs. Fearless River (Formerly LearnWPT)',
  ourName: 'Smarter.Poker',
  competitors: [dto, fearlessRiver],
  rows: [
    ['Pricing', facts.price, 'price'],
    ['Feedback', 'Graded Against The Solved Strategy', 'training'],
    ['Devices', 'Web, iPhone, iPad, Android, PC', 'platforms'],
  ],
});
