import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import CommanderRoiCalculator from '../../src/components/commander/CommanderRoiCalculator';
import CommanderEmbedBuilder from '../../src/components/commander/CommanderEmbedBuilder';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import CarriedComparison from '../../src/components/seo/CarriedComparison';
import { carriedComparisonFor, carriedComparisonMarkdown } from '../../src/lib/seo/carriedComparison.mjs';
import {
  COMMANDER_PAGES,
  COMMANDER_SITE_URL,
  findCommanderPage,
} from '../../src/content/commander/seoCatalog.mjs';
import CompetitorSources from '../../src/components/compare/CompetitorSources';
import { competitorSourcesMarkdown } from '../../src/content/compare/competitorSources.mjs';

const BOOKING_SLUGS = new Set(['book', 'schedule-demo']);

const STATE_TIMEZONE_LOOKUP = Object.freeze({
  AL: 'America/Chicago',
  AK: 'America/Anchorage',
  AZ: 'America/Phoenix',
  AR: 'America/Chicago',
  CA: 'America/Los_Angeles',
  CO: 'America/Denver',
  CT: 'America/New_York',
  DE: 'America/New_York',
  DC: 'America/New_York',
  FL: 'America/New_York',
  GA: 'America/New_York',
  HI: 'Pacific/Honolulu',
  ID: 'America/Denver',
  IL: 'America/Chicago',
  IN: 'America/New_York',
  IA: 'America/Chicago',
  KS: 'America/Chicago',
  KY: 'America/New_York',
  LA: 'America/Chicago',
  ME: 'America/New_York',
  MD: 'America/New_York',
  MA: 'America/New_York',
  MI: 'America/New_York',
  MN: 'America/Chicago',
  MS: 'America/Chicago',
  MO: 'America/Chicago',
  MT: 'America/Denver',
  NE: 'America/Chicago',
  NV: 'America/Los_Angeles',
  NH: 'America/New_York',
  NJ: 'America/New_York',
  NM: 'America/Denver',
  NY: 'America/New_York',
  NC: 'America/New_York',
  ND: 'America/Chicago',
  OH: 'America/New_York',
  OK: 'America/Chicago',
  OR: 'America/Los_Angeles',
  PA: 'America/New_York',
  RI: 'America/New_York',
  SC: 'America/New_York',
  SD: 'America/Chicago',
  TN: 'America/Chicago',
  TX: 'America/Chicago',
  UT: 'America/Denver',
  VT: 'America/New_York',
  VA: 'America/New_York',
  WA: 'America/Los_Angeles',
  WV: 'America/New_York',
  WI: 'America/Chicago',
  WY: 'America/Denver',
});

const BOOKING_TIMEZONE_OPTIONS = [
  { value: 'America/New_York', label: 'Eastern Time (ET - America/New_York)' },
  { value: 'America/Chicago', label: 'Central Time (CT - America/Chicago)' },
  { value: 'America/Denver', label: 'Mountain Time (MT - America/Denver)' },
  { value: 'America/Phoenix', label: 'Arizona Time (MST - America/Phoenix)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT - America/Los_Angeles)' },
  { value: 'America/Anchorage', label: 'Alaska Time (AKT - America/Anchorage)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time (HST - Pacific/Honolulu)' },
];

const BOOKING_SLOT_DAILY_TIMES = [
  { hour: 10, minute: 0, display: '10:00 AM' },
  { hour: 13, minute: 30, display: '1:30 PM' },
  { hour: 16, minute: 30, display: '4:30 PM' },
];

const BOOKING_FAQS = [
  {
    q: 'What Happens During The 15-Minute Club Commander Setup Call?',
    a: 'We Pre-Load Your Daily Tournament Blind Structures, Cash Game Stakes, And Floor Table Layout Into A Private Mirror Room So Your Staff Can Test Live Waitlists And Smart TV Clocks Immediately.',
  },
  {
    q: 'Do We Need Any Proprietary Hardware Before Testing Club Commander?',
    a: 'No. Club Commander Runs In Any Modern Browser On Existing iPads, Floor Tablets, Desktop Brush Desks, And Off-The-Shelf Smart TVs With Zero Hardware CapEx.',
  },
];

