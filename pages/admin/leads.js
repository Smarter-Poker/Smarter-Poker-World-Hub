/**
 * /admin/leads — Owner-Only Facebook Leads CRM & Conversion Dashboard
 *
 * Client-rendered shell (same auth pattern as /admin/auth-health) calling
 * /api/admin/leads with the Bearer token from localStorage.
 * Shows live account & VIP conversion rates overall and per ad, tappable
 * phone/SMS/email links, inline status/notes editing, and one-click CSV export.
 */
import Head from 'next/head';
import { useCallback, useEffect, useMemo, useState } from 'react';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';

const STATUS_OPTIONS = ['new', 'contacted', 'joined', 'bad_number', 'archived'];

function decodeJwtExpMs(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? atob(base64) : '';
    const payload = JSON.parse(json || '{}');
    return Number.isFinite(payload?.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function readLocalAccessToken() {
  try {
    return JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || null;
  } catch {
    return null;
  }
}

async function resolveFreshAccessToken(forceRefresh = false) {
  const localToken = readLocalAccessToken();
  const expMs = localToken ? decodeJwtExpMs(localToken) : null;
  const isFresh = Boolean(localToken && (!expMs || expMs - Date.now() > 60_000));
  if (!forceRefresh && isFresh) return localToken;
  try {
    const mod = await import('../../src/lib/supabase');
    const sb = mod?.supabase;
    if (sb?.auth) {
      if (forceRefresh && typeof sb.auth.refreshSession === 'function') {
        const { data } = await sb.auth.refreshSession();
        if (data?.session?.access_token) return data.session.access_token;
      }
      if (typeof sb.auth.getSession === 'function') {
        const { data } = await sb.auth.getSession();
        const tok = data?.session?.access_token || null;
        const tokExp = tok ? decodeJwtExpMs(tok) : null;
        if (tok && (!tokExp || tokExp - Date.now() > 30_000)) return tok;
      }
      if (typeof sb.auth.refreshSession === 'function') {
        const { data } = await sb.auth.refreshSession();
        if (data?.session?.access_token) return data.session.access_token;
      }
    }
  } catch {
    /* fallback */
  }
  return forceRefresh ? null : localToken;
}

async function clearStaleAuthAndRedirect() {
  try {
    const mod = await import('../../src/lib/supabase');
    if (mod?.supabase?.auth?.signOut) {
      await mod.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  } catch { /* non-blocking */ }
  try {
    localStorage.removeItem('smarter-poker-auth');
    localStorage.removeItem('sp-cached-header-user');
  } catch { /* non-blocking */ }
  window.location.replace('/auth/login?authError=no_session&redirect=' + encodeURIComponent('/admin/leads'));
}

function fmtTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function fmtAge(iso) {
  if (!iso) return 'never';
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s ago`;
  if (ms < 3600_000) return `${Math.round(ms / 60_000)}m ago`;
  if (ms < 86400_000) return `${Math.round(ms / 3600_000)}h ago`;
  return `${Math.round(ms / 86400_000)}d ago`;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function AdminLeadsDashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState({ leads: [], watcher: null, summary: null, byAd: [], generatedAt: null });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [savingId, setSavingId] = useState(null);
  const [saveFeedback, setSaveFeedback] = useState(null);
  const [noteDrafts, setNoteDrafts] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;
    try {
      let token = await resolveFreshAccessToken(false);
      if (!token) {
        await clearStaleAuthAndRedirect();
        return;
      }
      const fetchLeads = (bearer) => fetch('/api/admin/leads?limit=500', {
        headers: { Authorization: `Bearer ${bearer}` },
        credentials: 'include',
        ...(controller ? { signal: controller.signal } : {}),
      });
      let res = await fetchLeads(token);
      if (res.status === 401) {
        const refreshed = await resolveFreshAccessToken(true);
        if (refreshed && refreshed !== token) {
          token = refreshed;
          res = await fetchLeads(token);
        }
      }
      if (res.status === 401) {
        await clearStaleAuthAndRedirect();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        setLoading(false);
        return;
      }
      setData({
        leads: json.leads || [],
        watcher: json.watcher || null,
        summary: json.summary || null,
        byAd: json.byAd || [],
        generatedAt: json.generatedAt || null,
      });
      setLoading(false);
    } catch (e) {
      setError(e?.name === 'AbortError' ? 'Request Timed Out After 20s. Tap Retry.' : (e?.message || 'Failed To Load Leads'));
      setLoading(false);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.leads || []).filter((r) => {
      if (filter === 'signed_up' && !r.signed_up) return false;
      if (filter === 'not_signed_up' && r.signed_up) return false;
      if (filter === 'vip' && !r.is_vip) return false;
      if (filter === 'replied' && !r.replied_at) return false;
      if (filter === 'bounced' && !r.bounced_at) return false;
      if (STATUS_OPTIONS.includes(filter) && r.admin_status !== filter) return false;
      if (!q) return true;
      const hay = `${r.full_name || ''} ${r.email || ''} ${r.phone || ''} ${r.ad_name || ''} ${r.username || ''} ${r.lead_id || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data.leads, filter, search]);

  const saveLead = async (leadId, patch) => {
    setSavingId(leadId);
    setSaveFeedback(null);
    try {
      let token = await resolveFreshAccessToken(false);
      if (!token) {
        await clearStaleAuthAndRedirect();
        return;
      }
      const sendPatch = (bearer) => fetch('/api/admin/leads', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ lead_id: leadId, ...patch }),
      });
      let res = await sendPatch(token);
      if (res.status === 401) {
        const refreshed = await resolveFreshAccessToken(true);
        if (refreshed && refreshed !== token) {
          token = refreshed;
          res = await sendPatch(token);
        }
      }
      if (res.status === 401) {
        await clearStaleAuthAndRedirect();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        const nextEncoded = encodeURIComponent('/admin/leads');
        setSaveFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required To Save Lead Changes.',
          actionHref: json.requiresEnrollment
            ? `/hub/settings?section=account&enroll=2fa&next=${nextEncoded}`
            : `/auth/mfa?stepUp=1&next=${nextEncoded}`,
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setSaveFeedback({ type: 'error', text: json.error || `Save Failed (HTTP ${res.status})` });
        return;
      }
      if (json.lead) {
        setData((prev) => ({
          ...prev,
          leads: prev.leads.map((row) =>
            row.lead_id === leadId
              ? { ...row, admin_status: json.lead.admin_status, admin_notes: json.lead.admin_notes }
              : row
          ),
        }));
      }
      setSaveFeedback({ type: 'ok', text: 'Lead Updated.' });
    } catch (e) {
      setSaveFeedback({ type: 'error', text: e?.message || 'Failed To Save Lead Update.' });
    } finally {
      setSavingId(null);
    }
  };

  const exportCsv = () => {
    const headers = [
      'Submitted (CST)', 'Lead ID', 'Name', 'Phone', 'Email', 'Ad',
      'Signed Up', 'Username', 'VIP', 'List Active', 'Bounced', 'Replied',
      'CAPI Synced', 'Status', 'Notes',
    ];
    const lines = [headers.map(csvCell).join(',')];
    for (const r of filtered) {
      lines.push([
        fmtTime(r.submitted_at), r.lead_id, r.full_name || '', r.phone || '', r.email || '',
        r.ad_name || '', r.signed_up ? 'Yes' : 'No', r.username || '', r.is_vip ? 'Yes' : 'No',
        r.list_active === false ? 'Unsubscribed' : 'Active', r.bounced_at ? 'Yes' : 'No',
        r.replied_at ? 'Yes' : 'No', r.capi_synced ? 'Yes' : 'No', r.admin_status || 'new',
        r.admin_notes || '',
      ].map(csvCell).join(','));
    }
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarter-poker-facebook-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  if (loading && !data.generatedAt) {
    return <main className={consoleStyles.surface} style={S.page}><div style={S.muted} role="status">Loading Facebook Leads CRM...</div></main>;
  }
  if (error && !data.generatedAt) {
    return (
      <main className={consoleStyles.surface} style={S.page}>
        <div style={S.err} role="alert">
          <div style={{ marginBottom: 12 }}>{error}</div>
          <button type="button" onClick={load} style={S.btnPrimary}>Retry</button>
        </div>
      </main>
    );
  }

  const s = data.summary || {};
  const watcherAgeMs = data.watcher?.last_used_at ? Date.now() - new Date(data.watcher.last_used_at).getTime() : Infinity;
  const watcherHealthy = watcherAgeMs < 6 * 3600_000;

  return (
    <main className={consoleStyles.surface} style={S.page}>
      <Head><title>Facebook Leads CRM - Smarter.Poker Admin</title></Head>
      <header style={S.header}>
        <div>
          <h1 style={S.h1}>Facebook Leads CRM</h1>
          <p style={S.p}>
            Updated {fmtAge(data.generatedAt)} · Mac Watcher:{' '}
            <strong style={{ color: watcherHealthy ? '#4ade80' : '#f87171' }}>
              {watcherHealthy ? `Healthy (${fmtAge(data.watcher?.last_used_at)})` : `Silent (${fmtAge(data.watcher?.last_used_at)})`}
            </strong>{' '}
            · <a href="/admin/signup-health" style={S.link}>Signup Health</a>{' '}
            · <a href="/admin/auth-health" style={S.link}>Auth Health</a>{' '}
            · <a href="/admin/newsletter" style={S.link}>Newsletter</a>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={load} disabled={loading} style={S.btn}>{loading ? 'Refreshing...' : 'Refresh'}</button>
          <button type="button" onClick={exportCsv} style={S.btnPrimary}>Export CSV ({filtered.length})</button>
        </div>
      </header>

      {saveFeedback && (
        <div
          role={saveFeedback.type === 'error' ? 'alert' : 'status'}
          style={{
            ...(saveFeedback.type === 'error' ? S.err : { padding: 12, background: 'rgba(22,101,52,0.22)', border: '1px solid #166534', borderRadius: 8, color: '#f2f7ff' }),
            marginBottom: 16,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <span>{saveFeedback.text}</span>
          {saveFeedback.actionHref && (
            <a href={saveFeedback.actionHref} style={{ ...S.btnPrimary, textDecoration: 'none' }}>
              {saveFeedback.actionLabel || 'Continue'}
            </a>
          )}
        </div>
      )}

      <section style={S.grid}>
        <div style={S.card}><div style={S.label}>Total Leads</div><div style={S.val}>{s.total ?? 0}</div></div>
        <div style={S.card}><div style={S.label}>Signed Up</div><div style={{ ...S.val, color: '#4ade80' }}>{s.signedUp ?? 0} <span style={S.sub}>({s.conversionPct ?? 0}%)</span></div></div>
        <div style={S.card}><div style={S.label}>VIP Converted</div><div style={{ ...S.val, color: '#fbbf24' }}>{s.vip ?? 0}</div></div>
        <div style={S.card}><div style={S.label}>CAPI Synced</div><div style={{ ...S.val, color: '#38bdf8' }}>{s.capiSynced ?? 0}</div></div>
        <div style={S.card}><div style={S.label}>Replied</div><div style={S.val}>{s.replied ?? 0}</div></div>
        <div style={S.card}><div style={S.label}>Opted Out / Bounced</div><div style={{ ...S.val, color: '#f87171' }}>{s.unsubscribed ?? 0} / {s.bounced ?? 0}</div></div>
      </section>

      <section style={S.section}>
        <h2 style={S.h2}>Conversion Scorecard By Ad</h2>
        <div className={consoleStyles.tableWell}>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>Ad</th>
                <th style={S.th}>Leads</th>
                <th style={S.th}>Signed Up</th>
                <th style={S.th}>Conv %</th>
                <th style={S.th}>VIP</th>
                <th style={S.th}>Bounced</th>
              </tr>
            </thead>
            <tbody>
              {(data.byAd || []).map((row) => (
                <tr key={row.ad}>
                  <td style={S.td}>{row.ad}</td>
                  <td style={S.td}>{row.leads}</td>
                  <td style={{ ...S.td, color: '#4ade80' }}>{row.signedUp}</td>
                  <td style={S.td}>{row.conversionPct}%</td>
                  <td style={{ ...S.td, color: '#fbbf24' }}>{row.vip}</td>
                  <td style={S.td}>{row.bounced}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section style={S.section}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center' }}>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone, ad, username, or ID..."
            style={S.input}
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={S.select}>
            <option value="all">All Leads ({data.leads.length})</option>
            <option value="signed_up">Signed Up Only</option>
            <option value="not_signed_up">Not Signed Up Yet</option>
            <option value="vip">VIP Only</option>
            <option value="replied">Replied</option>
            <option value="bounced">Bounced</option>
            {STATUS_OPTIONS.map((st) => <option key={st} value={st}>Status: {st}</option>)}
          </select>
        </div>

        <div className={consoleStyles.tableWell}>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>Submitted (CST)</th>
                <th style={S.th}>Lead</th>
                <th style={S.th}>Contact</th>
                <th style={S.th}>Ad</th>
                <th style={S.th}>Account</th>
                <th style={S.th}>Pipeline</th>
                <th style={S.th}>Owner Status & Notes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const draft = noteDrafts[r.lead_id] !== undefined ? noteDrafts[r.lead_id] : (r.admin_notes || '');
                const phoneClean = (r.phone || '').replace(/[^\d+]/g, '');
                return (
                  <tr key={r.lead_id}>
                    <td style={{ ...S.td, whiteSpace: 'nowrap' }}>{fmtTime(r.submitted_at)}</td>
                    <td style={S.td}>
                      <div style={{ fontWeight: 600, color: '#fff' }}>{r.full_name || '(no name)'}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>ID {r.lead_id}</div>
                    </td>
                    <td style={S.td}>
                      {phoneClean ? (
                        <div>
                          <a href={`tel:${phoneClean}`} style={S.link}>{r.phone}</a>{' '}
                          <a href={`sms:${phoneClean}`} style={{ ...S.badge, textDecoration: 'none' }}>SMS</a>
                        </div>
                      ) : <div style={{ color: '#64748b' }}>-</div>}
                      {r.email ? <a href={`mailto:${r.email}`} style={{ ...S.link, fontSize: 12 }}>{r.email}</a> : null}
                    </td>
                    <td style={{ ...S.td, fontSize: 12 }}>{r.ad_name || '-'}</td>
                    <td style={S.td}>
                      {r.signed_up ? (
                        <div>
                          <span style={{ ...S.badge, background: '#166534', color: '#fff' }}>Signed Up</span>
                          {r.is_vip ? <span style={{ ...S.badge, background: '#854d0e', color: '#fef08a', marginLeft: 4 }}>VIP</span> : null}
                          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>@{r.username || 'player'}</div>
                        </div>
                      ) : <span style={{ color: '#64748b', fontSize: 12 }}>Pending</span>}
                    </td>
                    <td style={{ ...S.td, fontSize: 11 }}>
                      <div>Welcome: {r.welcome_email_sent_at ? 'Sent' : '-'}</div>
                      <div>Follow-Ups: {r.followup_24h_sent_at ? '24h✓' : '-'} / {r.followup_72h_sent_at ? '72h✓' : '-'}</div>
                      <div>CAPI: {r.capi_synced ? '✓' : '-'}{r.replied_at ? ' · Replied' : ''}{r.bounced_at ? ' · Bounced' : ''}</div>
                    </td>
                    <td style={S.td}>
                      <select
                        value={r.admin_status || 'new'}
                        disabled={savingId === r.lead_id}
                        onChange={(e) => saveLead(r.lead_id, { admin_status: e.target.value })}
                        style={{ ...S.select, marginBottom: 6, width: '100%' }}
                      >
                        {STATUS_OPTIONS.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <input
                          type="text"
                          value={draft}
                          placeholder="Add note..."
                          onChange={(e) => setNoteDrafts((m) => ({ ...m, [r.lead_id]: e.target.value }))}
                          style={{ ...S.input, flex: 1, minWidth: 0, padding: '6px 8px', fontSize: 16 }}
                        />
                        <button
                          type="button"
                          disabled={savingId === r.lead_id}
                          onClick={() => saveLead(r.lead_id, { admin_notes: draft })}
                          style={{ ...S.btn, padding: '4px 8px', fontSize: 12 }}
                        >
                          Save
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

const S = {
  page: { minHeight: '100vh', padding: 28, background: '#0a1628', color: '#e5e7eb', fontFamily: 'system-ui, sans-serif', maxWidth: 1400, margin: '0 auto' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  h1: { fontSize: 26, fontWeight: 700, margin: '0 0 4px' },
  h2: { fontSize: 17, fontWeight: 600, margin: '0 0 12px' },
  p: { fontSize: 13, color: '#94a3b8', margin: 0 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 12, marginBottom: 24 },
  card: { background: '#11223a', border: '1px solid #1e3a5f', borderRadius: 10, padding: 14 },
  label: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: '#94a3b8' },
  val: { fontSize: 24, fontWeight: 700, marginTop: 4, color: '#fff' },
  sub: { fontSize: 14, fontWeight: 500, color: '#94a3b8' },
  section: { background: '#0d1f35', border: '1px solid #1e293b', borderRadius: 12, padding: 20, marginBottom: 24 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid #2a3a4a', color: '#94a3b8', fontSize: 11, textTransform: 'uppercase' },
  td: { padding: '10px', borderBottom: '1px solid #1e293b', verticalAlign: 'top' },
  link: { color: '#38bdf8', textDecoration: 'none' },
  badge: { display: 'inline-block', padding: '2px 7px', borderRadius: 6, fontSize: 11, background: '#1e293b', color: '#7fe3f5' },
  input: { background: '#0a1628', color: '#fff', border: '1px solid #334155', borderRadius: 6, padding: '8px 10px', fontSize: 16, minWidth: 220 },
  select: { background: '#0a1628', color: '#fff', border: '1px solid #334155', borderRadius: 6, padding: '7px 10px', fontSize: 16 },
  btn: { background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 6, padding: '8px 14px', fontSize: 13, cursor: 'pointer' },
  btnPrimary: { background: '#0284c7', color: '#fff', border: '1px solid #38bdf8', borderRadius: 6, padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  muted: { color: '#94a3b8', padding: 20 },
  err: { padding: 16, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: 8, color: '#fca5a5' },
};
