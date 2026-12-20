import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { adminFetch, buildAdminMfaHref } from '../../src/lib/admin/adminClientFetch.js';
import styles from '../../src/components/admin/OperatorAdminSurface.module.css';
import css from '../../src/components/admin/VipOperations.module.css';

const money = cents => Number.isFinite(cents)
  ? (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : 'Unknown';
const date = value => value ? new Date(value).toLocaleDateString('en-US') : 'Unknown';
const fraction = ([a, b]) => b ? `${Math.round(100 * a / b)}% (${a}/${b})` : 'N/A';

function Metrics({ items }) {
  return <dl className={css.grid}>{Object.entries(items).map(([label, value]) =>
    <div key={label} className={styles.metric}><dt>{label}</dt><dd>{value ?? 'Unknown'}</dd></div>
  )}</dl>;
}

function Table({ title, headers, rows }) {
  if (!rows.length) return <p>No {title} In This Report</p>;
  return <div className={styles.tableWell} tabIndex={0} role="region" aria-label={title}>
    <table>
      <caption>{title}</caption>
      <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) =>
        <td key={j}><span aria-hidden="true" className={css.field}>{headers[j]}</span>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function Payments({ title, rows }) {
  return <Table title={title}
    headers={['Invoice Ref', 'Paid', 'Plan', 'Paid Until', 'Amount', 'Refund', 'Status', 'Chips', 'Diamonds', 'Review']}
    rows={rows.map(row => [row.invoice, date(row.paidAt), row.type, date(row.end), money(row.gross),
      money(row.refund), row.outcome, row.chips, row.diamonds, row.issues.join(', ') || 'None'])} />;
}

function Support({ report }) {
  const player = report.results;
  if (!player) return <p role="status">{report.ambiguous ? 'Multiple Matches. Use An Exact Order ID.' :
    'No Matching VIP Order Or Checkout In This Report.'}</p>;
  return <>
    <h3>{player.name}</h3>
    <p>VIP Access {player.vip === null ? 'Unknown' : player.vip ? 'Enabled' : 'Off'} · Expires {date(player.expires)}</p>
    {player.subscriptions.map((sub, i) => <p key={i}>Card Subscription {sub.status} · Term Ends {date(sub.end)}
      {sub.cancel && ' · Cancellation Scheduled'}</p>)}
    <Payments title="VIP Payments" rows={player.payments}/>
    <Table title="Checkout Attempts" headers={['Reference', 'Date', 'Session', 'Payment At Checkout']}
      rows={player.sessions.map(row => [row.reference, date(row.date), row.status, row.payment])}/>
    <p>Checkout Shows The Initial Payment. Check The Invoice For Later Refunds Or Disputes.</p>
  </>;
}

function CostModel({ report }) {
  const [inputs, setInputs] = useState({});
  const costs = ['Acquisition Spend', 'Cost Per Chip', 'Cost Per Diamond'];
  const values = costs.map(key => /^\d{1,9}(\.\d{1,6})?$/.test(inputs[key]) ? Number(inputs[key]) : null);
  const [spend, chip, diamond] = values;
  const promo = chip === null || diamond === null ? null :
    Math.round(100 * (chip * report.chips + diamond * report.diamonds));
  return <section className={styles.panel}>
    <h2>Cost Estimates</h2>
    <p>Enter USD Assumptions For This Report. Estimates Stay In This Browser Tab And Clear On Refresh.</p>
    <div className={css.grid}>{costs.map(key => <label key={key}>{key}
      <input inputMode="decimal" maxLength={16} placeholder="USD" value={inputs[key] || ''}
        onChange={event => setInputs({ ...inputs, [key]: event.target.value })}/>
    </label>)}</div>
    <Metrics items={{
      'Acquisition Cost Per Member': money(spend !== null && report.members ? 100 * spend / report.members : null),
      'Promo Cost': money(promo),
      'After Fees, Refunds And Promos': money(promo !== null && report.net !== null ? report.net - promo : null)
    }}/>
  </section>;
}

function Dashboard({ report: r }) {
  return <>
    <section className={styles.panel}>
      <h2>Card Memberships</h2>
      <Metrics items={{
        'Active': r.statuses.Active || 0, 'Past Due': r.statuses['Past Due'] || 0,
        'Expired': r.statuses.Expired || 0, 'Canceled': r.statuses.Canceled || 0,
        'Ending This Term': r.canceling, 'Review Status': r.statuses.Review || 0,
        'Monthly Recurring Revenue': money(r.mrr), 'First Renewal': fraction(r.renewal)
      }}/>
      <p>Recurring Revenue Uses Current Plan Prices For Active Renewing Orders. First Renewal Counts Paid $20 Cycles After A $1 Term Came Due.</p>
      <h3>Cancellation Reasons</h3>
      {Object.keys(r.cancellations).length
        ? <Metrics items={Object.fromEntries(Object.entries(r.cancellations).map(([label, value]) => [label.replaceAll('_', ' '), value]))}/>
        : <p>No Recorded Cancellations</p>}
    </section>
    <section className={styles.panel}>
      <h2>$1 Signups</h2>
      <Metrics items={{
        'Checkout Attempts': r.attempts, 'Open': r.open, 'Expired Checkouts': r.expired,
        'Paid Before Refunds': r.intro, 'Verified Delivery': r.delivered,
        'Intro Refunds': r.introRefunds, 'Confirmed Reuse Refunds': r.reused
      }}/>
      {r.refundReviewLimited && <p>Reuse Checks Cover The Latest Ten Refunded Intro Charges.</p>}
      <h3>Last 30 Days</h3>
      <Metrics items={{
        'Reported Checkout Errors': r.failures, 'Active VIP Profiles': r.vipActive,
        'Active Non-VIP Profiles': r.otherActive
      }}/>
      <p>Errors Come From Store Events. Activity Counts Recently Seen Profiles Across All Payment Methods.</p>
    </section>
    <section className={styles.panel}>
      <h2>Fulfillment Review</h2>
      <Metrics items={{
        'Invoices To Check': r.alerts.length, 'Open VIP Financial Alerts': r.unresolved,
        'Unverified Charges': r.unverifiable, 'Promo Chips Granted': r.chips,
        'Diamonds Granted': r.diamonds, 'Linked Chips Used': fraction([r.used, r.linked])
      }}/>
      <p>Usage Covers Matched Play-Through Grants. Historical Gaps Need Review Before Any Credit. Search An Invoice Reference Above To Inspect Its History.</p>
      {r.unmatched.length > 0 && <p role="alert">Paid Checkouts Without Verified Invoices · {r.unmatched.join(', ')}</p>}
      <Payments title="Invoices For Review"  rows={r.alerts}/>
    </section>
    <section className={styles.panel}>
      <h2>Card Revenue</h2>
      <Metrics items={{
        'Paid Invoices': r.invoices, 'Collected': money(r.gross), 'Refunded': money(r.refunds),
        'Charge Fees': money(r.fees), 'After Fees And Refunds': money(r.net),
        'Refund Rate': fraction([r.refunded, r.invoices]), 'Dispute Rate': fraction([r.disputed, r.invoices])
      }}/>
      <p>Rates Count Invoices. Missing Fees Or Disputes Prevent A Verified Net Total.</p>
    </section>
    <section className={styles.panel}>
      <h2>Paid Retention</h2>
      <p>Grouped By First Observed Paid Term, Excluding Refunds, Reversals And Disputes. Retention Counts Members Covered At Each Milestone Among Those Old Enough To Reach It. LTV Is Net Revenue To Date Per Member.</p>
      {[[r.months, 'First Paid Month'], [r.channels, 'Reported Acquisition Source']].map(([rows, title]) =>
        <Table key={title} title={title}
          headers={['Group', 'Members', 'Net', 'LTV', '30 Days', '60 Days', '90 Days', '180 Days', '365 Days']}
          rows={rows.map(group => [group.label, group.members, money(group.net),
            money(group.net === null ? null : group.net / group.members), ...group.retained.map(fraction)])}/>)}
      <p>Source Tags Are Self-Reported And May Be Missing.</p>
    </section>
    <CostModel report={r}/>
  </>;
}

export default function VipOperations() {
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ loading: true });
  const request = useRef(0);
  async function load(search) {
    const current = ++request.current;
    setState({ loading: true });
    try {
      const { response, redirected } = await adminFetch('/api/admin/vip-operations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: search }), timeoutMs: 30000
      });
      if (redirected) return;
      const body = await response.json();
      if (current !== request.current) return;
      if (response.status === 403 && body.requiresMfa) {
        setState({ mfa: buildAdminMfaHref(body.requiresEnrollment, '/admin/vip-operations') });
      } else if (!response.ok) {
        setState({ error: response.status === 403 ? 'Administrator Access Required' :
          response.status === 429 ? 'Too Many Requests. Try Again In One Minute.' : 'VIP Records Could Not Be Verified.' });
      } else setState({ report: body, search });
    } catch {
      if (current === request.current) setState({ error: 'VIP Records Unavailable. Retry When Connected.' });
    }
  }
  useEffect(() => {
    load('');
    return () => { request.current++ };
  }, []);
  const { report, loading, error, mfa, search } = state;
  return <div className={styles.surface}>
    <Head><title>VIP Operations | Smarter.Poker</title></Head>
    <div className={css.page}>
      <h1>VIP Operations</h1>
      <section className={styles.panel}>
        <h2>Purchase Support</h2>
        <form onSubmit={event => { event.preventDefault(); load(query.trim()) }}>
          <label>Screen Name, VIP Order ID Or Receipt Reference
            <input maxLength={128} autoComplete="off" spellCheck={false} value={query} disabled={loading}
              onChange={event => setQuery(event.target.value)}/>
          </label>
          <button disabled={loading || !query.trim()}>Search</button>
          <button type="button" disabled={loading} onClick={() => { setQuery(''); load('') }}>Refresh Overview</button>
        </form>
        {loading && <p role="status">Verifying Card Payments And Rewards...</p>}
        {error && <p role="alert">{error}</p>}
        {mfa && <p><a href={mfa}>Verify Administrator Access</a></p>}
        {report && <p>{report.mode === 'live' ? 'Live' : 'Test'} · {new Date(report.now).toLocaleString()} · USD Card Subscriptions</p>}
        {(report?.capped || report?.unverifiable > 0) && <p role="alert">Partial History. Some Records Are Outside The Report Or Unverified. Totals, Review Flags And Search Results May Be Incomplete.</p>}
        {report && search && <Support report={report}/>}
      </section>
      {report && <Dashboard report={report}/>}
    </div>
  </div>;
}
