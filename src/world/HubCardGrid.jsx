import { useLayoutEffect, useRef } from 'react';
import { ExploreButton } from './HubTools';
import { readGridScroll, saveGridScroll } from './hubViewPreference.mjs';
import styles from './HubCardGrid.module.css';

// Most-used first. A card added later keeps its place after these.
const ORDER = ['club-arena', 'poker-academy', 'training', 'personal-assistant', 'poker-tools', 'bankroll-manager',
    'poker-near-me', 'trivia', 'social-media', 'video-library', 'news', 'preflop-charts', 'toke-tracker', 'marketplace', 'club-commander'];
const rank = id => (ORDER.indexOf(id) + 1 || ORDER.length + 1);

/** The same preference-filtered cards as the carousel, all at once. */
export function HubCardGrid({ orbs, section = 'home', onOrbSelect, onExplore }) {
    const scroller = useRef(null);
    useLayoutEffect(() => {
        if (scroller.current) scroller.current.scrollTop = readGridScroll(section);
    }, [section]);
    return (
        <nav ref={scroller} className={styles.grid} aria-label="All Hub Cards" data-hub-grid
            onScroll={event => saveGridScroll(section, event.currentTarget.scrollTop)}>
            <div className={styles.cells}>
                {[...orbs].sort((a, b) => rank(a.id) - rank(b.id)).map((orb, index) => (
                    <button key={orb.id} type="button" className={styles.card} aria-label={orb.label} data-hub-grid-card={orb.id} onClick={() => onOrbSelect(orb.id)}>
                        {orb.imageUrl
                            ? <img src={orb.imageUrl} alt="" width={1024} height={1536} loading={index < 10 ? 'eager' : 'lazy'} decoding="async" draggable={false} />
                            : <span style={{ background: orb.color }}>{orb.label}</span>}
                    </button>
                ))}
            </div>
            <ExploreButton inGrid onClick={onExplore} />
        </nav>
    );
}
