import Head from 'next/head';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from '../../styles/VenueIntegrityConsole.module.css';
import { getSessionToken } from '../../src/lib/authUtils';
import { adminFetch, buildAdminMfaHref, readLocalAccessToken } from '../../src/lib/admin/adminClientFetch';
import { VENUE_INTEGRITY_QUEUE, pacedTimeout } from '../../src/lib/requestPace/pacedRouteBudget.mjs';

export async function getServerSideProps() {
  // A fixture-backed render path for local visual regression. It is impossible
  // to enable in production and never bypasses the API's real admin/MFA gate.
  if (process.env.NODE_ENV === 'development' && process.env.PNM_INTEGRITY_PREVIEW === '1') {
    const [{ default: snapshot }, { signalDetails }, { buildVenueIntegrityStateRows }] = await Promise.all([
      import('../../data/poker-venue-directory-snapshot.json'),
      import('../../src/lib/poker-near-me/venueIntegrityOperations'),
      import('../../src/lib/poker-near-me/venueIntegrityState'),
    ]);
    const venues = snapshot.venues || [];
    const index = new Map(venues.map(venue => [venue.id, venue]));
    const records = buildVenueIntegrityStateRows(venues).filter(row => row.active);
    const issues = records.map(row => {
      const venue = index.get(row.venue_id);
      return { ...row, ...venue, revision: row.revision || null, ...signalDetails(row, venue, 'all') };
    });
    const summary = { input: records.length, actionable: records.filter(row => row.primary_issue).length };
    for (const [key] of FILTERS) {
      summary[key] = issues.filter(row => row.issue_types.includes(key)).length;
    }
    return {
      props: {
        previewQueue: {
          summary, issues,
          recentCorrections: [],
          generatedAt: new Date().toISOString(),
        },
      },
    };
  }
  return { props: { previewQueue: null } };
}

const FILTERS = [
  ['all', 'Indexed Issues', 'Records To Review'],
  ['unmapped', 'Off Map', 'Location Check'],
  ['conflict', 'State Conflicts', 'Outside Boundary'],
  ['missing', 'Missing Pins', 'Need Coordinates'],
  ['unverified', 'Unverified', 'Boundary Pending'],
  ['duplicate', 'Duplicate Rows', 'Identity Groups'],
  ['incomplete', 'Incomplete', 'Directory Fields'],
  ['logo', 'Missing Logo', 'Source Logo URL'],
  ['hours', 'Missing Hours', 'No Hours Listed'],
  ['feed', 'Feed Errors', 'Scrape Failed'],
  ['stale', 'Stale Sources', 'Over 30 Days Or Undated'],
];

const MISSING_FIELD_FILTERS = [
  ['photo', 'Missing Photo'],
  ['phone', 'Missing Phone'],
  ['website', 'Missing Website'],
  ['address', 'Missing Address'],
];

function readAccessToken() {
  try {
    const sharedToken = typeof getSessionToken === 'function' ? getSessionToken() : null;
    if (sharedToken) return sharedToken;
    return readLocalAccessToken();
  } catch (_error) {
    return null;
  }
}

function issueLabel(type) {
  return ({ hours: 'Hours', logo: 'Logo', feed: 'Feed Error', unmapped: 'Off Map', conflict: 'Held', missing: 'Missing', duplicate: 'Duplicate', unverified: 'Boundary pending', incomplete: 'Incomplete', stale: 'Stale source' })[type] || type;
}

