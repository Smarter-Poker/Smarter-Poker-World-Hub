import films from '../../../content/academy/supplementFilms.json' with { type: 'json' };
import { VOICE_ORIGIN } from '../../../lib/academy/lessonVoice.mjs';

// Only select an authored alternative for the exact source revision. Keep
// the smaller local export in the chapter pack for offline playback.
export function supplementFilm(src) {
  if (typeof src !== 'string') return null;
  const key = src.match(/^\/academy\/(?:clips|foundations|course2)\/[a-z0-9-]+\.mp4\?v=[a-f0-9]+$/);
  const file = key && films[src];
  if (!file || !/^b\d+\/[a-f0-9]{64}\.mp4$/.test(file)) return null;
  return VOICE_ORIGIN + '/storage/v1/object/public/academy-films/' + file;
}

export function supplementPoster(movie) {
  const name = typeof movie === 'string' && movie.match(/\/([a-f0-9]{16})[a-f0-9]{48}\.mp4$/);
  return name ? '/academy/screenings/' + name[1] + '.webp' : null;
}
