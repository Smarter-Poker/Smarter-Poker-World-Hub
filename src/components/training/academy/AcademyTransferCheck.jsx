import React, { useId, useState } from 'react';
import { getTransferExample } from '../../../content/academy/transferExamples';
import { orderedPracticeOptions } from './practiceOrder.mjs';
import styles from './AcademyTransferCheck.module.css';

export default function AcademyTransferCheck({ lessonId }) {
  const example = getTransferExample(lessonId);
  const promptId = useId();
  const [choice, setChoice] = useState(null);
  if (!example) return null;
  return (
    <details className={styles.practice}>
      <summary>Try Another Example</summary>
      <div>
        <p id={promptId}>{example.prompt}</p>
        <div className={styles.choices} role="group" aria-labelledby={promptId}>
          {orderedPracticeOptions(lessonId, example).map(({ label: option, id: index }) => (
            <button key={option} type="button" aria-pressed={choice === index} onClick={() => setChoice(index)}>
              {option}
            </button>
          ))}
        </div>
        {choice !== null && <p role="status">
          <strong>{choice === example.answerIndex ? 'That’s right. ' : 'Look again. '}</strong>
          {example.explanation}
          {choice !== example.answerIndex && <> <strong>Another Example. </strong>{example.retryExample}</>}
        </p>}
      </div>
    </details>
  );
}
