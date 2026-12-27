/**
 * /admin/micro-task-postback-health
 * Owner view of partner postback arrival, overdue credits and unsettled messages.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import adminStyles from '../../src/components/admin/MicroTaskAdmin.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';

export default function MicroTaskPostbackHealthPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminFetch('/api/admin/micro-task-postback-health');
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Postback Health Read Failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Postback Health Read Failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head><title>Micro Task Postback Health</title></Head>
      <main className={consoleStyles.surface}>
        <h1>Micro Task Postback Health</h1>
        <p>Each Partner Is Judged Against Its Own Recent Postback Rate. A Start Or A Claim Is Never A Payment.</p>
        <p>
          <a href="/admin/micro-task-health">Micro Task Health</a>
          {' · '}
          <a href="/admin/micro-task-revenue">Owner Revenue</a>
          {' · '}
          <a href="/admin/micro-task-reconciliation">Monthly Reconciliation</a>
        </p>
        <button type="button" className={adminStyles.button} onClick={load}>Refresh</button>
        {loading && <p>Loading Postback Health.</p>}
        {error && <p role="alert">{error}</p>}
        {data && (
          <section>
            <h2>Partners</h2>
            <p>Read At {data.readAt}.</p>
            <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
              <table>
                <thead>
                  <tr>
                    <th>Partner</th>
                    <th>Status</th>
                    <th>Last 24 Hours</th>
                    <th>Recent Daily Rate</th>
                    <th>Last Postback</th>
                    <th>Overdue Starts</th>
                    <th>Overdue Claims</th>
                    <th>Unsettled</th>
                    <th>Credit Latency</th>
                    <th>Latency Baseline</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.byProvider || []).map((row) => {
                    const latency = (data.latency?.byProvider || []).find((item) => item.provider === row.provider) || {};
                    return (
                    <tr key={row.provider}>
                      <td>{row.name}</td>
                      <td>{row.status === 'no_baseline' ? 'No Baseline Yet' : row.status}{latency.status && latency.status !== 'ok' && latency.status !== 'no_baseline' ? ` / ${latency.status}` : ''}</td>
                      <td>{row.last24hCount}</td>
                      <td>{row.baselineMedianDaily}</td>
                      <td>{row.lastPostbackAt || 'Never'}</td>
                      <td>{row.overdueStarts}</td>
                      <td>{row.overdueClaims}</td>
                      <td>{row.unsettledInbox}</td>
                      <td>{latency.recentMedianMinutes == null ? 'Not Enough Credits' : `${latency.recentMedianMinutes} Min`}</td>
                      <td>{latency.baselineMedianMinutes == null ? 'No Baseline Yet' : `${latency.baselineMedianMinutes} Min`}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
