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
import { browseHubDirectory, openHubAction, searchHubOverlay, searchHubTasks } from '../../lib/hub/search.mjs';
import {
    checklistProgress, closeNews, hideChecklist, readPersonal, recordDestination, setFavorites, toggleFavorite,
} from '../../lib/hub/personal.mjs';
import { readHubPreferences, saveHubPreferences } from '../../lib/hub/preferencesSync.mjs';
import { countNavigation } from '../../lib/hub/navigationCounts.mjs';
import { cardImage } from '../../lib/hub/cardImage.mjs';
import { displayAttributes } from '../../lib/hub/display.mjs';
import { HUB_TASKS } from '../../lib/hub/tasks.mjs';
import { LATEST_NEWS, unseenNews } from '../../lib/hub/whatsNew.mjs';
import { phrase } from '../../lib/hub/words.mjs';
import { supabase } from '../../lib/supabase';
import { openPageOverlay } from '../../stores/pageOverlayStore';
import { useHubDisplay } from '../../hooks/useHubDisplay';
import { useModalHistory } from '../../hooks/useModalHistory';
import { guideForPage, watchGuide } from '../../tutorials/pageGuideRoutes.mjs';
import FeatureIcon from './FeatureIcon';
import HubDisplayPanel from './HubDisplayPanel';
import HubLookingFor from './HubLookingFor';
import HubTrouble from './HubTrouble';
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
    /** Open already scrolled to one part, such as the display settings. */
    panel?: string | null;
    onExplain?: () => void;
    /** Words the player already typed somewhere else, such as the menu. */
    startQuery?: string;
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

