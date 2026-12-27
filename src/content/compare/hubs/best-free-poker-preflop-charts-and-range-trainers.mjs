import { hub } from './build.mjs';
import freebetrange from '../competitors/freebetrange.mjs';
import gtoWizard from '../competitors/gto-wizard.mjs';
import lucid from '../competitors/lucid.mjs';

export default hub([
  [freebetrange, 'price', 'games', 'free'],
  [gtoWizard, 'price', 'training', 'free'],
  [lucid, 'price', 'platforms', 'free'],
]);
