import { hub } from './build.mjs';
import gtoWizard from '../competitors/gto-wizard.mjs';
import lucid from '../competitors/lucid.mjs';
import texassolver from '../competitors/texassolver.mjs';
import dto from '../competitors/dto.mjs';
import gtoPlus from '../competitors/gto-plus.mjs';

export default hub([
  [gtoWizard, 'price', 'training', 'free'],
  [lucid, 'price', 'platforms', 'free'],
  [texassolver, 'price', 'games', 'platforms'],
  [dto, 'price', 'training', 'platforms'],
  [gtoPlus, 'price', 'solver', 'platforms'],
]);
