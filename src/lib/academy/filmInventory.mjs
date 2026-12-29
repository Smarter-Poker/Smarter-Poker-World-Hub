import { lessonIdForAuthoredKey } from '../../content/academy/activities/authoredKey.mjs';
import { AUTHORED_ACTIVITY_INDEX } from '../../content/academy/activities/authoredActivityCards.mjs';
import { pageVoiceTimings, pageVoiceUrl, validVoiceManifest } from './lessonVoice.mjs';
import { masterUrl } from '../../components/training/academy/masterUrl.mjs';

export function inspectFilmSet(topic, group, manifest, files, owners) {
  const id = lessonIdForAuthoredKey(topic);
  const languages = group === 'course-2' ? ['en'] : ['en','es'];
  const issues = [];
  let checked = 0;
  const entries = validVoiceManifest(manifest, group)?.lessons?.[topic];
  if (!id || !entries || !Object.keys(entries).length) return { topic, checked, issues: ['Missing Voice Index'] };
  if (!Array.isArray(files)) return { topic, checked, issues: ['Missing Film Index'] };
  const count = Object.keys(entries).length;
  if (files.length !== count) issues.push('Different Page Counts');
  for (let i = 0; i < count; i++) {
    for (const lang of languages) {
      const label = lang.toUpperCase() + ' · ' + (i+1);
      const voice = pageVoiceUrl(manifest,id,i,lang);
      const movie = masterUrl(files,i,lang,voice);
      if (!voice) issues.push(label + ' · Missing Voice');
      else if (!movie) issues.push(label + ' · Missing Or Mismatched Film');
      else if (owners.has(movie)) issues.push(label + ' · Duplicate Of ' + owners.get(movie));
      else owners.set(movie, topic + ' · ' + label);
      if (!pageVoiceTimings(manifest,id,i,lang)) issues.push(label + ' · Missing Sentence Timing');
      checked++;
    }
  }
  return { topic, checked, issues };
}

export async function scanFilmInventory(load, signal, progress) {
  const queue = Object.entries(AUTHORED_ACTIVITY_INDEX);
  const total = queue.length;
  const manifests = new Map();
  const owners = new Map();
  const results = [];
  async function worker() {
    while (queue.length && !signal.aborted) {
      const [topic,{group}] = queue.shift();
      if (!manifests.has(group)) manifests.set(group,load('/academy/voice/' + group + '.json',signal));
      try {
        const [manifest,files] = await Promise.all([manifests.get(group),load('/academy/films/' + topic + '.json',signal)]);
        if (signal.aborted) return;
        results.push(inspectFilmSet(topic,group,manifest,files,owners));
      } catch {
        if (signal.aborted) return;
        results.push({topic,checked:0,issues:['Could Not Read Index']});
      }
      progress(results.length,total);
    }
  }
  await Promise.all(Array.from({length:4},worker));
  return results.sort((a,b) => b.issues.length-a.issues.length || a.topic.localeCompare(b.topic));
}
