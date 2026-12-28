import Link from 'next/link';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import { countedAs } from '../lib/hub/shortcuts.mjs';
import FeatureIcon from './components/FeatureIcon';
import styles from './HubPlaceCard.module.css';

// A short heading and an optional small caption, both made of whole words.
// The unabridged name stays on the link and in the shortcut editor.
function cardCaption(label) {
    const words = label.split(' ');
    let title = words.shift();
    while (words.length && title.length + 1 + words[0].length <= 16) {
        title += ' ' + words.shift();
    }
    const detail = words.join(' ');
    return [title, detail.length <= 20 ? detail : ''];
}

// Fit the glyphs inside the artwork even when the font or script changes.
function CardLine({ children, small = false }) {
    return <svg className={small ? styles.detail : styles.name} viewBox="0 0 100 24" aria-hidden="true">
        <text x="50" y="17" textAnchor="middle" textLength={Math.min(96, children.length * (small ? 6 : 11))} lengthAdjust="spacingAndGlyphs">{children}</text>
    </svg>;
}

/** A saved page, club, player, room or feature that has no card art of its own. */
export function HubPlaceCard({ place, goneText = 'No Longer Here', openText = 'Open', onGone }) {
    const [title, detail] = cardCaption(place.gone ? goneText : place.label);
    const inside = <>
        <CardLine>{title}</CardLine>
        <span className={styles.picture} aria-hidden="true">
            {place.kind === 'feature' ? <FeatureIcon id={place.id} /> : <b>{place.label.slice(0, 1).toUpperCase()}</b>}
            {/* The initial holds the place, and stays if the picture never comes. */}
            {place.image && <img key={place.image} src={place.image} alt="" loading="lazy" decoding="async" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />}
        </span>
        {!place.gone && place.activity
            ? <span className={styles.activity}>{place.activity.short}</span>
            : detail && <CardLine small>{detail}</CardLine>}
    </>;
    const common = {
        title: place.label,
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
