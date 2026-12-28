/**
 * /admin/micro-task-revenue
 * Owner revenue dashboard: per partner and per offer, from the live ledger.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import adminStyles from '../../src/components/admin/MicroTaskAdmin.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';

const usd = (value) => (value === null || value === undefined ? 'Unknown' : `$${Number(value).toFixed(2)}`);

export default function MicroTaskRevenuePage() {
  const [month, setMonth] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = month ? `?month=${encodeURIComponent(month)}` : '';
      const result = await adminFetch(`/api/admin/micro-task-revenue${query}`);
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || 'Revenue Read Failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Revenue Read Failed');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head><title>Micro Task Owner Revenue</title></Head>
      <main className={consoleStyles.surface}>
        <h1>Micro Task Owner Revenue</h1>
        <p>Read From The Payment Ledger. 100 Diamonds Cost $1.00. Updated Whenever This Page Is Opened, And Checked On The Daily Sync.</p>
        <p>
          <a href="/admin/micro-task-health">Micro Task Health</a>
          {' · '}
          <a href="/admin/micro-task-postback-health">Postback Health</a>
          {' · '}
          <a href="/admin/micro-task-reconciliation">Monthly Reconciliation</a>
          {' · '}
          <a href="/admin/micro-task-owner-ops">Owner Operations</a>
        </p>
        <label>
          Month YYYY-MM, Or Blank For All Time
          <input value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <button type="button" className={adminStyles.button} onClick={load}>Refresh</button>
        {loading && <p>Loading Revenue.</p>}
        {error && <p role="alert">{error}</p>}
        {data && (
          <>
            <section>
              <h2>All Partners</h2>
              <p>Read At {data.readAt}. Window {data.window === 'month' ? data.month : 'All Time'}.</p>
              <p>
                Revenue {usd(data.totals?.netUsd)}. Diamonds Paid Out {data.totals?.diamondsPaidOut ?? 0}.
                Held {data.totals?.diamondsHeld ?? 0}. Reversals {data.totals?.reversals ?? 0}.
                Margin {usd(data.totals?.marginUsd)}. Profit Per Active Player {usd(data.totals?.profitPerActivePlayerUsd)}.
              </p>
            </section>
            <section>
              <h2>By Partner</h2>
              <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Partner</th>
                      <th>Revenue USD</th>
                      <th>Diamonds Paid Out</th>
                      <th>Held</th>
                      <th>Reversals</th>
                      <th>Margin USD</th>
                      <th>Active Players</th>
                      <th>Profit Per Active Player</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.byProvider || []).map((row) => (
                      <tr key={row.provider}>
                        <td>{row.name}</td>
                        <td>{usd(row.netUsd)}</td>
                        <td>{row.diamondsPaidOut}</td>
                        <td>{row.diamondsHeld}</td>
                        <td>{row.reversals}</td>
                        <td>{usd(row.marginUsd)}</td>
                        <td>{row.activePlayers}</td>
                        <td>{usd(row.profitPerActivePlayerUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section>
              <h2>By Offer</h2>
              {(data.byOffer || []).length === 0 ? <p>No Offer Payments In This Window.</p> : (
                <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Partner</th>
                        <th>Offer</th>
                        <th>Revenue USD</th>
                        <th>Diamonds Paid Out</th>
                        <th>Held</th>
                        <th>Reversals</th>
                        <th>Margin USD</th>
                        <th>Active Players</th>
                        <th>Profit Per Active Player</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.byOffer || []).map((row) => (
                        <tr key={`${row.provider}:${row.offerId}`}>
                          <td>{row.provider}</td>
                          <td>{row.title}</td>
                          <td>{usd(row.netUsd)}</td>
                          <td>{row.diamondsPaidOut}</td>
                          <td>{row.diamondsHeld}</td>
                          <td>{row.reversals}</td>
                          <td>{usd(row.marginUsd)}</td>
                          <td>{row.activePlayers}</td>
                          <td>{usd(row.profitPerActivePlayerUsd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
