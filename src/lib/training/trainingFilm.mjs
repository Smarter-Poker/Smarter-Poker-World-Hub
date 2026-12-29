import { VOICE_ORIGIN } from '../academy/lessonVoice.mjs';

export function trainingFilm(manifest, id, lang) {
  if (!['en', 'es', 'pt'].includes(lang) || typeof id !== 'string') return null;
  const record = manifest?.[id + '-' + lang];
  if (!Array.isArray(record)) return null;
  const [hash, seconds] = record;
  if (!/^[a-f0-9]{64}$/.test(hash) || !Number.isFinite(seconds) || seconds <= 0) return null;
  return {
    src: VOICE_ORIGIN + '/storage/v1/object/public/academy-films/training/' + hash + '.mp4',
    seconds: Math.ceil(seconds),
  };
}
