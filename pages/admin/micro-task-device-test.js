/**
 * /admin/micro-task-device-test
 * Owner evidence for the real-phone Micro Tasks kit. Certification stays off
 * until a real phone records one no-spend game and one survey.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';

export default function MicroTaskDeviceTestPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminFetch('/api/admin/micro-task-device-test');
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Evidence Read Failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Evidence Read Failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head><title>Micro Task Real Device Test</title></Head>
      <main className={consoleStyles.surface}>
        <h1>Micro Task Real Device Test</h1>
        <p>Certification Stays Off Until A Real Phone Records One No-Spend Game Offer And One Survey. Simulated Rows Never Count.</p>
        <p>
          <a href="/admin/micro-task-health">Micro Task Health</a>
          {' · '}
          <a href="/hub/smarter-rewards">Earn Diamonds</a>
        </p>
        {loading ? <p>Loading Evidence</p> : null}
        {error ? <p>{error}</p> : null}
        {data ? (
          <>
            <p>{data.certifiedNote}</p>
            <p>Designated Account: {data.designatedEmail}</p>
            <p>No-Spend Game Certified: {data.gameCertified ? 'Yes' : 'No'}</p>
            <p>Survey Certified: {data.surveyCertified ? 'Yes' : 'No'}</p>
            <ol>
              {(data.checklist || []).map((step) => (
                <li key={step.id}><strong>{step.title}</strong> {step.detail}</li>
              ))}
            </ol>
            <h2>Evidence</h2>
            {(data.evidence || []).length === 0 ? <p>No Evidence Recorded Yet.</p> : (
              <ul>
                {data.evidence.map((row) => (
                  <li key={row.id}>
                    {row.kind} · {row.outcome} · {row.device_class} · {row.real_device ? 'Real Phone' : 'Not Real Phone'} · {row.simulated ? 'Simulated' : 'Not Simulated'} · {row.created_at}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </main>
    </>
  );
}
