import { phrase } from '../lib/hub/words.mjs';
import styles from './HubTools.module.css';

const SearchIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" />
    </svg>
);

/** Search and the view switch, in their own reserved row under the header. */
export function HubTools({ view, onView, onSearch, onExplain, words = null, display }) {
    return (
        <div className={styles.tools} data-hub-tools lang={display?.language}>
            {onSearch ? <button type="button" className={`${styles.search} sp-no-press`} aria-label={`${phrase(words, 'toolSearch')} Smarter.Poker`} aria-haspopup="dialog" onClick={onSearch}>
                <SearchIcon /><span>{phrase(words, 'toolSearch')}<i> Smarter.Poker</i></span>
            </button> : <span />}
            <div className={styles.views} role="group" aria-label={phrase(words, 'toolView')}>
                {onView && <><button type="button" aria-label={phrase(words, 'toolCarousel')} aria-pressed={view === 'carousel'} onClick={() => onView('carousel')}>
                    <svg width="24" height="20" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true"><rect x="7" y="1" width="10" height="18" rx="2" /><rect y="4" width="5" height="12" rx="1.5" opacity=".6" /><rect x="19" y="4" width="5" height="12" rx="1.5" opacity=".6" /></svg>
                </button>
                <button type="button" aria-label={phrase(words, 'toolGrid')} aria-pressed={view === 'grid' || view === 'simple'} onClick={() => onView('grid')}>
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect width="8.5" height="8.5" rx="2" /><rect x="11.5" width="8.5" height="8.5" rx="2" /><rect y="11.5" width="8.5" height="8.5" rx="2" /><rect x="11.5" y="11.5" width="8.5" height="8.5" rx="2" /></svg>
                </button></>}
                {onExplain && <button type="button" aria-label={phrase(words, 'whatsThis')} title={phrase(words, 'whatsThis')} onClick={onExplain}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M9 9.2a3 3 0 1 1 4.4 2.7c-.9.5-1.4 1-1.4 2" /><path d="M12 17.2v.1" /></svg>
                </button>}
            </div>
        </div>
    );
}

export function ExploreButton({ onClick, inGrid = false, words = null }) {
    return (
        <button type="button" className={`${styles.explore} ${inGrid ? styles.inGrid : styles.placed}`} aria-haspopup="dialog" data-hub-explore onClick={onClick}>
            {phrase(words, 'toolExplore')}
        </button>
    );
}
