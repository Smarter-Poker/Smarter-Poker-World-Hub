import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { SAFETY_KINDS, SAFETY_NOTE_LIMIT, isGameNight, reportSafetyProblem, shareWithSomeoneITrust } from '../../lib/home-games/safety.mjs';
import { trustErrorMessage } from '../../lib/home-games/trustMessages.mjs';
import styles from './HomeGameLineup.module.css';
import { t } from '../../lib/home-games/i18n.mjs';

// Game-night safety for a player who is coming (src/lib/home-games/safety.mjs).
export default function GameNightSafety({ game, area, locale = 'en', db = supabase, now = Date.now() }) {
  const tr = (text) => t(text, locale);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState('');
  if (!game?.starts || !isGameNight(game.starts, now)) return null;
  async function share() {
    try {
      const result = await shareWithSomeoneITrust({ title: game.title, starts: game.starts, area, locale: locale === 'es' ? 'es-US' : 'en-US' });
      setState(result === 'copied' ? 'copied' : '');
    } catch { setState('share-failed'); }
  }
  async function send(event) {
    event.preventDefault();
    if (!kind) return;
    setState('sending');
    try {
      await reportSafetyProblem(db, { game: game.id, kind, note });
      setState('sent'); setOpen(false); setNote(''); setKind('');
    } catch (error) {
      setState(trustErrorMessage(error) || 'Your Report Was Not Sent. Try Again Or Call 911 In An Emergency.');
    }
  }
  return <section className={styles.safety} aria-label="Game Night Safety" lang={locale}>
    <div className={styles.row}>
      <button type="button" onClick={share}>{tr('Share With Someone I Trust')}</button>
      <button type="button" className={styles.danger} aria-expanded={open} onClick={() => setOpen(!open)}>{tr('Report A Problem')}</button>
    </div>
    <p className={styles.safetyNote}>{tr('In An Emergency, Call 911 First.')}</p>
    {state === 'copied' && <p role="status">Copied. Paste It To Someone You Trust.</p>}
    {state === 'share-failed' && <p role="alert">Sharing Is Not Available On This Device.</p>}
    {state === 'sent' && <p role="status">{tr('Your Report Was Sent To Our Team. If Anyone Is In Danger, Call 911 Now.')}</p>}
    {open && <form onSubmit={send} className={styles.safetyForm}>
      <fieldset>
        <legend>{tr('What Is Wrong?')}</legend>
        {Object.entries(SAFETY_KINDS).map(([value, label]) => <label key={value}>
          <input type="radio" name="safety-kind" value={value} checked={kind === value} onChange={() => setKind(value)} /> {tr(label)}
        </label>)}
      </fieldset>
      <label>{tr('Anything We Should Know')} <textarea maxLength={SAFETY_NOTE_LIMIT} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button type="submit" disabled={!kind || state === 'sending'}>{tr(state === 'sending' ? 'Sending' : 'Send Report')}</button>
      {state && !['copied', 'sent', 'sending', 'share-failed'].includes(state) && <p role="alert">{state}</p>}
    </form>}
  </section>;
}
