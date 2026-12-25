/**
 * /admin/micro-task-health
 * Operator view of the daily Micro Task catalog sync and Partner Revenue &
 * Consolation P&L Scorecard.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import MicroTaskFunnel from '../../src/components/admin/MicroTaskFunnel';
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
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [copiedClaimId, setCopiedClaimId] = useState('');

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

  const triggerSyncNow = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-sync', { method: 'POST' });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Catalog Sync Failed');
      setSyncMessage(
        `Catalog Synced: ${body.afterGate ?? 0} Live Offers After Gate (${body.beforeGate ?? 0} Raw, ${body.expired ?? 0} Expired).`,
      );
      await load();
    } catch (err) {
      setSyncMessage(err?.message || 'Catalog Sync Failed');
    } finally {
      setSyncing(false);
    }
  }, [load, syncing]);

  const [actionMessage, setActionMessage] = useState('');
  const [canary, setCanary] = useState(null);

  const resolveClaim = useCallback(async (claim, action) => {
    setActionMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-claim-resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: claim.user_id,
          provider: claim.provider,
          offerId: claim.offer_id,
          action,
        }),
      });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Claim Action Failed');
      setActionMessage(action === 'consolation'
        ? `Consolation Credited: ${Number(body.diamonds || 0).toLocaleString()} Diamonds.`
        : 'Claim Marked Resolved.');
      await load();
    } catch (err) {
      setActionMessage(err?.message || 'Claim Action Failed');
    }
  }, [load]);

  const runCanary = useCallback(async () => {
    setActionMessage('');
    try {
      const result = await adminFetch('/api/admin/micro-task-canary', { method: 'POST' });
      const response = typeof result?.json === 'function' ? result : result?.response;
      if (result?.redirected || result?.tokenMissing || !response) return;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Canary Failed');
      setCanary(body);
    } catch (err) {
      setActionMessage(err?.message || 'Canary Failed');
    }
  }, []);

  const copyTicketSummary = useCallback(async (claim) => {
    const summary = [
      'Missing Diamonds Claim',
      `User: ${claim.user_id || 'unknown'}`,
      `Provider: ${claim.provider || 'unknown'}`,
      `Offer ID: ${claim.offer_id || 'unknown'}`,
      `Title: ${claim.title || 'Micro Task'}`,
      `Diamonds: ${Number(claim.diamonds || 0).toLocaleString()}`,
      `Submitted At: ${claim.created_at || ''}`,
    ].join(' | ');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
      }
      setCopiedClaimId(String(claim.id || `${claim.user_id}:${claim.offer_id}`));
    } catch {
      setCopiedClaimId('');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pnl = data?.pnl || null;
  const anomalies = Array.isArray(data?.anomalies) ? data.anomalies : [];
  // The daily sync stores its canary; pressing the button shows a fresh one.
  const dailyRows = (data?.lastSync?.provider_counts || []).map((row) => row.canary).filter(Boolean);
  const canaryShown = canary || (dailyRows.length ? {
    ok: dailyRows.every((row) => row.ok), failed: dailyRows.filter((row) => !row.ok).map((row) => row.id), results: dailyRows,
  } : null);
  const missingClaims = Array.isArray(data?.missingClaims) ? data.missingClaims : [];

  return (
    <>
      <Head>
        <title>Micro Task Health</title>
      </Head>
      <main className={consoleStyles.page}>
        <h1>Micro Task Health</h1>
        <p>Daily Catalog Sync At 4:00 AM America/Chicago. Currency Label Is Diamonds.</p>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' }}>
          <button type="button" disabled={syncing} onClick={triggerSyncNow}>
            {syncing ? 'Syncing Catalog...' : 'Sync Catalog Now'}
          </button>
          {syncMessage ? <span>{syncMessage}</span> : null}
          <button type="button" onClick={runCanary}>Run Postback Canary</button>
          {actionMessage ? <span>{actionMessage}</span> : null}
        </div>
        <MicroTaskFunnel />
        {canaryShown ? (
          <section>
            <h2>Postback Canary ({canaryShown.ok ? 'All Partners Pass' : `Failing: ${(canaryShown.failed || []).join(', ')}`})</h2>
            <ul>
              {(canaryShown.results || []).map((row) => (
                <li key={row.id}>{`${row.id}: Unsigned ${row.refusal ? 'Refused' : 'Accepted'}, Tampered ${row.tampered ? 'Refused' : 'Accepted'}, Signed ${row.signed ? 'Accepted' : 'Refused'}, Live Route ${row.liveStatus}${row.error ? ` (${row.error})` : ''}`}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {loading && <p>Loading Health.</p>}
        {error && <p>{error}</p>}
        {data && (
          <>
            {anomalies.length > 0 && (
              <section>
                <h2>Partner Anomaly Warnings</h2>
                <ul>
                  {anomalies.map((item, idx) => (
                    <li key={`${item.provider}-${item.code}-${idx}`} style={{ color: '#EF4444' }}>
                      <strong>{item.provider}</strong> ({item.code}): {item.detail}
                    </li>
                  ))}
                </ul>
              </section>
            )}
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
                      <th>Anomalies / Warnings</th>
                      <th>Last Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.providers.map((provider) => {
                      const warnings = Array.isArray(provider.anomalies) ? provider.anomalies : [];
                      return (
                        <tr key={provider.id}>
                          <td>{provider.name}</td>
                          <td>{provider.enabled ? 'Yes' : 'No'}</td>
                          <td style={{ color: statusTone(provider.health) }}>{provider.health}</td>
                          <td>{provider.lastRawCount}</td>
                          <td>{provider.lastGatedCount}</td>
                          <td>{provider.lastSyncAt || 'Never'}</td>
                          <td style={{ color: warnings.length ? '#EF4444' : '#10B981' }}>
                            {warnings.length ? warnings.map((w) => w.detail).join('; ') : 'None'}
                          </td>
                          <td>{provider.lastError || ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2>
                Partner EPM And Conversion Leaderboard
                {data.marginGuardrail?.flagged ? ` (Consolation Ratio ${(data.marginGuardrail.ratio * 100).toFixed(1)}% Is Over 20%)` : ''}
              </h2>
              {(data.leaderboard || []).length === 0 ? (
                <p>No Partner Activity Yet.</p>
              ) : (
                <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Partner</th>
                        <th>EPM (Diamonds Per 1,000 Starts)</th>
                        <th>Conversion</th>
                        <th>Starts</th>
                        <th>Consolation Ratio</th>
                        <th>Margin Guardrail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.leaderboard.map((row) => (
                        <tr key={row.provider}>
                          <td>{row.provider}</td>
                          <td>{row.epm.toLocaleString()}</td>
                          <td>{row.conversion}%</td>
                          <td>{row.starts.toLocaleString()}</td>
                          <td>{(row.consolationRatio * 100).toFixed(1)}%</td>
                          <td style={{ color: row.marginFlagged ? '#EF4444' : '#10B981' }}>{row.marginFlagged ? 'Over 20%' : 'Within 20%'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section>
              <h2>Missing Diamonds Claims Queue ({missingClaims.length})</h2>
              {missingClaims.length === 0 ? (
                <p>No Missing Diamonds Claims Pending.</p>
              ) : (
                <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Submitted At</th>
                        <th>User ID</th>
                        <th>Provider</th>
                        <th>Offer ID</th>
                        <th>Title</th>
                        <th>Diamonds</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {missingClaims.map((claim, idx) => {
                        const rowKey = String(claim.id || `${claim.user_id}:${claim.offer_id}:${idx}`);
                        const isCopied = copiedClaimId === String(claim.id || `${claim.user_id}:${claim.offer_id}`);
                        return (
                          <tr key={rowKey}>
                            <td>{claim.created_at || ''}</td>
                            <td>{claim.user_id || ''}</td>
                            <td>{claim.provider || ''}</td>
                            <td>{claim.offer_id || ''}</td>
                            <td>{claim.title || ''}</td>
                            <td>{Number(claim.diamonds || 0).toLocaleString()}</td>
                            <td>
                              <button type="button" onClick={() => copyTicketSummary(claim)}>
                                {isCopied ? 'Copied' : 'Copy Ticket Summary'}
                              </button>
                              <button type="button" onClick={() => resolveClaim(claim, 'consolation')}>Pay 50% Consolation</button>
                              <button type="button" onClick={() => resolveClaim(claim, 'resolve')}>Mark Resolved</button>
                            </td>
                          </tr>
                        );
                      })}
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
