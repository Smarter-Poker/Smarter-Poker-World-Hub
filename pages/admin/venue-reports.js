import OrganizerInvites from '../../src/components/admin/OrganizerInvites';
import GameDiscovery from '../../src/components/admin/GameDiscovery';
import VenuePhotoReview from '../../src/components/admin/VenuePhotoReview';
/**
 * /admin/venue-reports - Poker Near Me Operator Triage, Directory Hygiene & Search Gaps
 *
 * Unified operator console for:
 *  1. Venue Reports Triage (GET/PATCH /api/admin/venue-reports with verified venue patches + MFA gate)
 *  2. Directory Hygiene Audit (GET /api/admin/directory-hygiene: coord collisions, stale rooms, bad URLs)
 *  3. Search Coverage Gaps (GET /api/admin/pnm-search-gaps: top zero-result demand)
 */
import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import { adminFetch, buildAdminMfaHref } from '../../src/lib/admin/adminClientFetch';

function fmtDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const PATCH_FIELD_KEYS = [
  { key: 'phone', label: 'Phone' },
  { key: 'website', label: 'Website URL' },
  { key: 'address', label: 'Street Address' },
  { key: 'hours_weekday', label: 'Weekday Hours' },
  { key: 'hours_weekend', label: 'Weekend Hours' },
];

