import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '../../lib/admin/adminClientFetch';
import styles from './MicroTaskAdmin.module.css';

export default function MicroTaskFraudQueue() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await adminFetch('/api/admin/micro-task-fraud-queue');
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Fraud Queue Read Failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Fraud Queue Read Failed');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const review = useCallback(async (hold, action) => {
    setMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-fraud-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ledgerId: hold.id, action }),
      });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Review Failed');
      setMessage(action === 'release'
        ? `Released ${Number(body.diamonds || hold.diamonds || 0).toLocaleString()} Diamonds.`
        : 'Held Credit Rejected. No Diamonds Were Paid.');
      await load();
    } catch (err) {
      setMessage(err?.message || 'Review Failed');
    }
  }, [load]);

  const holds = Array.isArray(data?.holds) ? data.holds : [];
  const decisions = Array.isArray(data?.decisions) ? data.decisions : [];

  return (
    <section className={styles.section}>
      <h2>Fraud Review Queue</h2>
      <p className={styles.note}>
        Held Credits Stay Unpaid Until They Are Released Or Rejected. Decisions Record Hashed Device And Network Signals, Never A Raw Address.
      </p>
      {error ? <p>{error}</p> : null}
      {message ? <p>{message}</p> : null}
      {holds.length === 0 ? <p>No Credits Are Waiting For Review.</p> : (
        <ul>
          {holds.map((hold) => (
            <li key={hold.id}>
              {`${hold.provider} ${hold.transaction_id}: ${Number(hold.diamonds || 0).toLocaleString()} Diamonds`}
              {' '}
              <button type="button" className={styles.button} onClick={() => review(hold, 'release')}>Release</button>
              {' '}
              <button type="button" className={styles.button} onClick={() => review(hold, 'reject')}>Reject</button>
            </li>
          ))}
        </ul>
      )}
      <h3>Recent Decisions</h3>
      {decisions.length === 0 ? <p>No Decisions Recorded Yet.</p> : (
        <ul>
          {decisions.slice(0, 20).map((row) => (
            <li key={row.id}>
              {`${row.details?.stage || 'check'}: ${row.details?.action || 'unknown'} (${(row.details?.reasons || []).join(', ') || 'no reason'})`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
