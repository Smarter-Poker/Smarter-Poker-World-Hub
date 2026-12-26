import { useEffect, useMemo, useRef, useState } from 'react';
import { useHubShortcuts } from '../hooks/useHubShortcuts';
import { useModalHistory } from '../hooks/useModalHistory';
import { displayAttributes } from '../lib/hub/display.mjs';
import { HUB_DESTINATIONS } from '../lib/hub/navigation.mjs';
import { EMPTY_SHORTCUTS, MAX_PINS, REQUESTS, clubPlaceId, describePlace, movePinUp, pagePlace, togglePin, withPlace } from '../lib/hub/shortcuts.mjs';
import { phrase } from '../lib/hub/words.mjs';
import FeatureIcon from './components/FeatureIcon';
import directory from './components/HubDirectory.module.css';
import styles from './HubShortcutsPanel.module.css';

const NOT_PINNED = new Set(['hub', 'display', 'shortcuts']);
const FEATURES = HUB_DESTINATIONS.filter(entry => entry.href && !NOT_PINNED.has(entry.id));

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
export default function HubShortcutsPanel({ userId, clubs = null, manages = false, recentIds = [], words = null, display, onClose }) {
    const dialog = useRef(null);
    const { shortcuts, change } = useHubShortcuts(userId);
    const [query, setQuery] = useState('');
    const [problem, setProblem] = useState(null);
    const t = (name, ...values) => phrase(words, name, ...values);
    const typed = query.trim();
    const pages = usePageSearch(typed);
    useModalHistory(true, onClose);
    useEffect(() => {
        const opener = document.activeElement;
        if (dialog.current && !dialog.current.open) dialog.current.showModal();
        // Back to the button that opened this, or the row it edits.
        return () => { setTimeout(() => {
            const back = opener !== document.body && opener?.isConnected ? opener : document.querySelector('[data-hub-customize]');
            if (!document.activeElement || document.activeElement === document.body) back?.focus({ preventScroll: true });
        }); };
    }, []);

    const { pins, places } = shortcuts;
    const full = pins.length >= MAX_PINS;
    // A row that moved or left takes its button with it. The heading says the new count.
    const rowTitle = useRef(null);
    const order = pins.join();
    const shown = useRef(order);
    useEffect(() => {
        // The same pins read again are not a change, and never move the reader.
        if (shown.current === order) return;
        shown.current = order;
        const at = document.activeElement;
        if (!at || at === document.body || at === dialog.current || at.disabled) rowTitle.current?.focus({ preventScroll: true });
    }, [order]);
    const save = async (edit, added = null) => {
        setProblem(null);
        const { ok, kept } = await change(edit);
        // Another device may have filled the row first.
        if (added && !kept.pins.includes(added)) setProblem('cutFull');
        else if (!ok) setProblem('savedHere');
    };

    const clubPlaces = (clubs ?? []).map(club => ({ id: clubPlaceId(club.id), kind: 'club', label: club.name, image: club.image ?? null }));
    // A club or page is saved with its name, so it can be shown before anything loads.
    const named = place => all => (place.kind === 'club' || place.found ? withPlace(all, { id: place.id, name: place.label, image: place.image }) : all);
    const pin = place => save(all => togglePin(named(place)(all), place.id), pins.includes(place.id) ? null : place.id);

    const known = Object.keys(places).filter(id => !id.startsWith('club:')).map(id => describePlace(id, places)).filter(place => place && !place.gone);
    const choose = side => event => {
        const id = event.target.value;
        const club = clubPlaces.find(place => place.id === id);
        save(all => ({ ...(club ? named(club)(all) : all), [side]: id }));
    };
    const box = (side, title, automatic) => {
        const value = shortcuts[side];
        const offered = ['auto', 'none', ...(manages ? [REQUESTS] : []), ...clubPlaces.map(place => place.id), ...known.map(place => place.id), ...FEATURES.map(entry => entry.id)];
        // Never let the list show something other than what is saved.
        const missing = offered.includes(value) ? null : describePlace(value, places);
        // Only a real answer says a club is gone. Until the clubs arrive, its name is enough.
        const isGone = missing && (missing.gone || (clubs && missing.kind === 'club') || (clubs && missing.id === REQUESTS));
        return (
            <label className={styles.box}>
                <span>{title}</span>
                <select value={value} onChange={choose(side)} data-hub-box={side}>
                    <option value="auto">{automatic}</option>
                    {side === 'right' && <option value="none">{t('cutNone')}</option>}
                    {manages && <option value={REQUESTS}>{t('cutRequests')}</option>}
                    {missing && <option value={missing.id}>{missing.id === REQUESTS ? t('cutRequests') : missing.label}{isGone ? ` (${t('cutGone')})` : ''}</option>}
                    {clubPlaces.length > 0 && <optgroup label={t('cutClubs')}>
                        {clubPlaces.map(place => <option key={place.id} value={place.id}>{place.label}</option>)}
                    </optgroup>}
                    {known.length > 0 && <optgroup label={t('cutPlaces')}>
                        {known.map(place => <option key={place.id} value={place.id}>{place.label}</option>)}
                    </optgroup>}
                    <optgroup label={t('cutFeatures')}>
                        {FEATURES.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                    </optgroup>
                </select>
            </label>
        );
    };

    const matches = useMemo(() => {
        const text = typed.toLowerCase();
        return text.length < 2 ? [] : FEATURES
            .filter(entry => entry.label.toLowerCase().includes(text) || entry.keywords.some(word => word.startsWith(text)))
            .slice(0, 6).map(entry => describePlace(entry.id));
    }, [typed]);
    const holds = place => place.label.toLowerCase().includes(typed.toLowerCase());
    const pageMatches = pages.pages.map(pagePlace).map(page => ({ id: page.id, kind: 'page', label: page.name, image: page.image, found: true }));
    const saidAlready = new Set(pageMatches.map(place => place.id));
    const found = [...pageMatches, ...clubPlaces.filter(holds), ...known.filter(place => holds(place) && !saidAlready.has(place.id)), ...matches];
    const suggested = [...recentIds.map(id => describePlace(id, places)), ...clubPlaces].filter(place => place && !place.gone && !pins.includes(place.id)).slice(0, 8);

    const row = (place, actions) => (
        <li key={place.id} className={directory.row}>
            <div className={directory.open}>
                {place.kind === 'feature' ? <FeatureIcon id={place.id} /> : <b className={styles.initial} aria-hidden="true">{place.label.slice(0, 1).toUpperCase()}</b>}
                <span><b>{place.label}</b><small>{place.gone ? t('cutGone') : t('kind-' + place.kind)}</small></span>
            </div>
            {actions}
        </li>
    );
    const addRow = place => {
        const added = pins.includes(place.id);
        return row(place, (
            <button type="button" className={directory.how} aria-pressed={added} disabled={full && !added} aria-label={`${t(added ? 'cutRemove' : 'add')} ${place.label}`} onClick={() => pin(place)}>
                <span>{t(added ? 'added' : 'add')}</span>
            </button>
        ));
    };

    return (
        <dialog ref={dialog} className={directory.directory} aria-label={t('cutTitle')} data-hub-shortcuts lang={display?.language} {...(display ? displayAttributes(display) : {})}
            onCancel={event => { event.preventDefault(); onClose(); }}>
            <header className={directory.top}>
                <h2>{t('cutTitle')}</h2>
                <button type="button" onClick={onClose}>{t('done')}</button>
            </header>
            <div className={directory.list}>
                <p className={styles.problem} role="status">{problem ? t(problem) : ''}</p>
                <h3>{t('cutBoxes')}</h3>
                <div className={styles.boxes}>
                    {box('left', t('cutLeft'), t('cutAutoLeft'))}
                    {box('right', t('cutRight'), t('cutAutoRight'))}
                </div>
                <p className={directory.hint}>{t('cutSeat')}</p>

                <h3 ref={rowTitle} tabIndex={-1}>{t('cutRow', pins.length, MAX_PINS)}</h3>
                {pins.length ? <ul>{pins.map((id, index) => {
                    const place = describePlace(id, places);
                    return place && row(place, <>
                        <button type="button" className={directory.how} disabled={index === 0} aria-label={`${t('cutUp')}: ${place.label}`} onClick={() => save(all => movePinUp(all, id))}><span>{t('cutUp')}</span></button>
                        <button type="button" className={directory.how} aria-label={`${t('cutRemove')} ${place.label}`} onClick={() => save(all => togglePin(all, id))}><span>{t('cutRemove')}</span></button>
                    </>);
                })}</ul> : <p className={directory.hint}>{t('cutEmpty')}</p>}

                <h3>{t('cutAdd')}</h3>
                <div className={`${directory.box} ${styles.search}`}>
                    <input type="search" value={query} maxLength={80} autoComplete="off" spellCheck={false}
                        aria-label={t('cutAdd')} placeholder={t('cutTry')} style={{ fontSize: 17 }}
                        onChange={event => setQuery(event.target.value)}
                        onKeyDown={event => {
                            // First Escape clears the words, the next one closes.
                            if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); setQuery(''); }
                        }} />
                </div>
                <p className={directory.hint}>{t(full ? 'cutFull' : 'cutFrom')}</p>
                {typed.length > 1 ? <>
                    <ul>{found.map(addRow)}</ul>
                    {pages.failed && <p className={directory.hint} role="status">{t('cutDown')}</p>}
                    {!found.length && !pages.failed && <p className={directory.hint} role="status">{t(pages.waiting ? 'cutSearching' : 'nothing')}</p>}
                </> : <ul>{suggested.map(addRow)}</ul>}
                <button type="button" className={directory.quiet} onClick={() => save(all => ({ ...EMPTY_SHORTCUTS, places: all.places }))}>{t('cutReset')}</button>
            </div>
        </dialog>
    );
}
