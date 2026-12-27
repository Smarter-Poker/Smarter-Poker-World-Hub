/**
 * /admin/micro-task-reconciliation
 * Match each partner's monthly ledger totals against the statement the owner enters.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import adminStyles from '../../src/components/admin/MicroTaskAdmin.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';

function chicagoMonthNow() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit',
  }).format(new Date());
}

export default function MicroTaskReconciliationPage() {
  const [month, setMonth] = useState(chicagoMonthNow);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    provider: 'offerwallgg', reportedRevenueUsd: '', reportedDiamonds: '', reportedReversalsUsd: '', notes: '',
  });
  const [saveMessage, setSaveMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminFetch(`/api/admin/micro-task-reconciliation?month=${encodeURIComponent(month)}`);
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Reconciliation Read Failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Reconciliation Read Failed');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const save = useCallback(async (event) => {
    event.preventDefault();
    setSaveMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, month }),
      });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Statement Save Failed');
      setSaveMessage('Partner Statement Saved.');
      await load();
    } catch (err) {
      setSaveMessage(err?.message || 'Statement Save Failed');
    }
  }, [form, load, month]);

  return (
    <>
      <Head><title>Micro Task Monthly Reconciliation</title></Head>
      <main className={consoleStyles.surface}>
        <h1>Micro Task Monthly Reconciliation</h1>
        <p>Ledger Totals For The Chicago Month, Matched Against The Partner Statement You Enter. History Is Never Changed.</p>
        <p>
          <a href="/admin/micro-task-health">Micro Task Health</a>
          {' · '}
          <a href="/admin/micro-task-revenue">Owner Revenue</a>
          {' · '}
          <a href="/admin/micro-task-postback-health">Postback Health</a>
          {' · '}
          <a href="/admin/micro-task-owner-ops">Owner Operations</a>
        </p>
        <label>
          Month
          <input value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        {loading && <p>Loading Reconciliation.</p>}
        {error && <p role="alert">{error}</p>}
        {data && data.statementsReadable === false ? (
          <p role="alert">Partner Statements Could Not Be Read. Ledger Totals Are Still Shown.</p>
        ) : null}
        {data && (
          <section>
            <h2>{data.month}</h2>
            <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
              <table>
                <thead>
                  <tr>
                    <th>Partner</th>
                    <th>Our Revenue USD</th>
                    <th>Diamonds Credited</th>
                    <th>Taken Back USD</th>
                    <th>Reversals</th>
                    <th>Partner Reported USD</th>
                    <th>Discrepancy</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.byProvider || []).map((row) => (
                    <tr key={row.provider}>
                      <td>{row.name}</td>
                      <td>{row.unknownPayments > 0 ? 'Unknown' : row.revenueUsd.toFixed(2)}</td>
                      <td>{row.diamondsCredited}</td>
                      <td>{row.takenBackUsd.toFixed(2)}</td>
                      <td>{row.reversals}</td>
                      <td>{row.statement ? Number(row.statement.reportedRevenueUsd).toFixed(2) : 'Not Entered'}</td>
                      <td>{row.flagged ? `Flagged ${row.revenueDiscrepancy?.delta ?? ''}` : (row.statement ? 'Matched' : 'Waiting')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <section>
          <h2>Enter Partner Statement</h2>
          <form onSubmit={save} className={adminStyles.section}>
            <label>Partner <input value={form.provider} onChange={(event) => setForm({ ...form, provider: event.target.value })} /></label>
            <label>Reported Revenue USD <input value={form.reportedRevenueUsd} onChange={(event) => setForm({ ...form, reportedRevenueUsd: event.target.value })} /></label>
            <label>Reported Diamonds <input value={form.reportedDiamonds} onChange={(event) => setForm({ ...form, reportedDiamonds: event.target.value })} /></label>
            <label>Reported Reversals USD <input value={form.reportedReversalsUsd} onChange={(event) => setForm({ ...form, reportedReversalsUsd: event.target.value })} /></label>
            <label>Notes <input value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
            <button type="submit" className={adminStyles.button}>Save Statement</button>
            {saveMessage ? <p>{saveMessage}</p> : null}
          </form>
        </section>
      </main>
    </>
  );
}
