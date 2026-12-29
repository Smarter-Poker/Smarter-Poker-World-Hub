/**
 * /admin/growth-leads - Multi-Vertical Social Intent & Inbound Growth CRM Console
 * ============================================================================
 * Operator console for /api/admin/growth-leads supporting:
 *  - Supabase Bearer session token (localStorage / authUtils) OR sessionStorage
 *    x-admin-secret header for seamless operator & automated verification.
 *  - Real-Time Cohort & Viral K-Factor Telemetry Strip reading data.cohortTelemetry.
 *  - Webhook & Channel Readiness Status Bar reading data.webhookHealth.
 *  - 1-Click SHA-256 Hashed Lookalike Seed CSV Export button.
 *  - 7 Acquisition Vertical tabs + 60-Day Anniversary Renewals toggle + EN/ES/PT filter.
 *  - Top Analytics Scorecard, Social Outreach Cards, Captured Funnel & QR Leads,
 *    Club Reverse-Demand Alerts, Orphaned & High-Demand Rooms tab, Win-Rate
 *    Attribution, and Batch JSON Lead Import Drawer.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { getAccessToken } from '../../src/lib/authUtils';
import { ALLOWED_VERTICALS, VERTICAL_CONFIG } from '../../src/lib/growth/pokerLeadEngine.mjs';

const ADMIN_SECRET_SESSION_KEY = 'sp_growth_admin_secret';

const VERTICAL_TABS = [
  { key: '', label: 'All' },
  { key: 'home_games', label: 'Home Games' },
  { key: 'poker_clubs', label: 'Poker Clubs' },
  { key: 'charities', label: 'Charities And Fundraisers' },
  { key: 'online_players', label: 'Online Players' },
  { key: 'casino_vendors', label: 'Casino Rentals And Bar Leagues' },
  { key: 'college_corporate', label: 'College And Corporate Clubs' },
  { key: 'bar_leagues', label: 'Free Bar And Pub Leagues' },
];

const LANGUAGE_OPTIONS = [
  { key: '', label: 'All' },
  { key: 'en', label: 'EN' },
  { key: 'es', label: 'ES' },
  { key: 'pt', label: 'PT' },
];

const VIEW_TABS = [
  { key: 'outreach', label: 'Social Outreach Cards' },
  { key: 'captured', label: 'Captured Funnel & QR Leads' },
  { key: 'demand', label: 'Club Reverse-Demand Alerts' },
  { key: 'orphaned', label: 'Orphaned & High-Demand Rooms' },
  { key: 'attribution', label: 'Win-Rate Attribution' },
];

const DEFAULT_COHORT_TELEMETRY = Object.freeze({
  discovered: 0,
  messaged: 0,
  clicked: 0,
  step1Captured: 0,
  step2Enriched: 0,
  tableScans: 0,
  viralKFactor: 0,
  registeredAccounts: 0,
  byVertical: {},
});

function readBearerTokenFromStorage() {
  if (typeof window === 'undefined') return null;
  try {
    const viaUtil = getAccessToken();
    if (viaUtil) return viaUtil;
  } catch {
    /* fallback to manual scan */
  }
  try {
    const direct = window.localStorage.getItem('smarter-poker-auth');
    if (direct) {
      const parsed = JSON.parse(direct);
      const tok = parsed?.access_token || parsed?.session?.access_token || parsed?.currentSession?.access_token;
      if (tok) return tok;
    }
    const keys = Object.keys(window.localStorage || {});
    for (const k of keys) {
      if (k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        if (raw.startsWith('eyJ')) return raw;
        const parsed = JSON.parse(raw);
        const item = Array.isArray(parsed) ? parsed[0] : parsed;
        const tok = item?.access_token || item?.session?.access_token || item?.currentSession?.access_token;
        if (tok) return tok;
      }
    }
  } catch {
    /* ignore storage parse errors */
  }
  return null;
}

function readAdminSecretFromSession() {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(ADMIN_SECRET_SESSION_KEY) || '';
  } catch {
    return '';
  }
}

function copyTextSafe(text) {
  const value = String(text ?? '');
  const fallback = () => {
    if (typeof document === 'undefined' || !document.body) return false;
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    let ok = false;
    try {
      ta.focus();
      ta.select();
      ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch {
      ok = false;
    } finally {
      ta.remove();
    }
    return ok;
  };

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(value).then(() => true).catch(() => fallback());
  }
  return Promise.resolve(fallback());
}

function safeExternalUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (/^https?:\/\//i.test(str)) return str;
  return '';
}

function toArrayQuotes(val) {
  if (Array.isArray(val)) return val.filter((v) => typeof v === 'string' && v.trim());
  if (typeof val === 'string' && val.trim()) return [val.trim()];
  return [];
}

function getWhalePillConfig(scoreRaw) {
  const score = Number(scoreRaw) || 0;
  if (score >= 85) {
    return {
      label: `Whale ${score}/100 - Premier Whale`,
      bg: 'rgba(0, 212, 255, 0.18)',
      border: '#00d4ff',
      color: '#f8fafc',
    };
  }
  if (score >= 65) {
    return {
      label: `Whale ${score}/100 - Emerald Organizer`,
      bg: 'rgba(16, 185, 129, 0.18)',
      border: '#10b981',
      color: '#34d399',
    };
  }
  return {
    label: `Whale ${score}/100 - Cyan Seeker`,
    bg: 'rgba(56, 189, 248, 0.16)',
    border: '#38bdf8',
    color: '#7dd3fc',
  };
}

function formatVerticalLabel(verticalKey) {
  return VERTICAL_CONFIG[verticalKey]?.label || String(verticalKey || 'Unknown');
}

function buildMfaStepUpHref(requiresEnrollment) {
  const next = encodeURIComponent('/admin/growth-leads');
  if (requiresEnrollment) {
    return `/hub/settings?section=account&enroll=2fa&next=${next}`;
  }
  return `/auth/mfa?stepUp=1&next=${next}`;
}

function normalizeCohortTelemetry(rawCohort, analyticsFallback = {}) {
  const ct = rawCohort && typeof rawCohort === 'object' ? rawCohort : {};
  const discovered = Number(
    ct.discovered ??
      ct.totalDiscovered ??
      ct.found ??
      ct.socialFound ??
      analyticsFallback.totalSocialLeads ??
      0
  ) || 0;
  const messaged = Number(ct.messaged ?? ct.totalMessaged ?? ct.socialMessaged ?? 0) || 0;
  const clicked = Number(ct.clicked ?? ct.totalClicked ?? ct.socialClicked ?? 0) || 0;
  const step1Captured = Number(
    ct.step1Captured ??
      ct.capturedStep1 ??
      ct.step_1_captured ??
      ct.step1_captured ??
      ct.captured ??
      analyticsFallback.totalFunnelCaptures ??
      0
  ) || 0;
  const step2Enriched = Number(
    ct.step2Enriched ??
      ct.capturedStep2 ??
      ct.step_2_enriched ??
      ct.step2_enriched ??
      ct.enriched ??
      0
  ) || 0;
  const tableScans = Number(
    ct.tableScans ??
      ct.totalTableScans ??
      ct.table_scans ??
      ct.qrScans ??
      analyticsFallback.qrViralCaptures ??
      0
  ) || 0;
  const rawK =
    ct.viralKFactor ??
    ct.viral_k_factor ??
    ct.kFactor ??
    ct.k_factor ??
    (step1Captured > 0 ? tableScans / step1Captured : 0);
  const viralKFactor = Number.isFinite(Number(rawK)) ? Number(rawK) : 0;
  const registeredAccounts = Number(
    ct.registeredAccounts ??
      ct.convertedUsersCount ??
      ct.registered_accounts ??
      ct.convertedUsers ??
      ct.converted_users ??
      ct.converted ??
      0
  ) || 0;
  const byVertical = ct.byVertical && typeof ct.byVertical === 'object' ? ct.byVertical : {};

  return {
    discovered,
    messaged,
    clicked,
    step1Captured,
    step2Enriched,
    tableScans,
    viralKFactor,
    registeredAccounts,
    byVertical,
  };
}

