import { useEffect, useState } from 'react';
import { adminFetch } from '../../lib/admin/adminClientFetch';

const shown = (value) => (value === null || value === undefined ? 'Not Tracked' : Number(value).toLocaleString());

function TaskTable({ rows, partners = false }) {
  return (
    <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
      <table>
        <thead>
          <tr>
            {partners ? null : <th>Task</th>}
            <th>Partner</th>
            <th>Started</th>
            {partners ? <th>Finished</th> : null}
            <th>Paid</th>
            {partners ? <th>Diamonds Paid</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.provider}:${row.offerId || ''}`}>
              {partners ? null : <td>{row.title}</td>}
              <td>{row.provider}</td>
              <td>{shown(row.started)}</td>
              {partners ? <td>{shown(row.finished)}</td> : null}
              <td>{shown(row.paid)}</td>
              {partners ? <td>{shown(row.diamonds)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Where players stop between opening Promotions and being paid. */
export default function MicroTaskFunnel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState(7);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await adminFetch('/api/admin/micro-task-funnel');
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (cancelled) return;
      if (response.ok) setData(body);
      else setError(body?.error || 'The Funnel Could Not Be Read.');
    })().catch(() => { if (!cancelled) setError('The Funnel Could Not Be Read.'); });
    return () => { cancelled = true; };
  }, []);

  const view = data?.windows?.find((row) => row.days === days) || null;
  return (
    <section>
      <h2>Promotions To Payment</h2>
      {error ? <p>{error}</p> : null}
      {!error && !data ? <p>Loading Funnel.</p> : null}
      {view ? (
        <>
          <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }} role="group" aria-label="Funnel Window">
            {data.windows.map((row) => (
              <button key={row.days} type="button" aria-pressed={row.days === days} onClick={() => setDays(row.days)}>
                {row.days} Days
              </button>
            ))}
          </div>
          <ol>
            {view.steps.map((step) => (
              <li key={step.id}>
                <strong>{step.label}: {shown(step.players)}</strong>{step.note ? ` (${step.note})` : ''}
              </li>
            ))}
          </ol>
          <p>
            Screened Out {shown(view.screenedOut)}. Waiting On A Hold {shown(view.held)}. Diamonds Paid {shown(view.diamondsPaid)}. Since {view.since}.
          </p>
          <h3>By Partner</h3>
          <TaskTable rows={view.partners} partners />
          <h3>Most Started Tasks</h3>
          <TaskTable rows={view.topTasks} />
          <h3>Started But Never Paid Anybody ({shown(view.neverPaidCount)})</h3>
          <TaskTable rows={view.neverPaid} />
          <ul>{(data.notes || []).map((note) => <li key={note}>{note}</li>)}</ul>
        </>
      ) : null}
    </section>
  );
}
