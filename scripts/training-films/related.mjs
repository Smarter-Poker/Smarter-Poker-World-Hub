import { relatedSpanish } from '../../src/lib/training/trainingRelatedSpanish.mjs';
import { TRAINING_LIBRARY } from '../../src/data/TRAINING_LIBRARY.js';
import { trainingSampleLesson } from '../../src/lib/training/trainingSampleLessons.mjs';
import clips from '../../src/content/academy/lessonVideos.json' with { type: 'json' };
for (const [slug,es] of Object.entries(relatedSpanish)) {
  const clip = clips.find(c=>c.slug===slug);
  const art = TRAINING_LIBRARY.find(g=>trainingSampleLesson(g.id)?.clipSlug===slug)?.id;
  if (!art || es.transcript.length!==clip?.transcript.length) throw Error(slug);
  console.log(JSON.stringify({id:'related-'+slug,art,title:es.title,es}));
}