function formatAge(value) {
  if (!value) return 'revision unavailable';
  const recorded = new Date(value).getTime();
  if (!Number.isFinite(recorded) || recorded > Date.now()) return 'time unavailable';
  const minutes = Math.round((Date.now() - recorded) / 60000);
  if (minutes < 1) return 'updated just now';
  if (minutes < 60) return `updated ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `updated ${hours}h ago`;
  return `updated ${Math.round(hours / 24)}d ago`;
}

function formFromIssue(issue) {
  return {
    address: issue?.address || '',
    city: issue?.city || '',
    state: issue?.state || '',
    latitude: issue?.latitude ?? '',
    longitude: issue?.longitude ?? '',
    phone: issue?.phone || '',
    website: issue?.website || '',
    profile_photo_url: issue?.profile_photo_url || '',
    cover_photo_url: issue?.cover_photo_url || '',
    logo_url: issue?.logo_url || '',
    source_url: '',
    confidence: '0.85',
    canonical_venue_id: '',
    reason: '',
  };
}

export default function VenueIntegrityConsole({ previewQueue = null }) {
  const [state, setState] = useState(previewQueue
    ? { loading: false, error: '', ...previewQueue }
    : { loading: true, error: '', summary: null, issues: [], recentCorrections: [], recentEnrichments: [], recentRetirements: [], pagination: null, generatedAt: null });
  const [status, setStatus] = useState('all');
  const requestNumber = useRef(0);
  const correctionPanel = useRef(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(formFromIssue(null));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [needsMfaAction, setNeedsMfaAction] = useState(false);
  const [needsMfaEnroll, setNeedsMfaEnroll] = useState(false);

  const loadQueue = useCallback(async ({ preserveSelection = null, page = 1 } = {}) => {
    const request = ++requestNumber.current;
    if (!preserveSelection) setSelected(null);
    setState((current) => ({ ...current, loading: true, error: '' }));
    try {
      const params = new URLSearchParams({ pageSize: '100', page: String(page), status });
      if (search.trim()) params.set('search', search.trim());
      const { response, redirected } = await adminFetch(`/api/admin/venue-integrity?${params}`, {
        redirectPath: '/admin/venue-integrity',
      });
      if (redirected) return;
      if (!response) throw new Error('Registry Request Unavailable. Reload The Queue To Check Its Status.');
      const payload = await response.json().catch(() => ({}));
      if (request !== requestNumber.current) return;
      if (!response.ok || !payload.summary || !Array.isArray(payload.issues)) {
        throw new Error(payload.error || `Queue request failed (${response.status})`);
      }
      const nextIssues = payload.issues;
      setState({
        loading: false,
        error: '',
        summary: payload.summary,
        issues: nextIssues,
        recentCorrections: payload.recent_corrections || [],
        recentEnrichments: payload.recent_enrichments || [],
        recentRetirements: payload.recent_retirements || [],
        pagination: payload.pagination || null,
        generatedAt: payload.generated_at,
      });
      const refreshed = nextIssues.find(item => preserveSelection != null &&
        String(item.id) === String(preserveSelection)) || null;
      setSelected(refreshed);
      setForm(formFromIssue(refreshed));
    } catch (error) {
      if (request !== requestNumber.current) return;
      setSelected(null);
      setState((current) => ({ ...current, summary: null, issues: [], pagination: null, generatedAt: null,
        recentCorrections: [], recentEnrichments: [], recentRetirements: [], loading: false, error: error?.message || 'Unable to load venue integrity queue' }));
    }
  }, [search, status]);

  useEffect(() => {
    if (previewQueue) return undefined;
    const timer = pacedTimeout(VENUE_INTEGRITY_QUEUE, () => loadQueue(), 250);
    return () => {
      clearTimeout(timer);
      requestNumber.current++;
    };
  }, [loadQueue, previewQueue]);

  const visibleIssues = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!previewQueue) return state.issues;
    return state.issues.filter(issue => {
      if (status === 'all' && !issue.primary_issue) return false;
      const field = status === 'photo' ? 'artwork' : status;
      if (status !== 'all' && !(issue.issue_types || [issue.issue_type]).includes(status)
          && !issue.missing_fields?.includes(field)) return false;
      return !term || [issue.id, issue.name, issue.address, issue.city, issue.state]
        .some(value => String(value ?? '').toLowerCase().includes(term));
    }).map(issue => issue.issue_types?.includes(status) ? { ...issue, issue_type: status } : issue);
  }, [previewQueue, search, state.issues, status]);

  function switchQueue(nextStatus, nextSearch) {
    if (status === nextStatus && search === nextSearch) return;
    requestNumber.current++;
    setSelected(null);
    setForm(formFromIssue(null));
    setNotice('');
    if (!previewQueue) setState(current => ({ ...current, loading: true, error: '', pagination: null }));
    setStatus(nextStatus);
    setSearch(nextSearch);
  }

  function selectIssue(issue) {
    setSelected(issue);
    setForm(formFromIssue(issue));
    correctionPanel.current?.focus({preventScroll:true});
    correctionPanel.current?.scrollIntoView({block:'nearest'});
    setNotice('');
  }

  function recordChange(payload, message) {
    setSelected(null);
    setForm(formFromIssue(null));
    setNotice(payload.index_current === false
      ? 'Saved. The Queue Could Not Refresh. Use Rescan Registry Before Making Further Changes.'
      : message);
  }

  async function submitCorrection(event) {
    event.preventDefault();
    if (!selected || state.loading || saving || selected.issue_type === 'duplicate' || previewQueue) return;
    setSaving(true);
    setNotice('');
    try {
      const { response, redirected } = await adminFetch('/api/admin/venue-integrity', {
        method: 'PATCH',
        redirectPath: '/admin/venue-integrity',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          expected_revision: selected.revision,
          ...form,
        }),
      });
      if (redirected) return;
      if (!response) throw new Error('Registry Request Unavailable. Reload The Queue To Check Its Status.');
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.requiresMfa) {
          setNeedsMfaAction(true);
          setNeedsMfaEnroll(Boolean(payload.requiresEnrollment));
          throw new Error('MFA verification is required before venue data can be changed. Complete the admin challenge, then retry.');
        }
        throw new Error(payload.error || `Correction failed (${response.status})`);
      }
      setNeedsMfaAction(false);
      setNeedsMfaEnroll(false);
      recordChange(payload, `${selected.name} is now ${payload.location_quality?.status || 'verified'} and eligible for the next directory refresh.`);
      await loadQueue();
    } catch (error) {
      setNotice(error?.message || 'Correction could not be applied');
    } finally {
      setSaving(false);
    }
  }

  async function submitEnrichment(event) {
    event.preventDefault();
    if (!selected || state.loading || saving || previewQueue) return;
    setSaving(true);
    setNotice('');
    try {
      const { response, redirected } = await adminFetch('/api/admin/venue-integrity', {
        method: 'PUT',
        redirectPath: '/admin/venue-integrity',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selected.id, expected_revision: selected.revision, ...form }),
      });
      if (redirected) return;
      if (!response) throw new Error('Registry Request Unavailable. Reload The Queue To Check Its Status.');
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.requiresMfa) {
          setNeedsMfaAction(true);
          setNeedsMfaEnroll(Boolean(payload.requiresEnrollment));
          throw new Error('MFA enrollment and verification are required before source-backed venue data can be changed.');
        }
        throw new Error(payload.error || `Enrichment failed (${response.status})`);
      }
      setNeedsMfaAction(false);
      setNeedsMfaEnroll(false);
      recordChange(payload, `${selected.name} enrichment was applied and recorded with source evidence.`);
      await loadQueue();
    } catch (error) {
      setNotice(error?.message || 'Enrichment could not be applied');
    } finally {
      setSaving(false);
    }
  }

  async function retireDuplicate() {
    if (!selected || state.loading || saving || previewQueue || !selected.related_ids?.some(id => String(id) === form.canonical_venue_id)) return;
    setSaving(true);
    setNotice('');
    try {
      const { response, redirected } = await adminFetch('/api/admin/venue-integrity', {
        method: 'POST',
        redirectPath: '/admin/venue-integrity',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'retire_duplicate', id: selected.id,
          canonical_venue_id: form.canonical_venue_id,
          expected_revision: selected.revision, reason: form.reason,
        }),
      });
      if (redirected) return;
      if (!response) throw new Error('Registry Request Unavailable. Reload The Queue To Check Its Status.');
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.requiresMfa) {
          setNeedsMfaAction(true);
          setNeedsMfaEnroll(Boolean(payload.requiresEnrollment));
          throw new Error('MFA enrollment and verification are required before a duplicate can be retired.');
        }
        throw new Error(payload.error || `Duplicate retirement failed (${response.status})`);
      }
      setNeedsMfaAction(false);
      setNeedsMfaEnroll(false);
      recordChange(payload, `Venue ${selected.id} now permanently redirects to canonical venue ${form.canonical_venue_id}.`);
      await loadQueue();
    } catch (error) {
      setNotice(error?.message || 'Duplicate retirement could not be applied');
    } finally {
      setSaving(false);
    }
  }

  async function refreshIndex() {
    setSaving(true);
    setNotice('');
    try {
      const { response, redirected } = await adminFetch('/api/admin/venue-integrity', {
        method: 'POST',
        credentials: 'include',
        redirectPath: '/admin/venue-integrity',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh' }),
      });
      if (redirected) return;
      if (!response) throw new Error('Registry Request Unavailable. Reload The Queue To Check Its Status.');
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (payload.requiresMfa) {
          setNeedsMfaAction(true);
          setNeedsMfaEnroll(Boolean(payload.requiresEnrollment));
          throw new Error('MFA enrollment and verification are required before the registry can be rescanned.');
        }
        throw new Error(payload.error || `Registry refresh failed (${response.status})`);
      }
      setNeedsMfaAction(false);
      setNeedsMfaEnroll(false);
      setNotice(`${payload.refreshed || 0} venue signals were re-indexed.`);
      await loadQueue();
    } catch (error) {
      setNotice(error?.message || 'Registry refresh could not be completed');
    } finally {
      setSaving(false);
    }
  }

  const summary = state.summary || {};
  const queueLabel = [...FILTERS, ...MISSING_FIELD_FILTERS].find(([key]) => key === status)?.[1];
  const isDuplicate = selected?.issue_type === 'duplicate';
  const needsLocation = !!selected?.issue_types?.some((type) => ['conflict', 'missing', 'unverified'].includes(type));
  const needsEnrichment = !!selected?.issue_types?.some((type) => ['incomplete', 'stale', 'logo'].includes(type));
  const matched = state.pagination?.total ?? visibleIssues.length;
  const recentEnrichments = state.recentEnrichments || [];
  const recentRetirements = state.recentRetirements || [];

  return (
    <>
      <Head>
        <title>Venue Signal Operations | Smarter.Poker</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <main className={styles.page}>
        <header className={styles.hero}>
          <div className={styles.heroImage} aria-hidden="true" />
          <div className={styles.heroGrid} aria-hidden="true" />
          <div className={styles.heroContent}>
            <a className={styles.eyebrow} href="/hub/poker-near-me/map">Poker Near Me / Signal Control</a>
            <div className={styles.heroCopy}>
              <div>
                <h1>Venue Integrity Operations</h1>
                <p>Choose A Queue To See Matching Rooms. Counts Overlap When A Room Has Several Issues.</p>
                <nav className={styles.opsNav} aria-label="Venue Operations Navigation">
                  <a className={`${styles.opsNavLink} ${styles.opsNavActive}`} href="/admin/venue-integrity" aria-current="page">Venue Integrity</a>
                  <a className={styles.opsNavLink} href="/admin/venue-reports">Venue Reports &amp; Hygiene</a>
                  <a className={styles.opsNavLink} href="/admin/venue-contributions">Venue Contributions</a>
                  <a className={styles.opsNavLink} href="/hub/poker-near-me/map">Live Map</a>
                </nav>
              </div>
              <div className={styles.livePlate} data-queue-health={state.summary && !summary.actionable ? 'clear' : 'attention'}>
                <span className={styles.liveDot} />
                <div><strong>{summary.input ?? (state.error ? 'N/A' : '…')}</strong><small>Active Registry Records</small></div>
              </div>
            </div>
          </div>
        </header>

        <section className={styles.console}>
          <div className={styles.metricRail} role="group" aria-label="Venue integrity summary">
            {FILTERS.map(([key, label, detail]) => {
              const total = summary[key === 'all' ? 'actionable' : key];
              const detailText = key === 'duplicate' && summary.duplicate_groups != null
                ? summary.duplicate_groups + ' ' + detail : detail;
              return (
                <button type="button" key={key} aria-pressed={status === key} disabled={saving}
                  onClick={() => switchQueue(key, '')}>
                  <small>{label}</small><strong>{total ?? (state.error ? 'N/A' : '…')}</strong><span>{detailText}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.toolbar}>
            <label className={styles.search}>
              <span>Search</span>
              <input disabled={saving} value={search} onChange={(event) => switchQueue(status, event.target.value)} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (search)) { e.preventDefault(); e.stopPropagation(); switchQueue(status, ''); } }} placeholder="Venue, city, state or ID" />
            </label>
            {!previewQueue && <button type="button" className={styles.refresh} onClick={() => loadQueue({ preserveSelection: selected?.id, page: state.pagination?.page || 1 })} disabled={state.loading || saving}>Reload Queue</button>}
            {!previewQueue && <button type="button" className={styles.refresh} onClick={refreshIndex} disabled={saving || state.loading}>Rescan Registry</button>}
          </div>
            <div className={styles.toolbar} style={{ marginTop: '-6px' }} role="group" aria-label="Filter by missing directory fields">
              <div className={styles.segmented}>
                {MISSING_FIELD_FILTERS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={status === value ? styles.activeSegment : ''}
                    aria-pressed={status === value}
                    disabled={saving}
                    onClick={() => switchQueue(status === value ? 'all' : value, '')}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <a className={styles.refresh} href="/admin/venue-reports?tab=hygiene">Open Hygiene Audit ↗</a>
            </div>

          {state.error && <div className={styles.error} role="alert">{state.error}</div>}
          {notice && (
            <div className={styles.notice} role="status">
              <span>{notice}</span>
              {needsMfaAction && (
                <>
                  {' '}
                  <a
                    href={needsMfaEnroll
                      ? buildAdminMfaHref(true, '/admin/venue-integrity')
                      : '/auth/mfa?next=%2Fadmin%2Fvenue-integrity&stepUp=1'}
                    style={{ color: '#7dd3fc', fontWeight: 700, textDecoration: 'underline' }}
                  >
                    {needsMfaEnroll ? 'Set Up Admin 2FA' : 'Complete Admin MFA Verification'}
                  </a>
                </>
              )}
            </div>
          )}

          <div className={styles.workspace}>
            <section className={styles.queue} aria-label="Venue remediation queue">
              <div className={styles.panelHeader}>
                <div aria-live="polite"><span>{queueLabel}</span><strong>{state.loading ? 'Loading' : state.error ? 'Unavailable' : matched + (matched === 1 ? ' Match' : ' Matches')}</strong></div>
                <small>{state.generatedAt ? `Loaded ${formatAge(state.generatedAt).replace('updated ', '')}` : ''}</small>
              </div>
              <div className={styles.queueList}>
                {state.loading && <div className={styles.empty}>Scanning Venue Boundaries And Identity Keys…</div>}
                {!state.loading && !state.error && visibleIssues.length === 0 && (
                  <div className={styles.empty}>
                    <strong>No Matching Venues</strong>
                    {(status !== 'all' || search) && <button type="button" className={styles.refresh} onClick={() => switchQueue('all', '')}>Show Indexed Issues</button>}
                  </div>
                )}
                {!state.loading && visibleIssues.map((issue) => (
                  <button
                    type="button"
                    key={`${issue.issue_type}-${issue.id}`}
                    className={`${styles.issue} ${selected?.id === issue.id ? styles.selectedIssue : ''}`}
                    disabled={saving} onClick={() => selectIssue(issue)}
                    aria-pressed={selected?.id === issue.id}
                  >
                    <span className={`${styles.issueCode} ${styles[issue.issue_type]}`}>{issueLabel(issue.issue_type)}</span>
                    <span className={styles.issueIdentity}>
                      <strong>{issue.name}</strong>
                      <small>{issue.city || 'Unknown city'}, {issue.state || '-'} · ID {issue.id}</small>
                      <small>{(issue.issue_types || [issue.issue_type]).map(issueLabel).join(' · ')}{issue.missing_fields?.length ? ` · Missing ${issue.missing_fields.join(', ')}` : ''}</small>
                    </span>
                    <span className={styles.issueSignal}>
                      <strong>{issue.latitude ?? '-'}</strong>
                      <small>{issue.longitude ?? '-'}</small>
                    </span>
                    <span className={styles.chevron} aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
              {state.pagination?.pages > 1 && (
                <div className={styles.toolbar} aria-label="Queue pagination">
                  <button type="button" className={styles.refresh} disabled={state.loading || saving || state.pagination.page <= 1} onClick={() => loadQueue({ page: state.pagination.page - 1 })}>Previous</button>
                  <span>Page {state.pagination.page} Of {state.pagination.pages} · {state.pagination.total} Records</span>
                  <button type="button" className={styles.refresh} disabled={state.loading || saving || state.pagination.page >= state.pagination.pages} onClick={() => loadQueue({ page: state.pagination.page + 1 })}>Next</button>
                </div>
              )}
            </section>

            <aside ref={correctionPanel} tabIndex={-1} className={styles.repair} aria-label="Correction workspace">
              <div className={styles.panelHeader}>
                <div><span>Correction Bay</span><strong>{selected ? `Venue ${selected.id}` : 'Standby'}</strong></div>
                <small>{selected ? formatAge(selected.revision) : 'Select a signal'}</small>
              </div>
              {!selected && (
                <div className={styles.repairStandby}>

                  <strong>Select A Queue Record</strong>
                  <p>Inspect Its Source Coordinates, Then Apply A Boundary-Verified Correction With A Permanent Audit Reason.</p>
                </div>
              )}
              {selected && isDuplicate && (
                <div className={styles.duplicatePanel}>
                  <span className={styles.issueCode}>Identity Merge</span>
                  <h2>{selected.name}</h2>
                  <p>This Row Shares Its Normalized Identity With {selected.related_ids?.length || 0} Source Record(S). Retirement Preserves Every Referenced Schedule, Claim And Review, Suppresses This Alias, And Installs A Permanent Canonical Redirect.</p>
                  <div className={styles.related}>
                    {(selected.related_ids || []).map(id => <a key={id} href={`/hub/venues/${id}`} target="_blank" rel="noreferrer">Compare Venue {id} ↗</a>)}
                  </div>
                  <label><span>Canonical Venue ID</span><input inputMode="numeric" value={form.canonical_venue_id} onChange={(event) => setForm({ ...form, canonical_venue_id: event.target.value })} /></label>
                  <label><span>Audit Reason</span><textarea required minLength={12} maxLength={500} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Compared source identities and selected the canonical record…" /></label>
                  <button className={styles.commit} type="button" onClick={retireDuplicate} disabled={previewQueue != null || state.loading || saving || !selected.revision || !selected.related_ids?.some(id => String(id) === form.canonical_venue_id) || form.reason.trim().length < 12}>{saving ? 'Retiring alias…' : 'Retire into canonical venue'}</button>
                  <a href={`/hub/venues/${selected.id}`} target="_blank" rel="noreferrer">Inspect Public Venue ↗</a>
                </div>
              )}
              {selected && !isDuplicate && (
                <div className={styles.form}>
                  <div className={styles.formTitle}>
                    <div><span className={`${styles.issueCode} ${styles[selected.issue_type]}`}>{issueLabel(selected.issue_type)}</span><h2>{selected.name}</h2></div>
                    <a href={`/hub/venues/${selected.id}`} target="_blank" rel="noreferrer">Public Record ↗</a>
                  </div>
                  <div className={styles.safetyNote}>
                    <span>Index Check</span> {formatAge(selected.assessed_at)}.
                    {selected.last_scraped_at && <p>Last Scrape {formatAge(selected.last_scraped_at).replace('updated ', '')}</p>}
                    {selected.location_reason && <p>{selected.location_reason}</p>}
                    {selected.issue_types?.includes('feed') && <p>Scrape Failed. Check The Venue Source Before Relying On Its Schedule.</p>}
                    {selected.issue_types?.includes('hours') && <p>Hours Are Missing. Confirm Weekday And Weekend Hours With The Room.</p>}
                    <a className={styles.opsNavLink} href="/admin/venue-reports?tab=gaps">Review Directory Gaps</a>
                  </div>
                  {needsLocation && (
                    <form className={styles.form} onSubmit={submitCorrection}>
                      <label><span>Street Address</span><input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} autoComplete="street-address" /></label>
                      <div className={styles.formRow}>
                        <label><span>City</span><input required value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></label>
                        <label className={styles.stateField}><span>State</span><input required maxLength={2} value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value.toUpperCase() })} /></label>
                      </div>
                      <div className={styles.formRow}>
                        <label><span>Latitude</span><input required inputMode="decimal" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /></label>
                        <label><span>Longitude</span><input required inputMode="decimal" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></label>
                      </div>
                      <label><span>Location Audit Reason</span><textarea required minLength={12} maxLength={500} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Boundary source checked and reason for correction…" /></label>
                      <div className={styles.safetyNote}><span>Atomic Write</span> The Venue Revision Is Checked Again Before Coordinates Change. Every Correction Stores Before/After Evidence And The Acting Admin.</div>
                      <button className={styles.commit} type="submit" disabled={previewQueue != null || state.loading || saving || form.reason.trim().length < 12 || !selected.revision}>{saving ? 'Verifying and applying…' : 'Verify boundary & commit'}</button>
                    </form>
                  )}
                  {needsEnrichment && (
                    <form className={styles.form} onSubmit={submitEnrichment}>
                      <div className={styles.safetyNote}><span>Source-Backed Enrichment</span> Missing Fields: {selected.missing_fields?.join(', ') || 'source freshness verification'}.</div>
                      <div className={styles.formRow}>
                        <label><span>Phone</span><input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} autoComplete="tel" /></label>
                        <label><span>Website</span><input value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} autoComplete="url" /></label>
                      </div>
                      <label><span>Profile Artwork URL</span><input value={form.profile_photo_url} onChange={(event) => setForm({ ...form, profile_photo_url: event.target.value })} /></label>
                      <label><span>Cover Artwork URL</span><input value={form.cover_photo_url} onChange={(event) => setForm({ ...form, cover_photo_url: event.target.value })} /></label>
                      <label><span>Logo URL</span><input value={form.logo_url} onChange={(event) => setForm({ ...form, logo_url: event.target.value })} /></label>
                      <div className={styles.formRow}>
                        <label><span>Evidence URL</span><input required value={form.source_url} onChange={(event) => setForm({ ...form, source_url: event.target.value })} /></label>
                        <label><span>Confidence (0-1)</span><input required inputMode="decimal" value={form.confidence} onChange={(event) => setForm({ ...form, confidence: event.target.value })} /></label>
                      </div>
                      <label><span>Enrichment Audit Reason</span><textarea required minLength={12} maxLength={500} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Official source reviewed and fields verified…" /></label>
                      <button className={styles.commit} type="submit" disabled={previewQueue != null || state.loading || saving || !selected.revision || !form.source_url || form.reason.trim().length < 12}>{saving ? 'Recording evidence…' : 'Apply enrichment with evidence'}</button>
                    </form>
                  )}
                </div>
              )}
            </aside>
          </div>

          {state.summary && <>
          <section className={styles.history} aria-label="Recent venue integrity corrections">
            <div className={styles.panelHeader}>
              <div><span>Immutable Audit Trail</span><strong>Recent Verified Corrections</strong></div>
              <small>{state.recentCorrections.length} Retained In View</small>
            </div>
            <div className={styles.historyList}>
              {state.recentCorrections.length === 0 && <div className={styles.historyEmpty}>No Operator Corrections Have Been Recorded Yet.</div>}
              {state.recentCorrections.map((correction) => (
                <article key={correction.id} className={styles.historyItem}>
                  <span className={styles.historyStatus}>{correction.integrity_status}</span>
                  <div><strong>Venue {correction.venue_id}</strong><p>{correction.reason}</p></div>
                  <time dateTime={correction.created_at}>{formatAge(correction.created_at)}</time>
                </article>
              ))}
            </div>
          </section>
          <section className={styles.history} aria-label="Recent venue directory operations">
            <div className={styles.panelHeader}>
              <div><span>Source Provenance</span><strong>Enrichment And Canonical History</strong></div>
              <small>{recentEnrichments.length + recentRetirements.length} Retained In View</small>
            </div>
            <div className={styles.historyList}>
              {recentEnrichments.length === 0 && recentRetirements.length === 0 && <div className={styles.historyEmpty}>No Directory Enrichment Or Duplicate Retirement Has Been Recorded Yet.</div>}
              {recentEnrichments.map((entry) => (
                <article key={entry.id} className={styles.historyItem}>
                  <span className={styles.historyStatus}>Enriched</span>
                  <div><strong>Venue {entry.venue_id}</strong><p>{entry.reason} · Confidence {entry.confidence}</p></div>
                  <time dateTime={entry.created_at}>{formatAge(entry.created_at)}</time>
                </article>
              ))}
              {recentRetirements.map((entry) => (
                <article key={entry.id} className={styles.historyItem}>
                  <span className={styles.historyStatus}>Redirected</span>
                  <div><strong>Venue {entry.retired_venue_id} → {entry.canonical_venue_id}</strong><p>{entry.reason}</p></div>
                  <time dateTime={entry.created_at}>{formatAge(entry.created_at)}</time>
                </article>
              ))}
            </div>
          </section>
          </>}
        </section>
      </main>
    </>
  );
}
