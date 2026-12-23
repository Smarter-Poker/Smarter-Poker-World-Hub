/**
 * /admin/micro-task-health
 * Operator view of the daily Micro Task catalog sync.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';

function statusTone(health) {
  if (health === 'ok') return '#10B981';
  if (health === 'error') return '#EF4444';
  return '#AABCC4';
}

export default function MicroTaskHealthPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminFetch('/api/admin/micro-task-health');
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Health read failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Health read failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <Head>
        <title>Micro Task Health</title>
      </Head>
      <main className={consoleStyles.page}>
        <h1>Micro Task Health</h1>
        <p>Daily Catalog Sync At 4:00 AM America/Chicago. Currency Label Is Diamonds.</p>
        {loading && <p>Loading Health.</p>}
        {error && <p>{error}</p>}
        {data && (
          <>
            <section>
              <h2>Catalog</h2>
              <p>Live {data.counts.live}. Featured {data.counts.featured}. Probation {data.counts.probation}. Hidden {data.counts.hidden}. Expired {data.counts.expired}.</p>
              {data.lastSync && (
                <p>
                  Last Sync {data.lastSync.status} At {data.lastSync.finished_at || data.lastSync.started_at}.
                  Before Gate {data.lastSync.before_gate}. After Gate {data.lastSync.after_gate}.
                </p>
              )}
            </section>
            <section>
              <h2>Providers</h2>
              <table>
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Enabled</th>
                    <th>Health</th>
                    <th>Raw</th>
                    <th>After Gate</th>
                    <th>Last Sync</th>
                    <th>Last Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.providers.map((provider) => (
                    <tr key={provider.id}>
                      <td>{provider.name}</td>
                      <td>{provider.enabled ? 'Yes' : 'No'}</td>
                      <td style={{ color: statusTone(provider.health) }}>{provider.health}</td>
                      <td>{provider.lastRawCount}</td>
                      <td>{provider.lastGatedCount}</td>
                      <td>{provider.lastSyncAt || 'Never'}</td>
                      <td>{provider.lastError || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </>
  );
}
