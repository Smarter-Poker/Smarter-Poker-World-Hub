import styles from './HubTools.module.css';

const SearchIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" />
    </svg>
);

/** Search and the view switch, in their own reserved row under the header. */
export function HubTools({ view, onView, onSearch }) {
    return (
        <div className={styles.tools} data-hub-tools>
            <button type="button" className={`${styles.search} sp-no-press`} aria-label="Search Smarter.Poker" aria-haspopup="dialog" onClick={onSearch}>
                <SearchIcon /><span>Search Smarter.Poker</span>
            </button>
            <div className={styles.views} role="group" aria-label="Hub View">
                <button type="button" aria-label="Carousel View" aria-pressed={view !== 'grid'} onClick={() => onView('carousel')}>
                    <svg width="24" height="20" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true"><rect x="7" y="1" width="10" height="18" rx="2" /><rect y="4" width="5" height="12" rx="1.5" opacity=".6" /><rect x="19" y="4" width="5" height="12" rx="1.5" opacity=".6" /></svg>
                </button>
                <button type="button" aria-label="Grid View" aria-pressed={view === 'grid'} onClick={() => onView('grid')}>
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect width="8.5" height="8.5" rx="2" /><rect x="11.5" width="8.5" height="8.5" rx="2" /><rect y="11.5" width="8.5" height="8.5" rx="2" /><rect x="11.5" y="11.5" width="8.5" height="8.5" rx="2" /></svg>
                </button>
            </div>
        </div>
    );
}

export function ExploreButton({ onClick, inGrid = false }) {
    return (
        <button type="button" className={`${styles.explore} ${inGrid ? styles.inGrid : styles.placed}`} aria-haspopup="dialog" data-hub-explore onClick={onClick}>
            Explore All Features
        </button>
    );
}
