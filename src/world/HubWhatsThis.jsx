import { useEffect, useLayoutEffect, useRef } from 'react';
import { getHubDestination } from '../lib/hub/navigation.mjs';
import { countNavigation } from '../lib/hub/navigationCounts.mjs';
import { displayAttributes } from '../lib/hub/display.mjs';
import { phrase } from '../lib/hub/words.mjs';
import { guideForPage, watchGuide } from '../tutorials/pageGuideRoutes.mjs';
import { cardImage } from '../lib/hub/cardImage.mjs';
import styles from './HubWhatsThis.module.css';

// Header controls are shared by every page, so they are recognised here by the
// name a screen reader already gives them.
const HEADER = {
    'My Profile': 'profile', 'Diamond Wallet': 'wallet', 'Inbox Messages': 'messenger',
    'Alerts And Notifications': 'notifications', 'Go To The Hub': 'hub',
    'Open Menu': 'menu', 'Go Back': 'back',
};
const OWN_WORDS = { menu: ['xMenu', 'xMenuAbout'], back: ['xBack', 'xBackAbout'], 'hub-training-portal': [null, 'xTraining'], 'hub-media-portal': [null, 'xMedia'] };

export function explainHubItem(id, label, words) {
    const own = OWN_WORDS[id];
    if (own) return { id, title: own[0] ? phrase(words, own[0]) : label, about: phrase(words, own[1]) };
    const place = getHubDestination(id);
    return place ? { id, title: place.label, about: words?.about[id] ?? place.description, place } : null;
}

/** While this is open a tap explains a control instead of using it. */
export function HubWhatsThis({ picked, art, words, display, onPick, onOpen, onClose }) {
    const open = useRef(null);
    const latest = useRef(null);
    latest.current = { onPick, onClose };
    // Before paint, not after it: a tap or Escape the moment this appears must
    // already be heard, or it uses the control and leaves this open.
    useLayoutEffect(() => {
        const click = event => {
            const control = event.target.closest?.('button,a');
            const id = control && HEADER[control.getAttribute('aria-label')];
            if (!id || control.closest('[data-hub-world-shell]')) return;
            event.preventDefault();
            event.stopPropagation();
            latest.current.onPick(id, control.getAttribute('aria-label'), () => control.click());
        };
        const key = event => { if (event.key === 'Escape') { event.preventDefault(); latest.current.onClose(); } };
        document.addEventListener('click', click, true);
        document.addEventListener('keydown', key);
        return () => {
            document.removeEventListener('click', click, true);
            document.removeEventListener('keydown', key);
        };
    }, []);
    const item = picked && explainHubItem(picked.id, picked.label, words);
    useEffect(() => {
        if (!item) return;
        open.current?.focus({ preventScroll: true });
        if (item.place) countNavigation('explain', item.id, 'explain');
    }, [item?.id]);
    const guide = item && (item.id === 'club-commander' ? { id: item.id } : guideForPage(item.place?.href?.split('?')[0]));
    return (
        <div lang={display.language} {...displayAttributes(display)} className={styles.mode} data-hub-explaining>
            <div className={styles.bar} role="status">
                <b>{phrase(words, 'tapAnything')}</b>
                <button type="button" onClick={onClose}>{phrase(words, 'done')}</button>
            </div>
            {item && (
                <section className={styles.card} aria-label={item.title} data-hub-explained={item.id}>
                    {art && <img {...cardImage(art, '64px', [96, 256])} alt="" width={64} height={96} />}
                    <div>
                        <h2>{item.title}</h2>
                        <p>{item.about}</p>
                        <div className={styles.actions}>
                            <button ref={open} type="button" className={styles.primary} onClick={onOpen}>{phrase(words, 'openIt')}</button>
                            {guide && <button type="button" onClick={() => { countNavigation('guide', item.id, 'explain'); onClose(); watchGuide(guide.id); }}>{phrase(words, 'showMe')}</button>}
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
}
