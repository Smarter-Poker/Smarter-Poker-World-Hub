import PageOneGaps from '../src/components/seo/PageOneGaps';
import pageOneGaps from '../src/content/seo/pageOneGaps/freerolls.mjs';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import QRCodeCore from 'qrcode/lib/core/qrcode.js';
import SEOHead from '../src/components/seo/SEOHead';
import SmarterAccountUnlockGate from '../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../src/components/seo/NextStepSessionChain';
import AiQuickAnswerBox from '../src/components/seo/AiQuickAnswerBox';
import SmarterExitIntentOffer from '../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../src/components/seo/SmarterScheduleAlertBar';
import { openQuickSignup } from '../src/components/seo/SmarterQuickSignupSheet';
import SmarterSeoMasthead from '../src/components/seo/SmarterSeoMasthead';
import UniversalHeader from '../src/components/ui/UniversalHeader';
import { freerollEventSchema } from '../src/lib/seo/hubPageSchema';
import { fitMetaDescription } from '../src/lib/seo/titleFit.js';
import { trackSeoFunnelEvent } from '../src/lib/seo/seoFunnelTelemetry';
import { FREE_BUY_SCHEDULE, FREE_BUY_GAME, FREE_BUY_SUMMARY, freeBuyPrizeLabel } from '../src/lib/freerolls/freeBuySchedule.mjs';
import { buildFreerollGoogleCalendarUrl } from '../src/lib/poker-near-me/calendarExport.mjs';
import { setPublicSeoHtmlCache } from '../src/lib/seo/edgeCacheHeaders.mjs';
import { safeImageUrl } from '../src/lib/security/imageHosts.js';
import { supabase } from '../src/lib/supabase';
import { getFreshAccessToken } from '../src/lib/authUtils';
import {
  Bell,
  Trophy, 
  Calendar, 
  Clock, 
  ShieldCheck, 
  CheckCircle2, 
  Sparkles, 
  Zap, 
  Smartphone, 
  ChevronDown, 
  ExternalLink,
  Users,
  Coins,
  Award,
  MapPin,
  Search
} from 'lucide-react';

const DAILY_SCHEDULE = FREE_BUY_SCHEDULE.map((ev) => ({
  time: ev.time,
  hour: ev.hour,
  minute: ev.minute,
  title: ev.name,
  game: FREE_BUY_GAME,
  format: 'Multi-Table Tournament',
  prize: freeBuyPrizeLabel(ev),
  startingStack: '3,000 Chips',
  tier: 'Open To All Players',
  status: 'Daily Event',
}));

const FREEROLL_SPOTS_KEY = 'sp_saved_spots_v1';

function getStoredFreerollAccessToken() {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    if (!storage) return null;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        const token =
          parsed?.access_token ||
          parsed?.currentSession?.access_token ||
          parsed?.session?.access_token ||
          null;
        if (typeof token === 'string' && token.trim().length > 10) {
          return token.trim();
        }
      } catch (_) {
        /* ignore malformed JSON */
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') {
          try {
            const parsed = JSON.parse(raw);
            const token =
              parsed?.access_token ||
              parsed?.currentSession?.access_token ||
              parsed?.session?.access_token ||
              null;
            if (typeof token === 'string' && token.trim().length > 10) {
              return token.trim();
            }
          } catch (_) {
            /* ignore malformed JSON */
          }
        }
      }
    }
  } catch (_) {
    return null;
  }
  return null;
}

function hasStoredFreerollAuth() {
  if (getStoredFreerollAccessToken()) return true;
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.localStorage;
    if (!storage) return false;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        if (parsed && (parsed.access_token || parsed.user)) return true;
      } catch (_) {
        if (explicit.length > 10) return true;
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') return true;
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export function buildFreerollReminderSpot(ev, nowDate = new Date()) {
  const title = String(ev?.title || ev?.name || 'Daily Freeroll').trim();
  const timeLabel = String(ev?.time || 'Daily CT').trim();
  const slug = `${title}-${timeLabel}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const nextIso = new Date(nowDate.getTime() + 60 * 60 * 1000).toISOString();
  const eventDate = nextIso.slice(0, 10);
  return {
    id: `freeroll-reminder-${slug || 'daily'}`,
    kind: 'freeroll-reminder',
    toolSlug: 'freeroll-reminder',
    toolName: `${title} Reminder`,
    label: `${title} (${timeLabel})`,
    summaryText: `Remind Me Before ${title} (${timeLabel} - Free Buy, 3,000 Starting Chips) On Smarter.Poker Club Arena.`,
    eventDate,
    startDate: nextIso,
    seriesName: 'Smarter.Poker Daily Freerolls',
    venue: 'Smarter.Poker Club Arena',
    path: '/freerolls',
    url: '/freerolls',
    savedAt: nowDate.toISOString(),
  };
}

export function persistFreerollReminderSpot(ev) {
  const entry = buildFreerollReminderSpot(ev);
  if (typeof window === 'undefined') return entry;
  try {
    const raw = window.localStorage.getItem(FREEROLL_SPOTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const next = [entry, ...list.filter((item) => item && item.id !== entry.id)].slice(0, 25);
    window.localStorage.setItem(FREEROLL_SPOTS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('sp:saved-spots-updated', { detail: { count: next.length, entry } }));
  } catch (_) {
    /* ignore storage restrictions */
  }
  return entry;
}

const FREEROLLS_FAQS = [
  {
    question: 'Are Smarter.Poker Daily Freerolls Really 100% Free To Enter?',
    answer: 'Yes. All Smarter.Poker Daily Freerolls require zero entry fees, zero buy-in tokens, and zero financial deposit. You can register with a free account and start playing immediately without ever submitting payment details.',
  },
  {
    question: 'When Do The Daily Freerolls Run And What Can I Win?',
    answer: 'Five Free Buy No-Limit Hold\'em tournaments start every day at 12:30 AM, 8:30 AM, 12:30 PM, 4:30 PM and 8:30 PM Central, each with zero buy-in and 3,000 starting chips. The 8:30 AM Morning event guarantees 250 chips and the 4:30 PM Afternoon event guarantees 500 chips. Prizes are paid in club chips, which have no cash value.',
  },
  {
    question: 'Do I Need To Download Bulky Software To Play In The Freerolls?',
    answer: 'No. The entire Smarter.Poker platform and Club Arena tournament engine run natively in any modern web browser across desktop and mobile devices. You do not need to install 200MB executable client downloads.',
  },
  {
    question: 'Can I Play Daily Freerolls On An iPhone, iPad, Or Android Device?',
    answer: 'Yes. Smarter.Poker is fully responsive and optimized for mobile touchscreens, tablets, laptops, and desktop computers. You can register and compete on your mobile device through your standard browser or mobile web app.',
  },
  {
    question: 'What Poker Formats And Game Types Are Played In The Freerolls?',
    answer: 'Every daily freeroll is a No-Limit Texas Hold\'em multi-table tournament with 3,000 starting chips.',
  },
  {
    question: 'Is Diamond Arena Open?',
    answer: 'Funded Diamond games are not open for play yet. Diamond Arena membership and VIP eligibility do not establish that games are available. Check the current lobby and official rules before entering any event.',
  },
];

function NextFreerollCountdown({ onRemindNext, remindedNext }) {
  const [countdown, setCountdown] = useState(null);

  useEffect(() => {
    function updateCountdown() {
      const now = new Date();
      const chicagoStr = now.toLocaleString('en-US', { timeZone: 'America/Chicago' });
      const chicagoNow = new Date(chicagoStr);

      const events = FREE_BUY_SCHEDULE.map((ev) => ({
        hour: ev.hour,
        minute: ev.minute,
        title: ev.guaranteeChips > 0 ? `${ev.name} (${ev.guaranteeChips} Chips GTD)` : ev.name,
      }));

      let nextEvent = null;
      let targetDate = null;

      for (const ev of events) {
        const candidate = new Date(chicagoNow);
        candidate.setHours(ev.hour, ev.minute, 0, 0);
        if (candidate > chicagoNow) {
          nextEvent = ev;
          targetDate = candidate;
          break;
        }
      }

      if (!nextEvent) {
        nextEvent = events[0];
        targetDate = new Date(chicagoNow);
        targetDate.setDate(targetDate.getDate() + 1);
        targetDate.setHours(nextEvent.hour, nextEvent.minute, 0, 0);
      }

      const diffMs = targetDate - chicagoNow;
      const totalSec = Math.max(0, Math.floor(diffMs / 1000));
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;
      const isRegOpen = totalSec <= 3600;

      setCountdown({
        title: nextEvent.title,
        hours: String(hours).padStart(2, '0'),
        minutes: String(minutes).padStart(2, '0'),
        seconds: String(seconds).padStart(2, '0'),
        isRegOpen,
      });
    }

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, []);

  if (!countdown) {
    return (
      <div style={{
        marginTop: '28px',
        padding: '16px 24px',
        backgroundColor: '#101924',
        border: '1px solid #1E2D3D',
        borderRadius: 0,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '12px',
      }}>
        <Clock size={18} color="#4E9CFF" />
        <span style={{ fontSize: '14px', color: '#BACCDD', fontWeight: 600 }}>
          Daily Freerolls Schedule: 12:30 AM, 8:30 AM, 12:30 PM, 4:30 PM, 8:30 PM CT
        </span>
      </div>
    );
  }

  return (
    <div style={{
      marginTop: '28px',
      padding: '18px 24px',
      backgroundColor: countdown.isRegOpen ? 'rgba(244, 248, 255, 0.08)' : '#101924',
      border: countdown.isRegOpen ? '1px solid rgba(244, 248, 255, 0.4)' : '1px solid #1E2D3D',
      borderRadius: 0,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: '16px',
      maxWidth: '720px',
      margin: '28px auto 0',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{
          display: 'inline-block',
          width: '10px',
          height: '10px',
          borderRadius: 0,
          backgroundColor: countdown.isRegOpen ? '#5CC8FB' : '#4E9CFF',
          boxShadow: countdown.isRegOpen ? '0 0 10px #F4F8FF' : '0 0 6px #4E9CFF',
        }} />
        <span style={{ fontSize: '13px', fontWeight: 700, color: countdown.isRegOpen ? '#F4F8FF' : '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {countdown.isRegOpen ? 'Registration Open' : 'Next Freeroll'}
        </span>
      </div>

      <div style={{ fontSize: '15px', fontWeight: 700, color: '#FFFFFF' }}>
        {countdown.title}
      </div>

      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        backgroundColor: '#0D1620',
        padding: '6px 14px',
        borderRadius: 0,
        border: '1px solid #1E2D3D',
        fontFamily: 'monospace',
        fontSize: '16px',
        fontWeight: 800,
        color: countdown.isRegOpen ? '#F4F8FF' : '#4E9CFF',
      }}>
        <span>{countdown.hours}h</span>
        <span>:</span>
        <span>{countdown.minutes}m</span>
        <span>:</span>
        <span>{countdown.seconds}s</span>
      </div>

      <a
        href="/hub/club-arena?mode=tournament"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '8px 16px',
          borderRadius: 0,
          backgroundColor: countdown.isRegOpen ? '#F4F8FF' : '#1877F2',
          color: countdown.isRegOpen ? '#0B1118' : '#FFFFFF',
          fontSize: '13px',
          fontWeight: 700,
          textDecoration: 'none',
        }}
      >
        <span>Register In Lobby</span>
        <ExternalLink size={14} />
      </a>

      {typeof onRemindNext === 'function' && (
        <button
          type="button"
          data-testid="freeroll-next-remind-btn"
          onClick={() => onRemindNext({ title: countdown.title, time: 'Next Daily Start' })}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 14px',
            borderRadius: 0,
            backgroundColor: remindedNext ? 'rgba(244, 248, 255, 0.14)' : 'rgba(56, 189, 248, 0.12)',
            border: remindedNext ? '1px solid #F4F8FF' : '1px solid #38bdf8',
            color: remindedNext ? '#F4F8FF' : '#38bdf8',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Bell size={14} />
          <span>{remindedNext ? 'Reminder Saved' : 'Remind Me'}</span>
        </button>
      )}
    </div>
  );
}

function formatCutoffCountdown(targetIso, nowMs) {
  if (!targetIso || !nowMs) return null;
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return null;
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) return 'Qualification Cutoff Reached';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h Left To Qualify`;
  if (hours > 0) return `${hours}h ${mins}m Left To Qualify`;
  return `${Math.max(1, mins)}m Left To Qualify`;
}

function formatScheduledDateTime(isoStr) {
  if (!isoStr) return 'Date TBA';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return 'Date TBA';
  try {
    return dt.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch (_) {
    return dt.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function formatLiveStatusBadge(status) {
  const s = String(status || 'upcoming').toLowerCase();
  if (s === 'running') return { label: 'Live Now', color: '#F4F8FF', bg: 'rgba(244, 248, 255, 0.14)', border: 'rgba(244, 248, 255, 0.45)' };
  if (s === 'qualifying') return { label: 'Qualifying Open', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.45)' };
  if (s === 'closed') return { label: 'Roster Locked', color: '#BACCDD', bg: 'rgba(186, 204, 221, 0.12)', border: 'rgba(186, 204, 221, 0.35)' };
  return { label: 'Upcoming', color: '#4E9CFF', bg: 'rgba(78, 156, 255, 0.14)', border: 'rgba(78, 156, 255, 0.4)' };
}

function formatBadgeStyle(tier) {
  if (tier === 'gold') {
    return {
      color: '#4E9CFF',
      bg: 'rgba(78, 156, 255, 0.14)',
      border: 'rgba(78, 156, 255, 0.45)',
    };
  }
  if (tier === 'green') {
    return {
      color: '#F4F8FF',
      bg: 'rgba(244, 248, 255, 0.14)',
      border: 'rgba(244, 248, 255, 0.45)',
    };
  }
  return {
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.45)',
  };
}

const createIsoQrCode =
  typeof QRCodeCore?.create === 'function'
    ? (text, opts) => QRCodeCore.create(text, opts)
    : (text, opts) => QRCodeCore.default.create(text, opts);

function FreerollQrCodeSvg({ payload, size = 148 }) {
  const svgModel = useMemo(() => {
    const clean = String(payload || '').trim();
    if (!clean) return null;
    try {
      const qr = createIsoQrCode(clean, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const quiet = 4;
      const total = count + quiet * 2;
      const parts = [];
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.modules.get(r, c)) {
            parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
          }
        }
      }
      return { total, pathData: parts.join('') };
    } catch (_) {
      return null;
    }
  }, [payload]);

  if (!svgModel) return null;

  return (
    <svg
      role="img"
      aria-label={`QR Check-In Pass ${payload}`}
      data-testid="wh-qr-pass-svg"
      width={size}
      height={size}
      viewBox={`0 0 ${svgModel.total} ${svgModel.total}`}
      shapeRendering="crispEdges"
      style={{
        display: 'block',
        backgroundColor: '#FFFFFF',
        border: '1px solid #233547',
        borderRadius: 0,
        marginBottom: '8px',
      }}
    >
      <rect width={svgModel.total} height={svgModel.total} fill="#FFFFFF" />
      <path d={svgModel.pathData} fill="#0B1118" />
    </svg>
  );
}

function sanitizeSponsorHref(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return null;
}

function sendSponsorBeacon(freerollId, metric, { keepalive = false } = {}) {
  if (!freerollId || typeof fetch !== 'function') return;
  try {
    fetch(`/api/commander/freerolls/${encodeURIComponent(freerollId)}/sponsor-metric`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric }),
      ...(keepalive ? { keepalive: true } : {}),
    }).catch(() => {});
  } catch (_) {
    /* best-effort sponsor metric beacon */
  }
}

