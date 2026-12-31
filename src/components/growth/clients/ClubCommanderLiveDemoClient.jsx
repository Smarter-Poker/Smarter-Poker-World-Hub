import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

const SETUP_CALL_SLOTS = [
  'Today 2:00 PM CT',
  'Today 4:30 PM CT',
  'Tomorrow 10:00 AM CT',
  'Tomorrow 1:30 PM CT',
  'Tomorrow 5:00 PM CT',
];

function readOutreachCookieSafe() {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') return '';
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== 'sp_jaqk_outreach') continue;
    try {
      const val = decodeURIComponent(part.slice(eq + 1).trim());
      if (/^ao_[0-9a-f]{16,64}$/i.test(val)) return val;
    } catch {
      /* ignore */
    }
  }
  return '';
}

function humanizePreviewSlug(raw) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!clean) return '';
  const upperWords = new Set(['nlh', 'plo', 'tx', 'ca', 'fl', 'nv', 'ny', 'pa', 'nj', 'vip', 'tv']);
  return clean
    .split('-')
    .filter(Boolean)
    .map((w) => (upperWords.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

const LIVE_DEMO_SURFACES = [
  {
    key: 'dashboard',
    badge: 'Full Operator Console',
    title: 'Main Floor & Brush Command Center',
    desc: 'Open The Full 22-Table Floor Overview, Active Games, And Staff Navigation.',
    href: 'https://smarter.poker/commander/demo',
    cta: 'Launch Full Dashboard',
  },
  {
    key: 'tables',
    badge: '22 Live Tables',
    title: 'Interactive Floor Map & Table Seating',
    desc: 'Inspect Active 1/3 NLH, 2/5 NLH, And PLO Tables With Live Seat Occupancy.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/tables',
    cta: 'Open Live Floor Tables',
  },
  {
    key: 'tournaments',
    badge: 'Ticking Blind Clock',
    title: 'Tournament Director & Payout Engine',
    desc: 'Control Live Blind Levels, Entrants, Rebuys, Add-Ons, And Balanced Table Moves.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/tournaments',
    cta: 'Open Live Tournaments',
  },
  {
    key: 'waitlist_tv',
    badge: '4K Smart TV Display',
    title: 'Lobby Waitlist & Paging TV Board',
    desc: 'Preview The High-Contrast 16:9 Lobby Waitlist Screen For Overhead Room TVs.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/displays/waitlist',
    cta: 'Open Waitlist TV Board',
  },
  {
    key: 'table_tablets',
    badge: 'Dealer Box Tablet',
    title: 'Table-Side Dealer & Time-Collection Tablet',
    desc: 'Test Seat Check-Ins, Time-Rake Timers, And Floor Call Buttons At The Felt.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/table-tablets',
    cta: 'Open Dealer Table Tablet',
  },
  {
    key: 'cashier',
    badge: 'Cage & Chip Vault',
    title: 'Cashier Cage, Buy-Ins & Drop Reconciliation',
    desc: 'Walk Through Player Buy-In Receipts, Chip Inventory, And Shift Audits.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/cashier',
    cta: 'Open Cashier Cage',
  },
  {
    key: 'kiosk',
    badge: 'Lobby Walk-In Kiosk',
    title: 'Self-Service Player Check-In Kiosk',
    desc: 'Experience How Walk-In Guests Join Cash Lists And Print Tournament Seat Tickets.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/kiosk',
    cta: 'Open Walk-In Kiosk',
  },
];

const SAMPLE_CREDENTIALS = [
  { key: 'email', label: 'Sample Operator Email', value: 'demo@clubjaqk.com' },
  { key: 'password', label: 'Sample Operator Password', value: 'ClubJAQK247!' },
  { key: 'pin', label: 'Floor Manager PIN', value: '1234' },
];

export default function ClubCommanderLiveDemoClient({
  initialTelemetry = null,
  previewVenue = null,
}) {
  const mountedAtRef = useRef(Date.now());
  const [copiedKey, setCopiedKey] = useState('');
  const [roomName, setRoomName] = useState(previewVenue?.name || '');
  const [city, setCity] = useState(previewVenue?.city || '');
  const [stateCode, setStateCode] = useState(previewVenue?.state || '');
  const [tableCount, setTableCount] = useState(
    previewVenue?.pokerTables ? String(previewVenue.pokerTables) : '12'
  );
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [capturedResult, setCapturedResult] = useState(null);

  const [urlPreviewFallback, setUrlPreviewFallback] = useState(null);
  const [outreachToken, setOutreachToken] = useState(previewVenue?.outreachToken || '');

  // Instant Whisper Callback & 10-Min Setup Call Drawers
  const [whisperOpen, setWhisperOpen] = useState(false);
  const [whisperPhone, setWhisperPhone] = useState('');
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperError, setWhisperError] = useState('');
  const [whisperDone, setWhisperDone] = useState(null);

  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSlot, setBookingSlot] = useState(SETUP_CALL_SLOTS[2]);
  const [bookingContact, setBookingContact] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingDone, setBookingDone] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search || '');
    const qOutreach = (sp.get('outreach') || readOutreachCookieSafe() || '').trim();
    if (/^ao_[0-9a-f]{16,64}$/i.test(qOutreach)) {
      setOutreachToken((prev) => prev || qOutreach);
    }
    const qPreview = (sp.get('preview') || '').trim();
    const qOrg = (sp.get('org') || '').trim();
    const qCity = (sp.get('city') || '').trim();
    const qState = (sp.get('state') || '').trim().toUpperCase().slice(0, 2);
    const qTables = Number(sp.get('tables'));
    const qVenueId = (sp.get('venue_id') || sp.get('venueId') || '').trim();

    if (!previewVenue && (qPreview || qOrg)) {
      const resolvedTables =
        Number.isFinite(qTables) && qTables > 0 ? Math.max(1, Math.min(200, Math.round(qTables))) : 12;
      const annualSoftwareSavings = Math.max(1200, Math.max(0, resolvedTables * 85 + 250 - 299) * 12);
      const annualWalkawaySavings = Math.round(resolvedTables * 1450);
      setUrlPreviewFallback({
        venueId: /^\d+$/.test(qVenueId) ? Number(qVenueId) : /^\d+$/.test(qPreview) ? Number(qPreview) : null,
        slug: !/^\d+$/.test(qPreview) ? qPreview : null,
        name: qOrg || humanizePreviewSlug(qPreview) || 'Your Poker Room',
        city: qCity || null,
        state: /^[A-Z]{2}$/.test(qState) ? qState : null,
        pokerTables: resolvedTables,
        games: ['1/2 NLH', '2/5 NLH', '1/2/5 PLO'],
        annualSoftwareSavings,
        annualWalkawaySavings,
        totalEstimatedAnnualValue: annualSoftwareSavings + annualWalkawaySavings,
      });
    }
    if (qOrg || qPreview) {
      setRoomName((prev) => prev || qOrg || humanizePreviewSlug(qPreview));
    }
    if (qCity) setCity((prev) => prev || qCity);
    if (/^[A-Z]{2}$/.test(qState)) setStateCode((prev) => prev || qState);
    if (Number.isFinite(qTables) && qTables > 0) {
      setTableCount(String(Math.max(1, Math.min(200, Math.round(qTables)))));
    }
  }, [previewVenue]);

  const activePreview = useMemo(() => {
    const src = previewVenue || urlPreviewFallback;
    if (!src || typeof src !== 'object') return null;
    const tables = Math.max(1, Math.min(200, Number(src.pokerTables) || Number(tableCount) || 12));
    const annualSoftwareSavings =
      Number(src.annualSoftwareSavings) > 0
        ? Number(src.annualSoftwareSavings)
        : Math.max(1200, Math.max(0, tables * 85 + 250 - 299) * 12);
    const annualWalkawaySavings =
      Number(src.annualWalkawaySavings) > 0 ? Number(src.annualWalkawaySavings) : tables * 1450;
    return {
      ...src,
      name: String(src.name || roomName || 'Your Poker Room').trim(),
      city: src.city || city || null,
      state: src.state || stateCode || null,
      pokerTables: tables,
      games:
        Array.isArray(src.games) && src.games.length > 0
          ? src.games
          : ['1/2 NLH', '2/5 NLH', '1/2/5 PLO'],
      annualSoftwareSavings,
      annualWalkawaySavings,
      totalEstimatedAnnualValue: annualSoftwareSavings + annualWalkawaySavings,
    };
  }, [previewVenue, urlPreviewFallback, roomName, city, stateCode, tableCount]);

  const activeOrgLabel = (activePreview?.name || roomName.trim() || 'Your Poker Room').trim();
  const activeTablesInt = Math.max(
    1,
    Math.min(200, Number(activePreview?.pokerTables || tableCount) || 12)
  );

  const activateFreeTrialHref = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('tier', 'club');
    sp.set('trial_days', '30');
    if (activeOrgLabel) sp.set('org', activeOrgLabel);
    const c = activePreview?.city || city.trim();
    const s = (activePreview?.state || stateCode.trim()).toUpperCase();
    if (c) sp.set('city', c);
    if (/^[A-Z]{2}$/.test(s)) sp.set('state', s);
    sp.set('tables', String(activeTablesInt));
    if (activePreview?.venueId) {
      sp.set('venue_id', String(activePreview.venueId));
      sp.set('venueId', String(activePreview.venueId));
    }
    const tok = outreachToken || activePreview?.outreachToken || '';
    if (tok) sp.set('outreach', tok);
    return `/commander/register?${sp.toString()}`;
  }, [activeOrgLabel, activePreview, city, stateCode, activeTablesInt, outreachToken]);

  const interactiveSandboxHref = useMemo(() => {
    const sp = new URLSearchParams();
    if (activeOrgLabel) sp.set('org', activeOrgLabel);
    const c = activePreview?.city || city.trim();
    const s = (activePreview?.state || stateCode.trim()).toUpperCase();
    if (c) sp.set('city', c);
    if (/^[A-Z]{2}$/.test(s)) sp.set('state', s);
    sp.set('tables', String(activeTablesInt));
    if (activePreview?.venueId) sp.set('venueId', String(activePreview.venueId));
    const tok = outreachToken || activePreview?.outreachToken || '';
    if (tok) sp.set('outreach', tok);
    const qs = sp.toString();
    return qs ? `https://smarter.poker/commander/demo?${qs}` : 'https://smarter.poker/commander/demo';
  }, [activeOrgLabel, activePreview, city, stateCode, activeTablesInt, outreachToken]);

  const handleRequestWhisperCallback = async (e) => {
    e.preventDefault();
    const rawPhone = (whisperPhone || phone).trim();
    if (!rawPhone) {
      setWhisperError('Enter A 10-Digit US Or Mobile Number For Instant Setup Callback.');
      return;
    }
    setWhisperBusy(true);
    setWhisperError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_whisper_callback',
          phone: rawPhone,
          organizationName: activeOrgLabel,
          email: email.trim() || undefined,
          city: (activePreview?.city || city.trim()) || undefined,
          state: (activePreview?.state || stateCode.trim()) || undefined,
          tables: activeTablesInt,
          modeledAnnualSavingsDollars: activePreview?.totalEstimatedAnnualValue || undefined,
          outreachToken: outreachToken || activePreview?.outreachToken || undefined,
          honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setWhisperError(body?.error || 'Unable To Queue Callback Right Now. Check Phone Number.');
        return;
      }
      setWhisperDone({
        bridgeInitiated: Boolean(body.bridgeInitiated),
        phone: rawPhone,
      });
    } catch {
      setWhisperError('Network Error Requesting Instant Setup Callback.');
    } finally {
      setWhisperBusy(false);
    }
  };

  const handleBookSetupCall = async (e) => {
    e.preventDefault();
    const rawContact = (bookingContact || email || phone).trim();
    if (!rawContact) {
      setBookingError('Enter Your Work Email Or Mobile Phone To Confirm Your 10-Min Setup Call.');
      return;
    }
    const isEmail = rawContact.includes('@');
    setBookingBusy(true);
    setBookingError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'book_setup_call',
          organizationName: activeOrgLabel,
          email: isEmail ? rawContact : email.trim() || undefined,
          phone: !isEmail ? rawContact : phone.trim() || undefined,
          preferredSlot: bookingSlot,
          city: (activePreview?.city || city.trim()) || undefined,
          state: (activePreview?.state || stateCode.trim()) || undefined,
          tables: activeTablesInt,
          outreachToken: outreachToken || activePreview?.outreachToken || undefined,
          honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setBookingError(body?.error || 'Unable To Book Setup Slot. Please Check Contact.');
        return;
      }
      setBookingDone({ preferredSlot: body.preferredSlot || bookingSlot });
    } catch {
      setBookingError('Network Error Booking 10-Min Setup Call.');
    } finally {
      setBookingBusy(false);
    }
  };

  const telemetry = useMemo(() => {
    const raw = initialTelemetry && typeof initialTelemetry === 'object' ? initialTelemetry : {};
    const runningCashGames =
      Number.isFinite(Number(raw.runningCashGames)) && Number(raw.runningCashGames) > 0
        ? Number(raw.runningCashGames)
        : 6;
    const activeTournaments =
      Number.isFinite(Number(raw.activeTournaments)) && Number(raw.activeTournaments) > 0
        ? Number(raw.activeTournaments)
        : 1;
    const tournamentLevelLabel =
      typeof raw.tournamentLevelLabel === 'string' && raw.tournamentLevelLabel.trim()
        ? raw.tournamentLevelLabel.trim()
        : 'Level 4 Live';
    const activeWaitlistPlayers =
      Number.isFinite(Number(raw.activeWaitlistPlayers)) && Number(raw.activeWaitlistPlayers) >= 0
        ? Number(raw.activeWaitlistPlayers)
        : 14;
    const floorTablesCount =
      Number.isFinite(Number(raw.floorTablesCount)) && Number(raw.floorTablesCount) > 0
        ? Number(raw.floorTablesCount)
        : 22;
    const gameBreakdown = Array.isArray(raw.cashGameStakes) && raw.cashGameStakes.length > 0
      ? raw.cashGameStakes
      : ['1/3 NLH (3 Tables)', '2/5 NLH (2 Tables)', '2/5 PLO (1 Table)'];
    return {
      runningCashGames,
      activeTournaments,
      tournamentLevelLabel,
      activeWaitlistPlayers,
      floorTablesCount,
      gameBreakdown,
    };
  }, [initialTelemetry]);

  const handleCopyValue = async (key, text) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedKey(key);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? '' : prev));
        }, 2400);
      }
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const handleDeployCapture = async (e) => {
    e.preventDefault();
    if (!email.trim() && !phone.trim()) {
      setSubmitError('Enter A Work Email Address Or Mobile Phone Number To Request Deployment.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 1,
          vertical: 'poker_clubs',
          roleType: 'club_manager',
          organizationName: roomName.trim() || 'Prospective Card Room',
          venueName: roomName.trim() || undefined,
          city: city.trim() || undefined,
          state: stateCode.trim().toUpperCase().slice(0, 2) || undefined,
          tableCount: Math.max(1, Math.min(200, Number(tableCount) || 12)),
          email: email.trim(),
          phone: phone.trim(),
          smsOptIn: Boolean(smsOptIn),
          onlineOptIn: true,
          honeypot,
          website_url: honeypot,
          elapsedMs: Math.max(1600, Date.now() - mountedAtRef.current),
          utmSource: 'club_commander_demo',
          utmMedium: 'club_jaqk_showcase',
          utm_source: 'club_commander_demo',
          utm_medium: 'club_jaqk_showcase',
          landingPath: '/club-commander/demo',
          toolConfig: {
            commanderDemoRequested: true,
            sampleShowcaseVenueId: 1996,
            requestedTables: Math.max(1, Math.min(200, Number(tableCount) || 12)),
          },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setSubmitError(body?.error || 'Could Not Submit Room Deployment Request. Please Check Contact.');
        return;
      }
      setCapturedResult({
        tableCode: body.tableCode || 'PC-DEMO',
      });
    } catch {
      setSubmitError('Network Error Submitting Deployment Request. Please Try Again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: '24px', marginBottom: '28px' }}>
      {/* PERSONALIZED ZERO-LOGIN LIVE FLOOR MIRROR (/preview/:slug) */}
      {activePreview ? (
        <section
          aria-label={`Live Floor Mirror For ${activePreview.name}`}
          data-testid="personalized-live-floor-mirror"
          style={{
            background: '#071426',
            border: '2px solid #10b981',
            borderRadius: '16px',
            padding: '24px',
            display: 'grid',
            gap: '18px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
            <div>
              <div
                style={{
                  display: 'inline-block',
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.18)',
                  border: '1px solid #10b981',
                  color: '#34d399',
                  fontSize: '12px',
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginBottom: '10px',
                }}
              >
                Zero-Login Custom Room Floor Preview · Ready In 60 Seconds
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 'clamp(23px, 3.6vw, 32px)', fontWeight: 900, color: '#f8fafc' }}>
                {`Live Floor Mirror For ${activePreview.name}${
                  activePreview.city || activePreview.state
                    ? ` (${[activePreview.city, activePreview.state].filter(Boolean).join(', ')})`
                    : ''
                }`}
              </h2>
              <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.55, color: '#cbd5e1', maxWidth: '860px' }}>
                {`Preview How ${activePreview.name} Runs ${activePreview.pokerTables} Active Tables With 2-Way SMS Waitlist Paging, Overhead 4K Smart TV Tournament Clocks, And Zero Per-Table Licensing Fees.`}
              </p>
            </div>

            <div
              data-testid="preview-walkaway-savings-badge"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                borderRadius: '12px',
                padding: '12px 16px',
                minWidth: '220px',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                Est. Waitlist Walkaway &amp; Fee Savings
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '3px' }}>
                {`$${activePreview.totalEstimatedAnnualValue.toLocaleString()}/Yr`}
              </div>
              <div style={{ fontSize: '11.5px', color: '#94a3b8', marginTop: '2px' }}>
                {`$${activePreview.annualWalkawaySavings.toLocaleString()} Retained Walk-Ins + $${activePreview.annualSoftwareSavings.toLocaleString()} Flat-Rate Savings`}
              </div>
            </div>
          </div>

          {/* SIMULATED BRANDED WAITLIST BOARD + LOBBY TV CLOCK */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              gap: '16px',
            }}
          >
            <div
              data-testid="preview-simulated-waitlist-board"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '12px',
                padding: '16px',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '15px', color: '#f8fafc' }}>
                  {`${activePreview.name} Live Lobby Waitlist TV`}
                </strong>
                <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8' }}>
                  2-Way SMS Seat Hold Active
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {activePreview.games.map((gm) => (
                  <span
                    key={gm}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '8px',
                      background: '#0c213b',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {gm}
                  </span>
                ))}
              </div>
              <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
                {[
                  { player: 'J. Morales', game: '1/2 NLH', status: 'SMS Seat Held (08:42)' },
                  { player: 'C. Henderson', game: '2/5 NLH', status: 'Checked In Via QR' },
                  { player: 'R. Nguyen', game: '1/2/5 PLO', status: 'Next Seat Open' },
                ].map((entry) => (
                  <div
                    key={entry.player}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      background: '#081526',
                      border: '1px solid rgba(148, 184, 224, 0.2)',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontWeight: 800, color: '#f8fafc' }}>
                      {`${entry.player} · ${entry.game}`}
                    </span>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: '#34d399' }}>
                      {entry.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div
              data-testid="preview-simulated-lobby-clock"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                borderRadius: '12px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                textAlign: 'center',
                gap: '8px',
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
                {`${activePreview.name} · 4K Smart TV Tournament Clock`}
              </div>
              <div style={{ fontSize: '38px', fontWeight: 900, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                18:45
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#f8fafc' }}>
                Level 4 · Blinds 300 / 600 (600 BB Ante)
              </div>
              <div style={{ fontSize: '12.5px', color: '#94a3b8' }}>
                {`${activePreview.pokerTables} Floor Tables Synced · Zero Proprietary Hardware Boxes`}
              </div>
            </div>
          </div>

          {/* 4 HIGH-CONVERTING 1-CLICK CTAS */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <a
              href={activateFreeTrialHref}
              data-testid="preview-activate-trial-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                padding: '0 20px',
                borderRadius: '11px',
                background: '#10b981',
                color: '#04101d',
                fontWeight: 900,
                fontSize: '14.5px',
                textDecoration: 'none',
              }}
            >
              {`Activate Free 30-Day Trial For ${activePreview.name}`}
            </a>

            <a
              href={interactiveSandboxHref}
              data-testid="preview-launch-jaqk-sandbox-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                padding: '0 18px',
                borderRadius: '11px',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '14px',
                textDecoration: 'none',
              }}
            >
              Launch Full Interactive Sandbox (Club JAQK)
            </a>

            <button
              type="button"
              data-testid="preview-book-setup-call-btn"
              onClick={() => {
                setBookingOpen((prev) => !prev);
                setWhisperOpen(false);
              }}
              style={{
                minHeight: '48px',
                padding: '0 18px',
                borderRadius: '11px',
                border: '1px solid #38bdf8',
                background: '#0c213b',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Book 10-Min Setup Call
            </button>

            <button
              type="button"
              data-testid="preview-talk-specialist-btn"
              onClick={() => {
                setWhisperOpen((prev) => !prev);
                setBookingOpen(false);
              }}
              style={{
                minHeight: '48px',
                padding: '0 18px',
                borderRadius: '11px',
                border: '1px solid rgba(16, 185, 129, 0.5)',
                background: '#050d1a',
                color: '#34d399',
                fontWeight: 800,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Talk To Setup Specialist Now
            </button>
          </div>
        </section>
      ) : null}

      {/* CONCIERGE WHISPER CALLBACK & 10-MIN SETUP CALL BAR (ALWAYS AVAILABLE) */}
      <section
        aria-label="Instant Setup Specialist Callback And 10-Min Setup Call"
        data-testid="demo-concierge-callback-bar"
        style={{
          background: '#081526',
          border: '1px solid rgba(56, 189, 248, 0.38)',
          borderRadius: '14px',
          padding: '16px 20px',
          display: 'grid',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
              Live Card Room Onboarding Desk · 9:00 AM To 8:00 PM CT
            </div>
            <div style={{ fontSize: '16px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
              Want A Guided Floor Setup For Your Waitlist TVs And Tournament Clocks?
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <button
              type="button"
              data-testid="demo-book-10min-call-btn"
              onClick={() => {
                setBookingOpen((prev) => !prev);
                setWhisperOpen(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid #38bdf8',
                background: bookingOpen ? '#1d4ed8' : '#0c213b',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              Book 10-Min Setup Call
            </button>

            <button
              type="button"
              data-testid="demo-call-me-60s-btn"
              onClick={() => {
                setWhisperOpen((prev) => !prev);
                setBookingOpen(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: 'none',
                background: '#10b981',
                color: '#04101d',
                fontWeight: 900,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              Call Me In 60 Seconds
            </button>
          </div>
        </div>

        {whisperOpen ? (
          whisperDone ? (
            <div
              role="status"
              data-testid="whisper-callback-confirmed"
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid #10b981',
                color: '#34d399',
                fontSize: '13.5px',
                fontWeight: 800,
              }}
            >
              {whisperDone.bridgeInitiated
                ? `Dialing Setup Specialist Bridge To ${whisperDone.phone} Right Now!`
                : `Priority Setup Callback Queued For ${whisperDone.phone}. Our Specialist Has Been Alerted.`}
            </div>
          ) : (
            <form
              data-testid="whisper-callback-form"
              onSubmit={handleRequestWhisperCallback}
              style={{ display: 'grid', gap: '8px', paddingTop: '6px' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Poker Room Or Club Name"
                  aria-label="Poker Room Or Club Name For Callback"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <input
                  type="tel"
                  required
                  value={whisperPhone}
                  onChange={(e) => setWhisperPhone(e.target.value)}
                  placeholder="Direct Mobile Phone (10-Digit US)"
                  aria-label="Direct Mobile Phone For 60-Second Callback"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <button
                  type="submit"
                  disabled={whisperBusy}
                  style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#10b981', color: '#04101d', fontWeight: 900, fontSize: '13.5px', cursor: whisperBusy ? 'wait' : 'pointer' }}
                >
                  {whisperBusy ? 'Connecting Specialist...' : 'Call Me In 60 Seconds'}
                </button>
              </div>
              {whisperError ? (
                <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                  {whisperError}
                </div>
              ) : null}
            </form>
          )
        ) : null}

        {bookingOpen ? (
          bookingDone ? (
            <div
              role="status"
              data-testid="setup-booking-confirmed"
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid #10b981',
                color: '#34d399',
                fontSize: '13.5px',
                fontWeight: 800,
              }}
            >
              {`10-Min Setup Call Confirmed For ${bookingDone.preferredSlot}! Confirmation Receipt Dispatched.`}
            </div>
          ) : (
            <form
              data-testid="setup-booking-form"
              onSubmit={handleBookSetupCall}
              style={{ display: 'grid', gap: '8px', paddingTop: '6px' }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {SETUP_CALL_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setBookingSlot(slot)}
                    style={{
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: bookingSlot === slot ? '1.5px solid #38bdf8' : '1px solid rgba(148,184,224,0.28)',
                      background: bookingSlot === slot ? '#1d4ed8' : '#050d1a',
                      color: '#f8fafc',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Poker Room Or Club Name"
                  aria-label="Poker Room Name For Setup Call"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <input
                  type="text"
                  required
                  value={bookingContact}
                  onChange={(e) => setBookingContact(e.target.value)}
                  placeholder="Work Email Or Mobile Phone"
                  aria-label="Work Email Or Mobile Phone For Setup Call"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <button
                  type="submit"
                  disabled={bookingBusy}
                  style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: bookingBusy ? 'wait' : 'pointer' }}
                >
                  {bookingBusy ? 'Booking Slot...' : 'Confirm 10-Min Setup Call'}
                </button>
              </div>
              {bookingError ? (
                <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                  {bookingError}
                </div>
              ) : null}
            </form>
          )
        ) : null}
      </section>

      {/* HERO BANNER: CLUB JAQK 24/7 LIVE RUNNING SAMPLE ROOM */}
      <header
        data-testid="club-jaqk-live-demo-hero"
        style={{
          background: '#081526',
          border: '1.5px solid rgba(56, 189, 248, 0.45)',
          borderRadius: '16px',
          padding: '24px',
          display: 'grid',
          gap: '18px',
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#34d399',
              fontSize: '12px',
              fontWeight: 900,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              marginBottom: '10px',
            }}
          >
            <span>24/7 Live Production Sandbox · Venue #1996</span>
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4vw, 36px)', fontWeight: 900, color: '#f8fafc' }}>
            Club JAQK - 24/7 Live Running Club Commander Sample Room
          </h1>

          <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#cbd5e1', maxWidth: '880px' }}>
            Step Directly Onto A Live 22-Table Card Room Floor Without Installing Hardware. Inspect Ticking Tournament Clocks, Active Cash Waitlists, Dealer Box Tablets, Cashier Cage Ledgers, And Lobby Smart TV Displays In One Click.
          </p>
        </div>

        {/* 4 LIVE REAL-TIME TELEMETRY COUNTERS */}
        <div
          data-testid="club-jaqk-telemetry-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
              Running Cash Games
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${telemetry.runningCashGames} Active`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              {telemetry.gameBreakdown.slice(0, 2).join(' · ')}
            </div>
          </div>

          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              Live Ticking Tournament Level
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {telemetry.tournamentLevelLabel}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              {`${telemetry.activeTournaments} Scheduled / Running Flight(s)`}
            </div>
          </div>

          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#7dd3fc', textTransform: 'uppercase' }}>
              Active Waitlist Players
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${telemetry.activeWaitlistPlayers} Queued`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              SMS Paging &amp; Lobby TV Synced
            </div>
          </div>

          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(148, 184, 224, 0.3)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
              22 Floor Tables
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#34d399', marginTop: '4px' }}>
              {`${telemetry.floorTablesCount} Floor Tables`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              Cash, Final Table &amp; High-Limit
            </div>
          </div>
        </div>

        {/* PRIMARY 1-CLICK CTA */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
          <a
            href="https://smarter.poker/commander/demo"
            data-testid="launch-club-jaqk-primary-cta"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '50px',
              padding: '0 24px',
              borderRadius: '12px',
              background: '#10b981',
              color: '#04101d',
              fontWeight: 900,
              fontSize: '15.5px',
              textDecoration: 'none',
            }}
          >
            Launch Live Club JAQK Sample Dashboard Now
          </a>

          <Link
            href="/start/poker-club"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '50px',
              padding: '0 20px',
              borderRadius: '12px',
              border: '1px solid rgba(56, 189, 248, 0.48)',
              background: '#1d4ed8',
              color: '#f8fafc',
              fontWeight: 800,
              fontSize: '14.5px',
              textDecoration: 'none',
            }}
          >
            Check Waiting Player Demand In My City
          </Link>
        </div>
      </header>

      {/* DIRECT 1-CLICK SURFACE CARDS */}
      <section aria-label="1-Click Club JAQK Live Floor Surfaces">
        <h2 style={{ margin: '0 0 12px', fontSize: '21px', fontWeight: 900, color: '#f8fafc' }}>
          Jump Directly Into Any Live Club JAQK Operator Surface
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 275px), 1fr))',
            gap: '14px',
          }}
        >
          {LIVE_DEMO_SURFACES.map((surf) => (
            <article
              key={surf.key}
              style={{
                background: '#081526',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                borderRadius: '14px',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '14px',
              }}
            >
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: '999px',
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    color: '#38bdf8',
                    fontSize: '11px',
                    fontWeight: 800,
                    marginBottom: '8px',
                  }}
                >
                  {surf.badge}
                </span>
                <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                  {surf.title}
                </h3>
                <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.5, color: '#cbd5e1' }}>
                  {surf.desc}
                </p>
              </div>

              <a
                href={surf.href}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#0c213b',
                  color: '#f8fafc',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                }}
              >
                {surf.cta}
              </a>
            </article>
          ))}
        </div>
      </section>

      {/* VISIBLE SAMPLE LOGIN CARD FOR MANUAL /COMMANDER/LOGIN */}
      <section
        aria-label="Manual Club JAQK Operator Login Credentials"
        data-testid="club-jaqk-sample-login-card"
        style={{
          background: '#081526',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          borderRadius: '16px',
          padding: '22px',
          display: 'grid',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
              Manual Tablet Or Desktop Sign-In Option
            </div>
            <h2 style={{ margin: '4px 0 4px', fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
              Prefer Signing In Manually On A Floor Tablet Or Lobby Smart TV?
            </h2>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1' }}>
              Open The Operator Sign-In Screen On Any Device And Paste These Read-Safe Club JAQK Sample Credentials:
            </p>
          </div>

          <a
            href="https://commander.smarter.poker/commander/login?manual=1"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 18px',
              borderRadius: '10px',
              background: '#1d4ed8',
              color: '#f8fafc',
              fontWeight: 800,
              fontSize: '13.5px',
              textDecoration: 'none',
            }}
          >
            Open Operator Login Screen
          </a>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))',
            gap: '12px',
          }}
        >
          {SAMPLE_CREDENTIALS.map((cred) => (
            <div
              key={cred.key}
              style={{
                background: '#050d1a',
                border: '1px solid rgba(148, 184, 224, 0.26)',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#94a3b8' }}>
                  {cred.label}
                </div>
                <code
                  style={{
                    display: 'block',
                    marginTop: '3px',
                    fontSize: '15px',
                    fontWeight: 900,
                    color: '#38bdf8',
                    wordBreak: 'break-all',
                  }}
                >
                  {cred.value}
                </code>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyValue(cred.key, cred.value)}
                style={{
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '9px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: copiedKey === cred.key ? '#10b981' : '#0c213b',
                  color: copiedKey === cred.key ? '#04101d' : '#f8fafc',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {copiedKey === cred.key ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* DEPLOY CLUB COMMANDER FOR MY POKER ROOM LEAD CAPTURE FORM */}
      <section
        aria-label="Deploy Club Commander For My Poker Room"
        data-testid="deploy-commander-lead-form"
        style={{
          background: '#081526',
          border: '1.5px solid rgba(56, 189, 248, 0.38)',
          borderRadius: '16px',
          padding: '22px',
          display: 'grid',
          gap: '14px',
        }}
      >
        <div>
          <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
            $1 First Month Onboarding · Zero Proprietary Hardware Lock-In
          </div>
          <h2 style={{ margin: '4px 0 6px', fontSize: '21px', fontWeight: 900, color: '#f8fafc' }}>
            Deploy Club Commander For My Poker Room
          </h2>
          <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.55 }}>
            Provision A Custom Floor Sandbox Mapped To Your Exact Table Count, Stake Offerings, And Local Waiting-Player Demand Signals.
          </p>
        </div>

        {capturedResult ? (
          <div
            role="status"
            style={{
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid #10b981',
              borderRadius: '12px',
              padding: '16px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
              {`Room Sandbox Provisioned (Floor Code: ${capturedResult.tableCode})! Our Card Room Onboarding Engineer Will Reach Out Shortly.`}
            </div>
            <Link
              href={`/start/poker-club?code=${encodeURIComponent(capturedResult.tableCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                background: '#10b981',
                color: '#04101d',
                fontWeight: 900,
                fontSize: '13.5px',
                textDecoration: 'none',
              }}
            >
              Open My Room Setup Kit
            </Link>
          </div>
        ) : (
          <form onSubmit={handleDeployCapture} style={{ display: 'grid', gap: '12px' }}>
            <input
              type="text"
              name="website_url"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{ position: 'absolute', left: -9999, opacity: 0, width: 0, height: 0 }}
            />

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                gap: '10px',
              }}
            >
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Poker Room Or Club Name"
                aria-label="Poker Room Or Club Name"
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#050d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
                aria-label="Room City"
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#050d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
              <input
                type="text"
                maxLength={2}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                placeholder="State (TX)"
                aria-label="Room State Code"
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#050d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
              <input
                type="number"
                min={1}
                max={200}
                value={tableCount}
                onChange={(e) => setTableCount(e.target.value)}
                placeholder="Floor Tables"
                aria-label="Number Of Floor Tables"
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#050d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '10px',
              }}
            >
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Operator Work Email"
                aria-label="Operator Work Email"
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#050d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile Phone For Setup Link"
                aria-label="Mobile Phone For Setup Link"
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.3)',
                  background: '#050d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
              <button
                type="submit"
                disabled={submitting}
                style={{
                  minHeight: '46px',
                  padding: '0 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#10b981',
                  color: '#04101d',
                  fontWeight: 900,
                  fontSize: '14px',
                  cursor: submitting ? 'wait' : 'pointer',
                }}
              >
                {submitting ? 'Provisioning Room Kit...' : 'Deploy Club Commander For My Room'}
              </button>
            </div>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                minHeight: '44px',
                fontSize: '12.5px',
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={smsOptIn}
                onChange={(e) => setSmsOptIn(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: '#10b981' }}
              />
              <span>Text Me My Instant Room Sandbox Link And 15-Minute Walkthrough Confirmation (Reply STOP To Opt Out)</span>
            </label>

            {submitError ? (
              <div role="alert" style={{ fontSize: '13px', fontWeight: 800, color: '#fca5a5' }}>
                {submitError}
              </div>
            ) : null}
          </form>
        )}
      </section>
    </div>
  );
}
