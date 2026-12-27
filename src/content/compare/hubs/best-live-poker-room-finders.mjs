import { hub } from './build.mjs';
import pokeratlas from '../competitors/pokeratlas.mjs';
import bravo from '../competitors/bravo.mjs';

export default hub([
  [pokeratlas, 'price', 'coverage', 'platforms'],
  [bravo, 'price', 'coverage', 'platforms'],
]);
