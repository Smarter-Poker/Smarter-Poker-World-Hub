import React, { useMemo, useState } from 'react';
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

function LessonContent({ sample }) {
  const [choice, setChoice] = useState(null);
  const [watch, setWatch] = useState(false);
  const clip = clips.find((item) => item.slug === sample.clipSlug);
  const media = useMemo(() => clip ? workedExampleMedia(clip) : null, [clip]);

  return (
    <div className={styles.lesson}>
      <p>{formatTrainingQuestionPrompt(sample.principle)}</p>
      <ul className={styles.scene} aria-label="Practice Situation">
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
          <p className={styles.feedback}>
            <strong>{choice === sample.answer ? 'Correct.' : 'Answer: ' + sample.answer + '.'}</strong>
            {' '}{formatTrainingQuestionPrompt(sample.why)}
          </p>
        )}
      </div>
      {media && (
        <details onToggle={(event) => setWatch(event.currentTarget.open)}>
          <summary>Related Video · {clip.seconds}s</summary>
          {watch && (
            <>
              <p>{clip.title}</p>
              <VideoPlayer media={media} autoPlay={false} onEnded={() => markVideoWatched(clip.slug)} />
            </>
          )}
        </details>
      )}
    </div>
  );
}

// Hosted in TrainingLobbyDialog. Answers are disposable and never become
// graded attempts, personal records or credits toward a reward.
export default function TrainingLesson({ game, onPlay, onClose }) {
  const sample = trainingSampleLesson(game?.id);
  return (
    <>
      <div className={lobby.dialogHeader}>
        <div>
          <span className={lobby.previewCategory}>Ungraded Example</span>
          <h2 id="training-lesson-title">{game?.exerciseTitle || game?.name || 'Sample Lesson'}</h2>
        </div>
        <button type="button" className={lobby.chromeButton + ' ' + lobby.iconButton}
          aria-label="Close Lesson" onClick={onClose}>
          <X size={21} aria-hidden="true" />
        </button>
      </div>
      <div className={lobby.dialogBody} key={game?.id}>
        {sample ? <LessonContent sample={sample} /> : <p>No Example Available For This Game.</p>}
      </div>
      {onPlay && (
        <div className={lobby.dialogFooter}>
          <button type="button" className={lobby.chromeButton + ' ' + lobby.primaryButton}
            onClick={() => onPlay()}>Play Drill</button>
        </div>
      )}
    </>
  );
}
