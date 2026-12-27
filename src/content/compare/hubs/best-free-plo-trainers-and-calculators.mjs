import { hub } from './build.mjs';
import ploMastermind from '../competitors/plo-mastermind.mjs';
import equilab from '../competitors/equilab.mjs';

export default hub([
  [ploMastermind, 'price', 'games', 'free'],
  [equilab, 'price', 'games', 'platforms'],
]);
