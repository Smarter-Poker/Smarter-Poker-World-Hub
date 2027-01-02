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
import {
  ALLOWED_VERTICALS,
  VERTICAL_CONFIG,
  buildPersonalizedProspectJaqkUrl,
  describeExploredCommanderSurfaces,
  resolveVerticalClubJaqkDemoPath,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import AdminDemoRequestsPanel from './AdminDemoRequestsPanel';
import AdminEmailApprovalsPanel from './AdminEmailApprovalsPanel';

export {
  buildPersonalizedProspectJaqkUrl,
  describeExploredCommanderSurfaces,
  resolveVerticalClubJaqkDemoPath,
};

export const CLIENT_OUTREACH_LETTERS = Object.freeze({
  room: Object.freeze({
    subject: 'Is this right for {{room}}?',
    text: [
      'Hi,',
      "I'm Dan. I run Smarter.Poker, where players look up live games near them. {{room}} is already listed, but I put it together from your website, so I'd like someone who works there to check it.",
      "Here's your listing: {{link}}",
      "Fix anything that's wrong and claim it, so you control it from now on. It's free.",
      "If you'd rather not be listed, just reply and I'll take it down.",
      'Dan',
    ].join('\n\n'),
  }),
  host: Object.freeze({
    subject: 'Want more players at your poker night?',
    text: [
      'Hi,',
      "I'm Dan, and I run Smarter.Poker, where players look for poker games near them. I'd love to help more of them find yours. Listing your game is free, and there are two easy ways to do it:",
      '1. We do it for you. Just reply with:\n- The name of your game\n- The city\n- The day and time\n- What you play, and the buy-in (or "free")',
      "We'll build the listing and send it to you to check before it goes live.",
      '2. Do it yourself. Create a free account and list it here:\nhttps://smarter.poker/hub/commander/home-games/create',
      'Either way, your street address stays private until you choose to share it with a player.',
      "Questions? Just reply. I'm happy to help.",
      'Dan\nFounder, Smarter.Poker',
    ].join('\n\n'),
  }),
  league: Object.freeze({
    subject: 'Helping players find {{room}} games',
    text: [
      'Hi,',
      "I'm Dan, and I run Smarter.Poker, where players look for poker games near them. I'd like to help more of them find {{room}} games.",
      'We can list each of your weekly locations for free, with the day, the time and a link back to your site. Just reply with your schedule, or tell me which page to use. We build the listings and send them to you to check before anything goes live.',
      "I haven't copied anything from your site, and I won't without your OK.",
      'Would you be open to it?',
      'Dan\nFounder, Smarter.Poker',
    ].join('\n\n'),
  }),
});

export function resolveClientLetterKind(row) {
  if (!row || typeof row !== 'object') return null;
  if (row.venue_id) return 'room';
  if (row.vertical === 'home_games') return 'host';
  if (row.vertical === 'bar_leagues') return 'league';
  return null;
}

const VALID_VIEW_TABS = new Set([
  'emails',
  'outreach',
  'auto_outreach',
  'approval_queue',
  'captured',
  'demos',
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
  { key: 'emails', label: 'Email Approvals' },
  { key: 'demos', label: 'Demo Requests' },
  { key: 'outreach', label: 'Social Outreach Cards' },
  { key: 'auto_outreach', label: 'Autonomous Outreach Pipeline' },
  { key: 'approval_queue', label: 'Reddit & LinkedIn Approval Drafts' },
  { key: 'captured', label: 'Captured Funnel & QR Leads' },
  { key: 'demand', label: 'Club Reverse-Demand Alerts' },
  { key: 'orphaned', label: 'Orphaned & High-Demand Rooms' },
  { key: 'attribution', label: 'ROI & Win-Rate Attribution' },
];

const AUTO_OUTREACH_STATUS_PILLS = [
  { key: 'all', label: 'All' },
  { key: 'queued', label: 'Queued' },
  { key: 'touch1_sent', label: 'Touch 1 Sent' },
  { key: 'human_clicked', label: 'Human Clicked' },
  { key: 'demo_launched', label: 'JAQK Demo Launched' },
  { key: 'converted', label: 'Trial Provisioned' },
  { key: 'replied', label: 'Replied' },
  { key: 'bounced', label: 'Bounced' },
  { key: 'unsubscribed', label: 'Unsubscribed' },
];

const AUTO_OUTREACH_SOURCE_LABELS = {
  poker_venue_website: 'Poker Venue Website',
  poker_series_website: 'Poker Series Website',
  propublica_nonprofit: 'ProPublica 501(c)(3)',
  creator_channel: 'Creator Channel',
  meetup_event_website: 'Meetup Event Website',
  social_intent_post: 'Social Intent Post',
  inbound_referral: 'Inbound Referral',
  facebook_page_rescue: 'Facebook Page Rescue',
  player_demand_trigger: 'Player Demand Trigger',
};

function formatReplyIntentLabel(rawIntent) {
  const clean = String(rawIntent || '').trim();
  if (!clean) return '';
  return clean
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatAutoOutreachSourceBadge(rawSource) {
  const key = String(rawSource || 'poker_venue_website').trim().toLowerCase();
  const pretty = AUTO_OUTREACH_SOURCE_LABELS[key];
  return pretty ? `${pretty} (${key})` : key;
}

function isHighIntentClickedAutoOutreachRow(r) {
  if (!r || typeof r !== 'object') return false;
  const status = String(r.outreach_status || '').trim().toLowerCase();
  return (
    status === 'clicked' ||
    (Number(r.human_click_count || r.click_count || 0) > 0 &&
      !r.trial_provisioned_at &&
      status !== 'converted' &&
      status !== 'unsubscribed')
  );
}

export function getExploredDemoModuleLabels(row) {
  if (!row || typeof row !== 'object') return [];
  const raw = Array.isArray(row.demo_surfaces_explored)
    ? row.demo_surfaces_explored
    : Array.isArray(row.demoSurfacesExplored)
      ? row.demoSurfacesExplored
      : Array.isArray(row.tool_config?.exploredSurfaces)
        ? row.tool_config.exploredSurfaces
        : [];
  return describeExploredCommanderSurfaces(raw);
}

export function isHotExploredDemoOutreachRow(row) {
  if (!row || typeof row !== 'object') return false;
  const rawCount = Array.isArray(row.demo_surfaces_explored)
    ? row.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim()).length
    : 0;
  return getExploredDemoModuleLabels(row).length >= 3 || rawCount >= 3;
}

function buildAutoOutreachCustomRoiUrl(r) {
  const params = new URLSearchParams();
  const org = String(r?.organization_name || r?.name || r?.prospect_name || '')
    .trim()
    .slice(0, 100);
  const city = String(r?.city || r?.metadata?.city || '')
    .trim()
    .slice(0, 80);
  const state = String(r?.state || r?.metadata?.state || '')
    .trim()
    .toUpperCase()
    .slice(0, 2);
  let resolvedTables = Number(
    r?.table_count ??
      r?.poker_tables ??
      r?.pokerTables ??
      r?.tables ??
      r?.metadata?.pokerTables ??
      r?.metadata?.tableCount ??
      r?.metadata?.tables ??
      NaN
  );
  if (!Number.isFinite(resolvedTables) || resolvedTables < 1) {
    const candidateUrl = String(r?.demo_url || r?.prebuilt_asset_url || '');
    const m = candidateUrl.match(/[?&]tables=(\d{1,3})\b/i);
    if (m) resolvedTables = Number(m[1]);
  }
  const tables =
    Number.isFinite(resolvedTables) && resolvedTables >= 1
      ? Math.max(1, Math.min(120, Math.round(resolvedTables)))
      : 14;
  const outreach = String(
    r?.tracking_token || r?.outreach_token || r?.outreachToken || ''
  ).trim();
  const venueId = String(r?.venue_id || r?.venueId || '').trim();

  if (org) params.set('org', org);
  if (city) params.set('city', city);
  if (/^[A-Z]{2}$/.test(state)) params.set('state', state);
  params.set('tables', String(tables));
  if (venueId) params.set('venueId', venueId);
  if (outreach) params.set('outreach', outreach);
  return `https://smarter.poker/club-commander/poker-room-roi-calculator?${params.toString()}`;
}

function buildAutoOutreachJaqkDemoUrl(r) {
  const params = new URLSearchParams();
  const org = String(r?.organization_name || r?.name || r?.prospect_name || '')
    .trim()
    .slice(0, 100);
  const city = String(r?.city || r?.metadata?.city || '')
    .trim()
    .slice(0, 80);
  const state = String(r?.state || r?.metadata?.state || '')
    .trim()
    .toUpperCase()
    .slice(0, 2);
  const rawTables = Number(
    r?.table_count ??
      r?.poker_tables ??
      r?.pokerTables ??
      r?.tables ??
      r?.metadata?.pokerTables ??
      r?.metadata?.tableCount ??
      r?.metadata?.tables ??
      14
  );
  const tables =
    Number.isFinite(rawTables) && rawTables >= 1
      ? Math.max(1, Math.min(120, Math.round(rawTables)))
      : 14;
  const outreach = String(
    r?.tracking_token || r?.outreach_token || r?.outreachToken || ''
  ).trim();
  const venueId = String(r?.venue_id || r?.venueId || '').trim();

  if (org) params.set('org', org);
  if (city) params.set('city', city);
  if (/^[A-Z]{2}$/.test(state)) params.set('state', state);
  params.set('tables', String(tables));
  if (venueId) params.set('venueId', venueId);
  if (outreach) params.set('outreach', outreach);
  return `https://smarter.poker/commander/demo?${params.toString()}`;
}

function hasAutoOutreachContactPacketChannel(r) {
  if (!r || typeof r !== 'object') return false;
  const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  const pkt = r.contactPacket ?? meta.contactPacket;
  if (pkt && (typeof pkt === 'string' ? pkt.trim().length > 0 : typeof pkt === 'object')) {
    return true;
  }
  const contactForm = String(
    r.contact_form_url ||
      r.contactFormUrl ||
      meta.contact_form_url ||
      meta.contactFormUrl ||
      ''
  ).trim();
  if (contactForm) return true;
  const sl = r.social_links ?? r.socialLinks ?? meta.social_links ?? meta.socialLinks;
  if (Array.isArray(sl) && sl.length > 0) return true;
  if (sl && typeof sl === 'object' && Object.values(sl).some((v) => Boolean(v))) return true;
  if (typeof sl === 'string' && sl.trim()) return true;
  if (!String(r.prospect_email || '').trim()) return true;
  return false;
}

function buildAutoOutreachContactFormPacket(r) {
  const org = String(r?.organization_name || r?.name || r?.prospect_name || 'Your Poker Room')
    .trim()
    .slice(0, 100);
  const city = String(r?.city || r?.metadata?.city || '')
    .trim()
    .slice(0, 80);
  const state = String(r?.state || r?.metadata?.state || '')
    .trim()
    .toUpperCase()
    .slice(0, 2);
  const jaqkUrl = buildAutoOutreachJaqkDemoUrl(r);
  const roiUrl = buildAutoOutreachCustomRoiUrl(r);
  const meta = r?.metadata && typeof r.metadata === 'object' ? r.metadata : {};
  const pkt = r?.contactPacket ?? meta.contactPacket;

  if (
    typeof pkt === 'string' &&
    pkt.trim() &&
    pkt.includes('/commander/demo') &&
    pkt.includes('/club-commander/poker-room-roi-calculator')
  ) {
    return pkt.trim();
  }

  const subjectLine =
    (pkt && typeof pkt === 'object' && String(pkt.subject || '').trim()) ||
    `Live 24/7 Club JAQK Floor Preview & Per-Table Fee Savings For ${org}`;
  const locClause = city ? ` in ${city}${/^[A-Z]{2}$/.test(state) ? `, ${state}` : ''}` : '';
  const pitchBody =
    (pkt && typeof pkt === 'object' && String(pkt.pitch || pkt.body || pkt.message || '').trim()) ||
    String(r?.pitchCopy || '').trim() ||
    `Hi ${org} Team - We pre-configured a 24/7 interactive Club JAQK live floor sandbox and custom per-table software savings model for ${org}${locClause}. Benchmark flat-rate cloud waitlists, tournament clocks, and lobby TV displays with zero login required:`;

  const lines = [`Subject: ${subjectLine}`, '', pitchBody];
  if (!pitchBody.includes('/commander/demo')) {
    lines.push('', `24/7 Club JAQK Live Floor: ${jaqkUrl}`);
  }
  if (!pitchBody.includes('/club-commander/poker-room-roi-calculator')) {
    lines.push(`Custom Room ROI Calculator: ${roiUrl}`);
  }
  return lines.join('\n');
}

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
      bg: 'rgba(244, 248, 255, 0.18)',
      border: '#f4f8ff',
      color: '#f5f9ff',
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

const CANONICAL_CRON_JOBS = [
  {
    key: 'growth-lead-harvester',
    camelKey: 'growthLeadHarvester',
    shortKey: 'harvester',
    label: 'growth-lead-harvester',
    title: 'Hourly Lead Harvester',
  },
  {
    key: 'growth-event-reminders',
    camelKey: 'growthEventReminders',
    shortKey: 'eventReminders',
    label: 'growth-event-reminders',
    title: 'Event Lifecycle Reminders',
  },
  {
    key: 'growth-morning-playbook',
    camelKey: 'growthMorningPlaybook',
    shortKey: 'morningPlaybook',
    label: 'growth-morning-playbook',
    title: 'Morning Playbook Digest',
  },
  {
    key: 'growth-lead-ingest',
    camelKey: 'growthLeadIngest',
    shortKey: 'leadIngest',
    label: 'growth-lead-ingest',
    title: 'Inbound Lead Ingest',
  },
  {
    key: 'live-reminders',
    camelKey: 'liveReminders',
    shortKey: 'live_reminders',
    label: 'live-reminders',
    title: 'Live Reminders Dispatch',
  },
  {
    key: 'growth-watchdog',
    camelKey: 'growthWatchdog',
    shortKey: 'watchdog',
    label: 'growth-watchdog',
    title: 'Growth Deliverability Watchdog',
  },
];

export function formatDeliverabilityCircuitPill(rawCircuit) {
  const s = String(rawCircuit?.state || 'healthy').trim().toLowerCase();
  if (s === 'half_open' || s === 'half-open' || s === 'probe') {
    return { label: 'Half-Open Probe', tone: 'probe', border: '#38bdf8', color: '#38bdf8' };
  }
  if (s === 'elevated' || s === 'throttled') {
    return { label: 'Throttled', tone: 'throttled', border: '#38bdf8', color: '#7dd3fc' };
  }
  if (s === 'tripped' || s === 'cooldown' || s === 'paused' || s === '24h_cooldown') {
    return { label: '24h Cooldown', tone: 'cooldown', border: '#ef4444', color: '#fca5a5' };
  }
  return { label: 'Healthy', tone: 'healthy', border: 'rgba(244, 248, 255, 0.5)', color: '#f5f9ff' };
}

function formatRelativeCronRunTime(rawIso) {
  if (!rawIso) return '';
  const ts = Date.parse(String(rawIso));
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just Now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m Ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h Ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d Ago`;
}

const CANONICAL_HARVESTER_SOURCES = [
  { key: 'app_store', label: 'App Store (app_store)' },
  { key: 'stackexchange', label: 'StackExchange (stackexchange)' },
  { key: 'hackernews', label: 'Hacker News (hackernews)' },
  { key: 'google_news', label: 'Google News (google_news)' },
  { key: 'bing_news', label: 'Bing News (bing_news)' },
  { key: 'youtube_creators', label: 'YouTube Creators (youtube_creators)' },
  { key: 'rss_feed', label: 'Poker RSS (rss_feed)' },
  { key: 'reddit', label: 'Reddit Public (reddit)' },
];

function normalizeCronHealthPills(rawCronHealth, isLoading) {
  const byKey = new Map();
  if (Array.isArray(rawCronHealth)) {
    for (const item of rawCronHealth) {
      if (!item || typeof item !== 'object') continue;
      const k = String(
        item.cron_name || item.cronName || item.jobName || item.job_name || item.key || item.name || item.id || ''
      ).trim();
      if (k) byKey.set(k, item);
    }
  } else if (rawCronHealth && typeof rawCronHealth === 'object') {
    if (Array.isArray(rawCronHealth.jobs)) {
      for (const item of rawCronHealth.jobs) {
        if (!item || typeof item !== 'object') continue;
        const k = String(
          item.cron_name || item.cronName || item.jobName || item.job_name || item.key || item.name || item.id || ''
        ).trim();
        if (k) byKey.set(k, item);
      }
    }
    for (const [k, v] of Object.entries(rawCronHealth)) {
      if (k !== 'jobs') byKey.set(k, v);
    }
  }

  return CANONICAL_CRON_JOBS.map((spec) => {
    const entry =
      byKey.get(spec.key) ??
      byKey.get(spec.camelKey) ??
      byKey.get(spec.shortKey) ??
      null;
    const statusInfo = resolveChannelStatus(entry, isLoading);
    const lastRunRaw =
      entry && typeof entry === 'object'
        ? entry.lastRunAt || entry.last_run_at || entry.finishedAt || entry.finished_at || null
        : null;
    const rawStatusString =
      entry && typeof entry === 'object'
        ? String(entry.status || entry.last_status || entry.lastStatus || '').trim()
        : '';
    const statusText = rawStatusString || statusInfo.label;
    const rawErrorMessage =
      entry && typeof entry === 'object'
        ? String(
            entry.errorMessage ||
              entry.error_message ||
              entry.lastError ||
              entry.last_error ||
              entry.error ||
              ''
          ).trim()
        : '';
    const isFailed = Boolean(
      rawErrorMessage ||
        (entry && typeof entry === 'object' && entry.ok === false) ||
        ['error', 'failed', 'failure', 'degraded', 'timeout'].includes(rawStatusString.toLowerCase())
    );
    const rawCounters =
      entry && typeof entry === 'object'
        ? (entry.metadata && typeof entry.metadata === 'object' && entry.metadata) ||
          (entry.counters && typeof entry.counters === 'object' && entry.counters) ||
          (entry.deliveryCounters && typeof entry.deliveryCounters === 'object' && entry.deliveryCounters) ||
          (entry.metrics && typeof entry.metrics === 'object' && entry.metrics) ||
          entry
        : null;
    const counterBadges = [];
    if (rawCounters && typeof rawCounters === 'object') {
      const lifecycleEmailsTotal =
        Number.isFinite(Number(rawCounters.rollcallEmailsSent)) ||
        Number.isFinite(Number(rawCounters.recapEmailsSent))
          ? Number(rawCounters.rollcallEmailsSent || 0) +
            Number(rawCounters.recapEmailsSent || 0) +
            Number(rawCounters.nurtureD2EmailsSent || 0) +
            Number(rawCounters.nurtureD7EmailsSent || 0) +
            Number(rawCounters.guestRecapEmailsSent || 0)
          : undefined;
      const candidatePairs = [
        ['harvested', rawCounters.harvested ?? rawCounters.harvestedCount ?? rawCounters.upsertedCount],
        [
          'sent',
          rawCounters.sent ??
            rawCounters.delivered ??
            rawCounters.remindersSent ??
            rawCounters.emailsSent ??
            lifecycleEmailsTotal,
        ],
        ['sms', rawCounters.smsSent ?? rawCounters.sms_sent ?? rawCounters.rollcallSmsSent],
        ['ingested', rawCounters.ingested ?? rawCounters.ingestedCount ?? rawCounters.processed],
        [
          'recovered',
          rawCounters.step1RecoveryNudgesSent ??
            rawCounters.step1Recovered ??
            rawCounters.recoveredCount,
        ],
        ['whales', rawCounters.topWhalesCount],
        ['sla', rawCounters.slaOverdueCount],
        ['b2b', rawCounters.unifiedB2BTotalCount],
      ];
      for (const [cKey, cVal] of candidatePairs) {
        if (cVal !== undefined && cVal !== null && Number.isFinite(Number(cVal))) {
          counterBadges.push(`${cKey}: ${Number(cVal)}`);
        }
      }
    }
    return {
      ...spec,
      ready: isFailed ? false : statusInfo.ready,
      failed: isFailed,
      statusLabel: isFailed
        ? rawStatusString
          ? rawStatusString.charAt(0).toUpperCase() + rawStatusString.slice(1)
          : 'Failed'
        : statusText.charAt(0).toUpperCase() + statusText.slice(1),
      lastRunAt: lastRunRaw,
      lastRunRelative: formatRelativeCronRunTime(lastRunRaw),
      errorMessage: rawErrorMessage,
      counterSummary: counterBadges.slice(0, 3).join(' · '),
    };
  });
}

export { normalizeCronHealthPills };

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'live.com',
  'msn.com',
  'me.com',
]);

export function normalizeDomEvidenceCard(row) {
  const safeRow = row && typeof row === 'object' ? row : {};
  const meta =
    safeRow.metadata && typeof safeRow.metadata === 'object' ? safeRow.metadata : {};
  const ev =
    meta.domEvidence && typeof meta.domEvidence === 'object'
      ? meta.domEvidence
      : safeRow.domEvidence && typeof safeRow.domEvidence === 'object'
        ? safeRow.domEvidence
        : meta.dom_evidence && typeof meta.dom_evidence === 'object'
          ? meta.dom_evidence
          : null;

  const rawTierStr = String(
    ev?.tier ??
      ev?.confidenceTier ??
      ev?.evidenceTier ??
      meta.confidenceTier ??
      meta.evidenceTier ??
      safeRow.confidence_tier ??
      ''
  )
    .trim()
    .toUpperCase();

  let tierLabel = '';
  let tone = 'cobalt';
  let badgeStyle = {
    background: 'rgba(29, 78, 216, 0.24)',
    border: '1px solid #3b82f6',
    color: '#93c5fd',
  };

  if (
    rawTierStr === 'A+' ||
    rawTierStr === 'TIER A+' ||
    rawTierStr === 'TIER_A_PLUS' ||
    rawTierStr === 'A_PLUS' ||
    rawTierStr === 'EXACT_DOMAIN' ||
    ( !rawTierStr && ev?.exactDomainMatch === true )
  ) {
    tierLabel = 'Tier A+';
    tone = 'emerald';
    badgeStyle = {
      background: 'rgba(244, 248, 255, 0.18)',
      border: '1px solid #f4f8ff',
      color: '#5cc8fb',
    };
  } else if (
    rawTierStr === 'C' ||
    rawTierStr === 'TIER C' ||
    rawTierStr === 'TIER_C'
  ) {
    tierLabel = 'Tier C';
    tone = 'amber';
    badgeStyle = {
      background: 'rgba(134, 218, 255, 0.18)',
      border: '1px solid #86daff',
      color: '#86daff',
    };
  } else if (
    rawTierStr === 'B' ||
    rawTierStr === 'TIER B' ||
    rawTierStr === 'TIER_B' ||
    Boolean(ev)
  ) {
    tierLabel = 'Tier B';
    tone = 'cobalt';
    badgeStyle = {
      background: 'rgba(29, 78, 216, 0.24)',
      border: '1px solid #3b82f6',
      color: '#93c5fd',
    };
  }

  const sourceUrl = safeExternalUrl(
    ev?.sourceUrl ||
      ev?.source_url ||
      meta.evidenceSourceUrl ||
      safeRow.source_url ||
      safeRow.website_url ||
      ''
  );
  const rawSnippet = String(
    ev?.snippet ?? ev?.quote ?? ev?.contextSnippet ?? meta.evidenceSnippet ?? ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const snippet = rawSnippet.slice(0, 160);

  const rawCrunch =
    meta.peakCrunchSignal ?? safeRow.peakCrunchSignal ?? ev?.peakCrunchSignal ?? null;
  let peakCrunchLabel = '';
  if (typeof rawCrunch === 'string' && rawCrunch.trim()) {
    peakCrunchLabel = rawCrunch.trim().slice(0, 96);
  } else if (rawCrunch && typeof rawCrunch === 'object') {
    peakCrunchLabel = String(
      rawCrunch.label ||
        rawCrunch.summary ||
        (rawCrunch.peakDay
          ? `Peak Crunch: ${rawCrunch.peakDay}${
              rawCrunch.peakTables ? ` (${rawCrunch.peakTables} Tables)` : ''
            }`
          : '')
    )
      .trim()
      .slice(0, 96);
  }

  const rawHygiene =
    meta.directoryHygiene ?? safeRow.directoryHygiene ?? ev?.directoryHygiene ?? null;
  let directoryHygieneLabel = '';
  if (typeof rawHygiene === 'string' && rawHygiene.trim()) {
    directoryHygieneLabel = rawHygiene.trim().slice(0, 96);
  } else if (rawHygiene && typeof rawHygiene === 'object') {
    directoryHygieneLabel = String(
      rawHygiene.label ||
        rawHygiene.summary ||
        rawHygiene.status ||
        (Array.isArray(rawHygiene.missingFields) && rawHygiene.missingFields.length > 0
          ? `Directory Hygiene: ${rawHygiene.missingFields.slice(0, 3).join(', ')}`
          : '')
    )
      .trim()
      .slice(0, 96);
  }

  const statusLower = String(safeRow.outreach_status || '').trim().toLowerCase();
  const isApproved = Boolean(
    safeRow.approved_at ||
      safeRow.approvedAt ||
      safeRow.is_approved === true ||
      safeRow.approval_status === 'approved' ||
      meta.approved === true ||
      meta.approvedAt ||
      meta.approved_at ||
      ['touch1_sent', 'touch2_sent', 'sent', 'clicked', 'converted', 'replied'].includes(
        statusLower
      )
  );

  const hasEvidence = Boolean(
    tierLabel || snippet || peakCrunchLabel || directoryHygieneLabel || ev
  );

  return {
    hasEvidence,
    tierLabel: tierLabel || (hasEvidence ? 'Tier B' : ''),
    tone,
    badgeStyle,
    sourceUrl,
    snippet,
    peakCrunchLabel,
    directoryHygieneLabel,
    isApproved,
    isTierAPlus: tierLabel === 'Tier A+',
  };
}

export function normalizeTopSeparatedKpis(
  rawPayload = {},
  fallbackInboundCount = 0,
  fallbackScrapedCount = 0
) {
  const p = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
  const an = p.analytics && typeof p.analytics === 'object' ? p.analytics : {};
  const pipe =
    p.autoOutreachPipeline && typeof p.autoOutreachPipeline === 'object'
      ? p.autoOutreachPipeline
      : {};
  const mrr =
    (p.mrrAttribution && typeof p.mrrAttribution === 'object' && p.mrrAttribution) ||
    (an.mrrAttribution && typeof an.mrrAttribution === 'object' && an.mrrAttribution) ||
    (pipe.mrrAttribution && typeof pipe.mrrAttribution === 'object' && pipe.mrrAttribution) ||
    {};

  const inboundHumanCount = Math.max(
    0,
    Math.round(
      Number(
        p.inboundHumanCount ??
          an.inboundHumanCount ??
          an.totalFunnelCaptures ??
          fallbackInboundCount
      ) || 0
    )
  );
  const scrapedContactCount = Math.max(
    0,
    Math.round(
      Number(
        p.scrapedContactCount ??
          an.scrapedContactCount ??
          pipe.stats?.scrapedContactCount ??
          fallbackScrapedCount
      ) || 0
    )
  );
  const attributedMrrCents = Math.max(
    0,
    Math.round(
      Number(mrr.attributedMrrCents ?? mrr.attributed_mrr_cents ?? 0) || 0
    )
  );
  const activeTrialsCount = Math.max(
    0,
    Math.round(
      Number(
        mrr.activeDollarTrialsCount ??
          mrr.activeTrialsCount ??
          mrr.attributedActiveTrials ??
          mrr.trialCount ??
          pipe.cohortFunnel?.trialProvisionedCount ??
          0
      ) || 0
    )
  );
  const paidRoomsCount = Math.max(
    0,
    Math.round(
      Number(
        mrr.activePaidRoomsCount ??
          mrr.paidRoomsCount ??
          mrr.paidSubscriptionsCount ??
          mrr.activePaidCount ??
          0
      ) || 0
    )
  );
  const mrrDollars = attributedMrrCents / 100;
  const attributedMrrFormatted = `$${mrrDollars.toLocaleString('en-US', {
    minimumFractionDigits: attributedMrrCents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}/Mo`;

  return {
    inboundHumanCount,
    scrapedContactCount,
    attributedMrrCents,
    attributedMrrFormatted,
    activeTrialsCount,
    paidRoomsCount,
  };
}

export function normalizeOperatorRollups(rawRollups, outreachItems = []) {
  const buildKit = (operatorName, locations, totalTables) => {
    const locSummary = locations
      .map((l) => {
        const name = l.name || l.organizationName || 'Room';
        const city = [l.city, l.state].filter(Boolean).join(', ');
        return city ? `${name} (${city})` : name;
      })
      .join('; ');
    return [
      `Multi-Hall Operator Switch Kit For ${operatorName} (1 Operator -> ${locations.length} Locations)`,
      `Locations Covered: ${locSummary}${totalTables > 0 ? ` - ${totalTables} Total Tables` : ''}.`,
      'Standardize Every Hall On Club Commander With Synced 4K Smart TV Blind Clocks, 2-Way SMS Waitlist Paging, And Central Operator Oversight ($1 First-Month Parallel Floor Trial, Then Published Flat Tiers: Charity $199/Mo Or Club $299/Mo Per Hall).',
      'Live 24/7 Multi-Floor Demo: https://smarter.poker/club-commander/demo',
    ].join('\n');
  };

  if (Array.isArray(rawRollups) && rawRollups.length > 0) {
    return rawRollups
      .map((item, idx) => {
        if (!item || typeof item !== 'object') return null;
        const locations = Array.isArray(item.locations)
          ? item.locations
          : Array.isArray(item.venues)
            ? item.venues
            : [];
        const locationCount = Math.max(
          locations.length,
          Math.round(Number(item.locationCount ?? item.venueCount ?? locations.length) || 0)
        );
        if (locationCount < 1) return null;
        const operatorName = String(
          item.operatorName || item.operator || item.brandName || item.domain || `Operator Group #${idx + 1}`
        ).trim();
        const totalTables = Math.max(
          0,
          Math.round(
            Number(
              item.totalTables ??
                locations.reduce((acc, l) => acc + (Number(l?.pokerTables ?? l?.tables) || 0), 0)
            ) || 0
          )
        );
        const switchKitCopy =
          String(item.switchKitCopy || item.multiHallPitch || '').trim() ||
          buildKit(operatorName, locations, totalTables);
        return {
          key: String(item.operatorKey || item.domain || `op-rollup-${idx}`),
          operatorName,
          domain: String(item.domain || '').trim(),
          locationCount,
          totalTables,
          locations,
          switchKitCopy,
        };
      })
      .filter(Boolean);
  }

  const byDomain = new Map();
  for (const row of Array.isArray(outreachItems) ? outreachItems : []) {
    const email = String(row?.prospect_email || '').trim().toLowerCase();
    const atIdx = email.indexOf('@');
    const domain = atIdx > 0 ? email.slice(atIdx + 1) : '';
    if (!domain || FREEMAIL_DOMAINS.has(domain)) continue;
    if (!byDomain.has(domain)) byDomain.set(domain, []);
    byDomain.get(domain).push(row);
  }

  const derived = [];
  for (const [domain, rows] of byDomain.entries()) {
    if (rows.length < 2) continue;
    const locations = rows.map((r) => ({
      id: r.id,
      name: r.organization_name || r.prospect_name || domain,
      city: r.city || r.metadata?.city || '',
      state: r.state || r.metadata?.state || '',
      pokerTables: Number(r.table_count ?? r.poker_tables ?? r.metadata?.pokerTables ?? 0) || 0,
    }));
    const totalTables = locations.reduce((acc, l) => acc + l.pokerTables, 0);
    const baseOrg = String(locations[0]?.name || domain).split(/\s+-\s+|\s+\(/)[0].trim();
    derived.push({
      key: `domain-${domain}`,
      operatorName: baseOrg || domain,
      domain,
      locationCount: locations.length,
      totalTables,
      locations,
      switchKitCopy: buildKit(baseOrg || domain, locations, totalTables),
    });
  }
  return derived;
}

export function normalizeNonEmailVenuePlaybooks(rawPlaybooks, multiChannelItems = []) {
  const toPlaybookEntry = (raw, idx, forcedChannel = '') => {
    if (!raw || typeof raw !== 'object') return null;
    const venueName = String(
      raw.venueName || raw.organization_name || raw.name || `Poker Venue #${idx + 1}`
    ).trim();
    const city = String(raw.city || '').trim();
    const state = String(raw.state || '').trim().toUpperCase();
    const loc = [city, state].filter(Boolean).join(', ');
    const tables = Number(raw.pokerTables ?? raw.poker_tables ?? raw.tables ?? 0) || 0;
    const phone = String(raw.phone || '').trim();
    const telDigits = phone.replace(/[^+\d]/g, '');
    const facebookUrl = safeExternalUrl(raw.facebookUrl || raw.facebook_url || '');
    const contactFormUrl = safeExternalUrl(
      raw.contactFormUrl || raw.contact_form_url || raw.website || ''
    );

    const rawChan = String(
      forcedChannel || raw.channel || raw.playbookType || raw.channelType || ''
    )
      .trim()
      .toLowerCase();

    let channelLabel = 'Phone-Only';
    if (rawChan.includes('facebook') || rawChan === 'fb' || (!phone && facebookUrl && !contactFormUrl)) {
      channelLabel = 'Facebook-Only';
    } else if (
      rawChan.includes('form') ||
      rawChan.includes('contact') ||
      (!phone && !facebookUrl && contactFormUrl)
    ) {
      channelLabel = 'Contact-Form';
    }

    const previewSlug = String(raw.slug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    const previewUrl = previewSlug
      ? `https://smarter.poker/preview/${encodeURIComponent(previewSlug)}`
      : `https://smarter.poker/club-commander/demo?org=${encodeURIComponent(venueName)}`;

    const defaultScript =
      channelLabel === 'Phone-Only'
        ? `Brush Desk Call Script (${venueName}): "Hi Floor Manager, calling from Smarter.Poker. Local players in ${
            loc || 'your market'
          } are searching your live waitlist and tournament schedule. We built a zero-login floor preview for ${venueName} at ${previewUrl} ($1 first-month parallel floor trial, then $299/Mo flat). Who handles your waitlist TVs?"`
        : channelLabel === 'Facebook-Only'
          ? `Facebook Page DM (${venueName}): "Hi ${venueName} Team - local players in ${
              loc || 'your area'
            } asked for live mobile waitlists and 4K blind clocks for your room on Smarter.Poker. Preview your pre-built live floor mirror here with zero login: ${previewUrl}"`
          : `Website Contact-Form Message (${venueName}): "Hi ${venueName} Management - we configured a live 24/7 floor preview and per-table fee savings model for ${venueName}${
              tables > 0 ? ` (${tables} tables)` : ''
            }. Inspect live 2-way SMS waitlists and 4K TV tournament clocks here: ${previewUrl}"`;

    return {
      id: String(raw.id || `${channelLabel.toLowerCase()}-${idx}`),
      venueName,
      location: loc || 'United States',
      pokerTables: tables,
      channelLabel,
      phone,
      telHref: telDigits ? `tel:${telDigits}` : '',
      facebookUrl,
      contactFormUrl,
      previewUrl,
      script: String(raw.script || raw.pitchScript || raw.pitch || defaultScript).trim(),
    };
  };

  if (Array.isArray(rawPlaybooks) && rawPlaybooks.length > 0) {
    return rawPlaybooks.map((item, idx) => toPlaybookEntry(item, idx)).filter(Boolean);
  }

  if (rawPlaybooks && typeof rawPlaybooks === 'object') {
    const out = [];
    const buckets = [
      [rawPlaybooks.phoneOnly || rawPlaybooks.phone_only, 'Phone-Only'],
      [rawPlaybooks.facebookOnly || rawPlaybooks.facebook_only, 'Facebook-Only'],
      [rawPlaybooks.contactForm || rawPlaybooks.contact_form, 'Contact-Form'],
    ];
    for (const [list, label] of buckets) {
      if (Array.isArray(list)) {
        list.forEach((item, idx) => {
          const entry = toPlaybookEntry(item, idx, label);
          if (entry) out.push(entry);
        });
      }
    }
    if (out.length > 0) return out;
  }

  return (Array.isArray(multiChannelItems) ? multiChannelItems : [])
    .slice(0, 24)
    .map((room, idx) => {
      const hasContactForm = Boolean(safeExternalUrl(room?.contactFormUrl));
      const hasFb = Boolean(safeExternalUrl(room?.facebookUrl));
      const hasPhone = Boolean(String(room?.phone || '').trim());
      const chan = hasContactForm
        ? 'Contact-Form'
        : hasFb && !hasPhone
          ? 'Facebook-Only'
          : 'Phone-Only';
      return toPlaybookEntry(room, idx, chan);
    })
    .filter(Boolean);
}

function appendManualOutreachUtms(rawDraft, lead) {
  const baseText = String(rawDraft || '').trim();
  if (!baseText) return '';
  const platform = String(lead?.platform || 'web').trim().toLowerCase() || 'web';
  const refCode = String(
    lead?.ref_code || lead?.refCode || lead?.referral_code || ''
  ).trim();
  return baseText.replace(
    /(https?:\/\/smarter\.poker\/start\/[^\s)]+|\/start\/[^\s)]+)/gi,
    (matchedUrl) => {
      if (/utm_medium=manual_outreach/i.test(matchedUrl)) return matchedUrl;
      const sep = matchedUrl.includes('?') ? '&' : '?';
      const hasRef = /[?&]ref=/i.test(matchedUrl);
      const refSuffix = refCode && !hasRef ? `&ref=${encodeURIComponent(refCode)}` : '';
      return `${matchedUrl}${sep}utm_source=${encodeURIComponent(platform)}&utm_medium=manual_outreach${refSuffix}`;
    }
  );
}

