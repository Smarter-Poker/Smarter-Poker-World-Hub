import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { adminFetch, buildAdminMfaHref } from '../../src/lib/admin/adminClientFetch.js';
import styles from '../../src/components/admin/OperatorAdminSurface.module.css';
import css from '../../src/components/admin/VipOperations.module.css';

const messageNames = {
  arena_support_welcome: 'Welcome', kings_phone_offer: 'Phone Offer',
  arena_phone_reminder: 'Phone Reminder', arena_spin_reminder: 'Spin Reminder',
  arena_phone_reward: 'Credit Confirmation', arena_welcome_back: 'Welcome Back',
};
const date = value => value ? new Date(value).toLocaleString() : 'None Recorded';
const pct = (n, total) => total && n != null ? Math.round(n / total * 1000) / 10 + '%' : 'N/A';
const rate = (n, total) => n == null ? 'Unavailable' : n + ' · ' + pct(n, total);

function Cards({ items }) {
  return <dl className={css.grid}>{Object.entries(items).map(([label, value]) =>
    <div className={styles.metric} key={label}><dt>{label}</dt><dd>{value ?? 'Unavailable'}</dd></div>)}</dl>;
}

function Table({ headers, rows, title }) {
  if (!rows.length) return <p>No Matching Messages.</p>;
  return <div className={styles.tableWell} role="region" aria-label={title} tabIndex={0}>
    <table><caption>{title}</caption><thead><tr>{headers.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{row.map((value, j) =>
        <td key={headers[j]}><span className={css.field} aria-hidden="true">{headers[j]}</span>{value}</td>
      )}</tr>)}</tbody>
    </table>
  </div>;
}

function Overview({ data: r }) {
  return <>
    {r.capped && <p role="alert">Partial Overview. Only The 2,000 Newest Accounts In This Sample Are Included.</p>}
    <section className={styles.panel}>
      <h2>New Players</h2>
      <p>Registered Since {date(r.since)}. Each Milestone Counts Once, In Any Order.</p>
      <Cards items={{
        'Registrations': r.registered, 'Welcome In Inbox': rate(r.welcomed, r.registered),
        'Opened Welcome': rate(r.opened, r.welcomed), 'Tapped Welcome': rate(r.clicked, r.welcomed),
        'Free Spin Used': rate(r.spun, r.registered), 'Phone Verified': rate(r.verified, r.registered),
        '500 Diamonds credited': rate(r.paid, r.registered), 'Played A Hand': rate(r.played, r.registered),
        'Reminders Off': rate(r.optedOut, r.registered), 'Day 7+ Return': rate(r.returned, r.mature),
        'Diamonds Issued': r.diamonds.toLocaleString(), 'Free Spin Prize Value In Chips': r.chips.toLocaleString(),
      }}/>
      <p>Opens And Taps Use Delivered Welcomes As The Denominator. Return Counts Players Seen At Least Seven Days After Signup Among {r.mature} Accounts Old Enough. Other Rates Use All Registrations.</p>
      <p>{r.registered - r.welcomed} Without A Welcome Yet · {r.welcomed - r.opened} With No Recorded Open · {r.registered - r.played} Yet To Play A Hand.</p>
    </section>
    <section className={styles.panel}>
      <h2>Message Performance</h2>
      <p>All Recipient Accounts, Including Earlier Registrations. Each Action Counts Once Per Message. An Open Means The Inbox Recorded A Read. Click Tracking Starts With This Release.</p>
      <Cards items={{ 'Verify Taps': r.actions.verify, 'Spin Taps': r.actions.spin, 'Rewards Taps': r.actions.rewards, 'Help Taps': r.actions.help }}/>
      <Table title="Delivered Messages By Version" headers={['Message','Version','Sent','Opened','Tapped','Credit','Spin','Off','Day 7+']}
        rows={r.groups.map(g => [messageNames[g.kind] || g.kind, g.variant, g.sent,
          ...[g.opened,g.clicked,g.paid,g.spun,g.optedOut].map(n => rate(n, g.sent)), rate(g.returned,g.mature)])}/>
      <p>Credit And Free Spin Results Count Events After Delivery. Off Indicates Current Reminder Preferences. Day 7+ Uses Deliveries At Least Seven Days Old. Versions Show Observed Outcomes And Do Not Establish Causation.</p>
    </section>
    <section className={styles.panel}>
      <h2>Review Queue</h2>
      <Cards items={{ 'Failed Deliveries': r.issues.failed, 'Overdue By 2+ Minutes': r.issues.overdue,
        'Missing Inbox Records': r.issues.missing, 'Missing Offer Links': r.issues.links,
        'Verified Recipients Without Matched Credit': r.issues.rewards }}/>
      <p>Link Checks Inspect The Saved Destination Format. Check The Player History And Reward Eligibility Before Taking Action.</p>
    </section>
  </>;
}

