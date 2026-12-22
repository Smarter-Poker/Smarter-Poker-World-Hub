import { useEffect, useState } from 'react';
import { LANGUAGES, TEXT_SIZES } from '../../lib/hub/display.mjs';
import { phrase } from '../../lib/hub/words.mjs';
import { HUB_VIEW_CHANGED, readHubView, saveHubView } from '../hubViewPreference.mjs';
import styles from './HubPanels.module.css';

const Switch = ({ label, hint, on, onChange }) => (
    <button type="button" role="switch" aria-checked={on} className={styles.switch} onClick={() => onChange(!on)}>
        <span><b>{label}</b>{hint && <small>{hint}</small>}</span><i aria-hidden="true" />
    </button>
);

/** Text size, contrast, motion, language and the simple Hub, in one place. */
export default function HubDisplayPanel({ display, onChange, words }) {
    const t = (name, ...values) => phrase(words, name, ...values);
    const [view, setView] = useState('carousel');
    useEffect(() => {
        const sync = () => setView(readHubView());
        sync();
        window.addEventListener(HUB_VIEW_CHANGED, sync);
        return () => window.removeEventListener(HUB_VIEW_CHANGED, sync);
    }, []);
    return (
        <section id="hub-directory-display" className={styles.panel} aria-labelledby="hub-display-heading" data-hub-display-panel>
            <h3 id="hub-display-heading">{t('display')}</h3>
            <fieldset>
                <legend>{t('language')}</legend>
                <div className={styles.choices}>
                    {LANGUAGES.map(item => (
                        <button type="button" key={item.id} lang={item.id} aria-pressed={display.language === item.id} onClick={() => onChange({ language: item.id })}>{item.label}</button>
                    ))}
                </div>
                {display.language !== 'en' && <p>{t('english')}</p>}
            </fieldset>
            <fieldset>
                <legend>{t('textSize')}</legend>
                <div className={styles.choices}>
                    {TEXT_SIZES.map(size => (
                        <button type="button" key={size} aria-pressed={display.text === size} onClick={() => onChange({ text: size })}>{t(size)}</button>
                    ))}
                </div>
            </fieldset>
            <Switch label={t('simple')} hint={t('simpleHint')} on={view === 'simple'} onChange={on => saveHubView(on ? 'simple' : 'carousel')} />
            <Switch label={t('contrast')} on={display.contrast} onChange={contrast => onChange({ contrast })} />
            <Switch label={t('still')} on={display.still} onChange={still => onChange({ still })} />
        </section>
    );
}
