import Link from 'next/link';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import { countedAs } from '../lib/hub/shortcuts.mjs';
import FeatureIcon from './components/FeatureIcon';
import styles from './HubPlaceCard.module.css';

/** A saved page, club, player, room or feature that has no card art of its own. */
export function HubPlaceCard({ place, goneText = 'No Longer Here', openText = 'Open', onGone }) {
    const inside = <>
        <span className={styles.picture} aria-hidden="true">
            {place.kind === 'feature' ? <FeatureIcon id={place.id} /> : <b>{place.label.slice(0, 1).toUpperCase()}</b>}
            {/* The initial holds the place, and stays if the picture never comes. */}
            {place.image && <img key={place.image} src={place.image} alt="" loading="lazy" decoding="async" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />}
        </span>
        {!place.gone && place.activity && <span className={styles.activity}>{place.activity.short}</span>}
        <span className={styles.name}>{place.gone ? goneText : place.label}</span>
    </>;
    // The longest word sets the size, so a name is never split in the middle.
    const longest = Math.max(...(place.gone ? goneText : place.label).split(/\s+/).map(word => word.length));
    const common = {
        style: { '--longest': longest },
        className: `${styles.card} ${place.gone ? styles.gone : ''} sp-no-press`,
        'data-hub-place': place.id,
        'aria-label': place.gone ? `${place.label}: ${goneText}` : `${openText} ${place.label}${place.activity ? `, ${place.activity.long}` : ''}`,
    };
    // A page that no longer exists opens the editor, never a dead link.
    if (place.gone) return <button type="button" {...common} onClick={onGone}>{inside}</button>;
    const link = { ...common, href: place.href, onClick: () => countNavigation('open', countedAs(place.id), 'shortcuts') };
    // Poker Arena is its own app and needs a full page load.
    return place.href.startsWith('/hub/club-arena') ? <a {...link}>{inside}</a> : <Link prefetch={false} {...link}>{inside}</Link>;
}
