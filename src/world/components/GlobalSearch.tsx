/* ═══════════════════════════════════════════════════════════════════════════
   HUB DIRECTORY — One place to browse or search every player destination.
   The search bar, Explore All Features and Ctrl/Cmd+K all open this.
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/router';
import { POKER_IQ_ORBS, COMMANDER_ORB, TOKE_TRACKER_ORB } from '../../orbs/manifest/registry';
import { getOwnerOnlyHiddenCardIds } from '../../config/ownerOnlyHubCards';
import { getAuthUser } from '../../lib/authUtils';
import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY';

import { openClubCommander } from '../../lib/commander/openClubCommander';
import { rememberHelpOrigin } from '../../lib/guides/helpContext.mjs';
import { browseHubDirectory, openHubAction, searchHubOverlay } from '../../lib/hub/search.mjs';
import { openPageOverlay } from '../../stores/pageOverlayStore';
import { useModalHistory } from '../../hooks/useModalHistory';
import { guideForPage, watchGuide } from '../../tutorials/pageGuideRoutes.mjs';
import styles from './HubDirectory.module.css';

interface DirectoryItem {
    id: string;
    label: string;
    subtitle: string;
    route: string | null | undefined;
    action?: string;
    hardNav?: boolean;
    card?: string;
}

interface SearchOverlayProps {
    isOpen: boolean;
    onClose: () => void;
}

const HUB_CARDS = [TOKE_TRACKER_ORB, COMMANDER_ORB, ...POKER_IQ_ORBS];
const artwork = new Map(HUB_CARDS.map(card => [card.id, card.imageUrl]));

// Closing pops the directory's own history entry. Leave only after that has
// landed, or the pop would cancel the page the player just chose.
function afterClosing(go: () => void) {
    if (!window.history?.state?.spModal) { go(); return; }
    let finished = false;
    const run = () => {
        if (finished) return;
        finished = true;
        window.removeEventListener('popstate', run);
        clearTimeout(timer);
        go();
    };
    const timer = setTimeout(run, 450);
    window.addEventListener('popstate', run);
}

const Glass = () => (
    <svg className={styles.glass} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" />
    </svg>
);

export function SearchOverlay({ isOpen, onClose }: SearchOverlayProps) {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const selecting = useRef(false);
    useModalHistory(isOpen, onClose);

    // Derive matches in the same render as the input. Enter must never use
    // the previous query's first row, including after closing and reopening.
    const hidden = useMemo(() => isOpen ? getOwnerOnlyHiddenCardIds(getAuthUser()?.id) : [], [isOpen]);
    const results: DirectoryItem[] = useMemo(() => isOpen && query.trim()
        ? searchHubOverlay(query, hidden,
            [TOKE_TRACKER_ORB, COMMANDER_ORB, ...POKER_IQ_ORBS], TRAINING_LIBRARY)
        : [], [isOpen, query, hidden]);
    const groups: { category: string; items: DirectoryItem[] }[] = useMemo(
        () => isOpen ? browseHubDirectory(hidden) : [], [isOpen, hidden]);

    const leave = (go: () => void) => {
        if (selecting.current) return;
        selecting.current = true;
        onClose();
        afterClosing(go);
    };

    const openItem = (item: DirectoryItem) => leave(() => {
        if (item.action) {
            openHubAction(item.action, { openClubCommander, openPageOverlay });
            return;
        }
        if (!item.route) return;
        rememberHelpOrigin(item.route);
        if (item.hardNav && typeof window !== 'undefined') {
            window.location.href = item.route;
            return;
        }
        router.push(item.route);
    });

    useEffect(() => {
        if (!isOpen) {
            setQuery('');
            return;
        }
        selecting.current = false;
        const element = dialog.current;
        // The native dialog owns focus, Escape and the page behind it.
        if (element && !element.open) element.showModal();
        // Do not raise a phone keyboard over the list the player came to browse.
        if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus();
    }, [isOpen]);

    if (!isOpen) return null;

    const searching = Boolean(query.trim());

    const row = (item: DirectoryItem) => {
        const guide = item.action === 'commander'
            ? { id: 'club-commander' }
            : guideForPage(item.route?.split('?')[0]);
        return (
            <li key={item.id} className={styles.row}>
                <button type="button" className={styles.open} data-directory-item={item.id} onClick={() => openItem(item)}>
                    <img src={artwork.get(item.card || 'club-arena')} alt="" width={42} height={56} loading="lazy" />
                    <span><b>{item.label}</b><small>{item.subtitle}</small></span>
                </button>
                {guide && (
                    <button type="button" className={styles.how} aria-label={'Show Me How ' + item.label + ' Works'} onClick={() => leave(() => watchGuide(guide.id))}>
                        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#063867" stroke="#a2dafa" strokeWidth="1.5" /><path d="M10 7l7 5-7 5z" fill="#fff" /></svg>
                        <span>Show Me</span>
                    </button>
                )}
            </li>
        );
    };

    return (
        <dialog ref={dialog} className={styles.directory} aria-label="Explore All Features" data-hub-directory
            onCancel={event => { event.preventDefault(); onClose(); }}>
            <header className={styles.top}>
                <img src="/images/geeves-avatar.webp" alt="" width={46} height={46} />
                <h2>What Are You Looking For?</h2>
                <button type="button" onClick={onClose}>Close</button>
            </header>
            <div className={styles.box}>
                <Glass />
                <input
                    ref={inputRef}
                    type="search"
                    enterKeyHint="go"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={256}
                    aria-label="Search Smarter.Poker"
                    value={query}
                    onChange={e => { setQuery(e.target.value); if (list.current) list.current.scrollTop = 0; }}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && results.length > 0) {
                            e.preventDefault();
                            openItem(results[0]);
                        } else if (e.key === 'Escape' && query) {
                            // First Escape clears the words, the next one closes.
                            e.preventDefault();
                            e.stopPropagation();
                            setQuery('');
                        }
                    }}
                    placeholder="Try Join A Club Or Trivia"
                />
            </div>
            {!searching && (
                <nav className={styles.chips} aria-label="Jump To A Category">
                    {groups.map((group, index) => (
                        <button type="button" key={group.category} onClick={() => list.current?.querySelector('#hub-directory-' + index)?.scrollIntoView({ block: 'start' })}>
                            {group.category}
                        </button>
                    ))}
                </nav>
            )}
            <div ref={list} className={styles.list} data-hub-directory-list>
                {searching ? <>
                    <h3 role="status">{results.length ? 'Best Matches' : 'Nothing Matched That'}</h3>
                    {results.length > 0 ? <ul>{results.map(row)}</ul> : (
                        <div className={styles.none}>
                            <p>Try Another Word, Or Let Geeves Point You There.</p>
                            <button type="button" onClick={() => setQuery('')}>See Everything</button>
                            <button type="button" onClick={() => leave(() => { rememberHelpOrigin('/hub/help'); router.push('/hub/help'); })}>Get Help</button>
                        </div>
                    )}
                </> : groups.map((group, index) => (
                    <section key={group.category} aria-labelledby={'hub-directory-' + index}>
                        <h3 id={'hub-directory-' + index}>{group.category}</h3>
                        <ul>{group.items.map(row)}</ul>
                    </section>
                ))}
            </div>
        </dialog>
    );
}

export default SearchOverlay;
