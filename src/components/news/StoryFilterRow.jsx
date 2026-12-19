import { STORY_TOPICS } from '../../lib/news/storyDesk.mjs';
import styles from './StoryFilterRow.module.css';

/** Topic buttons above the stories, with the reader's own feed beside "All". */
export default function StoryFilterRow({ topic, onTopic, follows, onUnfollow }) {
    const [all, ...rest] = STORY_TOPICS;
    const choices = [all, ['following', 'Following'], ...rest];
    return (
        <>
            <div className={styles.row} role="group" aria-label="Filter Stories By Topic">
                {choices.map(([key, label]) => (
                    <button key={key} type="button" className={`${styles.chip} ${topic === key ? styles.on : ''}`} aria-pressed={topic === key} onClick={() => onTopic(key)}>
                        {label}
                    </button>
                ))}
            </div>
            {topic === 'following' && (
                <div className={styles.following}>
                    {follows.length === 0 ? (
                        <p>Open A Story And Press Follow On A Player, Tour Or Source. Their Stories Appear Here.</p>
                    ) : follows.map((name) => (
                        <button key={name} type="button" className={styles.name} aria-label={`Stop Following ${name}`} onClick={() => onUnfollow(name)}>
                            {name} <span aria-hidden="true">&times;</span>
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}
