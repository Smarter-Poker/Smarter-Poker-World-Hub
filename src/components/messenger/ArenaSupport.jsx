import React, { useRef, useState } from 'react';
import { authedFetch, getAuthUser } from '../../lib/authUtils';
import { trackClick } from '../../lib/onboarding/trackClick';
import styles from './ArenaRewards.module.css';

// Escalate only the player's submitted question, never the surrounding conversation.
export function ArenaSupport({ actorId, openThread, messageId }) {
    const [topic, setTopic] = useState('');
    const [question, setQuestion] = useState('');
    const [result, setResult] = useState('');
    const [sending, setSending] = useState(false);
    const locked = useRef(false);
    const [error, setError] = useState('');
    const choose = value => {
        setTopic(value);
        trackClick(messageId, 'help');
    };
    async function submit(event) {
        event.preventDefault();
        if (locked.current || !question.trim()) return;
        if (!actorId || getAuthUser()?.id !== actorId) {
            setError('Please sign in again before contacting Support.');
            return;
        }
        locked.current = true;
        setSending(true);
        setError('');
        try {
            const response = await authedFetch('/api/live-help/create-ticket', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subject: 'Poker Arena: ' + (topic || 'Player help'), description: question.trim() }),
            });
            const data = await response.json();
            if (!response.ok || !data.ticketId || !data.ticketNumber) {
                if (response.status >= 400 && response.status < 500) {
                    locked.current = false;
                    setError('Request declined. Check your sign-in or contact Support by email.');
                    return;
                }
                throw new Error('Unknown ticket status');
            }
            setResult(data.ticketNumber);
            setQuestion('');
        } catch {
            setError('We couldn’t confirm your request. Please check with Support before sending it again.');
        } finally {
            setSending(false);
        }
    }
    return <details className={styles.support}>
        <summary>Smarter.Poker Support</summary>
        <div className={styles.choices}>
            {openThread && <button type="button" onClick={openThread}>Open Support Chat</button>}
            <button type="button" aria-pressed={topic === 'Chips'} onClick={() => choose('Chips')}>How Do I Get Chips?</button>
            <button type="button" aria-pressed={topic === 'Diamonds'} onClick={() => choose('Diamonds')}>Where Are My Diamonds?</button>
            {topic === 'Chips' && <p key="chips"><span>Check My Rewards For A Free Spin. Diamond Spins Gives You A Chance To Win Chips. For Club Chips, Open The Cashier In Your Club.</span></p>}
            {topic === 'Diamonds' && <p key="diamonds"><span>My Rewards Shows Your Diamond Balance And Verification Status. If A Reward Is Missing, Contact Support Below.</span></p>}
            <a href="/hub/new-player-rewards" onClick={() => trackClick(messageId, 'rewards')}>My Rewards</a>
            <details>
                <summary>Contact Support</summary>
                {result ? <p role="status" key="sent"><span>{`Request Received. Your Ticket Is ${result}.`}</span></p> :
                    <form key="form" onSubmit={submit}>
                        <label>How Can We Help?
                            <textarea maxLength={1500} rows={3} required disabled={sending}
                                placeholder="Leave Out Passwords And Verification Codes."
                                value={question} onChange={event => setQuestion(event.target.value)} />
                        </label>
                        {error && <p role="alert"><span>{error}</span> <a href="mailto:support@smarter.poker">Email Support</a></p>}
                        <button type="submit" disabled={!question.trim() || sending || locked.current}>
                            <span key={sending ? 'busy' : 'ready'}>{sending ? 'Sending…' : 'Send To Support'}</span>
                        </button>
                    </form>}
            </details>
        </div>
    </details>;
}
