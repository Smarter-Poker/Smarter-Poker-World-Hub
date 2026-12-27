import { VOICE_ORIGIN, safeVoiceUrl } from '../../../lib/academy/lessonVoice.mjs';

export function masterUrl(entries,index,lang,voice) {
  const entry=entries?.[index]?.[lang];
  if (!entry || !safeVoiceUrl(voice) || !voice.endsWith('/'+lang+'/'+entry.voice+'.m4a')) return null;
  if (!/^[a-f0-9]{64}$/.test(entry.voice) || !/^(?:b\d+\/)?[a-f0-9]{64}\.mp4$/.test(entry.file)) return null;
  return VOICE_ORIGIN+'/storage/v1/object/public/academy-films/'+entry.file;
}