function formatRsvpStatusLabel(status) {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'confirmed' || s === 'going' || s === 'yes') {
    return { label: 'RSVP: Confirmed', color: '#F4F8FF', bg: 'rgba(244, 248, 255, 0.14)', border: 'rgba(244, 248, 255, 0.45)' };
  }
  if (s === 'declined' || s === 'no' || s === 'cancelled') {
    return { label: 'RSVP: Declined', color: '#BACCDD', bg: 'rgba(186, 204, 221, 0.12)', border: 'rgba(186, 204, 221, 0.35)' };
  }
  const titled = s.charAt(0).toUpperCase() + s.slice(1);
  return { label: `RSVP: ${titled}`, color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.45)' };
}

function MyCrossClubFreerollsSection() {
  const [hasSession, setHasSession] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [cards, setCards] = useState([]);
  const [badges, setBadges] = useState([]);
  const [summary, setSummary] = useState(null);
  const [openQrId, setOpenQrId] = useState(null);
  const [retryTick, setRetryTick] = useState(0);

  const loadProgress = useCallback(async (explicitToken, signal) => {
    let token = explicitToken || null;
    if (!token) {
      try {
        token = (await getFreshAccessToken()) || null;
      } catch (_) {
        token = null;
      }
    }
    if (!token) {
      token = getStoredFreerollAccessToken();
    }
    if (!token) {
      setHasSession(false);
      setSessionExpired(false);
      setError(null);
      setCards([]);
      setBadges([]);
      setSummary(null);
      setLoading(false);
      return;
    }

    setHasSession(true);
    setSessionExpired(false);
    setError(null);
    setLoading(true);

    const requestWithToken = async (bearerToken) => {
      return fetch('/api/freerolls/my-progress', {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
        ...(signal ? { signal } : {}),
      });
    };

    try {
      let res = await requestWithToken(token);

      // Single refreshSession() retry on 401 before flagging expired session
      if (res.status === 401 && supabase?.auth?.refreshSession) {
        try {
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
          const freshToken = !refreshErr ? refreshed?.session?.access_token : null;
          if (freshToken && freshToken !== token) {
            res = await requestWithToken(freshToken);
          }
        } catch (_) {
          /* refresh failed, fall through to sessionExpired UI */
        }
      }

      if (signal?.aborted) return;

      if (res.status === 401) {
        setSessionExpired(true);
        setCards([]);
        setBadges([]);
        setSummary(null);
        return;
      }

      if (!res.ok) {
        setError('Unable To Load Your Cross-Club Freeroll Progress Right Now.');
        setCards([]);
        setBadges([]);
        setSummary(null);
        return;
      }

      const payload = await res.json();
      if (signal?.aborted) return;
      const data = payload?.data || null;
      if (!data) {
        setError('Unexpected Response While Loading Your Freeroll Progress.');
        setCards([]);
        setBadges([]);
        setSummary(null);
        return;
      }
      setCards(Array.isArray(data.freerolls) ? data.freerolls : []);
      setBadges(Array.isArray(data.badges) ? data.badges : []);
      setSummary(data.summary || null);
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      setError('Network Error Loading Your Cross-Club Freeroll Progress.');
      setCards([]);
      setBadges([]);
      setSummary(null);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    loadProgress(null, controller?.signal);

    let subscription = null;
    if (supabase?.auth?.onAuthStateChange) {
      try {
        const authSub = supabase.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') {
            setHasSession(false);
            setSessionExpired(false);
            setError(null);
            setCards([]);
            setBadges([]);
            setSummary(null);
            return;
          }
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            if (session?.access_token) {
              loadProgress(session.access_token);
            }
          }
        });
        subscription = authSub?.data?.subscription || null;
      } catch (_) {
        subscription = null;
      }
    }

    return () => {
      if (controller) controller.abort();
      if (subscription && typeof subscription.unsubscribe === 'function') {
        subscription.unsubscribe();
      }
    };
  }, [loadProgress, retryTick]);

  if (!hasSession && !sessionExpired) return null;

  return (
    <section
      id="my-free-rolls"
      aria-label="My Free Rolls Across All Clubs"
      data-testid="wh-my-freerolls-section"
      style={{
        marginBottom: '48px',
        padding: '24px',
        backgroundColor: '#101924',
        border: '1px solid #233547',
        borderRadius: 0,
        scrollMarginTop: '80px',
      }}
    >
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        flexWrap: 'wrap',
        gap: '14px',
        marginBottom: '18px',
      }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#F4F8FF', fontSize: '12px', fontWeight: 700, letterSpacing: '0.04em', marginBottom: '6px' }}>
            <Award size={15} color="#F4F8FF" />
            <span>PLAYER CROSS-CLUB DASHBOARD</span>
          </div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#FFFFFF', margin: '0 0 6px' }}>
            My Free Rolls Across All Clubs
          </h2>
          <p style={{ color: '#8BA5C2', fontSize: '14px', margin: 0 }}>
            Track Live Qualification Progress, Table Assignments, Achievement Badges, And QR Check-In Passes Across Every Listed Club Commander Room.
          </p>
        </div>

        {summary && (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{
              padding: '8px 14px',
              backgroundColor: '#0B1118',
              border: '1px solid #1E2D3D',
              borderRadius: 0,
            }}>
              <div style={{ fontSize: '11px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Active Qualifiers</div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#4E9CFF' }}>{Number(summary.active_count) || 0}</div>
            </div>
            <div style={{
              padding: '8px 14px',
              backgroundColor: '#0B1118',
              border: '1px solid #1E2D3D',
              borderRadius: 0,
            }}>
              <div style={{ fontSize: '11px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total Qualified</div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#F4F8FF' }}>{Number(summary.total_qualified) || 0}</div>
            </div>
          </div>
        )}
      </div>

      {/* Player Achievement Badges */}
      {badges.length > 0 && (
        <div
          data-testid="wh-my-freerolls-badges"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '18px',
            padding: '12px 14px',
            backgroundColor: '#0D1620',
            border: '1px solid #1B2939',
            borderRadius: 0,
          }}
        >
          {badges.map((badge) => {
            const bStyle = formatBadgeStyle(badge.tier);
            return (
              <span
                key={badge.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: 0,
                  backgroundColor: bStyle.bg,
                  border: `1px solid ${bStyle.border}`,
                  color: bStyle.color,
                  fontSize: '12px',
                  fontWeight: 700,
                }}
              >
                <Sparkles size={13} />
                <span>{badge.label}</span>
                {badge.detail && (
                  <span style={{ color: '#BACCDD', fontWeight: 600 }}>
                    ({badge.detail})
                  </span>
                )}
              </span>
            );
          })}
        </div>
      )}

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '20px',
            backgroundColor: '#0D1620',
            border: '1px solid #1E2D3D',
            borderRadius: 0,
            color: '#8BA5C2',
            fontSize: '14px',
            textAlign: 'center',
          }}
        >
          Loading Your Cross-Club Freeroll Progress...
        </div>
      ) : sessionExpired ? (
        <div
          role="alert"
          data-testid="wh-my-freerolls-session-expired"
          style={{
            padding: '20px',
            backgroundColor: '#0D1620',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ color: '#EBF3FC', fontSize: '14px' }}>
            Your Session Expired. Sign In Again Or Retry To View Your Cross-Club Freeroll Progress And QR Passes.
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="wh-my-freerolls-retry-btn"
              onClick={() => setRetryTick((n) => n + 1)}
              style={{
                padding: '9px 14px',
                borderRadius: 0,
                backgroundColor: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#38bdf8',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Retry Session
            </button>
            <button
              type="button"
              onClick={() => openQuickSignup({ unlockKey: 'my-freerolls-reauth', source: 'freerolls-dashboard', redirectPath: '/freerolls' })}
              style={{
                padding: '9px 14px',
                borderRadius: 0,
                backgroundColor: '#1877F2',
                border: '1px solid #1877F2',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Sign In
            </button>
          </div>
        </div>
      ) : error ? (
        <div
          role="alert"
          data-testid="wh-my-freerolls-error"
          style={{
            padding: '20px',
            backgroundColor: '#0D1620',
            border: '1px solid rgba(78, 156, 255, 0.45)',
            borderRadius: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ color: '#EBF3FC', fontSize: '14px' }}>{error}</div>
          <button
            type="button"
            data-testid="wh-my-freerolls-retry-btn"
            onClick={() => setRetryTick((n) => n + 1)}
            style={{
              padding: '9px 14px',
              borderRadius: 0,
              backgroundColor: '#1877F2',
              border: '1px solid #1877F2',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : cards.length === 0 ? (
        <div
          data-testid="wh-my-freerolls-empty"
          style={{
            padding: '20px',
            backgroundColor: '#0D1620',
            border: '1px solid #1E2D3D',
            borderRadius: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ color: '#BACCDD', fontSize: '14px' }}>
            You Have No Active Club Commander Freeroll Qualifiers Yet. Play Live Sessions At Any Listed Room To Track Automatic Progress Here.
          </div>
          <Link
            href="/hub/poker-near-me/lobby"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 14px',
              borderRadius: 0,
              backgroundColor: '#1877F2',
              color: '#FFFFFF',
              textDecoration: 'none',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            <MapPin size={14} />
            <span>Browse Listed Clubs</span>
          </Link>
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
          gap: '16px',
        }}>
          {cards.map((card) => {
            const pct = Math.min(100, Math.max(0, Number(card.pct_complete) || 0));
            const cityState = [card.venue_city, card.venue_state].filter(Boolean).join(', ');
            const hasSeat = card.seat_draw_table != null || card.seat_draw_seat != null;
            const qrVisible = openQrId === card.freeroll_id;
            const statusLabel = card.is_qualified
              ? (card.is_alternate ? 'Qualified Alternate' : 'Qualified')
              : `${pct}% Complete`;
            const statusColor = card.is_qualified ? '#F4F8FF' : '#38bdf8';

            return (
              <article
                key={card.freeroll_id}
                data-testid={`wh-my-freeroll-card-${card.freeroll_id}`}
                style={{
                  backgroundColor: '#0D1620',
                  border: card.is_qualified ? '1px solid rgba(244, 248, 255, 0.4)' : '1px solid #1E2D3D',
                  borderRadius: 0,
                  padding: '18px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '12px',
                  minWidth: 0,
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#EBF3FC' }}>{card.venue_name}</div>
                      {cityState && (
                        <div style={{ fontSize: '12px', color: '#7E9BB8' }}>{cityState}</div>
                      )}
                    </div>
                    <span style={{
                      padding: '4px 10px',
                      borderRadius: 0,
                      backgroundColor: card.is_qualified ? 'rgba(244, 248, 255, 0.14)' : 'rgba(56, 189, 248, 0.14)',
                      border: card.is_qualified ? '1px solid rgba(244, 248, 255, 0.45)' : '1px solid rgba(56, 189, 248, 0.45)',
                      color: statusColor,
                      fontSize: '11px',
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                    }}>
                      {statusLabel}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#FFFFFF', margin: '0 0 6px', lineHeight: 1.3 }}>
                    {card.freeroll_name}
                  </h3>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontSize: '12px', color: '#BACCDD', marginBottom: '10px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <Clock size={13} color="#4E9CFF" />
                      <span>{formatScheduledDateTime(card.scheduled_date)}</span>
                    </span>
                    {Number(card.effective_prize_pool) > 0 && (
                      <span style={{ fontWeight: 800, color: '#F4F8FF' }}>
                        ${Number(card.effective_prize_pool).toLocaleString('en-US')} Pool
                      </span>
                    )}
                  </div>

                  {/* Live Progress Bar */}
                  <div style={{ marginBottom: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#8BA5C2', marginBottom: '5px' }}>
                      <span>
                        {card.qualification_type === 'tournament_points'
                          ? `${card.points_earned} / ${card.threshold} Points`
                          : `${card.hours_logged} / ${card.threshold} Hours`}
                      </span>
                      <span style={{ fontWeight: 700, color: statusColor }}>{pct}%</span>
                    </div>
                    <div style={{ width: '100%', height: '8px', backgroundColor: '#162332', border: '1px solid #1E2D3D', borderRadius: 0, overflow: 'hidden' }}>
                      <div style={{
                        width: `${pct}%`,
                        height: '100%',
                        backgroundColor: card.is_qualified ? '#F4F8FF' : '#38bdf8',
                      }} />
                    </div>
                  </div>

                  {/* Self-Scoped Alternate Call Alert */}
                  {card.alternate_call_active && (
                    <div
                      role="alert"
                      data-testid={`wh-alternate-call-${card.freeroll_id}`}
                      style={{
                        marginBottom: '10px',
                        padding: '8px 12px',
                        backgroundColor: 'rgba(244, 248, 255, 0.14)',
                        border: '1px solid #F4F8FF',
                        borderRadius: 0,
                        color: '#F4F8FF',
                        fontSize: '12px',
                        fontWeight: 800,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '6px',
                      }}
                    >
                      <span>On The Clock: Report To Podium</span>
                      {card.alternate_call_expires_at && (
                        <span style={{ color: '#EBF3FC', fontWeight: 700 }}>
                          Until {formatScheduledDateTime(card.alternate_call_expires_at)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Assigned Seat Draw + Attendance / RSVP / Feeder + Streak / Bonus Chips */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {hasSeat && (
                      <span
                        data-testid={`wh-seat-draw-${card.freeroll_id}`}
                        style={{
                          padding: '4px 9px',
                          backgroundColor: 'rgba(244, 248, 255, 0.14)',
                          border: '1px solid rgba(244, 248, 255, 0.45)',
                          borderRadius: 0,
                          color: '#F4F8FF',
                          fontSize: '12px',
                          fontWeight: 800,
                        }}
                      >
                        Table {card.seat_draw_table ?? 'TBA'} · Seat {card.seat_draw_seat ?? 'TBA'}
                      </span>
                    )}
                    {card.checked_in ? (
                      <span
                        data-testid={`wh-attendance-badge-${card.freeroll_id}`}
                        style={{
                          padding: '4px 9px',
                          backgroundColor: 'rgba(244, 248, 255, 0.14)',
                          border: '1px solid rgba(244, 248, 255, 0.45)',
                          borderRadius: 0,
                          color: '#F4F8FF',
                          fontSize: '11px',
                          fontWeight: 800,
                        }}
                      >
                        Checked In
                      </span>
                    ) : card.attendance_status === 'registered' ? (
                      <span
                        data-testid={`wh-attendance-badge-${card.freeroll_id}`}
                        style={{
                          padding: '4px 9px',
                          backgroundColor: 'rgba(56, 189, 248, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          borderRadius: 0,
                          color: '#38bdf8',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        Registered
                      </span>
                    ) : null}
                    {card.rsvp_status && (() => {
                      const rsvp = formatRsvpStatusLabel(card.rsvp_status);
                      if (!rsvp) return null;
                      return (
                        <span
                          data-testid={`wh-rsvp-badge-${card.freeroll_id}`}
                          style={{
                            padding: '4px 9px',
                            backgroundColor: rsvp.bg,
                            border: `1px solid ${rsvp.border}`,
                            borderRadius: 0,
                            color: rsvp.color,
                            fontSize: '11px',
                            fontWeight: 700,
                          }}
                        >
                          {rsvp.label}
                        </span>
                      );
                    })()}
                    {card.advanced_to_freeroll_id ? (
                      <a
                        href={`/commander/freerolls/public/${encodeURIComponent(card.advanced_to_freeroll_id)}`}
                        data-testid={`wh-feeder-pill-${card.freeroll_id}`}
                        style={{
                          padding: '4px 9px',
                          backgroundColor: 'rgba(244, 248, 255, 0.14)',
                          border: '1px solid rgba(244, 248, 255, 0.45)',
                          borderRadius: 0,
                          color: '#F4F8FF',
                          fontSize: '11px',
                          fontWeight: 800,
                          textDecoration: 'none',
                        }}
                      >
                        Advanced To Championship
                      </a>
                    ) : card.feeder_target_freeroll_id ? (
                      <a
                        href={`/commander/freerolls/public/${encodeURIComponent(card.feeder_target_freeroll_id)}`}
                        data-testid={`wh-feeder-pill-${card.freeroll_id}`}
                        style={{
                          padding: '4px 9px',
                          backgroundColor: 'rgba(78, 156, 255, 0.14)',
                          border: '1px solid rgba(78, 156, 255, 0.45)',
                          borderRadius: 0,
                          color: '#4E9CFF',
                          fontSize: '11px',
                          fontWeight: 700,
                          textDecoration: 'none',
                        }}
                      >
                        Feeder Qualifier
                      </a>
                    ) : null}
                    {Number(card.streak_weeks) > 0 && (
                      <span style={{
                        padding: '4px 9px',
                        backgroundColor: 'rgba(78, 156, 255, 0.14)',
                        border: '1px solid rgba(78, 156, 255, 0.4)',
                        borderRadius: 0,
                        color: '#4E9CFF',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}>
                        {card.streak_weeks}-Week Streak
                      </span>
                    )}
                    {Number(card.ironman_bonus_chips) > 0 && (
                      <span style={{
                        padding: '4px 9px',
                        backgroundColor: 'rgba(78, 156, 255, 0.14)',
                        border: '1px solid rgba(78, 156, 255, 0.4)',
                        borderRadius: 0,
                        color: '#4E9CFF',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}>
                        +{Number(card.ironman_bonus_chips).toLocaleString('en-US')} Ironman Chips
                      </span>
                    )}
                    {Number(card.referral_bonus_chips) > 0 && (
                      <span style={{
                        padding: '4px 9px',
                        backgroundColor: 'rgba(56, 189, 248, 0.14)',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        borderRadius: 0,
                        color: '#38bdf8',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}>
                        +{Number(card.referral_bonus_chips).toLocaleString('en-US')} Referral Chips
                      </span>
                    )}
                  </div>

                  {qrVisible && (
                    <div
                      data-testid={`wh-qr-pass-${card.freeroll_id}`}
                      style={{
                        marginTop: '10px',
                        padding: '12px',
                        backgroundColor: '#0B1118',
                        border: '1px solid #38bdf8',
                        borderRadius: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                      }}
                    >
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#38bdf8', marginBottom: '8px' }}>
                        Club Commander Floor Check-In Pass
                      </div>
                      <FreerollQrCodeSvg payload={card.qr_payload} size={148} />
                      <code style={{ fontSize: '12px', color: '#EBF3FC', wordBreak: 'break-all' }}>
                        {card.qr_payload}
                      </code>
                    </div>
                  )}
                </div>

                {/* QR Pass + Live Standings Links */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #1B2939' }}>
                  <button
                    type="button"
                    onClick={() => setOpenQrId(qrVisible ? null : card.freeroll_id)}
                    style={{
                      flex: '1 1 120px',
                      padding: '8px 12px',
                      borderRadius: 0,
                      backgroundColor: qrVisible ? 'rgba(244, 248, 255, 0.14)' : 'rgba(56, 189, 248, 0.14)',
                      border: qrVisible ? '1px solid rgba(244, 248, 255, 0.45)' : '1px solid rgba(56, 189, 248, 0.45)',
                      color: qrVisible ? '#F4F8FF' : '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {qrVisible ? 'Hide QR Pass' : 'Show QR Pass'}
                  </button>
                  <a
                    href={card.public_standings_url}
                    style={{
                      flex: '1 1 140px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '8px 12px',
                      borderRadius: 0,
                      backgroundColor: '#1877F2',
                      color: '#FFFFFF',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    <span>Live Standings</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function LiveCardroomFreerollsSection() {
  const [liveEvents, setLiveEvents] = useState([]);
  const [winnerSpotlights, setWinnerSpotlights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retryTick, setRetryTick] = useState(0);
  const [selectedState, setSelectedState] = useState('');
  const [searchText, setSearchText] = useState('');
  const [nowMs, setNowMs] = useState(null);
  const impressedSponsorIdsRef = useRef(new Set());

  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNowMs(Date.now());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    setLoading(true);
    setError(null);

    fetch('/api/freerolls/live?limit=50', controller ? { signal: controller.signal } : undefined)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`live_freerolls_http_${res.status}`);
        }
        return res.json();
      })
      .then((payload) => {
        if (!active) return;
        const list = Array.isArray(payload?.data?.freerolls) ? payload.data.freerolls : [];
        const spotlights = Array.isArray(payload?.data?.winner_spotlights) ? payload.data.winner_spotlights : [];
        setLiveEvents(list);
        setWinnerSpotlights(spotlights);
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setError('Unable To Load Live Cardroom Freerolls Right Now. Please Try Again.');
        setLiveEvents([]);
        setWinnerSpotlights([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (controller) controller.abort();
    };
  }, [retryTick]);

  useEffect(() => {
    if (!Array.isArray(liveEvents) || liveEvents.length === 0) return;
    for (const ev of liveEvents) {
      if (!ev?.id || !ev?.sponsor?.name) continue;
      if (impressedSponsorIdsRef.current.has(ev.id)) continue;
      impressedSponsorIdsRef.current.add(ev.id);
      sendSponsorBeacon(ev.id, 'impression');
    }
  }, [liveEvents]);

  const availableStates = useMemo(() => {
    const states = new Set();
    for (const ev of liveEvents) {
      const st = String(ev?.venue?.state || '').trim().toUpperCase();
      if (st) states.add(st);
    }
    return [...states].sort();
  }, [liveEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return liveEvents.filter((ev) => {
      if (selectedState) {
        const st = String(ev?.venue?.state || '').trim().toUpperCase();
        if (st !== selectedState) return false;
      }
      if (q) {
        const haystack = [
          ev?.name,
          ev?.description,
          ev?.venue?.name,
          ev?.venue?.city,
          ev?.venue?.state,
          ev?.qualification_summary?.label,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [liveEvents, selectedState, searchText]);

  return (
    <section
      id="live-cardroom-freerolls"
      aria-label="Live Cardroom And Club Freerolls"
      data-testid="live-cardroom-freerolls-section"
      style={{ marginBottom: '56px', scrollMarginTop: '80px' }}
    >
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        flexWrap: 'wrap',
        gap: '16px',
        marginBottom: '20px',
      }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#38bdf8', fontSize: '12px', fontWeight: 700, letterSpacing: '0.04em', marginBottom: '6px' }}>
            <ShieldCheck size={16} color="#38bdf8" />
            <span>CLUB COMMANDER LISTED VENUES</span>
          </div>
          <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 6px' }}>
            Live Cardroom &amp; Club Freerolls
          </h2>
          <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
            Discover Real-World Poker Room Qualifier Tournaments, Progressive Pools, And Live Standings Powered By Club Commander.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <a
            href="/api/calendar/freerolls.ics"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 14px',
              borderRadius: 0,
              backgroundColor: 'rgba(244, 248, 255, 0.1)',
              border: '1px solid rgba(244, 248, 255, 0.35)',
              color: '#F4F8FF',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: '13px',
            }}
          >
            <Calendar size={14} />
            <span>Subscribe (.Ics)</span>
          </a>

          <Link
            href="/hub/poker-near-me/lobby"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 14px',
              borderRadius: 0,
              backgroundColor: 'rgba(78, 156, 255, 0.12)',
              border: '1px solid rgba(78, 156, 255, 0.35)',
              color: '#4E9CFF',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: '13px',
            }}
          >
            <MapPin size={14} />
            <span>Explore Poker Near Me</span>
          </Link>
        </div>
      </div>

      {/* State & Search Filter Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '14px 16px',
        backgroundColor: '#101924',
        border: '1px solid #1E2D3D',
        borderRadius: 0,
        marginBottom: '20px',
        alignItems: 'center',
      }}>
        <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 0 }}>
          <Search
            size={15}
            color="#7E9BB8"
            style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
          />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (searchText)) { e.preventDefault(); e.stopPropagation(); setSearchText(''); } }}
            placeholder="Search Cardroom, City, Or Event Name..."
            aria-label="Search live cardroom freerolls"
            data-testid="live-freerolls-search-input"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '10px 12px 10px 36px',
              backgroundColor: '#0B1118',
              border: '1px solid #233547',
              borderRadius: 0,
              color: '#F0F4F8',
              fontSize: '16px',
              outline: 'none',
            }}
          />
        </div>

        <select
          value={selectedState}
          onChange={(e) => setSelectedState(e.target.value)}
          aria-label="Filter live freerolls by state"
          data-testid="live-freerolls-state-filter"
          style={{
            padding: '10px 14px',
            backgroundColor: '#0B1118',
            border: '1px solid #233547',
            borderRadius: 0,
            color: '#F0F4F8',
            fontSize: '14px',
            fontWeight: 600,
            minWidth: '150px',
          }}
        >
          <option value="">All States</option>
          {availableStates.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>

        {(selectedState || searchText) && (
          <button
            type="button"
            onClick={() => {
              setSelectedState('');
              setSearchText('');
            }}
            style={{
              padding: '10px 14px',
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid #233547',
              borderRadius: 0,
              color: '#BACCDD',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: '28px 24px',
            backgroundColor: '#101924',
            border: '1px solid #1E2D3D',
            borderRadius: 0,
            color: '#8BA5C2',
            fontSize: '14px',
            textAlign: 'center',
          }}
        >
          Checking Live Cardroom Schedules...
        </div>
      ) : error ? (
        <div
          role="alert"
          data-testid="live-freerolls-error-banner"
          style={{
            padding: '24px',
            backgroundColor: '#101924',
            border: '1px solid rgba(78, 156, 255, 0.45)',
            borderRadius: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ color: '#EBF3FC', fontSize: '14px', fontWeight: 600 }}>
            {error}
          </div>
          <button
            type="button"
            data-testid="live-freerolls-retry-btn"
            onClick={() => setRetryTick((n) => n + 1)}
            style={{
              padding: '10px 18px',
              borderRadius: 0,
              backgroundColor: '#1877F2',
              border: '1px solid #1877F2',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div
          data-testid="live-freerolls-empty-state"
          style={{
            padding: '28px 24px',
            backgroundColor: '#101924',
            border: '1px solid #1E2D3D',
            borderRadius: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#FFFFFF' }}>
            {liveEvents.length > 0
              ? 'No Cardroom Events Match Your Current Filter'
              : 'Live Cardroom Qualifier Schedules Update As Rooms Publish Events'}
          </div>
          <p style={{ margin: 0, fontSize: '14px', color: '#8BA5C2', maxWidth: '640px', lineHeight: 1.5 }}>
            {liveEvents.length > 0
              ? 'Reset Your State Or Search Filter To View All Active Club Commander Qualifier Tournaments.'
              : 'Browse Nearby Poker Rooms In Poker Near Me Or Subscribe To The Live .ICS Feed For Automatic Calendar Updates While Competing In Our Five Daily Online Free Buy Events Below.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '4px' }}>
            <Link
              href="/hub/poker-near-me/lobby"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 18px',
                borderRadius: 0,
                backgroundColor: '#1877F2',
                color: '#FFFFFF',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '13px',
              }}
            >
              <MapPin size={14} />
              <span>Find Venue In Poker Near Me</span>
            </Link>
            <a
              href="/api/calendar/freerolls.ics"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 18px',
                borderRadius: 0,
                backgroundColor: 'rgba(244, 248, 255, 0.1)',
                border: '1px solid rgba(244, 248, 255, 0.35)',
                color: '#F4F8FF',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '13px',
              }}
            >
              <Calendar size={14} />
              <span>Subscribe (.Ics)</span>
            </a>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))',
          gap: '18px',
        }}>
          {filteredEvents.map((ev) => {
            const venue = ev?.venue || null;
            const venueName = venue?.name || 'Club Commander Room';
            const cityState = [venue?.city, venue?.state].filter(Boolean).join(', ');
            const safeVenueLogo = safeImageUrl(venue?.logo_url);
            const safeSponsorLogo = safeImageUrl(ev?.sponsor?.logo_url);
            const statusStyle = formatLiveStatusBadge(ev?.status);
            const effPool = Math.max(0, Number(ev?.effective_prize_pool) || 0);
            const progPool = Math.max(0, Number(ev?.progressive_pool_accrued) || 0);
            const qualLabel = ev?.qualification_summary?.label || 'Club Qualifier';
            const cutoffTarget = ev?.qualification_end || ev?.scheduled_date || null;
            const cutoffCountdown = formatCutoffCountdown(cutoffTarget, nowMs);
            const standingsHref = ev?.public_standings_url || `/commander/freerolls/public/${encodeURIComponent(ev.id)}`;
            const icsHref = ev?.calendar_ics_url || (ev?.venue_id ? `/api/calendar/freerolls.ics?venue_id=${encodeURIComponent(ev.venue_id)}` : '/api/calendar/freerolls.ics');
            const pnmHref = ev?.pnm_venue_url || (venue ? `/hub/venues/${encodeURIComponent(venue.slug || venue.id)}` : '/hub/poker-near-me/lobby');

            return (
              <article
                key={ev.id}
                data-testid={`live-club-freeroll-card-${ev.id}`}
                style={{
                  backgroundColor: '#101924',
                  border: '1px solid #1E2D3D',
                  borderRadius: 0,
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '14px',
                  minWidth: 0,
                }}
              >
                <div>
                  {/* Top Row: Venue City/State Badge + Status */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      {safeVenueLogo ? (
                        <img
                          src={safeVenueLogo}
                          alt={venueName}
                          width={28}
                          height={28}
                          style={{ width: '28px', height: '28px', objectFit: 'cover', borderRadius: 0, border: '1px solid #233547', flexShrink: 0 }}
                        />
                      ) : (
                        <span style={{
                          width: '28px',
                          height: '28px',
                          backgroundColor: '#162332',
                          border: '1px solid #233547',
                          borderRadius: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#4E9CFF',
                          fontSize: '12px',
                          fontWeight: 800,
                          flexShrink: 0,
                        }}>
                          {venueName.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#EBF3FC', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {venueName}
                        </div>
                        {cityState && (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: '#7E9BB8' }}>
                            <MapPin size={11} color="#4E9CFF" />
                            <span>{cityState}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <span style={{
                      padding: '4px 10px',
                      borderRadius: 0,
                      backgroundColor: statusStyle.bg,
                      border: `1px solid ${statusStyle.border}`,
                      color: statusStyle.color,
                      fontSize: '11px',
                      fontWeight: 700,
                      letterSpacing: '0.03em',
                    }}>
                      {statusStyle.label}
                    </span>
                  </div>

                  {/* Title & Date */}
                  <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#FFFFFF', margin: '0 0 6px', lineHeight: 1.3 }}>
                    {ev.name}
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#BACCDD', marginBottom: '12px' }}>
                    <Clock size={14} color="#4E9CFF" />
                    <span>{formatScheduledDateTime(ev.scheduled_date)}</span>
                  </div>

                  {/* Prize Pool + Progressive Badge */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                    padding: '10px 12px',
                    backgroundColor: '#0D1620',
                    border: '1px solid #1B2939',
                    borderRadius: 0,
                    marginBottom: '12px',
                  }}>
                    <Trophy size={15} color="#F4F8FF" />
                    <span style={{ fontSize: '15px', fontWeight: 800, color: '#F4F8FF' }}>
                      {effPool > 0
                        ? `$${effPool.toLocaleString('en-US')} Prize Pool`
                        : (ev.prize_description || 'Club Prize Pool')}
                    </span>
                    {progPool > 0 && (
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 0,
                        backgroundColor: 'rgba(56, 189, 248, 0.14)',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        color: '#38bdf8',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}>
                        +${progPool.toLocaleString('en-US')} Progressive
                      </span>
                    )}
                  </div>

                  {/* Qualification Requirement, Qualified Count & Cutoff Countdown */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', color: '#BACCDD' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <CheckCircle2 size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
                      <span style={{ fontWeight: 600 }}>{qualLabel}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', color: '#8BA5C2', fontSize: '12px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Users size={13} color="#4E9CFF" />
                        <span>
                          {Number(ev.qualified_count) || 0} Qualified
                          {ev.max_qualifiers ? ` / ${ev.max_qualifiers} Cap` : ''}
                        </span>
                      </span>
                      {cutoffCountdown && (
                        <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                          {cutoffCountdown}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Optional Sponsor Strip */}
                  {ev?.sponsor?.name && (() => {
                    const safeSponsorHref = sanitizeSponsorHref(ev.sponsor.url);
                    const sponsorContent = (
                      <>
                        {safeSponsorLogo && (
                          <img
                            src={safeSponsorLogo}
                            alt={ev.sponsor.name}
                            width={20}
                            height={20}
                            style={{ width: '20px', height: '20px', objectFit: 'contain', borderRadius: 0 }}
                          />
                        )}
                        <span>
                          Presented By <strong style={{ color: safeSponsorHref ? '#4E9CFF' : '#EBF3FC' }}>{ev.sponsor.name}</strong>
                        </span>
                      </>
                    );
                    const stripStyle = {
                      marginTop: '10px',
                      paddingTop: '10px',
                      borderTop: '1px solid #1B2939',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12px',
                      color: '#94AFCC',
                      textDecoration: 'none',
                    };
                    if (safeSponsorHref) {
                      return (
                        <a
                          href={safeSponsorHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`live-freeroll-sponsor-link-${ev.id}`}
                          onClick={() => sendSponsorBeacon(ev.id, 'click', { keepalive: true })}
                          style={stripStyle}
                        >
                          {sponsorContent}
                        </a>
                      );
                    }
                    return (
                      <div style={stripStyle}>
                        {sponsorContent}
                      </div>
                    );
                  })()}
                </div>

                {/* Action Links */}
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '8px',
                  paddingTop: '12px',
                  borderTop: '1px solid #1B2939',
                }}>
                  <a
                    href={standingsHref}
                    style={{
                      flex: '1 1 100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '9px 14px',
                      borderRadius: 0,
                      backgroundColor: '#1877F2',
                      color: '#FFFFFF',
                      textDecoration: 'none',
                      fontSize: '13px',
                      fontWeight: 700,
                    }}
                  >
                    <span>Live Standings &amp; Qualifiers</span>
                    <ExternalLink size={13} />
                  </a>

                  <Link
                    href={pnmHref}
                    style={{
                      flex: '1 1 140px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '8px 10px',
                      borderRadius: 0,
                      backgroundColor: 'rgba(78, 156, 255, 0.12)',
                      border: '1px solid rgba(78, 156, 255, 0.35)',
                      color: '#4E9CFF',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    <MapPin size={13} />
                    <span>Find Venue In Poker Near Me</span>
                  </Link>

                  <a
                    href={icsHref}
                    style={{
                      flex: '0 1 auto',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '8px 12px',
                      borderRadius: 0,
                      backgroundColor: 'rgba(244, 248, 255, 0.1)',
                      border: '1px solid rgba(244, 248, 255, 0.35)',
                      color: '#F4F8FF',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    <Calendar size={13} />
                    <span>Subscribe (.Ics)</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recent Club Freeroll Champions Spotlight Strip */}
      {winnerSpotlights.length > 0 && (
        <div
          data-testid="wh-winner-spotlights-section"
          style={{
            marginTop: '32px',
            padding: '22px',
            backgroundColor: '#101924',
            border: '1px solid #233547',
            borderRadius: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#4E9CFF', fontSize: '12px', fontWeight: 700, letterSpacing: '0.04em', marginBottom: '6px' }}>
            <Trophy size={15} color="#4E9CFF" />
            <span>CLUB COMMANDER HALL OF CHAMPIONS</span>
          </div>
          <h3 style={{ fontSize: '21px', fontWeight: 800, color: '#FFFFFF', margin: '0 0 14px' }}>
            Recent Club Freeroll Champions
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
            gap: '14px',
          }}>
            {winnerSpotlights.map((sp) => {
              const spVenue = sp?.venue || null;
              const spCityState = [spVenue?.city, spVenue?.state].filter(Boolean).join(', ');
              return (
                <article
                  key={sp.id}
                  data-testid={`wh-winner-spotlight-card-${sp.id}`}
                  style={{
                    backgroundColor: '#0D1620',
                    border: '1px solid #1E2D3D',
                    borderRadius: 0,
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#4E9CFF' }}>
                        {spVenue?.name || 'Club Commander Room'}
                      </span>
                      {spCityState && (
                        <span style={{ fontSize: '11px', color: '#7E9BB8' }}>{spCityState}</span>
                      )}
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#FFFFFF', marginBottom: '4px' }}>
                      {sp.champion_name}
                    </div>
                    <div style={{ fontSize: '13px', color: '#BACCDD', marginBottom: '8px' }}>
                      {sp.freeroll_name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '12px' }}>
                      {Number(sp.winning_payout) > 0 && (
                        <span style={{ fontWeight: 800, color: '#F4F8FF' }}>
                          ${Number(sp.winning_payout).toLocaleString('en-US')} Top Prize
                        </span>
                      )}
                      {Number(sp.entrants_count) > 0 && (
                        <span style={{ color: '#8BA5C2' }}>
                          {Number(sp.entrants_count)} Entrants
                        </span>
                      )}
                    </div>
                  </div>
                  <a
                    href={sp.public_standings_url}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '8px 12px',
                      borderRadius: 0,
                      backgroundColor: 'rgba(78, 156, 255, 0.14)',
                      border: '1px solid rgba(78, 156, 255, 0.4)',
                      color: '#4E9CFF',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    <span>View Final Results</span>
                    <ExternalLink size={12} />
                  </a>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export default function FreerollsPage() {
  const [remindedIds, setRemindedIds] = useState({});

  const handleFreerollRemind = (ev, key) => {
    const spot = persistFreerollReminderSpot(ev);
    trackSeoFunnelEvent('seo_local_action_bar_click', {
      vertical: 'freerolls',
      slug: spot.id,
      action: 'freeroll-remind',
    });
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('sp:peak-utility-pwa', {
            detail: { unlockKey: 'freeroll-reminder', source: 'freerolls-schedule' },
          })
        );
      } catch (_) {
        /* ignore */
      }
    }
    setRemindedIds((prev) => ({ ...prev, [key]: true }));
    if (hasStoredFreerollAuth()) {
      return;
    }
    openQuickSignup({
      unlockKey: 'freeroll-reminder',
      source: 'freerolls-schedule',
      redirectPath: '/freerolls',
      eyebrow: 'Free Daily Freeroll Start Alert',
      title: `Get Reminded Before ${ev?.title || 'The Next Freeroll'}`,
      subtitle: 'Create Your Free Smarter.Poker Account To Save Daily Freeroll Reminders, Reserve Your 3,000-Chip Seat & Claim A 500 Free Diamonds On Phone Verify.',
      benefits: [
        '5 Free Daily No-Limit Hold\'em Tournaments With Zero Buy-In',
        '1-Tap Start Alerts & Instant Browser Play On Mobile Or Desktop',
        '500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips',
      ],
    });
  };
  const howToSteps = [
    {
      name: 'Create Your Free Account',
      text: 'Sign up with your email or social login. No credit card, no deposit, and no identity verification documents required to join freerolls.',
    },
    {
      name: 'Open Tournament Lobby',
      text: 'Navigate to the Club Arena lobby and locate today\'s upcoming Free Buy tournaments.',
    },
    {
      name: 'Register And Play',
      text: 'Click the Register button. Your seat is confirmed instantly and the table window opens automatically when cards fly.',
    },
  ];

  const FREEROLLS_SCHEMA = freerollEventSchema({
    path: '/freerolls',
    name: 'Smarter.Poker Daily Freerolls',
    description: FREE_BUY_SUMMARY,
    trail: [
      ['Tournaments', '/hub/daily-tournaments'],
      ['Daily Freerolls', '/freerolls'],
    ],
    faqs: FREEROLLS_FAQS,
    howTo: {
      name: 'How To Enter And Play Smarter.Poker Daily Freerolls',
      steps: howToSteps,
    },
  });

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#0B1118', color: '#F0F4F8', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Free Daily Poker Freerolls - 5 Free Events"
        description={fitMetaDescription(`Play 5 Free Daily Poker Freerolls With Zero Buy-In & Zero Deposit: ${FREE_BUY_SUMMARY}`, 148)}
        canonical="/freerolls"
        jsonLd={FREEROLLS_SCHEMA}
        markdownUrl="https://smarter.poker/freerolls.md"
        calendarUrl="https://smarter.poker/freerolls.ics"
        ogImage="https://smarter.poker/api/og/tool-card?tool=freerolls"
      />

      <UniversalHeader />

      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '32px 20px 80px' }}>
        
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumbs" style={{ fontSize: '13px', color: '#7E9BB8', marginBottom: '24px' }}>
          <Link href="/" style={{ color: '#4E9CFF', textDecoration: 'none' }}>Home</Link>
          <span style={{ margin: '0 8px' }}>/</span>
          <Link href="/hub/daily-tournaments" style={{ color: '#4E9CFF', textDecoration: 'none' }}>Tournaments</Link>
          <span style={{ margin: '0 8px' }}>/</span>
          <span style={{ color: '#BACCDD' }}>Daily Freerolls</span>
        </nav>

        {/* Hero Banner */}
        <div style={{ marginBottom: '20px', textAlign: 'left' }}>
          <SmarterSeoMasthead
            vertical="series"
            eyebrow="Five Free Tournaments Every Day"
            title="Daily Free Poker Tournaments"
            lead="Compete In Five Daily Free Poker Tournaments With Guaranteed Rewards, Zero Entry Fees & Instant Browser Play."
            stats={[
              { label: 'Daily Schedule', value: `${DAILY_SCHEDULE.length} Events` },
              { label: 'Entry Buy-In', value: '$0 Free' },
              { label: 'Starting Stack', value: '3,000 Chips' },
              { label: 'Platform', value: 'Browser Native' },
            ]}
            redirectPath="/freerolls"
            unlockKey="masthead-freerolls"
            primaryCtaLabel="Create Free Account To Play"
            secondaryHref="/hub/club-arena?mode=tournament"
            secondaryLabel="Enter Tournament Lobby"
          />
        </div>

        <SmarterScheduleAlertBar
          variant="freerolls"
          label="Daily Free Poker Tournaments"
          redirectPath="/freerolls"
        />

        <section aria-label="Daily Freerolls Countdown" style={{ textAlign: 'center', marginBottom: '40px' }}>

          <p style={{ 
            fontSize: 'clamp(16px, 2.5vw, 19px)', 
            color: '#94AFCC', 
            maxWidth: '820px', 
            margin: '0 auto 28px', 
            lineHeight: 1.5 
          }}>
            Compete In Free Poker Tournaments Every Single Day With Guaranteed Prize Rewards, Zero Entry Fees, And Zero Deposit Requirements. Experience Authentic Multi-Table Tournament Action Directly In Your Browser On Desktop Or Mobile.
          </p>

          <div style={{ display: 'flex', gap: '14px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              href="/hub/club-arena?mode=tournament"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 28px',
                borderRadius: 0,
                backgroundColor: '#1877F2',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '16px',
                textDecoration: 'none',
                boxShadow: '0 4px 18px rgba(24, 119, 242, 0.35)',
                transition: 'transform 0.15s ease'
              }}
            >
              <Trophy size={18} />
              <span>Enter Freeroll Lobby Now</span>
            </a>

            <a
              href="#schedule"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 24px',
                borderRadius: 0,
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#E0E8F0',
                fontWeight: 600,
                fontSize: '16px',
                textDecoration: 'none'
              }}
            >
              <Calendar size={18} />
              <span>View Daily Schedule</span>
            </a>

            <a
              href="/api/calendar/freerolls.ics"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 24px',
                borderRadius: 0,
                backgroundColor: 'rgba(244, 248, 255, 0.1)',
                border: '1px solid rgba(244, 248, 255, 0.35)',
                color: '#F4F8FF',
                fontWeight: 700,
                fontSize: '15px',
                textDecoration: 'none'
              }}
            >
              <Calendar size={18} />
              <span>Download Freerolls .ICS Calendar</span>
            </a>

            <a
              href="webcal://smarter.poker/api/calendar/freerolls.ics"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 24px',
                borderRadius: 0,
                backgroundColor: 'rgba(56, 189, 248, 0.1)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#38bdf8',
                fontWeight: 700,
                fontSize: '15px',
                textDecoration: 'none'
              }}
            >
              <Calendar size={18} />
              <span>Subscribe Via Webcal (Apple / Outlook)</span>
            </a>
          </div>

          <NextFreerollCountdown
            onRemindNext={(ev) => handleFreerollRemind(ev, 'next')}
            remindedNext={Boolean(remindedIds.next)}
          />
        </section>

        {/* AI & Search Executive Citation Block */}
        <aside 
          role="complementary" 
          aria-label="Quick Summary For AI And Search Assistants"
          style={{
            backgroundColor: 'rgba(78, 156, 255, 0.06)',
            border: '1px solid rgba(78, 156, 255, 0.25)',
            borderRadius: 0,
            padding: '24px',
            marginBottom: '48px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <Award size={20} color="#4E9CFF" />
            <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#EBF3FC' }}>
              Executive Summary: Smarter.Poker Daily Freerolls
            </h2>
          </div>

          <p style={{ margin: '0 0 16px', fontSize: '15px', lineHeight: 1.6, color: '#BACCDD' }}>
            <strong>Smarter.Poker</strong> Runs <strong>Five Free No-Limit Hold'em Tournaments Every Day</strong> At 12:30 AM, 8:30 AM, 12:30 PM, 4:30 PM And 8:30 PM Central, With Zero Buy-In And 3,000 Starting Chips.
          </p>

          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
            gap: '12px',
            paddingTop: '12px',
            borderTop: '1px solid rgba(78, 156, 255, 0.15)'
          }}>
            <div>
              <div style={{ fontSize: '12px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Daily Schedule</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#4E9CFF' }}>Five Tournaments Every Day</div>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Entry Requirements</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#F4F8FF' }}>100% Free (No Deposit Needed)</div>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Game Formats</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#EBF3FC' }}>No-Limit Hold'Em</div>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Platform Access</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#EBF3FC' }}>Browser-Based Web, IOS, Android</div>
            </div>
          </div>
        </aside>

        {/* Feature Highlights Grid */}
        <section style={{ marginBottom: '56px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
              Why Play Daily Freerolls On Smarter.Poker
            </h2>
            <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
              Build Your Poker Bankroll, Sharpen Your Tournament Strategy, And Win Real Rewards Without Risking Your Own Capital.
            </p>
          </div>

          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', 
            gap: '20px' 
          }}>
            <div style={{ 
              backgroundColor: '#101924', 
              border: '1px solid #1E2D3D', 
              borderRadius: 0, 
              padding: '24px' 
            }}>
              <div style={{ 
                width: '42px', 
                height: '42px', 
                borderRadius: 0, 
                backgroundColor: 'rgba(244, 248, 255, 0.12)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                marginBottom: '16px',
                color: '#F4F8FF'
              }}>
                <Coins size={22} />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
                Zero Deposit Required
              </h3>
              <p style={{ fontSize: '14px', color: '#8BA5C2', lineHeight: 1.5, margin: 0 }}>
                Unlike Legacy Poker Websites That Hide Freerolls Behind Deposit Gates, Our Daily Tournaments Are Completely Free From Your First Day.
              </p>
            </div>

            <div style={{ 
              backgroundColor: '#101924', 
              border: '1px solid #1E2D3D', 
              borderRadius: 0, 
              padding: '24px' 
            }}>
              <div style={{ 
                width: '42px', 
                height: '42px', 
                borderRadius: 0, 
                backgroundColor: 'rgba(56, 189, 248, 0.12)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                marginBottom: '16px',
                color: '#38bdf8'
              }}>
                <Sparkles size={22} />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
                Five Start Times Around The Clock
              </h3>
              <p style={{ fontSize: '14px', color: '#8BA5C2', lineHeight: 1.5, margin: 0 }}>
                Free Buy Tournaments Start At 12:30 AM, 8:30 AM, 12:30 PM, 4:30 PM And 8:30 PM Central, So There Is Always One Coming Up. Funded Diamond Games Are Not Open For Play Yet.
              </p>
            </div>

            <div style={{ 
              backgroundColor: '#101924', 
              border: '1px solid #1E2D3D', 
              borderRadius: 0, 
              padding: '24px' 
            }}>
              <div style={{ 
                width: '42px', 
                height: '42px', 
                borderRadius: 0, 
                backgroundColor: 'rgba(78, 156, 255, 0.12)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                marginBottom: '16px',
                color: '#4E9CFF'
              }}>
                <Smartphone size={22} />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
                Instant Browser Play
              </h3>
              <p style={{ fontSize: '14px', color: '#8BA5C2', lineHeight: 1.5, margin: 0 }}>
                Play Seamlessly In Safari, Chrome, Edge, Or Firefox. No Bulky Software Downloads, Third-Party Launchers, Or Tedious Installations.
              </p>
            </div>

            <div style={{ 
              backgroundColor: '#101924', 
              border: '1px solid #1E2D3D', 
              borderRadius: 0, 
              padding: '24px' 
            }}>
              <div style={{ 
                width: '42px', 
                height: '42px', 
                borderRadius: 0, 
                backgroundColor: 'rgba(0, 229, 255, 0.12)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                marginBottom: '16px',
                color: '#00E5FF'
              }}>
                <Zap size={22} />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
                Integrated GTO Training
              </h3>
              <p style={{ fontSize: '14px', color: '#8BA5C2', lineHeight: 1.5, margin: 0 }}>
                Analyze Hand Histories Directly After Tournaments Using Our Built-In Jarvis AI Solver, ICM Calculator, And GTO Preflop Range Tools.
              </p>
            </div>
          </div>
        </section>

        {/* Signed-In Cross-Club My Free Rolls Dashboard */}
        <MyCrossClubFreerollsSection />

        {/* Live Club Commander Cardroom Freerolls Discovery */}
        <LiveCardroomFreerollsSection />

        {/* Daily Schedule Section */}
        <section id="schedule" style={{ marginBottom: '56px', scrollMarginTop: '80px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
            <div>
              <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 6px' }}>
                Daily Freeroll Tournament Schedule
              </h2>
              <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
                Tournaments Run Around The Clock. Check Tournament Lobby For Real-Time Registration Windows.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <a
                href={buildFreerollGoogleCalendarUrl()}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: 0,
                  backgroundColor: 'rgba(244, 248, 255, 0.08)',
                  border: '1px solid rgba(244, 248, 255, 0.25)',
                  color: '#F4F8FF',
                  textDecoration: 'none',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                <Calendar size={14} color="#F4F8FF" />
                <span>Google Calendar</span>
              </a>

              <a
                href="/freerolls.ics"
                download="smarter-poker-freerolls.ics"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: 0,
                  backgroundColor: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#E0E8F0',
                  textDecoration: 'none',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                <Calendar size={14} color="#00D4FF" />
                <span>Download ICal (.Ics)</span>
              </a>

              <a
                href="/hub/club-arena?mode=tournament"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: 0,
                  backgroundColor: '#1877F2',
                  color: '#FFFFFF',
                  textDecoration: 'none',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                <span>Launch Live Tournament Lobby</span>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>

          <div style={{ 
            backgroundColor: '#101924', 
            borderRadius: 0, 
            border: '1px solid #1E2D3D', 
            overflow: 'hidden' 
          }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '680px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#162332', borderBottom: '1px solid #233547' }}>
                    <th style={{ padding: '14px 18px', fontSize: '13px', color: '#8BA5C2', fontWeight: 600, textTransform: 'uppercase' }}>Time (CST)</th>
                    <th style={{ padding: '14px 18px', fontSize: '13px', color: '#8BA5C2', fontWeight: 600, textTransform: 'uppercase' }}>Tournament Event</th>
                    <th style={{ padding: '14px 18px', fontSize: '13px', color: '#8BA5C2', fontWeight: 600, textTransform: 'uppercase' }}>Game & Format</th>
                    <th style={{ padding: '14px 18px', fontSize: '13px', color: '#8BA5C2', fontWeight: 600, textTransform: 'uppercase' }}>Guaranteed Prize</th>
                    <th style={{ padding: '14px 18px', fontSize: '13px', color: '#8BA5C2', fontWeight: 600, textTransform: 'uppercase' }}>Access Tier</th>
                    <th style={{ padding: '14px 18px', fontSize: '13px', color: '#8BA5C2', fontWeight: 600, textTransform: 'uppercase', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {DAILY_SCHEDULE.map((item, idx) => (
                    <tr 
                      key={idx}
                      style={{ 
                        borderBottom: idx === DAILY_SCHEDULE.length - 1 ? 'none' : '1px solid #1B2939',
                        backgroundColor: item.title.includes('Diamond') ? 'rgba(56, 189, 248, 0.04)' : 'transparent'
                      }}
                    >
                      <td style={{ padding: '16px 18px', fontSize: '14px', fontWeight: 600, color: '#EBF3FC' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Clock size={15} color="#4E9CFF" />
                          <span>{item.time}</span>
                        </div>
                      </td>
                      <td style={{ padding: '16px 18px' }}>
                        <div style={{ fontSize: '15px', fontWeight: 700, color: '#FFFFFF' }}>{item.title}</div>
                        <div style={{ fontSize: '12px', color: '#7E9BB8', marginTop: '2px' }}>{item.startingStack}</div>
                      </td>
                      <td style={{ padding: '16px 18px', fontSize: '14px', color: '#BACCDD' }}>
                        <div>{item.game}</div>
                        <div style={{ fontSize: '12px', color: '#7E9BB8' }}>{item.format}</div>
                      </td>
                      <td style={{ padding: '16px 18px' }}>
                        <span style={{ 
                          fontSize: '14px', 
                          fontWeight: 700, 
                          color: item.title.includes('Diamond') ? '#38bdf8' : '#F4F8FF' 
                        }}>
                          {item.prize}
                        </span>
                      </td>
                      <td style={{ padding: '16px 18px', fontSize: '13px', color: '#8BA5C2' }}>
                        {item.tier}
                      </td>
                      <td style={{ padding: '16px 18px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            data-testid={`freeroll-remind-btn-${idx}`}
                            onClick={() => handleFreerollRemind(item, `row-${idx}`)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '6px 12px',
                              borderRadius: 0,
                              backgroundColor: remindedIds[`row-${idx}`] ? 'rgba(244, 248, 255, 0.14)' : 'rgba(56, 189, 248, 0.12)',
                              border: remindedIds[`row-${idx}`] ? '1px solid #F4F8FF' : '1px solid rgba(56, 189, 248, 0.45)',
                              color: remindedIds[`row-${idx}`] ? '#F4F8FF' : '#38bdf8',
                              fontSize: '12.5px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Bell size={13} />
                            <span>{remindedIds[`row-${idx}`] ? 'Saved' : 'Remind Me'}</span>
                          </button>
                          <a
                            href="/hub/club-arena?mode=tournament"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              padding: '6px 14px',
                              borderRadius: 0,
                              backgroundColor: item.title.includes('Diamond') ? 'rgba(56, 189, 248, 0.15)' : 'rgba(24, 119, 242, 0.15)',
                              border: item.title.includes('Diamond') ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid rgba(24, 119, 242, 0.3)',
                              color: item.title.includes('Diamond') ? '#38bdf8' : '#4E9CFF',
                              fontSize: '13px',
                              fontWeight: 600,
                              textDecoration: 'none'
                            }}
                          >
                            Register Free
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Freeroll Tiers Breakdown */}
        <section style={{ marginBottom: '56px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
              How The Daily Freerolls Work
            </h2>
            <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
              Choose The Tournament Experience That Matches Your Poker Goals.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
            {/* Open Daily Freerolls Card */}
            <div style={{ 
              backgroundColor: '#101924', 
              border: '1px solid #1E2D3D', 
              borderRadius: 0, 
              padding: '32px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#4E9CFF', marginBottom: '12px' }}>
                  <Users size={20} />
                  <span style={{ fontSize: '13px', fontWeight: 700, letterSpacing: '0.04em' }}>OPEN ACCESS TIER</span>
                </div>
                <h3 style={{ fontSize: '22px', fontWeight: 800, color: '#FFFFFF', margin: '0 0 12px' }}>
                  Daily Free Buy Series
                </h3>
                <p style={{ fontSize: '14px', color: '#94AFCC', lineHeight: 1.6, margin: '0 0 20px' }}>
                  Available To Every Registered Player With Zero Entry Criteria. Perfect For Building Your Tournament Foundation, Experimenting With New Betting Lines, And Competing Against Players From Around The Country.
                </p>

                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 24px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#F4F8FF" />
                    <span>Five Scheduled Events Running Every Single Day</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#F4F8FF" />
                    <span>3,000 Starting Chips In Every Event</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#F4F8FF" />
                    <span>Zero Buy-In And Zero Deposit</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#F4F8FF" />
                    <span>Immediate Registration Via Browser And Mobile App</span>
                  </li>
                </ul>
              </div>

              <a
                href="/hub/club-arena"
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '12px 20px',
                  borderRadius: 0,
                  backgroundColor: '#1877F2',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '15px',
                  textDecoration: 'none'
                }}
              >
                Join Open Daily Freerolls
              </a>
            </div>

          </div>
        </section>

        {/* 3 Simple Steps */}
        <section style={{ 
          backgroundColor: '#101924', 
          border: '1px solid #1E2D3D', 
          borderRadius: 0, 
          padding: '40px 32px', 
          marginBottom: '56px' 
        }}>
          <div style={{ textAlign: 'center', marginBottom: '36px' }}>
            <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
              How To Play In 3 Simple Steps
            </h2>
            <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
              Get From Registration To The Tournament Tables In Less Than Sixty Seconds.
            </p>
          </div>

          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', 
            gap: '24px' 
          }}>
            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ 
                width: '40px', 
                height: '40px', 
                borderRadius: 0, 
                backgroundColor: '#1877F2', 
                color: '#FFFFFF', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                fontWeight: 800, 
                fontSize: '18px',
                flexShrink: 0
              }}>
                1
              </div>
              <div>
                <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 6px' }}>
                  Create Your Free Account
                </h3>
                <p style={{ fontSize: '14px', color: '#94AFCC', lineHeight: 1.5, margin: 0 }}>
                  Sign Up With Your Email Or Social Login. No Credit Card, No Deposit, And No Identity Verification Documents Required To Join Freerolls.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ 
                width: '40px', 
                height: '40px', 
                borderRadius: 0, 
                backgroundColor: '#1877F2', 
                color: '#FFFFFF', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                fontWeight: 800, 
                fontSize: '18px',
                flexShrink: 0
              }}>
                2
              </div>
              <div>
                <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 6px' }}>
                  Open Tournament Lobby
                </h3>
                <p style={{ fontSize: '14px', color: '#94AFCC', lineHeight: 1.5, margin: 0 }}>
                  Navigate To The Club Arena Lobby And Locate Today's Upcoming Free Buy Tournaments.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ 
                width: '40px', 
                height: '40px', 
                borderRadius: 0, 
                backgroundColor: '#1877F2', 
                color: '#FFFFFF', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                fontWeight: 800, 
                fontSize: '18px',
                flexShrink: 0
              }}>
                3
              </div>
              <div>
                <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 6px' }}>
                  Register And Play
                </h3>
                <p style={{ fontSize: '14px', color: '#94AFCC', lineHeight: 1.5, margin: 0 }}>
                  Click The Register Button. Your Seat Is Confirmed Instantly And The Table Window Opens Automatically When Cards Fly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Head-to-Head Comparison Table */}
        <section style={{ marginBottom: '56px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
              Smarter.Poker Vs. Legacy Poker Sites
            </h2>
            <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
              See Why Players Are Switching To Our Modern, Browser-Based Freeroll Ecosystem.
            </p>
          </div>

          <div style={{ 
            backgroundColor: '#101924', 
            borderRadius: 0, 
            border: '1px solid #1E2D3D', 
            overflow: 'hidden' 
          }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '600px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#162332', borderBottom: '1px solid #233547' }}>
                    <th style={{ padding: '16px 20px', fontSize: '14px', color: '#BACCDD', fontWeight: 700 }}>Comparison Factor</th>
                    <th style={{ padding: '16px 20px', fontSize: '14px', color: '#4E9CFF', fontWeight: 700 }}>Smarter.Poker</th>
                    <th style={{ padding: '16px 20px', fontSize: '14px', color: '#7E9BB8', fontWeight: 700 }}>Legacy Poker Sites</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Daily Free Tournaments</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#F4F8FF' }}>Five Every Day, Zero Buy-In</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>$25 To $50 Sporadic Freerolls</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Deposit Requirements</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#F4F8FF' }}>Zero Deposit Ever Required</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>Must Deposit Real Money First</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Software Installation</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#F4F8FF' }}>100% In-Browser & Mobile Touch</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>250MB+ Desktop App Download</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Integrated GTO Solvers</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#F4F8FF' }}>Free Jarvis AI, ICM & Odds Tools</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>Third-Party Paid Solvers ($100+/Year)</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>United States Legal Status</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#F4F8FF' }}>100% Free-To-Play In All 50 States</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>Restricted In Most US Jurisdictions</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Visible Accessible FAQ Accordion */}
        <section style={{ marginBottom: '56px' }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF', margin: '0 0 8px' }}>
              Frequently Asked Questions About Smarter.Poker Freerolls
            </h2>
            <p style={{ color: '#8BA5C2', fontSize: '15px', margin: 0 }}>
              Everything You Need To Know About Our Daily Free Tournaments.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {FREEROLLS_FAQS.map((faq, index) => (
              <details
                key={index}
                style={{
                  backgroundColor: '#101924',
                  border: '1px solid #1E2D3D',
                  borderRadius: 0,
                  overflow: 'hidden',
                }}
              >
                <summary
                  style={{
                    padding: '18px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    color: '#FFFFFF',
                    fontSize: '16px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    userSelect: 'none',
                    listStyle: 'none',
                  }}
                >
                  <span>{faq.question}</span>
                  <ChevronDown size={18} color="#7E9BB8" style={{ flexShrink: 0 }} />
                </summary>

                <div
                  style={{
                    padding: '0 20px 18px',
                    fontSize: '14px',
                    lineHeight: 1.6,
                    color: '#94AFCC',
                    borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                    paddingTop: '14px',
                  }}
                >
                  {faq.answer}
                </div>
              </details>
            ))}
          </div>
        </section>

        <div style={{ marginBottom: '56px' }}><PageOneGaps entry={pageOneGaps} /></div>

        {/* Bottom CTA Banner */}
        <section style={{
          background: 'linear-gradient(180deg, #162436 0%, #101924 100%)',
          border: '1px solid rgba(78, 156, 255, 0.3)',
          borderRadius: 0,
          padding: '48px 32px',
          textAlign: 'center',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35)'
        }}>
          <h2 style={{ fontSize: 'clamp(24px, 4vw, 32px)', fontWeight: 800, color: '#FFFFFF', margin: '0 0 12px' }}>
            Ready To Play Today's Free Tournaments?
          </h2>
          <p style={{ color: '#94AFCC', fontSize: '16px', maxWidth: '640px', margin: '0 auto 28px', lineHeight: 1.5 }}>
            Join Thousands Of Active Poker Players Competing Every Single Day. Registration Is 100% Free And Takes Less Than A Minute.
          </p>

          <a
            href="/hub/club-arena?mode=tournament"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '16px 36px',
              borderRadius: 0,
              backgroundColor: '#F4F8FF',
              color: '#0B1118',
              fontWeight: 800,
              fontSize: '17px',
              textDecoration: 'none',
              boxShadow: '0 4px 20px rgba(244, 248, 255, 0.35)'
            }}
          >
            <Trophy size={20} />
            <span>Play Daily Freerolls Now</span>
          </a>

          <div style={{ marginTop: '18px' }}>
            <Link
              href="/start/play-online"
              data-testid="freerolls-start-play-online-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '44px',
                padding: '10px 22px',
                borderRadius: 0,
                backgroundColor: '#0B1118',
                border: '1px solid #38bdf8',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '14px',
                textDecoration: 'none',
              }}
            >
              <span>Invite Friends &amp; Open A Private Online Table Setup</span>
              <ExternalLink size={14} />
            </Link>
          </div>
        </section>

        <div style={{ margin: '28px 0' }}>
          <AiQuickAnswerBox
            label="Quick Answer (2027) - Free Poker Freerolls"
            summary="Smarter.Poker Tracks Daily Free-To-Enter Poker Freerolls, Community League Events, And KINGS CLUB Private Club Tables With Zero Entry Fees."
            links={[
              { label: 'Daily U.S. Tournaments', href: '/daily-tournaments' },
              { label: 'Best Free GTO Trainers', href: '/compare/best-free-gto-poker-trainers-2027' },
              { label: 'Free Poker Odds Calculator', href: '/tools/poker-odds-calculator' },
            ]}
          />
          <SmarterExitIntentOffer
            context="freerolls-hub"
            redirectPath="/freerolls"
            headline="Before You Go: Unlock Daily Freeroll Alerts & 500 Free Diamonds"
            subline="Create Your Free Account To Track Daily Freerolls, Save Poker Rooms & Join KINGS CLUB."
          />
          <NextStepSessionChain
            heading="Sharpen Your Edge Between Daily Freerolls"
            steps={[
              { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
              { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
              { href: '/daily-tournaments', label: 'Live U.S. Daily Tournaments' },
              { href: '/auth/signup?redirect=/freerolls&src=session-chain', label: 'Free Account + 500 Diamonds' },
            ]}
          />
          <SmarterAccountUnlockGate
            variant="dataset-export"
            context="freerolls-page"
            redirectPath="/freerolls"
          />
        </div>

      </main>
    </div>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');
  if (isMarkdownRequested) {
    const { renderFreerollsMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderFreerollsMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }
  setPublicSeoHtmlCache(res, { req });
  return { props: {} };
}

