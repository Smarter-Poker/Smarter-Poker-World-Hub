import { useCallback, useEffect, useRef, useState } from 'react';
import { getAccessToken } from '../../../lib/authUtils';
import styles from './FollowRequests.module.css';

async function request(pageId, decision) {
  const token = getAccessToken();
  if (!token) throw new Error('Sign In To Review Requests');
  const path = '/api/social/pages/follow';
  const response = await fetch(decision ? path : path + '?queue=pending&page_id=' + encodeURIComponent(pageId), {
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    cache: 'no-store',
    ...(decision ? { method: 'POST', body: JSON.stringify({ page_id: pageId, ...decision }) } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true) {
    throw new Error(typeof body?.error === 'string' ? body.error : 'Could Not Confirm Request. Refresh To Check.');
  }
  return body.data;
}

export default function FollowRequests({ pageId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const load = useCallback(async (decision) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (decision) await request(pageId, decision);
      const pending = await request(pageId);
      if (!Array.isArray(pending)) throw new Error('Refresh To Check Follow Requests');
      setRows(pending);
    } catch (err) {
      setError(err.message || 'Refresh To Check Follow Requests');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [pageId]);
  useEffect(() => { load(); }, [load]);
  return <section className={styles.queue} aria-label="Follow Requests">
    <header><strong>Follow Requests {rows ? '(' + rows.length + ')' : ''}</strong>
      <button type="button" disabled={busy} onClick={() => load()}>Refresh</button></header>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Checking Requests…</p>}
    {rows?.map(row => <div key={row.id}>
      <span>{row.profile?.display_name || row.profile?.username || 'Player'}</span>
      {['approve', 'reject'].map(action => <button type="button" key={action} disabled={busy}
        onClick={() => load({ action, follower_id: row.user_id, request_id: row.id })}>
        {action === 'approve' ? 'Approve' : 'Decline'}</button>)}
    </div>)}
  </section>;
}
