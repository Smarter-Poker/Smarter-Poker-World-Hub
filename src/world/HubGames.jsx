import { useEffect } from 'react';
import Link from 'next/link';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import { townQuestionShown } from '../lib/growth/cityWelcome.mjs';
import styles from './HubGames.module.css';

const Half = ({ item, target }) => {
    const inside = <><strong>{item.title}</strong>
        <span className={item.counts ? styles.counts : undefined}>{item.detail}</span>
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
    // The day is spent here, where the question is really on screen.
    const town = Boolean(strip?.side?.town);
    useEffect(() => { if (town) townQuestionShown(); }, [town]);
    if (!strip) return null;
    return (
        <section className={`${styles.strip} ${inGrid ? styles.inGrid : ''}`} aria-label={label} data-hub-games={strip.kind}>
            <Half item={strip.main} target={{ join: 'join-club', tournament: 'tournaments' }[strip.kind] ?? 'club-arena'} />
            {strip.side && <Half item={strip.side} target="tournaments" />}
        </section>
    );
}
