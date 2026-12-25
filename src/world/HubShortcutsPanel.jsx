import { useEffect, useMemo, useRef, useState } from 'react';
import { useHubShortcuts } from '../hooks/useHubShortcuts';
import { useModalHistory } from '../hooks/useModalHistory';
import { HUB_DESTINATIONS } from '../lib/hub/navigation.mjs';
import {
    EMPTY_SHORTCUTS, MAX_PINS, clubPlaceId, describePlace, isPagePlace, movePinUp, pagePlaceId, togglePin, withPlace,
} from '../lib/hub/shortcuts.mjs';
import FeatureIcon from './components/FeatureIcon';
import directory from './components/HubDirectory.module.css';
import styles from './HubShortcutsPanel.module.css';

const FEATURES = HUB_DESTINATIONS.filter(entry => entry.href && entry.id !== 'hub');
const KIND = { page: 'Social Page', club: 'Poker Arena Club', feature: 'Feature' };

/** Public pages whose name holds the words typed. */
function usePageSearch(words) {
    const [found, setFound] = useState({ words: '', pages: [], failed: false });
    useEffect(() => {
        if (words.length < 2) return undefined;
        const stop = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const response = await fetch(`/api/social/pages?limit=12&include_live=false&search=${encodeURIComponent(words)}`, { signal: stop.signal });
                const body = await response.json();
                if (!response.ok || !Array.isArray(body?.data)) throw new Error('search');
                setFound({ words, pages: body.data, failed: false });
            } catch (error) {
                if (error.name !== 'AbortError') setFound({ words, pages: [], failed: true });
            }
        }, 300);
        return () => { clearTimeout(timer); stop.abort(); };
    }, [words]);
    return found.words === words ? found : { words, pages: [], failed: false, waiting: words.length > 1 };
}

