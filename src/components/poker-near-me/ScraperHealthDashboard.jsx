/**
 * ScraperHealthDashboard: Admin panel for monitoring PokerAtlas and the
 * saved-data cash-game model engine.
 * 
 * Consumes /api/poker/scraper-health and /api/poker/scraper-metrics to display:
 *   - Per-source health status (healthy/stale/dead)
 *   - Last scrape timestamps and staleness
 *   - Record counts, venue counts, table/waiting totals
 *   - Performance metrics with sparkline visualization
 *   - Visual status indicators with auto-refresh
 * 
 * Designed for the Futuristic Metal UI system.
 */
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { busEmit, EventType } from '../../engine/EventBus';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';
import { parseScraperStatusReason } from '../../lib/poker-near-me/scraperMetrics';
const AUTO_REFRESH_MS = 30000;

const BADGE_TONES = {
  danger: { color: '#ef4444', bg: 'rgba(239,68,68,0.1)', border: 'rgba(239,68,68,0.35)' },
  warn: { color: '#9fd8ff', bg: 'rgba(159,216,255,0.1)', border: 'rgba(159,216,255,0.35)' },
  info: { color: '#79c0ff', bg: 'rgba(121,192,255,0.08)', border: 'rgba(121,192,255,0.28)' },
};

function formatAlertTypeLabel(type) {
  const clean = String(type || 'alert').trim().replace(/_/g, ' ');
  return clean.replace(/\b([a-z])/g, (_, ch) => ch.toUpperCase());
}

const STATUS_COLORS = {
  healthy: { color: '#3fb950', bg: 'rgba(63,185,80,0.08)', border: 'rgba(63,185,80,0.3)', label: 'Healthy' },
  stale:   { color: '#9fd8ff', bg: 'rgba(159,216,255,0.08)', border: 'rgba(159,216,255,0.3)', label: 'Stale' },
  dead:    { color: '#ef4444', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.3)', label: 'Dead' },
  warning: { color: '#9fd8ff', bg: 'rgba(159,216,255,0.08)', border: 'rgba(159,216,255,0.3)', label: 'Warning' },
  critical:{ color: '#ef4444', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.3)', label: 'Critical' },
  anomaly: { color: '#71c8f4', bg: 'rgba(113,200,244,0.08)', border: 'rgba(113,200,244,0.3)', label: 'Anomaly' },
  success: { color: '#3fb950', bg: 'rgba(63,185,80,0.08)', border: 'rgba(63,185,80,0.3)', label: 'Success' },
  valid_empty: { color: '#79c0ff', bg: 'rgba(121,192,255,0.08)', border: 'rgba(121,192,255,0.3)', label: 'Valid Empty' },
  progress: { color: '#00d4ff', bg: 'rgba(0,212,255,0.08)', border: 'rgba(0,212,255,0.3)', label: 'Progress' },
  maintenance: { color: '#7dbad8', bg: 'rgba(125,186,216,0.08)', border: 'rgba(125,186,216,0.3)', label: 'Maintenance' },
  partial: { color: '#9fd8ff', bg: 'rgba(159,216,255,0.08)', border: 'rgba(159,216,255,0.3)', label: 'Partial' },
  failed: { color: '#ef4444', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.3)', label: 'Failed' },
  legacy: { color: '#8b949e', bg: 'rgba(139,148,158,0.08)', border: 'rgba(139,148,158,0.3)', label: 'Legacy' },
  unknown: { color: '#8b949e', bg: 'rgba(139,148,158,0.08)', border: 'rgba(139,148,158,0.3)', label: 'Unknown' },
};

