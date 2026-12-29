import React, { useEffect, useMemo, useRef, useState } from 'react';
import { trainingSampleSpanish } from '../../../lib/training/trainingSampleSpanish.mjs';
import { useAcademyPrefs, resolveCourseLang } from '../../../lib/academy/academyPrefs';
import Link from 'next/link';
import { readShelf, saveExample, offlineLesson } from '../../../lib/training/lessonShelf.mjs';
import TrainingFilm from './TrainingFilm';
import TrainingHandLab from './TrainingHandLab';
import TrainingChallenge from './TrainingChallenge';
import { relatedSpanish } from '../../../lib/training/trainingRelatedSpanish.mjs';
import { extraCount, trainingExtraExample } from '../../../lib/training/trainingExtraExample.mjs';
import TrainingWhiteboard from './TrainingWhiteboard';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import clips from '../../../content/academy/lessonVideos.json';
import { markVideoWatched } from '../../../lib/academy/videoProgress';
import { workedExampleMedia } from '../academy/AcademyWorkedExample';
import { trainingSampleLesson } from '../../../lib/training/trainingSampleLessons.mjs';
import { formatTrainingQuestionPrompt } from '../../../lib/training/formatQuestionPrompt.mjs';
import QuestionCardText from '../games/QuestionCardText';
import lobby from './TrainingLobby.module.css';
import styles from './TrainingLesson.module.css';

const VideoPlayer = dynamic(() => import('../academy/AcademyLessonVideoPlayer'), { ssr: false });