function normalizeHarvesterTelemetryRows(rawTelemetry) {
  const bySource = new Map();
  const topZeroCanary = Boolean(
    rawTelemetry && typeof rawTelemetry === 'object' && rawTelemetry.zeroYieldCanary
  );
  if (Array.isArray(rawTelemetry)) {
    for (const item of rawTelemetry) {
      if (!item || typeof item !== 'object') continue;
      const k = String(item.source || item.key || item.id || '').trim().toLowerCase();
      if (k) bySource.set(k, item);
    }
  } else if (rawTelemetry && typeof rawTelemetry === 'object') {
    const container =
      (rawTelemetry.sourceTelemetry &&
      typeof rawTelemetry.sourceTelemetry === 'object' &&
      !Array.isArray(rawTelemetry.sourceTelemetry)
        ? rawTelemetry.sourceTelemetry
        : null) ||
      (rawTelemetry.sources && typeof rawTelemetry.sources === 'object' && !Array.isArray(rawTelemetry.sources)
        ? rawTelemetry.sources
        : null) ||
      (rawTelemetry.bySource && typeof rawTelemetry.bySource === 'object'
        ? rawTelemetry.bySource
        : null) ||
      rawTelemetry;
    if (Array.isArray(rawTelemetry.sourceTelemetry)) {
      for (const item of rawTelemetry.sourceTelemetry) {
        if (!item || typeof item !== 'object') continue;
        const k = String(item.source || item.key || item.id || '').trim().toLowerCase();
        if (k) bySource.set(k, item);
      }
    } else if (Array.isArray(rawTelemetry.sources)) {
      for (const item of rawTelemetry.sources) {
        if (!item || typeof item !== 'object') continue;
        const k = String(item.source || item.key || item.id || '').trim().toLowerCase();
        if (k) bySource.set(k, item);
      }
    } else {
      for (const [k, v] of Object.entries(container)) {
        bySource.set(String(k).trim().toLowerCase(), v);
      }
    }
  }

  return CANONICAL_HARVESTER_SOURCES.map((spec) => {
    const entry = bySource.get(spec.key);
    if (typeof entry === 'number') {
      return {
        ...spec,
        yieldCount: entry,
        zeroYieldAnomaly: topZeroCanary && entry === 0,
        lastSuccessAt: null,
      };
    }
    const obj = entry && typeof entry === 'object' ? entry : {};
    const yieldCount =
      Number(
        obj.harvestedCount ??
          obj.upsertedCount ??
          obj.yield24h ??
          obj.count24h ??
          obj.harvested24h ??
          obj.yield7d ??
          obj.count ??
          obj.yield ??
          obj.leadsCount ??
          obj.total ??
          0
      ) || 0;
    const zeroYieldAnomaly = Boolean(
      obj.zeroYieldAnomaly ??
        obj.zero_yield_anomaly ??
        obj.zeroYieldCanary ??
        (topZeroCanary && yieldCount === 0)
    );
    const lastSuccessAt =
      obj.lastSuccessAt || obj.last_success_at || obj.lastHarvestedAt || obj.last_harvested_at || null;
    return {
      ...spec,
      yieldCount,
      zeroYieldAnomaly,
      lastSuccessAt,
    };
  });
}

function normalizeAttributionBucketRows(rawList, fallbackPrefix = 'row') {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => {
      const key = String(
        item.reelId ||
          item.id ||
          item.campaign ||
          item.utmCampaign ||
          item.utm_campaign ||
          item.partnerCode ||
          item.partner_code ||
          item.creatorCode ||
          item.dealerCode ||
          item.key ||
          item.source ||
          `${fallbackPrefix}-${idx}`
      );
      const label = String(
        item.label ||
          item.title ||
          item.campaign ||
          item.utmCampaign ||
          item.utm_campaign ||
          item.partnerName ||
          item.displayName ||
          item.partnerCode ||
          item.key ||
          key
      );
      const captures =
        Number(
          item.captures ?? item.step1Captures ?? item.step1 ?? item.totalCaptures ?? 0
        ) || 0;
      const step2Unlocked =
        Number(
          item.step2Unlocked ??
            item.step2Unlocks ??
            item.step2Enriched ??
            item.step2 ??
            item.step_2_unlocked ??
            0
        ) || 0;
      const registeredAccounts =
        Number(
          item.registeredAccounts ??
            item.convertedAccounts ??
            item.convertedUsers ??
            item.accountConversions ??
            item.registered_accounts ??
            item.conversions ??
            0
        ) || 0;
      const rawPct =
        item.conversionRatePct ??
        item.conversionRate ??
        item.convRatePct ??
        item.conversion_rate_pct;
      const conversionRatePct =
        rawPct !== undefined && rawPct !== null && Number.isFinite(Number(rawPct))
          ? Number(rawPct).toFixed(1)
          : captures > 0
            ? ((registeredAccounts / captures) * 100).toFixed(1)
            : '0.0';
      return {
        key,
        keyword: item.keyword ? String(item.keyword).toUpperCase() : '',
        label,
        captures,
        step2Unlocked,
        registeredAccounts,
        conversionRatePct,
      };
    });
}

function buildLeadConversationTimeline(row) {
  const tc = row?.tool_config && typeof row.tool_config === 'object' ? row.tool_config : {};
  const rawInboundSms = Array.isArray(tc.inboundSmsReplies)
    ? tc.inboundSmsReplies
    : Array.isArray(row?.inboundSmsReplies)
      ? row.inboundSmsReplies
      : [];
  const rawInboundEmail = Array.isArray(tc.inboundEmailReplies)
    ? tc.inboundEmailReplies
    : Array.isArray(row?.inboundEmailReplies)
      ? row.inboundEmailReplies
      : Array.isArray(tc.inbound_email_replies)
        ? tc.inbound_email_replies
        : Array.isArray(row?.inbound_email_replies)
          ? row.inbound_email_replies
          : [];
  const rawOutbound = Array.isArray(tc.outboundFollowups)
    ? tc.outboundFollowups
    : Array.isArray(row?.outboundFollowups)
      ? row.outboundFollowups
      : [];

  const entries = [];
  rawInboundSms.forEach((msg, idx) => {
    if (!msg || typeof msg !== 'object') return;
    const ts =
      msg.receivedAt || msg.received_at || msg.timestamp || msg.createdAt || msg.created_at || msg.at || '';
    const parsedMs = ts ? Date.parse(ts) : NaN;
    entries.push({
      id: msg.id || msg.messageSid || `in-sms-${idx}`,
      direction: 'inbound',
      channel: String(msg.channel || 'sms').toUpperCase(),
      subject: String(msg.subject || '').trim(),
      text: String(msg.body || msg.message || msg.text || '').trim(),
      timestamp: ts,
      sortMs: Number.isFinite(parsedMs) ? parsedMs : idx,
    });
  });

  rawInboundEmail.forEach((msg, idx) => {
    if (!msg || typeof msg !== 'object') return;
    const ts =
      msg.receivedAt || msg.received_at || msg.timestamp || msg.createdAt || msg.created_at || msg.at || '';
    const parsedMs = ts ? Date.parse(ts) : NaN;
    entries.push({
      id: msg.id || msg.messageId || `in-email-${idx}`,
      direction: 'inbound',
      channel: String(msg.channel || 'email').toUpperCase(),
      subject: String(msg.subject || '').trim(),
      text: String(msg.body || msg.message || msg.text || msg.snippet || '').trim(),
      timestamp: ts,
      sortMs: Number.isFinite(parsedMs) ? parsedMs : 500 + idx,
    });
  });

  rawOutbound.forEach((msg, idx) => {
    if (!msg || typeof msg !== 'object') return;
    const ts =
      msg.sentAt || msg.sent_at || msg.timestamp || msg.createdAt || msg.created_at || msg.at || '';
    const parsedMs = ts ? Date.parse(ts) : NaN;
    entries.push({
      id: msg.id || msg.providerId || `out-${idx}`,
      direction: 'outbound',
      channel: String(msg.channel || 'sms').toUpperCase(),
      subject: String(msg.subject || '').trim(),
      text: String(msg.message || msg.body || msg.text || '').trim(),
      timestamp: ts,
      sortMs: Number.isFinite(parsedMs) ? parsedMs : 1000 + idx,
    });
  });

  entries.sort((a, b) => a.sortMs - b.sortMs);
  return entries.filter((e) => Boolean(e.text));
}

