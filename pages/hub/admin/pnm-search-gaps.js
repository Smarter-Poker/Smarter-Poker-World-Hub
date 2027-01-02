/**
 * /hub/admin/pnm-search-gaps: Poker Near Me searches that found nothing.
 *
 * Staff view of discovery item 3: the most repeated zero-result searches
 * (query, filters, coarse city/state), so venue and schedule coverage work
 * follows what players actually look for. Client-rendered shell like
 * /hub/admin/daily-content: it calls /api/admin/pnm-search-gaps with the
 * session's Bearer token and that route does the admin check.
 */
import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import consoleStyles from '../../../src/components/admin/OperatorAdminSurface.module.css';
import { whereTheyStop } from '../../../src/lib/poker-near-me/whereTheyStop.mjs';
import { adminFetch, readLocalAccessToken } from '../../../src/lib/admin/adminClientFetch';

const C = {
  bg: '#000000',
  panelSoft: 'rgba(255, 255, 255, 0.05)',
  border: 'rgba(255, 255, 255, 0.1)',
  text: '#E4E6EB',
  dim: 'rgba(255, 255, 255, 0.6)',
  cyan: '#00D4FF',
  red: '#ef4444',
};
const WINDOWS = [7, 30, 90];
const SURFACE_LABELS = { 'global-search': 'Search', 'daily-schedule': 'Daily Schedule', 'trip-planner': 'Trip Planner' };

const fmtTime = (iso) => {
  try {
    return new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch (_e) {
    return '-';
  }
};

function filterText(filters) {
  const entries = Object.entries(filters || {});
  return entries.length ? entries.map(([k, v]) => `${k}: ${v}`).join(' / ') : '-';
}

const EVENT_LABELS = {
  page_view: 'Page Opened', search_executed: 'Search', directions_click: 'Directions', call_waitlist: 'Call The Waitlist', call_click: 'Call', website_click: 'Room Website', calendar_subscribe: 'Added To Calendar',
  claim_click: 'Claim This Room', found_it: 'Found What They Needed', not_found: 'Did Not Find It', missing: 'What Was Missing', bankroll_prefill: 'Log Session', waitlist_join_click: 'Join Waitlist', tournament_prereg_click: 'Tournament Registration',
  reminder_set: 'Set A Reminder', going_set: 'Said They Are Going', checkin_done: 'Checked In', tables_reported: 'Reported Tables',
  review_sent: 'Wrote A Review', room_saved: 'Saved A Room', alert_saved: 'Saved Tournament Alerts',
};
const words = (text) => String(text || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function PnmUsage({ rows, days }) {
  if (!rows) return <p role="alert" style={{ color: C.red }}>Usage Counts Could Not Be Read.</p>;
  if (!rows.length) return <p role="status" style={{ color: C.dim }}>No Use Counted Yet. Counting Started January 1, 2027.</p>;
  return (
    <section aria-label="What Players Use" style={{ overflowX: 'auto', margin: '16px 0 28px' }}>
      <h2 style={{ fontSize: 18 }}>Where Players Stop</h2>
      <ol style={{ margin: '0 0 24px', padding: 0, listStyle: 'none', display: 'grid', gap: 6, maxWidth: 520 }}>
        {whereTheyStop(rows).map((step) => (
          <li key={step.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: 8, borderTop: `1px solid ${C.border}` }}>
            <span>{step.label}</span>
            <strong>{step.uses.toLocaleString()}{step.share == null ? '' : ` \u00b7 ${step.share}%`}</strong>
          </li>))}
      </ol>
      <p style={{ color: C.dim, fontSize: 12 }}>Counts Are Uses, Not People. The Last Two Are Measured Against Rooms And Tournaments Opened.</p>
      <h2 style={{ fontSize: 18 }}>What Players Use</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead><tr style={{ textAlign: 'left', color: C.dim }}>
          {['Action', 'Where', `Last ${days} Days`, `The ${days} Before`, 'On A Phone', 'Found Nothing'].map((h) => <th key={h} style={{ padding: 8 }}>{h}</th>)}
        </tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={`${r.event}-${r.surface}`} style={{ borderTop: `1px solid ${C.border}` }}>
            <td style={{ padding: 8 }}>{EVENT_LABELS[r.event] || words(r.event)}</td>
            <td style={{ padding: 8 }}>{words(r.surface)}</td>
            <td style={{ padding: 8, fontWeight: 700 }}>{r.uses.toLocaleString()}</td>
            <td style={{ padding: 8 }}>{r.before.toLocaleString()}</td>
            <td style={{ padding: 8 }}>{r.uses ? `${Math.round((100 * r.phone) / r.uses)}%` : '-'}</td>
            <td style={{ padding: 8 }}>{r.event === 'search_executed' ? r.empty.toLocaleString() : '-'}</td>
          </tr>))}
        </tbody>
      </table>
    </section>
  );
}

