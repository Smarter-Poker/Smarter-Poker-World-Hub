import { useEffect, useState } from 'react';
import { adminFetch } from '../../lib/admin/adminClientFetch';
import styles from './MicroTaskAdmin.module.css';

const shown = (value) => (value === null || value === undefined ? 'Not Tracked' : Number(value).toLocaleString());

function OfferFunnelTable({ windows, days }) {
  const view = Array.isArray(windows) ? windows.find((row) => row.days === days) : null;
  if (!view) return <p>Per-Offer Funnel Could Not Be Read.</p>;
  if (!view.offers.length) return <p>No Offer Views, Clicks, Starts Or Credits In This Window.</p>;
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Each Offer Funnel">
      <table>
        <thead>
          <tr>
            <th scope="col">Task</th>
            <th scope="col">Partner</th>
            <th scope="col">Viewed</th>
            <th scope="col">Clicked</th>
            <th scope="col">Started</th>
            <th scope="col">Credited</th>
          </tr>
        </thead>
        <tbody>
          {view.offers.map((row) => (
            <tr key={`${row.provider}:${row.offerId}`}>
              <td>{row.title}</td>
              <td>{row.provider}</td>
              <td>{shown(row.viewed)}</td>
              <td>{shown(row.clicked)}</td>
              <td>{shown(row.started)}</td>
              <td>{shown(row.credited)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskTable({ rows, label, partners = false }) {
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            {partners ? null : <th scope="col">Task</th>}
            <th scope="col">Partner</th>
            <th scope="col">Started</th>
            {partners ? <th scope="col">Finished</th> : null}
            <th scope="col">Paid</th>
            {partners ? <th scope="col">Diamonds Paid</th> : null}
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

const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const day = (iso) => dayFormat.format(new Date(`${iso}T00:00:00Z`));

function Count({ value }) {
  return <td className={value === null ? styles.notTracked : styles.count}>{shown(value)}</td>;
}

/** The old Micro Tasks page against the new one, over the same number of whole days. */
export function PageComparison({ comparison, notes = [] }) {
  if (!comparison) {
    return (
      <section className={styles.section}>
        <h2>Old Page Against New Page</h2>
        <p role="alert">The Comparison Could Not Be Read.</p>
      </section>
    );
  }
  const { baseline } = comparison;
  return (
    <section className={styles.section}>
      <h2>Old Page Against New Page</h2>
      <p className={styles.note}>The New Page Went Live December 25, 2026, 5:47 PM Chicago.</p>
      {comparison.days < 1 ? (
        <p>Not Enough Data Yet. The First Full Day To Compare Is December 26.</p>
      ) : (
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="Old Page Against New Page">
        <table>
          <caption className={styles.note} style={{ textAlign: 'left', paddingBottom: 8 }}>
            {comparison.days} Full {comparison.days === 1 ? 'Day' : 'Days'} On Each Side
          </caption>
          <thead>
            <tr>
              <th scope="col">Players Who</th>
              <th scope="col">Old Page<span className={styles.small}>{day(comparison.before.from)} To {day(comparison.before.to)}</span></th>
              <th scope="col">New Page<span className={styles.small}>{day(comparison.after.from)} To {day(comparison.after.to)}</span></th>
            </tr>
          </thead>
          {comparison.groups.map((group) => (
            <tbody key={group.id}>
              <tr className={styles.group}><th scope="rowgroup" colSpan={3}>{group.label}</th></tr>
              {group.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <span className={styles.step}>{row.label}</span>
                    {row.note ? <span className={styles.small}>{row.note}</span> : null}
                    {row.compare ? <span className={styles.small}>{row.compare}</span> : null}
                  </td>
                  <Count value={row.before} />
                  <Count value={row.after} />
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        </div>
      )}
      <p>
        Recorded On The Day Of The Change, For The {baseline.days} Days To December 25: {baseline.openedPromotions} Opened Promotions, {baseline.started} Started A Task, {baseline.paid} Were Paid, {baseline.paidBySurvey} Of Them By Our Own Survey.
      </p>
      <ul className={styles.notes}>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
    </section>
  );
}

/** Where players stop between opening Promotions and being paid. */
export default function MicroTaskFunnel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState(7);
  const [tries, setTry] = useState(0);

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
  }, [tries]);

  if (error || !data) {
    return (
      <section className={styles.section}>
        <h2>Promotions To Payment</h2>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <div className={styles.keys}><button type="button" onClick={() => { setError(''); setTry((n) => n + 1); }}>Try Again</button></div>
          </>
        ) : <p role="status">Loading The Counts.</p>}
      </section>
    );
  }
  const view = data.windows.find((row) => row.days === days) || null;
  return (
    <>
    <PageComparison comparison={data.comparison} notes={data.comparisonNotes} />
    <section className={styles.section}>
      <h2>Promotions To Payment</h2>
      {view ? (
        <>
          <div className={styles.keys} role="group" aria-label="Funnel Window">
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
          <TaskTable rows={view.partners} label="By Partner" partners />
          <h3>Most Started Tasks</h3>
          <TaskTable rows={view.topTasks} label="Most Started Tasks" />
          <h3>Each Offer: View, Click, Start, Credit</h3>
          <OfferFunnelTable windows={data.offerWindows} days={days} />
          <h3>Started But Never Paid Anybody ({shown(view.neverPaidCount)})</h3>
          <TaskTable rows={view.neverPaid} label="Started But Never Paid Anybody" />
          <ul className={styles.notes}>{(data.notes || []).map((note) => <li key={note}>{note}</li>)}</ul>
        </>
      ) : null}
    </section>
    </>
  );
}
