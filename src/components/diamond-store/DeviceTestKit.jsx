import { useCallback, useEffect, useState } from 'react';
import { nativeAppRequestHeaders } from '../../lib/offerwall/nativeAppClient.mjs';
import { readToken } from './useTaskLaunch';
import styles from './UnifiedEarnFeed.module.css';

export default function DeviceTestKit() {
  const [kit, setKit] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const token = await readToken();
    if (!token) return;
    const response = await fetch('/api/offerwall/device-test', {
      headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}` }),
    });
    if (response.status === 403) {
      setKit(null);
      return;
    }
    const body = await response.json().catch(() => null);
    if (response.ok && body?.visible) setKit(body);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!kit) return null;

  async function record(kind, outcome) {
    setSaving(true);
    setMessage('');
    try {
      const token = await readToken();
      if (!token) throw new Error('Sign In Required.');
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const phone = /iphone|ipad|ipod/i.test(ua) ? 'ios' : /android/i.test(ua) ? 'android' : '';
      const response = await fetch('/api/offerwall/device-test', {
        method: 'POST',
        headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          kind,
          outcome,
          deviceClass: phone,
          spent: false,
          realDevice: Boolean(phone),
          simulated: false,
          userAgent: ua,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'The Result Was Not Saved.');
      setKit(body);
      setMessage('Result Saved. Certification Stays Off Until Both Real-Phone Results Exist.');
    } catch (err) {
      setMessage(err?.message || 'The Result Was Not Saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.notice} aria-label="Real Device Test Checklist">
      <p><strong>Real Device Test Checklist</strong></p>
      <p>{kit.certifiedNote}</p>
      <ol>
        {(kit.checklist || []).map((step) => (
          <li key={step.id}><strong>{step.title}</strong> {step.detail}</li>
        ))}
      </ol>
      <p>No-Spend Game Certified: {kit.gameCertified ? 'Yes' : 'No'}</p>
      <p>Survey Certified: {kit.surveyCertified ? 'Yes' : 'No'}</p>
      <p>
        <button type="button" className={styles.button} disabled={saving} onClick={() => record('no_spend_game', 'completed')}>
          Record No-Spend Game Finished
        </button>
        {' '}
        <button type="button" className={styles.button} disabled={saving} onClick={() => record('survey', 'completed')}>
          Record Survey Finished
        </button>
      </p>
      {message ? <p>{message}</p> : null}
    </section>
  );
}
