import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../src/components/seo/SEOHead';
import SmarterAccountUnlockGate from '../src/components/seo/SmarterAccountUnlockGate';
import { openQuickSignup } from '../src/components/seo/SmarterQuickSignupSheet';
import SmarterSeoMasthead from '../src/components/seo/SmarterSeoMasthead';
import UniversalHeader from '../src/components/ui/UniversalHeader';
import { freerollEventSchema } from '../src/lib/seo/hubPageSchema';
import { fitMetaDescription } from '../src/lib/seo/titleFit.js';
import { trackSeoFunnelEvent } from '../src/lib/seo/seoFunnelTelemetry';
import { FREE_BUY_SCHEDULE, FREE_BUY_GAME, FREE_BUY_SUMMARY, freeBuyPrizeLabel } from '../src/lib/freerolls/freeBuySchedule.mjs';
import { setPublicSeoHtmlCache } from '../src/lib/seo/edgeCacheHeaders.mjs';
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
  Award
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

function hasStoredFreerollAuth() {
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
      backgroundColor: countdown.isRegOpen ? 'rgba(0, 230, 118, 0.08)' : '#101924',
      border: countdown.isRegOpen ? '1px solid rgba(0, 230, 118, 0.4)' : '1px solid #1E2D3D',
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
          backgroundColor: countdown.isRegOpen ? '#00E676' : '#4E9CFF',
          boxShadow: countdown.isRegOpen ? '0 0 10px #00E676' : '0 0 6px #4E9CFF',
        }} />
        <span style={{ fontSize: '13px', fontWeight: 700, color: countdown.isRegOpen ? '#00E676' : '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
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
        color: countdown.isRegOpen ? '#00E676' : '#4E9CFF',
      }}>
        <span>{countdown.hours}h</span>
        <span>:</span>
        <span>{countdown.minutes}m</span>
        <span>:</span>
        <span>{countdown.seconds}s</span>
      </div>

      <Link
        href="/hub/club-arena?mode=tournament"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '8px 16px',
          borderRadius: 0,
          backgroundColor: countdown.isRegOpen ? '#00E676' : '#1877F2',
          color: countdown.isRegOpen ? '#0B1118' : '#FFFFFF',
          fontSize: '13px',
          fontWeight: 700,
          textDecoration: 'none',
        }}
      >
        <span>Register In Lobby</span>
        <ExternalLink size={14} />
      </Link>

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
            backgroundColor: remindedNext ? 'rgba(0, 230, 118, 0.14)' : 'rgba(56, 189, 248, 0.12)',
            border: remindedNext ? '1px solid #00E676' : '1px solid #38bdf8',
            color: remindedNext ? '#00E676' : '#38bdf8',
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
      subtitle: 'Create Your Free Smarter.Poker Account To Save Daily Freeroll Reminders, Reserve Your 3,000-Chip Seat & Claim 30-Day VIP + 500 Diamonds.',
      benefits: [
        '5 Free Daily No-Limit Hold\'em Tournaments With Zero Buy-In',
        '1-Tap Start Alerts & Instant Browser Play On Mobile Or Desktop',
        'Free 30-Day VIP + 500 Diamonds On Phone Verification',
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
        description={fitMetaDescription(`Play 5 Free Daily Poker Freerolls With Zero Buy-In & Zero Deposit: ${FREE_BUY_SUMMARY}`, 158)}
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
            <Link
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
            </Link>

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
              href="/api/seo/series-calendar?slug=freerolls"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 24px',
                borderRadius: 0,
                backgroundColor: 'rgba(0, 230, 118, 0.1)',
                border: '1px solid rgba(0, 230, 118, 0.35)',
                color: '#00E676',
                fontWeight: 700,
                fontSize: '15px',
                textDecoration: 'none'
              }}
            >
              <Calendar size={18} />
              <span>Download Freerolls .ICS Calendar</span>
            </a>

            <a
              href="webcal://smarter.poker/api/seo/series-calendar?slug=freerolls"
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
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#00E676' }}>100% Free (No Deposit Needed)</div>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: '#7E9BB8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Game Formats</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#EBF3FC' }}>No-Limit Hold\'Em</div>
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
                backgroundColor: 'rgba(0, 230, 118, 0.12)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                marginBottom: '16px',
                color: '#00E676'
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
                href="https://calendar.google.com/calendar/render?action=TEMPLATE&text=Smarter.Poker+Daily+%242%2C000+Freerolls&details=Play+live+at+https%3A%2F%2Fsmarter.poker%2Fhub%2Fclub-arena%3Fmode%3Dtournament&location=https%3A%2F%2Fsmarter.poker%2Ffreerolls&recur=RRULE%3AFREQ%3DDAILY"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: 0,
                  backgroundColor: 'rgba(0, 230, 118, 0.08)',
                  border: '1px solid rgba(0, 230, 118, 0.25)',
                  color: '#00E676',
                  textDecoration: 'none',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                <Calendar size={14} color="#00E676" />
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

              <Link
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
              </Link>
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
                          color: item.title.includes('Diamond') ? '#38bdf8' : '#00E676' 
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
                              backgroundColor: remindedIds[`row-${idx}`] ? 'rgba(0, 230, 118, 0.14)' : 'rgba(56, 189, 248, 0.12)',
                              border: remindedIds[`row-${idx}`] ? '1px solid #00E676' : '1px solid rgba(56, 189, 248, 0.45)',
                              color: remindedIds[`row-${idx}`] ? '#00E676' : '#38bdf8',
                              fontSize: '12.5px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Bell size={13} />
                            <span>{remindedIds[`row-${idx}`] ? 'Saved' : 'Remind Me'}</span>
                          </button>
                          <Link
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
                          </Link>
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
                    <CheckCircle2 size={16} color="#00E676" />
                    <span>Five Scheduled Events Running Every Single Day</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#00E676" />
                    <span>3,000 Starting Chips In Every Event</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#00E676" />
                    <span>Zero Buy-In And Zero Deposit</span>
                  </li>
                  <li style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#E0E8F0' }}>
                    <CheckCircle2 size={16} color="#00E676" />
                    <span>Immediate Registration Via Browser And Mobile App</span>
                  </li>
                </ul>
              </div>

              <Link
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
              </Link>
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
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#00E676' }}>Five Every Day, Zero Buy-In</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>$25 To $50 Sporadic Freerolls</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Deposit Requirements</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#00E676' }}>Zero Deposit Ever Required</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>Must Deposit Real Money First</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Software Installation</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#00E676' }}>100% In-Browser & Mobile Touch</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>250MB+ Desktop App Download</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #1B2939' }}>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>Integrated GTO Solvers</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#00E676' }}>Free Jarvis AI, ICM & Odds Tools</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', color: '#8BA5C2' }}>Third-Party Paid Solvers ($100+/Year)</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 600, color: '#FFFFFF' }}>United States Legal Status</td>
                    <td style={{ padding: '14px 20px', fontSize: '14px', fontWeight: 700, color: '#00E676' }}>100% Free-To-Play In All 50 States</td>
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

        {/* Bottom CTA Banner */}
        <section style={{
          backgroundColor: 'linear-gradient(180deg, #162436 0%, #101924 100%)',
          border: '1px solid rgba(78, 156, 255, 0.3)',
          borderRadius: 0,
          padding: '48px 32px',
          textAlign: 'center',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35)'
        }}>
          <h2 style={{ fontSize: 'clamp(24px, 4vw, 32px)', fontWeight: 800, color: '#FFFFFF', margin: '0 0 12px' }}>
            Ready To Play Today\'S Free Tournaments?
          </h2>
          <p style={{ color: '#94AFCC', fontSize: '16px', maxWidth: '640px', margin: '0 auto 28px', lineHeight: 1.5 }}>
            Join Thousands Of Active Poker Players Competing Every Single Day. Registration Is 100% Free And Takes Less Than A Minute.
          </p>

          <Link
            href="/hub/club-arena?mode=tournament"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '16px 36px',
              borderRadius: 0,
              backgroundColor: '#00E676',
              color: '#0B1118',
              fontWeight: 800,
              fontSize: '17px',
              textDecoration: 'none',
              boxShadow: '0 4px 20px rgba(0, 230, 118, 0.35)'
            }}
          >
            <Trophy size={20} />
            <span>Play Daily Freerolls Now</span>
          </Link>
        </section>

        <div style={{ margin: '28px 0' }}>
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
  setPublicSeoHtmlCache(res);
  return { props: {} };
}

