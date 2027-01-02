import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import lessonVideoClips from '../../../content/academy/lessonVideos.json';
import { withClipLessonIds } from '../../../content/academy/lessonVideoLessons.mjs';
import { clipHasSpanishCaptions } from '../../../content/academy/englishOnlyClips.mjs';
import {
  getClipAssetUrl,
  getWatchedVideoSlugs,
  loadSpanishCaptionEntry,
  markVideoWatched,
} from '../../../lib/academy/videoProgress';
import { playerCopy } from '../../../lib/academy/lessonVideoPlayer.mjs';
import styles from './AcademyLesson.module.css';

// The shared lesson player (AcademyLessonVideoPlayer.jsx) brings speed,
// captions in the course language, the transcript, retry, muted autoplay and
// the narration/video coordination; it loads when the worked example opens.
const AcademyLessonVideoPlayer = dynamic(() => import('./AcademyLessonVideoPlayer'), { ssr: false });

const clips = withClipLessonIds(lessonVideoClips);
const clipsByLesson = new Map(clips.flatMap(clip => clip.lessons.map(id => [id, clip])));

/** A worked-example clip as a lesson player descriptor. */
export function workedExampleMedia(clip, titleEs) {
  return {
    id: 'clip:' + clip.slug,
    kind: 'lesson-clip',
    title: { en: clip.title, ...(titleEs ? { es: titleEs } : {}) },
    src: getClipAssetUrl(clip.slug, 'mp4'),
    poster: getClipAssetUrl(clip.slug, 'webp'),
    // A re-made clip has English captions only (englishOnlyClips.mjs); the player then shows English.
    captions: clipHasSpanishCaptions(clip.slug)
      ? { en: getClipAssetUrl(clip.slug, 'vtt'), es: getClipAssetUrl(clip.slug, 'es.vtt') }
      : { en: getClipAssetUrl(clip.slug, 'vtt') },
    transcript: { en: clip.transcript },
  };
}

function LessonVideo({ clip, lang }) {
  const [titleEs, setTitleEs] = useState(null);
  const [isWatched, setIsWatched] = useState(() => getWatchedVideoSlugs().has(clip.slug));
  const copy = playerCopy(lang);

  useEffect(() => {
    if (lang !== 'es') return undefined;
    let cancelled = false;
    loadSpanishCaptionEntry(clip.slug).then((entry) => {
      if (!cancelled) setTitleEs(entry?.titleEs || null);
    });
    return () => { cancelled = true; };
  }, [lang, clip.slug]);

  useEffect(() => {
    setIsWatched(getWatchedVideoSlugs().has(clip.slug));
    if (typeof window === 'undefined') return undefined;
    const handleWatched = () => setIsWatched(getWatchedVideoSlugs().has(clip.slug));
    window.addEventListener('sp-academy-video-watched', handleWatched);
    return () => window.removeEventListener('sp-academy-video-watched', handleWatched);
  }, [clip.slug]);

  const media = useMemo(() => workedExampleMedia(clip, titleEs), [clip, titleEs]);

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <p style={{ margin: 0, fontSize: 14 }}>
          <strong>{lang === 'es' && titleEs ? titleEs : clip.title}</strong> · {clip.seconds}s
        </p>
        {isWatched && (
          <span
            style={{
              padding: '2px 8px',
              borderRadius: 6,
              background: 'rgba(56, 189, 248, 0.18)',
              border: '1px solid rgba(125, 211, 252, 0.5)',
              color: '#BAE6FD',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            {copy.watched}
          </span>
        )}
      </div>
      <AcademyLessonVideoPlayer
        media={media}
        lang={lang}
        onEnded={() => {
          markVideoWatched(clip.slug);
          setIsWatched(true);
        }}
      />
    </div>
  );
}

export default function AcademyWorkedExample({ lessonId, lang = 'en', children }) {
  const clip = clipsByLesson.get(lessonId);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [lessonId]);

  return (
    <details key={lessonId} className={styles.disclosure} onToggle={event => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
    }}>
      {children}
      {clip && open && <LessonVideo key={clip.slug} clip={clip} lang={lang} />}
    </details>
  );
}
