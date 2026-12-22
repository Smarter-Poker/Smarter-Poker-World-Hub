/**
 * Report A Problem sheet for a venue page (2026-12-01).
 *
 * Opened from the venue's Report A Problem button or from a tournament row's
 * Report link (which pre-selects Wrong Time and names the tournament). Posts
 * to /api/poker/venue-reports, which stores the report and delivers it to the
 * owner's Messenger Report A Bug inbox with a phone push. Anyone may report;
 * a signed-in player's token is sent so the report is attributed.
 *
 * Loaded on demand (next/dynamic) only when a player opens it, so it adds
 * nothing to the venue page's first load.
 */
import { useEffect, useRef, useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import { VENUE_REPORT_FIELDS, VENUE_REPORT_DETAILS_MAX } from '../../lib/poker-near-me/venueReports.mjs';
import styles from './VenueCommunity.module.css';
import { describeRefusal } from '../../lib/refusedRequest.mjs';

export default function VenueReportProblem({ venueId, venueName, initialField = 'other', tournament = null, onClose }) {
  const [field, setField] = useState(initialField);
  const [details, setDetails] = useState('');
  const [state, setState] = useState({ status: 'idle', message: '' });
  const textRef = useRef(null);

  useEffect(function () {
    if (textRef.current) textRef.current.focus();
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return function () { window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  async function submit(e) {
    e.preventDefault();
    if (state.status === 'sending') return;
    setState({ status: 'sending', message: '' });
    try {
      const headers = { 'Content-Type': 'application/json' };
      const token = getAccessToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      const res = await fetch('/api/poker/venue-reports', {
        method: 'POST',
        headers,
        body: JSON.stringify({ venue_id: String(venueId), field, details, tournament }),
      });
      const json = await res.json().catch(function () { return {}; });
      if (res.ok && json.success) {
        setState({ status: 'sent', message: json.reference ? 'Thanks. Report ' + json.reference + ' Was Sent To Our Team.' : 'Thanks. Your Report Was Sent To Our Team.' });
      } else if (res.status === 429) {
        setState({ status: 'error', message: describeRefusal(res, json, { lead: 'Too Many Reports.' }).message });
      } else {
        setState({ status: 'error', message: json.error || 'Report Could Not Be Sent. Please Try Again.' });
      }
    } catch {
      setState({ status: 'error', message: 'Report Could Not Be Sent. Check Your Connection.' });
    }
  }

  return (
    <div className={styles.scrim} role="presentation" onClick={function (e) { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="venue-report-title" data-venue-report-sheet="true">
        <div className={styles.sheetHead}>
          <h2 id="venue-report-title" className={styles.sheetTitle}>Report A Problem</h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">Close</button>
        </div>
        <p className={styles.sheetLead}>{venueName}{tournament ? ' · ' + tournament : ''}</p>
        {state.status === 'sent' ? (
          <div className={styles.sent} role="status">
            <p>{state.message}</p>
            <button type="button" className={styles.primaryBtn} onClick={onClose}>Done</button>
          </div>
        ) : (
          <form onSubmit={submit} className={styles.form}>
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>What Is Wrong?</legend>
              <div className={styles.choices}>
                {VENUE_REPORT_FIELDS.map(function (option) {
                  return (
                    <label key={option.id} className={styles.choice + (field === option.id ? ' ' + styles.choiceOn : '')}>
                      <input type="radio" name="venue-report-field" value={option.id} checked={field === option.id} onChange={function () { setField(option.id); }} />
                      {option.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <label className={styles.legend} htmlFor="venue-report-details">Tell Us What You Saw</label>
            <textarea
              id="venue-report-details"
              ref={textRef}
              className={styles.textarea}
              value={details}
              maxLength={VENUE_REPORT_DETAILS_MAX}
              rows={4}
              placeholder="Example: The 7 PM Tournament Now Starts At 6 PM"
              onChange={function (e) { setDetails(e.target.value); }}
              required
            />
            {state.status === 'error' && <p className={styles.error} role="alert">{state.message}</p>}
            <button type="submit" className={styles.primaryBtn} disabled={state.status === 'sending' || details.trim().length < 3}>
              {state.status === 'sending' ? 'Sending...' : 'Send Report'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
