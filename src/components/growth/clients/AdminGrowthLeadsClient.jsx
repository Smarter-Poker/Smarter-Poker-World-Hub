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
import Link from 'next/link';
import { useRouter } from 'next/router';
import { getAccessToken } from '../../../lib/authUtils';
import {
  adminFetch,
  buildAdminMfaHref,
  resolveFreshAccessToken,
} from '../../../lib/admin/adminClientFetch';
import { ALLOWED_VERTICALS, VERTICAL_CONFIG } from '../../../lib/growth/pokerLeadEngine.mjs';

const VALID_VIEW_TABS = new Set([
  'outreach',
  'approval_queue',
  'captured',
  'demand',
  'orphaned',
  'attribution',
]);

function readInitialUrlFilters() {
  if (typeof window === 'undefined') {
    return {
      tab: 'outreach',
      explicitTab: false,
      vertical: '',
      lang: '',
      anniversary: false,
      search: '',
      lead: '',
    };
  }
  try {
    const sp = new URLSearchParams(window.location.search || '');
    const rawTab = String(sp.get('tab') || '').trim().toLowerCase();
    const hasExplicitTab = VALID_VIEW_TABS.has(rawTab);
    const rawVert = String(sp.get('vertical') || '').trim().toLowerCase();
    const rawLang = String(sp.get('lang') || sp.get('language') || '').trim().toLowerCase();
    const rawAnniv = String(sp.get('anniversary') || '').trim().toLowerCase();
    const rawSearch = String(sp.get('search') || '').trim();
    const rawLead = String(sp.get('lead') || '').trim();
    return {
      tab: hasExplicitTab ? rawTab : 'outreach',
      explicitTab: hasExplicitTab,
      vertical: ALLOWED_VERTICALS.includes(rawVert) ? rawVert : '',
      lang: ['en', 'es', 'pt'].includes(rawLang) ? rawLang : '',
      anniversary: rawAnniv === '1' || rawAnniv === 'true',
      search: rawSearch,
      lead: rawLead,
    };
  } catch {
    return {
      tab: 'outreach',
      explicitTab: false,
      vertical: '',
      lang: '',
      anniversary: false,
      search: '',
      lead: '',
    };
  }
}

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
  { key: 'creators', label: 'Poker Creators And Streamers' },
];

const LANGUAGE_OPTIONS = [
  { key: '', label: 'All' },
  { key: 'en', label: 'EN' },
  { key: 'es', label: 'ES' },
  { key: 'pt', label: 'PT' },
];

const VIEW_TABS = [
  { key: 'outreach', label: 'Social Outreach Cards' },
  { key: 'approval_queue', label: 'Reddit & LinkedIn Approval Drafts' },
  { key: 'captured', label: 'Captured Funnel & QR Leads' },
  { key: 'demand', label: 'Club Reverse-Demand Alerts' },
  { key: 'orphaned', label: 'Orphaned & High-Demand Rooms' },
  { key: 'attribution', label: 'ROI & Win-Rate Attribution' },
];

const DRY_RUN_KEYWORDS = ['CLOCK', 'CHARITY', 'BAR', 'CLUB', 'PLAY', 'CREATOR', 'PARTNER', 'CAMPUS'];

const CANONICAL_REEL_SPECS = [
  { reelId: 'reel_01', keyword: 'CLOCK', vertical: 'home_games', label: 'Home Game TV Clock & Waitlist' },
  { reelId: 'reel_02', keyword: 'CHARITY', vertical: 'charities', label: 'Charity Poker Night-In-A-Box' },
  { reelId: 'reel_03', keyword: 'BAR', vertical: 'bar_leagues', label: 'No-Cost Bar & Pub Poker League' },
  { reelId: 'reel_04', keyword: 'CLUB', vertical: 'poker_clubs', label: 'Card Room Demand & Commander' },
  { reelId: 'reel_05', keyword: 'PLAY', vertical: 'online_players', label: '3-Hand EV Quiz & Freerolls' },
  { reelId: 'reel_06', keyword: 'CREATOR', vertical: 'creators', label: 'Streamer Sub-Games & OBS HUD' },
  { reelId: 'reel_07', keyword: 'PARTNER', vertical: 'casino_vendors', label: 'Casino Party Fleet & Rentals' },
  { reelId: 'reel_08', keyword: 'CAMPUS', vertical: 'college_corporate', label: 'Campus & Corporate League Suite' },
];

function detectSocialLeadUrgency(lead) {
  const direct = String(lead?.urgency_window || lead?.urgencyWindow || '').trim().toLowerCase();
  const hayNotes = `${String(lead?.admin_notes || '')} ${String(lead?.why_fit || '')}`;
  const hayRaw = String(lead?.raw_text || '');
  if (
    direct === 'urgent_tonight' ||
    /\[URGENT-TONIGHT\]/i.test(hayNotes) ||
    /\b(tonight|this evening|game tonight|playing tonight|esta noche|hoje a noite)\b/i.test(hayRaw)
  ) {
    return 'urgent_tonight';
  }
  if (
    direct === 'this_weekend' ||
    /\[THIS-WEEKEND\]/i.test(hayNotes) ||
    /\b(this weekend|friday night|saturday night|sunday night|este fin de semana|fim de semana)\b/i.test(hayRaw)
  ) {
    return 'this_weekend';
  }
  return '';
}

const TRIAGE_PILLS = [
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'vip_starred', label: 'VIP Starred' },
  { key: 'snoozed', label: 'Snoozed' },
  { key: 'suppressed', label: 'Suppressed' },
];

const SOCIAL_BIO_CHANNELS = [
  { key: 'instagram_bio', label: 'Instagram Profile Bio' },
  { key: 'instagram_reels', label: 'Instagram Reels Caption' },
  { key: 'tiktok_bio', label: 'TikTok Profile Bio' },
  { key: 'youtube_channel', label: 'YouTube Channel Description' },
  { key: 'youtube_shorts', label: 'YouTube Shorts Pinned Link' },
  { key: 'twitch_panel', label: 'Twitch Stream Panel' },
  { key: 'kick_panel', label: 'Kick Creator Panel' },
  { key: 'x_twitter_bio', label: 'X / Twitter Profile Bio' },
  { key: 'facebook_page', label: 'Facebook Page Bio' },
  { key: 'facebook_groups', label: 'Facebook Poker Groups' },
  { key: 'reddit_profile', label: 'Reddit Organizer Profile' },
  { key: 'linkedin_company', label: 'LinkedIn Company Page' },
  { key: 'discord_welcome', label: 'Discord Welcome Channel' },
  { key: 'telegram_pinned', label: 'Telegram Pinned Header' },
  { key: 'whatsapp_community', label: 'WhatsApp Community Info' },
  { key: 'threads_bio', label: 'Threads Profile Bio' },
  { key: 'bluesky_bio', label: 'Bluesky Profile Bio' },
  { key: 'podcast_notes', label: 'Poker Podcast Show Notes' },
  { key: 'newsletter_footer', label: 'Email Newsletter Footer' },
  { key: 'dealer_card_qr', label: 'Printed Dealer Card Bio' },
];

