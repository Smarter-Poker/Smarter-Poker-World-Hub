import { useState } from 'react';
import { OFFER_PROBLEMS, OFFER_PROBLEM_NOTE_MAX, problemMissing } from '../../lib/offerwall/offerProblems.mjs';
import useSheetFocus from './useSheetFocus';
import styles from './UnifiedEarnFeed.module.css';

/**
 * Asks what went wrong before anything is sent, and answers on the same sheet.
 * `onSend({ reason, note })` resolves { ok, words }.
 */
export default function ProblemSheet({ offer, onSend, onClose }) {
  const sheetRef = useSheetFocus(onClose);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);

  async function send() {
    const missing = problemMissing({ reason, note });
    if (missing) {
      setAnswer({ ok: false, words: missing });
      return;
    }
    setBusy(true);
    setAnswer(await onSend({ reason, note: note.trim() }));
    setBusy(false);
  }

  return (
    <>
      <div className={styles.sheetScrim} aria-hidden="true" onClick={onClose} />
      <div ref={sheetRef} tabIndex={-1} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="problem-sheet-title">
        <div className={styles.sheetScroll}>
          <h3 id="problem-sheet-title" className={styles.sheetTitle}>What Went Wrong?</h3>
          <p className={styles.muted}>{offer.title}</p>
          {answer?.ok ? null : (
            <>
              <div className={styles.reasons} role="group" aria-label="What Went Wrong">
                {OFFER_PROBLEMS.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className={`${styles.key} ${styles.reason}`}
                    aria-pressed={reason === row.id}
                    disabled={busy}
                    onClick={() => { setReason(row.id); setAnswer(null); }}
                  >
                    {row.label}
                  </button>
                ))}
              </div>
              <label className={styles.muted} htmlFor="problem-sheet-note">
                {reason === 'other' ? 'Tell Us What Happened' : 'Anything Else? (Optional)'}
              </label>
              <textarea
                id="problem-sheet-note"
                className={`${styles.search} ${styles.note}`}
                rows={3}
                maxLength={OFFER_PROBLEM_NOTE_MAX}
                value={note}
                disabled={busy}
                onChange={(event) => setNote(event.target.value)}
              />
            </>
          )}
          {answer ? <p className={styles.notice} role={answer.ok ? 'status' : 'alert'}>{answer.words}</p> : null}
        </div>
        <div className={`${styles.sheetActions} ${styles.sheetActionsRow}`}>
          {answer?.ok ? null : (
            <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} disabled={busy} onClick={send}>
              {busy ? 'Sending...' : 'Send Report'}
            </button>
          )}
          <button type="button" className={styles.button} onClick={onClose}>{answer?.ok ? 'Done' : 'Cancel'}</button>
        </div>
      </div>
    </>
  );
}
