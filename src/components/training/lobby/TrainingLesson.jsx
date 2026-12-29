import React, { useEffect, useMemo, useRef, useState } from 'react';
import { trainingSampleSpanish } from '../../../lib/training/trainingSampleSpanish.mjs';
import { useAcademyPrefs, resolveCourseLang } from '../../../lib/academy/academyPrefs';
import Link from 'next/link';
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
  const [index, setIndex] = useState(0);
  const top = useRef(null);
  const sample = index ? trainingExtraExample(gameId, lang, index - 1) : original;
  const spanish = es && relatedSpanish[original.clipSlug];
  useEffect(() => {
    if (choice) feedback.current?.scrollIntoView?.({ block: 'nearest' });
  }, [choice]);
  const clip = clips.find((item) => item.slug === original.clipSlug);
  const media = useMemo(() => clip ? workedExampleMedia(clip) : null, [clip]);

  return (
    <div lang={lang} className={styles.lesson}>
      <p ref={top} tabIndex={-1}>{es ? sample.principle : formatTrainingQuestionPrompt(sample.principle)}</p>
      <ul className={styles.scene} aria-label={es ? 'Situación de práctica' : 'Practice Situation'}>
        {sample.facts.map((fact) => (
          <li key={fact}><QuestionCardText text={fact} /></li>
        ))}
      </ul>
      <strong id="training-sample-prompt"><QuestionCardText text={sample.question} /></strong>
      <div className={lobby.filterOptions} role="group" aria-labelledby="training-sample-prompt">
        {sample.choices.map((item) => (
          <button className={lobby.chromeButton} key={item} type="button"
            aria-pressed={choice === item} onClick={() => setChoice(item)}>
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
        <button type="button" className={lobby.chromeButton} onClick={() => {
          setChoice(null);
          setWatch(null);
          setIndex((index + 1) % (1 + extraCount(gameId)));
          top.current?.focus();
          top.current?.scrollIntoView?.({ block: 'start' });
        }}>
          {index === extraCount(gameId) ? (es ? 'Volver al inicio' : 'First Example') : (es ? 'Otro ejemplo' : 'Next Example')}
        </button>
      )}
      {index === 0 && <TrainingFilm id={gameId} lang={lang} active={watch} select={setWatch}
        title={es ? 'Ver explicación' : 'Watch Explanation'}
        transcript={[original.principle, ...original.facts, original.question, original.answer, original.why]} />}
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