function LessonContent({ sample: original, gameId, lang }) {
  const es = lang === 'es';
  const feedback = useRef(null);
  const [choice, setChoice] = useState(null);
  const [watch, setWatch] = useState(null);
  const [initial] = useState(() => readShelf().saved[gameId]);
  const [index, setIndex] = useState(() => initial <= extraCount(gameId) ? initial : 0);
  const [saved, setSaved] = useState(initial !== undefined);
  const [saveError, setSaveError] = useState(false);
  const [large, setLarge] = useState(false);
  const [contrast, setContrast] = useState(false);
  const [recall, setRecall] = useState(false);
  const [guessed, setGuessed] = useState(false);
  const [retry, setRetry] = useState([]);
  const [reviewing, setReviewing] = useState(false);
  const fromFilm = useRef(false);
  function bookmark(next) {
    const ok = saveExample(gameId, next);
    setSaveError(!ok);
    if (ok) setSaved(next !== null);
  }
  function download() {
    const samples = [original, ...Array.from({ length: extraCount(gameId) }, (_, i) => trainingExtraExample(gameId, lang, i))];
    const file = new Blob([offlineLesson(original.principle, samples, lang)], { type: 'text/html;charset=utf-8' });
    const link = document.createElement('a');
    link.download = gameId + '-' + lang + '.html';
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  function advance() {
    const end = reviewing || index === extraCount(gameId);
    const next = end ? retry[0] ?? 0 : index + 1;
    if (end) {
      setReviewing(retry.length > 0);
      setRetry(retry.slice(1));
    }
    setChoice(null);
    setWatch(null);
    setGuessed(false);
    setIndex(next);
    if (saved) bookmark(next);
    top.current?.focus();
    top.current?.scrollIntoView?.({ block: 'start' });
  }
  const top = useRef(null);
  const sample = index ? trainingExtraExample(gameId, lang, index - 1) : original;
  function answer(item, video = false) {
    if (!reviewing && !choice && (guessed || item !== sample.answer)) {
      setRetry(previous => previous.includes(index) ? previous : [...previous, index]);
    }
    fromFilm.current = video;
    setChoice(item);
  }
  const spanish = es && relatedSpanish[original.clipSlug];
  useEffect(() => {
    if (choice && !fromFilm.current) feedback.current?.scrollIntoView?.({ block: 'nearest' });
    fromFilm.current = false;
  }, [choice]);
  const clip = clips.find((item) => item.slug === original.clipSlug);
  const media = useMemo(() => clip ? workedExampleMedia(clip) : null, [clip]);

  return (
    <div lang={lang} className={styles.lesson} data-large={large} data-contrast={contrast}>
      <div ref={top} tabIndex={-1}>
        <span>{es ? 'Ejemplo' : 'Example'} {index + 1} / {extraCount(gameId) + 1}</span>
      </div>
      {(!recall || choice) && <p>{es ? sample.principle : formatTrainingQuestionPrompt(sample.principle)}</p>}
      <ul className={styles.scene} aria-label={es ? 'Situación de práctica' : 'Practice Situation'}>
        {sample.facts.map((fact) => (
          <li key={fact}><QuestionCardText text={fact} /></li>
        ))}
      </ul>
      <strong id="training-sample-prompt"><QuestionCardText text={sample.question} /></strong>
      <div className={lobby.filterOptions} role="group" aria-labelledby="training-sample-prompt">
        {sample.choices.map((item) => (
          <button className={lobby.chromeButton} key={item} type="button"
            aria-pressed={choice === item} onClick={() => answer(item)}>
            {item}
          </button>
        ))}
      </div>
      <div role="status" aria-atomic="true">
        {choice && (
          <p ref={feedback} className={styles.feedback}>
            <strong>{choice === sample.answer ? (es ? 'Correcto.' : 'Correct.') : (es ? 'Respuesta: ' : 'Answer: ') + sample.answer + '.'}</strong>
            {' '}{es ? sample.why : formatTrainingQuestionPrompt(sample.why)}
          </p>
        )}
      </div>
      {choice && extraCount(gameId) > 0 && (
        <button type="button" className={lobby.chromeButton} onClick={advance}>
          {reviewing || index === extraCount(gameId) ? (retry.length ? (es ? 'Repasar' : 'Review Again') : (es ? 'Volver al inicio' : 'First Example')) : (es ? 'Otro ejemplo' : 'Next Example')}
        </button>
      )}
      {index === 0 && <TrainingFilm sample={original} onAnswer={item => answer(item, true)} id={gameId} lang={lang} active={watch} select={setWatch}
        title={es ? 'Ver explicación' : 'Watch Explanation'}
        transcript={[original.principle, ...original.facts, original.question, original.answer, original.why]} />}
      <details className={styles.options}>
        <summary>{es ? 'Opciones de estudio' : 'Study Options'}</summary>
        <label><input type="checkbox" checked={saved} onChange={() => bookmark(saved ? null : index)} />
          {es ? 'Guardar en este dispositivo' : 'Bookmark On This Device'}</label>
        {saveError && <p role="alert">{es ? 'No se pudo guardar.' : 'Could Not Save Changes'}</p>}
        <label><input type="checkbox" checked={recall} onChange={() => setRecall(!recall)} />
          {es ? 'Ocultar pista hasta responder' : 'Hide Hint Until Answered'}</label>
        <label><input type="checkbox" checked={large} onChange={() => setLarge(!large)} />
          {es ? 'Texto grande' : 'Large Text'}</label>
        <label><input type="checkbox" checked={contrast} onChange={() => setContrast(!contrast)} />
          {es ? 'Alto contraste' : 'High Contrast'}</label>
        <button type="button" className={lobby.chromeButton} onClick={download}>
          {es ? 'Descargar ejemplos sin conexión' : 'Download Offline Examples'}</button>
        {!choice && <label><input type="checkbox" checked={guessed} onChange={() => setGuessed(!guessed)} />
          {es ? 'No estoy seguro' : 'I Am Guessing'}</label>}
      </details>
      {choice && <TrainingHandLab gameId={gameId} lang={lang} />}
      {choice && <TrainingWhiteboard gameId={gameId} lang={lang} />}
      {spanish ? (
        <TrainingFilm id={'related-' + original.clipSlug} lang={lang} active={watch} select={setWatch}
          title={spanish.title} transcript={spanish.transcript} onEnded={() => markVideoWatched(clip.slug)} />
      ) : media && (
        <details open={watch === 'academy'} onToggle={(event) => {
          if (event.currentTarget.open) setWatch('academy');
          else if (watch === 'academy') setWatch(null);
        }}>
          <summary>{es ? (media.captions.es ? 'Video con subtítulos en español' : 'Video en inglés') : 'Related Video'} · {clip.seconds}s</summary>
          {watch === 'academy' && (
            <>
              <p>{clip.title}</p>
              <VideoPlayer lang={lang} media={media} autoPlay={false} onEnded={() => markVideoWatched(clip.slug)} />
            </>
          )}
        </details>
      )}
      {original.lessonHref && original.lessonTitle && (
        <Link className={styles.academy} href={es ? original.lessonHref + '&lang=es' : original.lessonHref} prefetch={false}>
          {es ? 'Ver lección en la Academia' : 'Academy · ' + original.lessonTitle}
        </Link>
      )}
    </div>
  );
}

// Hosted in TrainingLobbyDialog. Answers are disposable and never become
// graded attempts, personal records or credits toward a reward.
export default function TrainingLesson({ game, onPlay, onClose }) {
  const [prefs] = useAcademyPrefs();
  const [selected, setSelected] = useState(null);
  const lang = resolveCourseLang(selected, prefs);
  const es = lang === 'es';
  const original = trainingSampleLesson(game?.id);
  const sample = original && es ? { ...original, ...trainingSampleSpanish(game.id) } : original;
  return (
    <>
      <div className={lobby.dialogHeader}>
        <div>
          <span className={lobby.previewCategory}>{es ? 'Sin puntuación' : 'Ungraded Example'}</span>
          <h2 id="training-lesson-title">{game?.exerciseTitle || game?.name || 'Sample Lesson'}</h2>
        </div>
        <button type="button" className={lobby.chromeButton + ' ' + lobby.iconButton}
          aria-label={es ? 'Switch to English' : 'Cambiar a español'} onClick={() => setSelected(es ? 'en' : 'es')}>
          {es ? 'EN' : 'ES'}
        </button>
        <button type="button" className={lobby.chromeButton + ' ' + lobby.iconButton}
          aria-label={es ? 'Cerrar lección' : 'Close Lesson'} onClick={onClose}>
          <X size={21} aria-hidden="true" />
        </button>
      </div>
      <div className={lobby.dialogBody} key={game?.id}>
        {sample ? <LessonContent key={lang} lang={lang} gameId={game.id} sample={sample} /> : <p>No Example Available For This Game.</p>}
        {sample && <TrainingChallenge gameId={game.id} lang={lang} />}
      </div>
      {onPlay && (
        <div className={lobby.dialogFooter}>
          <button type="button" className={lobby.chromeButton + ' ' + lobby.primaryButton}
            onClick={() => onPlay()}>{es ? 'Practicar' : 'Play Drill'}</button>
        </div>
      )}
    </>
  );
}
