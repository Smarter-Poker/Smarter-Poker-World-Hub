import { hub } from './build.mjs';
import equilab from '../competitors/equilab.mjs';
import flopzilla from '../competitors/flopzilla.mjs';

export default hub([
  [equilab, 'price', 'games', 'platforms'],
  [flopzilla, 'price', 'training', 'platforms'],
]);
