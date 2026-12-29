// Public exercises only. Never include a signed grading record in a movie.
import { TRAINING_LIBRARY } from '../../src/data/TRAINING_LIBRARY.js';
import { trainingSampleLesson } from '../../src/lib/training/trainingSampleLessons.mjs';
import { trainingSampleSpanish } from '../../src/lib/training/trainingSampleSpanish.mjs';
const seen = new Set();
for (const { id, name } of TRAINING_LIBRARY) {
  if (seen.has(id)) throw Error('Repeated lesson ' + id);
  seen.add(id);
  const en = trainingSampleLesson(id);
  const es = trainingSampleSpanish(id);
  if (!en || !es) throw Error('Missing lesson ' + id);
  console.log(JSON.stringify({id, name, en, es}));
}
