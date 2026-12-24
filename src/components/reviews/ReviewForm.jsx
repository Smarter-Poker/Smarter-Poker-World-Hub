/** The one form a customer writes a product review in. It checks with the same rules the API uses. */
import { useEffect, useState } from 'react';
import { authedFetch, isAuthenticated } from '../../lib/authUtils';
import {
  HIDDEN_REASONS, REVIEW_BODY_MAX, REVIEW_NAME_MAX, REVIEW_PRODUCTS, REVIEWER_ROLES, checkReview, reviewPath,
} from '../../lib/reviews/productReviews.mjs';
import styles from './ProductReviews.module.css';

const EMPTY = { rating: 0, role: 'player', name: '', body: '' };

export default function ReviewForm({ product = '' }) {
  const [signedIn, setSignedIn] = useState(null);
  const [chosen, setChosen] = useState(product);
  const [mine, setMine] = useState({});
  const [draft, setDraft] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    const member = isAuthenticated();
    setSignedIn(member);
    if (!member) return undefined;
    const stop = new AbortController();
    authedFetch('/api/reviews?mine=1', { signal: stop.signal })
      .then((res) => (res.status === 401 ? (setSignedIn(false), null) : res.json()))
      .then((data) => { if (data?.success) setMine(Object.fromEntries(data.reviews.map((r) => [r.product, r]))); })
      .catch(() => {});
    return () => stop.abort();
  }, []);

  const existing = mine[chosen] || null;
  useEffect(() => {
    if (existing) setDraft({ rating: existing.rating, role: existing.reviewer_role, name: existing.reviewer_name, body: existing.body });
  }, [existing]);

  const set = (key) => (event) => setDraft((d) => ({ ...d, [key]: event.target.value }));

  async function send(event) {
    event.preventDefault();
    const checked = checkReview({ ...draft, product: chosen });
    if (checked.error) { setMessage({ bad: true, text: checked.error }); return; }
    setBusy(true);
    setMessage(null);
    try {
      const res = await authedFetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checked.value),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { setSignedIn(false); return; }
      if (!res.ok || !data.success) throw new Error(data.error || 'Your Review Was Not Saved. Please Try Again');
      const v = checked.value;
      setMine((m) => ({ ...m, [chosen]: { product: chosen, rating: v.rating, body: v.body, reviewer_name: v.name, reviewer_role: v.role, status: data.status } }));
      setMessage({ text: data.status === 'published' ? 'Thank You. Your Review Is Published And Appears Here Within A Few Minutes.' : 'Thank You. Your Review Is Saved And Waiting For A Quick Check Before It Appears.' });
    } catch (error) {
      setMessage({ bad: true, text: error.message || 'Your Review Was Not Saved. Please Try Again' });
    } finally {
      setBusy(false);
    }
  }

  if (signedIn === false) {
    const back = encodeURIComponent(chosen ? reviewPath(chosen) : '/reviews');
    return (
      <div>
        <p className={styles.note}>Sign In So Every Review Comes From A Real Member. It Takes About A Minute.</p>
        <p className={styles.actions}>
          <a className={styles.primary} href={`/auth/login?redirect=${back}`}>Sign In To Review</a>
          <a className={styles.button} href={`/auth/signup?redirect=${back}&src=reviews`}>Create Free Account</a>
        </p>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={send} noValidate>
      <div className={styles.pair}>
        <label className={styles.field}>
          <span>What Are You Reviewing?</span>
          <select value={chosen} onChange={(e) => { setChosen(e.target.value); setMessage(null); }}>
            <option value="">Choose A Product</option>
            {REVIEW_PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span>How Do You Use It?</span>
          <select value={draft.role} onChange={set('role')}>
            {REVIEWER_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
      </div>
      <fieldset className={styles.field}>
        <legend>Your Rating, 1 To 5</legend>
        <div className={styles.rating}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n}>
              <input type="radio" name="rating" value={n} checked={draft.rating === n} aria-label={`${n} Out Of 5`} onChange={() => setDraft((d) => ({ ...d, rating: n }))} />
              {n}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={styles.field}>
        <span>Name To Show</span>
        <input type="text" value={draft.name} maxLength={REVIEW_NAME_MAX} autoComplete="given-name" onChange={set('name')} />
        <small>A First Name Is Fine. Everyone Can See It.</small>
      </label>
      <label className={styles.field}>
        <span>Your Review</span>
        <textarea value={draft.body} maxLength={REVIEW_BODY_MAX} onChange={set('body')} />
        <small>What Works, What Does Not, And What You Use It For.</small>
      </label>
      {existing?.status === 'pending' && !message && <p className={styles.note}>Your Review Is Waiting For A Quick Check.</p>}
      {existing?.status === 'hidden' && !message && (
        <p className={styles.note}>
          Your Review Is Hidden: {HIDDEN_REASONS.find((r) => r.id === existing.hidden_reason)?.label}. Change It And Send It Again, Or Email Support@Smarter.Poker.
        </p>
      )}
      <div aria-live="polite">{message && <p className={message.bad ? styles.problem : styles.message}>{message.text}</p>}</div>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy || signedIn === null}>
          {busy ? 'Sending' : existing ? 'Update My Review' : 'Publish My Review'}
        </button>
      </div>
    </form>
  );
}
