import Link from 'next/link';
import FeatureIcon from './components/FeatureIcon';
import styles from './HubPlaceCard.module.css';

/** A saved page, club or feature that has no card art of its own. */
export function HubPlaceCard({ place, onOpen }) {
    const inside = <>
        <span className={styles.picture} aria-hidden="true">
            {place.kind === 'feature' ? <FeatureIcon id={place.id} /> : <b>{place.label.slice(0, 1).toUpperCase()}</b>}
            {/* The initial holds the place, and stays if the picture never comes. */}
            {place.image && <img src={place.image} alt="" loading="lazy" decoding="async" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />}
        </span>
        <span className={styles.name}>{place.label}</span>
    </>;
    // The longest word sets the size, so a name is never split in the middle.
    const longest = Math.max(...place.label.split(/\s+/).map(word => word.length));
    const common = {
        style: { '--longest': longest }, className: `${styles.card} sp-no-press`, 'aria-label': `Open ${place.label}`, 'data-hub-place': place.id, onClick: onOpen };
    // Poker Arena is its own app and needs a full page load.
    return place.href.startsWith('/hub/club-arena')
        ? <a href={place.href} {...common}>{inside}</a>
        : <Link href={place.href} prefetch={false} {...common}>{inside}</Link>;
}