function History({ player: p }) {
  if (!p) return <p role="status">No Unique Matching Screen Name.</p>;
  return <section className={styles.panel}>
    <h2>{p.name}</h2>
    <p>Registered {date(p.registered)} · Last Seen {date(p.lastSeen)}</p>
    <Cards items={{ 'Verified': p.verified ? 'Yes' : 'No', 'Played A Hand': p.played ? 'Yes' : 'No',
      'Reminders': p.disabled == null ? null : p.disabled ? 'Off' : 'On', 'Diamonds Issued': p.diamonds ?? 0,
      'Free Spin Prize Value In Chips': p.chips ?? 0 }}/>
    <p>Phone Credit · {date(p.paidAt)}<br/>First Free Spin · {date(p.freeSpinAt)}</p>
    <Table title="Message History" headers={['Message','Version','Status','Due','Delivered','Opened','First Taps']}
      rows={p.messages.map(m => [messageNames[m.kind] || m.kind, m.variant,
        [m.status,m.reason,m.status === 'sent' && !m.inbox && 'Missing Inbox Record'].filter(Boolean).join(' · '),
        date(m.due), date(m.sent), m.opened ? 'Yes' : 'No',
        Object.entries(m.clicks || {}).map(([action, at]) => action + ' ' + date(at)).join(' · ') || 'None Recorded'])}/>
  </section>;
}

export default function ArenaOnboarding() {
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ loading: true });
  const request = useRef(0);
  async function load(days, search = '') {
    const id = ++request.current;
    setState({ loading: true });
    try {
      const { response, redirected } = await adminFetch('/api/admin/arena-onboarding', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days, query: search }), cache: 'no-store',
      });
      if (redirected) return;
      const data = await response.json();
      if (id !== request.current) return;
      if (response.status === 403 && data.requiresMfa) {
        setState({ mfa: buildAdminMfaHref(data.requiresEnrollment, '/admin/arena-onboarding') });
      } else if (!response.ok) {
        setState({ error: response.status === 403 ? 'Administrator Access Required.' :
          response.status === 429 ? 'Please Try Again In One Minute.' : 'Records Unavailable. Try Again.' });
      } else setState({ data, search, days });
    } catch {
      if (id === request.current) setState({ error: 'Could Not Load Records. Check Your Connection And Retry.' });
    }
  }
  useEffect(() => {
    load(30);
    return () => { request.current++; };
  }, []);
  const { data, search, loading, error, mfa, days } = state;
  return <div className={styles.surface}>
    <Head><title>Arena Onboarding | Smarter.Poker</title><meta name="robots" content="noindex"/></Head>
    <div className={css.page}>
      <h1>Arena Onboarding</h1>
      <section className={styles.panel}>
        <form onSubmit={e => { e.preventDefault(); if (query.trim()) load(30,query.trim()); }}>
          <label>Exact Screen Name · Administrator Lookups Are Logged
            <input autoComplete="off" maxLength={64} spellCheck={false} disabled={loading}
              value={query} onChange={e => setQuery(e.target.value)}/>
          </label>
          <button disabled={loading || !query.trim()}>Player History</button>
          {[7,30].map(n => <button key={n} type="button" disabled={loading} aria-pressed={days === n && !search}
            onClick={() => { setQuery(''); load(n); }}>{n} Days</button>)}
        </form>
        {loading && <p role="status">Checking Delivery And Reward Records...</p>}
        {error && <p role="alert">{error}</p>}
        {mfa && <p><a href={mfa}>Verify Administrator Access</a></p>}
        {data && <p>{search ? 'All Recorded History' : days + ' Day Overview'} · Updated {date(data.now)}</p>}
      </section>
      {data && (search ? search === query.trim() && <History player={data.player}/> : <Overview data={data}/>)}
    </div>
  </div>;
}
