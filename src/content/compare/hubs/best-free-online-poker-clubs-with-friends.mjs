import { hub } from './build.mjs';
import pokernow from '../competitors/pokernow.mjs';
import clubgg from '../competitors/clubgg.mjs';
import pokerbros from '../competitors/pokerbros.mjs';
import pppoker from '../competitors/pppoker.mjs';
import pokerrrr2 from '../competitors/pokerrrr-2.mjs';

export default hub([
  [pokernow, 'price', 'clubs', 'platforms'],
  [clubgg, 'price', 'games', 'platforms'],
  [pokerbros, 'price', 'games', 'platforms'],
  [pppoker, 'price', 'games', 'platforms'],
  [pokerrrr2, 'price', 'clubs', 'platforms'],
]);