function resolveChannelStatus(entry, isLoading) {
  if (entry === true) return { ready: true, label: 'Ready' };
  if (typeof entry === 'string') {
    const norm = entry.trim().toLowerCase();
    if (['ready', 'active', 'ok', 'configured', 'healthy', 'live', 'enabled'].includes(norm)) {
      return { ready: true, label: 'Ready' };
    }
    return { ready: false, label: 'Standby' };
  }
  if (entry && typeof entry === 'object') {
    const ok =
      entry.ready === true ||
      entry.configured === true ||
      entry.active === true ||
      entry.ok === true ||
      ['ready', 'active', 'ok', 'configured', 'healthy', 'live', 'enabled'].includes(
        String(entry.status || '').trim().toLowerCase()
      );
    return {
      ready: ok,
      label: ok ? 'Ready' : 'Standby',
    };
  }
  if (isLoading) {
    return { ready: false, label: 'Checking' };
  }
  return { ready: false, label: 'Standby' };
}

export default function AdminGrowthLeadsConsole() {
  const [vertical, setVertical] = useState('');
  const [language, setLanguage] = useState('');
  const [anniversaryOnly, setAnniversaryOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeView, setActiveView] = useState('outreach');
  const [importOpen, setImportOpen] = useState(false);

  const [secretInput, setSecretInput] = useState('');
  const [savedSecret, setSavedSecret] = useState('');
  const [hasBearer, setHasBearer] = useState(false);

  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [leads, setLeads] = useState([]);
  const [capturedLeads, setCapturedLeads] = useState([]);
  const [venueDemand, setVenueDemand] = useState([]);
  const [orphanedVenues, setOrphanedVenues] = useState([]);
  const [cohortTelemetry, setCohortTelemetry] = useState(DEFAULT_COHORT_TELEMETRY);
  const [webhookHealth, setWebhookHealth] = useState(null);
  const [analytics, setAnalytics] = useState({
    totalSocialLeads: 0,
    totalFunnelCaptures: 0,
    qrViralCaptures: 0,
    claimAlertsReady: 0,
    byPlatform: {},
    byVertical: {},
  });
  const [generatedAt, setGeneratedAt] = useState(null);

  const [replyDrafts, setReplyDrafts] = useState({});
  const [dmDrafts, setDmDrafts] = useState({});
  const [expandedRaw, setExpandedRaw] = useState({});
  const [busyLeadIds, setBusyLeadIds] = useState({});
  const [copiedKey, setCopiedKey] = useState('');

  const [importJsonText, setImportJsonText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const abortRef = useRef(null);

  useEffect(() => {
    const existingSecret = readAdminSecretFromSession();
    setSavedSecret(existingSecret);
    setSecretInput(existingSecret);
    setHasBearer(Boolean(readBearerTokenFromStorage()));
  }, []);

  const buildAuthHeaders = useCallback((secretOverride) => {
    const headers = {};
    const activeSecret = secretOverride !== undefined ? secretOverride : readAdminSecretFromSession();
    const bearer = readBearerTokenFromStorage();
    if (activeSecret) {
      headers['x-admin-secret'] = activeSecret;
    }
    if (bearer) {
      headers.Authorization = `Bearer ${bearer}`;
    }
    return headers;
  }, []);

  const loadDashboard = useCallback(async (secretOverride) => {
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch { /* ignore */ }
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    params.set('limit', '200');
    if (vertical) params.set('vertical', vertical);
    if (language) params.set('language', language);
    if (anniversaryOnly) params.set('anniversaryOnly', '1');
    if (statusFilter) params.set('status', statusFilter);

    const headers = buildAuthHeaders(secretOverride);
    setHasBearer(Boolean(headers.Authorization));

    try {
      const res = await fetch(`/api/admin/growth-leads?${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers,
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (abortRef.current !== controller) return;
      const json = await res.json().catch(() => ({}));
      if (abortRef.current !== controller) return;

      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        setLoading(false);
        return;
      }

      const nextAnalytics = {
        totalSocialLeads: json.analytics?.totalSocialLeads ?? 0,
        totalFunnelCaptures: json.analytics?.totalFunnelCaptures ?? 0,
        qrViralCaptures: json.analytics?.qrViralCaptures ?? 0,
        claimAlertsReady: json.analytics?.claimAlertsReady ?? 0,
        byPlatform: json.analytics?.byPlatform || {},
        byVertical: json.analytics?.byVertical || {},
      };

      setLeads(Array.isArray(json.leads) ? json.leads : []);
      setCapturedLeads(Array.isArray(json.capturedLeads) ? json.capturedLeads : []);
      setVenueDemand(Array.isArray(json.venueDemand) ? json.venueDemand : []);
      setOrphanedVenues(Array.isArray(json.orphanedVenues) ? json.orphanedVenues : []);
      setAnalytics(nextAnalytics);
      setCohortTelemetry(normalizeCohortTelemetry(json.cohortTelemetry, nextAnalytics));
      setWebhookHealth(json.webhookHealth && typeof json.webhookHealth === 'object' ? json.webhookHealth : {});
      setGeneratedAt(json.generatedAt || new Date().toISOString());
      setLoading(false);
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Failed To Load Growth Leads Console.');
      setLoading(false);
    }
  }, [anniversaryOnly, buildAuthHeaders, language, statusFilter, vertical]);

  useEffect(() => {
    loadDashboard();
    return () => {
      if (abortRef.current) {
        try { abortRef.current.abort(); } catch { /* ignore */ }
      }
    };
  }, [loadDashboard]);

  const handleSaveSecret = (e) => {
    e.preventDefault();
    const trimmed = secretInput.trim();
    try {
      if (trimmed) {
        window.sessionStorage.setItem(ADMIN_SECRET_SESSION_KEY, trimmed);
      } else {
        window.sessionStorage.removeItem(ADMIN_SECRET_SESSION_KEY);
      }
    } catch {
      /* ignore sessionStorage restriction */
    }
    setSavedSecret(trimmed);
    loadDashboard(trimmed);
  };

  const handleClearSecret = () => {
    try {
      window.sessionStorage.removeItem(ADMIN_SECRET_SESSION_KEY);
    } catch {
      /* ignore */
    }
    setSecretInput('');
    setSavedSecret('');
    loadDashboard('');
  };

  const handleCopy = async (key, value, label) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      setFeedback({ type: 'ok', text: `Copied ${label} To Clipboard.` });
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? '' : prev));
      }, 2200);
    } else {
      setFeedback({ type: 'error', text: 'Clipboard Access Blocked By Browser.' });
    }
  };

  const handleExportLookalikeCsv = async () => {
    setExportingCsv(true);
    setFeedback(null);
    try {
      const verticalFilter = vertical || '';
      const exportUrl = `/api/admin/growth-leads?export=lookalike_csv&vertical=${encodeURIComponent(verticalFilter)}`;
      const res = await fetch(exportUrl, {
        method: 'GET',
        credentials: 'include',
        headers: buildAuthHeaders(),
      });
      if (res.status === 403) {
        const json = await res.json().catch(() => ({}));
        if (json?.requiresMfa) {
          setFeedback({
            type: 'error',
            text: json.error || 'Second-Factor Verification Required.',
            actionHref: buildMfaStepUpHref(Boolean(json.requiresEnrollment)),
            actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
          });
          return;
        }
      }
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Export Hashed Lookalike CSV (HTTP ${res.status}).`,
        });
        return;
      }
      const csvText = await res.text();
      if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute(
          'download',
          `smarter-poker-sha256-lookalike-seed-${verticalFilter || 'all'}.csv`
        );
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      setFeedback({
        type: 'ok',
        text: 'Downloaded SHA-256 Hashed Lookalike Seed CSV.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Exporting Hashed Lookalike Seed CSV.',
      });
    } finally {
      setExportingCsv(false);
    }
  };

  const patchLeadStatus = async (leadId, nextStatus) => {
    setBusyLeadIds((prev) => ({ ...prev, [leadId]: true }));
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/growth-leads', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({ id: leadId, status: nextStatus }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildMfaStepUpHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || `Failed To Update Status (HTTP ${res.status})` });
        return;
      }
      if (json.lead) {
        setLeads((prev) => prev.map((item) => (item.id === leadId ? { ...item, ...json.lead } : item)));
      }
      setFeedback({ type: 'ok', text: `Lead Marked As ${nextStatus.toUpperCase()}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Network Error Updating Lead.' });
    } finally {
      setBusyLeadIds((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
    }
  };

  const suppressLeadHandle = async (lead) => {
    const leadId = lead.id;
    setBusyLeadIds((prev) => ({ ...prev, [leadId]: true }));
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/growth-leads', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({
          action: 'suppress',
          suppressionType: 'handle',
          value: lead.author_handle,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildMfaStepUpHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({ type: 'error', text: json.error || `Suppression Failed (HTTP ${res.status})` });
        return;
      }
      setLeads((prev) => prev.filter((item) => item.id !== leadId));
      setFeedback({
        type: 'ok',
        text: `Suppressed Handle @${lead.author_handle} In Do-Not-Contact List.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Network Error Saving Suppression.' });
    } finally {
      setBusyLeadIds((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
    }
  };

  const handleBatchImport = async (e) => {
    e.preventDefault();
    setImportResult(null);
    setFeedback(null);

    let parsed;
    try {
      parsed = JSON.parse(importJsonText.trim());
    } catch (parseErr) {
      setImportResult({
        ok: false,
        error: `Invalid JSON Syntax: ${parseErr?.message || 'Check Brackets And Quotes'}`,
      });
      return;
    }

    const leadsPayload = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.leads)
        ? parsed.leads
        : null;

    if (!leadsPayload || leadsPayload.length === 0) {
      setImportResult({
        ok: false,
        error: 'Provide A Non-Empty JSON Array Or An Object With A Non-Empty "leads" Array.',
      });
      return;
    }

    setImporting(true);
    try {
      const res = await fetch('/api/admin/growth-leads', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({ leads: leadsPayload }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setImportResult({
          ok: false,
          error: json.error || 'Second-Factor Verification Required To Import Leads.',
        });
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildMfaStepUpHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setImportResult({
          ok: false,
          error: json.error || `Batch Import Failed (HTTP ${res.status})`,
        });
        return;
      }
      setImportResult({
        ok: true,
        ingestedCount: json.ingestedCount ?? 0,
        rejectedCount: json.rejectedCount ?? 0,
        saved: Array.isArray(json.saved) ? json.saved : [],
        rejected: Array.isArray(json.rejected) ? json.rejected : [],
      });
      await loadDashboard();
    } catch (err) {
      setImportResult({
        ok: false,
        error: err?.message || 'Network Failure During Batch Import.',
      });
    } finally {
      setImporting(false);
    }
  };

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter((lead) => {
      const hay = [
        lead.author_handle,
        lead.city,
        lead.state,
        lead.matched_venue_name,
        lead.raw_text,
        lead.platform,
        lead.vertical,
        lead.lead_tier,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [leads, searchQuery]);

  const platformRows = useMemo(() => {
    return Object.entries(analytics.byPlatform || {}).map(([platform, counts]) => {
      const found = Number(counts?.found) || 0;
      const messaged = Number(counts?.messaged) || 0;
      const captured = Number(counts?.captured) || 0;
      const converted = Number(counts?.converted) || 0;
      const winPct = found > 0 ? ((converted / found) * 100).toFixed(1) : '0.0';
      const capturePct = found > 0 ? ((captured / found) * 100).toFixed(1) : '0.0';
      return { platform, found, messaged, captured, converted, capturePct, winPct };
    });
  }, [analytics.byPlatform]);

  const verticalRows = useMemo(() => {
    const byVertAnalytics = analytics.byVertical || {};
    const byVertCohort = cohortTelemetry?.byVertical || {};
    const orderedKeys = [
      ...ALLOWED_VERTICALS,
      ...Object.keys(byVertAnalytics).filter((k) => !ALLOWED_VERTICALS.includes(k)),
    ];
    return orderedKeys.map((vert) => {
      const counts = byVertAnalytics[vert] || {};
      const cohort = byVertCohort[vert] || {};
      const socialFound = Number(cohort.socialFound ?? counts.socialFound) || 0;
      const socialMessaged = Number(cohort.socialMessaged) || 0;
      const socialCaptured = Number(cohort.socialCaptured ?? counts.socialCaptured) || 0;
      const funnelCaptures = Number(cohort.capturedStep1 ?? counts.funnelCaptures) || 0;
      const step2Enriched = Number(cohort.capturedStep2) || 0;
      const qrTableScans = Number(cohort.totalTableScans ?? counts.qrTableScans) || 0;
      const convertedUsersCount = Number(cohort.convertedUsersCount) || 0;
      const capturePct = socialFound > 0 ? ((socialCaptured / socialFound) * 100).toFixed(1) : '0.0';
      return {
        vertical: vert,
        label: formatVerticalLabel(vert),
        socialFound,
        socialMessaged,
        socialCaptured,
        funnelCaptures,
        step2Enriched,
        qrTableScans,
        convertedUsersCount,
        capturePct,
      };
    });
  }, [analytics.byVertical, cohortTelemetry]);

  const channelChecks = useMemo(() => {
    const wh = webhookHealth && typeof webhookHealth === 'object' ? webhookHealth : {};
    const isInitialLoad = loading && webhookHealth === null;
    return [
      {
        key: 'meta',
        name: 'Meta Comment-To-DM',
        ...resolveChannelStatus(
          wh.metaCommentToDm ?? wh.meta_comment_to_dm ?? wh.meta,
          isInitialLoad
        ),
      },
      {
        key: 'twilio',
        name: 'Twilio Inbound Scan-To-Text',
        ...resolveChannelStatus(
          wh.twilioInboundScanToText ?? wh.twilio_inbound_scan_to_text ?? wh.twilio,
          isInitialLoad
        ),
      },
      {
        key: 'resend',
        name: 'Resend Capture Receipts',
        ...resolveChannelStatus(
          wh.resendCaptureReceipts ?? wh.resend_capture_receipts ?? wh.resend,
          isInitialLoad
        ),
      },
    ];
  }, [loading, webhookHealth]);

  const cohortStages = useMemo(() => {
    const ct = cohortTelemetry || DEFAULT_COHORT_TELEMETRY;
    const formattedK = Number(ct.viralKFactor || 0).toFixed(2);
    return [
      { key: 'discovered', label: 'Discovered', value: String(ct.discovered), accent: '#f8fafc' },
      { key: 'messaged', label: 'Messaged', value: String(ct.messaged), accent: '#38bdf8' },
      { key: 'clicked', label: 'Clicked', value: String(ct.clicked), accent: '#38bdf8' },
      { key: 'step1', label: 'Step-1 Captured', value: String(ct.step1Captured), accent: '#34d399' },
      { key: 'step2', label: 'Step-2 Enriched', value: String(ct.step2Enriched), accent: '#34d399' },
      {
        key: 'kfactor',
        label: 'Table Scans / Viral K-Factor',
        value: `${ct.tableScans} (K = ${formattedK})`,
        accent: '#00d4ff',
      },
      {
        key: 'registered',
        label: 'Registered Accounts',
        value: String(ct.registeredAccounts),
        accent: '#10b981',
      },
    ];
  }, [cohortTelemetry]);

  return (
    <div style={S.page}>
      <Head>
        <title>Growth Leads CRM - Smarter.Poker Admin</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>

      <main style={S.container}>
        <header style={S.header}>
          <div>
            <div style={S.eyebrow}>Smarter.Poker Growth Acquisition Engine</div>
            <h1 style={S.h1}>Multi-Vertical Social Intent &amp; Inbound Growth CRM</h1>
            <p style={S.subline}>
              Auth Mode:{' '}
              <strong style={{ color: savedSecret || hasBearer ? '#34d399' : '#38bdf8' }}>
                {savedSecret
                  ? 'Operator Secret Active (Session Only)'
                  : hasBearer
                    ? 'Admin Bearer Session Active'
                    : 'Awaiting Session Or Admin Secret'}
              </strong>
              {generatedAt ? ` · Synced ${new Date(generatedAt).toLocaleTimeString()}` : ''}
              {' · '}
              <Link href="/admin/leads" style={S.navLink}>
                Paid Meta Ads CRM
              </Link>
            </p>
          </div>

          <div style={S.headerActions}>
            <form onSubmit={handleSaveSecret} style={S.secretForm}>
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Enter Admin Route Secret"
                aria-label="Admin Route Secret"
                autoComplete="off"
                style={S.secretInput}
              />
              <button type="submit" style={S.btnSecondary}>
                Apply Secret
              </button>
              {savedSecret ? (
                <button type="button" onClick={handleClearSecret} style={S.btnGhost}>
                  Clear
                </button>
              ) : null}
            </form>

            <button
              type="button"
              onClick={handleExportLookalikeCsv}
              disabled={exportingCsv}
              data-testid="export-lookalike-csv-btn"
              style={S.btnEmerald}
            >
              {exportingCsv ? 'Exporting Hashed CSV...' : 'Export SHA-256 Lookalike CSV'}
            </button>

            <button
              type="button"
              onClick={() => setImportOpen((prev) => !prev)}
              style={importOpen ? S.btnPrimaryActive : S.btnPrimary}
            >
              Import / Paste Leads JSON
            </button>
            <button
              type="button"
              onClick={() => loadDashboard()}
              disabled={loading}
              style={S.btnSecondary}
            >
              {loading ? 'Syncing...' : 'Refresh'}
            </button>
          </div>
        </header>

        {/* Webhook & Channel Readiness Status Bar */}
        <section
          aria-label="Webhook And Channel Readiness Status Bar"
          data-testid="webhook-readiness-bar"
          style={S.webhookBar}
        >
          <div style={S.webhookTitle}>Webhook &amp; Channel Readiness</div>
          <div style={S.webhookItems}>
            {channelChecks.map((ch) => (
              <div key={ch.key} style={S.webhookItem}>
                <span
                  style={{
                    ...S.webhookDot,
                    backgroundColor: ch.ready ? '#10b981' : '#38bdf8',
                  }}
                />
                <span style={{ color: '#f8fafc', fontWeight: 700, fontSize: 12.5 }}>{ch.name}</span>
                <span style={ch.ready ? S.channelReadyPill : S.channelStandbyPill}>
                  {ch.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Real-Time Cohort & Viral K-Factor Telemetry Strip */}
        <section
          aria-label="Real-Time Cohort And Viral K-Factor Telemetry Strip"
          data-testid="cohort-telemetry-strip"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>Real-Time Cohort &amp; Viral K-Factor Telemetry</span>
            <span style={S.cohortSubHint}>
              {loading ? 'Refreshing Live Funnel Stages...' : 'Full-Funnel Conversion Pipeline'}
            </span>
          </div>
          <div style={S.cohortGrid}>
            {cohortStages.map((stage) => (
              <div key={stage.key} style={S.cohortCell}>
                <div style={S.cohortLabel}>{stage.label}</div>
                <div style={{ ...S.cohortValue, color: stage.accent }}>{stage.value}</div>
              </div>
            ))}
          </div>
        </section>

        {error ? (
          <div role="alert" style={S.errorBanner}>
            <div>
              <strong>API Notice:</strong> {error}
            </div>
            <button type="button" onClick={() => loadDashboard()} style={S.btnSecondary}>
              Retry Connection
            </button>
          </div>
        ) : null}

        {feedback ? (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            style={feedback.type === 'error' ? S.errorBanner : S.okBanner}
          >
            <span>{feedback.text}</span>
            {feedback.actionHref ? (
              <a href={feedback.actionHref} style={S.btnPrimaryLink}>
                {feedback.actionLabel || 'Continue'}
              </a>
            ) : null}
          </div>
        ) : null}

        {/* Import / Paste Leads JSON Drawer */}
        {importOpen ? (
          <section aria-label="Import Leads JSON Drawer" style={S.drawer}>
            <div style={S.drawerHeader}>
              <div>
                <h2 style={S.h2}>Import / Paste Leads JSON</h2>
                <p style={S.mutedText}>
                  Paste Output From The Poker Lead Finder Skill ({'`{ "leads": [...] }`'} Or Raw Array). Non-Verbatim Quotes And Suppressed Handles Are Filtered Automatically.
                </p>
              </div>
              <button type="button" onClick={() => setImportOpen(false)} style={S.btnGhost}>
                Close Drawer
              </button>
            </div>

            <form onSubmit={handleBatchImport}>
              <textarea
                rows={7}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder="Paste Leads JSON Array From Poker Lead Finder"
                aria-label="Leads JSON Payload"
                style={S.importTextarea}
              />
              <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center' }}>
                <button type="submit" disabled={importing} style={S.btnPrimary}>
                  {importing ? 'Verifying & Ingesting...' : 'Verify Quotes & Ingest Leads'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportJsonText('');
                    setImportResult(null);
                  }}
                  style={S.btnGhost}
                >
                  Reset JSON
                </button>
              </div>
            </form>

            {importResult ? (
              <div style={{ marginTop: 14 }}>
                {!importResult.ok ? (
                  <div role="alert" style={S.errorBanner}>
                    <span>{importResult.error}</span>
                  </div>
                ) : (
                  <div style={S.importSummaryBox}>
                    <div style={{ fontWeight: 700, color: '#34d399', marginBottom: 6 }}>
                      {`Ingested: ${importResult.ingestedCount} Verified Lead(s) · Rejected: ${importResult.rejectedCount}`}
                    </div>
                    {importResult.rejected.length > 0 ? (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#fca5a5', marginBottom: 4 }}>
                          Rejected Non-Verbatim Or Suppressed Rows:
                        </div>
                        <ul style={S.rejectList}>
                          {importResult.rejected.map((rej, idx) => (
                            <li key={idx}>
                              {`Row #${rej.index}${rej.authorHandle ? ` (@${rej.authorHandle})` : ''}: ${rej.reason}`}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Top Analytics Scorecard Bar */}
        <section aria-label="Growth Analytics Scorecard" style={S.scorecardGrid}>
          <div style={S.scoreCard}>
            <div style={S.scoreLabel}>Total Social Leads</div>
            <div style={S.scoreValue}>{analytics.totalSocialLeads}</div>
            <div style={S.scoreHint}>Verbatim-Verified Intent Posts</div>
          </div>
          <div style={S.scoreCard}>
            <div style={S.scoreLabel}>Total Funnel Captures</div>
            <div style={{ ...S.scoreValue, color: '#34d399' }}>{analytics.totalFunnelCaptures}</div>
            <div style={S.scoreHint}>Interactive Tool &amp; Start Captures</div>
          </div>
          <div style={S.scoreCard}>
            <div style={S.scoreLabel}>QR Viral Captures</div>
            <div style={{ ...S.scoreValue, color: '#38bdf8' }}>{analytics.qrViralCaptures}</div>
            <div style={S.scoreHint}>B2B2C Table-Tent Scan Multiplier</div>
          </div>
          <div style={S.scoreCard}>
            <div style={S.scoreLabel}>Claim Alerts Ready</div>
            <div style={{ ...S.scoreValue, color: '#00d4ff' }}>{analytics.claimAlertsReady}</div>
            <div style={S.scoreHint}>Unclaimed Rooms With 5+ Requests</div>
          </div>
        </section>

        {/* Vertical Filter Bar + 60-Day Anniversary Toggle + Language Filter */}
        <section aria-label="Vertical And Language Filters" style={S.filterPanel}>
          <div style={S.tabRow}>
            {VERTICAL_TABS.map((tab) => {
              const active = vertical === tab.key;
              return (
                <button
                  key={tab.key || 'all'}
                  type="button"
                  onClick={() => setVertical(tab.key)}
                  style={active ? S.pillActive : S.pill}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div style={S.secondaryFilterRow}>
            <button
              type="button"
              onClick={() => setAnniversaryOnly((prev) => !prev)}
              aria-pressed={anniversaryOnly}
              style={anniversaryOnly ? S.anniversaryBtnActive : S.anniversaryBtn}
            >
              60-Day Anniversary Renewals
            </button>

            <div style={S.langGroup} role="group" aria-label="Language Filter">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key || 'all-lang'}
                  type="button"
                  onClick={() => setLanguage(opt.key)}
                  style={language === opt.key ? S.langBtnActive : S.langBtn}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Lead Status Filter"
              style={S.select}
            >
              <option value="">All Active Statuses</option>
              <option value="found">Status: Found</option>
              <option value="messaged">Status: Messaged</option>
              <option value="clicked">Status: Clicked</option>
              <option value="captured">Status: Captured</option>
              <option value="converted">Status: Converted</option>
            </select>

            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSearchQuery('');
                }
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder="Search Handle, City, Venue, Or Quote"
              aria-label="Search Growth Leads"
              style={S.searchInput}
            />
          </div>
        </section>

        {/* View Tabs */}
        <nav aria-label="CRM Workspace Views" style={S.viewTabsBar}>
          {VIEW_TABS.map((tab) => {
            const active = activeView === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveView(tab.key)}
                style={active ? S.viewTabActive : S.viewTab}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* VIEW 1: Social Outreach Cards */}
        {activeView === 'outreach' ? (
          <section aria-label="Social Outreach Cards">
            {loading && filteredLeads.length === 0 ? (
              <div style={S.emptyBox}>Loading Scored Social Intent Leads...</div>
            ) : filteredLeads.length === 0 ? (
              <div style={S.emptyBox}>
                No Social Intent Leads Match Current Filters. Paste Leads JSON Or Clear Active Filters.
              </div>
            ) : (
              <div style={S.cardStack}>
                {filteredLeads.map((lead) => {
                  const whale = getWhalePillConfig(lead.whale_score);
                  const problems = toArrayQuotes(lead.quote_problem);
                  const wishes = toArrayQuotes(lead.quote_wish);
                  const objections = toArrayQuotes(lead.quote_objection);
                  const postHref = safeExternalUrl(lead.post_url);
                  const prebuiltFullUrl = `https://smarter.poker${lead.prebuilt_asset_path || '/start/home-game'}`;
                  const keywordReplyVal =
                    replyDrafts[lead.id] !== undefined ? replyDrafts[lead.id] : (lead.public_keyword_reply || '');
                  const dmVal =
                    dmDrafts[lead.id] !== undefined ? dmDrafts[lead.id] : (lead.outreach_message || '');
                  const isBusy = Boolean(busyLeadIds[lead.id]);
                  const isExpanded = Boolean(expandedRaw[lead.id]);
                  const locationStr = [lead.city, lead.state].filter(Boolean).join(', ');

                  return (
                    <article key={lead.id} style={S.leadCard}>
                      <div style={S.leadCardTop}>
                        <div style={S.badgeWrap}>
                          <span style={S.platformBadge}>{String(lead.platform || 'web').toUpperCase()}</span>
                          <span style={S.verticalBadge}>{formatVerticalLabel(lead.vertical)}</span>
                          <span
                            style={{
                              ...S.whaleBadge,
                              background: whale.bg,
                              borderColor: whale.border,
                              color: whale.color,
                            }}
                          >
                            {whale.label}
                          </span>
                          <span style={S.tierBadge}>{`Tier: ${lead.lead_tier || 'active_seeker'}`}</span>
                          <span style={S.statusBadge}>{`Status: ${lead.status || 'found'}`}</span>
                          {lead.language === 'es' || lead.language === 'pt' ? (
                            <span style={S.langPill}>{String(lead.language).toUpperCase()}</span>
                          ) : null}
                        </div>

                        <div style={S.metaRight}>
                          <strong style={{ color: '#f8fafc' }}>{`@${lead.author_handle}`}</strong>
                          {locationStr ? <span style={S.geoBadge}>{locationStr}</span> : null}
                          {lead.matched_venue_name ? (
                            <span style={S.venueBadge}>{`Local Room: ${lead.matched_venue_name}`}</span>
                          ) : null}
                          {lead.next_anniversary_remind_at ? (
                            <span style={S.annivBadge}>
                              {`60-Day Renewal: ${lead.next_anniversary_remind_at}`}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Verbatim Verified Quotes */}
                      <div style={S.quotesGrid}>
                        {problems.map((q, idx) => (
                          <div key={`p-${idx}`} style={S.quoteBoxProblem}>
                            <div style={S.quoteLabel}>Verbatim Problem Quote</div>
                            <div style={S.quoteText}>{`"${q}"`}</div>
                          </div>
                        ))}
                        {wishes.map((q, idx) => (
                          <div key={`w-${idx}`} style={S.quoteBoxWish}>
                            <div style={S.quoteLabel}>Verbatim Wish Quote</div>
                            <div style={S.quoteText}>{`"${q}"`}</div>
                          </div>
                        ))}
                        {objections.map((q, idx) => (
                          <div key={`o-${idx}`} style={S.quoteBoxObjection}>
                            <div style={S.quoteLabel}>Verbatim Objection Quote</div>
                            <div style={S.quoteText}>{`"${q}"`}</div>
                          </div>
                        ))}
                      </div>

                      {lead.why_fit ? (
                        <div style={S.whyFitRow}>
                          <strong>Fit Rationale:</strong> {lead.why_fit}
                        </div>
                      ) : null}

                      <div style={{ marginBottom: 14 }}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRaw((prev) => ({ ...prev, [lead.id]: !prev[lead.id] }))
                          }
                          style={S.expandBtn}
                        >
                          {isExpanded ? 'Hide Verbatim Source Post' : 'Expand Verbatim Source Post'}
                        </button>
                        {isExpanded ? <pre style={S.rawTextPre}>{lead.raw_text}</pre> : null}
                      </div>

                      {/* Editable Primary-Inbox Keyword Reply + Personalized Verbatim DM */}
                      <div style={S.draftsGrid}>
                        <div style={S.draftCol}>
                          <label style={S.draftLabel}>
                            Primary-Inbox Keyword-Trigger Public Reply
                          </label>
                          <textarea
                            rows={3}
                            value={keywordReplyVal}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [lead.id]: e.target.value }))
                            }
                            aria-label="Primary-Inbox Keyword-Trigger Public Reply"
                            style={S.draftTextarea}
                          />
                        </div>

                        <div style={S.draftCol}>
                          <label style={S.draftLabel}>
                            Personalized Verbatim DM
                          </label>
                          <textarea
                            rows={3}
                            value={dmVal}
                            onChange={(e) =>
                              setDmDrafts((prev) => ({ ...prev, [lead.id]: e.target.value }))
                            }
                            aria-label="Personalized Verbatim DM"
                            style={S.draftTextarea}
                          />
                        </div>
                      </div>

                      <div style={S.assetPreviewRow}>
                        <span style={{ color: '#94a3b8' }}>Pre-Built Funnel Asset:</span>{' '}
                        <code style={S.codeInline}>{prebuiltFullUrl}</code>
                      </div>

                      {/* Action Buttons */}
                      <div style={S.actionRow}>
                        {postHref ? (
                          <a
                            href={postHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={S.btnActionLink}
                          >
                            Open Source Post
                          </a>
                        ) : null}

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(`kw-${lead.id}`, keywordReplyVal, 'Keyword Reply')
                          }
                          style={S.btnAction}
                        >
                          {copiedKey === `kw-${lead.id}` ? 'Copied Keyword Reply' : 'Copy Keyword Reply'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(`dm-${lead.id}`, dmVal, 'Personal DM')
                          }
                          style={S.btnAction}
                        >
                          {copiedKey === `dm-${lead.id}` ? 'Copied Personal DM' : 'Copy Personal DM'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(`link-${lead.id}`, prebuiltFullUrl, 'Pre-Built Link')
                          }
                          style={S.btnActionPrimary}
                        >
                          {copiedKey === `link-${lead.id}` ? 'Copied Pre-Built Link' : 'Copy Pre-Built Link'}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => patchLeadStatus(lead.id, 'messaged')}
                          style={S.btnStatusMessaged}
                        >
                          Mark Messaged
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => patchLeadStatus(lead.id, 'converted')}
                          style={S.btnStatusConverted}
                        >
                          Mark Converted
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => suppressLeadHandle(lead)}
                          style={S.btnSuppress}
                        >
                          Suppress (DNC)
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        {/* VIEW 2: Captured Funnel & QR Leads */}
        {activeView === 'captured' ? (
          <section aria-label="Captured Funnel And QR Leads" style={S.panel}>
            <h2 style={S.h2}>Captured Funnel &amp; QR Leads</h2>
            <div style={S.tableWrap}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Vertical</th>
                    <th style={S.th}>Role</th>
                    <th style={S.th}>Organizer / Name</th>
                    <th style={S.th}>City / State</th>
                    <th style={S.th}>Table Code</th>
                    <th style={S.th}>QR Parent Source</th>
                    <th style={S.th}>Social Ref</th>
                    <th style={S.th}>Step</th>
                    <th style={S.th}>Invites</th>
                  </tr>
                </thead>
                <tbody>
                  {capturedLeads.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={S.tdEmpty}>
                        No Funnel Or QR Captures Recorded Yet.
                      </td>
                    </tr>
                  ) : (
                    capturedLeads.map((row) => (
                      <tr key={row.id}>
                        <td style={S.td}>{formatVerticalLabel(row.vertical)}</td>
                        <td style={S.td}>{row.role_type || 'host'}</td>
                        <td style={S.td}>{row.organization_name || row.display_name || '-'}</td>
                        <td style={S.td}>{[row.city, row.state].filter(Boolean).join(', ') || '-'}</td>
                        <td style={S.td}>
                          {row.table_code ? (
                            <Link
                              href={`/table-tent/${encodeURIComponent(row.table_code)}`}
                              style={S.navLink}
                            >
                              {row.table_code}
                            </Link>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td style={S.td}>
                          {row.parent_table_code ? (
                            <Link
                              href={`/table-tent/${encodeURIComponent(row.parent_table_code)}`}
                              style={S.qrSourceBadge}
                            >
                              {`QR Scan: ${row.parent_table_code}`}
                            </Link>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td style={S.td}>{row.source_ref_code || '-'}</td>
                        <td style={S.td}>{`Step ${row.step_completed ?? 1}`}</td>
                        <td style={S.td}>{row.invite_count ?? 0}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* VIEW 3: Club Reverse-Demand Alerts */}
        {activeView === 'demand' ? (
          <section aria-label="Club Reverse-Demand Alerts" style={S.panel}>
            <h2 style={S.h2}>Club Reverse-Demand Alerts</h2>
            <p style={S.mutedText}>
              Tracks Organic Player Requests For Unclaimed Local Poker Rooms. Once A Venue Reaches 5+ Requests, Sales Outreach Unlocks With Instant Proof Of Waiting Local Players.
            </p>
            <div style={S.tableWrap}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Poker Room</th>
                    <th style={S.th}>City / State</th>
                    <th style={S.th}>Player Requests</th>
                    <th style={S.th}>Claim Alert Status</th>
                    <th style={S.th}>Claim Funnel Action</th>
                  </tr>
                </thead>
                <tbody>
                  {venueDemand.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={S.tdEmpty}>
                        No Unclaimed Venue Demand Rows Recorded Yet.
                      </td>
                    </tr>
                  ) : (
                    venueDemand.map((v) => {
                      const claimHref = `/start/poker-club?city=${encodeURIComponent(v.city || '')}${
                        v.venue_slug ? `&venue=${encodeURIComponent(v.venue_slug)}` : ''
                      }`;
                      return (
                        <tr key={v.venue_key}>
                          <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>
                            {v.venue_name || v.venue_key}
                          </td>
                          <td style={S.td}>{[v.city, v.state].filter(Boolean).join(', ') || '-'}</td>
                          <td style={{ ...S.td, fontWeight: 700, color: '#38bdf8' }}>
                            {v.player_request_count ?? 0}
                          </td>
                          <td style={S.td}>
                            {v.claim_alert_ready ? (
                              <span style={S.alertReadyPill}>Claim Alert Ready (5+ Requests)</span>
                            ) : (
                              <span style={S.alertPendingPill}>Building Player Demand</span>
                            )}
                          </td>
                          <td style={S.td}>
                            <Link href={claimHref} style={S.navLink}>
                              Launch Pre-Filled Club Claim
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* VIEW 4: Orphaned & High-Demand Rooms */}
        {activeView === 'orphaned' ? (
          <section
            aria-label="Orphaned And High-Demand Rooms"
            data-testid="orphaned-venues-panel"
            style={S.panel}
          >
            <h2 style={S.h2}>Orphaned &amp; High-Demand Rooms</h2>
            <p style={S.mutedText}>
              Unclaimed Poker Near Me Rooms Ranked By Local Player Demand Signals And Table Count. Copy Personalized Claim Outreach Links In One Click.
            </p>
            <div style={S.tableWrap}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Poker Room</th>
                    <th style={S.th}>City / State</th>
                    <th style={S.th}>Tables / Type</th>
                    <th style={S.th}>Demand Signals</th>
                    <th style={S.th}>Pre-Filled Claim Path</th>
                    <th style={S.th}>1-Click Outreach Copy</th>
                  </tr>
                </thead>
                <tbody>
                  {orphanedVenues.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={S.tdEmpty}>
                        No Orphaned Or High-Demand Rooms Returned For Current Filter.
                      </td>
                    </tr>
                  ) : (
                    orphanedVenues.map((room, idx) => {
                      const rawSlug = String(
                        room.slug || room.venue_slug || room.venue_key || room.id || `room-${idx}`
                      ).trim();
                      const claimPath = `/start/poker-club?venue=${encodeURIComponent(rawSlug)}`;
                      const fullOutreachUrl = `https://smarter.poker${claimPath}`;
                      const copyKey = `orphan-${rawSlug}`;
                      const demandSignals =
                        room.player_request_count ??
                        room.demand_count ??
                        room.demandSignals ??
                        room.request_count ??
                        0;
                      const tablesLabel =
                        room.poker_tables || room.tables_count
                          ? `${room.poker_tables || room.tables_count} Tables`
                          : room.venue_type || 'Listed Room';

                      return (
                        <tr key={copyKey}>
                          <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>
                            {room.name || room.venue_name || rawSlug}
                          </td>
                          <td style={S.td}>
                            {[room.city, room.state].filter(Boolean).join(', ') || '-'}
                          </td>
                          <td style={S.td}>{tablesLabel}</td>
                          <td style={{ ...S.td, fontWeight: 700, color: '#34d399' }}>
                            {demandSignals}
                          </td>
                          <td style={S.td}>
                            <Link href={claimPath} style={S.navLink}>
                              {claimPath}
                            </Link>
                          </td>
                          <td style={S.td}>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(copyKey, fullOutreachUrl, 'Room Claim Outreach Link')
                              }
                              style={S.btnActionPrimary}
                            >
                              {copiedKey === copyKey ? 'Copied Claim Link' : 'Copy Outreach Link'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* VIEW 5: Win-Rate Attribution */}
        {activeView === 'attribution' ? (
          <section aria-label="Win-Rate Attribution" style={S.panel}>
            <h2 style={S.h2}>Win-Rate Attribution By Platform</h2>
            <div style={{ ...S.tableWrap, marginBottom: 26 }}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Platform</th>
                    <th style={S.th}>Found</th>
                    <th style={S.th}>Messaged</th>
                    <th style={S.th}>Captured</th>
                    <th style={S.th}>Converted</th>
                    <th style={S.th}>Capture Rate</th>
                    <th style={S.th}>Conversion Win Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {platformRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={S.tdEmpty}>
                        No Platform Attribution Data Available Yet.
                      </td>
                    </tr>
                  ) : (
                    platformRows.map((r) => (
                      <tr key={r.platform}>
                        <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>
                          {r.platform.toUpperCase()}
                        </td>
                        <td style={S.td}>{r.found}</td>
                        <td style={S.td}>{r.messaged}</td>
                        <td style={{ ...S.td, color: '#38bdf8' }}>{r.captured}</td>
                        <td style={{ ...S.td, color: '#34d399', fontWeight: 700 }}>{r.converted}</td>
                        <td style={S.td}>{`${r.capturePct}%`}</td>
                        <td style={{ ...S.td, fontWeight: 700, color: '#00d4ff' }}>{`${r.winPct}%`}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <h2 style={S.h2}>Cohort Funnel &amp; Viral Multiplier Breakdown By Vertical</h2>
            <div style={S.tableWrap}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Vertical</th>
                    <th style={S.th}>Social Found</th>
                    <th style={S.th}>Messaged</th>
                    <th style={S.th}>Social Captured</th>
                    <th style={S.th}>Social Capture Rate</th>
                    <th style={S.th}>Step-1 Captures</th>
                    <th style={S.th}>Step-2 Enriched</th>
                    <th style={S.th}>B2B2C QR Table Scans</th>
                    <th style={S.th}>Converted Users</th>
                  </tr>
                </thead>
                <tbody>
                  {verticalRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={S.tdEmpty}>
                        No Vertical Attribution Data Available Yet.
                      </td>
                    </tr>
                  ) : (
                    verticalRows.map((r) => (
                      <tr key={r.vertical}>
                        <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>{r.label}</td>
                        <td style={S.td}>{r.socialFound}</td>
                        <td style={S.td}>{r.socialMessaged}</td>
                        <td style={{ ...S.td, color: '#34d399' }}>{r.socialCaptured}</td>
                        <td style={S.td}>{`${r.capturePct}%`}</td>
                        <td style={{ ...S.td, color: '#38bdf8' }}>{r.funnelCaptures}</td>
                        <td style={{ ...S.td, color: '#34d399' }}>{r.step2Enriched}</td>
                        <td style={{ ...S.td, color: '#00d4ff', fontWeight: 700 }}>{r.qrTableScans}</td>
                        <td style={{ ...S.td, color: '#10b981', fontWeight: 700 }}>{r.convertedUsersCount}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

const S = {
  page: {
    minHeight: '100vh',
    background: '#06101e',
    color: '#e2e8f0',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  },
  container: {
    maxWidth: 1420,
    margin: '0 auto',
    padding: '26px 20px 72px',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 18,
    paddingBottom: 18,
    borderBottom: '1px solid #1e293b',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.09em',
    color: '#38bdf8',
    marginBottom: 4,
  },
  h1: {
    fontSize: 26,
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 6px',
  },
  h2: {
    fontSize: 18,
    fontWeight: 700,
    color: '#f8fafc',
    margin: '0 0 10px',
  },
  subline: {
    fontSize: 13,
    color: '#94a3b8',
    margin: 0,
  },
  navLink: {
    color: '#38bdf8',
    textDecoration: 'none',
    fontWeight: 600,
  },
  headerActions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  secretForm: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  secretInput: {
    background: '#0b192c',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '7px 10px',
    fontSize: 13,
    width: 195,
  },
  webhookBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    background: '#0a1829',
    border: '1px solid #1e3a5f',
    borderRadius: 0,
    padding: '10px 16px',
    marginBottom: 14,
  },
  webhookTitle: {
    fontSize: 11,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: '#94a3b8',
  },
  webhookItems: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
  },
  webhookItem: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
  },
  webhookDot: {
    width: 8,
    height: 8,
    display: 'inline-block',
  },
  channelReadyPill: {
    background: 'rgba(16, 185, 129, 0.18)',
    color: '#34d399',
    border: '1px solid rgba(16, 185, 129, 0.45)',
    borderRadius: 0,
    padding: '2px 8px',
    fontSize: 11,
    fontWeight: 800,
  },
  channelStandbyPill: {
    background: 'rgba(56, 189, 248, 0.14)',
    color: '#7dd3fc',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: 0,
    padding: '2px 8px',
    fontSize: 11,
    fontWeight: 700,
  },
  cohortStrip: {
    background: '#0b192c',
    border: '1px solid rgba(0, 212, 255, 0.32)',
    borderRadius: 0,
    padding: '14px 16px',
    marginBottom: 18,
  },
  cohortHeaderRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  cohortEyebrow: {
    fontSize: 11,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: '#00d4ff',
  },
  cohortSubHint: {
    fontSize: 12,
    color: '#94a3b8',
  },
  cohortGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
    gap: 10,
  },
  cohortCell: {
    background: '#06101e',
    border: '1px solid #1e3a5f',
    borderRadius: 0,
    padding: '10px 12px',
  },
  cohortLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  cohortValue: {
    fontSize: 20,
    fontWeight: 800,
    marginTop: 4,
  },
  scorecardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 14,
    marginBottom: 20,
  },
  scoreCard: {
    background: '#0b192c',
    border: '1px solid #1e3a5f',
    borderRadius: 0,
    padding: '15px 18px',
  },
  scoreLabel: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    color: '#94a3b8',
  },
  scoreValue: {
    fontSize: 28,
    fontWeight: 800,
    color: '#f8fafc',
    marginTop: 4,
  },
  scoreHint: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  filterPanel: {
    background: '#0b192c',
    border: '1px solid #1e293b',
    borderRadius: 0,
    padding: 14,
    marginBottom: 18,
  },
  tabRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  pill: {
    background: '#0f233d',
    color: '#cbd5e1',
    border: '1px solid #264063',
    borderRadius: 0,
    padding: '6px 14px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  pillActive: {
    background: '#0284c7',
    color: '#ffffff',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: '6px 14px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  secondaryFilterRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
  },
  anniversaryBtn: {
    background: '#0f233d',
    color: '#34d399',
    border: '1px solid rgba(52, 211, 153, 0.45)',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  anniversaryBtnActive: {
    background: 'rgba(16, 185, 129, 0.24)',
    color: '#f8fafc',
    border: '1px solid #10b981',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 13,
    fontWeight: 800,
    cursor: 'pointer',
  },
  langGroup: {
    display: 'inline-flex',
    border: '1px solid #334155',
    borderRadius: 0,
    overflow: 'hidden',
  },
  langBtn: {
    background: '#0a1628',
    color: '#94a3b8',
    border: 'none',
    padding: '7px 11px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },
  langBtnActive: {
    background: '#1e3a5f',
    color: '#ffffff',
    border: 'none',
    padding: '7px 11px',
    fontSize: 12,
    fontWeight: 800,
    cursor: 'pointer',
  },
  select: {
    background: '#06101e',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '7px 10px',
    fontSize: 13,
  },
  searchInput: {
    background: '#06101e',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 16,
    flex: 1,
    minWidth: 230,
  },
  viewTabsBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  viewTab: {
    background: '#0b192c',
    color: '#94a3b8',
    border: '1px solid #1e293b',
    borderRadius: 0,
    padding: '9px 15px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  viewTabActive: {
    background: '#112a46',
    color: '#38bdf8',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: '9px 15px',
    fontSize: 13,
    fontWeight: 800,
    cursor: 'pointer',
  },
  drawer: {
    background: '#0c1d33',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: 18,
    marginBottom: 20,
  },
  drawerHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
  },
  importTextarea: {
    width: '100%',
    boxSizing: 'border-box',
    background: '#06101e',
    color: '#e2e8f0',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: 12,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 12,
  },
  importSummaryBox: {
    background: 'rgba(16, 185, 129, 0.1)',
    border: '1px solid rgba(16, 185, 129, 0.4)',
    borderRadius: 0,
    padding: 12,
  },
  rejectList: {
    margin: 0,
    paddingLeft: 18,
    fontSize: 12,
    color: '#fecaca',
    lineHeight: 1.6,
  },
  cardStack: {
    display: 'grid',
    gap: 16,
  },
  leadCard: {
    background: '#0b192c',
    border: '1px solid #1e3a5f',
    borderRadius: 0,
    padding: 18,
  },
  leadCardTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  badgeWrap: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  platformBadge: {
    background: '#1e293b',
    color: '#38bdf8',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 11,
    fontWeight: 800,
  },
  verticalBadge: {
    background: 'rgba(56, 189, 248, 0.14)',
    color: '#e0f2fe',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 11,
    fontWeight: 700,
  },
  whaleBadge: {
    border: '1px solid',
    borderRadius: 0,
    padding: '3px 10px',
    fontSize: 11,
    fontWeight: 800,
  },
  tierBadge: {
    background: '#11223a',
    color: '#cbd5e1',
    border: '1px solid #264063',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 11,
  },
  statusBadge: {
    background: '#0f233d',
    color: '#7dd3fc',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 11,
    fontWeight: 700,
  },
  langPill: {
    background: 'rgba(0, 212, 255, 0.18)',
    color: '#00d4ff',
    border: '1px solid rgba(0, 212, 255, 0.4)',
    borderRadius: 0,
    padding: '2px 7px',
    fontSize: 11,
    fontWeight: 800,
  },
  metaRight: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    fontSize: 13,
  },
  geoBadge: {
    background: '#132842',
    color: '#cbd5e1',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 12,
  },
  venueBadge: {
    background: 'rgba(16, 185, 129, 0.16)',
    color: '#6ee7b7',
    border: '1px solid rgba(16, 185, 129, 0.4)',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 12,
    fontWeight: 600,
  },
  annivBadge: {
    background: 'rgba(56, 189, 248, 0.18)',
    color: '#7dd3fc',
    border: '1px solid rgba(56, 189, 248, 0.45)',
    borderRadius: 0,
    padding: '3px 8px',
    fontSize: 12,
    fontWeight: 700,
  },
  quotesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: 10,
    marginBottom: 12,
  },
  quoteBoxProblem: {
    background: 'rgba(239, 68, 68, 0.08)',
    borderLeft: '3px solid #f87171',
    padding: '8px 12px',
    borderRadius: 0,
  },
  quoteBoxWish: {
    background: 'rgba(16, 185, 129, 0.08)',
    borderLeft: '3px solid #34d399',
    padding: '8px 12px',
    borderRadius: 0,
  },
  quoteBoxObjection: {
    background: 'rgba(56, 189, 248, 0.08)',
    borderLeft: '3px solid #38bdf8',
    padding: '8px 12px',
    borderRadius: 0,
  },
  quoteLabel: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    color: '#94a3b8',
    fontWeight: 700,
    marginBottom: 3,
  },
  quoteText: {
    fontSize: 13,
    color: '#f1f5f9',
    lineHeight: 1.45,
  },
  whyFitRow: {
    fontSize: 12,
    color: '#94a3b8',
    marginBottom: 10,
  },
  expandBtn: {
    background: 'transparent',
    color: '#38bdf8',
    border: 'none',
    padding: 0,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
  },
  rawTextPre: {
    marginTop: 8,
    background: '#06101e',
    border: '1px solid #1e293b',
    borderRadius: 0,
    padding: 12,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    fontSize: 12,
    color: '#cbd5e1',
    lineHeight: 1.5,
  },
  draftsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
    gap: 12,
    marginBottom: 10,
  },
  draftCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: 5,
  },
  draftLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  draftTextarea: {
    width: '100%',
    boxSizing: 'border-box',
    background: '#06101e',
    color: '#f8fafc',
    border: '1px solid #264063',
    borderRadius: 0,
    padding: '8px 10px',
    fontSize: 13,
    lineHeight: 1.45,
  },
  assetPreviewRow: {
    fontSize: 12,
    marginBottom: 12,
  },
  codeInline: {
    background: '#06101e',
    color: '#7dd3fc',
    padding: '2px 6px',
    borderRadius: 0,
    fontSize: 12,
  },
  actionRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    borderTop: '1px solid #1e293b',
  },
  btnPrimary: {
    background: '#0284c7',
    color: '#ffffff',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: '8px 14px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnPrimaryActive: {
    background: '#0369a1',
    color: '#ffffff',
    border: '1px solid #7dd3fc',
    borderRadius: 0,
    padding: '8px 14px',
    fontSize: 13,
    fontWeight: 800,
    cursor: 'pointer',
  },
  btnEmerald: {
    background: 'rgba(16, 185, 129, 0.2)',
    color: '#34d399',
    border: '1px solid #10b981',
    borderRadius: 0,
    padding: '8px 14px',
    fontSize: 13,
    fontWeight: 800,
    cursor: 'pointer',
  },
  btnPrimaryLink: {
    background: '#0284c7',
    color: '#ffffff',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: '6px 12px',
    fontSize: 12,
    fontWeight: 700,
    textDecoration: 'none',
  },
  btnSecondary: {
    background: '#132842',
    color: '#e2e8f0',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '8px 13px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnGhost: {
    background: 'transparent',
    color: '#94a3b8',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '7px 11px',
    fontSize: 12,
    cursor: 'pointer',
  },
  btnActionLink: {
    display: 'inline-flex',
    alignItems: 'center',
    background: '#1e293b',
    color: '#38bdf8',
    border: '1px solid #334155',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 12,
    fontWeight: 700,
    textDecoration: 'none',
  },
  btnAction: {
    background: '#132842',
    color: '#e2e8f0',
    border: '1px solid #264063',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnActionPrimary: {
    background: '#0284c7',
    color: '#ffffff',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnStatusMessaged: {
    background: 'rgba(56, 189, 248, 0.14)',
    color: '#7dd3fc',
    border: '1px solid rgba(56, 189, 248, 0.4)',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnStatusConverted: {
    background: 'rgba(16, 185, 129, 0.18)',
    color: '#6ee7b7',
    border: '1px solid rgba(16, 185, 129, 0.45)',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnSuppress: {
    background: 'rgba(239, 68, 68, 0.15)',
    color: '#fca5a5',
    border: '1px solid rgba(239, 68, 68, 0.45)',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },
  panel: {
    background: '#0b192c',
    border: '1px solid #1e293b',
    borderRadius: 0,
    padding: 20,
  },
  mutedText: {
    fontSize: 13,
    color: '#94a3b8',
    margin: '0 0 14px',
  },
  tableWrap: {
    overflowX: 'auto',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13,
  },
  th: {
    textAlign: 'left',
    padding: '9px 10px',
    borderBottom: '1px solid #264063',
    color: '#94a3b8',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  td: {
    padding: '10px',
    borderBottom: '1px solid #162840',
    color: '#cbd5e1',
    verticalAlign: 'middle',
  },
  tdEmpty: {
    padding: 24,
    textAlign: 'center',
    color: '#64748b',
  },
  qrSourceBadge: {
    display: 'inline-block',
    background: 'rgba(56, 189, 248, 0.15)',
    color: '#7dd3fc',
    border: '1px solid rgba(56, 189, 248, 0.4)',
    borderRadius: 0,
    padding: '2px 8px',
    fontSize: 11,
    fontWeight: 700,
    textDecoration: 'none',
  },
  alertReadyPill: {
    display: 'inline-block',
    background: 'rgba(16, 185, 129, 0.2)',
    color: '#34d399',
    border: '1px solid #10b981',
    borderRadius: 0,
    padding: '3px 10px',
    fontSize: 11,
    fontWeight: 800,
  },
  alertPendingPill: {
    display: 'inline-block',
    background: '#132842',
    color: '#94a3b8',
    borderRadius: 0,
    padding: '3px 10px',
    fontSize: 11,
  },
  emptyBox: {
    background: '#0b192c',
    border: '1px solid #1e293b',
    borderRadius: 0,
    padding: 36,
    textAlign: 'center',
    color: '#94a3b8',
    fontSize: 14,
  },
  errorBanner: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    background: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid rgba(239, 68, 68, 0.5)',
    color: '#fecaca',
    borderRadius: 0,
    padding: '12px 16px',
    marginBottom: 16,
    fontSize: 13,
  },
  okBanner: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    background: 'rgba(16, 185, 129, 0.16)',
    border: '1px solid rgba(16, 185, 129, 0.5)',
    color: '#d1fae5',
    borderRadius: 0,
    padding: '12px 16px',
    marginBottom: 16,
    fontSize: 13,
  },
};