export function SearchOverlay({ isOpen, onClose, panel = null, onExplain, startQuery = '' }: SearchOverlayProps) {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const selecting = useRef(false);
    useModalHistory(isOpen, onClose);

    const userId = isOpen ? getAuthUser()?.id ?? null : null;
    const { display, words, change: changeDisplay } = useHubDisplay(userId);
    const t = (name: string, ...values: (string | number)[]) => phrase(words, name, ...values);

    // Derive matches in the same render as the input. Enter must never use
    // the previous query's first row, including after closing and reopening.
    const hidden = useMemo(() => isOpen ? getOwnerOnlyHiddenCardIds(getAuthUser()?.id) : [], [isOpen]);
    const results: DirectoryItem[] = useMemo(() => isOpen && query.trim()
        ? searchHubOverlay(query, hidden,
            [TOKE_TRACKER_ORB, COMMANDER_ORB, ...POKER_IQ_ORBS], TRAINING_LIBRARY, words)
        : [], [isOpen, query, hidden, words]);
    const foundTasks = useMemo(() => isOpen ? searchHubTasks(query, words) : [], [isOpen, query, words]);
    const groups: { category: string; items: DirectoryItem[] }[] = useMemo(
        () => isOpen ? browseHubDirectory(hidden) : [], [isOpen, hidden]);

    // Favorites, recent places and the checklist belong to one account.
    const [personal, setPersonal] = useState(() => readPersonal(null));
    const [editing, setEditing] = useState(false);
    useEffect(() => {
        if (!isOpen) { setEditing(false); return undefined; }
        setPersonal(readPersonal(userId));
        if (!userId) return undefined;
        let live = true;
        readHubPreferences(supabase, userId).then(saved => {
            if (live && Array.isArray(saved?.favorites)) setPersonal(setFavorites(userId, saved.favorites));
        }).catch(() => {});
        return () => { live = false; };
    }, [isOpen, userId]);
    const items = useMemo(() => new Map(groups.flatMap(group => group.items).map(item => [item.id.slice(4), item])), [groups]);
    const pick = (ids: string[]) => ids.map(id => items.get(id)).filter(Boolean) as DirectoryItem[];
    const favorite = (id: string) => {
        const next = toggleFavorite(userId, id);
        setPersonal(next);
        if (userId) saveHubPreferences(supabase, userId, { favorites: next.favorites });
    };
    const checklist = checklistProgress(personal);

    const leave = (go: () => void) => {
        if (selecting.current) return;
        selecting.current = true;
        onClose();
        afterClosing(go);
    };

    const showPart = (selector: string) => {
        setQuery('');
        requestAnimationFrame(() => {
            const part = list.current?.querySelector<HTMLElement>(selector);
            if (part instanceof HTMLDetailsElement) part.open = true;
            part?.scrollIntoView({ block: 'start' });
        });
    };

    const openItem = (item: DirectoryItem, source: string) => {
        if (item.id.startsWith('hub-')) countNavigation('open', item.id.slice(4), source);
        if (item.id === 'hub-display') { showPart('#hub-directory-display'); return; }
        leave(() => {
        // Poker Arena and the action rows never reach the page router.
        if (item.id.startsWith('hub-')) recordDestination(userId, item.id.slice(4));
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
    };

    // A search that found nothing is worth knowing about. The words are not sent.
    const missed = isOpen && query.trim().length > 2 && results.length === 0 && foundTasks.length === 0;
    useEffect(() => {
        if (!missed) return undefined;
        const timer = setTimeout(() => countNavigation('none', 'search', 'search'), 1200);
        return () => clearTimeout(timer);
    }, [missed]);

    useEffect(() => {
        if (!isOpen) {
            setQuery('');
            return;
        }
        selecting.current = false;
        if (startQuery) setQuery(startQuery);
        const element = dialog.current;
        // The native dialog owns focus, Escape and the page behind it.
        if (element && !element.open) element.showModal();
        // Do not raise a phone keyboard over the list the player came to browse.
        if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus();
        if (panel) showPart('#hub-directory-' + panel);
    }, [isOpen, panel, startQuery]);

    if (!isOpen) return null;

    const searching = Boolean(query.trim());

    const about = (item: DirectoryItem) => words?.about[item.id.slice(4)] ?? item.subtitle;
    const news = editing ? [] : unseenNews(personal.newsSeen);

    const row = (source: string) => (item: DirectoryItem) => {
        const id = item.id.slice(4);
        const starred = personal.favorites.includes(id);
        const guide = item.action === 'commander'
            ? { id: 'club-commander' }
            : guideForPage(item.route?.split('?')[0]);
        return (
            <li key={item.id} className={styles.row}>
                <button type="button" className={styles.open} data-directory-item={item.id} onClick={() => openItem(item, source)}>
                    {item.id.startsWith('hub-') && !artwork.has(id)
                        ? <FeatureIcon id={id} />
                        : <img {...cardImage(artwork.get(item.card || 'club-arena'), '42px', [48, 96, 128])} alt="" width={42} height={56} loading="lazy" />}
                    <span><b>{item.label}</b><small>{about(item)}</small></span>
                </button>
                {editing && items.has(id) ? (
                    <button type="button" className={styles.how} aria-pressed={starred} aria-label={(starred ? 'Remove ' : 'Add ') + item.label + (starred ? ' From' : ' To') + ' My Favorites'} onClick={() => favorite(id)}>
                        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill={starred ? '#1981ec' : 'none'} stroke="#a2dafa" strokeWidth="1.6" strokeLinejoin="round" /></svg>
                        <span>{t(starred ? 'added' : 'add')}</span>
                    </button>
                ) : guide && (
                    <button type="button" className={styles.how} aria-label={'Show Me How ' + item.label + ' Works'} onClick={() => { countNavigation('guide', id, source); leave(() => watchGuide(guide.id)); }}>
                        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#063867" stroke="#a2dafa" strokeWidth="1.5" /><path d="M10 7l7 5-7 5z" fill="#fff" /></svg>
                        <span>{t('showMe')}</span>
                    </button>
                )}
            </li>
        );
    };

    const task = (item: typeof HUB_TASKS[number]) => {
        const [label, ...steps] = words?.tasks[item.id] ?? [item.label, ...item.steps];
        const target = items.get(item.open);
        return (
            <li key={item.id}>
                <details className={styles.task} data-hub-task={item.id} onToggle={event => { if (event.currentTarget.open) countNavigation('task', item.id, searching ? 'search' : 'directory'); }}>
                    <summary>{label}</summary>
                    <ol>{steps.map((step: string) => <li key={step}>{step}</li>)}</ol>
                    <div>
                        {target && <button type="button" onClick={() => openItem(target, 'task')}>{t('takeMe')}</button>}
                        {item.guide && <a href={item.guide} onClick={event => { event.preventDefault(); leave(() => router.push(item.guide!)); }}>{t('fullGuide')}</a>}
                    </div>
                </details>
            </li>
        );
    };

    return (
        <dialog ref={dialog} className={styles.directory} aria-label="Explore All Features" data-hub-directory
            lang={display.language} {...displayAttributes(display)}
            onCancel={event => { event.preventDefault(); onClose(); }}>
            <header className={styles.top}>
                <img src="/images/geeves-avatar.webp" alt="" width={46} height={46} />
                <h2>{t('looking')}</h2>
                <button type="button" onClick={onClose}>{t('close')}</button>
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
                            openItem(results[0], 'search');
                        } else if (e.key === 'Escape' && query) {
                            // First Escape clears the words, the next one closes.
                            e.preventDefault();
                            e.stopPropagation();
                            setQuery('');
                        }
                    }}
                    placeholder={t('placeholder')}
                />
            </div>
            {!searching && (
                <nav className={styles.chips} aria-label="Jump To A Category">
                    <button type="button" onClick={() => showPart('#hub-directory-tasks')}>{t('howDoI')}</button>
                    {groups.map((group, index) => (
                        <button type="button" key={group.category} onClick={() => list.current?.querySelector('#hub-directory-' + index)?.scrollIntoView({ block: 'start' })}>
                            {words?.categories[group.category] ?? group.category}
                        </button>
                    ))}
                    <button type="button" onClick={() => showPart('#hub-directory-display')}>{t('display')}</button>
                </nav>
            )}
            <div ref={list} className={styles.list} data-hub-directory-list>
                {searching ? <>
                    <h3 role="status">{t(results.length || foundTasks.length ? 'matches' : 'nothing')}</h3>
                    {results.length > 0 && <ul>{results.map(row('search'))}</ul>}
                    {foundTasks.length > 0 && <>
                        <h3>{t('howDoI')}</h3>
                        <ul>{foundTasks.map(task)}</ul>
                    </>}
                    {results.length + foundTasks.length === 0 && (
                        <div className={styles.none}>
                            <p>{t('another')}</p>
                            <button type="button" onClick={() => setQuery('')}>{t('everything')}</button>
                            <button type="button" onClick={() => leave(() => { rememberHelpOrigin('/hub/help'); router.push('/hub/help'); })}>{t('help')}</button>
                            <HubLookingFor key={query.trim()} words={words} start={query.trim()} />
                            <HubTrouble words={words} source="search" />
                        </div>
                    )}
                </> : <>
                    {news.length > 0 && (
                        <details className={styles.checklist} data-hub-news>
                            <summary><b>{t('news')}</b><span aria-hidden="true">+</span></summary>
                            <ul>
                                {news.map((item, index) => (
                                    <li key={item.text}>
                                        <button type="button" onClick={() => {
                                            const target = item.open && items.get(item.open);
                                            if (target) openItem(target, 'news');
                                            else if (item.task) showPart('#hub-directory-tasks');
                                            else if (item.explain && onExplain) leave(onExplain);
                                        }}>{t('new-' + index)}</button>
                                    </li>
                                ))}
                            </ul>
                            <button type="button" className={styles.quiet} onClick={() => setPersonal(closeNews(userId, LATEST_NEWS))}>{t('gotIt')}</button>
                        </details>
                    )}
                    {checklist.show && !editing && (
                        <details className={styles.checklist} data-hub-checklist>
                            <summary>
                                <b>{t('know')}</b>
                                <span>{t('progress', checklist.count, checklist.total)}</span>
                                <progress value={checklist.count} max={checklist.total} aria-label="Your Progress" />
                            </summary>
                            <ul>
                                {checklist.steps.map(step => {
                                    const target = items.get(step.open);
                                    return (
                                        <li key={step.open}>
                                            <button type="button" disabled={step.complete || !target} onClick={() => target && openItem(target, 'checklist')}>
                                                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill={step.complete ? '#0c55c0' : 'none'} stroke="#86daff" strokeWidth="1.5" />{step.complete && <path d="M7 12.5l3.3 3.3L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}</svg>
                                                {words?.checklist[step.open] ?? step.label}<span className={styles.hiddenText}>{step.complete ? ', ' + t('done') : ''}</span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            <button type="button" className={styles.quiet} onClick={() => setPersonal(hideChecklist(userId))}>{t('hide')}</button>
                        </details>
                    )}
                    <section aria-labelledby="hub-directory-favorites">
                        <div className={styles.heading}>
                            <h3 id="hub-directory-favorites">{t('favorites')}</h3>
                            <button type="button" className={styles.quiet} aria-pressed={editing} onClick={() => setEditing(value => !value)}>
                                {t(editing ? 'done' : personal.favorites.length ? 'change' : 'addFavorites')}
                            </button>
                        </div>
                        {personal.favorites.length > 0
                            ? <ul>{pick(personal.favorites).map(row('favorites'))}</ul>
                            : <p className={styles.hint}>{t(editing ? 'tapAdd' : 'keep')}</p>}
                    </section>
                    {personal.recent.length > 0 && !editing && (
                        <section aria-labelledby="hub-directory-recent">
                            <h3 id="hub-directory-recent">{t('recent')}</h3>
                            <ul>{pick(personal.recent).map(row('recent'))}</ul>
                        </section>
                    )}
                    {!editing && (
                        <section id="hub-directory-tasks" aria-labelledby="hub-directory-tasks-heading">
                            <h3 id="hub-directory-tasks-heading">{t('howDoI')}</h3>
                            <ul className={styles.tasks}>{HUB_TASKS.map(task)}</ul>
                        </section>
                    )}
                    {groups.map((group, index) => (
                    <section key={group.category} aria-labelledby={'hub-directory-' + index}>
                        <h3 id={'hub-directory-' + index}>{words?.categories[group.category] ?? group.category}</h3>
                        <ul>{group.items.map(row('directory'))}</ul>
                    </section>
                    ))}
                    {!editing && <>
                        <HubDisplayPanel display={display} onChange={changeDisplay} words={words} />
                        <HubTrouble words={words} />
                    </>}
                </>}
            </div>
        </dialog>
    );
}

export default SearchOverlay;
