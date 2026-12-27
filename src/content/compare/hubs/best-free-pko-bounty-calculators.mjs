import { hub } from './build.mjs';
import icmizer from '../competitors/icmizer.mjs';
import hrc from '../competitors/hrc.mjs';

export default hub([
  [icmizer, 'price', 'games', 'free'],
  [hrc, 'price', 'games', 'free'],
]);