function resolveChannelStatus(entry, isLoading) {
  if (entry === true) return { ready: true, label: 'Ready' };
  if (typeof entry === 'string') {
    const norm = entry.trim().toLowerCase();
    if (['ready', 'active', 'ok', 'success', 'completed', 'configured', 'healthy', 'live', 'enabled'].includes(norm)) {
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
      ['ready', 'active', 'ok', 'success', 'completed', 'configured', 'healthy', 'live', 'enabled'].includes(
        String(entry.status || entry.lastStatus || '').trim().toLowerCase()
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
  const [exportingCrmFormat, setExportingCrmFormat] = useState('');
  const [multiChannelModeFilter, setMultiChannelModeFilter] = useState('all');
  const [coalescingKey, setCoalescingKey] = useState('');
  const [error, setError] = useState(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [leads, setLeads] = useState([]);
  const [capturedLeads, setCapturedLeads] = useState([]);
  const [demoReport, setDemoReport] = useState(null);
  const [duplicateGroups, setDuplicateGroups] = useState([]);
  const [venueDemand, setVenueDemand] = useState([]);
  const [orphanedVenues, setOrphanedVenues] = useState([]);
  const [cohortTelemetry, setCohortTelemetry] = useState(DEFAULT_COHORT_TELEMETRY);
  const [webhookHealth, setWebhookHealth] = useState(null);
  const [webhookDiagnostics, setWebhookDiagnostics] = useState(null);
  const [pipelineHealth, setPipelineHealth] = useState(null);
  const [cronHealth, setCronHealth] = useState(null);
  const [harvesterTelemetry, setHarvesterTelemetry] = useState(null);
  const [slaEscalations, setSlaEscalations] = useState([]);
  const [b2bOpportunities, setB2bOpportunities] = useState(null);
  const [unifiedB2BPipeline, setUnifiedB2BPipeline] = useState(null);
  const [autonomousPipeline, setAutonomousPipeline] = useState(null);
  const [autoOutreachPipeline, setAutoOutreachPipeline] = useState(null);
  const [inboundHumanCountRaw, setInboundHumanCountRaw] = useState(null);
  const [scrapedContactCountRaw, setScrapedContactCountRaw] = useState(null);
  const [mrrAttributionRaw, setMrrAttributionRaw] = useState(null);
  const [operatorRollupsRaw, setOperatorRollupsRaw] = useState([]);
  const [nonEmailVenuePlaybooksRaw, setNonEmailVenuePlaybooksRaw] = useState(null);
  const [showOperatorRollupsDrawer, setShowOperatorRollupsDrawer] = useState(true);
  const [showNonEmailPlaybooksDrawer, setShowNonEmailPlaybooksDrawer] = useState(true);
  const [playbookChannelFilter, setPlaybookChannelFilter] = useState('all');
  const [autoOutreachStatusFilter, setAutoOutreachStatusFilter] = useState('all');
  const [selectedDraftIds, setSelectedDraftIds] = useState([]);
  const [draftBatchPreviewItems, setDraftBatchPreviewItems] = useState(null);
  const [draftBatchReviewNote, setDraftBatchReviewNote] = useState(
    'Approved verified batch in Admin Growth Leads'
  );
  const [draftBatchActionBusy, setDraftBatchActionBusy] = useState('');
  const [autoOutreachBusyIds, setAutoOutreachBusyIds] = useState({});
  const [autoPipelineRunBusy, setAutoPipelineRunBusy] = useState('');
  const [autoPipelineRunResult, setAutoPipelineRunResult] = useState(null);
  const [attributionMatrix, setAttributionMatrix] = useState(null);
  const [cohortAttribution, setCohortAttribution] = useState(null);
  const [publishingListingIds, setPublishingListingIds] = useState({});
  const [cronDryRunPreview, setCronDryRunPreview] = useState(false);
  const [cronTriggerBusy, setCronTriggerBusy] = useState('');
  const [cronTriggerResult, setCronTriggerResult] = useState(null);
  const [openFollowupLeadId, setOpenFollowupLeadId] = useState('');
  const [followupDraftsByLead, setFollowupDraftsByLead] = useState({});
  const [followupSendingId, setFollowupSendingId] = useState('');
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
    if (typeof q.view === 'string' && q.view.trim()) {
      const cleanView = q.view.trim().toLowerCase();
      if (['awaiting_review', 'tier_a_plus', 'active_in_jaqk'].includes(cleanView)) {
        setAutoOutreachStatusFilter(cleanView);
      }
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
        setMfaRequired(true);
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
      setMfaRequired(false);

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
      setDemoReport(json.demoRequests || { status: 'unavailable' });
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
      setCronHealth(json.cronHealth ?? null);
      setHarvesterTelemetry(json.harvesterTelemetry ?? null);
      setSlaEscalations(Array.isArray(json.slaEscalations) ? json.slaEscalations : []);
      setB2bOpportunities(json.b2bOpportunities ?? null);
      setUnifiedB2BPipeline(json.unifiedB2BPipeline ?? json.unified_b2b_pipeline ?? null);
      setAttributionMatrix(
        json.attributionMatrix && typeof json.attributionMatrix === 'object'
          ? json.attributionMatrix
          : null
      );
      setCohortAttribution(json.cohortAttribution ?? json.cohort_attribution ?? null);
      setAutonomousPipeline(json.autonomousPipeline ?? null);
      setAutoOutreachPipeline(json.autoOutreachPipeline ?? json.autoOutreach ?? null);
      setInboundHumanCountRaw(
        json.inboundHumanCount ?? json.analytics?.inboundHumanCount ?? null
      );
      setScrapedContactCountRaw(
        json.scrapedContactCount ??
          json.analytics?.scrapedContactCount ??
          json.autoOutreachPipeline?.stats?.scrapedContactCount ??
          null
      );
      setMrrAttributionRaw(
        json.mrrAttribution ??
          json.analytics?.mrrAttribution ??
          json.autoOutreachPipeline?.mrrAttribution ??
          null
      );
      setOperatorRollupsRaw(
        Array.isArray(json.operatorRollups)
          ? json.operatorRollups
          : Array.isArray(json.autoOutreachPipeline?.operatorRollups)
            ? json.autoOutreachPipeline.operatorRollups
            : []
      );
      setNonEmailVenuePlaybooksRaw(
        json.nonEmailVenuePlaybooks ??
          json.autoOutreachPipeline?.nonEmailVenuePlaybooks ??
          null
      );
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

  const resolveActiveCrmExportSegment = () => {
    if (multiChannelModeFilter === 'phone_only_dialer') return 'phone_only_dialer';
    if (multiChannelModeFilter === 'trapped_fb_form') return 'trapped_fb_form';
    if (['poker_clubs', 'charities', 'home_games', 'online_players'].includes(vertical)) {
      return vertical;
    }
    if (activeView === 'auto_outreach') return 'auto_outreach';
    return 'all';
  };

  const handleExportSegmentedCrm = async (format = 'csv') => {
    const cleanFmt = format === 'json' ? 'json' : 'csv';
    const seg = resolveActiveCrmExportSegment();
    setExportingCrmFormat(cleanFmt);
    setFeedback(null);
    try {
      const exportUrl = `/api/admin/growth-leads?export=${cleanFmt}&segment=${encodeURIComponent(seg)}`;
      const { response: res, redirected } = await requestGrowthAdminApi(exportUrl, {
        method: 'GET',
      });
      if (redirected || !res) return;
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Export CRM ${cleanFmt.toUpperCase()} (HTTP ${res.status}).`,
        });
        return;
      }
      const textBody = await res.text();
      if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
        const mime =
          cleanFmt === 'json' ? 'application/json;charset=utf-8;' : 'text/csv;charset=utf-8;';
        const blob = new Blob([textBody], { type: mime });
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', `smarter-poker-growth-crm-${seg}.${cleanFmt}`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      setFeedback({
        type: 'ok',
        text: `Downloaded Growth CRM ${cleanFmt.toUpperCase()} (${seg}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || `Network Error Exporting Growth CRM ${cleanFmt.toUpperCase()}.`,
      });
    } finally {
      setExportingCrmFormat('');
    }
  };

  const handleExportMetaLookalikeSeed = async () => {
    setExportingCsv(true);
    setFeedback(null);
    try {
      const seedVert = ['poker_clubs', 'charities', 'home_games', 'online_players'].includes(
        vertical
      )
        ? vertical
        : 'all';
      const exportUrl = `/api/admin/meta-lookalike-seed?vertical=${encodeURIComponent(seedVert)}`;
      const { response: res, redirected } = await requestGrowthAdminApi(exportUrl, {
        method: 'GET',
      });
      if (redirected || !res) return;
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Export Meta Lookalike Seed (HTTP ${res.status}).`,
        });
        return;
      }
      const csvText = await res.text();
      if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', `smarter-poker-meta-lookalike-seed-${seedVert}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      setFeedback({
        type: 'ok',
        text: `Downloaded Meta & Google Custom Audience Seed (${seedVert}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Exporting Meta Lookalike Seed.',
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

  const CLUB_JAQK_SAMPLE_LOGIN_PACK = [
    'Club JAQK 24/7 Live Running Club Commander Sample Room',
    '1-Click Live Floor: https://smarter.poker/commander/demo',
    'Sample Tour & Surfaces: https://smarter.poker/club-commander/demo',
    'Manual Operator Login: https://smarter.poker/commander/login',
    'Email: demo@clubjaqk.com | Password: ClubJAQK247! | PIN: 1234',
  ].join('\n');

  const handlePublishUnclaimedListing = async (lead) => {
    if (!lead?.id || publishingListingIds[lead.id]) return;
    const leadId = lead.id;
    setPublishingListingIds((prev) => ({ ...prev, [leadId]: true }));
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_unclaimed_listing',
          socialLeadId: leadId,
          leadId,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setMfaRequired(true);
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required To Publish Unclaimed Public Listing.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Publish Unclaimed Listing (HTTP ${res.status}).`,
        });
        return;
      }
      setMfaRequired(false);
      const publishedPath = json.publicUrl || json.listingPath || json.slug || '';
      setLeads((prev) =>
        prev.map((item) =>
          item.id === leadId
            ? {
                ...item,
                ...(json.lead && typeof json.lead === 'object' ? json.lead : {}),
                unclaimed_listing_url: publishedPath || item.unclaimed_listing_url || 'published',
              }
            : item
        )
      );
      setFeedback({
        type: 'ok',
        text: `Published Unclaimed Public Event Listing${publishedPath ? ` (${publishedPath})` : ''} For @${lead.author_handle}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Publishing Unclaimed Event Listing.',
      });
    } finally {
      setPublishingListingIds((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
    }
  };

  const handleOneClickSocialOutreach = async (lead, preferredDraft = '') => {
    if (!lead?.id) return;
    const leadId = lead.id;
    const fallbackPath = lead.prebuilt_asset_path || '/start/hub';
    const baseDraft =
      preferredDraft ||
      lead.approval_draft_text ||
      lead.outreach_message ||
      lead.public_keyword_reply ||
      `Disclosure: I Work On The Smarter.Poker Team. Here Is A Zero-Cost Browser Blind Clock And Seat Waitlist Setup: https://smarter.poker${fallbackPath}`;
    const taggedDraft = appendManualOutreachUtms(baseDraft, lead);
    void copyTextSafe(taggedDraft);

    const postHref = safeExternalUrl(lead.post_url);
    if (postHref && typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(postHref, '_blank', 'noopener,noreferrer');
    }

    setBusyLeadIds((prev) => ({ ...prev, [leadId]: true }));
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: leadId,
          action: 'mark_social_outreach_sent',
          status: 'messaged',
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setMfaRequired(true);
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required To Mark Lead Contacted.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment)),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text:
            json?.error ||
            `Reply Copied To Clipboard, But Status Update Failed (HTTP ${res.status}).`,
        });
        return;
      }
      setMfaRequired(false);
      setCopiedKey(`oneclick-${leadId}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === `oneclick-${leadId}` ? '' : prev));
      }, 2800);
      setLeads((prev) =>
        prev.map((item) =>
          item.id === leadId
            ? { ...item, status: 'messaged', ...(json.lead && typeof json.lead === 'object' ? json.lead : {}) }
            : item
        )
      );
      setFeedback({
        type: 'ok',
        text: `Copied Outreach Reply, Opened Thread, And Marked @${lead.author_handle} Contacted.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Reply Copied To Clipboard, But Network Failed While Marking Contacted.',
      });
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

  const handleTriggerCronAction = async (actionKey, actionLabel) => {
    if (cronTriggerBusy) return;
    setCronTriggerBusy(actionKey);
    setCronTriggerResult(null);
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionKey,
          dryRun: cronDryRunPreview,
          dry: cronDryRunPreview,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `${actionLabel} Failed (HTTP ${res.status}).`,
        });
        return;
      }
      setCronTriggerResult({
        actionKey,
        actionLabel,
        dryRun: cronDryRunPreview,
        summary:
          json.summary ||
          json.message ||
          (actionKey === 'trigger_hourly_harvester'
            ? `Harvester Completed (${Number(json.ingestedCount ?? json.harvestedCount ?? json.newLeads ?? 0)} New Leads).`
            : `Morning Playbook Executed (${cronDryRunPreview ? 'Dry-Run Preview' : 'Live Delivery'}).`),
      });
      setFeedback({
        type: 'ok',
        text: `${actionLabel} Completed${cronDryRunPreview ? ' (Dry-Run Preview)' : ''}.`,
      });
      if (!cronDryRunPreview) {
        await loadDashboard();
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || `Network Error Running ${actionLabel}.`,
      });
    } finally {
      setCronTriggerBusy('');
    }
  };

  const handleRunAutonomousPipeline = async (isDryRun) => {
    if (autoPipelineRunBusy) return;
    const busyMode = isDryRun ? 'dry_run' : 'live';
    setAutoPipelineRunBusy(busyMode);
    setAutoPipelineRunResult(null);
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'trigger_autonomous_pipeline',
          dryRun: Boolean(isDryRun),
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setMfaRequired(true);
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required To Run Live Auto-Outreach.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text:
            json?.error ||
            `Autonomous Outreach Run Failed (HTTP ${res.status}).`,
        });
        return;
      }
      setMfaRequired(false);
      const crawled = Number(
        json?.scrape?.venuesCrawledCount ??
          json?.scrape?.crawledCount ??
          json?.scrape?.queuedCount ??
          0
      );
      const queued = Number(json?.scrape?.queuedCount ?? json?.scrape?.enqueuedCount ?? 0);
      const touch1 = Number(json?.outreach?.touch1SentCount ?? 0);
      const touch2 = Number(json?.outreach?.touch2SentCount ?? 0);
      const summaryLine = isDryRun
        ? `Scraper Dry-Run Completed (${crawled} Crawled · ${queued} Candidate Prospects · ${touch1} Touch 1 Ready · ${touch2} Touch 2 Ready).`
        : `Scraper & Auto-Outreach Completed (${crawled} Crawled · ${queued} Queued · ${touch1} Touch 1 Sent · ${touch2} Touch 2 Sent).`;
      setAutoPipelineRunResult({
        dryRun: Boolean(isDryRun),
        summary: summaryLine,
      });
      setFeedback({
        type: 'ok',
        text: summaryLine,
      });
      if (!isDryRun) {
        await loadDashboard();
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Running Autonomous Outreach Pipeline.',
      });
    } finally {
      setAutoPipelineRunBusy('');
    }
  };

  const isRowAwaitingDraftReview = useCallback((row) => {
    if (!row || typeof row !== 'object') return false;
    const st = String(row.outreach_status || 'queued').trim().toLowerCase();
    if (['bounced', 'unsubscribed', 'converted', 'skipped', 'sending'].includes(st)) return false;
    const given = row.metadata?.ownerApproval;
    const recipient = String(row.prospect_email || '').trim().toLowerCase();
    if (!recipient) return false;
    if (st === 'queued' && Number(row.touch_count || 0) === 0) {
      return !(
        given?.at &&
        given?.words &&
        given?.recipient === recipient &&
        Array.isArray(given?.touches) &&
        (given.touches.includes('letter') || given.touches.includes(1))
      );
    }
    return row.last_error === 'owner_approval_required';
  }, []);

  const isRowTierAPlusDirectDomain = useCallback((row) => {
    if (!row || typeof row !== 'object') return false;
    const tier = String(
      row.metadata?.domainConfidenceTier || row.metadata?.domEvidence?.confidenceTier || ''
    )
      .trim()
      .toUpperCase();
    if (tier === 'A+') return true;
    const emailDom = String(row.prospect_email || '').includes('@')
      ? String(row.prospect_email).trim().toLowerCase().split('@')[1]
      : '';
    if (!emailDom) return false;
    try {
      const siteHost = new URL(String(row.website_url || '')).hostname
        .toLowerCase()
        .replace(/^www\./, '');
      return Boolean(siteHost && (emailDom === siteHost || siteHost.endsWith(`.${emailDom}`)));
    } catch {
      return false;
    }
  }, []);

  const handleToggleDraftRowSelection = useCallback((rowId) => {
    if (!rowId) return;
    setSelectedDraftIds((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
    );
  }, []);

  const handleBatchDraftAction = async (actionName, extraBody = {}) => {
    if (draftBatchActionBusy) return;
    setDraftBatchActionBusy(actionName);
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionName,
          ...extraBody,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setMfaRequired(true);
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required For Batch Draft Action.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `Batch Action Failed (HTTP ${res.status}).`,
        });
        return;
      }
      setMfaRequired(false);
      if (actionName === 'preview_outreach_draft_batch') {
        setDraftBatchPreviewItems(Array.isArray(json.drafts) ? json.drafts : []);
        setFeedback({
          type: 'ok',
          text: `Rendered Exact Wording Preview For ${Number(json.count || 0)} Draft(s).`,
        });
      } else if (actionName === 'decide_letters' && extraBody?.decision === 'approve') {
        const doneList = Array.isArray(json.done) ? json.done : [];
        const refusedList = Array.isArray(json.refused) ? json.refused : [];
        const refusedSuffix =
          refusedList.length > 0
            ? ` Refused (${refusedList.length}): ${refusedList.join(', ')}.`
            : '';
        setDraftBatchPreviewItems(null);
        setSelectedDraftIds([]);
        setFeedback({
          type: doneList.length > 0 ? 'ok' : 'error',
          text: `Approved ${doneList.length} Letter(s) Via Owner Email Approvals.${refusedSuffix}`,
        });
        await loadDashboard();
      } else if (actionName === 'decide_letters' && extraBody?.decision === 'reject') {
        setDraftBatchPreviewItems(null);
        setSelectedDraftIds([]);
        setFeedback({
          type: 'ok',
          text: `Rejected ${Array.isArray(json.done) ? json.done.length : 0} Outreach Draft(s).`,
        });
        await loadDashboard();
      } else if (actionName === 'recover_stranded_outreach_drafts') {
        setFeedback({
          type: 'ok',
          text: `Stranded Draft Recovery: Scanned ${Number(json.scannedCount || 0)}, Restored ${Number(json.recoveredCount || 0)} Valid Draft(s), Disqualified ${Number(json.disqualifiedCount || 0)}.`,
        });
        await loadDashboard();
      } else if (actionName === 'run_venue_contact_backfill') {
        setFeedback({
          type: 'ok',
          text: `Venue Contact Backfill (v${Number(json.extractorVersion || 22)}): Scanned ${Number(json.scanned || 0)} Room(s), Queued ${Number(json.queuedCount || 0)} Verified Draft(s).`,
        });
        await loadDashboard();
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Running Batch Outreach Action.',
      });
    } finally {
      setDraftBatchActionBusy('');
    }
  };

  const handleUpdateAutoOutreachItem = async (row, subAction) => {
    if (!row?.id || autoOutreachBusyIds[row.id]) return;
    const queueId = row.id;
    setAutoOutreachBusyIds((prev) => ({ ...prev, [queueId]: true }));
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'manage_auto_outreach',
          queueId,
          subAction,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setMfaRequired(true);
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required For Autonomous Queue Controls.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Update Outreach Prospect (HTTP ${res.status}).`,
        });
        return;
      }
      setMfaRequired(false);
      if (json.item) {
        setAutoOutreachPipeline((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const prevItems = Array.isArray(prev.items) ? prev.items : [];
          if (subAction === 'queue_referral' && json.item.id && json.item.id !== queueId) {
            const exists = prevItems.some((it) => it.id === json.item.id);
            const nextItems = exists
              ? prevItems.map((it) => (it.id === json.item.id ? { ...it, ...json.item } : it))
              : [json.item, ...prevItems];
            return { ...prev, items: nextItems };
          }
          const nextItems = prevItems.map((it) =>
            it.id === queueId ? { ...it, ...json.item } : it
          );
          return { ...prev, items: nextItems };
        });
      }
      const orgLabel = row.organization_name || row.prospect_email || 'Prospect';
      const actionVerb =
        subAction === 'pause'
          ? 'Paused'
          : subAction === 'requeue'
            ? 'Re-Queued For Touch 1'
            : subAction === 'rotate_alternate'
              ? `Rotated To Alternate Inbox (${json.item?.prospect_email || 'Queued'})`
              : subAction === 'queue_referral'
                ? `Queued Referred Manager (${json.queuedReferralEmail || row.referred_email || 'Queued'})`
                : 'Suppressed & Unsubscribed';
      setFeedback({
        type: 'ok',
        text: `${orgLabel}: ${actionVerb}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Updating Autonomous Outreach Prospect.',
      });
    } finally {
      setAutoOutreachBusyIds((prev) => {
        const next = { ...prev };
        delete next[queueId];
        return next;
      });
    }
  };

  const getOrInitFollowupDraft = useCallback((row) => {
    const existing = followupDraftsByLead[row.id];
    if (existing) return existing;
    const rawPhone = String(row.phone_e164 || row.phone || '').trim();
    const rawEmail = String(row.email || '').trim();
    const hostLabel = row.organization_name || row.display_name || 'Poker Organizer';
    const codeStr = String(row.table_code || row.parent_table_code || 'HG-LIVE01').trim();
    return {
      channel: rawPhone ? 'sms' : rawEmail ? 'email' : 'sms',
      subject: `Your Smarter.Poker Live TV Clock (${codeStr}) For ${hostLabel}`,
      message: `Hi ${hostLabel}, checking in on your Smarter.Poker table ${codeStr} (https://smarter.poker/tv/${encodeURIComponent(
        codeStr
      )}). Reply here if you need custom table-tent QR cards or game-night setup help!`,
    };
  }, [followupDraftsByLead]);

  const updateFollowupDraft = (leadId, patch, rowFallback) => {
    setFollowupDraftsByLead((prev) => {
      const base = prev[leadId] || (rowFallback ? getOrInitFollowupDraft(rowFallback) : { channel: 'sms', subject: '', message: '' });
      return {
        ...prev,
        [leadId]: { ...base, ...patch },
      };
    });
  };

  const handleUseSmartReplyDraft = async (draftText, { capturedRow = null, queueRow = null } = {}) => {
    const cleanDraft = String(draftText || '').trim();
    if (!cleanDraft) return;
    await copyTextSafe(cleanDraft);

    let targetLead = capturedRow;
    if (!targetLead && queueRow) {
      const qCapId = String(queueRow.captured_lead_id || '').trim();
      const qEmail = String(queueRow.prospect_email || '').trim().toLowerCase();
      targetLead =
        capturedLeads.find(
          (c) =>
            (qCapId && String(c.id) === qCapId) ||
            (qEmail && String(c.email || '').trim().toLowerCase() === qEmail)
        ) || null;
    }

    if (targetLead?.id) {
      const hasEmail = Boolean(String(targetLead.email || '').trim());
      const orgName =
        targetLead.organization_name ||
        targetLead.display_name ||
        queueRow?.organization_name ||
        'Poker Room';
      updateFollowupDraft(
        targetLead.id,
        {
          channel: hasEmail ? 'email' : 'sms',
          subject: `Re: Smarter.Poker Live Floor & Waitlist For ${orgName}`,
          message: cleanDraft,
        },
        targetLead
      );
      setOpenFollowupLeadId(targetLead.id);
      setHighlightedLeadId(targetLead.id);
      if (activeView !== 'captured') {
        explicitTabRef.current = true;
        setActiveView('captured');
      }
      setFeedback({
        type: 'ok',
        text: 'Smart Reply Draft Pre-Filled In Outbound Reply Composer & Copied To Clipboard.',
      });
      return;
    }

    setFeedback({
      type: 'ok',
      text: 'Copied Smart Reply Draft To Clipboard.',
    });
  };

  const handleSendDirectFollowup = async (e, row) => {
    if (e) e.preventDefault();
    if (!row?.id || followupSendingId) return;
    const draft = getOrInitFollowupDraft(row);
    const cleanChannel = draft.channel === 'email' ? 'email' : 'sms';
    const cleanSubject = String(draft.subject || '').trim();
    const cleanMessage = String(draft.message || '').trim();
    if (!cleanMessage) {
      setFeedback({ type: 'error', text: 'Enter A Follow-Up Message Before Sending.' });
      return;
    }

    setFollowupSendingId(row.id);
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    try {
      const { response: res, redirected } = await requestGrowthAdminApi('/api/admin/growth-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_direct_followup',
          leadId: row.id,
          channel: cleanChannel,
          subject: cleanSubject,
          message: cleanMessage,
        }),
      });
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required To Send Outbound Follow-Up.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `Failed To Send Direct Follow-Up (HTTP ${res.status}).`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const appendedOutbound = json.followup || {
        id: `out_${Date.now()}`,
        channel: cleanChannel,
        subject: cleanSubject,
        message: cleanMessage,
        sentAt: nowIso,
      };
      setCapturedLeads((prev) =>
        prev.map((item) => {
          if (item.id !== row.id) return item;
          if (json.lead) return { ...item, ...json.lead };
          const prevTc = item.tool_config && typeof item.tool_config === 'object' ? item.tool_config : {};
          const prevOut = Array.isArray(prevTc.outboundFollowups) ? prevTc.outboundFollowups : [];
          return {
            ...item,
            triage_status: 'contacted',
            triageStatus: 'contacted',
            tool_config: {
              ...prevTc,
              outboundFollowups: [...prevOut, appendedOutbound],
            },
          };
        })
      );
      setSlaEscalations((prev) =>
        prev.filter((esc) => String(esc?.id || esc?.leadId) !== String(row.id))
      );
      setFeedback({
        type: 'ok',
        text: `Direct ${cleanChannel.toUpperCase()} Follow-Up Sent & Recorded In Conversation Timeline.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Sending Direct Follow-Up.',
      });
    } finally {
      setFollowupSendingId('');
    }
  };

  const handleJumpToSlaLead = (esc) => {
    const targetId = String(esc?.id || esc?.leadId || '').trim();
    if (!targetId) return;
    const isSocial =
      esc?.leadTable === 'social' ||
      (!capturedLeads.some((c) => String(c.id) === targetId) &&
        leads.some((l) => String(l.id) === targetId));
    setSearchQuery('');
    setVertical('');
    setStatusFilter('');
    explicitTabRef.current = true;
    setActiveView(isSocial ? 'outreach' : 'captured');
    setHighlightedLeadId(targetId);
    if (!isSocial) {
      setOpenFollowupLeadId(targetId);
    }
    window.setTimeout(() => {
      if (typeof document !== 'undefined') {
        const el = document.getElementById(`lead-card-${targetId}`);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }, 80);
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
      setDemoReport((prev) => (prev?.recent
        ? { ...prev, recent: prev.recent.map((r) => (r.leadId === leadRow.id ? { ...r, triage: triageKey } : r)) }
        : prev));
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
        color: '#74dfff',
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
          apiItem.step2Unlocked ??
            apiItem.step2Unlocks ??
            apiItem.step2Enriched ??
            apiItem.step2 ??
            0
        ) || 0;
        const accountConversions = Number(
          apiItem.accountConversions ??
            apiItem.registeredAccounts ??
            apiItem.convertedUsers ??
            apiItem.conversions ??
            0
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
      { key: 'step1', label: 'Step-1 Captured', value: String(ct.step1Captured), accent: '#bdd0e2' },
      { key: 'step2', label: 'Step-2 Enriched', value: String(ct.step2Enriched), accent: '#bdd0e2' },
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
        accent: '#8fa6be',
      },
    ];
  }, [cohortTelemetry]);

  const cronHealthPills = useMemo(
    () => normalizeCronHealthPills(cronHealth, loading && cronHealth === null),
    [cronHealth, loading]
  );

  const harvesterSourceRows = useMemo(
    () => normalizeHarvesterTelemetryRows(harvesterTelemetry),
    [harvesterTelemetry]
  );

  const normalizedB2bOpportunities = useMemo(() => {
    const raw = b2bOpportunities;
    const isSeriesEntry = (x) =>
      x?.kind === 'upcoming_series' ||
      x?.kind === 'series' ||
      x?.opportunityType === 'upcoming_series' ||
      x?.opportunityType === 'series';
    const venuesRaw = Array.isArray(raw)
      ? raw.filter((x) => !isSeriesEntry(x))
      : Array.isArray(raw?.venues)
        ? raw.venues
        : Array.isArray(raw?.unclaimedVenues)
          ? raw.unclaimedVenues
          : Array.isArray(raw?.pokerVenues)
            ? raw.pokerVenues
            : [];
    const seriesRaw = Array.isArray(raw)
      ? raw.filter((x) => isSeriesEntry(x))
      : Array.isArray(raw?.upcomingSeries)
        ? raw.upcomingSeries
        : Array.isArray(raw?.series)
          ? raw.series
          : Array.isArray(raw?.pokerSeries)
            ? raw.pokerSeries
            : [];

    const toFullClaimUrl = (item, slug, cityVal) => {
      const candidate = String(
        item.fullClaimUrl || item.claimUrl || item.claim_url || item.claimPath || ''
      ).trim();
      if (candidate.startsWith('http://') || candidate.startsWith('https://')) return candidate;
      if (candidate.startsWith('/')) return `https://smarter.poker${candidate}`;
      return slug
        ? `https://smarter.poker/start/poker-club?venue=${encodeURIComponent(slug)}${
            cityVal ? `&city=${encodeURIComponent(cityVal)}` : ''
          }`
        : `https://smarter.poker/start/poker-club?city=${encodeURIComponent(cityVal || '')}`;
    };

    const venueItems = venuesRaw.map((v, idx) => {
      const name = String(v.venueName || v.venue_name || v.name || v.title || `Poker Venue #${idx + 1}`);
      const slug = String(v.venue_slug || v.slug || '').trim();
      const cityState = [v.city, v.state].filter(Boolean).join(', ');
      const demandCount =
        Number(
          v.playerRequestCount ?? v.player_request_count ?? v.demandCount ?? v.demand_count ?? 0
        ) || 0;
      const claimUrl = toFullClaimUrl(v, slug, v.city);
      const b2bPitch =
        v.outreachPitch ||
        v.pitchCopy ||
        v.b2bPitch ||
        v.b2b_pitch ||
        v.pitch ||
        `Hi ${name} Team, local players in ${cityState || 'your market'} requested live waitlist & tournament clock coverage for your room on Smarter.Poker (${demandCount} local demand signals). Claim your pre-filled club profile at no cost here: ${claimUrl}`;
      return {
        key: `b2b-venue-${slug || v.id || idx}`,
        badge: 'Unclaimed Poker Venue',
        name,
        location: cityState || '-',
        signalLabel: `${demandCount} Player Demand Signals`,
        claimUrl,
        b2bPitch,
      };
    });

    const seriesItems = seriesRaw.map((s, idx) => {
      const name = String(s.seriesName || s.series_name || s.name || s.title || `Upcoming Series #${idx + 1}`);
      const venueLabel = String(s.venueName || s.venue_name || s.venue || '').trim();
      const slug = String(s.venue_slug || s.slug || '').trim();
      const cityState = [s.city, s.state].filter(Boolean).join(', ');
      const startDate = String(s.startDate || s.start_date || '').slice(0, 10);
      const claimUrl = toFullClaimUrl(s, slug, s.city);
      const b2bPitch =
        s.outreachPitch ||
        s.pitchCopy ||
        s.b2bPitch ||
        s.b2b_pitch ||
        s.pitch ||
        `Hi ${venueLabel || name} Tournament Team, we have ${name}${
          startDate ? ` (${startDate})` : ''
        } featured on Smarter.Poker. Activate live 4K Smart-TV blind clocks, mobile seat alerts, and series schedules at no cost: ${claimUrl}`;
      return {
        key: `b2b-series-${s.id || slug || idx}`,
        badge: 'Upcoming 30-90d Series',
        name: venueLabel ? `${name} (${venueLabel})` : name,
        location: cityState || '-',
        signalLabel: startDate ? `Starts ${startDate}` : 'Upcoming Window (30-90 Days)',
        claimUrl,
        b2bPitch,
      };
    });

    return [...venueItems, ...seriesItems];
  }, [b2bOpportunities]);

  const resolvedUnifiedPipeline = useMemo(() => {
    const raw = unifiedB2BPipeline && typeof unifiedB2BPipeline === 'object' ? unifiedB2BPipeline : {};
    const rawCounts = raw.counts && typeof raw.counts === 'object' ? raw.counts : {};
    const countOf = (explicitCount, val, fallback = 0) => {
      if (typeof explicitCount === 'number' && Number.isFinite(explicitCount)) return explicitCount;
      if (Array.isArray(val)) return val.length;
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (val && typeof val === 'object') {
        const n = Number(val.count ?? val.total ?? val.active ?? val.items?.length ?? 0);
        if (Number.isFinite(n)) return n;
      }
      return fallback;
    };
    const rfpFallbackRows = capturedLeads.filter(
      (r) =>
        Boolean(r?.vendor_rfp_requested) ||
        Boolean(r?.vendorRfpRequested) ||
        Boolean(r?.tool_config?.requestVendorRfp)
    );
    const commanderFallback = capturedLeads.filter((r) => r?.vertical === 'poker_clubs').length;
    const vendorFallback = capturedLeads.filter((r) => r?.vertical === 'casino_vendors').length;
    const homeFallback = capturedLeads.filter((r) => r?.vertical === 'home_games').length;
    const dealerFallback = capturedLeads.filter(
      (r) => r?.role_type === 'dealer_ambassador' || Boolean(r?.dealer_referral_code)
    ).length;

    const buckets = [
      {
        key: 'commander',
        label: 'Commander Leads',
        count: countOf(
          rawCounts.commanderLeads ?? rawCounts.commander_leads ?? rawCounts.commander,
          raw.commanderLeads ?? raw.commander_leads ?? raw.commander,
          commanderFallback
        ),
        accent: '#38bdf8',
      },
      {
        key: 'onboarding',
        label: 'Onboarding Leads',
        count: countOf(
          rawCounts.onboardingLeads ?? rawCounts.onboarding_leads ?? rawCounts.onboarding,
          raw.onboardingLeads ?? raw.onboarding_leads ?? raw.onboarding,
          orphanedVenues.length
        ),
        accent: '#bdd0e2',
      },
      {
        key: 'dealers',
        label: 'Dealer Marketplace',
        count: countOf(
          rawCounts.dealerMarketplace ?? rawCounts.dealer_marketplace ?? rawCounts.dealers,
          raw.dealerMarketplace ?? raw.dealer_marketplace ?? raw.dealers,
          dealerFallback
        ),
        accent: '#38bdf8',
      },
      {
        key: 'equipment',
        label: 'Equipment Rentals',
        count: countOf(
          rawCounts.equipmentRentals ?? rawCounts.equipment_rentals ?? rawCounts.casinoVendors ?? rawCounts.equipment,
          raw.equipmentRentals ?? raw.equipment_rentals ?? raw.casinoVendors,
          vendorFallback
        ),
        accent: '#bdd0e2',
      },
      {
        key: 'home_groups',
        label: 'Home Groups',
        count: countOf(
          rawCounts.homeGroups ?? rawCounts.home_groups ?? rawCounts.homeGames,
          raw.homeGroups ?? raw.home_groups ?? raw.homeGames,
          homeFallback
        ),
        accent: '#f8fafc',
      },
      {
        key: 'charity_rfps',
        label: 'Active Charity Vendor RFPs',
        count: countOf(
          rawCounts.activeVendorRfps ??
            rawCounts.vendorRfps ??
            rawCounts.charityVendorRfps ??
            rawCounts.activeCharityVendorRfps ??
            rawCounts.charity_vendor_rfps,
          raw.activeVendorRfps ??
            raw.vendorRfps ??
            raw.charityVendorRfps ??
            raw.activeCharityVendorRfps ??
            raw.charity_vendor_rfps,
          rfpFallbackRows.length
        ),
        accent: '#bdd0e2',
      },
    ];

    const rfpCandidate =
      raw.activeVendorRfps ??
      raw.vendorRfps ??
      raw.charityVendorRfps ??
      raw.activeCharityVendorRfps ??
      raw.charity_vendor_rfps;
    const rfpItemsRaw = Array.isArray(rfpCandidate) ? rfpCandidate : rfpFallbackRows;

    const activeRfps = rfpItemsRaw.slice(0, 8).map((item, idx) => ({
      id: item.id || `rfp-${idx}`,
      org:
        item.organizationName ||
        item.organization_name ||
        item.displayName ||
        item.display_name ||
        'Verified Nonprofit Gala',
      location: [item.city, item.state].filter(Boolean).join(', ') || 'US',
      tables:
        Number(
          item.tablesNeeded ??
            item.table_count ??
            item.tool_config?.rfpTablesCount ??
            item.toolConfig?.rfpTablesCount ??
            6
        ) || 6,
      matched: Boolean(item.vendor_rfp_matched_at || item.vendorRfpMatchedAt || item.matched),
    }));

    return { buckets, activeRfps };
  }, [unifiedB2BPipeline, capturedLeads, orphanedVenues.length]);

  const resolvedAttributionMatrix = useMemo(() => {
    const am = attributionMatrix && typeof attributionMatrix === 'object' ? attributionMatrix : {};
    const apiReels = normalizeAttributionBucketRows(am.reels, 'reel');
    const reels =
      apiReels.length > 0
        ? apiReels
        : resolvedReelVelocityRows.map((r) => ({
            key: r.reelId,
            keyword: r.keyword,
            label: `${r.reelId.toUpperCase()} - ${r.label}`,
            captures: r.captures,
            step2Unlocked: r.step2Unlocks,
            registeredAccounts: r.accountConversions,
            conversionRatePct: r.convRatePct,
          }));
    const utmCampaigns = normalizeAttributionBucketRows(
      am.utmCampaigns || am.utm_campaigns,
      'utm'
    );
    const partners = normalizeAttributionBucketRows(
      am.partners || am.partnerReferrals || am.creatorPartners,
      'partner'
    );
    return { reels, utmCampaigns, partners };
  }, [attributionMatrix, resolvedReelVelocityRows]);

  const resolvedCohortAttributionRows = useMemo(() => {
    const raw = cohortAttribution;
    const rawList = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.rows)
        ? raw.rows
        : Array.isArray(raw?.cohorts)
          ? raw.cohorts
          : Array.isArray(raw?.sources)
            ? raw.sources
            : raw && typeof raw === 'object'
              ? Object.entries(raw.bySource || raw.byVertical || raw)
                  .filter(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) && k !== 'totals')
                  .map(([k, v]) => ({ key: k, source: k, ...v }))
              : [];
    if (rawList.length > 0) {
      return rawList.map((item, idx) => ({
        key: String(item.key || item.source || item.vertical || item.cohort || `ca-${idx}`),
        label: String(item.label || item.source || item.vertical || item.cohort || `Cohort ${idx + 1}`),
        harvested: Number(item.harvested ?? item.discovered ?? item.found ?? item.socialFound ?? 0) || 0,
        outreached: Number(item.outreached ?? item.messaged ?? item.contacted ?? item.socialMessaged ?? 0) || 0,
        step1: Number(item.step1 ?? item.step1Captured ?? item.capturedStep1 ?? item.captures ?? 0) || 0,
        step2: Number(item.step2 ?? item.step2Enriched ?? item.step2Unlocked ?? item.capturedStep2 ?? 0) || 0,
        qrScans: Number(item.qrScans ?? item.tableScans ?? item.qr_scans ?? item.totalTableScans ?? 0) || 0,
        convertedPlayers: Number(
          item.convertedPlayers ?? item.convertedUsers ?? item.registeredAccounts ?? item.converted ?? 0
        ) || 0,
      }));
    }
    return verticalRows.map((v) => ({
      key: v.vertical,
      label: v.label,
      harvested: v.socialFound,
      outreached: v.socialMessaged,
      step1: v.funnelCaptures,
      step2: v.step2Enriched,
      qrScans: v.qrTableScans,
      convertedPlayers: v.convertedUsersCount,
    }));
  }, [cohortAttribution, verticalRows]);

  const resolvedAutoOutreach = useMemo(() => {
    const pipe =
      autoOutreachPipeline && typeof autoOutreachPipeline === 'object'
        ? autoOutreachPipeline
        : {};
    const legacy =
      autonomousPipeline && typeof autonomousPipeline === 'object' ? autonomousPipeline : {};
    const st = pipe.stats && typeof pipe.stats === 'object' ? pipe.stats : {};
    const rawItems = Array.isArray(pipe.items)
      ? pipe.items
      : Array.isArray(legacy.recentItems)
        ? legacy.recentItems
        : [];

    const venuesCrawledCount = Number(st.venuesCrawledCount ?? legacy.venuesCrawledCount ?? 0) || 0;
    const seriesCrawledCount = Number(st.seriesCrawledCount ?? 0) || 0;
    const venuesEmailsBackfilledCount =
      Number(st.venuesEmailsBackfilledCount ?? legacy.venuesWithEmailCount ?? 0) || 0;
    const totalUnclaimedVenuesWithWebsite = Number(st.totalUnclaimedVenuesWithWebsite ?? 0) || 0;
    const totalUnclaimedVenuesMissingWebsite =
      Number(st.totalUnclaimedVenuesMissingWebsite ?? 0) || 0;
    const queuedCount = Number(st.queuedCount ?? legacy.queuedCount ?? 0) || 0;
    const touch1SentCount = Number(st.touch1SentCount ?? legacy.touch1SentCount ?? 0) || 0;
    const touch2SentCount = Number(st.touch2SentCount ?? legacy.touch2SentCount ?? 0) || 0;
    const humanClickedRowsCount =
      Number(st.humanClickedRowsCount ?? legacy.clickedCount ?? 0) || 0;
    const totalHumanClicks =
      Number(st.totalHumanClicks ?? humanClickedRowsCount) || 0;
    const totalScannerPrefetches = Number(st.totalScannerPrefetches ?? 0) || 0;
    const demoLaunchedCount = Number(st.demoLaunchedCount ?? 0) || 0;
    const demoFollowupCount = Number(st.demoFollowupCount ?? 0) || 0;
    const customMirrorRequestedCount = Number(st.customMirrorRequestedCount ?? 0) || 0;
    const repliedCount = Number(st.repliedCount ?? legacy.repliedCount ?? 0) || 0;
    const bouncedCount = Number(st.bouncedCount ?? 0) || 0;
    const unsubscribedCount = Number(st.unsubscribedCount ?? 0) || 0;
    const fallbackRotatedCount = Number(st.fallbackRotatedCount ?? 0) || 0;
    const rawMulti =
      pipe.multiChannelRooms && typeof pipe.multiChannelRooms === 'object'
        ? pipe.multiChannelRooms
        : {};
    const multiChannelItems = Array.isArray(rawMulti.items) ? rawMulti.items : [];
    const multiChannelTotalCount =
      Number(rawMulti.totalCount ?? multiChannelItems.length) || multiChannelItems.length;

    const rawFunnel =
      pipe.cohortFunnel && typeof pipe.cohortFunnel === 'object' ? pipe.cohortFunnel : {};
    const cohortFunnel = {
      totalScrapedQueued:
        Number(rawFunnel.totalScrapedQueued ?? rawItems.length) || 0,
      mxVerifiedCount: Number(rawFunnel.mxVerifiedCount ?? 0) || 0,
      sentCount: Number(rawFunnel.sentCount ?? touch1SentCount) || 0,
      humanClickedCount:
        Number(rawFunnel.humanClickedCount ?? humanClickedRowsCount) || 0,
      demoLaunchedCount:
        Number(rawFunnel.demoLaunchedCount ?? demoLaunchedCount) || 0,
      customMirrorCount:
        Number(rawFunnel.customMirrorCount ?? customMirrorRequestedCount) || 0,
      trialProvisionedCount:
        Number(rawFunnel.trialProvisionedCount ?? st.trialProvisionedCount ?? 0) || 0,
      repliedCount: Number(rawFunnel.repliedCount ?? repliedCount) || 0,
      touch3SentCount:
        Number(rawFunnel.touch3SentCount ?? st.touch3SentCount ?? 0) || 0,
      conciergeAutoRepliedCount:
        Number(rawFunnel.conciergeAutoRepliedCount ?? st.conciergeAutoRepliedCount ?? 0) || 0,
    };

    const rawBandit = Array.isArray(pipe.subjectBanditStats) ? pipe.subjectBanditStats : [];
    const banditByVariant = new Map();
    for (const entry of rawBandit) {
      if (!entry || typeof entry !== 'object') continue;
      const vKey = String(entry.variant || '').trim().toLowerCase();
      if (vKey) banditByVariant.set(vKey, entry);
    }
    const subjectBanditStats = ['a', 'b', 'c'].map((vKey) => {
      const b = banditByVariant.get(vKey) || {};
      const sent = Number(b.sent ?? 0) || 0;
      const humanClicks = Number(b.humanClicks ?? 0) || 0;
      const demoLaunches = Number(b.demoLaunches ?? 0) || 0;
      const conversions = Number(b.conversions ?? 0) || 0;
      const rawPct = b.conversionRatePct;
      const conversionRatePct =
        rawPct !== undefined && rawPct !== null && Number.isFinite(Number(rawPct))
          ? Number(Number(rawPct).toFixed(1))
          : sent > 0
            ? Number(((conversions / sent) * 100).toFixed(1))
            : 0;
      return {
        variant: vKey,
        sent,
        humanClicks,
        demoLaunches,
        conversions,
        conversionRatePct,
      };
    });

    const rawCircuit =
      pipe.deliverabilityCircuit && typeof pipe.deliverabilityCircuit === 'object'
        ? pipe.deliverabilityCircuit
        : {};
    const sent7d = Number(rawCircuit.sent7d ?? 0) || 0;
    const bounced7d = Number(rawCircuit.bounced7d ?? 0) || 0;
    const bounceRatePct =
      rawCircuit.bounceRatePct !== undefined &&
      rawCircuit.bounceRatePct !== null &&
      Number.isFinite(Number(rawCircuit.bounceRatePct))
        ? Number(Number(rawCircuit.bounceRatePct).toFixed(2))
        : sent7d > 0
          ? Number(((bounced7d / sent7d) * 100).toFixed(2))
          : 0;
    const deliverabilityCircuit = {
      state: String(rawCircuit.state || 'healthy').trim().toLowerCase() || 'healthy',
      sent7d,
      bounced7d,
      bounceRatePct,
    };

    return {
      stats: {
        venuesCrawledCount,
        seriesCrawledCount,
        venuesEmailsBackfilledCount,
        totalUnclaimedVenuesWithWebsite,
        totalUnclaimedVenuesMissingWebsite,
        queuedCount,
        touch1SentCount,
        touch2SentCount,
        humanClickedRowsCount,
        totalHumanClicks,
        totalScannerPrefetches,
        demoLaunchedCount,
        demoFollowupCount,
        customMirrorRequestedCount,
        repliedCount,
        bouncedCount,
        unsubscribedCount,
        fallbackRotatedCount,
      },
      items: rawItems,
      multiChannelRooms: {
        totalCount: multiChannelTotalCount,
        items: multiChannelItems,
      },
      cohortFunnel,
      subjectBanditStats,
      deliverabilityCircuit,
    };
  }, [autoOutreachPipeline, autonomousPipeline]);

  const separatedTopKpis = useMemo(
    () =>
      normalizeTopSeparatedKpis(
        {
          inboundHumanCount: inboundHumanCountRaw,
          scrapedContactCount: scrapedContactCountRaw,
          mrrAttribution: mrrAttributionRaw,
          analytics,
          autoOutreachPipeline,
        },
        capturedLeads.length || analytics.totalFunnelCaptures,
        resolvedAutoOutreach.items.length
      ),
    [
      inboundHumanCountRaw,
      scrapedContactCountRaw,
      mrrAttributionRaw,
      analytics,
      autoOutreachPipeline,
      capturedLeads.length,
      resolvedAutoOutreach.items.length,
    ]
  );

  const normalizedOperatorRollups = useMemo(
    () => normalizeOperatorRollups(operatorRollupsRaw, resolvedAutoOutreach.items),
    [operatorRollupsRaw, resolvedAutoOutreach.items]
  );

  const normalizedNonEmailPlaybooks = useMemo(
    () =>
      normalizeNonEmailVenuePlaybooks(
        nonEmailVenuePlaybooksRaw,
        resolvedAutoOutreach.multiChannelRooms.items
      ),
    [nonEmailVenuePlaybooksRaw, resolvedAutoOutreach.multiChannelRooms.items]
  );

  const filteredNonEmailPlaybooks = useMemo(() => {
    if (playbookChannelFilter === 'all') return normalizedNonEmailPlaybooks;
    return normalizedNonEmailPlaybooks.filter((p) => p.channelLabel === playbookChannelFilter);
  }, [normalizedNonEmailPlaybooks, playbookChannelFilter]);

  const autoOutreachByLeadLookup = useMemo(() => {
    const byCapId = new Map();
    const byEmail = new Map();
    for (const qItem of resolvedAutoOutreach.items) {
      if (!qItem || typeof qItem !== 'object') continue;
      if (qItem.captured_lead_id && !byCapId.has(String(qItem.captured_lead_id))) {
        byCapId.set(String(qItem.captured_lead_id), qItem);
      }
      const em = String(qItem.prospect_email || '').trim().toLowerCase();
      if (em && !byEmail.has(em)) {
        byEmail.set(em, qItem);
      }
    }
    return { byCapId, byEmail };
  }, [resolvedAutoOutreach.items]);

  const phoneOnlyRoomsList = useMemo(() => {
    const explicit = Array.isArray(autoOutreachPipeline?.phoneOnlyRooms?.items)
      ? autoOutreachPipeline.phoneOnlyRooms.items
      : null;
    if (explicit) return explicit;
    return resolvedAutoOutreach.multiChannelRooms.items.filter((room) =>
      Boolean(String(room?.phone || '').trim())
    );
  }, [autoOutreachPipeline, resolvedAutoOutreach.multiChannelRooms.items]);

  const trappedFbFormVenuesList = useMemo(() => {
    const explicit = Array.isArray(autoOutreachPipeline?.trappedFbFormVenues?.items)
      ? autoOutreachPipeline.trappedFbFormVenues.items
      : null;
    if (explicit) return explicit;
    return resolvedAutoOutreach.multiChannelRooms.items.filter((room) =>
      Boolean(
        String(room?.contactFormUrl || '').trim() ||
          String(room?.facebookUrl || '').trim() ||
          String(room?.instagramUrl || '').trim()
      )
    );
  }, [autoOutreachPipeline, resolvedAutoOutreach.multiChannelRooms.items]);

  const filteredMultiChannelRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list =
      multiChannelModeFilter === 'phone_only_dialer'
        ? phoneOnlyRoomsList
        : multiChannelModeFilter === 'trapped_fb_form'
          ? trappedFbFormVenuesList
          : resolvedAutoOutreach.multiChannelRooms.items;
    if (!q) return list;
    return list.filter((room) => {
      const hay = [
        room.name,
        room.city,
        room.state,
        room.venueType,
        room.phone,
        room.website,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    multiChannelModeFilter,
    phoneOnlyRoomsList,
    trappedFbFormVenuesList,
    resolvedAutoOutreach.multiChannelRooms.items,
    searchQuery,
  ]);

  const highIntentClickedRows = useMemo(() => {
    return resolvedAutoOutreach.items.filter((r) => {
      if (!r || typeof r !== 'object') return false;
      if (vertical && r.vertical && r.vertical !== vertical) return false;
      return isHighIntentClickedAutoOutreachRow(r);
    });
  }, [resolvedAutoOutreach.items, vertical]);
  const highIntentClickedCount = highIntentClickedRows.length;

  const hotExploredLiveDemoRows = useMemo(() => {
    return resolvedAutoOutreach.items.filter((r) => {
      if (!r || typeof r !== 'object') return false;
      if (vertical && r.vertical && r.vertical !== vertical) return false;
      return isHotExploredDemoOutreachRow(r);
    });
  }, [resolvedAutoOutreach.items, vertical]);
  const hotExploredLiveDemoCount = hotExploredLiveDemoRows.length;

  const contactPacketReadyRows = useMemo(() => {
    return resolvedAutoOutreach.items.filter((r) => {
      if (!r || typeof r !== 'object') return false;
      if (vertical && r.vertical && r.vertical !== vertical) return false;
      return hasAutoOutreachContactPacketChannel(r);
    });
  }, [resolvedAutoOutreach.items, vertical]);
  const contactPacketReadyCount =
    contactPacketReadyRows.length + resolvedAutoOutreach.multiChannelRooms.items.length;

  const awaitingReviewRows = useMemo(
    () =>
      resolvedAutoOutreach.items.filter((r) => {
        if (!r || typeof r !== 'object') return false;
        if (vertical && r.vertical && r.vertical !== vertical) return false;
        return isRowAwaitingDraftReview(r);
      }),
    [isRowAwaitingDraftReview, resolvedAutoOutreach.items, vertical]
  );
  const handleApproveSelectedDraftBatch = async (selectedRows = []) => {
    if (draftBatchActionBusy) return;
    const rowsToProcess = Array.isArray(selectedRows) ? selectedRows : [];
    const byKind = { room: [], league: [], host: [] };
    const aggregatedRefused = [];
    const matchedIds = new Set();

    for (const r of rowsToProcess) {
      if (!r?.id) continue;
      matchedIds.add(r.id);
      const kind = resolveClientLetterKind(r);
      if (kind && byKind[kind]) {
        byKind[kind].push(r.id);
      } else {
        aggregatedRefused.push(r.organization_name || r.prospect_email || String(r.id));
      }
    }
    for (const rawId of selectedDraftIds) {
      if (rawId && !matchedIds.has(rawId)) {
        aggregatedRefused.push(String(rawId));
      }
    }

    const nonEmptyKinds = ['room', 'league', 'host'].filter((k) => byKind[k].length > 0);
    const eligibleIds = nonEmptyKinds.flatMap((k) => byKind[k]);
    if (eligibleIds.length === 0) {
      setFeedback({
        type: 'error',
        text: `Approved 0 Letter(s). Refused (${aggregatedRefused.length}): ${aggregatedRefused.join(', ') || 'No Eligible Letter Kind'}.`,
      });
      return;
    }

    setDraftBatchActionBusy('decide_letters');
    setFeedback(null);
    const currentDeepLink =
      typeof window !== 'undefined'
        ? `${window.location.pathname || '/admin/growth-leads'}${window.location.search || ''}`
        : '/admin/growth-leads';
    const aggregatedDone = [];
    try {
      const lettersByKind = {};
      for (const kind of nonEmptyKinds) {
        lettersByKind[kind] = CLIENT_OUTREACH_LETTERS[kind];
      }
      const { response: res, redirected } = await requestGrowthAdminApi(
        '/api/admin/growth-leads',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'decide_letters',
            decision: 'approve',
            ids: eligibleIds,
            ...(nonEmptyKinds.length === 1
              ? CLIENT_OUTREACH_LETTERS[nonEmptyKinds[0]]
              : {}),
            lettersByKind,
            words: draftBatchReviewNote.trim(),
          }),
        }
      );
      if (redirected || !res) return;
      const json = await res.json().catch(() => ({}));
      if (res.status === 403 && json?.requiresMfa) {
        setMfaRequired(true);
        setFeedback({
          type: 'error',
          text: json.error || 'Second-Factor Verification Required For Batch Draft Action.',
          actionHref: buildAdminMfaHref(Boolean(json.requiresEnrollment), currentDeepLink),
          actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
        });
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || `Batch Action Failed (HTTP ${res.status}).`,
        });
        return;
      }
      if (Array.isArray(json.done)) aggregatedDone.push(...json.done);
      if (Array.isArray(json.refused)) aggregatedRefused.push(...json.refused);

      setMfaRequired(false);
      setDraftBatchPreviewItems(null);
      setSelectedDraftIds([]);
      const refusedSuffix =
        aggregatedRefused.length > 0
          ? ` Refused (${aggregatedRefused.length}): ${aggregatedRefused.join(', ')}.`
          : '';
      setFeedback({
        type: aggregatedDone.length > 0 ? 'ok' : 'error',
        text: `Approved ${aggregatedDone.length} Letter(s) Via Owner Email Approvals.${refusedSuffix}`,
      });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Network Error Approving Outreach Draft Batch.',
      });
    } finally {
      setDraftBatchActionBusy('');
    }
  };

  const tierAPlusDraftRows = useMemo(
    () =>
      awaitingReviewRows.filter(
        (r) => isRowTierAPlusDirectDomain(r) && resolveClientLetterKind(r) !== null
      ),
    [awaitingReviewRows, isRowTierAPlusDirectDomain]
  );
  const activeInJaqkRows = useMemo(
    () =>
      resolvedAutoOutreach.items.filter((r) => {
        if (!r || typeof r !== 'object') return false;
        if (vertical && r.vertical && r.vertical !== vertical) return false;
        const surfaces = Array.isArray(r.demo_surfaces_explored) ? r.demo_surfaces_explored : [];
        return Boolean(r.demo_launched_at) || surfaces.length > 0;
      }),
    [resolvedAutoOutreach.items, vertical]
  );

  const filteredAutoOutreachItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = resolvedAutoOutreach.items.filter((row) => {
      if (!row || typeof row !== 'object') return false;
      if (vertical && row.vertical && row.vertical !== vertical) return false;
      const status = String(row.outreach_status || 'queued').toLowerCase();
      const touchCount = Number(row.touch_count || 0);
      const humanClicks =
        row.human_click_count !== undefined && row.human_click_count !== null
          ? Number(row.human_click_count) || 0
          : Number(row.click_count || 0);
      const surfaces = Array.isArray(row.demo_surfaces_explored)
        ? row.demo_surfaces_explored
        : [];
      const demoLaunched = Boolean(row.demo_launched_at) || surfaces.length > 0;

      if (
        autoOutreachStatusFilter === 'awaiting_review' &&
        !isRowAwaitingDraftReview(row)
      ) {
        return false;
      }
      if (
        autoOutreachStatusFilter === 'tier_a_plus' &&
        !(isRowAwaitingDraftReview(row) && isRowTierAPlusDirectDomain(row))
      ) {
        return false;
      }
      if (autoOutreachStatusFilter === 'active_in_jaqk' && !demoLaunched) {
        return false;
      }
      if (
        autoOutreachStatusFilter === 'explored_live_demo' &&
        !isHotExploredDemoOutreachRow(row)
      ) {
        return false;
      }
      if (
        autoOutreachStatusFilter === 'high_intent_clicked' &&
        !isHighIntentClickedAutoOutreachRow(row)
      ) {
        return false;
      }
      if (
        autoOutreachStatusFilter === 'contact_packet_ready' &&
        !hasAutoOutreachContactPacketChannel(row)
      ) {
        return false;
      }
      if (autoOutreachStatusFilter === 'queued' && status !== 'queued') return false;
      if (
        autoOutreachStatusFilter === 'touch1_sent' &&
        !(
          touchCount >= 1 ||
          Boolean(row.touch1_sent_at) ||
          status === 'touch1_sent' ||
          status === 'touch2_sent'
        )
      ) {
        return false;
      }
      if (
        autoOutreachStatusFilter === 'human_clicked' &&
        !(humanClicks > 0 || status === 'clicked')
      ) {
        return false;
      }
      if (autoOutreachStatusFilter === 'demo_launched' && !demoLaunched) return false;
      if (
        autoOutreachStatusFilter === 'converted' &&
        !(
          Boolean(row.trial_provisioned_at) ||
          Boolean(row.provisioned_venue_id) ||
          status === 'converted'
        )
      ) {
        return false;
      }
      if (
        autoOutreachStatusFilter === 'replied' &&
        !(Boolean(row.replied_at) || status === 'replied')
      ) {
        return false;
      }
      if (autoOutreachStatusFilter === 'bounced' && status !== 'bounced') return false;
      if (autoOutreachStatusFilter === 'unsubscribed' && status !== 'unsubscribed') return false;

      if (q) {
        const hay = [
          row.organization_name,
          row.prospect_name,
          row.prospect_email,
          row.city,
          row.state,
          row.vertical,
          row.source_type,
          row.recipient_domain,
          row.website_url,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Pin hot demo visitors (3+ Club JAQK screens explored) right at the top of the pipeline
    return matched
      .map((row, index) => ({
        row,
        index,
        isHotDemo: isHotExploredDemoOutreachRow(row),
        screenCount: Math.max(
          getExploredDemoModuleLabels(row).length,
          Array.isArray(row.demo_surfaces_explored)
            ? row.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim()).length
            : 0
        ),
      }))
      .sort((a, b) => {
        if (a.isHotDemo !== b.isHotDemo) return a.isHotDemo ? -1 : 1;
        if (a.isHotDemo && b.isHotDemo && b.screenCount !== a.screenCount) {
          return b.screenCount - a.screenCount;
        }
        return a.index - b.index;
      })
      .map((entry) => entry.row);
  }, [
    autoOutreachStatusFilter,
    isRowAwaitingDraftReview,
    isRowTierAPlusDirectDomain,
    resolvedAutoOutreach.items,
    searchQuery,
    vertical,
  ]);

  return (
    <div style={S.page}>

      <main style={S.container}>
        <header style={S.header}>
          <div>
            <div style={S.eyebrow}>Smarter.Poker Growth Acquisition Engine</div>
            <h1 style={S.h1}>Multi-Vertical Social Intent &amp; Inbound Growth CRM</h1>
            <p style={S.subline}>
              Auth Mode:{' '}
              <strong style={{ color: savedSecret || hasBearer ? '#bdd0e2' : '#38bdf8' }}>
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
              onClick={() => void handleExportSegmentedCrm('csv')}
              disabled={Boolean(exportingCrmFormat)}
              data-testid="export-crm-csv-btn"
              style={S.btnPrimary}
            >
              {exportingCrmFormat === 'csv' ? 'Exporting CSV...' : 'Export CSV'}
            </button>

            <button
              type="button"
              onClick={() => void handleExportSegmentedCrm('json')}
              disabled={Boolean(exportingCrmFormat)}
              data-testid="export-crm-json-btn"
              style={S.btnSecondary}
            >
              {exportingCrmFormat === 'json' ? 'Exporting JSON...' : 'Export JSON'}
            </button>

            <button
              type="button"
              onClick={handleExportMetaLookalikeSeed}
              disabled={exportingCsv}
              data-testid="export-meta-lookalike-seed-btn"
              style={S.btnEmerald}
            >
              {exportingCsv ? 'Exporting Seed...' : 'Export Lookalike Seed'}
            </button>

            <button
              type="button"
              onClick={handleExportCapturedCsv}
              disabled={exportingCapturedCsv}
              data-testid="export-captured-csv-btn"
              style={S.btnSecondary}
            >
              {exportingCapturedCsv ? 'Exporting Captured CSV...' : 'Export Captured Leads CSV'}
            </button>

            <button
              type="button"
              onClick={handleExportLookalikeCsv}
              disabled={exportingCsv}
              data-testid="export-lookalike-csv-btn"
              style={S.btnSecondary}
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
              onClick={() =>
                handleCopy('jaqk-toolbar', CLUB_JAQK_SAMPLE_LOGIN_PACK, 'Club JAQK 24/7 Sample Login Pack')
              }
              data-testid="copy-jaqk-login-pack-toolbar-btn"
              style={S.btnEmerald}
            >
              {copiedKey === 'jaqk-toolbar'
                ? 'Copied Club JAQK Sample Pack!'
                : 'Copy Club JAQK 24/7 Sample Login Pack'}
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
                    backgroundColor: ch.ready ? '#f4f8ff' : '#38bdf8',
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

        {/* PHASE 8: LIVE CRON & HARVESTER TELEMETRY BAR + 1-CLICK HARVESTER & PLAYBOOK TRIGGERS (#6 & #20) */}
        <section
          aria-label="Live Cron And Harvester Telemetry Bar"
          data-testid="cron-harvester-telemetry-bar"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <div>
              <span style={S.cohortEyebrow}>Live Cron &amp; Harvester Telemetry Command Bar</span>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                Per-Source Public Intent Yield Matrix, Zero-Yield Anomaly Detection &amp; Manual Trigger Controls
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#cbd5e1',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={cronDryRunPreview}
                  onChange={(e) => setCronDryRunPreview(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: '#f4f8ff', fontSize: 16 }}
                />
                <span>Dry-Run Preview</span>
              </label>

              <button
                type="button"
                disabled={Boolean(cronTriggerBusy)}
                onClick={() =>
                  void handleTriggerCronAction('trigger_hourly_harvester', 'Run Harvester Now')
                }
                data-testid="trigger-hourly-harvester-btn"
                style={S.btnPrimary}
              >
                {cronTriggerBusy === 'trigger_hourly_harvester'
                  ? 'Running Harvester...'
                  : 'Run Harvester Now'}
              </button>

              <button
                type="button"
                disabled={Boolean(cronTriggerBusy)}
                onClick={() =>
                  void handleTriggerCronAction(
                    'trigger_morning_playbook',
                    'Send Morning Playbook Now'
                  )
                }
                data-testid="trigger-morning-playbook-btn"
                style={S.btnEmerald}
              >
                {cronTriggerBusy === 'trigger_morning_playbook'
                  ? 'Sending Playbook...'
                  : 'Send Morning Playbook Now'}
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              paddingBottom: 12,
              marginBottom: 12,
              borderBottom: '1px solid #1e3a5f',
            }}
          >
            {cronHealthPills.map((job) => (
              <div
                key={job.key}
                data-testid={`cron-health-pill-${job.key}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  background: job.failed ? 'rgba(185, 28, 28, 0.16)' : '#06101e',
                  border: job.failed ? '1.5px solid #ef4444' : '1px solid #1e3a5f',
                  padding: '6px 10px',
                }}
              >
                <span
                  style={{
                    ...S.webhookDot,
                    backgroundColor: job.failed ? '#ef4444' : job.ready ? '#f4f8ff' : '#38bdf8',
                  }}
                />
                <span style={{ fontSize: 12, fontWeight: 800, color: '#f8fafc' }}>{job.label}</span>
                <span
                  style={
                    job.failed
                      ? {
                          background: 'rgba(239, 68, 68, 0.22)',
                          border: '1px solid #ef4444',
                          color: '#fecaca',
                          padding: '1px 7px',
                          fontSize: 11,
                          fontWeight: 800,
                        }
                      : job.ready
                        ? S.channelReadyPill
                        : S.channelStandbyPill
                  }
                >
                  {job.statusLabel}
                </span>
                {job.lastRunRelative ? (
                  <span
                    title={String(job.lastRunAt || '')}
                    style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}
                  >
                    {job.lastRunRelative}
                  </span>
                ) : null}
                {job.counterSummary ? (
                  <span style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8' }}>
                    {job.counterSummary}
                  </span>
                ) : null}
                {job.errorMessage ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: '#fca5a5',
                      maxWidth: 260,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={job.errorMessage}
                  >
                    {job.errorMessage}
                  </span>
                ) : null}
              </div>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
              gap: 10,
            }}
          >
            {harvesterSourceRows.map((src) => (
              <div
                key={src.key}
                style={{
                  background: '#06101e',
                  border: src.zeroYieldAnomaly ? '1.5px solid #ef4444' : '1px solid #1e3a5f',
                  padding: '10px 12px',
                  display: 'grid',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: '#cbd5e1' }}>{src.label}</span>
                  {src.zeroYieldAnomaly ? (
                    <span
                      data-testid={`zero-yield-anomaly-${src.key}`}
                      style={{
                        background: 'rgba(239, 68, 68, 0.2)',
                        border: '1px solid #ef4444',
                        color: '#fecaca',
                        padding: '1px 6px',
                        fontSize: 10.5,
                        fontWeight: 800,
                      }}
                    >
                      Zero-Yield Anomaly
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 19, fontWeight: 800, color: src.zeroYieldAnomaly ? '#fca5a5' : '#38bdf8' }}>
                  {`${src.yieldCount} Leads`}
                </div>
              </div>
            ))}
          </div>

          {cronTriggerResult ? (
            <div
              role="status"
              style={{
                marginTop: 12,
                background: '#06101e',
                border: '1px solid rgba(244, 248, 255, 0.45)',
                padding: '9px 12px',
                fontSize: 12.5,
                color: '#e0f2fe',
                fontWeight: 700,
              }}
            >
              {`${cronTriggerResult.actionLabel}${cronTriggerResult.dryRun ? ' [Dry-Run]' : ''}: ${cronTriggerResult.summary}`}
            </div>
          ) : null}
        </section>

        {/* PHASE 8: PINNED > 24H UNCONTACTED WHALE & DEMO SLA ESCALATION QUEUE (#19) */}
        {Array.isArray(slaEscalations) && slaEscalations.length > 0 ? (
          <section
            aria-label="Overdue Whale And Demo Follow-Up Queue"
            data-testid="sla-escalation-queue-card"
            style={{
              background: 'rgba(185, 28, 28, 0.14)',
              border: '2px solid #ef4444',
              padding: '16px 18px',
              marginBottom: 18,
              display: 'grid',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 900, color: '#fca5a5', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  SLA Escalation Alert · High-Intent Response Window
                </div>
                <h2 style={{ ...S.h2, margin: '2px 0 0', color: '#f8fafc' }}>
                  {`Overdue Whale & Demo Follow-Up Queue (Over 24 Hours) (${slaEscalations.length})`}
                </h2>
              </div>
              <span
                style={{
                  background: '#1d4ed8',
                  border: '1px solid #38bdf8',
                  color: '#f8fafc',
                  padding: '4px 10px',
                  fontSize: 11.5,
                  fontWeight: 800,
                }}
              >
                Immediate Founder Action Required
              </span>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {slaEscalations.map((esc, idx) => {
                const leadId = String(esc.id || esc.leadId || `sla-${idx}`);
                const hoursWaiting = Math.round(Number(esc.hoursWaiting ?? esc.hours_waiting ?? 24));
                const whaleVal = Number(esc.whale_score ?? esc.whaleScore ?? 85);
                const orgLabel =
                  esc.organization_name ||
                  esc.organizationName ||
                  esc.display_name ||
                  esc.displayName ||
                  (esc.author_handle ? `@${esc.author_handle}` : 'High-Intent Organizer');
                const contactLabel =
                  esc.email ||
                  esc.phone_e164 ||
                  esc.phone ||
                  esc.contact ||
                  (esc.table_code ? `Table ${esc.table_code}` : 'Captured Lead');

                return (
                  <div
                    key={leadId}
                    style={{
                      background: '#06101e',
                      border: '1px solid rgba(239, 68, 68, 0.5)',
                      padding: '10px 14px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          background: 'rgba(239, 68, 68, 0.22)',
                          border: '1px solid #ef4444',
                          color: '#fecaca',
                          padding: '2px 8px',
                          fontSize: 11.5,
                          fontWeight: 900,
                        }}
                      >
                        {`${hoursWaiting}h Waiting`}
                      </span>
                      <span style={S.channelReadyPill}>{`Whale ${whaleVal}/100`}</span>
                      <strong style={{ color: '#f8fafc', fontSize: 13.5 }}>{orgLabel}</strong>
                      <span style={{ color: '#38bdf8', fontSize: 12.5, fontWeight: 700 }}>{contactLabel}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleJumpToSlaLead(esc)}
                      style={S.btnPrimary}
                    >
                      Jump &amp; Open Follow-Up Composer
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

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
                    <div style={{ fontWeight: 800, color: '#f4f8ff', marginBottom: 6 }}>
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
                    <td style={{ ...S.td, fontWeight: 900, color: '#f4f8ff' }}>
                      {row.accountConversions}
                    </td>
                    <td style={S.td}>{`${row.convRatePct}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* PHASE 8: REEL (REEL_01..REEL_08), UTM & PARTNER ACCOUNT-CONVERSION MATRIX (#16) */}
        <section
          aria-label="Reel, UTM And Partner Account-Conversion Matrix"
          data-testid="attribution-conversion-matrix"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>
              {'Reel (REEL_01 To REEL_08), UTM & Partner Account-Conversion Matrix'}
            </span>
            <span style={S.cohortSubHint}>
              Closed-Loop Captures -&gt; Step 2 Unlocked -&gt; Registered Accounts -&gt; Conversion Rate %
            </span>
          </div>

          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Attribution Channel / Slot</th>
                  <th style={S.th}>Captures</th>
                  <th style={S.th}>Step 2 Unlocked</th>
                  <th style={S.th}>Registered Accounts</th>
                  <th style={S.th}>Conversion Rate %</th>
                </tr>
              </thead>
              <tbody>
                {resolvedAttributionMatrix.reels.map((row) => (
                  <tr key={`mat-reel-${row.key}`}>
                    <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>
                      <span style={{ color: '#38bdf8', marginRight: 8 }}>[Reel]</span>
                      {row.label}
                      {row.keyword ? (
                        <span
                          style={{
                            marginLeft: 8,
                            display: 'inline-block',
                            padding: '1px 7px',
                            background: '#1d4ed8',
                            border: '1px solid #38bdf8',
                            color: '#f8fafc',
                            fontSize: 11,
                            fontWeight: 900,
                          }}
                        >
                          {row.keyword}
                        </span>
                      ) : null}
                    </td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>{row.captures}</td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#38bdf8' }}>{row.step2Unlocked}</td>
                    <td style={{ ...S.td, fontWeight: 900, color: '#f4f8ff' }}>{row.registeredAccounts}</td>
                    <td style={S.td}>{`${row.conversionRatePct}%`}</td>
                  </tr>
                ))}

                {resolvedAttributionMatrix.utmCampaigns.map((row) => (
                  <tr key={`mat-utm-${row.key}`}>
                    <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>
                      <span style={{ color: '#f4f8ff', marginRight: 8 }}>[UTM]</span>
                      {row.label}
                    </td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>{row.captures}</td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#38bdf8' }}>{row.step2Unlocked}</td>
                    <td style={{ ...S.td, fontWeight: 900, color: '#f4f8ff' }}>{row.registeredAccounts}</td>
                    <td style={S.td}>{`${row.conversionRatePct}%`}</td>
                  </tr>
                ))}

                {resolvedAttributionMatrix.partners.map((row) => (
                  <tr key={`mat-partner-${row.key}`}>
                    <td style={{ ...S.td, fontWeight: 700, color: '#f8fafc' }}>
                      <span style={{ color: '#38bdf8', marginRight: 8 }}>[Partner]</span>
                      {row.label}
                    </td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>{row.captures}</td>
                    <td style={{ ...S.td, fontWeight: 800, color: '#38bdf8' }}>{row.step2Unlocked}</td>
                    <td style={{ ...S.td, fontWeight: 900, color: '#f4f8ff' }}>{row.registeredAccounts}</td>
                    <td style={S.td}>{`${row.conversionRatePct}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* PHASE 12: 100% AUTONOMOUS WEBSITE SCRAPER & ZERO-TOUCH AUTO-OUTREACH ENGINE */}
        <section
          aria-label="Autonomous Lead Scraper And Zero-Touch Outreach Pipeline"
          data-testid="autonomous-scraper-outreach-panel"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>
              Autonomous Website Scraper &amp; Zero-Touch Outreach Engine
            </span>
            <span style={S.cohortSubHint}>
              Hourly Website Crawler, Contact Email Extractor, 1-Click Club JAQK Sample Outreach &amp; Auto-Lead Creation
            </span>
          </div>
          <div style={S.cohortGrid}>
            <div style={S.cohortCell}>
              <div style={S.cohortLabel}>Venues Crawled</div>
              <div style={{ ...S.cohortValue, color: '#38bdf8' }}>
                {String(autonomousPipeline?.venuesCrawledCount ?? 0)}
              </div>
            </div>
            <div style={S.cohortCell}>
              <div style={S.cohortLabel}>Venue Emails Extracted</div>
              <div style={{ ...S.cohortValue, color: '#38bdf8' }}>
                {String(autonomousPipeline?.venuesWithEmailCount ?? 0)}
              </div>
            </div>
            <div style={S.cohortCell}>
              <div style={S.cohortLabel}>Queued For Send</div>
              <div style={{ ...S.cohortValue, color: '#f8fafc' }}>
                {String(autonomousPipeline?.queuedCount ?? 0)}
              </div>
            </div>
            <div style={S.cohortCell}>
              <div style={S.cohortLabel}>Touch 1 Auto-Emailed</div>
              <div style={{ ...S.cohortValue, color: '#f4f8ff' }}>
                {String(autonomousPipeline?.touch1SentCount ?? 0)}
              </div>
            </div>
            <div style={S.cohortCell}>
              <div style={S.cohortLabel}>Clicked Live Sample</div>
              <div style={{ ...S.cohortValue, color: '#f4f8ff' }}>
                {String(autonomousPipeline?.clickedCount ?? 0)}
              </div>
            </div>
            <div style={S.cohortCell}>
              <div style={S.cohortLabel}>Replied Directly</div>
              <div style={{ ...S.cohortValue, color: '#f4f8ff' }}>
                {String(autonomousPipeline?.repliedCount ?? 0)}
              </div>
            </div>
          </div>
          {Array.isArray(autonomousPipeline?.recentItems) && autonomousPipeline.recentItems.length > 0 ? (
            <div style={{ ...S.tableWrap, marginTop: 12 }}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Organization / Venue</th>
                    <th style={S.th}>Vertical</th>
                    <th style={S.th}>Scraped Email</th>
                    <th style={S.th}>Location</th>
                    <th style={S.th}>Auto-Outreach Status</th>
                  </tr>
                </thead>
                <tbody>
                  {autonomousPipeline.recentItems.slice(0, 12).map((row) => (
                    <tr key={`auto-q-${row.id}`}>
                      <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>
                        {row.organization_name || 'Poker Organizer'}
                      </td>
                      <td style={S.td}>{row.vertical}</td>
                      <td style={{ ...S.td, color: '#38bdf8' }}>{row.prospect_email}</td>
                      <td style={S.td}>{[row.city, row.state].filter(Boolean).join(', ') || 'US'}</td>
                      <td style={{ ...S.td, fontWeight: 800, color: '#f4f8ff' }}>
                        {String(row.outreach_status || 'queued').toUpperCase()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>

        {/* PHASE 9 (#13): UNIFIED FIRST-PARTY B2B & MARKETPLACE PIPELINE */}
        <section
          aria-label="Unified First-Party B2B And Marketplace Pipeline"
          data-testid="unified-b2b-marketplace-pipeline"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>
              Unified First-Party B2B &amp; Marketplace Pipeline
            </span>
            <span style={S.cohortSubHint}>
              Commander, Venue Onboarding, Certified Dealers, Equipment Rentals, Home Groups &amp; Charity Vendor RFPs
            </span>
          </div>
          <div style={S.cohortGrid}>
            {resolvedUnifiedPipeline.buckets.map((b) => (
              <div key={b.key} style={S.cohortCell}>
                <div style={S.cohortLabel}>{b.label}</div>
                <div style={{ ...S.cohortValue, color: b.accent }}>{String(b.count)}</div>
              </div>
            ))}
          </div>
          {resolvedUnifiedPipeline.activeRfps.length > 0 ? (
            <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#f4f8ff', textTransform: 'uppercase' }}>
                Active Charity Gala Table &amp; Dealer RFPs
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 8 }}>
                {resolvedUnifiedPipeline.activeRfps.map((rfp) => (
                  <div
                    key={rfp.id}
                    style={{
                      background: '#06101e',
                      border: '1px solid rgba(244, 248, 255, 0.38)',
                      padding: '8px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, color: '#f8fafc' }}>{rfp.org}</div>
                      <div style={{ color: '#94a3b8' }}>{`${rfp.location} · ${rfp.tables} Tables`}</div>
                    </div>
                    <span style={rfp.matched ? S.channelReadyPill : S.channelStandbyPill}>
                      {rfp.matched ? 'Vendor Matched' : 'Matching'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        {/* PHASE 8: FIRST-PARTY B2B VENUE & UPCOMING SERIES OPPORTUNITIES (#9) */}
        {normalizedB2bOpportunities.length > 0 ? (
          <section
            aria-label="First-Party B2B Venue And Upcoming Series Opportunities"
            data-testid="b2b-opportunities-panel"
            style={S.cohortStrip}
          >
            <div style={S.cohortHeaderRow}>
              <span style={S.cohortEyebrow}>
                First-Party B2B Venue &amp; Upcoming 30-90 Day Series Opportunities
              </span>
              <span style={S.cohortSubHint}>
                Unclaimed Poker Venues With Player Demand &amp; Upcoming Series Outreach Targets
              </span>
            </div>
            <div style={S.tableWrap}>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Opportunity Type</th>
                    <th style={S.th}>Venue / Series</th>
                    <th style={S.th}>City / State</th>
                    <th style={S.th}>Demand / Window</th>
                    <th style={S.th}>1-Tap B2B Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {normalizedB2bOpportunities.map((opp) => (
                    <tr key={opp.key}>
                      <td style={S.td}>
                        <span style={S.verticalBadge}>{opp.badge}</span>
                      </td>
                      <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>{opp.name}</td>
                      <td style={S.td}>{opp.location}</td>
                      <td style={{ ...S.td, fontWeight: 700, color: '#38bdf8' }}>{opp.signalLabel}</td>
                      <td style={S.td}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                `${opp.key}-claim`,
                                opp.claimUrl,
                                'Pre-Filled Club Claim Link'
                              )
                            }
                            style={S.btnActionPrimary}
                          >
                            {copiedKey === `${opp.key}-claim`
                              ? 'Copied Claim Link'
                              : 'Copy Pre-Filled Club Claim Link'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(`${opp.key}-pitch`, opp.b2bPitch, 'B2B Outreach Pitch')
                            }
                            style={S.btnAction}
                          >
                            {copiedKey === `${opp.key}-pitch` ? 'Copied B2B Pitch' : 'Copy B2B Pitch'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* Real-Time Cohort & Viral K-Factor Telemetry Strip */}
        <section
          aria-label="Closed-Loop Cohort And Source Attribution Matrix"
          data-testid="closed-loop-cohort-attribution-matrix"
          style={S.cohortStrip}
        >
          <div style={S.cohortHeaderRow}>
            <span style={S.cohortEyebrow}>
              Closed-Loop Cohort &amp; Source Attribution Matrix
            </span>
            <span style={S.cohortSubHint}>
              Harvested -&gt; Outreached -&gt; Step 1 -&gt; Step 2 -&gt; QR Scans -&gt; Converted Players
            </span>
          </div>
          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Cohort / Acquisition Source</th>
                  <th style={S.th}>Harvested</th>
                  <th style={S.th}>Outreached</th>
                  <th style={S.th}>Step 1</th>
                  <th style={S.th}>Step 2</th>
                  <th style={S.th}>QR Scans</th>
                  <th style={S.th}>Converted Players</th>
                </tr>
              </thead>
              <tbody>
                {resolvedCohortAttributionRows.map((row) => (
                  <tr key={row.key}>
                    <td style={{ ...S.td, fontWeight: 800, color: '#f8fafc' }}>{row.label}</td>
                    <td style={S.td}>{row.harvested}</td>
                    <td style={{ ...S.td, color: '#38bdf8' }}>{row.outreached}</td>
                    <td style={{ ...S.td, color: '#5cc8fb', fontWeight: 700 }}>{row.step1}</td>
                    <td style={{ ...S.td, color: '#5cc8fb' }}>{row.step2}</td>
                    <td style={{ ...S.td, color: '#38bdf8', fontWeight: 700 }}>{row.qrScans}</td>
                    <td style={{ ...S.td, color: '#f4f8ff', fontWeight: 800 }}>{row.convertedPlayers}</td>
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

        {mfaRequired && !feedback?.actionHref ? (
          <div role="alert" data-testid="admin-mfa-required-banner" style={S.errorBanner}>
            <span>Second-Factor Verification Required For Admin Write Operations.</span>
            <a href={buildAdminMfaHref(false)} style={S.btnPrimaryLink}>
              Verify 2FA
            </a>
          </div>
        ) : null}

        {feedback ? (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            data-testid={mfaRequired && feedback.actionHref ? 'admin-mfa-required-banner' : undefined}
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
                    <div style={{ fontWeight: 700, color: '#5cc8fb', marginBottom: 6 }}>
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

        {/* Top Analytics Scorecard Bar - Separated Inbound Funnel vs Scraped Contacts vs Attributed MRR */}
        <section aria-label="Growth Analytics Scorecard" style={S.scorecardGrid}>
          <div data-testid="kpi-inbound-funnel-leads" style={S.scoreCard}>
            <div style={S.scoreLabel}>Inbound Funnel Leads</div>
            <div style={{ ...S.scoreValue, color: '#5cc8fb' }}>
              {separatedTopKpis.inboundHumanCount}
            </div>
            <div style={S.scoreHint}>
              {`Human Start & Tool Captures · ${analytics.qrViralCaptures} QR Scans`}
            </div>
          </div>
          <div data-testid="kpi-scraped-venue-contacts" style={S.scoreCard}>
            <div style={S.scoreLabel}>Scraped Venue Contacts</div>
            <div style={{ ...S.scoreValue, color: '#38bdf8' }}>
              {separatedTopKpis.scrapedContactCount}
            </div>
            <div style={S.scoreHint}>
              {`DOM-Verified Venue Inboxes · ${analytics.totalSocialLeads} Social Posts`}
            </div>
          </div>
          <div data-testid="kpi-attributed-mrr" style={S.scoreCard}>
            <div style={S.scoreLabel}>Attributed Active Trials &amp; Paid MRR</div>
            <div style={{ ...S.scoreValue, color: '#f4f8ff' }}>
              {separatedTopKpis.attributedMrrFormatted}
            </div>
            <div style={S.scoreHint}>
              {`${separatedTopKpis.activeTrialsCount} Active Trials · ${separatedTopKpis.paidRoomsCount} Paid Subscriptions`}
            </div>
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

        {/* VIEW 1B: Phase 13 Autonomous Outreach Pipeline Tab & Controls */}
        {activeView === 'auto_outreach' ? (
          <section
            aria-label="Autonomous Outreach Pipeline"
            data-testid="auto-outreach-pipeline-view"
            style={{ display: 'grid', gap: 16 }}
          >
            {/* Top 6-Card Live Machine Scorecard */}
            <div
              data-testid="auto-outreach-scorecard"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 12,
              }}
            >
              <div style={S.scoreCard}>
                <div style={S.scoreLabel}>Venues &amp; Series Crawled</div>
                <div style={{ ...S.scoreValue, color: '#38bdf8' }}>
                  {resolvedAutoOutreach.stats.venuesCrawledCount +
                    resolvedAutoOutreach.stats.seriesCrawledCount}
                </div>
                <div style={S.scoreHint}>
                  {`${resolvedAutoOutreach.stats.venuesCrawledCount} Venues · ${resolvedAutoOutreach.stats.seriesCrawledCount} Series · ${resolvedAutoOutreach.stats.venuesEmailsBackfilledCount} Backfilled`}
                </div>
              </div>

              <div style={S.scoreCard}>
                <div style={S.scoreLabel}>Missing Websites Remaining</div>
                <div style={S.scoreValue}>
                  {resolvedAutoOutreach.stats.totalUnclaimedVenuesMissingWebsite}
                </div>
                <div style={S.scoreHint}>
                  {`${resolvedAutoOutreach.stats.totalUnclaimedVenuesWithWebsite} Unclaimed Venues With Website`}
                </div>
              </div>

              <div style={S.scoreCard}>
                <div style={S.scoreLabel}>Auto-Contacted Prospects</div>
                <div style={{ ...S.scoreValue, color: '#5cc8fb' }}>
                  {resolvedAutoOutreach.stats.touch1SentCount}
                </div>
                <div style={S.scoreHint}>
                  {`${resolvedAutoOutreach.stats.queuedCount} Queued · ${resolvedAutoOutreach.stats.touch2SentCount} Touch 2 Sent`}
                </div>
              </div>

              <div style={S.scoreCard}>
                <div style={S.scoreLabel}>Verified Human Clicks</div>
                <div style={{ ...S.scoreValue, color: '#f4f8ff' }}>
                  {resolvedAutoOutreach.stats.totalHumanClicks}
                </div>
                <div style={S.scoreHint}>
                  {`${resolvedAutoOutreach.stats.humanClickedRowsCount} Prospects · ${resolvedAutoOutreach.stats.totalScannerPrefetches} Mail-Firewall Pre-Fetches Filtered`}
                </div>
              </div>

              <div style={S.scoreCard}>
                <div style={S.scoreLabel}>Club JAQK Demo Sessions</div>
                <div style={{ ...S.scoreValue, color: '#00d4ff' }}>
                  {resolvedAutoOutreach.stats.demoLaunchedCount}
                </div>
                <div style={S.scoreHint}>
                  {`${resolvedAutoOutreach.stats.demoFollowupCount} Post-Demo Follow-Ups · ${resolvedAutoOutreach.stats.customMirrorRequestedCount} Custom Mirrors`}
                </div>
              </div>

              <div style={S.scoreCard}>
                <div style={S.scoreLabel}>Replies &amp; Fallback Rotations</div>
                <div style={{ ...S.scoreValue, color: '#5cc8fb' }}>
                  {resolvedAutoOutreach.stats.repliedCount}
                </div>
                <div style={S.scoreHint}>
                  {`${resolvedAutoOutreach.stats.fallbackRotatedCount} Fallback Rotations · ${resolvedAutoOutreach.stats.bouncedCount} Bounced`}
                </div>
              </div>
            </div>

            {/* Phase 15 Closed-Loop Cohort Funnel, Subject Bandit & Deliverability Circuit */}
            <div
              data-testid="auto-outreach-cohort-funnel"
              style={{ ...S.panel, display: 'grid', gap: 16 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <h2 style={{ ...S.h2, margin: 0 }}>
                    Closed-Loop Autonomous Cohort Funnel, Subject Bandit &amp; Deliverability Circuit
                  </h2>
                  <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 3 }}>
                    End-To-End Scrape -&gt; MX Verification -&gt; Human Click -&gt; JAQK Sample -&gt; Self-Serve Trial Provisioning Telemetry
                  </div>
                </div>

                {(() => {
                  const circuitPill = formatDeliverabilityCircuitPill(
                    resolvedAutoOutreach.deliverabilityCircuit
                  );
                  return (
                    <div
                      data-testid="auto-outreach-deliverability-circuit"
                      style={{
                        display: 'inline-flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        background: '#06101e',
                        border: `1px solid ${circuitPill.border}`,
                      }}
                    >
                      <span
                        data-testid="deliverability-circuit-status-pill"
                        style={{
                          fontSize: 12,
                          fontWeight: 900,
                          color: circuitPill.color,
                        }}
                      >
                        {`Deliverability Circuit: ${circuitPill.label}`}
                      </span>
                      <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700 }}>
                        {`7d Sent: ${resolvedAutoOutreach.deliverabilityCircuit.sent7d} · 7d Bounced: ${resolvedAutoOutreach.deliverabilityCircuit.bounced7d} (${resolvedAutoOutreach.deliverabilityCircuit.bounceRatePct}%)`}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                  gap: 8,
                }}
              >
                {[
                  ['Scraped & Queued', resolvedAutoOutreach.cohortFunnel.totalScrapedQueued, '#f8fafc'],
                  ['MX Verified', resolvedAutoOutreach.cohortFunnel.mxVerifiedCount, '#38bdf8'],
                  ['Outreach Sent', resolvedAutoOutreach.cohortFunnel.sentCount, '#38bdf8'],
                  ['Human Clicked', resolvedAutoOutreach.cohortFunnel.humanClickedCount, '#8fa6be'],
                  ['Demo Launched', resolvedAutoOutreach.cohortFunnel.demoLaunchedCount, '#0ea5e9'],
                  ['Custom Mirror', resolvedAutoOutreach.cohortFunnel.customMirrorCount, '#38bdf8'],
                  ['Trial Provisioned', resolvedAutoOutreach.cohortFunnel.trialProvisionedCount, '#74dfff'],
                  ['Direct Replied', resolvedAutoOutreach.cohortFunnel.repliedCount, '#74dfff'],
                  ['Touch 3 Sent', resolvedAutoOutreach.cohortFunnel.touch3SentCount, '#cbd5e1'],
                  ['Concierge Auto-Replied', resolvedAutoOutreach.cohortFunnel.conciergeAutoRepliedCount, '#8fa6be'],
                ].map(([stageLabel, stageValue, stageColor]) => (
                  <div
                    key={stageLabel}
                    style={{
                      background: '#06101e',
                      border: '1px solid #1e3a5f',
                      padding: '10px 12px',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8' }}>
                      {stageLabel}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: stageColor, marginTop: 4 }}>
                      {stageValue}
                    </div>
                  </div>
                ))}
              </div>

              <div
                data-testid="auto-outreach-subject-bandit"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                  gap: 10,
                }}
              >
                {resolvedAutoOutreach.subjectBanditStats.map((b) => (
                  <div
                    key={`subject-bandit-${b.variant}`}
                    data-testid={`subject-bandit-variant-${b.variant}`}
                    style={{
                      background: '#060d1a',
                      border: '1px solid rgba(56, 189, 248, 0.32)',
                      padding: '12px 14px',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <strong style={{ fontSize: 13, color: '#38bdf8' }}>
                        {`Subject Bandit Variant ${String(b.variant || '').toUpperCase()}`}
                      </strong>
                      <span style={S.channelReadyPill}>
                        {`${b.conversionRatePct}% Conv`}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 700 }}>
                      {`Sent: ${b.sent} · Clicks: ${b.humanClicks} · Demos: ${b.demoLaunches} · Conversions: ${b.conversions}`}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Phase 24 Bulk Draft Review & 1-Tap Approve Verified A+ Batch Control Bar */}
            <div
              data-testid="bulk-draft-review-bar"
              style={{
                background: '#0B1220',
                border: '1.5px solid #00D4FF',
                padding: 16,
                display: 'grid',
                gap: 12,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <h2 style={{ ...S.h2, margin: 0, color: '#F8FAFC' }}>
                    Bulk Draft Review &amp; 1-Tap Approve Verified A+ Batch
                  </h2>
                  <div style={{ fontSize: 12.5, color: '#94A3B8', marginTop: 3 }}>
                    Exact-Wording Fingerprint Verification: Every Approved Draft Locks Recipient, Touch Step &amp; Text SHA-256 Before Send
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    data-testid="filter-awaiting-review-pill"
                    aria-pressed={autoOutreachStatusFilter === 'awaiting_review'}
                    onClick={() =>
                      setAutoOutreachStatusFilter((prev) =>
                        prev === 'awaiting_review' ? 'all' : 'awaiting_review'
                      )
                    }
                    style={{
                      background:
                        autoOutreachStatusFilter === 'awaiting_review' ? '#00D4FF' : '#131E32',
                      color:
                        autoOutreachStatusFilter === 'awaiting_review' ? '#0B1220' : '#E2E8F0',
                      border: '1px solid #00D4FF',
                      padding: '6px 12px',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {`Awaiting Review (${awaitingReviewRows.length})`}
                  </button>

                  <button
                    type="button"
                    data-testid="filter-tier-a-plus-pill"
                    aria-pressed={autoOutreachStatusFilter === 'tier_a_plus'}
                    onClick={() =>
                      setAutoOutreachStatusFilter((prev) =>
                        prev === 'tier_a_plus' ? 'all' : 'tier_a_plus'
                      )
                    }
                    style={{
                      background:
                        autoOutreachStatusFilter === 'tier_a_plus' ? '#00D4FF' : '#131E32',
                      color: autoOutreachStatusFilter === 'tier_a_plus' ? '#0B1220' : '#E2E8F0',
                      border: '1px solid #38BDF8',
                      padding: '6px 12px',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {`Tier A+ Direct Domain (${tierAPlusDraftRows.length})`}
                  </button>

                  <button
                    type="button"
                    data-testid="filter-active-in-jaqk-pill"
                    aria-pressed={autoOutreachStatusFilter === 'active_in_jaqk'}
                    onClick={() =>
                      setAutoOutreachStatusFilter((prev) =>
                        prev === 'active_in_jaqk' ? 'all' : 'active_in_jaqk'
                      )
                    }
                    style={{
                      background:
                        autoOutreachStatusFilter === 'active_in_jaqk' ? '#00D4FF' : '#131E32',
                      color:
                        autoOutreachStatusFilter === 'active_in_jaqk' ? '#0B1220' : '#E2E8F0',
                      border: '1px solid #38BDF8',
                      padding: '6px 12px',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {`Active In Club JAQK (${activeInJaqkRows.length})`}
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  data-testid="select-all-tier-a-plus-btn"
                  onClick={() =>
                    setSelectedDraftIds(tierAPlusDraftRows.map((r) => r.id).filter(Boolean).slice(0, 100))
                  }
                  style={{
                    background: '#131E32',
                    color: '#00D4FF',
                    border: '1px solid #00D4FF',
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {`Select All Tier A+ Drafts (${tierAPlusDraftRows.length})`}
                </button>

                <button
                  type="button"
                  data-testid="preview-exact-wording-btn"
                  disabled={Boolean(draftBatchActionBusy) || selectedDraftIds.length === 0}
                  onClick={() =>
                    void handleBatchDraftAction('preview_outreach_draft_batch', {
                      ids: selectedDraftIds,
                    })
                  }
                  style={{
                    background: '#131E32',
                    color: '#F8FAFC',
                    border: '1px solid #38BDF8',
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: selectedDraftIds.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: selectedDraftIds.length === 0 ? 0.55 : 1,
                  }}
                >
                  {draftBatchActionBusy === 'preview_outreach_draft_batch'
                    ? 'Rendering Preview...'
                    : `Preview Exact Wording (${selectedDraftIds.length})`}
                </button>

                <input
                  type="text"
                  aria-label="Batch Approval Review Note"
                  data-testid="batch-review-note-input"
                  value={draftBatchReviewNote}
                  onChange={(e) => setDraftBatchReviewNote(e.target.value)}
                  placeholder="Approval review note..."
                  style={{
                    background: '#131E32',
                    color: '#F8FAFC',
                    border: '1px solid #334155',
                    padding: '8px 10px',
                    fontSize: 12.5,
                    minWidth: 230,
                  }}
                />

                <button
                  type="button"
                  data-testid="approve-selected-batch-btn"
                  disabled={
                    Boolean(draftBatchActionBusy) ||
                    selectedDraftIds.length === 0 ||
                    !draftBatchReviewNote.trim()
                  }
                  onClick={() => {
                    const selectedRows = (resolvedAutoOutreach.items || []).filter((r) =>
                      selectedDraftIds.includes(r.id)
                    );
                    void handleApproveSelectedDraftBatch(selectedRows);
                  }}
                  style={{
                    background: '#00D4FF',
                    color: '#0B1220',
                    border: '1px solid #00D4FF',
                    padding: '8px 16px',
                    fontSize: 12.5,
                    fontWeight: 900,
                    cursor: selectedDraftIds.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: selectedDraftIds.length === 0 ? 0.55 : 1,
                  }}
                >
                  {draftBatchActionBusy === 'decide_letters'
                    ? 'Approving Batch...'
                    : `Approve Selected Batch (${selectedDraftIds.length})`}
                </button>

                <button
                  type="button"
                  data-testid="reject-selected-batch-btn"
                  disabled={Boolean(draftBatchActionBusy) || selectedDraftIds.length === 0}
                  onClick={() =>
                    void handleBatchDraftAction('decide_letters', {
                      decision: 'reject',
                      ids: selectedDraftIds,
                    })
                  }
                  style={{
                    background: '#131E32',
                    color: '#FCA5A5',
                    border: '1px solid rgba(248, 113, 113, 0.5)',
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: selectedDraftIds.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: selectedDraftIds.length === 0 ? 0.55 : 1,
                  }}
                >
                  {draftBatchActionBusy === 'decide_letters'
                    ? 'Rejecting...'
                    : 'Reject Selected'}
                </button>

                <button
                  type="button"
                  data-testid="recover-stranded-drafts-btn"
                  disabled={Boolean(draftBatchActionBusy)}
                  onClick={() => void handleBatchDraftAction('recover_stranded_outreach_drafts')}
                  style={{
                    background: '#131E32',
                    color: '#38BDF8',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {draftBatchActionBusy === 'recover_stranded_outreach_drafts'
                    ? 'Recovering Drafts...'
                    : 'Recover Stranded Drafts'}
                </button>

                <button
                  type="button"
                  data-testid="run-venue-backfill-btn"
                  disabled={Boolean(draftBatchActionBusy)}
                  onClick={() =>
                    void handleBatchDraftAction('run_venue_contact_backfill', { maxVenues: 25 })
                  }
                  style={{
                    background: '#131E32',
                    color: '#7DD3FC',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {draftBatchActionBusy === 'run_venue_contact_backfill'
                    ? 'Backfilling Venues...'
                    : 'Backfill 25 Uncrawled Venues'}
                </button>
              </div>

              {Array.isArray(draftBatchPreviewItems) && draftBatchPreviewItems.length > 0 ? (
                <div
                  data-testid="draft-batch-preview-drawer"
                  style={{
                    background: '#131E32',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    padding: 12,
                    display: 'grid',
                    gap: 10,
                    maxHeight: 420,
                    overflowY: 'auto',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 13, color: '#00D4FF' }}>
                      {`Exact Wording Preview (${draftBatchPreviewItems.length} Draft${draftBatchPreviewItems.length === 1 ? '' : 's'})`}
                    </strong>
                    <button
                      type="button"
                      onClick={() => setDraftBatchPreviewItems(null)}
                      style={{
                        background: 'transparent',
                        color: '#94A3B8',
                        border: '1px solid #334155',
                        padding: '3px 8px',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      Close Preview
                    </button>
                  </div>
                  {draftBatchPreviewItems.map((draft) => (
                    <div
                      key={`preview-${draft.id}`}
                      style={{
                        background: '#0B1220',
                        border: '1px solid rgba(56, 189, 248, 0.28)',
                        padding: 10,
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: '#F8FAFC' }}>
                        {`${draft.organizationName} -> ${draft.to} (${draft.letterKind ? `Letter: ${draft.letterKind}` : `Touch ${draft.touchStep}`}${draft.approvable === false ? ' · Non-Approvable Kind' : ''} · Tier ${draft.confidenceTier || 'B'})`}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#38BDF8' }}>
                        {`Subject: ${draft.subject}`}
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          whiteSpace: 'pre-wrap',
                          fontFamily: 'inherit',
                          fontSize: 12,
                          lineHeight: 1.5,
                          color: '#CBD5E1',
                        }}
                      >
                        {draft.text}
                      </pre>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Action Toolbar + Status Filter Pills */}
            <div
              data-testid="auto-outreach-toolbar"
              style={{
                ...S.panel,
                display: 'grid',
                gap: 12,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <h2 style={{ ...S.h2, margin: 0 }}>
                    Autonomous Multi-Source Scraper &amp; Outreach Queue Controls
                  </h2>
                  <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 3 }}>
                    MX-Verified Deliverability, Mail-Firewall Pre-Fetch Filtering, Club JAQK Surface Attribution &amp; Automatic Bounce Fallback
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" onClick={() => setActiveView('emails')} data-testid="open-email-approvals-btn" style={S.btnEmerald}>
                    Read And Approve Emails
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowOperatorRollupsDrawer((v) => !v)}
                    data-testid="toggle-operator-rollups-btn"
                    style={S.btnSecondary}
                  >
                    {`Multi-Venue Operator Rollups (${normalizedOperatorRollups.length})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowNonEmailPlaybooksDrawer((v) => !v)}
                    data-testid="toggle-non-email-playbooks-btn"
                    style={S.btnSecondary}
                  >
                    {`Non-Email Venue Playbooks (${normalizedNonEmailPlaybooks.length})`}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(autoPipelineRunBusy)}
                    onClick={() => void handleRunAutonomousPipeline(true)}
                    data-testid="run-scraper-dry-run-btn"
                    style={S.btnSecondary}
                  >
                    {autoPipelineRunBusy === 'dry_run'
                      ? 'Running Dry-Run...'
                      : 'Run Scraper Dry-Run'}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(autoPipelineRunBusy)}
                    onClick={() => void handleRunAutonomousPipeline(false)}
                    data-testid="run-scraper-auto-outreach-now-btn"
                    style={S.btnEmerald}
                  >
                    {autoPipelineRunBusy === 'live'
                      ? 'Running Scraper & Outreach...'
                      : 'Run Scraper & Auto-Outreach Now'}
                  </button>
                </div>
              </div>

              {autoPipelineRunResult ? (
                <div
                  role="status"
                  style={{
                    background: '#06101e',
                    border: '1px solid rgba(244, 248, 255, 0.45)',
                    padding: '9px 12px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: '#e0f2fe',
                  }}
                >
                  {autoPipelineRunResult.summary}
                </div>
              ) : null}

              <div
                role="group"
                aria-label="Autonomous Outreach Status Filter"
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}
              >
                <button
                  type="button"
                  data-testid="filter-explored-live-demo"
                  aria-pressed={autoOutreachStatusFilter === 'explored_live_demo'}
                  onClick={() =>
                    setAutoOutreachStatusFilter((prev) =>
                      prev === 'explored_live_demo' ? 'all' : 'explored_live_demo'
                    )
                  }
                  style={
                    autoOutreachStatusFilter === 'explored_live_demo'
                      ? {
                          background: '#5cc8fb',
                          color: '#060d1a',
                          border: '1.5px solid #f4f8ff',
                          borderRadius: 0,
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 900,
                          cursor: 'pointer',
                        }
                      : {
                          background: 'rgba(92, 200, 251, 0.2)',
                          color: '#7dd3fc',
                          border: '1px solid #5cc8fb',
                          borderRadius: 0,
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }
                  }
                >
                  {`Explored Live Demo (${hotExploredLiveDemoCount})`}
                </button>
                <button
                  type="button"
                  data-testid="auto-outreach-high-intent-clicked-filter"
                  aria-pressed={autoOutreachStatusFilter === 'high_intent_clicked'}
                  onClick={() =>
                    setAutoOutreachStatusFilter((prev) =>
                      prev === 'high_intent_clicked' ? 'all' : 'high_intent_clicked'
                    )
                  }
                  style={
                    autoOutreachStatusFilter === 'high_intent_clicked'
                      ? {
                          background: '#f4f8ff',
                          color: '#060d1a',
                          border: '1.5px solid #5cc8fb',
                          borderRadius: 0,
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 900,
                          cursor: 'pointer',
                        }
                      : {
                          background: 'rgba(244, 248, 255, 0.16)',
                          color: '#5cc8fb',
                          border: '1px solid #f4f8ff',
                          borderRadius: 0,
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }
                  }
                >
                  {`High-Intent Clicked (${highIntentClickedCount})`}
                </button>
                <button
                  type="button"
                  data-testid="auto-outreach-contact-packet-filter"
                  aria-pressed={autoOutreachStatusFilter === 'contact_packet_ready'}
                  onClick={() =>
                    setAutoOutreachStatusFilter((prev) =>
                      prev === 'contact_packet_ready' ? 'all' : 'contact_packet_ready'
                    )
                  }
                  style={
                    autoOutreachStatusFilter === 'contact_packet_ready'
                      ? {
                          background: '#38bdf8',
                          color: '#060d1a',
                          border: '1.5px solid #7dd3fc',
                          borderRadius: 0,
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 900,
                          cursor: 'pointer',
                        }
                      : {
                          background: 'rgba(56, 189, 248, 0.16)',
                          color: '#38bdf8',
                          border: '1px solid #38bdf8',
                          borderRadius: 0,
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }
                  }
                >
                  {`Contact-Form & Social Ready (${contactPacketReadyCount})`}
                </button>
                {AUTO_OUTREACH_STATUS_PILLS.map((pill) => {
                  const active = autoOutreachStatusFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setAutoOutreachStatusFilter(pill.key)}
                      style={active ? S.pillActive : S.pill}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* MULTI-VENUE OPERATOR ROLLUPS DRAWER (1 OPERATOR -> N LOCATIONS) */}
            {showOperatorRollupsDrawer ? (
              <section
                aria-label="Multi-Venue Operator Rollups"
                data-testid="multi-venue-operator-rollups"
                style={{ ...S.panel, display: 'grid', gap: 12 }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <h2 style={{ ...S.h2, margin: 0 }}>
                      Multi-Venue Operator Rollups (1 Operator -&gt; N Locations)
                    </h2>
                    <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 3 }}>
                      Consolidated Multi-Hall Switch Kits For Regional Card Club Chains &amp; Multi-Location Charity Operators
                    </div>
                  </div>
                  <span style={S.channelReadyPill}>
                    {`${normalizedOperatorRollups.length} Multi-Venue Groups`}
                  </span>
                </div>

                {normalizedOperatorRollups.length === 0 ? (
                  <div style={S.emptyBox}>
                    No Multi-Venue Operator Rollups Detected In Current Outreach Filter.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12 }}>
                    {normalizedOperatorRollups.map((rollup, idx) => {
                      const copyKey = `op-switch-kit-${rollup.key}`;
                      return (
                        <article
                          key={rollup.key}
                          data-testid={`operator-rollup-card-${idx}`}
                          style={{
                            background: '#06101e',
                            border: '1px solid rgba(244, 248, 255, 0.42)',
                            padding: 14,
                            display: 'grid',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 14.5, color: '#f8fafc' }}>
                              {rollup.operatorName}
                            </strong>
                            <span style={S.channelReadyPill}>
                              {`1 Operator -> ${rollup.locationCount} Locations`}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.45 }}>
                            {rollup.locations
                              .slice(0, 5)
                              .map((loc) => {
                                const nm = loc.name || loc.organizationName || 'Location';
                                const cs = [loc.city, loc.state].filter(Boolean).join(', ');
                                return cs ? `${nm} (${cs})` : nm;
                              })
                              .join(' · ')}
                            {rollup.totalTables > 0 ? ` · ${rollup.totalTables} Total Tables` : ''}
                          </div>
                          <button
                            type="button"
                            data-testid={`copy-multi-hall-kit-btn-${idx}`}
                            onClick={() =>
                              void handleCopy(
                                copyKey,
                                rollup.switchKitCopy,
                                `${rollup.operatorName} Multi-Hall Switch Kit`
                              )
                            }
                            style={S.btnEmerald}
                          >
                            {copiedKey === copyKey
                              ? 'Copied Multi-Hall Switch Kit'
                              : 'Copy Multi-Hall Switch Kit'}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {/* NON-EMAIL VENUE OUTREACH PLAYBOOKS DRAWER (PHONE-ONLY / FACEBOOK-ONLY / CONTACT-FORM) */}
            {showNonEmailPlaybooksDrawer ? (
              <section
                aria-label="Non-Email Venue Outreach Playbooks"
                data-testid="non-email-venue-playbooks"
                style={{ ...S.panel, display: 'grid', gap: 12 }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <h2 style={{ ...S.h2, margin: 0 }}>
                      Non-Email Venue Outreach Playbooks
                    </h2>
                    <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 3 }}>
                      10-Second Click-To-Dial, Facebook Messenger, And Website Contact-Form Scripts For Unclaimed Rooms Without Public Email
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {['all', 'Phone-Only', 'Facebook-Only', 'Contact-Form'].map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        data-testid={`playbook-filter-${ch.toLowerCase()}`}
                        onClick={() => setPlaybookChannelFilter(ch)}
                        style={playbookChannelFilter === ch ? S.pillActive : S.pill}
                      >
                        {ch === 'all' ? 'All Channels' : ch}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredNonEmailPlaybooks.length === 0 ? (
                  <div style={S.emptyBox}>
                    No Non-Email Venue Outreach Playbooks Match Current Channel Filter.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12 }}>
                    {filteredNonEmailPlaybooks.slice(0, 12).map((pb) => {
                      const pbCopyKey = `non-email-pb-${pb.id}`;
                      return (
                        <article
                          key={pb.id}
                          data-testid={`non-email-playbook-card-${pb.id}`}
                          style={{
                            background: '#06101e',
                            border: '1px solid rgba(56, 189, 248, 0.36)',
                            padding: 14,
                            display: 'grid',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 14, color: '#f8fafc' }}>
                              {pb.venueName}
                            </strong>
                            <span style={S.platformBadge}>{pb.channelLabel}</span>
                          </div>
                          <div style={{ fontSize: 12, color: '#94a3b8' }}>
                            {pb.location}
                            {pb.pokerTables > 0 ? ` · ${pb.pokerTables} Tables` : ''}
                          </div>
                          <div
                            style={{
                              background: '#040b16',
                              border: '1px solid rgba(148, 184, 224, 0.2)',
                              padding: '8px 10px',
                              fontSize: 12,
                              color: '#cbd5e1',
                              lineHeight: 1.45,
                            }}
                          >
                            {pb.script}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(
                                  pbCopyKey,
                                  pb.script,
                                  `${pb.venueName} ${pb.channelLabel} Script`
                                )
                              }
                              style={{ ...S.btnEmerald, padding: '6px 12px', fontSize: 12 }}
                            >
                              {copiedKey === pbCopyKey ? 'Copied Script' : 'Copy Playbook Script'}
                            </button>
                            {pb.telHref ? (
                              <a
                                href={pb.telHref}
                                style={{ ...S.btnActionPrimary, padding: '6px 12px', fontSize: 12, textDecoration: 'none' }}
                              >
                                {`Dial ${pb.phone}`}
                              </a>
                            ) : null}
                            {pb.facebookUrl ? (
                              <a
                                href={pb.facebookUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ ...S.btnSecondary, padding: '6px 12px', fontSize: 12, textDecoration: 'none' }}
                              >
                                Open Facebook Page
                              </a>
                            ) : null}
                            {pb.contactFormUrl ? (
                              <a
                                href={pb.contactFormUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ ...S.btnSecondary, padding: '6px 12px', fontSize: 12, textDecoration: 'none' }}
                              >
                                Open Contact Form
                              </a>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {/* Prospect Queue Cards */}
            {loading && filteredAutoOutreachItems.length === 0 ? (
              <div style={S.emptyBox}>Loading Autonomous Outreach Prospects...</div>
            ) : filteredAutoOutreachItems.length === 0 ? (
              <div style={S.emptyBox}>
                No Autonomous Outreach Prospects Match Current Filters. Run Scraper Dry-Run Or Clear Active Status Filters.
              </div>
            ) : (
              <div data-testid="auto-outreach-prospect-list" style={S.cardStack}>
                {filteredAutoOutreachItems.map((row) => {
                  const isBusy = Boolean(autoOutreachBusyIds[row.id]);
                  const locStr = [row.city, row.state].filter(Boolean).join(', ');
                  const siteHref = safeExternalUrl(row.website_url || row.source_url);
                  const altEmails = Array.isArray(row.alternate_emails)
                    ? row.alternate_emails.filter((e) => typeof e === 'string' && e.trim())
                    : [];
                  const humanClicks =
                    row.human_click_count !== undefined && row.human_click_count !== null
                      ? Math.max(0, Number(row.human_click_count) || 0)
                      : Math.max(0, Number(row.click_count) || 0);
                  const scannerPrefetches = Math.max(
                    0,
                    Number(row.scanner_prefetch_count) || 0
                  );
                  const surfacesExplored = Array.isArray(row.demo_surfaces_explored)
                    ? row.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim())
                    : [];
                  const exploredModuleLabels = getExploredDemoModuleLabels(row);
                  const exploredScreenCount = Math.max(
                    exploredModuleLabels.length,
                    surfacesExplored.length
                  );
                  const isHotDemoVisitor = isHotExploredDemoOutreachRow(row);
                  const hasDemoLaunched =
                    Boolean(row.demo_launched_at) || surfacesExplored.length > 0;
                  const statusUpper = String(row.outreach_status || 'queued').toUpperCase();
                  const touchCount = Math.max(0, Number(row.touch_count) || 0);
                  const isHighIntentClicked = isHighIntentClickedAutoOutreachRow(row);
                  const clickedFollowupSentAt =
                    row.clicked_followup_sent_at ||
                    row.metadata?.clickedFollowupSentAt ||
                    row.metadata?.clicked_followup_sent_at ||
                    null;
                  const customRoiUrl = buildAutoOutreachCustomRoiUrl(row);
                  const customRoiCopyKey = `ao-roi-link-${row.id}`;
                  const personalizedJaqkUrl = buildPersonalizedProspectJaqkUrl(row);
                  const personalizedJaqkCopyKey = `ao-jaqk-link-${row.id}`;
                  const modeledRoiSavingsDollars = Number(
                    row.metadata?.modeledAnnualSavingsDollars ??
                      row.modeled_annual_savings_dollars ??
                      row.modeledAnnualSavingsDollars ??
                      0
                  );
                  const ownerProposalRequestedAt =
                    row.metadata?.ownerProposalRequestedAt ||
                    row.owner_proposal_requested_at ||
                    row.ownerProposalRequestedAt ||
                    null;
                  const showContactPacketButton = hasAutoOutreachContactPacketChannel(row);
                  const rowContactPacketKey = `ao-contact-pkt-${row.id}`;
                  const domEvidenceInfo = normalizeDomEvidenceCard(row);

                  return (
                    <article
                      key={`ao-card-${row.id}`}
                      data-testid={`auto-outreach-card-${row.id}`}
                      style={
                        isHotDemoVisitor
                          ? {
                              ...S.leadCard,
                              border: '2px solid #5cc8fb',
                              background: 'rgba(56, 189, 248, 0.09)',
                            }
                          : S.leadCard
                      }
                    >
                      <div style={S.leadCardTop}>
                        <div style={S.badgeWrap}>
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 12,
                              fontWeight: 800,
                              color: '#E2E8F0',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={selectedDraftIds.includes(row.id)}
                              onChange={() => handleToggleDraftRowSelection(row.id)}
                              aria-label={`Select ${row.organization_name || row.prospect_email || 'Draft'}`}
                            />
                            Select
                          </label>
                          {isHotDemoVisitor ? (
                            <span
                              data-testid="hot-demo-visitor-badge"
                              style={{
                                display: 'inline-block',
                                background: '#5cc8fb',
                                color: '#060d1a',
                                border: '1px solid #f4f8ff',
                                borderRadius: 0,
                                padding: '3px 10px',
                                fontSize: 12,
                                fontWeight: 900,
                              }}
                            >
                              {`Hot Demo Visitor (${exploredScreenCount} Screens)`}
                            </span>
                          ) : null}
                          <span style={S.verticalBadge}>
                            {formatVerticalLabel(row.vertical || 'poker_clubs')}
                          </span>
                          <span style={S.platformBadge}>
                            {formatAutoOutreachSourceBadge(row.source_type)}
                          </span>
                          <span style={S.statusBadge}>
                            {`Status: ${statusUpper} · Touch ${touchCount}`}
                          </span>
                          {Number.isFinite(modeledRoiSavingsDollars) &&
                          modeledRoiSavingsDollars > 0 ? (
                            <span
                              data-testid="auto-outreach-modeled-roi-badge"
                              style={{
                                display: 'inline-block',
                                background: 'rgba(244, 248, 255, 0.18)',
                                color: '#5cc8fb',
                                border: '1px solid #f4f8ff',
                                borderRadius: 0,
                                padding: '3px 10px',
                                fontSize: 12,
                                fontWeight: 800,
                              }}
                            >
                              {`Modeled ROI: $${Math.round(modeledRoiSavingsDollars).toLocaleString()}/Yr`}
                            </span>
                          ) : null}
                          {ownerProposalRequestedAt ? (
                            <span
                              data-testid="auto-outreach-owner-proposal-badge"
                              style={{
                                display: 'inline-block',
                                background: 'rgba(56, 189, 248, 0.18)',
                                color: '#38bdf8',
                                border: '1px solid #38bdf8',
                                borderRadius: 0,
                                padding: '3px 10px',
                                fontSize: 12,
                                fontWeight: 800,
                              }}
                            >
                              Owner Proposal Sent
                            </span>
                          ) : null}
                          {row.mx_verified_at ? (
                            <span style={S.channelReadyPill}>MX Verified</span>
                          ) : null}
                          <span style={S.tierBadge}>
                            {`Alternate Inboxes: ${altEmails.length}`}
                          </span>
                          {row.fallback_attempted ? (
                            <span style={S.annivBadge}>Fallback Rotated</span>
                          ) : null}
                          {row.reply_intent ? (
                            <span
                              data-testid={`auto-outreach-reply-intent-${row.id}`}
                              style={S.channelReadyPill}
                            >
                              {`Reply Intent: ${formatReplyIntentLabel(row.reply_intent)}`}
                            </span>
                          ) : null}
                          {row.custom_mirror_requested_at ? (
                            <span style={S.alertReadyPill}>Custom Mirror Requested</span>
                          ) : null}
                          {row.trial_provisioned_at || row.outreach_status === 'converted' ? (
                            <span style={S.channelReadyPill}>Self-Serve Trial Provisioned</span>
                          ) : null}
                          {row.touch3_sent_at ? (
                            <span style={S.langPill}>Touch 3 Sent</span>
                          ) : null}
                          {row.concierge_auto_replied_at ? (
                            <span style={S.channelReadyPill}>Concierge Auto-Replied</span>
                          ) : null}
                          {row.subject_variant ? (
                            <span style={S.tierBadge}>
                              {`Subject Variant ${String(row.subject_variant).toUpperCase()}`}
                            </span>
                          ) : null}
                          {row.demo_followup_sent_at ? (
                            <span style={S.langPill}>Post-Demo Follow-Up Sent</span>
                          ) : null}
                          {isHighIntentClicked ? (
                            <span
                              style={{
                                display: 'inline-block',
                                background: 'rgba(244, 248, 255, 0.2)',
                                color: '#5cc8fb',
                                border: '1px solid #f4f8ff',
                                borderRadius: 0,
                                padding: '3px 10px',
                                fontSize: 12,
                                fontWeight: 800,
                              }}
                            >
                              Clicked - Needs Closing
                            </span>
                          ) : null}
                          {clickedFollowupSentAt ? (
                            <span
                              data-testid={`auto-outreach-clicked-followup-${row.id}`}
                              style={{
                                display: 'inline-block',
                                background: '#1d4ed8',
                                color: '#f8fafc',
                                border: '1px solid rgba(148, 184, 224, 0.45)',
                                borderRadius: 0,
                                padding: '3px 10px',
                                fontSize: 12,
                                fontWeight: 800,
                              }}
                            >
                              Clicked Follow-Up Sent
                            </span>
                          ) : null}
                          {row.prospect_timezone ? (
                            <span style={S.tierBadge}>{`TZ: ${row.prospect_timezone}`}</span>
                          ) : null}
                        </div>

                        <div style={S.metaRight}>
                          <strong style={{ color: '#f8fafc', fontSize: 15 }}>
                            {row.organization_name || row.prospect_name || 'Poker Organizer'}
                          </strong>
                          {locStr ? <span style={S.geoBadge}>{locStr}</span> : null}
                          {siteHref ? (
                            <a
                              href={siteHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={S.navLink}
                            >
                              Open Source Website
                            </a>
                          ) : null}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                          gap: 10,
                          marginBottom: 12,
                          background: '#06101e',
                          border: '1px solid #1e3a5f',
                          padding: '10px 12px',
                        }}
                      >
                        <div>
                          <div style={S.quoteLabel}>Primary Prospect Inbox</div>
                          <div style={{ fontSize: 13.5, fontWeight: 800, color: '#38bdf8' }}>
                            {row.prospect_email || '-'}
                          </div>
                          {altEmails.length > 0 ? (
                            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                              {`Next Fallback: ${altEmails[0]}`}
                            </div>
                          ) : null}
                        </div>

                        <div>
                          <div style={S.quoteLabel}>Human Clicks Vs. Scanner Pre-Fetches</div>
                          <div style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc' }}>
                            <span style={{ color: '#f4f8ff' }}>
                              {`${humanClicks} Human Click${humanClicks === 1 ? '' : 's'}`}
                            </span>
                            {' · '}
                            <span style={{ color: '#94a3b8' }}>
                              {`${scannerPrefetches} Scanner Pre-Fetch${
                                scannerPrefetches === 1 ? '' : 'es'
                              }`}
                            </span>
                          </div>
                        </div>

                        <div>
                          <div style={S.quoteLabel}>Club JAQK Sample Session</div>
                          {hasDemoLaunched ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 3 }}>
                              <span style={S.channelReadyPill}>
                                {isHotDemoVisitor ? 'Explored Live Demo' : 'JAQK Demo Active'}
                              </span>
                              {(exploredModuleLabels.length > 0
                                ? exploredModuleLabels
                                : ['Tables & Floor']
                              ).map((surfLabel) => (
                                <span key={`${row.id}-surf-${surfLabel}`} style={S.langPill}>
                                  {surfLabel}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div style={{ fontSize: 12.5, color: '#94a3b8' }}>
                              Awaiting 1-Click Floor Launch
                            </div>
                          )}
                        </div>
                      </div>

                      {/* INLINE DOM EVIDENCE CARD & 10-SECOND APPROVAL */}
                      <div
                        data-testid={`dom-evidence-card-${row.id}`}
                        style={{
                          background: '#050d1a',
                          border: '1px solid rgba(56, 189, 248, 0.34)',
                          padding: '10px 12px',
                          marginBottom: 12,
                          display: 'grid',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            {domEvidenceInfo.tierLabel ? (
                              <span
                                data-testid={`dom-evidence-tier-${row.id}`}
                                style={{
                                  display: 'inline-block',
                                  padding: '3px 10px',
                                  fontSize: 12,
                                  fontWeight: 900,
                                  ...domEvidenceInfo.badgeStyle,
                                }}
                              >
                                {domEvidenceInfo.tierLabel}
                              </span>
                            ) : null}

                            {domEvidenceInfo.peakCrunchLabel ? (
                              <span
                                data-testid={`peak-crunch-badge-${row.id}`}
                                style={{
                                  display: 'inline-block',
                                  padding: '3px 10px',
                                  fontSize: 12,
                                  fontWeight: 800,
                                  background: 'rgba(56, 189, 248, 0.16)',
                                  border: '1px solid #38bdf8',
                                  color: '#7dd3fc',
                                }}
                              >
                                {domEvidenceInfo.peakCrunchLabel}
                              </span>
                            ) : null}

                            {domEvidenceInfo.directoryHygieneLabel ? (
                              <span
                                data-testid={`directory-hygiene-badge-${row.id}`}
                                style={{
                                  display: 'inline-block',
                                  padding: '3px 10px',
                                  fontSize: 12,
                                  fontWeight: 800,
                                  background: 'rgba(134, 218, 255, 0.16)',
                                  border: '1px solid #86daff',
                                  color: '#86daff',
                                }}
                              >
                                {domEvidenceInfo.directoryHygieneLabel}
                              </span>
                            ) : null}

                            {domEvidenceInfo.sourceUrl ? (
                              <a
                                href={domEvidenceInfo.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={`dom-evidence-source-url-${row.id}`}
                                style={{
                                  fontSize: 12,
                                  fontWeight: 800,
                                  color: '#38bdf8',
                                  textDecoration: 'underline',
                                }}
                              >
                                Verified DOM Source URL
                              </a>
                            ) : null}
                          </div>

                          <div>
                            {!domEvidenceInfo.isApproved ? (
                              <button type="button" onClick={() => setActiveView('emails')} style={{ ...S.btnEmerald, padding: '6px 14px', fontSize: 12.5 }}>
                                Read The Email
                              </button>
                            ) : (
                              <span
                                data-testid={`approved-outreach-lead-pill-${row.id}`}
                                style={S.channelReadyPill}
                              >
                                Approved For Dispatch
                              </span>
                            )}
                          </div>
                        </div>

                        {domEvidenceInfo.snippet ? (
                          <blockquote
                            data-testid={`dom-evidence-snippet-${row.id}`}
                            style={{
                              margin: 0,
                              padding: '6px 10px',
                              borderLeft: '3px solid #38bdf8',
                              background: '#081526',
                              fontSize: 12,
                              color: '#e2e8f0',
                              fontStyle: 'italic',
                            }}
                          >
                            {`"${domEvidenceInfo.snippet}"`}
                          </blockquote>
                        ) : null}
                      </div>

                      {row.referred_email ? (
                        <div
                          data-testid={`auto-outreach-referred-row-${row.id}`}
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            background: 'rgba(244, 248, 255, 0.1)',
                            border: '1px solid rgba(244, 248, 255, 0.45)',
                            padding: '9px 12px',
                            marginBottom: 10,
                          }}
                        >
                          <div style={{ fontSize: 12.5, color: '#e2e8f0' }}>
                            <strong style={{ color: '#5cc8fb' }}>Referred Decision-Maker:</strong>{' '}
                            <span>{row.referred_email}</span>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUpdateAutoOutreachItem(row, 'queue_referral')}
                            data-testid={`queue-referred-manager-btn-${row.id}`}
                            style={S.btnEmerald}
                          >
                            Queue Referred Manager
                          </button>
                        </div>
                      ) : null}

                      {row.smart_reply_draft ? (
                        <div
                          data-testid={`auto-outreach-smart-reply-${row.id}`}
                          style={{
                            background: '#060d1a',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            padding: '10px 12px',
                            marginBottom: 10,
                            display: 'grid',
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                              Smart Reply Draft Ready
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUseSmartReplyDraft(row.smart_reply_draft, {
                                  queueRow: row,
                                })
                              }
                              data-testid={`use-smart-reply-draft-btn-${row.id}`}
                              style={S.btnActionPrimary}
                            >
                              Use Smart Reply Draft
                            </button>
                          </div>
                          <div style={{ fontSize: 12.5, color: '#e2e8f0', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                            {row.smart_reply_draft}
                          </div>
                        </div>
                      ) : null}

                      {row.last_error ? (
                        <div
                          style={{
                            fontSize: 12,
                            color: '#fca5a5',
                            marginBottom: 10,
                            fontWeight: 700,
                          }}
                        >
                          {`Last Delivery Note: ${row.last_error}`}
                        </div>
                      ) : null}

                      <div style={S.actionRow}>
                        <button
                          type="button"
                          data-testid="copy-personalized-jaqk-link-btn"
                          onClick={() =>
                            void handleCopy(
                              personalizedJaqkCopyKey,
                              personalizedJaqkUrl,
                              `${row.organization_name || row.prospect_name || 'Prospect'} Personalized JAQK Demo Link`
                            )
                          }
                          style={{
                            ...S.btnActionPrimary,
                            padding: '7px 12px',
                            fontSize: 12,
                          }}
                        >
                          {copiedKey === personalizedJaqkCopyKey
                            ? 'Copied JAQK Link'
                            : 'Copy JAQK Demo Link'}
                        </button>

                        <button
                          type="button"
                          data-testid="auto-outreach-copy-roi-link-btn"
                          onClick={() =>
                            void handleCopy(
                              customRoiCopyKey,
                              customRoiUrl,
                              `${row.organization_name || row.prospect_name || 'Prospect'} Custom ROI Link`
                            )
                          }
                          style={{
                            ...S.btnEmerald,
                            padding: '7px 12px',
                            fontSize: 12,
                          }}
                        >
                          {copiedKey === customRoiCopyKey
                            ? 'Copied Custom ROI Link'
                            : 'Copy Custom ROI Link'}
                        </button>

                        {showContactPacketButton ? (
                          <button
                            type="button"
                            data-testid="auto-outreach-copy-contact-packet-btn"
                            onClick={() =>
                              void handleCopy(
                                rowContactPacketKey,
                                buildAutoOutreachContactFormPacket(row),
                                `${row.organization_name || row.prospect_name || 'Prospect'} Contact-Form Packet`
                              )
                            }
                            style={{
                              ...S.btnActionPrimary,
                              padding: '7px 12px',
                              fontSize: 12,
                            }}
                          >
                            {copiedKey === rowContactPacketKey
                              ? 'Copied Contact-Form Packet'
                              : 'Copy Contact-Form Packet'}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUpdateAutoOutreachItem(row, 'pause')}
                          style={S.btnAction}
                        >
                          Pause
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUpdateAutoOutreachItem(row, 'requeue')}
                          style={S.btnActionPrimary}
                        >
                          Re-Queue
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || altEmails.length === 0}
                          onClick={() => void handleUpdateAutoOutreachItem(row, 'rotate_alternate')}
                          style={{
                            ...S.btnStatusMessaged,
                            opacity: altEmails.length === 0 ? 0.5 : 1,
                            cursor: isBusy
                              ? 'wait'
                              : altEmails.length === 0
                                ? 'not-allowed'
                                : 'pointer',
                          }}
                        >
                          Try Alternate Inbox
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUpdateAutoOutreachItem(row, 'suppress')}
                          style={S.btnSuppress}
                        >
                          Suppress
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Phase 14 #7: Multi-Channel Ready Poker Rooms (Phone, Social & Contact Form) */}
            <section
              aria-label="Multi-Channel Ready Poker Rooms"
              data-testid="auto-outreach-multichannel-rooms"
              style={{ ...S.panel, display: 'grid', gap: 14 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <h2 style={{ ...S.h2, margin: 0 }}>
                    Multi-Channel Ready Poker Rooms (Phone, Social &amp; Contact Form)
                  </h2>
                  <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 3 }}>
                    Unclaimed Active Poker Rooms Without A Public Email Address, Prioritized Poker Clubs -&gt; Charity Rooms -&gt; Casinos With Pre-Filled Club JAQK Live Floor Pitches
                  </div>
                </div>
                <span
                  data-testid="multichannel-rooms-total-count"
                  style={S.channelReadyPill}
                >
                  {`${resolvedAutoOutreach.multiChannelRooms.totalCount} Multi-Channel Rooms Ready`}
                </span>
              </div>

              <div
                role="group"
                aria-label="Multi-Channel Dialer And Rescue Filter Pills"
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
              >
                <button
                  type="button"
                  data-testid="filter-multichannel-all"
                  onClick={() => setMultiChannelModeFilter('all')}
                  style={multiChannelModeFilter === 'all' ? S.pillActive : S.pill}
                >
                  {`All Multi-Channel (${resolvedAutoOutreach.multiChannelRooms.totalCount})`}
                </button>
                <button
                  type="button"
                  data-testid="filter-phone-only-dialer"
                  onClick={() =>
                    setMultiChannelModeFilter((prev) =>
                      prev === 'phone_only_dialer' ? 'all' : 'phone_only_dialer'
                    )
                  }
                  style={multiChannelModeFilter === 'phone_only_dialer' ? S.pillActive : S.pill}
                >
                  {`Phone-Only Dialer Queue (${phoneOnlyRoomsList.length})`}
                </button>
                <button
                  type="button"
                  data-testid="filter-fb-contact-rescue"
                  onClick={() =>
                    setMultiChannelModeFilter((prev) =>
                      prev === 'trapped_fb_form' ? 'all' : 'trapped_fb_form'
                    )
                  }
                  style={multiChannelModeFilter === 'trapped_fb_form' ? S.pillActive : S.pill}
                >
                  {`FB / Contact-Form Rescue (${trappedFbFormVenuesList.length})`}
                </button>
              </div>

              {filteredMultiChannelRooms.length === 0 ? (
                <div style={S.emptyBox}>
                  No Multi-Channel Phone, Social, Or Contact-Form Poker Rooms Match Current Search Filters.
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
                    gap: 12,
                  }}
                >
                  {filteredMultiChannelRooms.map((room) => {
                    const roomKey = `mc-room-${room.id}`;
                    const locLabel = [room.city, room.state].filter(Boolean).join(', ');
                    const cleanContactForm = safeExternalUrl(room.contactFormUrl);
                    const cleanFb = safeExternalUrl(room.facebookUrl);
                    const cleanIg = safeExternalUrl(room.instagramUrl);
                    const cleanWeb = safeExternalUrl(room.website);
                    const telClean = String(room.phone || '').replace(/[^+\d]/g, '');

                    return (
                      <article
                        key={roomKey}
                        data-testid={`multichannel-room-card-${room.id}`}
                        style={{
                          background: '#06101e',
                          border: '1px solid #1e3a5f',
                          padding: 14,
                          display: 'grid',
                          gap: 10,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 14.5, fontWeight: 800, color: '#f8fafc' }}>
                              {room.name}
                            </div>
                            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                              {locLabel || 'United States'}
                              {room.pokerTables ? ` · ${room.pokerTables} Tables` : ''}
                            </div>
                          </div>
                          <span style={S.verticalBadge}>
                            {String(room.venueType || 'poker_club')
                              .replace(/[_-]+/g, ' ')
                              .replace(/\b\w/g, (ch) => ch.toUpperCase())}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            data-testid="auto-outreach-copy-contact-packet-btn"
                            onClick={() =>
                              void handleCopy(
                                `${roomKey}-packet`,
                                buildAutoOutreachContactFormPacket(room),
                                `${room.name} Contact-Form Packet`
                              )
                            }
                            style={{
                              ...S.btnEmerald,
                              padding: '7px 12px',
                              fontSize: 12,
                            }}
                          >
                            {copiedKey === `${roomKey}-packet`
                              ? 'Copied Contact-Form Packet'
                              : 'Copy Contact-Form Packet'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(roomKey, room.pitchCopy, `${room.name} Demo Pitch`)
                            }
                            data-testid={`copy-multichannel-pitch-${room.id}`}
                            style={S.btnActionPrimary}
                          >
                            {copiedKey === roomKey ? 'Copied Demo Pitch!' : 'Copy Demo Pitch'}
                          </button>

                          {cleanContactForm ? (
                            <a
                              href={cleanContactForm}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={S.btnActionLink}
                            >
                              Open Contact Form
                            </a>
                          ) : cleanWeb ? (
                            <a
                              href={cleanWeb}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={S.btnActionLink}
                            >
                              Open Website
                            </a>
                          ) : null}

                          {cleanFb ? (
                            <a
                              href={cleanFb}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={S.btnActionLink}
                            >
                              Facebook
                            </a>
                          ) : null}

                          {cleanIg ? (
                            <a
                              href={cleanIg}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={S.btnActionLink}
                            >
                              Instagram
                            </a>
                          ) : null}

                          {telClean ? (
                            <>
                              <a
                                href={`tel:${telClean}`}
                                data-testid={`dialer-tel-link-${room.id}`}
                                style={S.btnActionLink}
                              >
                                {`Call Room (${room.phone})`}
                              </a>
                              <a
                                href={`sms:${telClean}?body=${encodeURIComponent(room.pitchCopy || '')}`}
                                data-testid={`dialer-sms-link-${room.id}`}
                                style={S.btnActionLink}
                              >
                                Send SMS Pitch
                              </a>
                            </>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </section>
        ) : null}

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
                                background: 'rgba(244, 248, 255, 0.2)',
                                border: '1px solid #f4f8ff',
                                color: '#f4f8ff',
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
                          {(lead.nonprofit_ein || lead.nonprofitEin) ? (
                            <span
                              data-testid="verified-nonprofit-ein-badge"
                              style={{
                                background: 'rgba(244, 248, 255, 0.2)',
                                border: '1px solid #f4f8ff',
                                color: '#5cc8fb',
                                padding: '3px 9px',
                                fontSize: 11,
                                fontWeight: 800,
                              }}
                            >
                              {`501(c)(3) EIN ${lead.nonprofit_ein || lead.nonprofitEin}${
                                Number(lead.nonprofit_revenue_dollars ?? lead.nonprofitRevenueDollars) > 0
                                  ? ` · $${Number(lead.nonprofit_revenue_dollars ?? lead.nonprofitRevenueDollars).toLocaleString()} Rev`
                                  : ''
                              }`}
                            </span>
                          ) : Number(lead.nonprofit_revenue_dollars ?? lead.nonprofitRevenueDollars) > 0 ? (
                            <span
                              data-testid="verified-nonprofit-revenue-badge"
                              style={{
                                background: 'rgba(244, 248, 255, 0.2)',
                                border: '1px solid #f4f8ff',
                                color: '#5cc8fb',
                                padding: '3px 9px',
                                fontSize: 11,
                                fontWeight: 800,
                              }}
                            >
                              {`501(c)(3) Annual Revenue: $${Number(lead.nonprofit_revenue_dollars ?? lead.nonprofitRevenueDollars).toLocaleString()}`}
                            </span>
                          ) : null}
                          {lead.language === 'es' || lead.language === 'pt' ? (
                            <span style={S.langPill}>{String(lead.language).toUpperCase()}</span>
                          ) : null}
                        </div>

                        <div style={S.metaRight}>
                          <strong style={{ color: '#f8fafc' }}>{`@${lead.author_handle}`}</strong>
                          <Link prefetch={false} style={S.navLink} href={`/admin/venue-reports?inviteKind=social&inviteId=${encodeURIComponent(lead.id)}#organizer-invites`}>
                            Prepare Organizer Invitation
                          </Link>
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
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleOneClickSocialOutreach(
                              lead,
                              lead.approval_draft_text || dmVal || keywordReplyVal
                            )
                          }
                          data-testid={`one-click-social-outreach-${lead.id}`}
                          style={S.btnEmerald}
                        >
                          {copiedKey === `oneclick-${lead.id}`
                            ? 'Copied + Thread Opened + Contacted!'
                            : 'Copy Reply + Open Thread + Mark Contacted'}
                        </button>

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
                            handleCopy(
                              `kw-${lead.id}`,
                              appendManualOutreachUtms(keywordReplyVal, lead),
                              'Keyword Reply'
                            )
                          }
                          style={S.btnAction}
                        >
                          {copiedKey === `kw-${lead.id}` ? 'Copied Keyword Reply' : 'Copy Keyword Reply'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `dm-${lead.id}`,
                              appendManualOutreachUtms(dmVal, lead),
                              'Personal DM'
                            )
                          }
                          style={S.btnAction}
                        >
                          {copiedKey === `dm-${lead.id}` ? 'Copied Personal DM' : 'Copy Personal DM'}
                        </button>

                        <button
                          type="button"
                          data-testid="copy-personalized-jaqk-link-btn"
                          onClick={() =>
                            handleCopy(
                              `jaqk-demo-${lead.id}`,
                              buildPersonalizedProspectJaqkUrl(lead),
                              'Personalized JAQK Demo Link'
                            )
                          }
                          style={S.btnActionPrimary}
                        >
                          {copiedKey === `jaqk-demo-${lead.id}`
                            ? 'Copied JAQK Link'
                            : 'Copy JAQK Demo Link'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `preview-${lead.id}`,
                              prebuiltFullUrl,
                              'Personalized Preview Link'
                            )
                          }
                          data-testid={`copy-personalized-preview-${lead.id}`}
                          style={S.btnActionPrimary}
                        >
                          {copiedKey === `preview-${lead.id}`
                            ? 'Copied Personalized Preview!'
                            : 'Copy Personalized Preview Link'}
                        </button>

                        {(lead.vertical === 'charities' || lead.vertical === 'bar_leagues') ? (
                          <button
                            type="button"
                            disabled={Boolean(publishingListingIds[lead.id])}
                            onClick={() => void handlePublishUnclaimedListing(lead)}
                            data-testid={`publish-unclaimed-listing-${lead.id}`}
                            style={S.btnEmerald}
                          >
                            {publishingListingIds[lead.id]
                              ? 'Publishing Unclaimed Listing...'
                              : lead.unclaimed_listing_url
                                ? 'Unclaimed Listing Published'
                                : 'Publish Unclaimed Listing'}
                          </button>
                        ) : null}

                        {lead.vertical === 'poker_clubs' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                `jaqk-${lead.id}`,
                                CLUB_JAQK_SAMPLE_LOGIN_PACK,
                                'Club JAQK 24/7 Sample Login Pack'
                              )
                            }
                            data-testid={`copy-jaqk-login-pack-${lead.id}`}
                            style={S.btnAction}
                          >
                            {copiedKey === `jaqk-${lead.id}`
                              ? 'Copied Club JAQK Pack!'
                              : 'Copy Club JAQK 24/7 Sample Login Pack'}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `link-${lead.id}`,
                              appendManualOutreachUtms(prebuiltFullUrl, lead),
                              'Pre-Built Link'
                            )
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
                            void handleOneClickSocialOutreach(lead, defaultDisclosureDraft)
                          }
                          data-testid={`approval-one-click-outreach-${lead.id}`}
                          style={S.btnEmerald}
                        >
                          {copiedKey === `oneclick-${lead.id}`
                            ? 'Copied + Thread Opened + Contacted!'
                            : 'Copy Reply + Open Thread + Mark Contacted'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `disc-${lead.id}`,
                              appendManualOutreachUtms(defaultDisclosureDraft, lead),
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

        {activeView === 'emails' ? <AdminEmailApprovalsPanel request={requestGrowthAdminApi} /> : null}

        {activeView === 'demos' ? (
          <AdminDemoRequestsPanel
            report={demoReport}
            loading={loading}
            busyIds={triageBusyIds}
            highlightId={highlightedLeadId}
            onTriage={handleTriageCapturedLead}
          />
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
                          row.demo_requested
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
                      const conversationTimeline = buildLeadConversationTimeline(row);
                      const isComposerOpen = openFollowupLeadId === row.id;
                      const activeDraft = getOrInitFollowupDraft(row);
                      const isSendingFollowup = followupSendingId === row.id;
                      const linkedQueueRow =
                        autoOutreachByLeadLookup.byCapId.get(String(row.id)) ||
                        (rawEmail
                          ? autoOutreachByLeadLookup.byEmail.get(rawEmail.toLowerCase())
                          : null) ||
                        null;
                      const rowReplyIntent =
                        row.reply_intent ||
                        row.tool_config?.lastReplyIntent ||
                        row.tool_config?.replyIntent ||
                        linkedQueueRow?.reply_intent ||
                        '';
                      const rowReferredEmail =
                        row.referred_email ||
                        row.tool_config?.referredManagerEmail ||
                        row.tool_config?.referredEmail ||
                        linkedQueueRow?.referred_email ||
                        '';
                      const rowSmartReplyDraft =
                        row.smart_reply_draft ||
                        row.tool_config?.smartReplyDraft ||
                        linkedQueueRow?.smart_reply_draft ||
                        '';
                      const rowWarmupOrigin =
                        row.tool_config?.warmupOrigin || '';
                      const rowCustomMirrorRequested = Boolean(
                        row.tool_config?.customMirrorRequestedAt ||
                          linkedQueueRow?.custom_mirror_requested_at
                      );

                      return (
                        <React.Fragment key={row.id}>
                          <tr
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
                              <Link prefetch={false} style={S.navLink} href={`/admin/venue-reports?inviteKind=lead&inviteId=${encodeURIComponent(row.id)}#organizer-invites`}>
                                Prepare Organizer Invitation
                              </Link>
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
                                  <span style={S.annivBadge}>Demo Requested</span>
                                ) : null}
                                {rowCustomMirrorRequested ? (
                                  <span style={S.alertReadyPill}>Custom Mirror Requested</span>
                                ) : null}
                                {rowReplyIntent ? (
                                  <span
                                    data-testid={`captured-reply-intent-${row.id}`}
                                    style={S.channelReadyPill}
                                  >
                                    {`Intent: ${formatReplyIntentLabel(rowReplyIntent)}`}
                                  </span>
                                ) : null}
                                {rowWarmupOrigin ? (
                                  <span style={S.langPill}>{`Warmup: ${rowWarmupOrigin}`}</span>
                                ) : null}
                                {conversationTimeline.length > 0 ? (
                                  <span style={S.langPill}>
                                    {`${conversationTimeline.length} Thread Msg${
                                      conversationTimeline.length === 1 ? '' : 's'
                                    }`}
                                  </span>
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
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenFollowupLeadId((prev) => (prev === row.id ? '' : row.id))
                                    }
                                    style={{
                                      ...(isComposerOpen ? S.btnPrimaryActive : S.btnActionPrimary),
                                      padding: '4px 8px',
                                      fontSize: 11,
                                    }}
                                  >
                                    {isComposerOpen
                                      ? 'Close Direct Composer'
                                      : 'Send Direct Follow-Up (SMS / Email)'}
                                  </button>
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
                                    data-testid="copy-personalized-jaqk-link-btn"
                                    onClick={() =>
                                      handleCopy(
                                        `cap-jaqk-${row.id}`,
                                        buildPersonalizedProspectJaqkUrl({
                                          ...row,
                                          tracking_token: linkedQueueRow?.tracking_token || '',
                                        }),
                                        'Personalized JAQK Demo Link'
                                      )
                                    }
                                    style={{ ...S.btnActionPrimary, padding: '4px 8px', fontSize: 11 }}
                                  >
                                    {copiedKey === `cap-jaqk-${row.id}`
                                      ? 'Copied JAQK Link'
                                      : 'Copy JAQK Demo Link'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(followUpCopyKey, followUpNote, 'Founder Follow-Up Note')}
                                    style={{ ...S.btnAction, padding: '4px 8px', fontSize: 11 }}
                                  >
                                    {copiedKey === followUpCopyKey ? 'Copied' : 'Copy Follow-Up'}
                                  </button>
                                  {rowSmartReplyDraft ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleUseSmartReplyDraft(rowSmartReplyDraft, {
                                          capturedRow: row,
                                          queueRow: linkedQueueRow,
                                        })
                                      }
                                      data-testid={`captured-use-smart-reply-${row.id}`}
                                      style={{ ...S.btnEmerald, padding: '4px 8px', fontSize: 11 }}
                                    >
                                      Use Smart Reply Draft
                                    </button>
                                  ) : null}
                                  {rowReferredEmail && linkedQueueRow ? (
                                    <button
                                      type="button"
                                      disabled={Boolean(autoOutreachBusyIds[linkedQueueRow.id])}
                                      onClick={() =>
                                        void handleUpdateAutoOutreachItem(
                                          { ...linkedQueueRow, referred_email: rowReferredEmail },
                                          'queue_referral'
                                        )
                                      }
                                      data-testid={`captured-queue-referral-${row.id}`}
                                      style={{ ...S.btnActionPrimary, padding: '4px 8px', fontSize: 11 }}
                                    >
                                      Queue Referred Manager
                                    </button>
                                  ) : null}
                                </div>
                                {rowReferredEmail ? (
                                  <div style={{ fontSize: 11, color: '#5cc8fb', fontWeight: 700 }}>
                                    {`Referred Manager: ${rowReferredEmail}`}
                                  </div>
                                ) : null}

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

                          {(conversationTimeline.length > 0 || isComposerOpen || Boolean(rowSmartReplyDraft)) ? (
                            <tr>
                              <td
                                colSpan={7}
                                style={{
                                  padding: '12px 14px',
                                  background: '#06101e',
                                  borderBottom: '1px solid #264063',
                                }}
                              >
                                <div style={{ display: 'grid', gap: 12 }}>
                                  {/* CONVERSATION TIMELINE */}
                                  <div data-testid={`conversation-timeline-${row.id}`}>
                                    <div
                                      style={{
                                        fontSize: 11.5,
                                        fontWeight: 800,
                                        color: '#38bdf8',
                                        textTransform: 'uppercase',
                                        marginBottom: 8,
                                      }}
                                    >
                                      {`Conversation Timeline (${conversationTimeline.length})`}
                                    </div>
                                    {conversationTimeline.length === 0 ? (
                                      <div style={{ fontSize: 12.5, color: '#94a3b8' }}>
                                        No Inbound SMS Replies Or Outbound Follow-Ups Logged Yet For This Contact.
                                      </div>
                                    ) : (
                                      <div style={{ display: 'grid', gap: 6 }}>
                                        {conversationTimeline.map((entry) => (
                                          <div
                                            key={entry.id}
                                            style={{
                                              background:
                                                entry.direction === 'inbound'
                                                  ? 'rgba(244, 248, 255, 0.12)'
                                                  : '#0b192c',
                                              border:
                                                entry.direction === 'inbound'
                                                  ? '1px solid rgba(244, 248, 255, 0.4)'
                                                  : '1px solid #1e3a5f',
                                              padding: '8px 10px',
                                              display: 'grid',
                                              gap: 3,
                                            }}
                                          >
                                            <div
                                              style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                flexWrap: 'wrap',
                                                gap: 8,
                                                fontSize: 11,
                                                fontWeight: 800,
                                              }}
                                            >
                                              <span
                                                style={{
                                                  color:
                                                    entry.direction === 'inbound' ? '#bdd0e2' : '#38bdf8',
                                                }}
                                              >
                                                {entry.direction === 'inbound'
                                                  ? `Inbound ${entry.channel} Reply`
                                                  : `Outbound ${entry.channel} Follow-Up`}
                                              </span>
                                              {entry.timestamp ? (
                                                <span style={{ color: '#94a3b8' }}>{entry.timestamp}</span>
                                              ) : null}
                                            </div>
                                            {entry.subject ? (
                                              <div style={{ fontSize: 12, fontWeight: 800, color: '#f8fafc' }}>
                                                {`Subject: ${entry.subject}`}
                                              </div>
                                            ) : null}
                                            <div style={{ fontSize: 12.5, color: '#e2e8f0', lineHeight: 1.45 }}>
                                              {entry.text}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  {rowSmartReplyDraft ? (
                                    <div
                                      data-testid={`timeline-smart-reply-box-${row.id}`}
                                      style={{
                                        background: '#081526',
                                        border: '1px solid rgba(56, 189, 248, 0.45)',
                                        padding: '10px 12px',
                                        display: 'grid',
                                        gap: 6,
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: 'flex',
                                          flexWrap: 'wrap',
                                          alignItems: 'center',
                                          justifyContent: 'space-between',
                                          gap: 8,
                                        }}
                                      >
                                        <span
                                          style={{
                                            fontSize: 11.5,
                                            fontWeight: 800,
                                            color: '#38bdf8',
                                            textTransform: 'uppercase',
                                          }}
                                        >
                                          {`Smart Reply Draft${
                                            rowReplyIntent
                                              ? ` (${formatReplyIntentLabel(rowReplyIntent)})`
                                              : ''
                                          }`}
                                        </span>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleUseSmartReplyDraft(rowSmartReplyDraft, {
                                                capturedRow: row,
                                                queueRow: linkedQueueRow,
                                              })
                                            }
                                            style={{ ...S.btnActionPrimary, padding: '4px 10px', fontSize: 11.5 }}
                                          >
                                            Use Smart Reply Draft
                                          </button>
                                          {rowReferredEmail && linkedQueueRow ? (
                                            <button
                                              type="button"
                                              disabled={Boolean(autoOutreachBusyIds[linkedQueueRow.id])}
                                              onClick={() =>
                                                void handleUpdateAutoOutreachItem(
                                                  { ...linkedQueueRow, referred_email: rowReferredEmail },
                                                  'queue_referral'
                                                )
                                              }
                                              style={{ ...S.btnEmerald, padding: '4px 10px', fontSize: 11.5 }}
                                            >
                                              Queue Referred Manager
                                            </button>
                                          ) : null}
                                        </div>
                                      </div>
                                      <div style={{ fontSize: 12.5, color: '#e2e8f0', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                                        {rowSmartReplyDraft}
                                      </div>
                                    </div>
                                  ) : null}

                                  {/* INLINE SEND DIRECT FOLLOW-UP (SMS / EMAIL) COMPOSER */}
                                  {isComposerOpen ? (
                                    <form
                                      onSubmit={(e) => void handleSendDirectFollowup(e, row)}
                                      data-testid={`direct-followup-composer-${row.id}`}
                                      style={{
                                        background: '#0b192c',
                                        border: '1px solid #38bdf8',
                                        padding: 12,
                                        display: 'grid',
                                        gap: 8,
                                        minWidth: 0,
                                        maxWidth: '100%',
                                      }}
                                    >
                                      <div style={{ fontSize: 12, fontWeight: 800, color: '#f8fafc' }}>
                                        Send Direct Follow-Up (SMS / Email) - 2FA Authenticated
                                      </div>
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                        <select
                                          value={activeDraft.channel}
                                          onChange={(e) =>
                                            updateFollowupDraft(row.id, { channel: e.target.value }, row)
                                          }
                                          aria-label="Follow-Up Delivery Channel"
                                          style={{ ...S.select, fontSize: '16px' }}
                                        >
                                          <option value="sms">
                                            {`SMS Channel (${rawPhone || 'Phone Required'})`}
                                          </option>
                                          <option value="email">
                                            {`Email Channel (${rawEmail || 'Email Required'})`}
                                          </option>
                                        </select>

                                        {activeDraft.channel === 'email' ? (
                                          <input
                                            type="text"
                                            value={activeDraft.subject}
                                            onChange={(e) =>
                                              updateFollowupDraft(row.id, { subject: e.target.value }, row)
                                            }
                                            placeholder="Follow-Up Email Subject"
                                            aria-label="Follow-Up Email Subject"
                                            style={{
                                              ...S.searchInput,
                                              fontSize: '16px',
                                              minWidth: 0,
                                              maxWidth: '100%',
                                            }}
                                          />
                                        ) : null}
                                      </div>

                                      <textarea
                                        rows={3}
                                        value={activeDraft.message}
                                        onChange={(e) =>
                                          updateFollowupDraft(row.id, { message: e.target.value }, row)
                                        }
                                        placeholder="Write Direct Personalized Follow-Up Message"
                                        aria-label="Direct Follow-Up Message"
                                        style={{ ...S.draftTextarea, fontSize: '16px' }}
                                      />

                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                        <button
                                          type="submit"
                                          disabled={isSendingFollowup}
                                          style={S.btnPrimary}
                                        >
                                          {isSendingFollowup
                                            ? 'Sending Follow-Up...'
                                            : `Send Direct ${activeDraft.channel.toUpperCase()} Follow-Up`}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setOpenFollowupLeadId('')}
                                          style={S.btnGhost}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </form>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </React.Fragment>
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
                          <td style={{ ...S.td, fontWeight: 700, color: '#5cc8fb' }}>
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
                            {room.venueId && !room.isClaimed && !room.commanderEnabled ? (
                              <Link prefetch={false} style={S.navLink} href={`/admin/venue-reports?inviteKind=venue&inviteId=${encodeURIComponent(room.venueId)}#organizer-invites`}>
                                Prepare Organizer Invitation
                              </Link>
                            ) : null}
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
                        <td style={{ ...S.td, fontWeight: 800, color: '#f4f8ff' }}>{row.authUsers}</td>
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
                        <td style={{ ...S.td, color: '#5cc8fb', fontWeight: 700 }}>{r.converted}</td>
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
                        <td style={{ ...S.td, color: '#5cc8fb' }}>{r.socialCaptured}</td>
                        <td style={S.td}>{`${r.capturePct}%`}</td>
                        <td style={{ ...S.td, color: '#38bdf8' }}>{r.funnelCaptures}</td>
                        <td style={{ ...S.td, color: '#5cc8fb' }}>{r.step2Enriched}</td>
                        <td style={{ ...S.td, color: '#00d4ff', fontWeight: 700 }}>{r.qrTableScans}</td>
                        <td style={{ ...S.td, color: '#f4f8ff', fontWeight: 700 }}>{r.convertedUsersCount}</td>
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
    background: 'rgba(244, 248, 255, 0.18)',
    color: '#5cc8fb',
    border: '1px solid rgba(244, 248, 255, 0.45)',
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
    color: '#5cc8fb',
    border: '1px solid rgba(92, 200, 251, 0.45)',
    borderRadius: 0,
    padding: '7px 12px',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  anniversaryBtnActive: {
    background: 'rgba(244, 248, 255, 0.24)',
    color: '#f8fafc',
    border: '1px solid #f4f8ff',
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
    background: 'rgba(244, 248, 255, 0.1)',
    border: '1px solid rgba(244, 248, 255, 0.4)',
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
    background: 'rgba(244, 248, 255, 0.16)',
    color: '#a5dcfb',
    border: '1px solid rgba(244, 248, 255, 0.4)',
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
    background: 'rgba(244, 248, 255, 0.08)',
    borderLeft: '3px solid #5cc8fb',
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
    background: 'rgba(244, 248, 255, 0.2)',
    color: '#5cc8fb',
    border: '1px solid #f4f8ff',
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
    background: 'rgba(244, 248, 255, 0.18)',
    color: '#a5dcfb',
    border: '1px solid rgba(244, 248, 255, 0.45)',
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
    background: 'rgba(244, 248, 255, 0.2)',
    color: '#5cc8fb',
    border: '1px solid #f4f8ff',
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
    background: 'rgba(244, 248, 255, 0.16)',
    border: '1px solid rgba(244, 248, 255, 0.5)',
    color: '#e0f2fe',
    borderRadius: 0,
    padding: '12px 16px',
    marginBottom: 16,
    fontSize: 13,
  },
};
