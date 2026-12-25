import Link from 'next/link';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import styles from './HubGames.module.css';

// Phones leave out the words in <i>, so a count is never cut in half. No
// lookbehind here: an iPhone before iOS 16.4 cannot read a file that holds one.
const quietWords = detail => (detail.includes('Union ') ? /( Tables?| Seats?$| List Open$)/ : /( Seats?$| List Open$)/);

const Half = ({ item, target }) => {
    const inside = <><strong>{item.title}</strong><span>
        {item.detail.split(quietWords(item.detail)).map((part, index) => (index % 2 ? <i key={index}>{part}</i> : part))}
    </span></>;
    const common = {
        href: item.href, className: 'sp-no-press',
        onClick: () => countNavigation('open', item.counted ?? target, item.counted ? 'shortcuts' : 'games'),
    };
    // Poker Arena is its own app and needs a full page load.
    return item.href.startsWith('/hub/club-arena') ? <a {...common}>{inside}</a> : <Link prefetch={false} {...common}>{inside}</Link>;
};

/** One tap back to a held seat or straight into the player's own club. */
export function HubGames({ strip, inGrid = false }) {
    if (!strip) return null;
    return (
        <section className={`${styles.strip} ${inGrid ? styles.inGrid : ''}`} aria-label="Your Games" data-hub-games={strip.kind}>
            <Half item={strip.main} target={{ join: 'join-club', tournament: 'tournaments' }[strip.kind] ?? 'club-arena'} />
            {strip.side && <Half item={strip.side} target="tournaments" />}
        </section>
    );
}
