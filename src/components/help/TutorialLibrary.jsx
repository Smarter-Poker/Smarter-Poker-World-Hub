import { useState } from 'react';
import { PAGE_GUIDES, watchGuide } from '../../tutorials/pageGuideRoutes.mjs';
import { toast } from '../../stores/toastStore';
import styles from './TutorialLibrary.module.css';

const Play = () => (
    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#063867" stroke="#a2dafa" strokeWidth="1.5" /><path d="M10 7l7 5-7 5z" fill="#fff" /></svg>
);

/** Every Geeves walkthrough in one place, playable without leaving Help. */
export default function TutorialLibrary() {
    const [loading, setLoading] = useState(false);
    // The World Hub tour is its own lesson, not a page guide.
    const watchHub = async () => {
        if (loading) return;
        setLoading(true);
        try {
            const { startWorldTour } = await import('../../tutorials/worldTour');
            const opened = await startWorldTour({ world: 'poker', manual: true, signal: new AbortController().signal });
            if (!opened) throw new Error('Tutorial Unavailable');
        } catch {
            toast.error('Tutorial Unavailable. Please Try Again.');
        } finally {
            setLoading(false);
        }
    };
    const card = (key, title, detail, onClick, extra) => (
        <li key={key}>
            <button type="button" onClick={onClick} {...extra}>
                <Play /><span><b>{title}</b><small>{detail}</small></span>
            </button>
        </li>
    );
    return (
        <section className={styles.library} aria-labelledby="help-tutorials" id="tutorials">
            <h2 id="help-tutorials">Watch A Tutorial With Geeves</h2>
            <ul>
                {card('hub', 'Poker Arena', 'Find Your Club, Join A Game, Enter A Tournament', watchHub, { disabled: loading, className: styles.lead })}
                {PAGE_GUIDES.map(guide => card(guide.id, guide.title, 'See How It Works', () => watchGuide(guide.id)))}
                {card('iphone', 'Install On iPhone', 'More Room For The Table', () => watchGuide('hub-iphone'), { 'data-pa-verbatim': 'true' })}
                {card('android', 'Install On Android', 'More Room For The Table', () => watchGuide('hub-android'))}
            </ul>
        </section>
    );
}
