import { useRef, useState } from 'react';
import clips from '../../../content/academy/lessonVideos.json';
import styles from './AcademyLesson.module.css';

const clipsByLesson = new Map(clips.flatMap(clip => clip.lessons.map(id => [id, clip])));

function LessonVideo({ clip }) {
  const video = useRef(null);
  const [failed, setFailed] = useState(false);
  const base = '/academy/clips/' + clip.slug;
  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <p style={{ margin: 0 }}><strong>{clip.title}</strong> · {clip.seconds}s</p>
      <video ref={video} controls playsInline preload="none" poster={base + '.webp'}
        aria-label={clip.title} onError={() => setFailed(true)}
        style={{ width: '100%', height: 'auto', maxHeight: '65svh', aspectRatio: '660 / 864', background: '#08111c' }}>
        <source src={base + '.mp4'} type="video/mp4" onError={() => setFailed(true)} />
        <track kind="captions" src={base + '.vtt'} srcLang="en" label="English" default />
      </video>
      {failed ? <p role="status">The Clip Could Not Load. Read Its Transcript Below.</p> : (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          Playback Speed
          <select defaultValue="1" onChange={event => { if (video.current) video.current.playbackRate = Number(event.target.value); }}
            style={{ minHeight: 44, font: 'inherit', color: 'inherit', background: '#102438' }}>
            {[0.75, 1, 1.25, 1.5].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
          </select>
        </label>
      )}
      <details className={styles.disclosure} open={failed || undefined}>
        <summary>Read The Transcript</summary>
        {clip.transcript.map(line => <p key={line} data-preserve-case="true">{line}</p>)}
      </details>
    </div>
  );
}

export default function AcademyWorkedExample({ lessonId, children }) {
  const clip = clipsByLesson.get(lessonId);
  const [open, setOpen] = useState(false);
  return (
    <details className={styles.disclosure} onToggle={event => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
    }}>
      {children}
      {clip && open && <LessonVideo key={clip.slug} clip={clip} />}
    </details>
  );
}