export default function AdminVenueReportsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('reports');
  const [statusFilter, setStatusFilter] = useState('open');
  const [reports, setReports] = useState([]);
  const [reviewFilter, setReviewFilter] = useState('');
  const [visibleRooms, setVisibleRooms] = useState(20);
  const [hygiene, setHygiene] = useState(null);
  const [gaps, setGaps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mfaNotice, setMfaNotice] = useState(null);
  const [mfaRequiresEnroll, setMfaRequiresEnroll] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const tabParam = Array.isArray(router.query?.tab) ? router.query.tab[0] : router.query?.tab;
    if (tabParam === 'reports' || tabParam === 'hygiene' || tabParam === 'gaps') {
      setActiveTab(tabParam);
    }
  }, [router.isReady, router.query?.tab]);
  const [actionMsg, setActionMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [patchDrafts, setPatchDrafts] = useState({});

  const loadReports = useCallback(async (status = statusFilter) => {
    setLoading(true);
    setError(null);
    try {
      const { response: res, redirected } = await adminFetch(`/api/admin/venue-reports?status=${encodeURIComponent(status)}&limit=100`, {
        redirectPath: '/admin/venue-reports',
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        setReports([]);
      } else {
        setReports(Array.isArray(json.reports) ? json.reports : []);
      }
    } catch (err) {
      setError(err?.message || 'Unable To Load Venue Reports');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const loadHygiene = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { response: res, redirected } = await adminFetch('/api/admin/directory-hygiene', {
        redirectPath: '/admin/venue-reports',
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        setHygiene(null);
      } else {
        if (!json.success || !Array.isArray(json.coordinate_collisions) ||
            !Array.isArray(json.stale_rooms) || !Array.isArray(json.review)) {
          throw new Error('Incomplete Directory Report');
        }
        setHygiene(json);
      }
    } catch (err) {
      setHygiene(null);
      setError(err?.message || 'Unable To Load Directory Hygiene Audit');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadGaps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { response: res, redirected } = await adminFetch('/api/admin/pnm-search-gaps?days=30&limit=100', {
        redirectPath: '/admin/venue-reports',
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        setGaps([]);
      } else {
        setGaps(Array.isArray(json.gaps) ? json.gaps : []);
      }
    } catch (err) {
      setError(err?.message || 'Unable To Load Search Coverage Gaps');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'reports') {
      loadReports(statusFilter);
    } else if (activeTab === 'hygiene') {
      loadHygiene();
    } else {
      loadGaps();
    }
  }, [activeTab, statusFilter, loadReports, loadHygiene, loadGaps]);

  const updatePatchDraft = (reportId, fieldKey, value) => {
    setPatchDrafts((prev) => ({
      ...prev,
      [reportId]: {
        ...(prev[reportId] || {}),
        [fieldKey]: value,
      },
    }));
  };

  const handleTriage = async (report, nextStatus) => {
    setBusyId(report.id);
    setError(null);
    setMfaNotice(null);
    setMfaRequiresEnroll(false);
    setActionMsg(null);

    const draft = patchDrafts[report.id] || {};
    const applyPatch = {};
    if (nextStatus === 'resolved') {
      for (const { key } of PATCH_FIELD_KEYS) {
        const val = String(draft[key] || '').trim();
        if (val) applyPatch[key] = val;
      }
    }

    try {
      const { response: res, redirected } = await adminFetch('/api/admin/venue-reports', {
        method: 'PATCH',
        redirectPath: '/admin/venue-reports',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report_id: report.id,
          status: nextStatus,
          ...(Object.keys(applyPatch).length > 0 ? { apply_venue_patch: applyPatch } : {}),
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json.requiresMfa) {
        setMfaRequiresEnroll(Boolean(json.requiresEnrollment));
        setMfaNotice(json.error || 'MFA Verification Is Required To Resolve Or Patch Venue Reports.');
        return;
      }
      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        return;
      }
      setActionMsg(
        nextStatus === 'resolved'
          ? `Resolved Report For ${report.venue_name || `Venue #${report.venue_id}`}${json.applied_venue_patch ? ' And Applied Venue Patch.' : '.'}`
          : `Dismissed Report For ${report.venue_name || `Venue #${report.venue_id}`}.`
      );
      await loadReports(statusFilter);
    } catch (err) {
      setError(err?.message || 'Triage Request Failed');
    } finally {
      setBusyId(null);
    }
  };

  const counts = hygiene?.counts || {};
  const issues = [...new Set((hygiene?.review || []).flatMap(room => room.issues))].sort();
  const issue = issues.includes(reviewFilter) ? reviewFilter : '';
  const queue = (hygiene?.review || []).filter(room => !issue || room.issues.includes(issue));

  return (
    <>
      <Head>
        <title>Venue Reports &amp; Directory Hygiene | Smarter.Poker</title>
      </Head>
      <main className={consoleStyles.surface} style={S.page}>
        <nav aria-label="Venue Operations Navigation" style={S.opsNav}>
          <Link href="/admin/venue-integrity" style={S.opsNavLink}>Venue Integrity</Link>
          <Link href="/admin/venue-reports" aria-current="page" style={{ ...S.opsNavLink, ...S.opsNavActive }}>Venue Reports &amp; Hygiene</Link>
          <Link href="/admin/venue-contributions" style={S.opsNavLink}>Venue Contributions</Link>
          <Link href="/hub/poker-near-me/map" style={S.opsNavLink}>Live Map</Link>
        </nav>
        <header style={S.header}>
        <div>
          <h1 style={S.h1}>Poker Near Me Operations Console</h1>
          <p style={S.sub}>
            Triage Player Venue Reports, Audit Directory Data Hygiene, And Track Zero-Result Search Demand.
          </p>
        </div>
        <button
          type="button"
          style={S.refreshBtn}
          onClick={() => {
            if (activeTab === 'reports') loadReports(statusFilter);
            else if (activeTab === 'hygiene') loadHygiene();
            else loadGaps();
          }}
        >
          Refresh View
        </button>
      </header>

      {router.isReady && <OrganizerInvites
        key={JSON.stringify([router.query?.inviteKind, router.query?.inviteId])}
        initialKind={router.query?.inviteKind}
        initialId={router.query?.inviteId}
      />}
      <VenuePhotoReview />
      <GameDiscovery />
      <nav style={S.tabRow} aria-label="Poker Near Me Admin Views">
        {[
          { id: 'reports', label: 'Venue Reports Triage' },
          { id: 'hygiene', label: 'Directory Hygiene Audit' },
          { id: 'gaps', label: 'Search Coverage Gaps' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => {
              setActionMsg(null);
              setMfaNotice(null);
              setActiveTab(tab.id);
            }}
            style={activeTab === tab.id ? S.tabBtnActive : S.tabBtn}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {mfaNotice && (
        <div className={consoleStyles.state} role="alert" style={S.warnBox}>
          <span>{mfaNotice}</span>{' '}
          <a
            href={mfaRequiresEnroll
              ? buildAdminMfaHref(true, '/admin/venue-reports')
              : '/auth/mfa?next=/admin/venue-reports&stepUp=1'}
            style={S.link}
          >
            {mfaRequiresEnroll ? 'Enroll 2FA' : 'Complete MFA Verification'}
          </a>
        </div>
      )}

      {actionMsg && (
        <div className={consoleStyles.state} role="status" style={S.okBox}>
          {actionMsg}
        </div>
      )}

      {error && (
        <div className={consoleStyles.state} role="alert" style={S.errBox}>
          {error}
        </div>
      )}

      {activeTab === 'reports' && (
        <section className={consoleStyles.panel} style={S.panel} aria-label="Venue Reports Triage">
          <div style={S.toolbar}>
            <div style={S.filterGroup}>
              {['open', 'resolved', 'dismissed', 'all'].map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                  style={statusFilter === st ? S.chipActive : S.chip}
                >
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>
            <span style={S.countMeta}>{reports.length} Report{reports.length === 1 ? '' : 's'}</span>
          </div>

          {loading ? (
            <div className={consoleStyles.state} role="status" style={S.muted}>
              Loading Venue Reports...
            </div>
          ) : reports.length === 0 ? (
            <div className={consoleStyles.state} role="status" style={S.muted}>
              No Venue Reports Match The Selected Filter.
            </div>
          ) : (
            <div style={S.cardList}>
              {reports.map((rep) => {
                const draft = patchDrafts[rep.id] || {};
                const isOpen = rep.status === 'open';
                const venueHref = rep.venue_slug
                  ? `/hub/venues/${encodeURIComponent(rep.venue_slug)}`
                  : `/hub/venues/${encodeURIComponent(rep.venue_id)}`;
                return (
                  <article key={rep.id} style={S.reportCard}>
                    <div style={S.reportHead}>
                      <div>
                        <a href={venueHref} target="_blank" rel="noopener noreferrer" style={S.venueLink}>
                          {rep.venue_name || `Venue #${rep.venue_id}`}
                        </a>
                        {rep.venue_state && <span style={S.stateTag}>{rep.venue_state}</span>}
                        <span style={S.fieldTag}>{rep.field || 'general'}</span>
                      </div>
                      <span style={rep.status === 'open' ? S.statusOpen : S.statusClosed}>
                        {String(rep.status || 'open').toUpperCase()}
                      </span>
                    </div>

                    <p style={S.detailsText}>{rep.details || 'No Additional Details Provided.'}</p>
                    <div style={S.metaLine}>
                      <span>Submitted: {fmtDate(rep.created_at)}</span>
                      {rep.tournament_ref && <span>Tournament Ref: {rep.tournament_ref}</span>}
                      {rep.resolved_at && <span>Resolved: {fmtDate(rep.resolved_at)}</span>}
                    </div>

                    {isOpen && (
                      <div style={S.patchBox}>
                        <div style={S.patchTitle}>Optional Verified Venue Patch (Applied On Resolve)</div>
                        <div style={S.patchGrid}>
                          {PATCH_FIELD_KEYS.map(({ key, label }) => (
                            <label key={key} style={S.patchField}>
                              <span style={S.patchLabel}>{label}</span>
                              <input
                                type="text"
                                value={draft[key] || ''}
                                onChange={(e) => updatePatchDraft(rep.id, key, e.target.value)}
                                placeholder={`Updated ${label}`}
                                style={S.input}
                              />
                            </label>
                          ))}
                        </div>
                        <div style={S.actionRow}>
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleTriage(rep, 'resolved')}
                            style={S.resolveBtn}
                          >
                            {busyId === rep.id ? 'Saving...' : 'Approve & Resolve'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleTriage(rep, 'dismissed')}
                            style={S.dismissBtn}
                          >
                            Dismiss Report
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'hygiene' && (
        <section className={consoleStyles.panel} style={S.panel} aria-label="Directory Hygiene Audit">
          {loading ? (
            <div className={consoleStyles.state} role="status" style={S.muted}>
              Running Directory Hygiene Audit...
            </div>
          ) : !hygiene ? (
            <div className={consoleStyles.state} role="status" style={S.muted}>
              Directory Hygiene Summary Unavailable.
            </div>
          ) : (
            <>
              <div style={S.metricGrid}>
                {[
                  { label: 'Listed Rooms', value: hygiene.total_rooms ?? 0 },
                  { label: 'Coord Collisions', value: counts.coordinate_collisions ?? 0 },
                  { label: 'Stale Rooms (>30d)', value: counts.stale_rooms ?? 0 },
                  { label: 'Invalid Websites', value: counts.invalid_website ?? 0 },
                  { label: 'Missing Hours', value: counts.missing_hours ?? 0 },
                  { label: 'Missing Logos', value: counts.missing_logo },
                  { label: 'Missing Pins', value: counts.missing_pin },
                  { label: 'Unknown Schedule Date', value: counts.unknown_schedule },
                  { label: 'Regional Only', value: counts.regional_only },
                  { label: 'Read Errors', value: counts.read_errors },
                  { label: 'Missing Phone', value: counts.missing_phone ?? 0 },
                ].map((m) => (
                  <div key={m.label} className={consoleStyles.metric} style={S.metricCard}>
                    <div style={S.metricLabel}>{m.label}</div>
                    <div style={S.metricValue}>{m.value}</div>
                  </div>
                ))}
              </div>

              <h2 style={S.h2}>Rooms To Review ({queue.length})</h2>
              <label>Filter By Issue{' '}
                <select value={issue} style={{ padding:10, minHeight:44, maxWidth:'100%', color:'#e6f4ff', background:'#0b2239', borderRadius:10 }}
                  onChange={event=>{setReviewFilter(event.target.value);setVisibleRooms(20);}}>
                  <option value="">All Issues</option>
                  {issues.map(label=><option key={label} value={label}>{label}</option>)}
                </select>
              </label>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:10,marginTop:14}}>
                {queue.slice(0,visibleRooms).map(room=>(
                  <Link href={'/hub/venues/'+encodeURIComponent(room.id)} key={room.id}
                    style={{...S.metricCard,display:'grid',gap:6,color:'#eef6ff',textDecoration:'none',background:'linear-gradient(155deg,#153754,#091728)',boxShadow:'inset 0 1px #6bbae74d,0 6px 16px #0003'}}>
                    <strong>{room.name}</strong>
                    <span style={S.muted}>{[room.city,room.state].filter(Boolean).join(', ')}</span>
                    <span style={{color:'#ffda95'}}>{room.issues.join(' · ')}</span>
                  </Link>
                ))}
              </div>
              {queue.length > visibleRooms && <button type="button" style={{...S.opsNavLink,minHeight:44}}
                onClick={()=>setVisibleRooms(value=>value+20)}>Show More Rooms</button>}

              <h2 style={S.h2}>Coordinate Collisions (&lt; 0.15 Miles)</h2>
              <div className={consoleStyles.tableWell} style={S.tableWell}>
                <table style={S.table}>
                  <thead>
                    <tr>
                      <th style={S.th}>Room A</th>
                      <th style={S.th}>Room B</th>
                      <th style={S.th}>State</th>
                      <th style={S.th}>Distance (Mi)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(hygiene.coordinate_collisions || []).length === 0 ? (
                      <tr><td colSpan={4} style={S.td}>No Coordinate Collisions Detected.</td></tr>
                    ) : (
                      hygiene.coordinate_collisions.map((c, idx) => (
                        <tr key={`${c.a?.id}-${c.b?.id}-${idx}`}>
                          <td style={S.td}>{c.a?.name} (#{c.a?.id})</td>
                          <td style={S.td}>{c.b?.name} (#{c.b?.id})</td>
                          <td style={S.td}>{c.a?.state || c.b?.state || '-'}</td>
                          <td style={S.td}>{c.distance_mi ?? '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <h2 style={S.h2}>Stale Schedule Checks (&gt; 30 Days)</h2>
              <div className={consoleStyles.tableWell} style={S.tableWell}>
                <table style={S.table}>
                  <thead>
                    <tr>
                      <th style={S.th}>Venue</th>
                      <th style={S.th}>Location</th>
                      <th style={S.th}>Days Stale</th>
                      <th style={S.th}>Last Scraped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(hygiene.stale_rooms || []).length === 0 ? (
                      <tr><td colSpan={4} style={S.td}>No Known Schedule Dates Older Than 30 Days.</td></tr>
                    ) : (
                      hygiene.stale_rooms.map((r) => (
                        <tr key={r.id}>
                          <td style={S.td}>{r.name} (#{r.id})</td>
                          <td style={S.td}>{[r.city, r.state].filter(Boolean).join(', ') || '-'}</td>
                          <td style={S.td}>{r.days_stale ?? '-'}</td>
                          <td style={S.td}>{fmtDate(r.last_scraped)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {activeTab === 'gaps' && (
        <section className={consoleStyles.panel} style={S.panel} aria-label="Search Coverage Gaps">
          {loading ? (
            <div className={consoleStyles.state} role="status" style={S.muted}>
              Loading Search Coverage Gaps...
            </div>
          ) : gaps.length === 0 ? (
            <div className={consoleStyles.state} role="status" style={S.muted}>
              No Zero-Result Search Gaps Recorded In The Last 30 Days.
            </div>
          ) : (
            <div className={consoleStyles.tableWell} style={S.tableWell}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Query</th>
                    <th style={S.th}>Surface</th>
                    <th style={S.th}>City / State</th>
                    <th style={S.th}>Searches</th>
                    <th style={S.th}>Last Seen</th>
                  </tr>
                </thead>
                <tbody>
                  {gaps.map((g, idx) => (
                    <tr key={`${g.query_norm || 'gap'}-${idx}`}>
                      <td style={S.td}>{g.query_norm || '(Filter Only)'}</td>
                      <td style={S.td}>{g.surface || 'lobby'}</td>
                      <td style={S.td}>{[g.city, g.state].filter(Boolean).join(', ') || '-'}</td>
                      <td style={S.td}>{g.search_count ?? 1}</td>
                      <td style={S.td}>{fmtDate(g.last_seen_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
    </>
  );
}

const S = {
  page: {
    maxWidth: 1120,
    margin: '0 auto',
    padding: '24px 16px 48px',
    color: '#e2e8f0',
    fontSize: 14,
  },
  opsNav: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  opsNavLink: {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.28)',
    background: '#0f172a',
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: 700,
    textDecoration: 'none',
  },
  opsNavActive: {
    borderColor: '#38bdf8',
    background: '#0c4a6e',
    color: '#f8fafc',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  h1: { margin: 0, fontSize: 22, fontWeight: 800, color: '#f8fafc' },
  h2: { margin: '20px 0 10px', fontSize: 16, fontWeight: 700, color: '#7dd3fc' },
  sub: { margin: '6px 0 0', fontSize: 13, color: '#94a3b8' },
  refreshBtn: {
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid rgba(56, 189, 248, 0.45)',
    background: '#0f172a',
    color: '#38bdf8',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  tabRow: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  tabBtn: {
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.25)',
    background: '#111827',
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  tabBtnActive: {
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid #38bdf8',
    background: '#0c4a6e',
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  panel: { padding: 16, borderRadius: 8 },
  toolbar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  filterGroup: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 36,
    padding: '0 12px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.28)',
    background: '#0f172a',
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
  },
  chipActive: {
    minHeight: 36,
    padding: '0 12px',
    borderRadius: 6,
    border: '1px solid #38bdf8',
    background: 'rgba(56, 189, 248, 0.18)',
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },
  countMeta: { fontSize: 13, color: '#94a3b8', fontWeight: 600 },
  muted: { padding: 16, fontSize: 13, color: '#94a3b8' },
  okBox: {
    padding: 12,
    marginBottom: 12,
    borderRadius: 6,
    background: 'rgba(22, 101, 52, 0.25)',
    border: '1px solid #166534',
    color: '#bbf7d0',
    fontSize: 13,
  },
  warnBox: {
    padding: 12,
    marginBottom: 12,
    borderRadius: 6,
    background: 'rgba(113, 63, 18, 0.35)',
    border: '1px solid #713f12',
    color: '#e2e8f0',
    fontSize: 13,
  },
  errBox: {
    padding: 12,
    marginBottom: 12,
    borderRadius: 6,
    background: 'rgba(153, 27, 27, 0.28)',
    border: '1px solid #991b1b',
    color: '#fecaca',
    fontSize: 13,
  },
  link: { color: '#38bdf8', fontWeight: 700, textDecoration: 'underline' },
  cardList: { display: 'flex', flexDirection: 'column', gap: 12 },
  reportCard: {
    background: '#0f172a',
    border: '1px solid rgba(148, 163, 184, 0.22)',
    borderRadius: 8,
    padding: 14,
  },
  reportHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  venueLink: { color: '#38bdf8', fontWeight: 700, fontSize: 15, textDecoration: 'none', marginRight: 8 },
  stateTag: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 4,
    background: 'rgba(148, 163, 184, 0.16)',
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: 600,
    marginRight: 8,
  },
  fieldTag: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 4,
    background: 'rgba(56, 189, 248, 0.16)',
    color: '#7dd3fc',
    fontSize: 12,
    fontWeight: 600,
  },
  statusOpen: {
    padding: '2px 10px',
    borderRadius: 12,
    background: '#166534',
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 700,
  },
  statusClosed: {
    padding: '2px 10px',
    borderRadius: 12,
    background: '#334155',
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: 700,
  },
  detailsText: { margin: '6px 0 10px', fontSize: 14, color: '#f1f5f9', lineHeight: 1.5 },
  metaLine: { display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, color: '#94a3b8' },
  patchBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTop: '1px solid rgba(148, 163, 184, 0.16)',
  },
  patchTitle: { fontSize: 12, fontWeight: 700, color: '#7dd3fc', marginBottom: 8 },
  patchGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: 8,
    marginBottom: 10,
  },
  patchField: { display: 'flex', flexDirection: 'column', gap: 4 },
  patchLabel: { fontSize: 12, color: '#94a3b8', fontWeight: 600 },
  input: {
    minHeight: 36,
    padding: '6px 10px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.3)',
    background: '#020617',
    color: '#f8fafc',
    fontSize: 13,
  },
  actionRow: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  resolveBtn: {
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid #22c55e',
    background: '#166534',
    color: '#ffffff',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  dismissBtn: {
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.35)',
    background: '#1e293b',
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  metricGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: 10,
  },
  metricCard: { padding: 12, borderRadius: 8 },
  metricLabel: { fontSize: 12, color: '#94a3b8', fontWeight: 600 },
  metricValue: { fontSize: 22, color: '#f8fafc', fontWeight: 800, marginTop: 4 },
  tableWell: { marginTop: 8 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: {
    textAlign: 'left',
    padding: '10px 10px',
    borderBottom: '1px solid rgba(148, 163, 184, 0.25)',
    color: '#7dd3fc',
    fontWeight: 700,
  },
  td: {
    padding: '10px 10px',
    borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
    color: '#e2e8f0',
  },
};
