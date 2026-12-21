import { useState } from 'react';
import Link from 'next/link';
import { useNewsFollows } from '../../hooks/useNewsFollows';
import { storyNames, storyTours } from '../../lib/news/storyDesk.mjs';
import styles from './StoryConnections.module.css';

/** Who and what a story is about: follow them, or go to their page on our site. */
export default function StoryConnections({ article }) {
    const { isFollowing, toggleFollow, follows, alerts, setAlertsOn, signedIn } = useNewsFollows();
    const [note, setNote] = useState('');
    const tours = storyTours(article);
    const tourWords = new Set(tours.flatMap((t) => [t.name.toLowerCase(), t.code.toLowerCase()]));
    const source = String(article?.source_name || '').trim();
    const sourceLower = source.toLowerCase();
    const names = storyNames(article).filter((n) => !tourWords.has(n.toLowerCase()) && n.toLowerCase() !== sourceLower);
    const topics = [
        ...tours.map((t) => ({ name: t.code === 'BAY_101' ? 'Bay 101' : t.code === 'WSOPC' ? 'WSOP Circuit' : t.code === 'WPTPRIME' ? 'WPT Prime' : t.code, label: t.name, href: t.href, link: 'Schedule And Stops' })),
        ...names.map((n) => ({ name: n, label: n, href: `/hub/news?q=${encodeURIComponent(n)}`, link: 'All Stories' })),
        ...(source && source !== 'Smarter.Poker' ? [{ name: source, label: source, href: `/hub/news?source=${encodeURIComponent(source.toLowerCase())}`, link: 'All Stories' }] : []),
    ];
    if (topics.length === 0) return null;

    const follow = async (topic) => {
        const was = isFollowing(topic.name);
        const saved = await toggleFollow(topic.name);
        setNote(!saved ? 'That Could Not Be Saved. Try Again.' : was ? `You No Longer Follow ${topic.label}.` : `You Follow ${topic.label}. See The Following Tab On News.`);
    };
    const switchAlerts = async () => {
        const result = await setAlertsOn(!alerts);
        setNote(result.ok ? (alerts ? 'Alerts Are Off.' : 'Alerts Are On For What You Follow.') : result.error);
    };

    return (
        <section className={styles.panel} aria-label="In This Story">
            <h2 className={styles.heading}>In This Story</h2>
            <ul className={styles.list}>
                {topics.map((topic) => (
                    <li key={topic.label} className={styles.row}>
                        <span className={styles.name}>{topic.label}</span>
                        <Link href={topic.href} className={styles.link}>{topic.link}</Link>
                        <button
                            type="button"
                            className={`${styles.follow} ${isFollowing(topic.name) ? styles.on : ''}`}
                            aria-pressed={isFollowing(topic.name)}
                            aria-label={`${isFollowing(topic.name) ? 'Stop Following' : 'Follow'} ${topic.label}`}
                            onClick={() => follow(topic)}
                        >
                            {isFollowing(topic.name) ? 'Following' : 'Follow'}
                        </button>
                    </li>
                ))}
            </ul>
            <div className={styles.foot}>
                {follows.length > 0 && signedIn && (
                    <button type="button" className={styles.alerts} aria-pressed={alerts} onClick={switchAlerts}>
                        {alerts ? 'Turn Off Alerts' : 'Alert Me About What I Follow'}
                    </button>
                )}
                <p role="status" aria-live="polite">{note}</p>
            </div>
        </section>
    );
}
