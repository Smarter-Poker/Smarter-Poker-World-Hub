/**
 * /hub/admin/home-game-operations: staff view of Home Games.
 *
 * The figures were built on 2026-12-17 but could only be reached through a
 * button on the Poker Near Me Search Gaps report, so support had no page to
 * open. This is that page. It calls the same admin route with the session's
 * Bearer token (/api/admin/pnm-search-gaps?home=1, admin check and second
 * factor on the server). Figures are counts only. The one exception is Safety
 * And Age Review, which names the player staff must act on; no street location
 * appears anywhere.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import consoleStyles from '../../../src/components/admin/OperatorAdminSurface.module.css';
import { buildAdminMfaHref, decodeJwtSub, resolveFreshAccessToken, readLocalAccessToken } from '../../../src/lib/admin/adminClientFetch';
import { FEATURE_SWITCHES } from '../../../src/lib/home-games/featureSwitches.mjs';
import { SAFETY_KINDS } from '../../../src/lib/home-games/safety.mjs';
import { incompleteReport, OPERATIONS_SECTIONS, DELIVERY_SECTIONS, JOURNEY_FIGURES, allAttentionCount, diagnosticRows, figureText, journeyRate } from '../../../src/lib/home-games/operationsReport.mjs';

const C = {
  bg: '#000000',
  panelSoft: 'rgba(255, 255, 255, 0.05)',
  border: 'rgba(255, 255, 255, 0.1)',
  text: '#E4E6EB',
  dim: 'rgba(255, 255, 255, 0.6)',
  cyan: '#00D4FF',
  red: '#ef4444',
};

const reviewButton = (edge) => ({ minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 16px', borderRadius: 8, border: `1px solid ${edge}`, background: C.panelSoft, color: C.text, cursor: 'pointer' });

const fmtTime = (iso) => {
  try {
    return new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch (_e) {
    return '-';
  }
};

const REFRESH_FAILED = 'Could Not Refresh. The Figures Below Are From The Time Shown.';

export default function HomeGameOperationsAdmin() {
  const [state, setState] = useState({ status: 0, loading: true, report: null, at: null, actionError: null });

  // Whose session loaded the report on screen.
  const viewer = useRef(null);

  const load = useCallback(async (post = null) => {
    let token = await resolveFreshAccessToken(false);
    if (!token) { setState({ status: 401, loading: false, report: null, at: null, actionError: null }); return; }
    setState((prev) => ({ ...prev, loading: true, actionError: null }));
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;
    try {
      const exec = (token) => fetch('/api/admin/pnm-search-gaps?home=1', {
        ...(post ? { method: 'POST', body: JSON.stringify(post) } : {}),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        credentials: 'include',
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      let response = await exec(token);
      if (response.status === 401) {
        const refreshed = await resolveFreshAccessToken(true);
        if (refreshed && refreshed !== token) {
          token = refreshed;
          response = await exec(token);
        }
      }
      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        if (post && response.status === 403 && errJson?.requiresMfa) {
          setState((prev) => ({
            ...prev,
            loading: false,
            actionError: {
              text: errJson.error || 'Second-Factor Verification Required For Operator Actions.',
              href: buildAdminMfaHref(Boolean(errJson.requiresEnrollment), '/hub/admin/home-game-operations'),
              label: errJson.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
            },
          }));
          return;
        }
        if (post) {
          setState((prev) => ({
            ...prev,
            loading: false,
            actionError: { text: errJson.error || `Action Failed (HTTP ${response.status})` },
          }));
          return;
        }
        // A server fault keeps the last report, dated, with the failure said
        // beside it. A refusal takes the report away.
        setState((prev) => prev.report && response.status >= 500
          ? { ...prev, loading: false, actionError: { text: REFRESH_FAILED } }
          : { status: response.status, loading: false, report: null, at: null, actionError: null });
        return;
      }
      const data = await response.json();
      // Only wipe the loaded report when the token actually changed AND the
      // user signed out or switched accounts (comparing JWT sub so routine
      // token refresh for the same admin never blanks the report).
      const tokenChanged = token !== readLocalAccessToken();
      const currentLocal = tokenChanged ? readLocalAccessToken() : token;
      const reqSub = decodeJwtSub(token);
      const localSub = currentLocal ? decodeJwtSub(currentLocal) : null;
      if (tokenChanged && (!currentLocal || (reqSub && localSub && reqSub !== localSub))) {
        setState({ status: 401, loading: false, report: null, at: null, actionError: null });
        return;
      }
      viewer.current = reqSub;
      setState({ status: 200, loading: false, report: data.home || {}, at: new Date().toISOString(), actionError: null });
    } catch (_e) {
      setState((prev) => prev.report
        ? { ...prev, loading: false, actionError: { text: post ? 'Request Failed Or Timed Out. Try Again.' : REFRESH_FAILED } }
        : { status: 0, loading: false, report: null, at: null, actionError: null });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const hide = (event) => {
      if (event.key && event.key !== 'smarter-poker-auth') return;
      // Another tab refreshing the same admin's token writes this key about
      // once an hour, and blanked the report each time. Only a sign-out or a
      // different account clears it.
      const token = readLocalAccessToken();
      const sub = token ? decodeJwtSub(token) : null;
      if (sub && sub === viewer.current) return;
      setState({ status: 401, loading: false, report: null, at: null, actionError: null });
    };
    window.addEventListener('storage', hide);
    return () => window.removeEventListener('storage', hide);
  }, []);

  function resolveCase(id) {
    if (!window.confirm('Mark This Report Resolved After Follow-Up?')) return;
    load({ resolve: id });
  }

  function resolveListingReport(id) {
    if (!window.confirm('Mark This Listing Report Resolved After Review?')) return;
    load({ resolveReport: id });
  }

  function finishSafety(item) {
    if (!window.confirm('Mark This Safety Report Handled? Do This After You Have Followed Up With The Player.')) return;
    load({ review: { safety: item.id } });
  }
  function reviewAge(item, outcome) {
    const question = outcome === 'cleared'
      ? `Clear ${item.player.name}? They Can Join Home Games Again Right Away.`
      : `Confirm ${item.player.name} Is Underage? This Account Will Be Refused By Every Home Game.`;
    if (window.confirm(question)) load({ review: { ageFlag: item.id, outcome } });
  }

  function mergeDuplicateGroup() {
    const sourceGroupId = window.prompt('Duplicate Source Group UUID To Archive And Merge From:');
    if (!sourceGroupId) return;
    const targetGroupId = window.prompt('Authoritative Target Group UUID To Keep:');
    if (!targetGroupId || targetGroupId.trim() === sourceGroupId.trim()) return;
    const reason = window.prompt('Audit Reason For Merging These Duplicate Groups (5+ Characters):');
    if (!reason || reason.trim().length < 5) return;
    load({ mergeDuplicate: { sourceGroupId: sourceGroupId.trim(), targetGroupId: targetGroupId.trim(), reason: reason.trim() } });
  }

  // Pause or resume one Home Games feature (hg_feature_switches). A pause
  // needs a reason, which the database records with the admin's id.
  function setSwitch(key, enabled) {
    const label = FEATURE_SWITCHES[key];
    let reason = null;
    if (!enabled) {
      reason = window.prompt(`Why Pause ${label}? Players Will Not See It Until It Is Resumed.`);
      if (!reason || reason.trim().length < 3) return;
    } else if (!window.confirm(`Resume ${label}?`)) return;
    load({ switch: { key, enabled, reason } });
  }

  const { report } = state;
  const review = Array.isArray(report?.review?.safety) && Array.isArray(report?.review?.ageFlags) ? report.review : null;
  const inventory = review?.inventory;
  const incomplete = !inventory || inventory.partial || state.actionError || incompleteReport(report);
  const attention = report ? allAttentionCount(report) + (review ? review.safety.length + review.ageFlags.length : 0) : 0;
  let body;
  if (state.loading && !report) {
    body = <p className={consoleStyles.state} role="status" style={{ color: C.dim }}>Loading Home Game Operations...</p>;
  } else if (state.status === 401) {
    body = <p className={consoleStyles.state} role="status" style={{ color: C.dim }}>This Report Requires An Admin Session. Sign In And Reload.</p>;
  } else if (state.status === 403) {
    body = <p className={consoleStyles.state} role="alert" style={{ color: C.red }}>Forbidden - Admin Only.</p>;
  } else if (!report) {
    body = (
      <div role="alert" style={{ color: C.red }}>
        <p className={consoleStyles.state}>Report Unavailable.</p>
        <button type="button" onClick={() => load()} style={{ minHeight: 44, padding: '0 16px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft, color: C.text, cursor: 'pointer' }}>Try Again</button>
      </div>
    );
  } else {
    body = (
      <>
        {state.actionError && (
          <div role="alert" style={{ margin: '12px 0', padding: '12px 14px', border: `1px solid ${C.red}`, borderRadius: 8, color: C.red, fontSize: 14 }}>
            <span>{state.actionError.text}</span>
            {state.actionError.href && (
              <a href={state.actionError.href} style={{ marginLeft: 12, color: C.text, textDecoration: 'underline', fontWeight: 700 }}>
                {state.actionError.label || 'Verify 2FA'}
              </a>
            )}
          </div>
        )}
        <p role="status" style={{ fontSize: 14, margin: '12px 0', color: incomplete || attention > 0 ? C.red : C.dim }}>
          {attention > 0 ? `${attention} Failure Or Support Items Need Review` : incomplete ? 'Review Incomplete' : 'No Failures Or Open Support Items'}
          {incomplete && ' · Refresh To Confirm All Reports'}
          {state.at ? ` · Updated ${fmtTime(state.at)} Central` : ''}
        </p>
        <section aria-label="Public Game Readiness" style={{margin:'20px 0'}}>
          <h2 style={{fontSize:16,fontWeight:700}}>Public Game Readiness</h2>
          {!inventory ? <p role="alert">Schedule Review Unavailable</p> : <>
            <p>Active Public Groups · {inventory.groups} · Future Games · {inventory.upcoming}</p>
            {inventory.partial && <p role="alert">Partial Results · Up To 50 Groups, 500 Games And 500 Staff Records</p>}
            {Object.entries({empty:'Groups Without Future Games',missing:'Incomplete Room Defaults',
              owners:'Owners To Verify',coverage:'Game Hosts To Verify',capacity:'Capacity Or RSVP Counts To Review',
              invalid:'Unverified Start Times',duplicate:'Repeated Dates In A Group'}).map(([key,label])=>
              <p key={key} style={{color:inventory[key]>0?C.red:C.dim}}>{label} · {figureText(inventory,key)}</p>)}
            <p>Counts Include Active Public Groups Even When Discovery Is Paused. Check Host Approval Before Publishing.</p>
          </>}
        </section>
        <section aria-label="Safety And Age Review" style={{ margin: '20px 0' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Safety And Age Review</h2>
          {!review && <p role="alert" style={{ color: C.red, fontSize: 14 }}>Safety Reports And Age Flags Are Unavailable. Refresh Before Assuming There Are None.</p>}
          {review && !review.safety.length && !review.ageFlags.length && <p style={{ color: C.dim, fontSize: 14 }}>Nothing Is Waiting.</p>}
          {review?.safety.map((r) => (
            <article key={r.id} aria-label={'Safety Report From ' + r.player.name} style={{ padding: 12, margin: '8px 0', borderRadius: 8, border: `1px solid ${C.red}`, background: C.panelSoft, overflowWrap: 'anywhere' }}>
              <strong>{SAFETY_KINDS[r.kind] || 'Safety Report'} · {r.player.name}</strong>
              <p style={{ fontSize: 13, color: C.dim, margin: '4px 0' }}>{[r.game, r.group].filter(Boolean).join(' · ')} · {fmtTime(r.created_at)} Central</p>
              {r.note && <p style={{ margin: '8px 0' }}>{r.note}</p>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {r.player.username && <Link href={'/hub/user/' + encodeURIComponent(r.player.username)} style={reviewButton(C.border)}>Open Profile</Link>}
                <button type="button" disabled={state.loading} onClick={() => finishSafety(r)} style={reviewButton(C.cyan)}>Mark Handled</button>
              </div>
            </article>
          ))}
          {review?.ageFlags.map((r) => (
            <article key={r.id} aria-label={'Age Review For ' + r.player.name} style={{ padding: 12, margin: '8px 0', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft, overflowWrap: 'anywhere' }}>
              <strong>Possible Underage Player · {r.player.name}</strong>
              <p style={{ fontSize: 13, color: C.dim, margin: '4px 0' }}>{r.group ? r.group + ' · ' : ''}{fmtTime(r.created_at)} Central · Held Out Of New Home Games Until You Answer</p>
              {r.note && <p style={{ margin: '8px 0' }}>{r.note}</p>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {r.player.username && <Link href={'/hub/user/' + encodeURIComponent(r.player.username)} style={reviewButton(C.border)}>Open Profile</Link>}
                <button type="button" disabled={state.loading} onClick={() => reviewAge(r, 'cleared')} style={reviewButton(C.cyan)}>Clear Player</button>
                <button type="button" disabled={state.loading} onClick={() => reviewAge(r, 'confirmed')} style={reviewButton(C.red)}>Confirm Underage</button>
              </div>
            </article>
          ))}
        </section>
        {report.telemetry && (
          <section aria-label="Launch Funnel Telemetry" style={{ margin: '20px 0' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Launch Funnel Telemetry ({report.telemetry.window_days} Days)</h2>
            <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8, margin: 0 }}>
              {[
                ['Groups Created', report.telemetry.groups_created],
                ['Active Public Groups', report.telemetry.active_public_groups],
                ['Games Published', report.telemetry.games_published],
                ['Confirmed RSVPs', report.telemetry.rsvps_confirmed],
                ['Check-Ins Completed', report.telemetry.checkins_completed],
                ['Check-In Rate', report.telemetry.checkin_rate_pct != null ? `${report.telemetry.checkin_rate_pct}%` : 'N/A'],
              ].map(([label, val]) => (
                <div key={label} style={{ padding: 12, borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft }}>
                  <dd style={{ margin: 0, fontSize: 22, fontWeight: 800, color: C.text }}>{val ?? 'N/A'}</dd>
                  <dt style={{ fontSize: 12, color: C.dim }}>{label}</dt>
                </div>
              ))}
            </dl>
            <div style={{ marginTop: 10 }}>
              <button type="button" disabled={state.loading} onClick={mergeDuplicateGroup} style={reviewButton(C.cyan)}>
                Merge Duplicate Group
              </button>
            </div>
          </section>
        )}
        {report.opsDiagnostics && (
          <section aria-label="Phase 5 Ops Diagnostics" style={{ margin: '20px 0' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Live Ops Diagnostics</h2>
            <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8, margin: 0 }}>
              {[
                ['Stale Pending Offers', report.opsDiagnostics.stale_pending_offers],
                ['Active Sub-Hosts', report.opsDiagnostics.active_subhost_assignments],
                ['Open Local Requests', report.opsDiagnostics.open_local_requests],
                ['Active Sponsored Guests', report.opsDiagnostics.active_sponsored_guests],
              ].map(([label, val]) => (
                <div key={label} style={{ padding: 12, borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft }}>
                  <dd style={{ margin: 0, fontSize: 22, fontWeight: 800, color: C.text }}>{val ?? 0}</dd>
                  <dt style={{ fontSize: 12, color: C.dim }}>{label}</dt>
                </div>
              ))}
            </dl>
          </section>
        )}
        {Array.isArray(report.cohorts?.channels) && report.cohorts.channels.length > 0 && (
          <section aria-label="Channel Attribution Cohorts" style={{ margin: '20px 0' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Channel Attribution Cohorts</h2>
            <div style={{ display: 'grid', gap: 6 }}>
              {report.cohorts.channels.slice(0, 8).map((row) => (
                <div key={row.source || 'direct'} style={{ padding: 10, borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft, fontSize: 13 }}>
                  <strong>{row.source || 'Direct'}</strong>: {row.events ?? 0} Events | {row.seats ?? 0} Seats
                </div>
              ))}
            </div>
          </section>
        )}
        {[...OPERATIONS_SECTIONS, ...DELIVERY_SECTIONS].map((section) => (
          <section key={section.title} aria-label={section.title} style={{ margin: '20px 0' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>{section.title}</h2>
            <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 8, margin: 0 }}>
              {section.figures.map(([key, label]) => {
                const text = figureText(report, key);
                const flagged = section.attention && Number(report[key]) > 0;
                return (
                  <div key={key} style={{ padding: 12, borderRadius: 8, border: `1px solid ${flagged ? C.red : C.border}`, background: C.panelSoft, minWidth: 0 }}>
                    <dd style={{ margin: 0, fontSize: text === 'Unavailable' ? 14 : 24, fontWeight: 800, color: text === 'Unavailable' ? C.dim : C.text }}>{text}</dd>
                    <dt style={{ fontSize: 12, color: C.dim, overflowWrap: 'anywhere' }}>{label}</dt>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
        <section aria-label="Player Journey" style={{ margin: '20px 0' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>
            Player Journey{report.journey ? ` · Last ${report.journey.days} Days` : ''}
          </h2>
          <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 8 }}>
            {JOURNEY_FIGURES.map(([key, label], index) => {
              const text = figureText(report.journey, key);
              const rate = journeyRate(report.journey, index);
              return (
                <li key={key} style={{ padding: 12, borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft, minWidth: 0 }}>
                  <div style={{ fontSize: text === 'Unavailable' ? 14 : 24, fontWeight: 800, color: text === 'Unavailable' ? C.dim : C.text }}>{text}</div>
                  <div style={{ fontSize: 12, color: C.dim, overflowWrap: 'anywhere' }}>{label}</div>
                  {rate ? <div style={{ fontSize: 11, color: C.dim }}>{rate}</div> : null}
                </li>
              );
            })}
          </ol>
        </section>
        <section aria-label="Feature Switches" style={{ margin: '20px 0' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Feature Switches</h2>
          {!Array.isArray(report.switches) && <p role="alert" style={{ color: C.red, fontSize: 14 }}>Feature Switches Unavailable.</p>}
          {Array.isArray(report.switches) && Object.keys(FEATURE_SWITCHES).map((key) => {
            const row = report.switches.find((r) => r.key === key) || { key, enabled: true };
            return (
              <div key={key} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: `1px solid ${C.border}` }}>
                <span style={{ flex: '1 1 200px', fontSize: 14 }}>
                  {FEATURE_SWITCHES[key]} · <strong style={{ color: row.enabled ? C.cyan : C.red }}>{row.enabled ? 'On' : 'Paused'}</strong>
                  {!row.enabled && row.reason ? <span style={{ display: 'block', color: C.dim, fontSize: 13, overflowWrap: 'anywhere' }}>{row.reason} · {fmtTime(row.updated_at)} Central</span> : null}
                </span>
                <button type="button" disabled={state.loading} onClick={() => setSwitch(key, !row.enabled)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 8, border: `1px solid ${row.enabled ? C.red : C.cyan}`, background: C.panelSoft, color: C.text, cursor: 'pointer' }}>{row.enabled ? 'Pause' : 'Resume'}</button>
              </div>
            );
          })}
        </section>
        <section aria-label="Listing And Host Reports" style={{ margin: '20px 0' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Listing And Host Reports</h2>
          {(report.listingReportTopics || []).map((t) => <p key={t.category || t.topic} style={{ margin: '4px 0', fontSize: 14 }}>{t.category || t.topic} · {t.open_count}</p>)}
          {(report.listingReports || []).length === 0 && <p style={{ color: C.dim, fontSize: 14 }}>No Open Listing Or Host Reports.</p>}
          {(report.listingReports || []).map((r) => (
            <details key={r.id} style={{ overflowWrap: 'anywhere', padding: '10px 0', borderTop: `1px solid ${C.border}` }}>
              <summary style={{ minHeight: 44, cursor: 'pointer' }}>{r.category || r.reason || 'Listing Report'} · {fmtTime(r.created_at)}</summary>
              {r.group_id && <p style={{ fontSize: 13, color: C.dim }}>Group · {r.group_id}</p>}
              {r.details && <p style={{ fontSize: 13, margin: '6px 0' }}>{r.details}</p>}
              <button type="button" disabled={state.loading} onClick={() => resolveListingReport(r.id)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft, color: C.text, cursor: 'pointer' }}>Mark Resolved</button>
            </details>
          ))}
        </section>
        <section aria-label="Open Support Reports" style={{ margin: '20px 0' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>Open Support Reports</h2>
          {(report.topics || []).map((t) => <p key={t.topic} style={{ margin: '4px 0', fontSize: 14 }}>{t.topic} · {t.open_count}</p>)}
          {(report.cases || []).length === 0 && <p style={{ color: C.dim, fontSize: 14 }}>No Open Reports.</p>}
          {(report.cases || []).map((t) => (
            <details key={t.id} style={{ overflowWrap: 'anywhere', padding: '10px 0', borderTop: `1px solid ${C.border}` }}>
              <summary style={{ minHeight: 44, cursor: 'pointer' }}>{t.topic} · {fmtTime(t.created_at)}</summary>
              <p style={{ fontSize: 13, color: C.dim }}>Group · {t.group_id}</p>
              <p style={{ fontSize: 13, color: C.dim }}>Membership · {t.member_id}</p>
              {diagnosticRows(t.diagnostics).length > 0 ? (
                <dl aria-label="Device Diagnostics" style={{ margin: '8px 0', fontSize: 13 }}>
                  {diagnosticRows(t.diagnostics).map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '2px 0' }}>
                      <dt style={{ color: C.dim }}>{label}:</dt>
                      <dd style={{ margin: 0, overflowWrap: 'anywhere', minWidth: 0 }}>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p style={{ fontSize: 13, color: C.dim }}>No Device Diagnostics Attached.</p>}
              <button type="button" disabled={state.loading} onClick={() => resolveCase(t.id)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.panelSoft, color: C.text, cursor: 'pointer' }}>Mark Resolved</button>
            </details>
          ))}
        </section>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>Home Game Operations | Admin | Smarter.Poker</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <main className={consoleStyles.surface} style={{ minHeight: '100vh', background: C.bg, color: C.text, fontFamily: 'Inter, -apple-system, sans-serif', padding: '0 12px' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 48 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: '24px 0 4px' }}>Home Game Operations</h1>
          <p style={{ fontSize: 13, color: C.dim, margin: 0 }}>Counts Only, Except Safety And Age Review. No Address Appears Here.</p>
          {state.data?.cohorts?.ok && (
            <section aria-label="Channel Conversion And Retention Cohorts" style={{ marginTop: 14, padding: 12, borderRadius: 10, border: `1px solid ${C.border}`, background: C.panelSoft, fontSize: 13 }}>
              <strong style={{ color: C.cyan }}>Live Self-Health &amp; 30-Day Retention Cohorts:</strong>{' '}
              Active Players: {state.data.cohorts.cohorts?.active_30d_players ?? 0} ·
              Repeat Players (2+ Games): {state.data.cohorts.cohorts?.repeat_30d_players ?? 0} ·
              Open Local Requests: {state.data.cohorts.cohorts?.open_local_requests ?? 0} ·
              Channels Tracked: {(state.data.cohorts.channels || []).length}
            </section>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            <button type="button" disabled={state.loading} onClick={() => load()} style={{ minHeight: 44, padding: '0 16px', borderRadius: 8, border: `1px solid ${C.cyan}`, background: C.panelSoft, color: C.text, cursor: 'pointer' }}>
              {state.loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <Link href="/hub/admin/pnm-search-gaps" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 16px', borderRadius: 8, border: `1px solid ${C.border}`, color: C.text }}>Search Gaps Report</Link>
          </div>
          {body}
        </div>
      </main>
    </>
  );
}