function StatusBadge({ status }) {
  const cfg = STATUS_COLORS[status] || STATUS_COLORS.unknown;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 10px', borderRadius: 6, fontSize: 12, fontWeight: 800,
      color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.border}`,
      letterSpacing: '0.5px',
    }}>
      <span style={{
        width: 7, height: 7, borderRadius: '50%', background: cfg.color,
        boxShadow: `0 0 6px ${cfg.color}`, animation: (status === 'healthy' || status === 'anomaly' || status === 'progress') ? 'shd-pulse 2s infinite' : undefined,
      }} />
      {cfg.label}
    </span>
  );
}

function StatCard({ label, value, color = '#e0e8f0' }) {
  return (
    <div style={{
      flex: 1, minWidth: 80, padding: '10px 12px', borderRadius: 10,
      background: 'linear-gradient(160deg, rgba(18,28,45,0.7), rgba(10,16,28,0.85))',
      border: '1.5px solid rgba(148,163,184,0.12)',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 2px 8px rgba(0,0,0,0.3)',
      textAlign: 'center',
    }}>
      <div style={{ fontSize: 20, fontWeight: 800, color, lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 12, color: 'rgba(148,163,184,0.6)', fontWeight: 600, marginTop: 2, letterSpacing: '0.3px' }}>{label}</div>
    </div>
  );
}

function SourcePanel({ name, data }) {
  if (!data) return null;
  const statusCfg = STATUS_COLORS[data.status] || STATUS_COLORS.unknown;
  const liveCountKnown = data.live_count_known !== false;
  const modeled = data.data_mode === 'estimated';
  const parsedReason = data.coverage && Array.isArray(data.coverage.badges)
    ? data.coverage
    : parseScraperStatusReason(data.status_reason || data.metric_status_reason);
  return (
    <div style={{
      padding: '16px 20px', borderRadius: 12,
      background: 'linear-gradient(160deg, rgba(18,28,45,0.85), rgba(10,16,28,0.92))',
      border: `1.5px solid ${statusCfg.border}`,
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 4px 16px rgba(0,0,0,0.35)',
      marginBottom: 12,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#e0e8f0', letterSpacing: '0.5px' }}>{name}</div>
          <div style={{ fontSize: 12, color: '#9fbacc', marginTop: 2 }}>
            Last Scrape: {data.last_scrape ? new Date(data.last_scrape).toLocaleTimeString() : 'Never'}
            {data.cycle_minutes_ago != null ? ` · Cycle ${data.cycle_minutes_ago}m Ago` : ''}
          </div>
        </div>
        <StatusBadge status={data.status} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <StatCard label="Minutes Ago" value={data.minutes_ago ?? '-'} color={statusCfg.color} />
        <StatCard label="Venues" value={data.venues ?? 0} />
        <StatCard label={data.data_mode === 'catalog' ? 'Batch Games' : 'Records'} value={data.catalog_games ?? data.records ?? 0} />
        {typeof data.total_records === 'number' && (
          <StatCard label="Active Rows" value={data.total_records.toLocaleString()} color="#79c0ff" />
        )}
        <StatCard label={modeled ? 'Est. Tables' : 'Live Tables'} value={liveCountKnown ? (data.tables_running ?? 0) : 'Unknown'} color={liveCountKnown ? (modeled ? '#7dbad8' : '#3fb950') : '#d8e4ec'} />
        <StatCard label={modeled ? 'Est. Waiting' : 'Waiting'} value={liveCountKnown ? (data.players_waiting ?? 0) : 'Unknown'} color={liveCountKnown ? (modeled ? '#7dbad8' : '#ffffff') : '#d8e4ec'} />
      </div>
      {data.run_status && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <span style={{ color: '#9fbacc', fontSize: 12 }}>Latest Cycle</span>
          <StatusBadge status={data.effective_run_status || data.run_status} />
          {parsedReason.primaryReason && (
            <span style={{ color: 'rgba(216,228,236,0.75)', fontSize: 12 }}>
              {parsedReason.primaryReason}
            </span>
          )}
          {parsedReason.badges.map((badge) => {
            const tone = BADGE_TONES[badge.tone] || BADGE_TONES.info;
            return (
              <span key={badge.key} style={{
                padding: '2px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700,
                color: tone.color, background: tone.bg, border: `1px solid ${tone.border}`,
              }}>
                {badge.label}
              </span>
            );
          })}
        </div>
      )}
      {data.batch_id && (
        <div style={{ fontSize: 12, color: '#9fbacc', marginTop: 8, fontFamily: 'monospace', overflowWrap: 'anywhere' }}>
          Batch: {data.batch_id}
        </div>
      )}
    </div>
  );
}

export default function ScraperHealthDashboard() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastChecked, setLastChecked] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(false); // Disabled by default
  const [metrics, setMetrics] = useState(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState(null);
  const [showMetrics, setShowMetrics] = useState(false);
  const [showAlertHistory, setShowAlertHistory] = useState(false);
  // 'checking' | 'allowed' | 'denied' — this dashboard exposes internal
  // infrastructure state (batch ids, anomaly counts, raw operator alert
  // messages), so it is not rendered for non-admins.
  const [access, setAccess] = useState('checking');

  const fetchHealth = useCallback(async () => {
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Administrator session expired');
      const res = await fetch(`/api/poker/scraper-health?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      // The API deliberately answers 503 WITH a full health payload when the
      // overall status is critical — exactly the case this dashboard exists
      // for. Only treat a response as an error when it carries no payload.
      const data = await res.json().catch(() => null);
      const hasPayload = !!data && (data.status || data.scrapers);
      if (!hasPayload) throw new Error(`HTTP ${res.status}`);
      setHealth(data);
      setError(null);
      setLastChecked(new Date());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMetrics = useCallback(async () => {
    setMetricsLoading(true);
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Administrator Session Expired');
      const res = await fetch(`/api/poker/scraper-metrics?hours=24&_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`Metrics HTTP ${res.status}`);
      const data = await res.json();
      setMetrics(data);
      setMetricsError(null);
    } catch (err) {
      setMetricsError(err?.message || 'Metrics Unavailable');
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  // Admin gate — the pod is registered in POD_FEATURES with no role check, so
  // any anonymous visitor could open ?pod=scraperhealth. Resolve the caller's
  // canonical admin flag/role before fetching or subscribing to anything.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const uid = getAuthUserId();
      if (!uid) { if (mounted) { setAccess('denied'); setLoading(false); } return; }
      try {
        const { data, error: profErr } = await supabase
          .from('profiles')
          .select('is_admin, role')
          .eq('id', uid)
          .maybeSingle();
        if (!mounted) return;
        const role = String(data?.role || '').trim().toLowerCase();
        const isAdmin = data?.is_admin === true || ['admin', 'superadmin', 'god'].includes(role);
        if (profErr || !isAdmin) { setAccess('denied'); setLoading(false); return; }
        setAccess('allowed');
      } catch (_) {
        if (mounted) { setAccess('denied'); setLoading(false); }
      }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (access !== 'allowed') return;
    fetchHealth();
    fetchMetrics();
  }, [access, fetchHealth, fetchMetrics]);

  // Auto-refresh polling only (pauses when browser tab is hidden). Kept separate
  // from the realtime subscription so toggling never rebuilds the socket.
  useEffect(() => {
    if (access !== 'allowed' || !autoRefresh) return undefined;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchHealth();
      fetchMetrics();
    }, AUTO_REFRESH_MS);
    return () => clearInterval(interval);
  }, [access, autoRefresh, fetchHealth, fetchMetrics]);

  // ── NATIVE REAL-TIME PUSH ENABLED ──
  useEffect(() => {
    if (access !== 'allowed') return undefined;
    let debounceTimer = null;

    const refreshMonitoring = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        // Flatten burst Postgres mutations into one reliable fetch.
        fetchHealth();
        fetchMetrics();
        busEmit(EventType.DATA_MUTATED, { entity: 'scraper_health' });
      }, 800);
    };

    const channel = supabase.channel(`scraper-health-monitor-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scraper_watchdog_state' },
        refreshMonitoring
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'scraper_metrics' },
        refreshMonitoring
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [access, fetchHealth, fetchMetrics]);

  const overallStatus = health?.status || 'unknown';
  const overallCfg = STATUS_COLORS[overallStatus] || STATUS_COLORS.unknown;

  if (access !== 'allowed') {
    return (
      <div style={{ padding: '20px', maxWidth: 800, margin: '0 auto', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
        <div style={{
          padding: '20px 24px', borderRadius: 12, textAlign: 'center',
          background: 'linear-gradient(160deg, rgba(18,28,45,0.85), rgba(10,16,28,0.92))',
          border: '1.5px solid rgba(148,163,184,0.15)', color: 'rgba(200,214,229,0.6)', fontSize: 13,
        }}>
          {access === 'checking'
            ? 'Checking Access...'
            : 'Scraper Health Is An Internal Operations View And Is Restricted To Administrators.'}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', maxWidth: 800, margin: '0 auto', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      <style>{`@keyframes shd-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }`}</style>

      {/* HEADER */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20,
        padding: '16px 20px', borderRadius: 12,
        background: `linear-gradient(135deg, ${overallCfg.bg}, rgba(10,16,28,0.92))`,
        border: `1.5px solid ${overallCfg.border}`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 4px 20px rgba(0,0,0,0.4)',
      }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 4 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={overallCfg.color} strokeWidth="2">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
            <span style={{ fontSize: 18, fontWeight: 800, color: '#e0e8f0' }}>Scraper Health</span>
            <StatusBadge status={overallStatus} />
          </div>
          <div style={{ fontSize: 12, color: '#9fbacc' }}>
            {lastChecked ? `Checked: ${lastChecked.toLocaleTimeString()}` : 'Loading...'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button onClick={() => setAutoRefresh(!autoRefresh)} style={{
            minHeight: 44, padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
            background: autoRefresh ? 'rgba(63,185,80,0.12)' : 'rgba(139,148,158,0.08)',
            border: `1px solid ${autoRefresh ? 'rgba(63,185,80,0.3)' : 'rgba(139,148,158,0.2)'}`,
            color: autoRefresh ? '#3fb950' : '#8b949e',
          }}>
            {autoRefresh ? 'Auto-Refresh ON' : 'Auto-Refresh OFF'}
          </button>
          <button onClick={() => { setLoading(true); fetchHealth(); fetchMetrics(); }} style={{
            minHeight: 44, padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.12), rgba(200,214,229,0.08))',
            border: '1.5px solid rgba(255,255,255,0.35)', color: '#ffffff',
          }}>
            Refresh Now
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', marginBottom: 12, borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: 13, fontWeight: 600 }}>
          Error: {error}
        </div>
      )}

      {loading && !health && (
        <div style={{ textAlign: 'center', padding: 40, color: '#9fbacc' }}>Loading Scraper Health Data...</div>
      )}

      {health && (
        <>
          {/* The real-time (Bravo) source was retired 2026-05-23 and the API no
              longer emits a `bravo` key, so the panel silently vanished. Render
              it only if the API ever reports it again, and state the retirement
              explicitly rather than showing a single unexplained source. */}
          <SourcePanel name="Real-Time Engine" data={health.scrapers?.bravo} />
          <SourcePanel name="Saved-Data Model Engine" data={health.scrapers?.bravo_simulator} />
          <SourcePanel name="Catalog Engine" data={health.scrapers?.pokeratlas} />
          {!health.scrapers?.bravo && (
            <div style={{
              padding: '10px 16px', marginBottom: 12, borderRadius: 10,
              background: 'rgba(139,148,158,0.06)', border: '1px solid rgba(139,148,158,0.2)',
              color: '#9fbacc', fontSize: 12,
            }}>
              Real-Time Engine: Retired. The Saved-Data Engine Publishes Only From Qualified Observed History; Otherwise Current Counts Remain Unknown.
            </div>
          )}

          {health.issues && health.issues.length > 0 && (
            <div style={{ padding: '14px 18px', borderRadius: 12, marginTop: 8, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#ef4444', marginBottom: 8 }}>Issues Detected</div>
              {health.issues.map((issue, i) => (
                <div key={i} style={{ fontSize: 12, color: 'rgba(239,68,68,0.8)', marginBottom: 3, paddingLeft: 12, position: 'relative' }}>
                  <span style={{ position: 'absolute', left: 0 }}>•</span>{issue}
                </div>
              ))}
            </div>
          )}

          {/* CATALOG COLLECTORS FRESHNESS (Tournaments, Series, Tours) */}
          {health?.catalog_collectors && (
            <div data-testid="catalog-collectors-health" style={{ marginTop: 14, padding: '14px 18px', borderRadius: 12, background: 'rgba(13,17,23,0.7)', border: '1px solid rgba(0,212,255,0.14)' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#e0e8f0', marginBottom: 10 }}>Catalog Collectors Freshness</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                {[
                  { key: 'tournaments', label: 'Daily Tournaments', countKey: 'active_rows', countLabel: 'Active Rows' },
                  { key: 'series', label: 'Tournament Series', countKey: 'total_series', countLabel: 'Series' },
                  { key: 'tours', label: 'Poker Tours', countKey: 'tours_active', countLabel: 'Active Tours' },
                ].map(({ key, label, countKey, countLabel }) => {
                  const col = health.catalog_collectors[key];
                  if (!col) return null;
                  return (
                    <div key={key} style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>{label}</span>
                        <StatusBadge status={col.status || 'unknown'} />
                      </div>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>
                        {col.hours_ago != null ? `Updated ${col.hours_ago}h Ago` : 'Timestamp Pending'}
                        {col[countKey] != null ? ` · ${Number(col[countKey]).toLocaleString()} ${countLabel}` : ''}
                        {col.tours_tracked != null ? ` · ${Number(col.tours_tracked).toLocaleString()} Tracked` : ''}
                      </div>
                      {Array.isArray(col.tours_in_error) && col.tours_in_error.length > 0 && (
                        <div style={{ marginTop: 4, fontSize: 11, color: '#9fd8ff', fontWeight: 600 }}>
                          Error Tours: {col.tours_in_error.join(', ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* DIRECTORY HYGIENE SUMMARY */}
          {health?.directory_hygiene && (
            <div data-testid="directory-hygiene-summary" style={{ marginTop: 14, padding: '14px 18px', borderRadius: 12, background: 'rgba(13,17,23,0.7)', border: '1px solid rgba(121,192,255,0.16)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#e0e8f0' }}>Directory Hygiene</span>
                <Link href="/admin/venue-integrity" style={{ fontSize: 12, fontWeight: 700, color: '#79c0ff', textDecoration: 'none' }}>
                  Open Venue Integrity
                </Link>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <StatCard label="Listed Rooms" value={health.directory_hygiene.total_venues ?? 0} color="#79c0ff" />
                <StatCard label="Missing Logo" value={health.directory_hygiene.missing_logo ?? 0} />
                <StatCard label="Missing Hours" value={health.directory_hygiene.missing_hours ?? 0} />
                <StatCard label="Missing Stakes" value={health.directory_hygiene.missing_stakes ?? 0} />
                <StatCard label="Missing Phone" value={health.directory_hygiene.missing_phone ?? 0} />
                <StatCard label="Missing Website" value={health.directory_hygiene.missing_website ?? 0} />
                <StatCard label="Missing Tables" value={health.directory_hygiene.missing_tables ?? 0} />
              </div>
            </div>
          )}

          {/* PERFORMANCE METRICS TOGGLE */}
          <button type="button" aria-expanded={showMetrics} onClick={() => setShowMetrics(!showMetrics)} style={{
            marginTop: 16, width: '100%', minHeight: 44, padding: '10px 16px', borderRadius: 10,
            background: 'linear-gradient(160deg, rgba(18,28,45,0.6), rgba(10,16,28,0.75))',
            border: '1.5px solid rgba(0,212,255,0.15)', cursor: 'pointer',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'inherit',
          }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#e0e8f0' }}>Performance Metrics (24H)</span>
            <span style={{ color: '#00d4ff', fontSize: 12 }}>{showMetrics ? 'Hide' : 'Show'}</span>
          </button>

          {showMetrics && (
            <div style={{ marginTop: 8, padding: '16px 20px', borderRadius: 12, background: 'rgba(13,17,23,0.7)', border: '1px solid rgba(0,212,255,0.1)' }}>
              {metricsLoading && !metrics && (
                <div style={{ color: '#9fbacc', fontSize: 12, textAlign: 'center', padding: 12 }}>
                  Loading 24H Performance Metrics...
                </div>
              )}
              {metricsError && !metrics && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, color: '#ef4444', fontSize: 12 }}>
                  <span>Metrics Unavailable: {metricsError}</span>
                  <button type="button" onClick={fetchMetrics} style={{ minHeight: 36, padding: '4px 12px', borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.25)', color: '#ffffff' }}>
                    Retry Metrics
                  </button>
                </div>
              )}
              {/* The metrics API always returns an empty `bravo` bucket, which
                  rendered a "Real-Time Engine" card of 0 cycles / 0 records for
                  a source that no longer exists. Skip buckets with no cycles. */}
              {metrics && ['bravo', 'bravo_simulator', 'pokeratlas', 'tournament_schedule', 'series_scraper', 'tour_scraper'].map(source => {
                const src = metrics[source];
                if (!src) return null;
                const s = src.summary;
                if (source !== 'pokeratlas' && !(s?.cycles > 0)) return null;
                const hist = src.history || [];
                const maxDur = Math.max(...hist.map(h => h.duration || 0), 1);
                const sourceLabel = source === 'bravo'
                  ? 'Real-Time Engine'
                  : source === 'bravo_simulator'
                    ? 'Saved-Data Model Engine'
                    : source === 'tournament_schedule'
                      ? 'Daily Tournament Collector'
                      : source === 'series_scraper'
                        ? 'Tournament Series Collector'
                        : source === 'tour_scraper'
                          ? 'Poker Tour Collector'
                          : 'Catalog Engine';
                const parsedMetricReason = parseScraperStatusReason(s.current_effective_reason);
                return (
                  <div key={source} style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#e0e8f0' }}>
                        {sourceLabel}
                      </div>
                      <StatusBadge status={s.current_effective_status || s.current_status || 'unknown'} />
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                      <StatCard label="Cycles" value={s.cycles} color="#00d4ff" />
                      <StatCard label="Avg Duration" value={`${s.avg_duration}s`} color="#ffffff" />
                      <StatCard label="Avg Records" value={s.avg_records} color="#3fb950" />
                      <StatCard label="Total Errors" value={s.total_errors} color={s.total_errors > 0 ? '#ef4444' : '#3fb950'} />
                      <StatCard label="Progress" value={s.progress_cycles || 0} color="#00d4ff" />
                      <StatCard label="Maintenance" value={s.maintenance_cycles || 0} color="#7dbad8" />
                    </div>
                    {(parsedMetricReason.primaryReason || parsedMetricReason.badges.length > 0) && (
                      <div style={{ marginBottom: 10, padding: '8px 10px', border: '1px solid rgba(170,184,196,0.18)', borderRadius: 6, color: 'rgba(216,228,236,0.75)', fontSize: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        {parsedMetricReason.primaryReason && (
                          <span>Latest Status: {parsedMetricReason.primaryReason}</span>
                        )}
                        {parsedMetricReason.badges.map((badge) => {
                          const tone = BADGE_TONES[badge.tone] || BADGE_TONES.info;
                          return (
                            <span key={badge.key} style={{
                              padding: '2px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700,
                              color: tone.color, background: tone.bg, border: `1px solid ${tone.border}`,
                            }}>
                              {badge.label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {hist.length > 1 && (
                      <div style={{ display: 'flex', gap: 1, alignItems: 'flex-end', height: 30 }}>
                        {hist.slice(-30).map((h, i) => {
                          const status = h.effective_status || h.run_status || 'legacy';
                          const cfg = STATUS_COLORS[status] || STATUS_COLORS.unknown;
                          return (
                            <div key={i} title={`${new Date(h.time).toLocaleTimeString()}: ${status.replace(/_/g, ' ')}, ${h.duration}s, ${h.records} records${h.status_reason ? `, ${h.status_reason.replace(/_/g, ' ')}` : ''}`} style={{
                              flex: 1, borderRadius: 2,
                              height: `${Math.max((h.duration / maxDur) * 100, 5)}%`,
                              background: cfg.color,
                              opacity: h.errors > 0 ? 0.9 : 0.55,
                              transition: 'height 0.3s ease',
                            }} />
                          );
                        })}
                      </div>
                    )}
                    {hist.length <= 1 && (
                      <div style={{ color: '#9fbacc', fontSize: 12, textAlign: 'center', padding: 8 }}>
                        Collecting Performance Data...
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* WATCHDOG ALERT TIMELINE TOGGLE */}
          <button type="button" aria-expanded={showAlertHistory} onClick={() => setShowAlertHistory(!showAlertHistory)} style={{
            marginTop: 12, width: '100%', minHeight: 44, padding: '10px 16px', borderRadius: 10,
            background: 'linear-gradient(160deg, rgba(18,28,45,0.6), rgba(10,16,28,0.75))',
            border: '1.5px solid rgba(255,255,255,0.15)', cursor: 'pointer',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'inherit',
          }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#e0e8f0' }}>Watchdog Alert History</span>
            <span style={{ color: '#ffffff', fontSize: 12 }}>{showAlertHistory ? 'Hide' : 'Show'}</span>
          </button>

          {showAlertHistory && (
            <div style={{ marginTop: 8, padding: '16px 20px', borderRadius: 12, background: 'rgba(13,17,23,0.7)', border: '1px solid rgba(255,255,255,0.1)' }}>
              {(!health.alert_history || health.alert_history.length === 0) ? (
                <div style={{ color: '#9fbacc', fontSize: 12, textAlign: 'center', padding: 10 }}>No Recent Alerts Found.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {health.alert_history.map(ev => {
                    const isRecovery = ev.type === 'recovery';
                    const color = isRecovery ? '#3fb950' : '#ef4444';
                    return (
                      <div key={ev.id} style={{ display: 'flex', gap: 12, borderLeft: `2px solid ${color}`, paddingLeft: 12 }}>
                        <div style={{ minWidth: 90, color: '#9fbacc', fontSize: 12, paddingTop: 2 }}>
                          {new Date(ev.timestamp).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        </div>
                        <div>
                          <div style={{ color: '#e0e8f0', fontSize: 12, fontWeight: 600, marginBottom: 2 }}>
                            {ev.source} <span style={{ color: color, fontSize: 12, padding: '2px 6px', background: isRecovery ? 'rgba(63,185,80,0.1)' : 'rgba(239,68,68,0.1)', borderRadius: 4, marginLeft: 6 }}>{formatAlertTypeLabel(ev.type)}</span>
                          </div>
                          <div style={{ color: 'rgba(200,214,229,0.8)', fontSize: 12, lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{ev.message}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* THRESHOLDS */}
          <div style={{
            marginTop: 16, padding: '12px 16px', borderRadius: 10,
            background: 'linear-gradient(160deg, rgba(18,28,45,0.6), rgba(10,16,28,0.75))',
            border: '1.5px solid rgba(148,163,184,0.1)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.03), 0 2px 6px rgba(0,0,0,0.25)',
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#9fbacc', marginBottom: 6, letterSpacing: '0.5px' }}>Health Thresholds</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#9fbacc' }}>
              <span><span style={{ color: '#3fb950' }}>Healthy</span>: {health.thresholds?.healthy}</span>
              <span><span style={{ color: '#9fd8ff' }}>Stale</span>: {health.thresholds?.stale}</span>
              <span><span style={{ color: '#ef4444' }}>Dead</span>: {health.thresholds?.dead}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
