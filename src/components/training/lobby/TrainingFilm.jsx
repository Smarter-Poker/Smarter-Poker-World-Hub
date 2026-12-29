import React, { useState } from 'react';
import { trainingFilm } from '../../../lib/training/trainingFilm.mjs';
import films from '../../../lib/training/trainingFilms.json';
import styles from './TrainingLesson.module.css';
import lobby from './TrainingLobby.module.css';

export default function TrainingFilm({ id, lang, title, transcript, onEnded, active, select }) {
  const [failed, setFailed] = useState(false);
  const es = lang === 'es';
  const film = trainingFilm(films, id, lang);
  if (!film) return null;
  return (
    <details open={active === id} onToggle={event => {
      if (event.currentTarget.open) select(id);
      else if (active === id) select(null);
    }}>
      <summary>{title} · {film.seconds}s</summary>
      {active === id && <>
        {failed ? <div role="alert">
          <p>{es ? 'Video no disponible.' : 'Video Unavailable'}</p>
          <button type="button" className={lobby.chromeButton} onClick={() => setFailed(false)}>
            {es ? 'Reintentar' : 'Retry Video'}
          </button>
        </div> : (
          <video className={styles.film} aria-label={title} controls playsInline preload="metadata"
            src={film.src} onEnded={onEnded} onError={() => setFailed(true)} />
        )}
        <details>
          <summary>{es ? 'Transcripción' : 'Transcript'}</summary>
          {transcript.map((line, i) => <p key={i}>{line}</p>)}
        </details>
      </>}
    </details>
  );
}
