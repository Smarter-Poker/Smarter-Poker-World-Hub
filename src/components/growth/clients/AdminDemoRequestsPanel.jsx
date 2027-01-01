/**
 * Club Commander demo requests in the Growth Leads console: who asked, which
 * page they asked from, how many over time, and whether the owner was told.
 * A count that could not be read says so. It is never shown as zero.
 */
import { DEMO_KIND_LABELS, DEMO_UNKNOWN_SOURCE, demoNoticeLabel } from '../../../lib/growth/commanderDemoRequest.mjs';
import styles from './AdminDemoRequestsPanel.module.css';

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });
const moment = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
const sourceName = (source) => (source === DEMO_UNKNOWN_SOURCE ? 'Page Not Recorded' : source);

export default function AdminDemoRequestsPanel({ report, loading, busyIds, highlightId, onTriage }) {
  if (!report || report.status !== 'measured') {
    return (
      <section className={styles.panel} aria-label="Demo Requests" data-testid="admin-demo-requests">
        <h2>Demo Requests</h2>
        {loading && !report
          ? <p>Loading Demo Requests</p>
          : <p role="alert" className={styles.problem}>Demo Requests Could Not Be Read. This Is Not A Zero. Refresh To Try Again.</p>}
      </section>
    );
  }
  const most = Math.max(1, ...report.byWeek.map((w) => w.total));
  return (
    <section className={styles.panel} aria-label="Demo Requests" data-testid="admin-demo-requests">
      <h2>Demo Requests</h2>
      <p>Rooms That Asked To Be Shown Club Commander. The Same Contact Asking Again Within A Day Counts Once.</p>
      <dl className={styles.totals}>
        <div><dt>Last 7 Days</dt><dd>{report.last7}</dd></div>
        <div><dt>Last 30 Days</dt><dd>{report.last30}</dd></div>
        <div><dt>All Time</dt><dd>{report.total}</dd></div>
      </dl>

      <h3>By Week</h3>
      <ol className={styles.weeks}>
        {report.byWeek.map((w) => (
          <li key={w.to}>
            <span>{day(w.from)} To {day(w.to)}</span>
            <i aria-hidden="true" style={{ width: `${(w.total / most) * 100}%` }} />
            <b>{w.total}</b>
          </li>
        ))}
      </ol>

      <h3>By Page They Asked From</h3>
      {report.bySource.length === 0 ? <p>No Demo Requests Yet.</p> : (
        <div className={styles.scroll}>
          <table>
            <thead><tr><th>Page</th><th>7 Days</th><th>30 Days</th><th>All Time</th></tr></thead>
            <tbody>
              {report.bySource.map((s) => (
                <tr key={s.source}><td>{sourceName(s.source)}</td><td>{s.last7}</td><td>{s.last30}</td><td>{s.total}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Newest Requests</h3>
      <ul className={styles.requests}>
        {report.recent.map((r) => (
          <li key={r.id} id={r.leadId === highlightId ? `lead-card-${r.leadId}` : undefined} data-notice={r.notice?.status || 'unconfirmed'} data-opened={r.leadId === highlightId || undefined}>
            <p className={styles.room}><b>{r.roomName || 'Room Not Named'}</b> <span>{moment(r.at)} Central</span></p>
            <p>
              {[r.name, r.tables && `${r.tables} Tables`, [r.city, r.state].filter(Boolean).join(', '), r.preferredWindow].filter(Boolean).join(' · ')}
            </p>
            <p className={styles.contact}>
              {r.phone && <a href={`tel:${r.phone}`}>{r.phone}</a>}
              {r.email && <a href={`mailto:${r.email}?subject=${encodeURIComponent('Your Club Commander Demo')}`}>{r.email}</a>}
            </p>
            {r.message && <blockquote>{r.message}</blockquote>}
            <p className={styles.foot}>
              <b>{r.kinds.map((k) => DEMO_KIND_LABELS[k]).filter(Boolean).join(', ')}</b>
              <span>From {sourceName(r.source)}</span>
              <span className={r.notice?.status === 'failed' ? styles.failed : undefined}>{demoNoticeLabel(r.notice)}</span>
              {r.askedAgainAt && <span>Asked Again {moment(r.askedAgainAt)}</span>}
              {r.triage === 'contacted'
                ? <span>Contacted</span>
                : <button type="button" disabled={Boolean(busyIds?.[r.leadId])} onClick={() => onTriage({ id: r.leadId }, 'contacted')}>Mark Contacted</button>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
