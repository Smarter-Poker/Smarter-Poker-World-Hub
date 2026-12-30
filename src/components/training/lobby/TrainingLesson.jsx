import { savedLanguage, selectLanguage } from '../../../lib/training/lessonLanguage.mjs';
import { trainingPortuguese, trainingPortugueseTitle } from '../../../lib/training/trainingPortuguese.mjs';
import { authedFetch } from '../../../lib/authUtils';
import TrainingPortugueseVoice from './TrainingPortugueseVoice';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { trainingSampleSpanish } from '../../../lib/training/trainingSampleSpanish.mjs';
import { useAcademyPrefs, resolveCourseLang } from '../../../lib/academy/academyPrefs';
import Link from 'next/link';
import { watchShelf, readShelf, saveExample, offlineLesson } from '../../../lib/training/lessonShelf.mjs';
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

function LessonContent({ sample: original, gameId, lang, ownerId, sync }) {
  const syncStatus = sync?.status;
  const es = lang === 'es';
  const pt = lang === 'pt';
  const feedback = useRef(null);
  const [choice, setChoice] = useState(null);
  const [watch, setWatch] = useState(null);
  const [initial] = useState(() => readShelf(ownerId).saved[gameId]);
  const [index, setIndex] = useState(() => initial <= extraCount(gameId) ? initial : 0);
  const [bookmarkIndex, setBookmarkIndex] = useState(initial);
  const saved = bookmarkIndex === index;
  const canResume = useRef(true);
  function interacted() {
    canResume.current = false;
  }
  useEffect(() => {
    if (!sync) return;
    const remote = sync.shelf.saved[gameId];
    setBookmarkIndex(remote);
    // Direct entry can precede the first account read. Never jump during
    // an answer or film, or advance a different bookmark on the next tap.
    if (canResume.current && sync.status === 'synced') {
      canResume.current = false;
      if (remote !== undefined && remote <= extraCount(gameId)) setIndex(remote);
    }
  }, [sync, gameId]);
  const [saveError, setSaveError] = useState(false);
  const [large, setLarge] = useState(false);
  const [contrast, setContrast] = useState(false);
  const [recall, setRecall] = useState(false);
  const [guessed, setGuessed] = useState(false);
  const [retry, setRetry] = useState([]);
  const [reviewing, setReviewing] = useState(false);
  const fromFilm = useRef(false);
  function bookmark(next) {
    const ok = saveExample(gameId, next, ownerId);
    setSaveError(!ok);
    if (ok) setBookmarkIndex(next);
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
    if (saved && readShelf(ownerId).saved[gameId] === index) bookmark(next);
    top.current?.focus();
    top.current?.scrollIntoView?.({ block: 'start' });
  }
  const top = useRef(null);
  const sample = index ? trainingExtraExample(gameId, lang, index - 1) : original;
  function answer(item, video = false) {
    interacted();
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
    <div lang={lang} className={styles.lesson} data-large={large} data-contrast={contrast}
      onPointerDownCapture={interacted} onKeyDownCapture={interacted} onClickCapture={interacted}>
      <div ref={top} tabIndex={-1}>
        <span>{pt ? 'Exemplo' : es ? 'Ejemplo' : 'Example'} {index + 1} / {extraCount(gameId) + 1}</span>
      </div>
      {(!recall || choice) && <p>{pt || es ? sample.principle : formatTrainingQuestionPrompt(sample.principle)}</p>}
      <ul className={styles.scene} aria-label={pt ? 'Situação de prática' : es ? 'Situación de práctica' : 'Practice Situation'}>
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
            <strong>{choice === sample.answer ? (pt ? 'Correto.' : es ? 'Correcto.' : 'Correct.') : (pt ? 'Resposta: ' : es ? 'Respuesta: ' : 'Answer: ') + sample.answer + '.'}</strong>
            {' '}{pt || es ? sample.why : formatTrainingQuestionPrompt(sample.why)}
          </p>
        )}
      </div>
      {choice && extraCount(gameId) > 0 && (
        <button type="button" className={lobby.chromeButton} onClick={advance}>
          {reviewing || index === extraCount(gameId) ? (retry.length ? (pt ? 'Revisar' : es ? 'Repasar' : 'Review Again') : (pt ? 'Voltar ao início' : es ? 'Volver al inicio' : 'First Example')) : (pt ? 'Próximo exemplo' : es ? 'Otro ejemplo' : 'Next Example')}
        </button>
      )}
      {pt && !watch && <TrainingPortugueseVoice key={index} sample={sample} answered={!!choice} hideHint={recall} />}
      {index === 0 && <TrainingFilm sample={original} onAnswer={item => answer(item, true)} id={gameId} lang={lang} active={watch} select={setWatch}
        title={pt ? 'Ver explicação' : es ? 'Ver explicación' : 'Watch Explanation'}
        transcript={[original.principle, ...original.facts, original.question, original.answer, original.why]} />}
      <details className={styles.options}>
        <summary>{pt ? 'Opções de estudo' : es ? 'Opciones de estudio' : 'Study Options'}</summary>
        <label><input type="checkbox" checked={saved} onChange={() => bookmark(saved ? null : index)} />
          {ownerId ? (pt ? 'Salvar na conta' : es ? 'Guardar en mi cuenta' : 'Bookmark In My Account')
            : pt ? 'Salvar neste dispositivo' : es ? 'Guardar en este dispositivo' : 'Bookmark On This Device'}</label>
        {saved && syncStatus && <p role="status">{syncStatus === 'synced'
          ? (pt ? 'Sincronizado.' : es ? 'Sincronizado.' : 'Synced.')
          : syncStatus === 'pending' ? (pt ? 'Sincronizando…' : es ? 'Sincronizando…' : 'Syncing…')
            : (pt ? 'Salvo no dispositivo. Sincronização pendente.' : es ? 'Guardado en el dispositivo. Sincronización pendiente.' : 'Saved on this device. Sync pending.')}</p>}
        {saveError && <p role="alert">{pt ? 'Não foi possível salvar.' : es ? 'No se pudo guardar.' : 'Could Not Save Changes'}</p>}
        <label><input type="checkbox" checked={recall} onChange={() => setRecall(!recall)} />
          {pt ? 'Ocultar dica até responder' : es ? 'Ocultar pista hasta responder' : 'Hide Hint Until Answered'}</label>
        <label><input type="checkbox" checked={large} onChange={() => setLarge(!large)} />
          {pt ? 'Texto grande' : es ? 'Texto grande' : 'Large Text'}</label>
        <label><input type="checkbox" checked={contrast} onChange={() => setContrast(!contrast)} />
          {pt ? 'Alto contraste' : es ? 'Alto contraste' : 'High Contrast'}</label>
        <button type="button" className={lobby.chromeButton} onClick={download}>
          {pt ? 'Baixar exemplos para usar offline' : es ? 'Descargar ejemplos sin conexión' : 'Download Offline Examples'}</button>
        {!choice && <label><input type="checkbox" checked={guessed} onChange={() => setGuessed(!guessed)} />
          {pt ? 'Estou em dúvida' : es ? 'No estoy seguro' : 'I Am Guessing'}</label>}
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
          <summary>{pt ? 'Vídeo relacionado em inglês' : es ? (media.captions.es ? 'Video con subtítulos en español' : 'Video en inglés') : 'Related Video'} · {clip.seconds}s</summary>
          {watch === 'academy' && (
            <>
              <p>{clip.title}</p>
              <VideoPlayer lang={pt ? 'en' : lang} media={media} autoPlay={false} onEnded={() => markVideoWatched(clip.slug)} />
            </>
          )}
        </details>
      )}
      {original.lessonHref && original.lessonTitle && (
        <Link className={styles.academy} href={pt ? original.lessonHref + '&lang=en' : es ? original.lessonHref + '&lang=es' : original.lessonHref} prefetch={false}>
          {pt ? 'Ver aula em inglês' : es ? 'Ver lección en la Academia' : 'Academy · ' + original.lessonTitle}
        </Link>
      )}
    </div>
  );
}

