import { useState } from 'react';
import { countNavigation, TROUBLE } from '../../lib/hub/navigationCounts.mjs';
import { phrase } from '../../lib/hub/words.mjs';
import styles from './HubPanels.module.css';

/** One tap says what went wrong and answers with the next thing to try. */
export default function HubTrouble({ words = null, source = 'directory' }) {
    const [picked, setPicked] = useState(null);
    const text = item => words?.trouble[item.id] ?? [item.label, item.next];
    const pick = item => {
        if (picked?.id !== item.id) countNavigation('trouble', item.id, source);
        setPicked(item);
    };
    return (
        <details className={styles.trouble} data-hub-trouble>
            <summary>{phrase(words, 'trouble')}</summary>
            <div className={styles.choices}>
                {TROUBLE.map(item => (
                    <button type="button" key={item.id} aria-pressed={picked?.id === item.id} onClick={() => pick(item)}>{text(item)[0]}</button>
                ))}
            </div>
            <p role="status">{picked ? text(picked)[1] : ''}</p>
        </details>
    );
}
