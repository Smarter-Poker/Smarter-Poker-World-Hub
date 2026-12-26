import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Play, X } from 'lucide-react';
import scenes from '../../../content/academy/openerScenes.json';
import styles from './LessonOpener.module.css';

const Player = dynamic(() => import('./AcademyLessonVideoPlayer'), { ssr: false });

export default function LessonOpener({ topic, title }) {
  const [open, setOpen] = useState(false);
  if (!Object.hasOwn(scenes, topic)) return null;
  const path = '/academy/openers/' + topic;
  const media = {
    id: 'opener:' + topic, kind: 'opener', title,
    src: path + '.mp4', captions: { en: path + '.vtt' },
  };
  return <div className={styles.preview}>
    <button type="button" data-training-raw-control="true" aria-expanded={open}
      onClick={() => setOpen(!open)} className={styles.toggle}
      style={{ '--scene': 'url(/images/smarterdesign/headers/' + scenes[topic] + '-scene.webp)' }}>
      {open ? <X aria-hidden="true" /> : <Play fill="currentColor" aria-hidden="true" />}
      <span>{open ? 'Close Preview' : 'Watch Lesson Preview'}</span>
    </button>
    {open && <Player media={media} />}
  </div>;
}