const VERTICAL_START_PATHS = {
  '': '/start/hub',
  home_games: '/start/home-game',
  poker_clubs: '/start/poker-club',
  charities: '/start/charity-poker',
  online_players: '/start/play-online',
  casino_vendors: '/start/casino-vendor',
  college_corporate: '/start/campus-league',
  bar_leagues: '/start/bar-league',
  creators: '/start/creator',
};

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
  const router = useRouter();
  const initialUrlRef = useRef(null);
  if (!initialUrlRef.current) {
    initialUrlRef.current = readInitialUrlFilters();
  }
  const explicitTabRef = useRef(Boolean(initialUrlRef.current.explicitTab));
  const scrolledLeadRef = useRef('');

  const [vertical, setVertical] = useState(initialUrlRef.current.vertical);
  const [language, setLanguage] = useState(initialUrlRef.current.lang);
  const [anniversaryOnly, setAnniversaryOnly] = useState(initialUrlRef.current.anniversary);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState(initialUrlRef.current.search);
  const [activeView, setActiveView] = useState(initialUrlRef.current.tab);
  const [highlightedLeadId, setHighlightedLeadId] = useState(initialUrlRef.current.lead);
  const [importOpen, setImportOpen] = useState(false);
  const [bioLinksOpen, setBioLinksOpen] = useState(false);
  const [bioTargetVertical, setBioTargetVertical] = useState('');
  const [webhookSetupOpen, setWebhookSetupOpen] = useState(false);
  const [dryRunKeyword, setDryRunKeyword] = useState('CLOCK');
  const [dryRunCommentText, setDryRunCommentText] = useState('Send me the free CLOCK setup!');
  const [dryRunPlatform, setDryRunPlatform] = useState('instagram');
  const [dryRunBusy, setDryRunBusy] = useState(false);
  const [dryRunResult, setDryRunResult] = useState(null);
  const [triageBusyIds, setTriageBusyIds] = useState({});

  const [secretInput, setSecretInput] = useState('');
  const [savedSecret, setSavedSecret] = useState('');
  const [hasBearer, setHasBearer] = useState(false);

  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingCapturedCsv, setExportingCapturedCsv] = useState(false);
  const [coalescingKey, setCoalescingKey] = useState('');
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [leads, setLeads] = useState([]);
  const [capturedLeads, setCapturedLeads] = useState([]);
  const [duplicateGroups, setDuplicateGroups] = useState([]);
  const [venueDemand, setVenueDemand] = useState([]);
  const [orphanedVenues, setOrphanedVenues] = useState([]);
  const [cohortTelemetry, setCohortTelemetry] = useState(DEFAULT_COHORT_TELEMETRY);
  const [webhookHealth, setWebhookHealth] = useState(null);
  const [webhookDiagnostics, setWebhookDiagnostics] = useState(null);
  const [pipelineHealth, setPipelineHealth] = useState(null);
  const [roiLeaderboard, setRoiLeaderboard] = useState([]);
  const [reelKeywordVelocity, setReelKeywordVelocity] = useState([]);
  const [socialBioLinks, setSocialBioLinks] = useState([]);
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

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query || {};
    if (typeof q.tab === 'string') {
      const cleanTab = q.tab.trim().toLowerCase();
      if (VALID_VIEW_TABS.has(cleanTab)) {
        explicitTabRef.current = true;
        setActiveView(cleanTab);
      }
    }
    if (typeof q.vertical === 'string') {
      const cleanVert = q.vertical.trim().toLowerCase();
      if (ALLOWED_VERTICALS.includes(cleanVert)) {
        setVertical(cleanVert);
      }
    }
    const rawLang = typeof q.lang === 'string' ? q.lang : typeof q.language === 'string' ? q.language : '';
    if (rawLang) {
      const cleanLang = rawLang.trim().toLowerCase();
      if (['en', 'es', 'pt'].includes(cleanLang)) {
        setLanguage(cleanLang);
      }
    }
    if (q.anniversary === '1' || q.anniversary === 'true') {
      setAnniversaryOnly(true);
    }
    if (typeof q.search === 'string' && q.search.trim()) {
      setSearchQuery(q.search.trim());
    }
    if (typeof q.lead === 'string' && q.lead.trim()) {
      setHighlightedLeadId(q.lead.trim());
    }
  }, [router.isReady, router.query]);

  const requestGrowthAdminApi = useCallback(async (url, options = {}, secretOverride) => {
    const activeSecret =
      secretOverride !== undefined ? secretOverride : readAdminSecretFromSession();
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';

    if (activeSecret) {
      const { headers: rawHeaders = {}, signal: externalSignal, ...rest } = options;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let onExtAbort = null;
      if (controller && externalSignal) {
        if (externalSignal.aborted) {
          controller.abort();
        } else if (typeof externalSignal.addEventListener === 'function') {
          onExtAbort = () => controller.abort();
          externalSignal.addEventListener('abort', onExtAbort, { once: true });
        }
      }
      const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;
      try {
        const freshBearer =
          (await resolveFreshAccessToken(false).catch(() => null)) || readBearerTokenFromStorage();
        setHasBearer(Boolean(freshBearer));
        const response = await fetch(url, {
          ...rest,
          credentials: 'include',
          headers: {
            ...rawHeaders,
            'x-admin-secret': activeSecret,
            ...(freshBearer ? { Authorization: `Bearer ${freshBearer}` } : {}),
          },
          ...(controller ? { signal: controller.signal } : externalSignal ? { signal: externalSignal } : {}),
        });
        return { response, redirected: false };
      } finally {
        if (timer) clearTimeout(timer);
        if (onExtAbort && externalSignal && typeof externalSignal.removeEventListener === 'function') {
          externalSignal.removeEventListener('abort', onExtAbort);
        }
      }
    }

    const result = await adminFetch(url, {
      ...options,
      timeoutMs: 20_000,
      redirectPath: currentDeepLink,
    });
    if (!result.tokenMissing && !result.redirected) {
      setHasBearer(true);
    }
    return result;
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

    try {
      const { response: res, redirected } = await requestGrowthAdminApi(
        `/api/admin/growth-leads?${params.toString()}`,
        {
          method: 'GET',
          ...(controller ? { signal: controller.signal } : {}),
        },
        secretOverride
      );
      if (abortRef.current !== controller) return;
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (abortRef.current !== controller) return;

      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        setError(json.error || 'Second-Factor Verification Required.');
        setLoading(false);
        return;
      }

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
      setDuplicateGroups(Array.isArray(json.duplicateGroups) ? json.duplicateGroups : []);
      setVenueDemand(Array.isArray(json.venueDemand) ? json.venueDemand : []);
      setOrphanedVenues(Array.isArray(json.orphanedVenues) ? json.orphanedVenues : []);
      setAnalytics(nextAnalytics);
      setCohortTelemetry(normalizeCohortTelemetry(json.cohortTelemetry, nextAnalytics));
      setWebhookHealth(json.webhookHealth && typeof json.webhookHealth === 'object' ? json.webhookHealth : {});
      setWebhookDiagnostics(
        json.webhookDiagnostics && typeof json.webhookDiagnostics === 'object'
          ? json.webhookDiagnostics
          : json.webhookHealth && typeof json.webhookHealth === 'object'
            ? json.webhookHealth
            : {}
      );
      setPipelineHealth(json.pipelineHealth && typeof json.pipelineHealth === 'object' ? json.pipelineHealth : null);
      setRoiLeaderboard(Array.isArray(json.roiLeaderboard) ? json.roiLeaderboard : []);
      setReelKeywordVelocity(Array.isArray(json.reelKeywordVelocity) ? json.reelKeywordVelocity : []);
      setSocialBioLinks(Array.isArray(json.socialBioLinks) ? json.socialBioLinks : []);
      setGeneratedAt(json.generatedAt || new Date().toISOString());
      setLoading(false);
    } catch (err) {
      if (abortRef.current !== controller) return;
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Failed To Load Growth Leads Console.');
      setLoading(false);
    }
  }, [anniversaryOnly, language, requestGrowthAdminApi, statusFilter, vertical]);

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
      const { response: res, redirected } = await requestGrowthAdminApi(exportUrl, {
        method: 'GET',
      });
      if (redirected || !res) return;
      if (res.status === 403) {
        const json = await res.json().catch(() => ({}));
        if (json?.requiresMfa) {
          setFeedback({
            type: 'error',
            text: json.error || 'Second-Factor Verification Required.',
            actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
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

  const handleExportCapturedCsv = async () => {
    setExportingCapturedCsv(true);
    setFeedback(null);
    try {
      const verticalFilter = vertical || '';
      const exportUrl = `/api/admin/growth-leads?export=captured_csv&vertical=${encodeURIComponent(verticalFilter)}`;
      const { response: res, redirected } = await requestGrowthAdminApi(exportUrl, {
        method: 'GET',
      });
      if (redirected || !res) return;
      if (res.status === 403) {
        const json = await res.json().catch(() => ({}));
        if (json?.requiresMfa) {
          setFeedback({
            type: 'error',
            text: json.error || 'Second-Factor Verification Required.',
            actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
            actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
          });
          return;
        }
      }
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Export Captured Leads CSV (HTTP ${res.status}).`,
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
          `smarter-poker-captured-leads-${verticalFilter || 'all'}.csv`
        );
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      setFeedback({
        type: 'ok',
        text: 'Downloaded Captured Organizer Leads CSV.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Exporting Captured Leads CSV.',
      });
    } finally {
      setExportingCapturedCsv(false);
    }
  };

  const handleCoalesceDuplicateGroup = async (grp, groupKey) => {
    if (!grp?.primaryId || !Array.isArray(grp.duplicateIds) || grp.duplicateIds.length === 0) return;
    setCoalescingKey(groupKey);
    setFeedback(null);
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'coalesce_duplicate_leads',
          primaryId: grp.primaryId,
          duplicateIds: grp.duplicateIds,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Coalesce Duplicate Contacts (HTTP ${res.status}).`,
        });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Coalesced ${grp.duplicateIds.length} Duplicate Lead Row(s) Into Primary Contact.`,
      });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Coalescing Duplicate Contacts.',
      });
    } finally {
      setCoalescingKey('');
    }
  };

  const patchLeadStatus = async (leadId, nextStatus) => {
    setBusyLeadIds((prev) => ({ ...prev, [leadId]: true }));
    setFeedback(null);
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: leadId, status: nextStatus }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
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
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'suppress',
          suppressionType: 'handle',
          value: lead.author_handle,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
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
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ leads: leadsPayload }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setImportResult({
          ok: false,
          error: json.error || 'Second-Factor Verification Required To Import Leads.',
        });
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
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

  const handleSimulateCommentDryRun = async (e) => {
    if (e) e.preventDefault();
    setDryRunBusy(true);
    setDryRunResult(null);
    setFeedback(null);
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'simulate_comment_dm',
          keyword: dryRunKeyword,
          commentText: dryRunCommentText,
          platform: dryRunPlatform,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        setDryRunResult({
          ok: false,
          error: json.error || 'Second-Factor Verification Required.',
        });
        return;
      }
      if (!res.ok) {
        setDryRunResult({
          ok: false,
          error: json.error || `Dry-Run Failed (HTTP ${res.status})`,
        });
        return;
      }
      setDryRunResult({
        ok: true,
        matchedKeyword: json.matchedKeyword || json.keyword || dryRunKeyword,
        matchedVertical: json.matchedVertical || json.vertical || 'home_games',
        publicReply:
          json.publicReply ||
          json.publicKeywordReply ||
          `Sent your ${dryRunKeyword} kit to your primary DM inbox!`,
        dmText:
          json.dmText ||
          json.dmMessage ||
          json.outreachMessage ||
          'Here is your personalized Smarter.Poker link.',
        funnelUrl: json.funnelUrl || json.targetUrl || 'https://smarter.poker/start/hub',
      });
    } catch (err) {
      setDryRunResult({
        ok: false,
        error: err?.message || 'Network Error Running Comment-To-DM Simulation.',
      });
    } finally {
      setDryRunBusy(false);
    }
  };

  const handleTriageCapturedLead = async (leadRow, triageKey) => {
    if (!leadRow?.id) return;
    setTriageBusyIds((prev) => ({ ...prev, [leadRow.id]: true }));
    setFeedback(null);
    try {
      const payload = {
        action: 'triage_lead',
        id: leadRow.id,
        leadId: leadRow.id,
        targetTable: 'growth_captured_leads',
        triageStatus: triageKey,
        triage_status: triageKey,
      };
      let { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (redirected || !res) return;
      if (res.status === 405 || res.status === 400) {
        const retryOut = await requestGrowthAdminApi('/api/admin/growth-leads', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        res = retryOut.response;
        redirected = retryOut.redirected;
        if (redirected || !res) return;
      }
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json.error || `Could Not Triage Lead (HTTP ${res.status})`,
        });
        return;
      }
      setCapturedLeads((prev) =>
        prev.map((item) =>
          item.id === leadRow.id
            ? {
                ...item,
                ...(json.lead || {}),
                triage_status: triageKey,
                triageStatus: triageKey,
              }
            : item
        )
      );
      setFeedback({
        type: 'ok',
        text: `Triaged ${leadRow.organization_name || leadRow.display_name || leadRow.table_code || 'Lead'} As ${triageKey.toUpperCase()}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Updating Triage Status.',
      });
    } finally {
      setTriageBusyIds((prev) => {
        const next = { ...prev };
        delete next[leadRow.id];
        return next;
      });
    }
  };

  const watchdogMetrics = useMemo(() => {
    const ph = pipelineHealth && typeof pipelineHealth === 'object' ? pipelineHealth : {};
    const nowMs = Date.now();
    const recentCapturesFallback = capturedLeads.filter((c) => {
      const ts = c?.created_at ? Date.parse(c.created_at) : NaN;
      return Number.isFinite(ts) && nowMs - ts <= 86400000;
    }).length;
    const recentSocialFallback = leads.filter((l) => {
      const ts = l?.created_at ? Date.parse(l.created_at) : NaN;
      return Number.isFinite(ts) && nowMs - ts <= 86400000;
    }).length;
    const creatorFallback = capturedLeads.filter(
      (c) => c?.vertical === 'creators' || c?.role_type === 'creator_partner'
    ).length;

    return [
      {
        id: 'captures',
        label: '24h Funnel Captures',
        value: Number(ph.captures24h ?? ph.captures_24h ?? recentCapturesFallback) || 0,
        color: '#10b981',
      },
      {
        id: 'receipts',
        label: '24h Receipt Deliveries',
        value: Number(ph.receiptDeliveries24h ?? ph.receiptsSent24h ?? ph.receipt_deliveries_24h ?? recentCapturesFallback) || 0,
        color: '#38bdf8',
      },
      {
        id: 'harvested',
        label: '24h Social Harvested',
        value: Number(ph.socialLeadsHarvested24h ?? ph.harvested24h ?? ph.social_leads_harvested_24h ?? recentSocialFallback) || 0,
        color: '#f8fafc',
      },
      {
        id: 'failures',
        label: '24h DM Failures',
        value: Number(ph.dmFailures24h ?? ph.dm_failures_24h ?? 0) || 0,
        color: '#f8fafc',
      },
      {
        id: 'suppressions',
        label: 'DNC Suppressions',
        value: Number(ph.suppressionsCount ?? ph.suppressions24h ?? ph.suppressions_count ?? 0) || 0,
        color: '#cbd5e1',
      },
      {
        id: 'creators',
        label: 'Creator Partners',
        value: Number(ph.creatorPartnersCount ?? ph.creatorPartners ?? ph.creator_partners ?? creatorFallback) || 0,
        color: '#38bdf8',
      },
    ];
  }, [pipelineHealth, capturedLeads, leads]);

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

  const approvalDraftLeads = useMemo(() => {
    return filteredLeads.filter((l) => {
      const plat = String(l.platform || '').toLowerCase();
      return Boolean(l.approval_draft_text) || plat === 'reddit' || plat === 'linkedin';
    });
  }, [filteredLeads]);

  const filteredCapturedLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return capturedLeads;
    return capturedLeads.filter((row) => {
      const hay = [
        row.id,
        row.organization_name,
        row.display_name,
        row.email,
        row.phone_e164,
        row.phone,
        row.city,
        row.state,
        row.table_code,
        row.parent_table_code,
        row.matched_venue_name,
        row.venue_name,
        row.vertical,
        row.role_type,
        row.b2b_domain_tier,
        row.domain_tier,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [capturedLeads, searchQuery]);

  const filteredVenueDemand = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return venueDemand;
    return venueDemand.filter((v) => {
      const hay = [v.venue_name, v.venue_key, v.venue_slug, v.city, v.state]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [venueDemand, searchQuery]);

  const filteredOrphanedVenues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orphanedVenues;
    return orphanedVenues.filter((room) => {
      const hay = [
        room.name,
        room.venue_name,
        room.slug,
        room.venue_slug,
        room.venue_key,
        room.city,
        room.state,
        room.venue_type,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orphanedVenues, searchQuery]);

  useEffect(() => {
    if (loading || !highlightedLeadId) return;
    if (!explicitTabRef.current) {
      const inCaptured = capturedLeads.some((r) => String(r?.id) === String(highlightedLeadId));
      const inSocial = leads.some((l) => String(l?.id) === String(highlightedLeadId));
      if (inCaptured && activeView !== 'captured') {
        setActiveView('captured');
        return;
      }
      if (!inCaptured && inSocial && activeView !== 'outreach' && activeView !== 'approval_queue') {
        setActiveView('outreach');
        return;
      }
    }
    if (scrolledLeadRef.current === `${activeView}:${highlightedLeadId}`) return;
    if (typeof document !== 'undefined') {
      const el = document.getElementById(`lead-card-${highlightedLeadId}`);
      if (el && typeof el.scrollIntoView === 'function') {
        scrolledLeadRef.current = `${activeView}:${highlightedLeadId}`;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [activeView, capturedLeads, highlightedLeadId, leads, loading]);

  const computedRoiRows = useMemo(() => {
    if (Array.isArray(roiLeaderboard) && roiLeaderboard.length > 0) {
      return roiLeaderboard.map((item, idx) => ({
        key: item.source || item.channel || item.vertical || `src-${idx}`,
        sourceLabel: String(item.source || item.channel || item.label || item.vertical || 'Direct / Organic'),
        step1: Number(item.step1Captures ?? item.step1 ?? item.captures ?? 0) || 0,
        step2: Number(item.step2Enriched ?? item.step2 ?? 0) || 0,
        kFactor: Number(item.kFactor ?? item.viralKFactor ?? 0).toFixed(2),
        authUsers: Number(item.convertedUsers ?? item.authUsers ?? item.registeredAccounts ?? 0) || 0,
      }));
    }
    const buckets = new Map();
    for (const c of capturedLeads) {
      const srcKey =
        c.utm_source ||
        (c.parent_table_code ? 'qr_table_tent' : c.source_ref_code ? 'social_outreach_ref' : c.vertical || 'organic_hub');
      if (!buckets.has(srcKey)) {
        buckets.set(srcKey, { sourceLabel: srcKey, step1: 0, step2: 0, scans: 0, authUsers: 0 });
      }
      const b = buckets.get(srcKey);
      b.step1 += 1;
      if (Number(c.step_completed) >= 2) b.step2 += 1;
      if (c.parent_table_code) b.scans += 1;
      if (c.converted_user_id) b.authUsers += 1;
    }
    return [...buckets.entries()]
      .map(([k, v]) => ({
        key: k,
        sourceLabel: v.sourceLabel,
        step1: v.step1,
        step2: v.step2,
        kFactor: v.step1 > 0 ? (v.scans / v.step1).toFixed(2) : '0.00',
        authUsers: v.authUsers,
      }))
      .sort((a, b) => b.authUsers - a.authUsers || b.step1 - a.step1);
  }, [roiLeaderboard, capturedLeads]);

  const resolvedReelVelocityRows = useMemo(() => {
    const incomingMap = new Map();
    for (const item of Array.isArray(reelKeywordVelocity) ? reelKeywordVelocity : []) {
      if (!item || typeof item !== 'object') continue;
      const rKey = String(item.reelId || item.reel_id || item.reel || '').trim().toLowerCase();
      const kwKey = String(item.keyword || '').trim().toUpperCase();
      if (rKey) incomingMap.set(rKey, item);
      if (kwKey) incomingMap.set(kwKey, item);
    }

    return CANONICAL_REEL_SPECS.map((spec) => {
      const apiItem = incomingMap.get(spec.reelId) || incomingMap.get(spec.keyword) || null;
      if (apiItem) {
        const captures = Number(
          apiItem.captures ?? apiItem.step1Captures ?? apiItem.step1 ?? apiItem.totalCaptures ?? 0
        ) || 0;
        const step2Unlocks = Number(
          apiItem.step2Unlocks ?? apiItem.step2Enriched ?? apiItem.step2 ?? 0
        ) || 0;
        const accountConversions = Number(
          apiItem.accountConversions ?? apiItem.convertedUsers ?? apiItem.conversions ?? 0
        ) || 0;
        return {
          ...spec,
          label: apiItem.label || spec.label,
          captures,
          step2Unlocks,
          accountConversions,
          convRatePct: captures > 0 ? ((accountConversions / captures) * 100).toFixed(1) : '0.0',
        };
      }

      let captures = 0;
      let step2Unlocks = 0;
      let accountConversions = 0;
      for (const c of capturedLeads) {
        const utmCamp = String(c.utm_campaign || c.first_touch_utm?.utmCampaign || '').toLowerCase();
        const utmCont = String(c.utm_content || c.first_touch_utm?.utmContent || '').toLowerCase();
        const matchesReel =
          utmCamp.includes(spec.reelId) ||
          utmCont.includes(spec.reelId) ||
          utmCont === spec.keyword.toLowerCase() ||
          (!utmCamp.includes('reel_') && c.vertical === spec.vertical && Boolean(c.source_ref_code));
        if (!matchesReel) continue;
        captures += 1;
        if (Number(c.step_completed) >= 2) step2Unlocks += 1;
        if (c.converted_user_id) accountConversions += 1;
      }

      return {
        ...spec,
        captures,
        step2Unlocks,
        accountConversions,
        convRatePct: captures > 0 ? ((accountConversions / captures) * 100).toFixed(1) : '0.0',
      };
    });
  }, [reelKeywordVelocity, capturedLeads]);

  const resolvedBioLinks = useMemo(() => {
    const basePath = VERTICAL_START_PATHS[bioTargetVertical] || '/start/hub';
    const campaignSlug = bioTargetVertical || 'all_verticals';
    if (Array.isArray(socialBioLinks) && socialBioLinks.length > 0 && !bioTargetVertical) {
      return socialBioLinks.map((b, i) => ({
        key: b.channel || b.key || `ch-${i}`,
        label: b.label || b.channel || `Channel ${i + 1}`,
        url: b.url || `https://smarter.poker${basePath}?utm_source=${encodeURIComponent(b.channel || 'social')}&utm_medium=bio_link&utm_campaign=growth_p4`,
      }));
    }
    return SOCIAL_BIO_CHANNELS.map((ch) => ({
      key: ch.key,
      label: ch.label,
      url: `https://smarter.poker${basePath}?utm_source=${encodeURIComponent(ch.key)}&utm_medium=bio_link&utm_campaign=${encodeURIComponent(`growth_p4_${campaignSlug}`)}`,
    }));
  }, [socialBioLinks, bioTargetVertical]);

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
              onClick={handleExportCapturedCsv}
              disabled={exportingCapturedCsv}
              data-testid="export-captured-csv-btn"
              style={S.btnPrimary}
            >
              {exportingCapturedCsv ? 'Exporting Captured CSV...' : 'Export Captured Leads CSV'}
            </button>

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
              onClick={() => setWebhookSetupOpen((prev) => !prev)}
              style={webhookSetupOpen ? S.btnPrimaryActive : S.btnSecondary}
            >
              Meta Comment-To-DM Tester
            </button>

            <button
              type="button"
              onClick={() => setBioLinksOpen((prev) => !prev)}
              style={bioLinksOpen ? S.btnPrimaryActive : S.btnSecondary}
            >
              20-Channel Bio-Link UTMs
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

        {/* 24h Pipeline & Harvester Deliverability Watchdog Strip */}
        <section
          aria-label="24h Pipeline And Harvester Deliverability Watchdog Strip"
          data-testid="pipeline-watchdog-strip"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>24h Pipeline &amp; Harvester Deliverability Watchdog</span>
            <span style={S.cohortSubHint}>Rolling 24-Hour Operational Health &amp; Creator Velocity</span>
          </div>
          <div style={S.cohortGrid}>
            {watchdogMetrics.map((m) => (
              <div key={m.id} style={S.cohortCell}>
                <div style={S.cohortLabel}>{m.label}</div>
                <div style={{ ...S.cohortValue, color: m.color }}>{m.value}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 1-Screen Meta Comment-to-DM Webhook Setup & Dry-Run Tester Card */}
        {webhookSetupOpen ? (
          <section
            aria-label="Meta Comment-To-DM Webhook Setup And Dry-Run Tester"
            data-testid="meta-webhook-tester-card"
            style={S.drawer}
          >
            <div style={S.drawerHeader}>
              <div>
                <h2 style={S.h2}>Meta Comment-To-DM Webhook Setup &amp; Dry-Run Tester</h2>
                <p style={S.mutedText}>
                  Configure Instagram &amp; Facebook Page Comment Triggers In Meta App Dashboard And Verify Keyword Routing Without Live Graph Sends.
                </p>
              </div>
              <button type="button" onClick={() => setWebhookSetupOpen(false)} style={S.btnGhost}>
                Close Card
              </button>
            </div>

            <div style={{ display: 'grid', gap: 12, marginBottom: 14 }}>
              <div
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Meta Webhook Callback URL
                  </div>
                  <code style={S.codeInline}>{'https://smarter.poker/api/webhooks/social-comment-dm'}</code>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'meta-cb-url',
                      'https://smarter.poker/api/webhooks/social-comment-dm',
                      'Webhook Callback URL'
                    )
                  }
                  style={S.btnActionPrimary}
                >
                  {copiedKey === 'meta-cb-url' ? 'Copied Callback URL' : 'Copy Callback URL'}
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#cbd5e1' }}>Required Meta Scopes:</span>
                {['instagram_manage_comments', 'instagram_manage_messages', 'pages_messaging'].map((perm) => (
                  <span key={perm} style={S.tierBadge}>
                    {perm}
                  </span>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#cbd5e1' }}>Live Env Readiness:</span>
                {[
                  ['App Secret', Boolean(webhookDiagnostics?.metaSecretConfigured)],
                  ['Verify Token', Boolean(webhookDiagnostics?.metaVerifyTokenConfigured)],
                  ['Page Access Token', Boolean(webhookDiagnostics?.metaAccessTokenConfigured)],
                  ['Twilio SMS', Boolean(webhookDiagnostics?.twilioInboundConfigured)],
                  ['Resend Receipts', Boolean(webhookDiagnostics?.resendConfigured)],
                ].map(([label, ok]) => (
                  <span key={label} style={ok ? S.channelReadyPill : S.channelStandbyPill}>
                    {`${label}: ${ok ? 'Configured' : 'Standby'}`}
                  </span>
                ))}
              </div>
            </div>

            <form onSubmit={handleSimulateCommentDryRun} style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8' }}>Quick Trigger Keywords:</span>
                {DRY_RUN_KEYWORDS.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => {
                      setDryRunKeyword(kw);
                      setDryRunCommentText(`Please DM me the ${kw} link!`);
                    }}
                    style={dryRunKeyword === kw ? S.pillActive : S.pill}
                  >
                    {kw}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <select
                  value={dryRunPlatform}
                  onChange={(e) => setDryRunPlatform(e.target.value)}
                  aria-label="Dry-Run Social Platform"
                  style={S.select}
                >
                  <option value="instagram">Instagram Reel / Post Comment</option>
                  <option value="facebook">Facebook Feed Comment</option>
                </select>

                <input
                  type="text"
                  value={dryRunCommentText}
                  onChange={(e) => setDryRunCommentText(e.target.value)}
                  placeholder="Type Simulated Comment Text"
                  aria-label="Simulated Comment Text"
                  style={S.searchInput}
                />

                <button type="submit" disabled={dryRunBusy} style={S.btnPrimary}>
                  {dryRunBusy ? 'Simulating...' : 'Simulate Comment Dry-Run'}
                </button>
              </div>
            </form>

            {dryRunResult ? (
              <div style={{ marginTop: 12 }}>
                {!dryRunResult.ok ? (
                  <div role="alert" style={S.errorBanner}>
                    <span>{dryRunResult.error}</span>
                  </div>
                ) : (
                  <div style={S.importSummaryBox}>
                    <div style={{ fontWeight: 800, color: '#10b981', marginBottom: 6 }}>
                      {`Matched Keyword: ${dryRunResult.matchedKeyword} -> Vertical: ${formatVerticalLabel(dryRunResult.matchedVertical)}`}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#f8fafc', marginBottom: 4 }}>
                      <strong>Public Comment Reply:</strong> {dryRunResult.publicReply}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#cbd5e1', marginBottom: 4 }}>
                      <strong>Primary-Inbox DM Payload:</strong> {dryRunResult.dmText}
                    </div>
                    <div style={{ fontSize: 12, color: '#38bdf8' }}>
                      <strong>Destination URL:</strong> {dryRunResult.funnelUrl}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 20-Channel Social Bio-Link UTM Copy Drawer */}
        {bioLinksOpen ? (
          <section
            aria-label="20-Channel Social Bio-Link UTM Copy Drawer"
            data-testid="social-bio-links-drawer"
            style={S.drawer}
          >
            <div style={S.drawerHeader}>
              <div>
                <h2 style={S.h2}>20-Channel Social Bio-Link UTM Copy Drawer</h2>
                <p style={S.mutedText}>
                  One-Click Attribution Bio URLs Ready For Instagram, TikTok, YouTube, Twitch, Kick, Discord, Telegram, Reddit, And Dealer Cards.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  value={bioTargetVertical}
                  onChange={(e) => setBioTargetVertical(e.target.value)}
                  aria-label="Select Bio-Link Destination Vertical"
                  style={S.select}
                >
                  {VERTICAL_TABS.map((v) => (
                    <option key={v.key || 'hub'} value={v.key}>
                      {v.key ? `Destination: ${v.label}` : 'Destination: All-Vertical Hub (/start/hub)'}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => setBioLinksOpen(false)} style={S.btnGhost}>
                  Close Drawer
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                gap: 10,
              }}
            >
              {resolvedBioLinks.map((item) => (
                <div
                  key={item.key}
                  style={{
                    background: '#060d1a',
                    border: '1px solid rgba(148, 184, 224, 0.24)',
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f8fafc' }}>{item.label}</div>
                    <div
                      style={{
                        fontSize: 11,
                        color: '#38bdf8',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.url}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(`bio-${item.key}`, item.url, item.label)}
                    style={S.btnActionPrimary}
                  >
                    {copiedKey === `bio-${item.key}` ? 'Copied' : 'Copy URL'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 8-Reel & Trigger Keyword Conversion Velocity Matrix */}
        <section
          aria-label="8-Reel And Trigger Keyword Conversion Velocity Matrix"
          data-testid="reel-keyword-velocity-matrix"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>
              8-Reel &amp; Trigger Keyword Conversion Velocity Matrix
            </span>
            <span style={S.cohortSubHint}>
              Comment-To-DM &amp; Reel UTM Captures -&gt; Step-2 Unlocks -&gt; Account Conversions
            </span>
          </div>
          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Reel Slot</th>
                  <th style={S.th}>Trigger Keyword</th>
                  <th style={S.th}>Target Vertical</th>
                  <th style={S.th}>Captures</th>
                  <th style={S.th}>Step-2 Unlocks</th>
                  <th style={S.th}>Account Conversions</th>
                  <th style={S.th}>Auth Conversion %</th>
                </tr>
              </thead>
              <tbody>
                {resolvedReelVelocityRows.map((row) => (
                  <tr key={row.reelId}>
                    <td style={{ ...S.td, fontWeight: 800, color: '#38bdf8' }}>
                      {row.reelId.toUpperCase()}
                    </td>
                    <td style={S.td}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 9px',
                          background: '#1d4ed8',
                          border: '1px solid #38bdf8',
                          color: '#f8fafc',
                          fontWeight: 900,
                          fontSize: 11.5,
                        }}
                      >
                        {row.keyword}
                      </span>
                    </td>
                    <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>{row.label}</td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>{row.captures}</td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#38bdf8' }}>
                      {row.step2Unlocks}
                    </td>
                    <td style={{ ...S.td, fontWeight: 900, color: '#10b981' }}>
                      {row.accountConversions}
                    </td>
                    <td style={S.td}>{`${row.convRatePct}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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

        {/* DUPLICATE CONTACTS ACROSS VERTICALS PANEL */}
        {duplicateGroups.length > 0 ? (
          <section
            aria-label="Duplicate Contacts Across Verticals"
            data-testid="duplicate-contacts-panel"
            style={{ ...S.panel, marginBottom: 18, borderColor: 'rgba(56, 189, 248, 0.45)' }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <div>
                <div style={S.eyebrow}>Cross-Vertical Identity Deduplication</div>
                <h2 style={{ ...S.h2, margin: 0 }}>
                  {`Duplicate Contacts Across Verticals (${duplicateGroups.length})`}
                </h2>
              </div>
              <span style={S.channelStandbyPill}>1-Click Contact Coalesce Ready</span>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              {duplicateGroups.map((grp, idx) => {
                const groupKey = String(grp.contactKey || grp.primaryId || `dup-${idx}`);
                const verticalsList = Array.isArray(grp.verticals)
                  ? grp.verticals
                  : Array.isArray(grp.leads)
                    ? [...new Set(grp.leads.map((l) => l?.vertical).filter(Boolean))]
                    : [];
                const codesList = Array.isArray(grp.tableCodes)
                  ? grp.tableCodes
                  : Array.isArray(grp.leads)
                    ? [...new Set(grp.leads.map((l) => l?.table_code || l?.tableCode).filter(Boolean))]
                    : [];
                const dupCount = Array.isArray(grp.duplicateIds) ? grp.duplicateIds.length : 0;
                const isCoalescing = coalescingKey === groupKey;

                return (
                  <div
                    key={groupKey}
                    style={{
                      background: '#060d1a',
                      border: '1px solid rgba(148, 184, 224, 0.26)',
                      padding: '12px 14px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'grid', gap: 4 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc' }}>
                        {grp.displayName || grp.organizationName || grp.contactKey || grp.email || grp.phone || `Contact Group #${idx + 1}`}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {verticalsList.map((v) => (
                          <span key={v} style={S.verticalBadge}>
                            {formatVerticalLabel(v)}
                          </span>
                        ))}
                        {codesList.map((tc) => (
                          <span key={tc} style={S.qrSourceBadge}>
                            {`Code: ${tc}`}
                          </span>
                        ))}
                        <span style={S.tierBadge}>{`${dupCount + 1} Rows`}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isCoalescing || dupCount === 0}
                      onClick={() => void handleCoalesceDuplicateGroup(grp, groupKey)}
                      style={S.btnPrimary}
                    >
                      {isCoalescing ? 'Coalescing...' : 'Coalesce Contact'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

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
                  const urgencyTag = detectSocialLeadUrgency(lead);
                  const localMarketProofText = String(
                    lead.localMarketProof || lead.local_market_proof || ''
                  ).trim();

                  const isHighlighted =
                    Boolean(highlightedLeadId) && String(lead.id) === String(highlightedLeadId);

                  return (
                    <article
                      key={lead.id}
                      id={`lead-card-${lead.id}`}
                      style={
                        isHighlighted
                          ? {
                              ...S.leadCard,
                              border: '2px solid #00d4ff',
                              background: 'rgba(0, 212, 255, 0.08)',
                            }
                          : S.leadCard
                      }
                    >
                      <div style={S.leadCardTop}>
                        <div style={S.badgeWrap}>
                          {isHighlighted ? (
                            <span style={S.langPill}>Deep-Linked Lead</span>
                          ) : null}
                          <span style={S.platformBadge}>{String(lead.platform || 'web').toUpperCase()}</span>
                          <span style={S.verticalBadge}>{formatVerticalLabel(lead.vertical)}</span>
                          {urgencyTag === 'urgent_tonight' ? (
                            <span
                              data-testid="urgency-badge-tonight"
                              style={{
                                background: '#1d4ed8',
                                border: '1px solid #38bdf8',
                                color: '#f8fafc',
                                padding: '3px 9px',
                                fontSize: 11,
                                fontWeight: 900,
                              }}
                            >
                              URGENT TONIGHT
                            </span>
                          ) : urgencyTag === 'this_weekend' ? (
                            <span
                              data-testid="urgency-badge-weekend"
                              style={{
                                background: 'rgba(16, 185, 129, 0.2)',
                                border: '1px solid #10b981',
                                color: '#10b981',
                                padding: '3px 9px',
                                fontSize: 11,
                                fontWeight: 900,
                              }}
                            >
                              THIS WEEKEND
                            </span>
                          ) : null}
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
                          {localMarketProofText ? (
                            <span
                              data-testid="local-market-proof-pill"
                              style={{
                                background: '#0c192e',
                                border: '1px solid rgba(56, 189, 248, 0.45)',
                                color: '#38bdf8',
                                padding: '3px 9px',
                                fontSize: 11.5,
                                fontWeight: 800,
                              }}
                            >
                              {localMarketProofText}
                            </span>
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

        {/* GOVERNANCE-SAFE REDDIT & LINKEDIN APPROVAL DRAFT QUEUE */}
        {activeView === 'approval_queue' ? (
          <section
            aria-label="Governance-Safe Reddit And LinkedIn Approval Draft Queue"
            data-testid="approval-draft-queue-panel"
            style={S.panel}
          >
            <div
              style={{
                background: '#0c192e',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                padding: '12px 14px',
                marginBottom: 16,
                fontSize: 13,
                color: '#cbd5e1',
                lineHeight: 1.5,
              }}
            >
              <strong style={{ color: '#38bdf8' }}>
                Governance Policy (100% Human-Reviewed &amp; Affiliation-Disclosed):
              </strong>{' '}
              Smarter.Poker Never Auto-Posts To Reddit Or LinkedIn. Staff Review Each Thread Context Manually And Include Explicit Smarter.Poker Team Affiliation Disclosure In Every Reply.
            </div>

            {approvalDraftLeads.length === 0 ? (
              <div style={S.emptyBox}>
                No Pending Reddit Or LinkedIn Approval Drafts Match Current Filters.
              </div>
            ) : (
              <div style={S.cardStack}>
                {approvalDraftLeads.map((lead) => {
                  const postHref = safeExternalUrl(lead.post_url);
                  const defaultDisclosureDraft =
                    lead.approval_draft_text ||
                    `Disclosure: I Work On The Smarter.Poker Team. If A Free Browser-Based Blind Clock And QR Seat Waitlist Helps Your Game, Here Is The Zero-Cost Setup: https://smarter.poker${
                      lead.prebuilt_asset_path || '/start/hub'
                    }`;
                  const isHighlighted =
                    Boolean(highlightedLeadId) && String(lead.id) === String(highlightedLeadId);
                  return (
                    <article
                      key={`appr-${lead.id}`}
                      id={`lead-card-${lead.id}`}
                      style={
                        isHighlighted
                          ? {
                              ...S.leadCard,
                              border: '2px solid #00d4ff',
                              background: 'rgba(0, 212, 255, 0.08)',
                            }
                          : S.leadCard
                      }
                    >
                      <div style={S.leadCardTop}>
                        <div style={S.badgeWrap}>
                          {isHighlighted ? (
                            <span style={S.langPill}>Deep-Linked Lead</span>
                          ) : null}
                          <span style={S.platformBadge}>{String(lead.platform || 'reddit').toUpperCase()}</span>
                          <span style={S.verticalBadge}>{formatVerticalLabel(lead.vertical)}</span>
                          <span style={S.channelReadyPill}>Affiliation Disclosed</span>
                        </div>
                        <strong style={{ color: '#f8fafc', fontSize: 13 }}>{`@${lead.author_handle}`}</strong>
                      </div>

                      <div style={{ fontSize: 12.5, color: '#94a3b8', marginBottom: 8 }}>
                        {lead.raw_text ? lead.raw_text.slice(0, 260) : 'Harvested Community Discussion Thread'}
                      </div>

                      <div
                        style={{
                          background: '#060d1a',
                          border: '1px solid rgba(148, 184, 224, 0.26)',
                          padding: '10px 12px',
                          fontSize: 13,
                          color: '#f8fafc',
                          lineHeight: 1.5,
                          marginBottom: 12,
                        }}
                      >
                        {defaultDisclosureDraft}
                      </div>

                      <div style={S.actionRow}>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `disc-${lead.id}`,
                              defaultDisclosureDraft,
                              'Affiliation-Disclosed Draft'
                            )
                          }
                          style={S.btnActionPrimary}
                        >
                          {copiedKey === `disc-${lead.id}`
                            ? 'Copied Disclosure Draft'
                            : 'Copy Disclosure Draft'}
                        </button>

                        {postHref ? (
                          <a
                            href={postHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={S.btnActionLink}
                          >
                            Open Thread
                          </a>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => patchLeadStatus(lead.id, 'messaged')}
                          style={S.btnStatusMessaged}
                        >
                          Mark Reviewed &amp; Replied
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
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <h2 style={{ ...S.h2, margin: 0 }}>
                Captured Funnel &amp; QR Leads (B2B Enrichment, Founder Follow-Up &amp; 1-Click Triage)
              </h2>
              <button
                type="button"
                onClick={handleExportCapturedCsv}
                disabled={exportingCapturedCsv}
                style={S.btnPrimary}
              >
                {exportingCapturedCsv ? 'Exporting CSV...' : 'Export Captured Leads CSV'}
              </button>
            </div>
            <div style={S.tableWrap}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Vertical &amp; Role</th>
                    <th style={S.th}>Organizer / Matched Venue</th>
                    <th style={S.th}>B2B Tier &amp; Whale Score</th>
                    <th style={S.th}>Signals (Hot Return / Demo)</th>
                    <th style={S.th}>Table &amp; QR Source</th>
                    <th style={S.th}>Step / Invites</th>
                    <th style={S.th}>Founder Follow-Up &amp; Triage</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCapturedLeads.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={S.tdEmpty}>
                        No Funnel Or QR Captures Recorded Yet.
                      </td>
                    </tr>
                  ) : (
                    filteredCapturedLeads.map((row) => {
                      const domainTier =
                        row.b2b_domain_tier ||
                        row.domain_tier ||
                        row.tool_config?.b2bDomainTier ||
                        (row.vertical === 'poker_clubs' || row.vertical === 'charities' || row.vertical === 'casino_vendors'
                          ? 'b2b_organizer'
                          : 'community');
                      const matchedVenue =
                        row.matched_venue_name ||
                        row.venue_name ||
                        row.tool_config?.venueSlug ||
                        '';
                      const whaleVal = Number(
                        row.whale_score ??
                          row.tool_config?.whaleScore ??
                          (Number(row.step_completed) >= 2 ? 84 : 62)
                      );
                      const hotReturnAt = row.last_reengaged_at || row.tool_config?.lastReengagedAt || null;
                      const demoRequested = Boolean(
                        row.demo_requested_at ||
                          row.demo_requested ||
                          row.tool_config?.commanderDemoRequested ||
                          row.tool_config?.demoSlot
                      );
                      const activeTriage = String(
                        row.triage_status || row.triageStatus || 'new'
                      ).toLowerCase();
                      const rowBusy = Boolean(triageBusyIds[row.id]);
                      const hostLabel =
                        row.organization_name || row.display_name || matchedVenue || 'Poker Host';
                      const tableCode = String(row.table_code || row.parent_table_code || 'HG-LIVE01').trim();
                      const tvLink = `https://smarter.poker/tv/${encodeURIComponent(tableCode)}`;
                      const rawEmail = String(row.email || '').trim();
                      const rawPhone = String(row.phone_e164 || row.phone || '').trim();
                      const phoneDigits = rawPhone.replace(/\D/g, '');
                      const followUpSubject = `Your Smarter.Poker Live TV Clock (${tableCode}) For ${hostLabel}`;
                      const followUpNote = `Hi ${hostLabel}, saw you set up table ${tableCode} on Smarter.Poker. Your 4K Smart-TV blind clock is ready at ${tvLink} - let me know if you want custom sponsor signage or help before game night!`;
                      const mailtoHref = rawEmail
                        ? `mailto:${rawEmail}?subject=${encodeURIComponent(followUpSubject)}&body=${encodeURIComponent(followUpNote)}`
                        : '';
                      const smsHref = rawPhone
                        ? `sms:${rawPhone}?&body=${encodeURIComponent(followUpNote)}`
                        : '';
                      const waHref = phoneDigits
                        ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(followUpNote)}`
                        : '';
                      const followUpCopyKey = `fup-${row.id}`;
                      const isHighlighted =
                        Boolean(highlightedLeadId) && String(row.id) === String(highlightedLeadId);

                      return (
                        <tr
                          key={row.id}
                          id={`lead-card-${row.id}`}
                          style={
                            isHighlighted
                              ? {
                                  background: 'rgba(0, 212, 255, 0.1)',
                                  outline: '2px solid #00d4ff',
                                }
                              : undefined
                          }
                        >
                          <td style={S.td}>
                            {isHighlighted ? (
                              <div style={{ marginBottom: 4 }}>
                                <span style={S.langPill}>Deep-Linked Lead</span>
                              </div>
                            ) : null}
                            <div style={{ fontWeight: 700, color: '#f8fafc' }}>
                              {formatVerticalLabel(row.vertical)}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                              {row.role_type || 'host'}
                            </div>
                          </td>

                          <td style={S.td}>
                            <div style={{ fontWeight: 700, color: '#f8fafc' }}>
                              {row.organization_name || row.display_name || '-'}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                              {[row.city, row.state].filter(Boolean).join(', ') || '-'}
                            </div>
                            {matchedVenue ? (
                              <span style={{ ...S.venueBadge, display: 'inline-block', marginTop: 4 }}>
                                {`Venue: ${matchedVenue}`}
                              </span>
                            ) : null}
                          </td>

                          <td style={S.td}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              <span style={S.tierBadge}>{`Domain: ${domainTier}`}</span>
                              <span style={S.channelReadyPill}>{`Whale ${whaleVal}/100`}</span>
                            </div>
                          </td>

                          <td style={S.td}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {hotReturnAt ? (
                                <span style={S.channelReadyPill}>Hot Return Active</span>
                              ) : (
                                <span style={S.tierBadge}>Standard Session</span>
                              )}
                              {demoRequested ? (
                                <span style={S.annivBadge}>15m Demo Requested</span>
                              ) : null}
                            </div>
                          </td>

                          <td style={S.td}>
                            <div>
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
                            </div>
                            {row.parent_table_code ? (
                              <Link
                                href={`/table-tent/${encodeURIComponent(row.parent_table_code)}`}
                                style={{ ...S.qrSourceBadge, marginTop: 4 }}
                              >
                                {`QR: ${row.parent_table_code}`}
                              </Link>
                            ) : null}
                          </td>

                          <td style={S.td}>
                            {`Step ${row.step_completed ?? 1} · ${row.invite_count ?? 0} Inv`}
                          </td>

                          <td style={S.td}>
                            <div style={{ display: 'grid', gap: 6 }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {mailtoHref ? (
                                  <a
                                    href={mailtoHref}
                                    style={{ ...S.btnActionLink, padding: '4px 8px', fontSize: 11 }}
                                  >
                                    Email Host
                                  </a>
                                ) : null}
                                {smsHref ? (
                                  <a
                                    href={smsHref}
                                    style={{ ...S.btnActionLink, padding: '4px 8px', fontSize: 11 }}
                                  >
                                    SMS Host
                                  </a>
                                ) : null}
                                {waHref ? (
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ ...S.btnActionLink, padding: '4px 8px', fontSize: 11 }}
                                  >
                                    WhatsApp
                                  </a>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => handleCopy(followUpCopyKey, followUpNote, 'Founder Follow-Up Note')}
                                  style={{ ...S.btnActionPrimary, padding: '4px 8px', fontSize: 11 }}
                                >
                                  {copiedKey === followUpCopyKey ? 'Copied' : 'Copy Follow-Up'}
                                </button>
                              </div>

                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {TRIAGE_PILLS.map((pill) => {
                                  const isSel = activeTriage === pill.key;
                                  return (
                                    <button
                                      key={pill.key}
                                      type="button"
                                      disabled={rowBusy}
                                      onClick={() => handleTriageCapturedLead(row, pill.key)}
                                      style={
                                        isSel
                                          ? { ...S.pillActive, padding: '4px 8px', fontSize: 11 }
                                          : { ...S.pill, padding: '4px 8px', fontSize: 11 }
                                      }
                                    >
                                      {pill.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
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
                  {filteredVenueDemand.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={S.tdEmpty}>
                        No Unclaimed Venue Demand Rows Recorded Yet.
                      </td>
                    </tr>
                  ) : (
                    filteredVenueDemand.map((v) => {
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
                  {filteredOrphanedVenues.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={S.tdEmpty}>
                        No Orphaned Or High-Demand Rooms Returned For Current Filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrphanedVenues.map((room, idx) => {
                      const validSlug = String(room.slug || room.venue_slug || '').trim();
                      const claimPath = validSlug
                        ? `/start/poker-club?venue=${encodeURIComponent(validSlug)}${
                            room.city ? `&city=${encodeURIComponent(room.city)}` : ''
                          }`
                        : `/start/poker-club?city=${encodeURIComponent(room.city || '')}&q=${encodeURIComponent(
                            room.name || room.venue_name || ''
                          )}`;
                      const fullOutreachUrl = `https://smarter.poker${claimPath}`;
                      const copyKey = `orphan-${validSlug || room.venue_key || room.id || idx}`;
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
                            {room.name || room.venue_name || validSlug || 'Unclaimed Poker Room'}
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

        {/* VIEW 5: Win-Rate & Closed-Loop ROI Attribution */}
        {activeView === 'attribution' ? (
          <section aria-label="Win-Rate Attribution" style={S.panel}>
            <h2 style={S.h2}>Closed-Loop Source -&gt; Step-2 -&gt; K-Factor -&gt; Registered Users ROI Leaderboard</h2>
            <div
              data-testid="roi-attribution-leaderboard"
              style={{ ...S.tableWrap, marginBottom: 26 }}
            >
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Acquisition Source / Channel</th>
                    <th style={S.th}>Step-1 Captures</th>
                    <th style={S.th}>Step-2 Enriched</th>
                    <th style={S.th}>Viral K-Factor</th>
                    <th style={S.th}>Registered Auth.Users</th>
                  </tr>
                </thead>
                <tbody>
                  {computedRoiRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={S.tdEmpty}>
                        No Closed-Loop Source Attribution Data Recorded Yet.
                      </td>
                    </tr>
                  ) : (
                    computedRoiRows.map((row) => (
                      <tr key={row.key}>
                        <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>
                          {row.sourceLabel}
                        </td>
                        <td style={S.td}>{row.step1}</td>
                        <td style={{ ...S.td, color: '#38bdf8' }}>{row.step2}</td>
                        <td style={{ ...S.td, fontWeight: 700, color: '#38bdf8' }}>{row.kFactor}</td>
                        <td style={{ ...S.td, fontWeight: 800, color: '#10b981' }}>{row.authUsers}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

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
    fontSize: 16,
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
    background: '#1d4ed8',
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
    fontSize: 16,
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
    fontSize: 16,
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
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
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
    fontSize: 16,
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
    background: '#1d4ed8',
    color: '#ffffff',
    border: '1px solid #38bdf8',
    borderRadius: 0,
    padding: '8px 14px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnPrimaryActive: {
    background: '#1e40af',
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
    background: '#1d4ed8',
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
    background: '#1d4ed8',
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
