import { hub } from './build.mjs';
import upswing from '../competitors/upswing.mjs';
import runItOnce from '../competitors/run-it-once.mjs';
import pokercoaching from '../competitors/pokercoaching.mjs';

export default hub([
  [upswing, 'price', 'charts', 'free'],
  [runItOnce, 'price', 'library', 'free'],
  [pokercoaching, 'price', 'quizzes', 'free'],
]);
