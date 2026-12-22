import { Search, ChevronRight } from 'lucide-react';
import { useHubSwitches } from '../../hooks/useHubSwitches';
import { openSearch } from '../../lib/hub/openSearch.mjs';
import styles from './SearchEverywhereRow.module.css';

/** The menu's own box only looks inside the menu. This one finds everything. */
export default function SearchEverywhereRow({ query = '', onClose }) {
    const isOn = useHubSwitches();
    if (!isOn('search')) return null;
    const words = query.trim();
    return (
        <button type="button" className={styles.row} data-search-everywhere
            onClick={() => { onClose?.(); openSearch(words); }}>
            <Search size={22} aria-hidden="true" />
            <span>Search Everywhere<small>{words ? `Find “${words}” On Smarter.Poker` : 'Find Any Game, Tool Or Setting'}</small></span>
            <ChevronRight size={20} aria-hidden="true" />
        </button>
    );
}