/** Choose what the two blue boxes show and which places stay in the bottom row. */
export default function HubShortcutsPanel({ userId, clubs = [], recentIds = [], onClose }) {
    const dialog = useRef(null);
    const { shortcuts, change } = useHubShortcuts(userId);
    const [query, setQuery] = useState('');
    const [problem, setProblem] = useState('');
    const words = query.trim();
    const pages = usePageSearch(words);
    useModalHistory(true, onClose);
    useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);

    const { pins, places } = shortcuts;
    const full = pins.length >= MAX_PINS;
    const save = async edit => {
        setProblem('');
        const result = await change(edit);
        if (!result?.ok) setProblem('Saved On This Device Only. Check Your Connection And Try Again.');
    };

    const clubPlaces = clubs.map(club => ({ id: clubPlaceId(club.id), kind: 'club', label: club.name, image: null }));
    const named = place => all => (place.kind === 'feature' ? all : withPlace(all, place.id, place.label, place.image));
    const pin = place => save(all => togglePin(named(place)(all), place.id));

    const savedPages = Object.keys(places).filter(isPagePlace).map(id => describePlace(id, places)).filter(Boolean);
    const choose = side => event => {
        const id = event.target.value;
        const club = clubPlaces.find(place => place.id === id);
        save(all => ({ ...(club ? named(club)(all) : all), [side]: id }));
    };
    const box = (side, title, automatic) => {
        const value = shortcuts[side];
        const gone = value.startsWith('club:') && !clubPlaces.some(place => place.id === value) ? describePlace(value, places) : null;
        return (
            <label className={styles.box}>
                <span>{title}</span>
                <select value={value} onChange={choose(side)} data-hub-box={side}>
                    <option value="auto">{automatic}</option>
                    {side === 'right' && <option value="none">Nothing</option>}
                    {(clubPlaces.length > 0 || gone) && <optgroup label="My Clubs">
                        {gone && <option value={gone.id}>{gone.label}</option>}
                        {clubPlaces.map(place => <option key={place.id} value={place.id}>{place.label}</option>)}
                    </optgroup>}
                    {savedPages.length > 0 && <optgroup label="Saved And Recent Pages">
                        {savedPages.map(place => <option key={place.id} value={place.id}>{place.label}</option>)}
                    </optgroup>}
                    <optgroup label="Features">
                        {FEATURES.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                    </optgroup>
                </select>
            </label>
        );
    };

    const matches = useMemo(() => {
        const text = words.toLowerCase();
        return text.length < 2 ? [] : FEATURES
            .filter(entry => entry.label.toLowerCase().includes(text) || entry.keywords.some(word => word.startsWith(text)))
            .slice(0, 6).map(entry => describePlace(entry.id));
    }, [words]);
    const matchedClubs = words.length < 2 ? [] : clubPlaces.filter(place => place.label.toLowerCase().includes(words.toLowerCase()));
    const found = [...pages.pages.map(page => ({ id: pagePlaceId(page.id), kind: 'page', label: page.name, image: page.avatar_url || null })), ...matchedClubs, ...matches];
    const suggested = [...recentIds.map(id => describePlace(id, places)), ...clubPlaces].filter(place => place && !pins.includes(place.id)).slice(0, 8);

    const row = (place, actions) => (
        <li key={place.id} className={directory.row}>
            <div className={directory.open}>
                {place.kind === 'feature' ? <FeatureIcon id={place.id} /> : <b className={styles.initial} aria-hidden="true">{place.label.slice(0, 1).toUpperCase()}</b>}
                <span><b>{place.label}</b><small>{KIND[place.kind]}</small></span>
            </div>
            {actions}
        </li>
    );
    const addRow = place => {
        const added = pins.includes(place.id);
        return row(place, (
            <button type="button" className={directory.how} aria-pressed={added} disabled={full && !added} aria-label={`${added ? 'Remove' : 'Add'} ${place.label}`} onClick={() => pin(place)}>
                <span>{added ? 'Added' : 'Add'}</span>
            </button>
        ));
    };

    return (
        <dialog ref={dialog} className={directory.directory} aria-label="Customize My Shortcuts" data-hub-shortcuts onCancel={event => { event.preventDefault(); onClose(); }}>
            <header className={directory.top}>
                <h2>Customize My Shortcuts</h2>
                <button type="button" onClick={onClose}>Done</button>
            </header>
            <div className={directory.list}>
                <p className={styles.problem} role="status">{problem}</p>
                <h3>Blue Boxes</h3>
                <div className={styles.boxes}>
                    {box('left', 'Left Box', 'Automatic: My Club And Open Seats')}
                    {box('right', 'Right Box', 'Automatic: Next Free Buy')}
                </div>
                <p className={directory.hint}>While You Hold A Seat, The Left Box Always Takes You Back To Your Table.</p>

                <h3>Bottom Row ({pins.length} Of {MAX_PINS} Pinned)</h3>
                {pins.length ? <ul>{pins.map((id, index) => {
                    const place = describePlace(id, places);
                    return place && row(place, <>
                        <button type="button" className={directory.how} disabled={index === 0} aria-label={`Move ${place.label} Earlier`} onClick={() => save(all => movePinUp(all, id))}><span>Move Up</span></button>
                        <button type="button" className={directory.how} aria-label={`Remove ${place.label}`} onClick={() => save(all => togglePin(all, id))}><span>Remove</span></button>
                    </>);
                })}</ul> : <p className={directory.hint}>Nothing Pinned Yet. The Row Shows Where You Went Last.</p>}

                <h3>Add A Page, Club Or Feature</h3>
                <div className={`${directory.box} ${styles.search}`}>
                    <input type="search" value={query} maxLength={80} autoComplete="off" spellCheck={false}
                        aria-label="Find A Page, Club Or Feature" placeholder="Try Club JAQK Or Tournaments" style={{ fontSize: 17 }}
                        onChange={event => setQuery(event.target.value)}
                        onKeyDown={event => {
                            // First Escape clears the words, the next one closes.
                            if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); setQuery(''); }
                        }} />
                </div>
                {full && <p className={directory.hint}>Your Row Is Full. Remove One To Add Another.</p>}
                {words.length > 1 ? <>
                    <ul>{found.map(addRow)}</ul>
                    {!found.length && <p className={directory.hint} role="status">{pages.waiting ? 'Searching' : pages.failed ? 'Page Search Is Not Available Right Now.' : 'Nothing Matched That. Try Another Word.'}</p>}
                </> : <ul>{suggested.map(addRow)}</ul>}
                <button type="button" className={directory.quiet} onClick={() => save(all => ({ ...EMPTY_SHORTCUTS, places: all.places }))}>Reset To Automatic</button>
            </div>
        </dialog>
    );
}
