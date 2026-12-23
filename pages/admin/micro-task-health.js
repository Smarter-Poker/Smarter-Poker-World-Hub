/**
 * /admin/micro-task-health
 * Operator view of the daily Micro Task catalog sync and Partner Revenue &
 * Consolation P&L Scorecard.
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

function formatUsd(value) {
  const num = Number(value || 0) || 0;
  return `$${num.toFixed(2)}`;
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
      if (!response.ok) throw new Error(body?.error || 'Health Read Failed');
      setData(body);
    } catch (err) {
      setError(err?.message || 'Health Read Failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pnl = data?.pnl || null;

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
              <p>
                Live {data.counts.live}. Featured {data.counts.featured}. Probation {data.counts.probation}. Hidden {data.counts.hidden} (Frame Blocked {data.counts.frameBlocked || 0}). Expired {data.counts.expired}.
              </p>
              {data.lastSync && (
                <p>
                  Last Sync {data.lastSync.status} At {data.lastSync.finished_at || data.lastSync.started_at}.
                  Before Gate {data.lastSync.before_gate}. After Gate {data.lastSync.after_gate}.
                </p>
              )}
            </section>

            {!pnl && <p>Partner P&amp;L Could Not Be Read. The Offer Ledger Did Not Answer.</p>}
            {pnl && (
              <section>
                <h2>Partner Revenue And Consolation P&amp;L Scorecard</h2>
                <p>
                  Gross Partner USD {formatUsd(pnl.totals.grossPartnerUsd)} · Net Partner USD {formatUsd(pnl.totals.netPartnerUsd)} · Completion Diamonds Paid {pnl.totals.completionDiamondsPaid.toLocaleString()} · Out-Of-Pocket Consolation Diamonds {pnl.totals.consolationDiamondsPaid.toLocaleString()} · Reversals {pnl.totals.reversedDiamonds.toLocaleString()} Diamonds (Unrecovered {pnl.totals.unrecoveredDiamonds.toLocaleString()}).
                </p>
                <p>
                  First-Party Player Survey: {pnl.survey.rewardedCount.toLocaleString()} Rewarded ({pnl.survey.completedCount.toLocaleString()} Completed) · {pnl.survey.diamondsPaid.toLocaleString()} Survey Diamonds Paid · {pnl.survey.referralAwardsCount.toLocaleString()} Survey Referrals ({pnl.survey.referralChipsPaid.toLocaleString()} Club Arena Chips Paid At 10 Chips Each).
                </p>
                <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Partner</th>
                        <th>Gross USD</th>
                        <th>Net USD</th>
                        <th>Completion Diamonds</th>
                        <th>Consolation Diamonds</th>
                        <th>Reversed Diamonds</th>
                        <th>Unrecovered Diamonds</th>
                        <th>Credited / Screen-Out / Reversed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pnl.byProvider.map((row) => (
                        <tr key={row.provider}>
                          <td>{row.provider}</td>
                          <td>{formatUsd(row.grossPartnerUsd)}</td>
                          <td>{formatUsd(row.netPartnerUsd)}</td>
                          <td>{row.completionDiamondsPaid.toLocaleString()}</td>
                          <td>{row.consolationDiamondsPaid.toLocaleString()}</td>
                          <td>{row.reversedDiamonds.toLocaleString()}</td>
                          <td>{row.unrecoveredDiamonds.toLocaleString()}</td>
                          <td>{row.creditedCount} / {row.screenoutCount} / {row.reversalCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section>
              <h2>Providers</h2>
              <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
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
              </div>
            </section>
          </>
        )}
      </main>
    </>
  );
}
