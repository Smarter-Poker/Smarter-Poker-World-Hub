import Link from 'next/link';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import styles from './HubGames.module.css';

const Half = ({ item, target }) => {
    // One of the two is shown: a phone gets the shorter count, never a cut one.
    const inside = <><strong>{item.title}</strong>
        <span className={item.brief ? styles.full : undefined}>{item.detail}</span>
        {item.brief && <span className={styles.brief}>{item.brief}</span>}
    </>;
    const common = {
        href: item.href, className: 'sp-no-press',
        onClick: () => countNavigation('open', item.counted ?? target, item.counted ? 'shortcuts' : 'games'),
    };
    // Poker Arena is its own app and needs a full page load.
    return item.href.startsWith('/hub/club-arena') ? <a {...common}>{inside}</a> : <Link prefetch={false} {...common}>{inside}</Link>;
};

/** One tap back to a held seat or straight into the player's own club. */
export function HubGames({ strip, inGrid = false, label = 'Your Games' }) {
    if (!strip) return null;
    return (
        <section className={`${styles.strip} ${inGrid ? styles.inGrid : ''}`} aria-label={label} data-hub-games={strip.kind}>
            <Half item={strip.main} target={{ join: 'join-club', tournament: 'tournaments' }[strip.kind] ?? 'club-arena'} />
            {strip.side && <Half item={strip.side} target="tournaments" />}
        </section>
    );
}