function resolveBookingInitialTimezone(rawTz = '', rawState = '') {
  const cleanTz = String(rawTz || '').trim();
  if (cleanTz && cleanTz.includes('/')) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: cleanTz }).format(new Date());
      return cleanTz;
    } catch {
      /* fallback below */
    }
  }
  const cleanState = String(rawState || '').trim().toUpperCase();
  if (cleanState && STATE_TIMEZONE_LOOKUP[cleanState]) {
    return STATE_TIMEZONE_LOOKUP[cleanState];
  }
  return '';
}

export function localWallClockToUtcIso(year, month, day, hour, minute, timeZone) {
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const offsetAt = (utcMs) => {
      const parts = fmt.formatToParts(new Date(utcMs));
      const map = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
      }
      const tzAsUtcMs = Date.UTC(
        Number(map.year || year),
        Number(map.month || month) - 1,
        Number(map.day || day),
        Number(map.hour || hour) % 24,
        Number(map.minute || minute),
        0
      );
      return tzAsUtcMs - utcMs;
    };
    const firstGuess = guessUtcMs - offsetAt(guessUtcMs);
    return new Date(guessUtcMs - offsetAt(firstGuess)).toISOString();
  } catch {
    return new Date(guessUtcMs).toISOString();
  }
}

export function buildUpcomingWeekdaySetupSlots(timeZone = 'America/Chicago', baseDate = new Date()) {
  const safeTz = resolveBookingInitialTimezone(timeZone) || 'America/Chicago';
  const startMs = Number.isFinite(baseDate?.getTime?.()) ? baseDate.getTime() : Date.now();
  const days = [];
  let cursorOffset = 1;
  while (days.length < 5 && cursorOffset <= 14) {
    const probe = new Date(startMs + cursorOffset * 24 * 3600 * 1000);
    let weekdayShort = 'Mon';
    let year = probe.getUTCFullYear();
    let month = probe.getUTCMonth() + 1;
    let day = probe.getUTCDate();
    let dayTitle = '';
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: safeTz,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).formatToParts(probe);
      const map = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value;
      }
      weekdayShort = map.weekday || weekdayShort;
      dayTitle = `${map.weekday}, ${map.month} ${map.day}`;
      const numParts = new Intl.DateTimeFormat('en-US', {
        timeZone: safeTz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(probe);
      const numMap = {};
      for (const p of numParts) {
        if (p.type !== 'literal') numMap[p.type] = p.value;
      }
      year = Number(numMap.year || year);
      month = Number(numMap.month || month);
      day = Number(numMap.day || day);
    } catch {
      const dow = probe.getUTCDay();
      weekdayShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow];
      dayTitle = `${weekdayShort} ${month}/${day}`;
    }

    if (weekdayShort !== 'Sat' && weekdayShort !== 'Sun') {
      const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (!days.some((d) => d.dateKey === dateKey)) {
        const slots = BOOKING_SLOT_DAILY_TIMES.map((t) => {
          const slotIso = localWallClockToUtcIso(year, month, day, t.hour, t.minute, safeTz);
          const slotLabel = `${dayTitle} at ${t.display} (${safeTz})`;
          return {
            key: `${dateKey}-${t.hour}-${t.minute}`,
            timeDisplay: t.display,
            slotIso,
            slotLabel,
          };
        });
        days.push({ dateKey, dayTitle, slots });
      }
    }
    cursorOffset += 1;
  }
  return days;
}

