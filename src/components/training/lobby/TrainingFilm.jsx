import React, { useEffect, useRef, useState } from 'react';
import { trainingFilm } from '../../../lib/training/trainingFilm.mjs';
import films from '../../../lib/training/trainingFilms.json';
import answers from './TrainingFilmAnswers.json';
import styles from './TrainingLesson.module.css';
import player from './TrainingFilm.module.css';

function FilmPlayer({ film, answerAt, sample, onAnswer, lang, title, transcript, onEnded }) {
  const es = lang === 'es';
  const video = useRef(null);
  const decision = useRef(null);
  const armed = useRef(true);
  const position = useRef(0);
  const [asking, setAsking] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [failed, setFailed] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [slow, setSlow] = useState(false);
  const [load, setLoad] = useState(0);

  // Each question ends with a 1.8s silent countdown. Pause after the spoken
  // question but before the first answer frame, even at faster native speeds.
  const pauseAt = sample && Number.isFinite(answerAt) ? answerAt - 1.2 : null;
  useEffect(() => {
    if (asking) decision.current?.scrollIntoView?.({ block: 'nearest' });
  }, [asking]);

  function track(event) {
    const node = event.currentTarget;
    if (node !== video.current || node.readyState < 1) return;
    position.current = node.currentTime;
    if (pauseAt === null) return;
    if (!armed.current && node.currentTime < pauseAt - 0.5) {
      armed.current = true;
      setFeedback('');
      setAsking(false);
    } else if (armed.current && node.currentTime >= pauseAt) {
      armed.current = false;
      node.pause();
      if (node.currentTime >= answerAt - 0.1) {
        node.currentTime = pauseAt;
        position.current = pauseAt;
      }
      setAsking(true);
    }
  }

  function play() {
    const node = video.current;
    if (!node) return;
    node.play().catch(error => {
      if (video.current === node && error.name !== 'AbortError') {
        setFeedback(es ? 'Pulsa reproducir para continuar.' : 'Press play to continue.');
      }
    });
  }

  function replay() {
    if (!video.current) return;
    armed.current = true;
    position.current = 0;
    video.current.currentTime = 0;
    setAsking(false);
    setFeedback('');
    play();
  }

  function choose(value) {
    setAsking(false);
    setFeedback(value === sample.answer ? (es ? 'Correcto.' : 'Correct.')
      : (es ? 'Respuesta: ' : 'Answer: ') + sample.answer + '.');
    video.current?.focus?.({ preventScroll: true });
    onAnswer?.(value);
    play();
  }

  return (
    <div className={player.player} lang={lang}>
      {!failed && (
        <video key={load} ref={video} className={styles.film} aria-label={title} controls playsInline preload="metadata"
          src={film.src} onEnded={onEnded} onTimeUpdate={track} onSeeked={track}
          onPlay={() => setAsking(false)}
          onRateChange={event => setSlow(event.currentTarget.playbackRate === 0.75)}
          onLoadedMetadata={event => {
            const node = event.currentTarget;
            node.playbackRate = slow ? 0.75 : 1;
            if (position.current > 0 && position.current < node.duration) node.currentTime = position.current;
          }}
          onStalled={event => { if (!event.currentTarget.paused) setStalled(true); }}
          onPlaying={() => setStalled(false)}
          onCanPlay={() => setStalled(false)}
          onError={() => setFailed(true)} />
      )}
      {(failed || stalled) && (
        <div className={player.decision} role="alert">
          <p>{es ? 'Video interrumpido. Puedes leer la transcripción.' : 'Video interrupted. The transcript is available below.'}</p>
          <button type="button" onClick={() => {
            setStalled(false);
            setFailed(false);
            setLoad(value => value + 1);
          }}>{es ? 'Reintentar' : 'Retry Video'}</button>
        </div>
      )}
      {!failed && asking && (
        <div className={player.decision} ref={decision} role="group" aria-label={sample.question}>
          <p role="status">{sample.question}</p>
          <div className={player.controls}>
            {sample.choices.map(value => (
              <button key={value} type="button" className={player.choice} onClick={() => choose(value)}>{value}</button>
            ))}
          </div>
        </div>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {!failed && (
        <div className={player.controls}>
          <button type="button" onClick={replay}>{es ? 'Repetir video' : 'Replay Video'}</button>
          <button type="button" aria-pressed={slow} onClick={() => {
            const rate = slow ? 1 : 0.75;
            video.current.playbackRate = rate;
            setSlow(rate === 0.75);
          }}>{es ? 'Lento 0,75×' : 'Slow 0.75×'}</button>
        </div>
      )}
      <details>
        <summary>{es ? 'Transcripción' : 'Transcript'}</summary>
        {transcript.map((line, i) => <p key={i}>{line}</p>)}
      </details>
    </div>
  );
}

export default function TrainingFilm({ id, lang, title, transcript, onEnded, active, select, sample, onAnswer }) {
  const film = trainingFilm(films, id, lang);
  if (!film) return null;
  const hash = films[id + '-' + lang][0];
  return (
    <details open={active === id} onToggle={event => {
      if (event.currentTarget.open) select(id);
      else if (active === id) select(null);
    }}>
      <summary>{title} · {film.seconds}s</summary>
      {active === id && <FilmPlayer key={hash} film={film} answerAt={answers[hash]}
        sample={sample} onAnswer={onAnswer} lang={lang} title={title}
        transcript={transcript} onEnded={onEnded} />}
    </details>
  );
}
