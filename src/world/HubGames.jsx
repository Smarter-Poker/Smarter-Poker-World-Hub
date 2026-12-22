import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import styles from './HubGames.module.css';

const Half = ({ item, target }) => (
    <a href={item.href} className="sp-no-press" onClick={() => countNavigation('open', target, 'games')}>
        <strong>{item.title}</strong><span>{item.detail.replace(/ (Seats?|List Open)$/, '')}<i>{item.detail.match(/ (Seats?|List Open)$/)?.[0]}</i></span>
    </a>
);

/** One tap back to a held seat or straight into the player's own club. */
export function HubGames({ strip, inGrid = false }) {
    if (!strip) return null;
    return (
        <section className={`${styles.strip} ${inGrid ? styles.inGrid : ''}`} aria-label="Your Games" data-hub-games={strip.kind}>
            <Half item={strip.main} target={strip.kind === 'join' ? 'join-club' : 'club-arena'} />
            {strip.side && <Half item={strip.side} target="tournaments" />}
        </section>
    );
}
