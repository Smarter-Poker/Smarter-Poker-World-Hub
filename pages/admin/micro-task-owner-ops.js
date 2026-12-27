/**
 * /admin/micro-task-owner-ops
 * Owner operations: partner kill switch, weekly payout match, Monday summary,
 * and PIQ Training Inc books exports.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import adminStyles from '../../src/components/admin/MicroTaskAdmin.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';

async function readJson(path) {
  const result = await adminFetch(path);
  const response = typeof result?.json === 'function' ? result : result?.response;
  if (result?.redirected || result?.tokenMissing || !response) return { skipped: true };
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error || 'Read Failed');
  return { body };
}

export default function MicroTaskOwnerOpsPage() {
  const [kills, setKills] = useState(null);
  const [match, setMatch] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [weekStart, setWeekStart] = useState('');
  const [killForm, setKillForm] = useState({ provider: 'offerwallgg', killed: true, reason: '' });
  const [reportForm, setReportForm] = useState({
    provider: 'offerwallgg', weekStart: '', reportedRevenueUsd: '', reportedDiamonds: '', reportedReversalsUsd: '', notes: '',
  });
  const [books, setBooks] = useState({ period: 'month', month: '', year: '', provider: '' });

  const load = useCallback(async () => {
    setError('');
    try {
      const weekQuery = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : '';
      const [killRead, matchRead, summaryRead] = await Promise.all([
        readJson('/api/admin/micro-task-kill-switch'),
        readJson(`/api/admin/micro-task-weekly-match${weekQuery}`),
        readJson(`/api/admin/micro-task-weekly-summary${weekQuery}`),
      ]);
      if (killRead.skipped || matchRead.skipped || summaryRead.skipped) return;
      setKills(killRead.body);
      setMatch(matchRead.body);
      setSummary(summaryRead.body);
      if (!weekStart && matchRead.body?.weekStart) setWeekStart(matchRead.body.weekStart);
    } catch (err) {
      setError(err?.message || 'Owner Operations Read Failed');
    }
  }, [weekStart]);

  useEffect(() => { load(); }, [load]);

  const saveKill = useCallback(async () => {
    setMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-kill-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(killForm),
      });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Kill Switch Save Failed');
      setMessage(killForm.killed ? 'Partner Hidden.' : 'Partner Restored.');
      await load();
    } catch (err) {
      setMessage(err?.message || 'Kill Switch Save Failed');
    }
  }, [killForm, load]);

  const saveReport = useCallback(async () => {
    setMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-weekly-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...reportForm, weekStart: reportForm.weekStart || weekStart }),
      });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Weekly Report Save Failed');
      setMessage('Weekly Report Saved.');
      await load();
    } catch (err) {
      setMessage(err?.message || 'Weekly Report Save Failed');
    }
  }, [reportForm, weekStart, load]);

  const downloadBooks = useCallback(async () => {
    setMessage('');
    try {
      const params = new URLSearchParams({ period: books.period });
      if (books.period === 'year') params.set('year', books.year);
      else params.set('month', books.month);
      if (books.provider) params.set('provider', books.provider);
      const result = await adminFetch(`/api/admin/micro-task-books-export?${params.toString()}`);
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.error || 'Books Export Failed');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'piq-training-inc-micro-tasks.csv';
      link.click();
      URL.revokeObjectURL(url);
      setMessage('Books Export Downloaded.');
    } catch (err) {
      setMessage(err?.message || 'Books Export Failed');
    }
  }, [books]);

  return (
    <>
      <Head><title>Micro Task Owner Operations</title></Head>
      <main className={consoleStyles.surface}>
        <h1>Micro Task Owner Operations</h1>
        <p>PIQ Training Inc. Kill Switch Hides A Partner Without Changing History Or Pending Credits. Monthly Reconciliation Stays On Its Own Page.</p>
        <p>
          <a href="/admin/micro-task-health">Micro Task Health</a>
          {' · '}
          <a href="/admin/micro-task-revenue">Owner Revenue</a>
          {' · '}
          <a href="/admin/micro-task-reconciliation">Monthly Reconciliation</a>
        </p>
        {error && <p role="alert">{error}</p>}
        {message && <p>{message}</p>}

        <section>
          <h2>Partner Kill Switch</h2>
          <p>A Killed Partner Disappears From Earn Diamonds At Once. The Player Survey Cannot Be Killed.</p>
          <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
            <table>
              <thead>
                <tr>
                  <th>Partner</th>
                  <th>Killed</th>
                  <th>Reason</th>
                  <th>Killed At</th>
                </tr>
              </thead>
              <tbody>
                {(kills?.partners || []).map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.killed ? 'Yes' : 'No'}</td>
                    <td>{row.reason}</td>
                    <td>{row.killedAt || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label>
            Partner
            <input value={killForm.provider} onChange={(event) => setKillForm({ ...killForm, provider: event.target.value })} />
          </label>
          <label>
            Kill
            <input type="checkbox" checked={killForm.killed} onChange={(event) => setKillForm({ ...killForm, killed: event.target.checked })} />
          </label>
          <label>
            Reason
            <input value={killForm.reason} onChange={(event) => setKillForm({ ...killForm, reason: event.target.value })} />
          </label>
          <button type="button" className={adminStyles.button} onClick={saveKill}>Save Kill Switch</button>
        </section>

        <section>
          <h2>Weekly Payout Match</h2>
          <label>
            Week Start Monday YYYY-MM-DD
            <input value={weekStart} onChange={(event) => setWeekStart(event.target.value)} />
          </label>
          <button type="button" className={adminStyles.button} onClick={load}>Refresh</button>
          {match && (
            <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
              <table>
                <thead>
                  <tr>
                    <th>Partner</th>
                    <th>Ledger USD</th>
                    <th>Reported USD</th>
                    <th>Source</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(match.byProvider || []).map((row) => (
                    <tr key={row.provider}>
                      <td>{row.name}</td>
                      <td>{row.revenueUsd}</td>
                      <td>{row.reportedRevenueUsd ?? ''}</td>
                      <td>{row.source}</td>
                      <td>{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <label>
            Partner
            <input value={reportForm.provider} onChange={(event) => setReportForm({ ...reportForm, provider: event.target.value })} />
          </label>
          <label>
            Reported Revenue USD
            <input value={reportForm.reportedRevenueUsd} onChange={(event) => setReportForm({ ...reportForm, reportedRevenueUsd: event.target.value })} />
          </label>
          <button type="button" className={adminStyles.button} onClick={saveReport}>Save Weekly Report</button>
        </section>

        <section>
          <h2>Monday Owner Summary</h2>
          {summary?.summary && (
            <>
              <p>Week {summary.summary.weekStart}. Revenue ${Number(summary.summary.revenueUsd || 0).toFixed(2)}. Diamonds Paid {summary.summary.diamondsPaid}. Held {summary.summary.diamondsHeld}.</p>
              <p>Email Stored: {summary.stored?.email_ok === true ? 'Sent' : (summary.stored?.email_error || 'Not Sent Yet')}.</p>
              <h3>Top Offers</h3>
              <ul>
                {(summary.summary.topOffers || []).map((row) => (
                  <li key={`${row.provider}:${row.offerId}`}>{row.provider} {row.title} ${Number(row.netUsd || 0).toFixed(2)}</li>
                ))}
              </ul>
              <h3>Pulled Offers</h3>
              <ul>
                {(summary.summary.pulledOffers || []).map((row) => (
                  <li key={row.id}>{row.provider} {row.title} {row.status}</li>
                ))}
              </ul>
              <h3>Partner Problems</h3>
              <ul>
                {(summary.summary.partnerProblems || []).map((row) => (
                  <li key={`${row.provider}:${row.kind}`}>{row.detail}</li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section>
          <h2>Tax And Books Export</h2>
          <p>CSV For PIQ Training Inc, C Corporation. Per Partner, By Month Or Year.</p>
          <label>
            Period
            <select value={books.period} onChange={(event) => setBooks({ ...books, period: event.target.value })}>
              <option value="month">Month</option>
              <option value="year">Year</option>
            </select>
          </label>
          {books.period === 'month' ? (
            <label>
              Month YYYY-MM
              <input value={books.month} onChange={(event) => setBooks({ ...books, month: event.target.value })} />
            </label>
          ) : (
            <label>
              Year YYYY
              <input value={books.year} onChange={(event) => setBooks({ ...books, year: event.target.value })} />
            </label>
          )}
          <label>
            Partner Or Blank For All
            <input value={books.provider} onChange={(event) => setBooks({ ...books, provider: event.target.value })} />
          </label>
          <button type="button" className={adminStyles.button} onClick={downloadBooks}>Download CSV</button>
        </section>
      </main>
    </>
  );
}
