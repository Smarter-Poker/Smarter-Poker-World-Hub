import styles from './SameStoryLinks.module.css';

/** Other reports of the event in the row above. */
export default function SameStoryLinks({ stories, onOpen }) {
    if (!stories.length) return null;
    return (
        <details className={styles.box}>
            <summary>{stories.length} More {stories.length === 1 ? 'Report' : 'Reports'} On This Story</summary>
            <ul>
                {stories.map((story) => (
                    <li key={story.id}>
                        <button type="button" onClick={() => onOpen(story)}>
                            <span>{story.source_name}</span>
                            {story.title}
                        </button>
                    </li>
                ))}
            </ul>
        </details>
    );
}
