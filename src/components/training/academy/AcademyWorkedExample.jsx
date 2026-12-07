import { useEffect, useRef, useState } from 'react';
import clips from '../../../content/academy/lessonVideos.json';
import styles from './AcademyLesson.module.css';

const clipsByLesson = new Map(clips.flatMap(clip => clip.lessons.map(id => [id, clip])));

function LessonVideo({ clip }) {
  const video = useRef(null);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const base = '/academy/clips/' + clip.slug;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleMediaPlay = (event) => {
      const source = event?.detail?.source;
      const slug = event?.detail?.slug;
      const isCompetingMedia = source === 'tts' || (source === 'video' && slug !== clip.slug);
      if (isCompetingMedia && video.current && !video.current.paused) {
        video.current.pause();
      }
    };
    window.addEventListener('sp-academy-media-play', handleMediaPlay);
    return () => window.removeEventListener('sp-academy-media-play', handleMediaPlay);
  }, [clip.slug]);

  const applyPlaybackSpeed = (next) => {
    setSpeed(next);
    if (video.current) {
      video.current.playbackRate = next;
      video.current.defaultPlaybackRate = next;
    }
  };

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <p style={{ margin: 0 }}><strong>{clip.title}</strong> · {clip.seconds}s</p>
      <video
        ref={video}
        controls
        playsInline
        preload="none"
        poster={base + '.webp'}
        aria-label={clip.title}
        onLoadedMetadata={() => {
          if (video.current) {
            video.current.playbackRate = speed;
            video.current.defaultPlaybackRate = speed;
          }
        }}
        onPlay={() => {
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
            window.dispatchEvent(
              new CustomEvent('sp-academy-media-play', { detail: { source: 'video', slug: clip.slug } }),
            );
          }
        }}
        onError={() => setFailed(true)}
        style={{
          width: '100%',
          height: 'auto',
          maxHeight: '65svh',
          aspectRatio: '660 / 864',
          borderRadius: 8,
          background: '#08111c',
        }}
      >
        <source src={base + '.mp4'} type="video/mp4" onError={() => setFailed(true)} />
        <track kind="captions" src={base + '.vtt'} srcLang="en" label="English" default />
      </video>
      {failed ? <p role="status">The Clip Could Not Load. Read Its Transcript Below.</p> : (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          Playback Speed
          <select
            value={speed}
            onChange={(event) => applyPlaybackSpeed(Number(event.target.value))}
            style={{
              minHeight: 44,
              fontSize: 16,
              fontFamily: 'inherit',
              color: 'inherit',
              background: '#102438',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.35)',
              padding: '0 8px',
            }}
          >
            {[0.75, 1, 1.25, 1.5].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
          </select>
        </label>
      )}
      <details className={styles.disclosure} open={failed || undefined}>
        <summary>Read The Transcript</summary>
        {clip.transcript.map((line, idx) => <p key={`${clip.slug}-${idx}`} data-preserve-case="true">{line}</p>)}
      </details>
    </div>
  );
}

export default function AcademyWorkedExample({ lessonId, children }) {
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
      {clip && open && <LessonVideo key={clip.slug} clip={clip} />}
    </details>
  );
}
