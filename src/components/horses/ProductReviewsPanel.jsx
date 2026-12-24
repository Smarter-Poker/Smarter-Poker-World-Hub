/** Customer reviews of Smarter.Poker products: what is waiting, what is live, what was hidden and why. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { T, num, when } from '../../lib/horsesAdminTokens';
import { HIDDEN_REASONS, reviewProduct, reviewRoleLabel } from '../../lib/reviews/productReviews.mjs';
import { hasPermission } from './operatorPermissions';
import Pager from './Pager';
import pageStyles from '../../../pages/horses/horses.module.css';
import panelStyles from './legacyPanels.module.css';

const styles = { ...pageStyles, ...panelStyles };
const PAGE = 50;
const STATUSES = [['pending', 'Waiting'], ['published', 'Published'], ['hidden', 'Hidden']];

export default function ProductReviewsPanel({ authFetch, showNotification, permissions }) {
  const [status, setStatus] = useState('pending');
  const [offset, setOffset] = useState(0);
  const [read, setRead] = useState({ rows: [], total: null, hasMore: undefined, stats: {} });
  const [reasons, setReasons] = useState({});
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const canWrite = hasPermission(permissions, 'moderation.write');

  const load = useCallback(async () => {
    const seq = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const body = await authFetch(`/api/horses/product-reviews?${new URLSearchParams({ status, offset: String(offset), limit: String(PAGE) })}`);
      if (seq === sequence.current) setRead({ rows: body.rows || [], total: body.total ?? null, hasMore: body.hasMore, stats: body.stats || {} });
    } catch (cause) {
      if (seq === sequence.current) setError(cause?.message || 'Product Reviews Could Not Be Read');
    } finally {
      if (seq === sequence.current) setLoading(false);
    }
  }, [authFetch, status, offset]);
  useEffect(() => { load(); }, [load]);

  const act = async (id, action) => {
    if (!canWrite) return;
    setProcessing(true);
    try {
      await authFetch('/api/horses/product-reviews', { method: 'PATCH', body: JSON.stringify({ review_id: id, action, reason: reasons[id] }) });
      showNotification?.(action === 'publish' ? 'Review Published' : 'Review Hidden');
      load();
    } catch (cause) {
      showNotification?.(cause.message, 'error');
    } finally {
      setProcessing(false);
    }
  };

  const { rows, total, hasMore, stats } = read;
  return (
    <div className={styles.statsView}>
      <div className={styles.panelHeading}>
        <div><h2>Product Review Moderation</h2><p>Hide A Review Only For A Listed Reason. A Low Rating Is Not One.</p></div>
        <button className={styles.actionBtn} onClick={load} disabled={loading}>{loading ? 'Loading' : 'Refresh'}</button>
      </div>
      {!canWrite ? <div className={styles.warnBanner}>Moderation Write Permission Is Required To Change Reviews.</div> : null}
      <div className={styles.filterBar}>
        {STATUSES.map(([id, label]) => (
          <button key={id} className={`${styles.filterBtn} ${status === id ? styles.active : ''}`} aria-pressed={status === id} onClick={() => { setStatus(id); setOffset(0); }}>
            {label}: {num(stats[id])}
          </button>
        ))}
      </div>
      {error ? <div className={styles.errorState} role="alert">Product Reviews Unavailable: {error}<button className={styles.actionBtn} onClick={load}>Retry</button></div>
        : loading && !rows.length ? <div className={styles.loadingSpinner}>Loading Product Reviews</div>
          : !rows.length ? <div className={styles.emptyState}>No Reviews Here.</div>
            : (
              <div className={styles.cardGrid}>
                {rows.map((review) => (
                  <article key={review.id} className={styles.card} style={{ borderColor: T.line }}>
                    <div className={styles.cardTitleRow}>
                      <div><strong>{review.reviewer_name}</strong><div className={styles.mutedText}>{reviewProduct(review.product)?.name || review.product}, {reviewRoleLabel(review.reviewer_role)}</div></div>
                      <span>{when(review.created_at)}</span>
                    </div>
                    <div>{review.rating} Out Of 5</div>
                    <p style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{review.body}</p>
                    {review.hidden_reason ? <div className={styles.warnBanner}>Hidden For: {HIDDEN_REASONS.find((r) => r.id === review.hidden_reason)?.label}</div> : null}
                    <div className={styles.filterBar}>
                      {status !== 'published' ? <button className={styles.filterBtn} disabled={!canWrite || processing} onClick={() => act(review.id, 'publish')}>Publish</button> : null}
                      {status !== 'hidden' ? (
                        <>
                          <select className={styles.filterSelect} aria-label="Reason To Hide" value={reasons[review.id] || ''} onChange={(e) => setReasons((r) => ({ ...r, [review.id]: e.target.value }))}>
                            <option value="">Reason To Hide</option>
                            {HIDDEN_REASONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                          </select>
                          <button className={styles.filterBtn} disabled={!canWrite || processing || !reasons[review.id]} onClick={() => act(review.id, 'hide')}>Hide</button>
                        </>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
      <Pager offset={offset} limit={PAGE} count={rows.length} total={total} hasMore={hasMore} loading={loading} noun="Reviews" onPrevious={() => setOffset((v) => Math.max(0, v - PAGE))} onNext={() => setOffset((v) => v + PAGE)} />
    </div>
  );
}