function RoomsDue({ due }) {
  if (!due) return <p role="alert" style={{ color: C.red }}>Rooms Due For A Check Could Not Be Read.</p>;
  return (
    <section aria-label="Rooms Due For A Check" style={{ margin: '16px 0 28px' }}>
      <h2 style={{ fontSize: 18 }}>Rooms Due For A Check</h2>
      <p style={{ color: C.dim, fontSize: 13 }}>{`${due.overdue} Of ${due.total} Rooms Not Checked In 90 Days. ${due.missing} Missing Hours, Phone Or Stakes.`}</p>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {due.rooms.map((room) => (
          <li key={room.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: '10px 8px', borderTop: `1px solid ${C.border}` }}>
            <a href={`/hub/venues/${room.id}`} style={{ color: C.cyan }}>{room.name}</a>
            <span style={{ color: C.dim }}>{room.place}</span>
            <span>{[room.days === null ? 'Never Checked' : `${room.days} Days`, room.missing.length && `No ${room.missing.join(', ')}`].filter(Boolean).join(' \u00b7 ')}</span>
          </li>))}
      </ul>
    </section>
  );
}

export default function PnmSearchGapsAdmin() {
  const [operations, showOperations] = useState(null);
  useEffect(() => {
    const hide = () => showOperations(null);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('storage', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('storage', hide);
    };
  }, []);
  async function report(resolve=null) {
    if (resolve && !window.confirm('Mark This Report Resolved After Follow-Up?')) return;
    showOperations(null);
    const startToken = readLocalAccessToken();
    try {
      const { response, tokenMissing } = await adminFetch('/api/admin/pnm-search-gaps?home=1', {
        redirectOn401: false,
        ...(resolve ? { method: 'POST', body: JSON.stringify({ resolve }) } : {}),
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      if (tokenMissing || !response || !response.ok) throw new Error();
      const data = await response.json();
      const currentToken = readLocalAccessToken();
      if (!document.hidden && (!startToken || currentToken)) showOperations(data.home);
    } catch { showOperations({ error: true }); }
  }
  const [days, setDays] = useState(30);
  const [state, setState] = useState({ loading: true, error: '', gaps: [], status: 0 });

  const load = useCallback(async (windowDays) => {
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const { response: res, tokenMissing } = await adminFetch(`/api/admin/pnm-search-gaps?days=${windowDays}&limit=200`, {
        redirectOn401: false,
        cache: 'no-store',
      });
      if (tokenMissing || !res) { setState({ loading: false, error: '', gaps: [], status: 401 }); return; }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setState({ loading: false, error: json.error || `HTTP ${res.status}`, gaps: [], status: res.status }); return; }
      setState({ loading: false, error: '', gaps: json.gaps || [], usage: json.usage, due: json.due, status: 200 });
    } catch (error) {
      setState({ loading: false, error: error?.message || 'Network Error', gaps: [], status: 0 });
    }
  }, []);

  useEffect(() => { load(days); }, [days, load]);

  let body;
  if (state.status === 401) {
    body = <p className={consoleStyles.state} role="status" style={{ color: C.dim }}>This Report Requires An Admin Session. Sign In And Reload.</p>;
  } else if (state.status === 403) {
    body = <p className={consoleStyles.state} role="alert" style={{ color: C.red }}>Forbidden - Admin Only.</p>;
  } else if (state.loading) {
    body = <p className={consoleStyles.state} role="status" style={{ color: C.dim }}>Loading Searches...</p>;
  } else if (state.error) {
    body = <p className={consoleStyles.state} role="alert" style={{ color: C.red }}>Failed To Load: {state.error}</p>;
  } else if (!state.gaps.length) {
    body = <p className={consoleStyles.state} role="status" style={{ color: C.dim }}>No Zero-Result Searches In This Window.</p>;
  } else {
    body = (
      <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Zero-Result Searches" style={{ overflowX: 'auto', marginTop: 16 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: C.dim }}>
              <th style={{ padding: 8 }}>Searches</th>
              <th style={{ padding: 8 }}>Query</th>
              <th style={{ padding: 8 }}>Filters</th>
              <th style={{ padding: 8 }}>Place</th>
              <th style={{ padding: 8 }}>Where</th>
              <th style={{ padding: 8 }}>Last Seen</th>
            </tr>
          </thead>
          <tbody>
            {state.gaps.map((gap, index) => (
              <tr key={`${gap.surface}-${gap.query_norm}-${index}`} style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ padding: 8, fontWeight: 700 }}>{gap.search_count}</td>
                <td style={{ padding: 8 }}>{gap.query_norm || '-'}</td>
                <td style={{ padding: 8 }}>{filterText(gap.filters)}</td>
                <td style={{ padding: 8 }}>{[gap.city, gap.state].filter(Boolean).join(', ') || '-'}</td>
                <td style={{ padding: 8 }}>{SURFACE_LABELS[gap.surface] || gap.surface}</td>
                <td style={{ padding: 8 }}>{fmtTime(gap.last_seen_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>Poker Near Me Search Gaps | Admin | Smarter.Poker</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <main className={consoleStyles.surface} style={{ minHeight: '100vh', background: C.bg, color: C.text, fontFamily: 'Inter, -apple-system, sans-serif', padding: '0 12px' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 48 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: '24px 0 4px' }}>Poker Near Me Search Gaps</h1>
          {state.status === 200 && <section>
            <button type="button" onClick={()=>report()}>Home Game Operations</button>
            <p><a href="/hub/admin/home-game-operations">Open The Full Home Game Operations Page</a></p>
            <div role="status">{operations?.error ? 'Report Unavailable' : operations && Object.entries({
              created:'Groups Created In 30 Days',onboarded:'Active Groups With A Game And Another Member',tables:'Running Tables',
              cameras:'Live Camera Tracks',pausedOrStarting:'Muted Or Starting Cameras',unavailable:'Rooms Without A Reachable Camera',
              verifiedPhones:'Owners With Verified Phones',claimFailures:'Rejected Seat Claims In Seven Days',claimConflicts:'Claim Conflicts',claimErrors:'Internal Claim Errors',
              failedPush:'Failed Push Jobs In Seven Days',possibleDuplicates:'Possible Duplicate Name And City Sets',support:'Unresolved Support Reports',
              games:'Active Groups',hosts:'Owners',memberships:'Approved Memberships',pending:'Pending Requests',
              reservations:'Reserved Seats',live:'Running Now',today:'Events Today',inactive:'Quiet For 45 Days',
              invites:'One-Time Invitations In 30 Days',accepted:'Redeemed From Those Invitations',reports:'Pending Reports'
            }).map(([key,label])=><p key={key}>{label} · {operations[key]??'Unavailable'}</p>)}</div>
            {operations?.cases?.map(t=><details key={t.id} style={{overflowWrap:'anywhere',padding:'10px 0'}}>
              <summary>{t.topic} · {new Date(t.created_at).toLocaleString()}</summary>
              <p>Group · {t.group_id}</p><p>Membership · {t.member_id}</p>
              <button type="button" onClick={()=>report(t.id)}>Mark Resolved</button>
            </details>)}
            {operations?.topics?.map(t=><p key={t.topic}>{t.topic} · {t.open_count}</p>)}
          </section>}
          <p style={{ fontSize: 13, color: C.dim, margin: 0 }}>Searches That Found Nothing, Most Repeated First. City And State Only, Never A Player.</p>
          <div role="group" aria-label="Report Window" style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            {WINDOWS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={days === value}
                onClick={() => setDays(value)}
                style={{ minHeight: 44, padding: '0 16px', borderRadius: 8, border: `1px solid ${days === value ? C.cyan : C.border}`, background: C.panelSoft, color: C.text, cursor: 'pointer' }}
              >
                Last {value} Days
              </button>
            ))}
          </div>
          {state.status === 200 && <PnmUsage rows={state.usage} days={days} />}
          {state.status === 200 && <RoomsDue due={state.due} />}
          {body}
        </div>
      </main>
    </>
  );
}