function cleanQueryStr(val, max = 140) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function CommanderNativeSetupSchedulerView({ slug = 'book', prefill = {} }) {
  const initialServerTz = resolveBookingInitialTimezone(prefill.tz, prefill.state);
  const [organizationName, setOrganizationName] = useState(prefill.org || '');
  const [contactEmail, setContactEmail] = useState(prefill.email || '');
  const [contactPhone, setContactPhone] = useState(prefill.phone || '');
  const [tableCount, setTableCount] = useState(prefill.tables || '12');
  const [city] = useState(prefill.city || '');
  const [stateCode] = useState(prefill.state || '');
  const [outreachToken] = useState(prefill.outreach || '');
  const [timezone, setTimezone] = useState(initialServerTz || 'America/Chicago');
  const [notes, setNotes] = useState('');
  const [selectedSlotIso, setSelectedSlotIso] = useState('');
  const [selectedSlotLabel, setSelectedSlotLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  useEffect(() => {
    if (initialServerTz) return;
    try {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (browserTz && browserTz.includes('/')) {
        setTimezone(browserTz);
      }
    } catch {
      /* keep America/Chicago default */
    }
  }, [initialServerTz]);

  const slotDays = useMemo(() => buildUpcomingWeekdaySetupSlots(timezone), [timezone]);

  useEffect(() => {
    const firstSlot = slotDays[0]?.slots?.[0] || null;
    if (!firstSlot) return;
    let matchedSlot = null;
    for (const d of slotDays) {
      const hit = d.slots.find((s) => s.slotIso === selectedSlotIso);
      if (hit) {
        matchedSlot = hit;
        break;
      }
    }
    if (!selectedSlotIso || !matchedSlot) {
      setSelectedSlotIso(firstSlot.slotIso);
      setSelectedSlotLabel(firstSlot.slotLabel);
    } else if (matchedSlot.slotLabel !== selectedSlotLabel) {
      setSelectedSlotLabel(matchedSlot.slotLabel);
    }
  }, [slotDays, selectedSlotIso, selectedSlotLabel]);

  const liveJaqkFloorHref = useMemo(() => {
    const params = new URLSearchParams({
      demo: 'jaqk',
      fast: '1',
      role: 'owner',
    });
    if (organizationName.trim()) params.set('org', organizationName.trim().slice(0, 80));
    if (city) params.set('city', city);
    if (stateCode) params.set('state', stateCode);
    if (tableCount) params.set('tables', String(tableCount));
    if (outreachToken) params.set('outreach', outreachToken);
    return `https://commander.smarter.poker/commander/tables?${params.toString()}`;
  }, [city, organizationName, outreachToken, stateCode, tableCount]);

  const pageUrl = `${COMMANDER_SITE_URL}/${slug}`;
  const bookingJsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${pageUrl}#software`,
      name: 'Club Commander - Book 15-Minute Live Floor Setup Call',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: pageUrl,
      isAccessibleForFree: true,
      description:
        'Schedule A 15-Minute Club Commander Poker Room Setup Call To Pre-Load Tournament Blind Structures, Digital Waitlists, And Smart TV Floor Clocks.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      provider: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${pageUrl}#faq`,
      mainEntity: BOOKING_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  ];

  const handleDownloadIcs = () => {
    if (!confirmedBooking?.icsContent || typeof window === 'undefined') return;
    const blob = new Blob([confirmedBooking.icsContent], {
      type: 'text/calendar;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = confirmedBooking.icsFilename || 'smarter-poker-club-commander-setup-call.ics';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    if (!contactEmail.trim() || !contactEmail.includes('@')) {
      setErrorMsg('Please Enter A Valid Contact Email Address.');
      return;
    }
    if (!selectedSlotIso) {
      setErrorMsg('Please Choose A 15-Minute Weekday Setup Slot.');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'book_commander_setup_call',
          organizationName: organizationName.trim() || 'Poker Room',
          city: city || undefined,
          state: stateCode || undefined,
          tables: Number(tableCount) > 0 ? Number(tableCount) : undefined,
          email: contactEmail.trim(),
          phone: contactPhone.trim() || undefined,
          timezone,
          slotIso: selectedSlotIso,
          slotLabel: selectedSlotLabel,
          currentSystemNotes: notes.trim() || undefined,
          outreachToken: outreachToken || undefined,
          landingPath: '/club-commander/' + slug,
          honeypot: '',
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.ok) {
        setErrorMsg(json?.error || 'Could Not Confirm Setup Call. Please Try Again.');
        return;
      }
      setConfirmedBooking(json);
    } catch {
      setErrorMsg('Network Error Scheduling Setup Call. Please Try Again.');
    } finally {
      setSubmitting(false);
    }
  };

  const tzOptions = BOOKING_TIMEZONE_OPTIONS.some((o) => o.value === timezone)
    ? BOOKING_TIMEZONE_OPTIONS
    : [{ value: timezone, label: `${timezone} (Auto-Detected)` }, ...BOOKING_TIMEZONE_OPTIONS];

  return (
    <div style={{ minHeight: '100dvh', background: '#0B1220', color: '#E2E8F0' }}>
      <SEOHead
        title="Book Club Commander Setup Call"
        description="Schedule A 15-Minute Club Commander Poker Room Setup Call And Pre-Load Your Tournament Blind Structures, Digital Waitlists, And 4K Lobby TV Clocks."
        canonical={`/club-commander/${slug}`}
        markdownUrl={`${pageUrl}.md`}
        jsonLd={bookingJsonLd}
      />
      <UniversalHeader />

      <main
        id="main-content"
        data-testid="commander-native-setup-scheduler"
        style={{ maxWidth: 960, margin: '0 auto', padding: '28px 18px 64px' }}
      >
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94A3B8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#00D4FF' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#00D4FF' }}>Club Commander</Link>
          {' / '}
          <span>Book 15-Minute Setup Call</span>
        </nav>

        <header
          style={{
            background: '#131E32',
            border: '1.5px solid #00D4FF',
            padding: 26,
            marginBottom: 22,
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 900,
              color: '#00D4FF',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              marginBottom: 8,
            }}
          >
            Club Commander · 1-Click Live Floor Onboarding
          </div>
          <h1
            style={{
              fontSize: 'clamp(24px, 4vw, 34px)',
              fontWeight: 900,
              margin: '0 0 10px',
              color: '#F8FAFC',
            }}
          >
            {organizationName.trim()
              ? `Book Your 15-Minute Club Commander Setup Call For ${organizationName.trim()}`
              : 'Book Your 15-Minute Club Commander Live Floor Setup Call'}
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: '#CBD5E1', margin: 0, maxWidth: 820 }}>
            Pick A 15-Minute Weekday Window In Your Local Timezone. We Pre-Load Your Cash Stakes, Daily Tournament Structures, And 4K Lobby TV Waitlist Board Before We Connect.
          </p>
        </header>

        {confirmedBooking ? (
          <section
            data-testid="commander-booking-confirmed-panel"
            style={{
              background: '#131E32',
              border: '1.5px solid #00D4FF',
              padding: 26,
              display: 'grid',
              gap: 16,
              marginBottom: 24,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 900, color: '#00D4FF', textTransform: 'uppercase' }}>
              Setup Call Confirmed
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 900, color: '#F8FAFC', margin: 0 }}>
              {`${confirmedBooking.organizationName || organizationName || 'Poker Room'} · ${confirmedBooking.slotLabel || selectedSlotLabel}`}
            </h2>
            <p style={{ fontSize: 14.5, color: '#CBD5E1', margin: 0, lineHeight: 1.6 }}>
              Your 15-Minute Club Commander Setup Call Is Locked In. Add The Calendar Invite Below Or Test-Drive The Live 24/7 Club JAQK Floor Right Now With Zero Login Required.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button
                type="button"
                data-testid="download-booking-ics-btn"
                onClick={handleDownloadIcs}
                style={{
                  minHeight: 46,
                  padding: '10px 20px',
                  background: '#00D4FF',
                  color: '#0B1220',
                  border: '1px solid #00D4FF',
                  fontWeight: 900,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Download Calendar Invite (ICS)
              </button>

              <a
                href={confirmedBooking.jaqkDemoUrl || liveJaqkFloorHref}
                data-testid="explore-jaqk-while-waiting-cta"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 46,
                  padding: '10px 20px',
                  background: '#0B1220',
                  color: '#00D4FF',
                  border: '1px solid #00D4FF',
                  fontWeight: 800,
                  fontSize: 14,
                  textDecoration: 'none',
                }}
              >
                Explore Live 24/7 Club JAQK Floor While You Wait
              </a>
            </div>
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            data-testid="commander-setup-booking-form"
            style={{
              background: '#131E32',
              border: '1px solid rgba(0, 212, 255, 0.38)',
              padding: 24,
              display: 'grid',
              gap: 18,
              marginBottom: 24,
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: 14,
              }}
            >
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#E2E8F0' }}>
                  Organization / Poker Room Name
                </span>
                <input
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="e.g. Lodge Card Club"
                  style={{
                    background: '#0B1220',
                    color: '#F8FAFC',
                    border: '1px solid #334155',
                    padding: '10px 12px',
                    fontSize: 14,
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#E2E8F0' }}>
                  Contact Email
                </span>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="gm@yourpokerroom.com"
                  style={{
                    background: '#0B1220',
                    color: '#F8FAFC',
                    border: '1px solid #334155',
                    padding: '10px 12px',
                    fontSize: 14,
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#E2E8F0' }}>
                  Mobile / Desk Phone (Optional)
                </span>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="(512) 555-0199"
                  style={{
                    background: '#0B1220',
                    color: '#F8FAFC',
                    border: '1px solid #334155',
                    padding: '10px 12px',
                    fontSize: 14,
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#E2E8F0' }}>
                  Poker Table Count
                </span>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={tableCount}
                  onChange={(e) => setTableCount(e.target.value)}
                  style={{
                    background: '#0B1220',
                    color: '#F8FAFC',
                    border: '1px solid #334155',
                    padding: '10px 12px',
                    fontSize: 14,
                  }}
                />
              </label>
            </div>

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#E2E8F0' }}>
                Your Local Timezone
              </span>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                style={{
                  background: '#0B1220',
                  color: '#F8FAFC',
                  border: '1px solid #334155',
                  padding: '10px 12px',
                  fontSize: 14,
                }}
              >
                {tzOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#00D4FF' }}>
                Select A 15-Minute Weekday Setup Slot (Next 5 Business Days)
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
                  gap: 10,
                }}
              >
                {slotDays.map((day) => (
                  <div
                    key={day.dateKey}
                    style={{
                      background: '#0B1220',
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      padding: 10,
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: '#F8FAFC' }}>
                      {day.dayTitle}
                    </div>
                    {day.slots.map((slot) => {
                      const active = selectedSlotIso === slot.slotIso;
                      return (
                        <button
                          key={slot.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelectedSlotIso(slot.slotIso);
                            setSelectedSlotLabel(slot.slotLabel);
                          }}
                          style={{
                            padding: '8px 10px',
                            fontSize: 13,
                            fontWeight: active ? 900 : 700,
                            background: active ? '#00D4FF' : '#131E32',
                            color: active ? '#0B1220' : '#E2E8F0',
                            border: active ? '1.5px solid #00D4FF' : '1px solid #334155',
                            cursor: 'pointer',
                          }}
                        >
                          {slot.timeDisplay}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#E2E8F0' }}>
                What Are You Running Today? Bravo / PokerAtlas / TTD / Spreadsheets
              </span>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What are you running today? Bravo / PokerAtlas / TTD / Spreadsheets"
                style={{
                  background: '#0B1220',
                  color: '#F8FAFC',
                  border: '1px solid #334155',
                  padding: '10px 12px',
                  fontSize: 14,
                  fontFamily: 'inherit',
                }}
              />
            </label>

            {errorMsg ? (
              <div
                role="alert"
                style={{
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(248, 113, 113, 0.55)',
                  color: '#FECACA',
                  padding: '10px 12px',
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {errorMsg}
              </div>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <button
                type="submit"
                disabled={submitting}
                data-testid="confirm-commander-setup-call-btn"
                style={{
                  minHeight: 46,
                  padding: '10px 22px',
                  background: '#00D4FF',
                  color: '#0B1220',
                  border: '1px solid #00D4FF',
                  fontWeight: 900,
                  fontSize: 14,
                  cursor: submitting ? 'wait' : 'pointer',
                }}
              >
                {submitting ? 'Locking In Your 15-Min Slot...' : 'Confirm 15-Minute Setup Call'}
              </button>

              <a
                href={liveJaqkFloorHref}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 46,
                  padding: '10px 18px',
                  background: '#0B1220',
                  color: '#38BDF8',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  fontWeight: 800,
                  fontSize: 13.5,
                  textDecoration: 'none',
                }}
              >
                Explore Live 24/7 Club JAQK Floor First
              </a>
            </div>
          </form>
        )}

        <section
          aria-labelledby="commander-booking-faq"
          style={{
            background: '#131E32',
            border: '1px solid rgba(148, 184, 224, 0.24)',
            padding: 22,
          }}
        >
          <h2 id="commander-booking-faq" style={{ fontSize: 19, color: '#F8FAFC', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {BOOKING_FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 12 }}>
              <h3 style={{ fontSize: 15.5, color: '#F8FAFC', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#CBD5E1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}

export async function getServerSideProps({ params, req, res, query }) {
  const slug = String(params?.slug || '').trim().toLowerCase();
  if (BOOKING_SLUGS.has(slug)) {
    const wantsMd =
      query?.format === 'md' ||
      String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
    const pageUrl = `${COMMANDER_SITE_URL}/${slug}`;
    if (wantsMd && res) {
      const mdLines = [
        '# Book Club Commander Setup Call | Smarter.Poker',
        '',
        `URL: ${pageUrl}`,
        '',
        '## Overview',
        'Schedule A 15-Minute Club Commander Setup Call In Your Local Timezone To Pre-Load Your Tournament Blind Structures, Cash Waitlists, And 4K Lobby TV Clocks.',
        '',
        '## Live Sandbox',
        '- [Explore Live 24/7 Club JAQK Floor](https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner)',
      ];
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
      res.statusCode = 200;
      res.end(mdLines.join('\n'));
      return { props: {} };
    }
    const prefill = {
      org: cleanQueryStr(query?.org || query?.organizationName, 140),
      city: cleanQueryStr(query?.city, 80),
      state: cleanQueryStr(query?.state, 16).toUpperCase(),
      tables: cleanQueryStr(query?.tables, 8),
      email: cleanQueryStr(query?.email, 160),
      phone: cleanQueryStr(query?.phone, 40),
      tz: cleanQueryStr(query?.tz || query?.timezone, 64),
      outreach: cleanQueryStr(query?.outreach, 64),
    };
    const hasPersonalPrefill = Boolean(
      prefill.org || prefill.email || prefill.phone || prefill.outreach
    );
    if (res) {
      res.setHeader('Vary', 'Accept');
      res.setHeader(
        'Cache-Control',
        hasPersonalPrefill
          ? 'private, no-store'
          : 'public, s-maxage=600, stale-while-revalidate=3600'
      );
    }
    return {
      props: {
        slug,
        isSetupScheduler: true,
        initialBookingPrefill: prefill,
      },
    };
  }

  const page = findCommanderPage(slug);
  if (!page) {
    return { notFound: true };
  }

  const pageUrl = `${COMMANDER_SITE_URL}/${page.slug}`;
  const carried = carriedComparisonFor(`/club-commander/${page.slug}`);
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const mdLines = [
      `# ${page.heading} | Smarter.Poker`,
      '',
      `URL: ${pageUrl}`,
      '',
      '## Quick Answer (2027)',
      page.lead,
      '',
      '## Key Capabilities',
      ...page.bullets.map((b) => `- ${b}`),
      '',
      ...(Array.isArray(page.comparisonRows)
        ? [
            '## Side-By-Side Comparison',
            '| Capability | Club Commander | Other System |',
            '| --- | --- | --- |',
            ...page.comparisonRows.map((r) => `| ${r.feature} | ${r.commander} | ${r.competitor} |`),
            '',
            ...competitorSourcesMarkdown(page.checked),
            '',
          ]
        : []),
      '## Frequently Asked Questions',
      ...page.faqs.flatMap((f) => [`### ${f.q}`, f.a, '']),
      ...carriedComparisonMarkdown(carried),
      '## Related Club Commander Links',
      `- [Club Commander Overview](${COMMANDER_SITE_URL})`,
      '- [Claim Your Poker Room Free](https://smarter.poker/hub/poker-near-me/claim-venue)',
      '- [Open Live Club Commander Console](https://smarter.poker/hub/commander)',
    ];
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(mdLines.join('\n'));
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }

  return { props: { slug: page.slug, carried } };
}

export default function ClubCommanderDetailPage({
  slug,
  carried = null,
  isSetupScheduler = false,
  initialBookingPrefill = null,
}) {
  if (isSetupScheduler || BOOKING_SLUGS.has(String(slug || '').toLowerCase())) {
    return (
      <CommanderNativeSetupSchedulerView
        slug={slug || 'book'}
        prefill={initialBookingPrefill || {}}
      />
    );
  }
  const page = findCommanderPage(slug) || COMMANDER_PAGES[0];
  const pageUrl = `${COMMANDER_SITE_URL}/${page.slug}`;
  const related = COMMANDER_PAGES.filter((p) => p.slug !== page.slug);

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${pageUrl}#software`,
      name: `Club Commander - ${page.title}`,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: pageUrl,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      description: page.description,
      featureList: page.bullets,
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '#commander-capabilities', '#commander-page-faq'],
      },
      provider: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [...page.faqs, ...(carried?.faqs || [])].map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: COMMANDER_SITE_URL },
        { '@type': 'ListItem', position: 3, name: page.title, item: pageUrl },
      ],
    },
    ...(page.slug === '2027-home-game-benchmark'
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: '2027 State Of Home Poker Games Open-Data Benchmark',
            description: page.description,
            url: pageUrl,
            license: 'https://creativecommons.org/licenses/by/4.0/',
            creator: {
              '@type': 'Organization',
              '@id': 'https://smarter.poker/#organization',
              name: 'Smarter.Poker',
              url: 'https://smarter.poker',
            },
            distribution: [
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/json',
                contentUrl: 'https://smarter.poker/api/ai/home-games?dataset=2027',
              },
              {
                '@type': 'DataDownload',
                encodingFormat: 'text/csv',
                contentUrl: 'https://smarter.poker/api/ai/home-games?dataset=2027&format=csv',
              },
            ],
          },
        ]
      : []),
    ...(Array.isArray(page.howToSteps) && page.howToSteps.length > 0
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'HowTo',
            name: page.heading,
            description: page.description,
            step: page.howToSteps.map((s, idx) => ({
              '@type': 'HowToStep',
              position: idx + 1,
              name: s.name,
              text: s.text,
            })),
          },
        ]
      : []),
  ];

  return (
    <div style={{ minHeight: '100dvh', background: '#06101f', color: '#e2e8f0' }}>
      <SEOHead
        title={page.title}
        description={page.description}
        canonical={`/club-commander/${page.slug}`}
        markdownUrl={`${pageUrl}.md`}
        ogImage={`/api/og/club-commander?title=${encodeURIComponent(page.title)}&category=${encodeURIComponent(`Club Commander ${page.category}`)}`}
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>{page.title}</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', padding: 26, marginBottom: 24 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
            Club Commander · {page.category}
          </div>
          <h1 style={{ fontSize: 'clamp(24px, 4vw, 34px)', fontWeight: 900, margin: '0 0 10px', color: '#f8fafc' }}>
            {page.heading}
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px', maxWidth: 840 }}>
            {page.lead}
          </p>
          <AiQuickAnswerBox
            label={`Quick Answer (2027) - ${page.title}`}
            summary={`${page.lead} Club Commander Runs In Any Modern Browser On Existing Floor Tablets And Smart TVs With $0 Proprietary Hardware CapEx.`}
            links={[
              { label: '2027 Poker Room Software Rankings', href: '/club-commander/best-poker-room-management-software' },
              { label: 'Try Live Interactive Demo', href: '/club-commander/demo' },
            ]}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link
              href="/hub/poker-near-me/claim-venue"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#06101f',
                fontWeight: 900,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Claim Your Poker Room Free
            </Link>
            <Link
              href="/hub/commander"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Launch Club Commander
            </Link>
          </div>
        </header>

        {Array.isArray(page.comparisonRows) && page.comparisonRows.length > 0 ? (
          <section aria-labelledby="commander-compare-table" style={{ marginBottom: 24, overflowX: 'auto' }}>
            <h2 id="commander-compare-table" style={{ fontSize: 20, color: '#f8fafc', marginBottom: 12 }}>
              Side-By-Side Poker Room Software Comparison
            </h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)' }}>
              <thead>
                <tr style={{ background: '#081828', textAlign: 'left' }}>
                  <th style={{ padding: '12px 14px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Capability</th>
                  <th style={{ padding: '12px 14px', fontSize: 13, color: '#00d4ff', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Club Commander</th>
                  <th style={{ padding: '12px 14px', fontSize: 13, color: '#cbd5e1', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Other System</th>
                </tr>
              </thead>
              <tbody>
                {page.comparisonRows.map((row) => (
                  <tr key={row.feature} style={{ borderBottom: '1px solid rgba(148,184,224,0.14)' }}>
                    <td style={{ padding: '12px 14px', fontWeight: 700, color: '#f8fafc', fontSize: 14 }}>{row.feature}</td>
                    <td style={{ padding: '12px 14px', color: '#5cc8fb', fontWeight: 700, fontSize: 14 }}>{row.commander}</td>
                    <td style={{ padding: '12px 14px', color: '#cbd5e1', fontSize: 14 }}>{row.competitor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CompetitorSources checked={page.checked} />
          </section>
        ) : null}

        <CarriedComparison comparison={carried} />

        <section aria-labelledby="commander-capabilities" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="commander-capabilities" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Key Operator Capabilities
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 14.5 }}>
            {page.bullets.map((b) => (
              <li key={b} style={{ marginBottom: 6 }}>{b}</li>
            ))}
          </ul>
        </section>

        {Array.isArray(page.howToSteps) && page.howToSteps.length > 0 ? (
          <section aria-labelledby="commander-howto" style={{ background: '#0a1a2b', border: '1px solid rgba(92, 200, 251, 0.35)', padding: 22, marginBottom: 24 }}>
            <h2 id="commander-howto" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
              Step-By-Step Migration Playbook
            </h2>
            <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 14.5 }}>
              {page.howToSteps.map((s) => (
                <li key={s.name} style={{ marginBottom: 10 }}>
                  <strong style={{ color: '#f8fafc' }}>{s.name}:</strong> {s.text}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {page.slug === 'pricing' ? <CommanderRoiCalculator /> : null}
        {page.category === 'Compare' && page.slug !== 'pricing' ? (
          <div data-testid="commander-annual-savings-calculator">
            <CommanderRoiCalculator />
          </div>
        ) : null}
        {page.slug === 'embeds' ? <CommanderEmbedBuilder /> : null}

        <NextStepSessionChain
          heading="Recommended Next Steps For Poker Hosts & Cardrooms"
          steps={[
            { href: '/club-commander/demo', label: 'Launch Interactive Club Commander Demo' },
            { href: '/tools/home-game-director', label: 'Open Free Blind Clock & Cash Calculator' },
            { href: '/hub/home-games/in', label: 'Browse Verified Home Games By State' },
            { href: '/club-commander/home-game-partners', label: 'Get Free Embeds & Partner Badges' },
          ]}
        />

        <SmarterScheduleEmbedBox
          label="Embed Live Club Commander Floor & Tournament Schedules Free"
          description="Paste This Zero-Cookie Iframe On Your Casino, Cardroom, Or Poker Club Website To Display Live Verified Tables And Schedules Automatically."
          embedUrl="https://smarter.poker/embed/daily-tournaments?state=NV"
          iframeTitle={`${page.title} | Club Commander`}
        />

        <section aria-labelledby="commander-page-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="commander-page-faq" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Frequently Asked Questions
          </h2>
          {page.faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="commander-more" style={{ marginBottom: 16 }}>
          <h2 id="commander-more" style={{ fontSize: 19, color: '#f8fafc', marginBottom: 12 }}>
            Explore More Club Commander Solutions
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {related.map((r) => (
              <Link
                key={r.slug}
                href={`/club-commander/${r.slug}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.28)',
                  color: '#38bdf8',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                {r.title}
              </Link>
            ))}
          </div>
        </section>

        <div style={{ margin: '24px 0' }}>
          <SmarterConversionCta
            eyebrow="Club Commander Poker Room Software"
            title={`Run ${page.title} In Any Browser With Zero Proprietary Hardware`}
            description="Claim Your Venue Listing Free, Test Digital Waitlists And Tournament Clocks, And Onboard Floor Staff In Minutes."
            primaryLabel="Claim Your Poker Room Free"
            primaryHref="/hub/poker-near-me/claim-venue"
            secondaryLabel="Try Interactive Demo"
            secondaryHref="/club-commander/demo"
            highlights={['Browser-Based OS', 'SMS Waitlist Alerts', 'TV Clock Sync']}
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={`club-commander-${page.slug}`}
            title={`Save Club Commander Specs & Launch Your Free Room Account`}
            redirectPath={`/club-commander/${page.slug}`}
          />
          <div style={{ marginTop: 20 }}>
            <AiPromptLauncher
              title={page.title}
              canonicalUrl={`${COMMANDER_SITE_URL}/${page.slug}`}
              markdownUrl={`${COMMANDER_SITE_URL}/${page.slug}?format=md`}
            />
          </div>
          <div style={{ marginTop: 20 }}>
            <CitationBacklinkBox
              title={page.title}
              canonicalUrl={`${COMMANDER_SITE_URL}/${page.slug}`}
              badgeType="research"
              badgeLabel="Club Commander B2B"
              badgeValue="Smarter.Poker Cardroom Suite"
              summary={page.summary || page.description}
              publishedYear={new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/Chicago',
                year: 'numeric',
              }).format(new Date())}
              slug={`club-commander-${page.slug}`}
            />
          </div>
          <SmarterExitIntentOffer
            context={`club-commander-${page.slug}`}
            redirectPath={`/club-commander/${page.slug}`}
            headline="Before You Go: Claim Your Poker Room Listing & Test Club Commander"
            subline="Create Your Free Smarter.Poker Account To Claim Your Venue, Preview Waitlists & Explore Club Commander."
          />
        </div>
      </main>
    </div>
  );
}