// Hosted in TrainingLobbyDialog. Answers are disposable and never become
// graded attempts, personal records or credits toward a reward.
export default function TrainingLesson({ game, onPlay, onClose, ownerId, shelfMounted }) {
  const [prefs] = useAcademyPrefs();
  const [selected, setSelected] = useState(savedLanguage);
  const [sync, setSync] = useState(null);
  useEffect(() => {
    setSync(null);
    if (ownerId) return watchShelf(ownerId, authedFetch, (shelf, status) =>
      setSync({ ownerId, shelf, status }), { observeOnly: shelfMounted });
  }, [ownerId, shelfMounted]);
  function changeLanguage(value) {
    if (selectLanguage(value)) setSelected(value);
  }
  const lang = selected || resolveCourseLang(null, prefs);
  const es = lang === 'es';
  const pt = lang === 'pt';
  const original = trainingSampleLesson(game?.id);
  const sample = pt ? trainingPortuguese(game?.id) : original && es ? { ...original, ...trainingSampleSpanish(game.id) } : original;
  return (
    <>
      <div lang={lang} className={lobby.dialogHeader + ' ' + styles.lessonHeader}>
        <div>
          <span className={lobby.previewCategory}>{pt ? 'Exemplo sem pontuação' : es ? 'Sin puntuación' : 'Ungraded Example'}</span>
          <h2 id="training-lesson-title">{(pt && trainingPortugueseTitle(game?.id)) || game?.exerciseTitle || game?.name || 'Sample Lesson'}</h2>
        </div>
        <select className={styles.language} aria-label={pt ? 'Idioma da aula' : es ? 'Idioma de la lección' : 'Lesson language'}
          value={lang} onChange={event => changeLanguage(event.target.value)}>
          <option value="en" lang="en" aria-label="English">EN</option>
          <option value="es" lang="es" aria-label="Español">ES</option>
          <option value="pt" lang="pt" aria-label="Português">PT</option>
        </select>
        <button type="button" className={lobby.chromeButton + ' ' + lobby.iconButton}
          aria-label={pt ? 'Fechar aula' : es ? 'Cerrar lección' : 'Close Lesson'} onClick={onClose}>
          <X size={21} aria-hidden="true" />
        </button>
      </div>
      <div className={lobby.dialogBody} key={game?.id + lang}>
        {sample ? <LessonContent key={lang + ownerId} ownerId={ownerId} sync={sync?.ownerId === ownerId ? sync : null} lang={lang} gameId={game.id} sample={sample} /> : <p>{pt ? 'Exemplo indisponível.' : es ? 'Ejemplo no disponible.' : 'No Example Available For This Game.'}</p>}
        {sample && <TrainingChallenge gameId={game.id} lang={lang} />}
      </div>
      {onPlay && (
        <div lang={lang} className={lobby.dialogFooter}>
          <button type="button" className={lobby.chromeButton + ' ' + lobby.primaryButton}
            onClick={() => onPlay()}>{pt ? 'Praticar' : es ? 'Practicar' : 'Play Drill'}</button>
        </div>
      )}
    </>
  );
}
