import { useState } from 'react';
import { useHubSwitches } from '../../hooks/useHubSwitches';
import { LOOKING_FOR_MAX } from '../../lib/hub/lookingFor.mjs';
import { phrase } from '../../lib/hub/words.mjs';
import styles from './HubPanels.module.css';

/** Optional. Nothing is sent until the player presses Send. */
export default function HubLookingFor({ words = null, start = '' }) {
    const isOn = useHubSwitches();
    const [text, setText] = useState(start);
    const [state, setState] = useState('');
    if (!isOn('looking-for')) return null;
    const send = async event => {
        event.preventDefault();
        if (text.trim().length < 2 || state === 'sending') return;
        setState('sending');
        try {
            const response = await fetch('/api/hub/looking-for', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ words: text }),
            });
            setState(response.ok ? 'sent' : 'failed');
        } catch { setState('failed'); }
    };
    if (state === 'sent') return <p className={styles.sent} role="status">{phrase(words, 'lookThanks')}</p>;
    return (
        <form className={styles.looking} onSubmit={send} data-hub-looking-for>
            <label htmlFor="hub-looking-for">{phrase(words, 'lookTitle')}</label>
            <small id="hub-looking-for-hint">{phrase(words, 'lookHint')}</small>
            <div>
                <input id="hub-looking-for" aria-describedby="hub-looking-for-hint" autoComplete="off" maxLength={LOOKING_FOR_MAX}
                    value={text} onChange={event => { setText(event.target.value); setState(''); }} />
                <button type="submit" disabled={text.trim().length < 2 || state === 'sending'}>{phrase(words, 'lookSend')}</button>
            </div>
            <p role="status">{state === 'failed' ? phrase(words, 'lookFailed') : ''}</p>
        </form>
    );
}
