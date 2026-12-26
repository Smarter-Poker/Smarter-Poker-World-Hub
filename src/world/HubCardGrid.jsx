import { useLayoutEffect, useRef } from 'react';
import { getHubDestination } from '../lib/hub/navigation.mjs';
import { displayAttributes } from '../lib/hub/display.mjs';
import { cardImage } from '../lib/hub/cardImage.mjs';
import { ExploreButton } from './HubTools';
import { HubGames } from './HubGames';
import { WorldCardList } from './RecentWorldCards';
import { phrase } from '../lib/hub/words.mjs';
import { readGridScroll, saveGridScroll } from './hubViewPreference.mjs';
import styles from './HubCardGrid.module.css';

// Most-used first. A card added later keeps its place after these.
const ORDER = ['club-arena', 'poker-academy', 'training', 'personal-assistant', 'poker-tools', 'bankroll-manager',
    'poker-near-me', 'trivia', 'social-media', 'video-library', 'news', 'preflop-charts', 'toke-tracker', 'marketplace', 'club-commander'];
const rank = id => (ORDER.indexOf(id) + 1 || ORDER.length + 1);

/** The same preference-filtered cards as the carousel, all at once. The simple
    Hub shows them as large rows that say what each one is for. */
export function HubCardGrid({ orbs, section = 'home', simple = false, words = null, display, games = null, pins = [], onCustomize = null, onOrbSelect, onExplore }) {
    const scroller = useRef(null);
    useLayoutEffect(() => {
        if (scroller.current) scroller.current.scrollTop = readGridScroll(section);
    }, [section]);
    return (
        <nav ref={scroller} className={styles.grid} aria-label={phrase(words, 'toolCards')} data-hub-grid={simple ? 'simple' : 'cards'}
            lang={display?.language} {...(display ? displayAttributes(display) : {})}
            onScroll={event => saveGridScroll(section, event.currentTarget.scrollTop)}>
            <HubGames strip={games} inGrid label={phrase(words, 'gGames')} />
            {onCustomize && <section className={styles.shortcuts} aria-labelledby="hub-grid-shortcuts" data-hub-grid-shortcuts>
                <h2 id="hub-grid-shortcuts">{phrase(words, 'rowMine')}</h2>
                <button type="button" aria-haspopup="dialog" data-hub-customize onClick={onCustomize}>{phrase(words, pins.length ? 'cutEdit' : 'add')}</button>
                {pins.length > 0 && <WorldCardList cards={pins} onOrbSelect={onOrbSelect} goneText={phrase(words, 'cutGone')} openText={phrase(words, 'openIt')} onGone={onCustomize} />}
            </section>}
            <div className={simple ? styles.rows : styles.cells}>
                {[...orbs].sort((a, b) => rank(a.id) - rank(b.id)).map((orb, index) => (
                    <button key={orb.id} type="button" className={simple ? styles.plain : styles.card} aria-label={orb.label} data-hub-grid-card={orb.id} onClick={() => onOrbSelect(orb.id)}>
                        {/* The name holds the place until the picture arrives over it. */}
                        {!simple && <span aria-hidden="true">{orb.label}</span>}
                        {orb.imageUrl && <img {...cardImage(orb.imageUrl, simple ? '70px' : '(max-width: 700px) 32vw, 220px', simple ? [96, 256] : [256, 384, 640])} alt="" width={1024} height={1536} loading={index < 9 ? 'eager' : 'lazy'} decoding="async" draggable={false} />}
                        {simple && <span><b>{orb.label}</b><small>{words?.about[orb.id] ?? getHubDestination(orb.id)?.description ?? orb.description}</small></span>}
                    </button>
                ))}
            </div>
            {onExplore && <ExploreButton inGrid words={words} onClick={onExplore} />}
        </nav>
    );
}
