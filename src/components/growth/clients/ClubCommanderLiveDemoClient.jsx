import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  DEMO_FORM_ID, callbackSavedText, setupCallSavedText, setupCallSlots,
} from '../../../lib/growth/commanderDemoRequest.mjs';
import styles from '../../commander/CommanderDemo.module.css';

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
  children = null,
}) {
  const [copiedKey, setCopiedKey] = useState('');
  const [roomName, setRoomName] = useState(previewVenue?.name || '');
  const [honeypot, setHoneypot] = useState('');
  const [outreachToken, setOutreachToken] = useState(previewVenue?.outreachToken || '');

  // Instant Whisper Callback & 10-Min Setup Call Drawers
  const [whisperOpen, setWhisperOpen] = useState(false);
  const [whisperPhone, setWhisperPhone] = useState('');
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperError, setWhisperError] = useState('');
  const [whisperDone, setWhisperDone] = useState(null);

  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSlot, setBookingSlot] = useState('Tomorrow 10:00 AM CT');
  const [bookingContact, setBookingContact] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingDone, setBookingDone] = useState(null);

  useEffect(() => {
    // The server reads the outreach cookie itself; only the address is read here.
    const qOutreach = (new URLSearchParams(window.location.search || '').get('outreach') || '').trim();
    if (/^ao_[0-9a-f]{16,64}$/i.test(qOutreach)) {
      setOutreachToken((prev) => prev || qOutreach);
    }
  }, []);

  const activePreview = previewVenue;
  // The preview's two call buttons open a form further down the page: bring it into view.
  const callBar = useRef(null);
  const showCallBar = () => callBar.current?.scrollIntoView({ block: 'center' });
  // The room they named, or nothing. A placeholder is never sent as a room name.
  const roomToSend = roomName.trim() || undefined;

  const activateFreeTrialHref = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('tier', 'club');
    sp.set('trial_days', '30');
    if (roomToSend) sp.set('org', roomToSend);
    const c = activePreview?.city || '';
    const s = activePreview?.state || '';
    if (c) sp.set('city', c);
    if (/^[A-Z]{2}$/.test(s)) sp.set('state', s);
    if (activePreview?.tablesKnown) sp.set('tables', String(activePreview.pokerTables));
    if (activePreview?.venueId) {
      sp.set('venue_id', String(activePreview.venueId));
      sp.set('venueId', String(activePreview.venueId));
    }
    const tok = outreachToken || activePreview?.outreachToken || '';
    if (tok) sp.set('outreach', tok);
    return `/commander/register?${sp.toString()}`;
  }, [roomToSend, activePreview, outreachToken]);

  const interactiveSandboxHref = useMemo(() => {
    const sp = new URLSearchParams();
    if (roomToSend) sp.set('org', roomToSend);
    const c = activePreview?.city || '';
    const s = activePreview?.state || '';
    if (c) sp.set('city', c);
    if (/^[A-Z]{2}$/.test(s)) sp.set('state', s);
    if (activePreview?.tablesKnown) sp.set('tables', String(activePreview.pokerTables));
    if (activePreview?.venueId) sp.set('venueId', String(activePreview.venueId));
    const tok = outreachToken || activePreview?.outreachToken || '';
    if (tok) sp.set('outreach', tok);
    const qs = sp.toString();
    return qs ? `https://smarter.poker/commander/demo?${qs}` : 'https://smarter.poker/commander/demo';
  }, [roomToSend, activePreview, outreachToken]);

  const handleRequestWhisperCallback = async (e) => {
    e.preventDefault();
    const rawPhone = whisperPhone.trim();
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
          organizationName: roomToSend,
          source: '/club-commander/demo',
          city: activePreview?.city || undefined,
          state: activePreview?.state || undefined,
          tables: activePreview?.tablesKnown ? activePreview.pokerTables : undefined,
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
      setWhisperError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setWhisperBusy(false);
    }
  };

  const handleBookSetupCall = async (e) => {
    e.preventDefault();
    const rawContact = bookingContact.trim();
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
          organizationName: roomToSend,
          source: '/club-commander/demo',
          email: isEmail ? rawContact : undefined,
          phone: !isEmail ? rawContact : undefined,
          preferredSlot: bookingSlot,
          city: activePreview?.city || undefined,
          state: activePreview?.state || undefined,
          tables: activePreview?.tablesKnown ? activePreview.pokerTables : undefined,
          outreachToken: outreachToken || activePreview?.outreachToken || undefined,
          honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setBookingError(body?.error || 'Unable To Book Setup Slot. Please Check Contact.');
        return;
      }
      setBookingDone({ preferredSlot: body.preferredSlot || bookingSlot, receiptSent: body.confirmationEmailSent === true });
    } catch {
      setBookingError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setBookingBusy(false);
    }
  };

  // Only what was read from the sample room this time. Nothing stands in for a failed read.
  const telemetry = initialTelemetry;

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
                Preview With Sample Players And Times
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 'clamp(23px, 3.6vw, 32px)', fontWeight: 900, color: '#f8fafc' }}>
                {`Live Floor Mirror For ${activePreview.name}${
                  activePreview.city || activePreview.state
                    ? ` (${[activePreview.city, activePreview.state].filter(Boolean).join(', ')})`
                    : ''
                }`}
              </h2>
              <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.55, color: '#cbd5e1', maxWidth: '860px' }}>
                {`Preview How ${activePreview.name} ${activePreview.tablesKnown ? `Would Run ${activePreview.pokerTables} Tables` : 'Would Run'} With 2-Way SMS Waitlist Paging, Overhead 4K Smart TV Tournament Clocks, And Zero Per-Table Licensing Fees.`}
              </p>
            </div>

            <div
              data-testid="preview-example-cost"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                borderRadius: '12px',
                padding: '12px 16px',
                flex: '1 1 260px',
                maxWidth: '420px',
              }}
            >
              <div style={{ fontSize: '15px', fontWeight: 900, color: '#f8fafc' }}>Example, Not Your Bill</div>
              <div style={{ fontSize: '14px', lineHeight: 1.5, color: '#cbd5e1', marginTop: '4px' }}>
                {`If You Now Pay $${activePreview.exampleBill.perTable} A Table Plus $${activePreview.exampleBill.base} A Month, ${activePreview.pokerTables} Tables Cost $${activePreview.exampleBill.monthly.toLocaleString()} A Month. The Club Plan Is $${activePreview.exampleBill.clubPlanMonthly}. That Would Be $${activePreview.annualSoftwareSavings.toLocaleString()} Less A Year.`}
              </div>
              <Link href="/club-commander/poker-room-roi-calculator" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: '#7dd3fc', fontWeight: 800, fontSize: '14px' }}>
                Use Your Own Numbers
              </Link>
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
                {`${activePreview.tablesKnown ? `${activePreview.pokerTables} Floor Tables · ` : ''}Runs In A Browser On Your Own TV`}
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
                setBookingOpen(true);
                setWhisperOpen(false);
                showCallBar();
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
                setWhisperOpen(true);
                setBookingOpen(false);
                showCallBar();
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
            <span>Sample Room, Open 24/7</span>
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4vw, 36px)', fontWeight: 900, color: '#f8fafc' }}>
            Club JAQK - 24/7 Live Running Club Commander Sample Room
          </h1>

          <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#cbd5e1', maxWidth: '880px' }}>
            Step Directly Onto A Live 22-Table Card Room Floor Without Installing Hardware. Inspect Ticking Tournament Clocks, Active Cash Waitlists, Dealer Box Tablets, Cashier Cage Ledgers, And Lobby Smart TV Displays In One Click.
          </p>
        </div>

        {/* PRIMARY 1-CLICK CTA */}
        <div className={styles.actions}>
          <a href="https://smarter.poker/commander/demo" data-testid="launch-club-jaqk-primary-cta" className={styles.primary}>
            Open The Sample Room
          </a>
          <a href={`#${DEMO_FORM_ID}`} data-testid="ask-for-a-demo-cta" className={styles.button}>
            Ask For A Demo
          </a>
        </div>

        {/* 4 LIVE REAL-TIME TELEMETRY COUNTERS */}
        {telemetry ? (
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
              {telemetry.cashGameStakes.slice(0, 2).join(' · ')}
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
              Floor
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#34d399', marginTop: '4px' }}>
              {`${telemetry.floorTablesCount} Floor Tables`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              Cash, Final Table &amp; High-Limit
            </div>
          </div>
        </div>
        ) : null}
      </header>

      {children}

      {/* CONCIERGE WHISPER CALLBACK & 10-MIN SETUP CALL BAR (ALWAYS AVAILABLE) */}
      <section
        aria-label="Instant Setup Specialist Callback And 10-Min Setup Call"
        ref={callBar}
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
              Setup Help · We Call Between 9 AM And 9 PM Central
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
              {callbackSavedText(whisperDone)}
            </div>
          ) : (
            <form
              data-testid="whisper-callback-form"
              onSubmit={handleRequestWhisperCallback}
              style={{ display: 'grid', gap: '8px', paddingTop: '6px' }}
            >
              <input
                type="text" name="website_url" value={honeypot} onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap}
              />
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
                  {whisperBusy ? 'Sending' : 'Call Me In 60 Seconds'}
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
              {setupCallSavedText(bookingDone)}
            </div>
          ) : (
            <form
              data-testid="setup-booking-form"
              onSubmit={handleBookSetupCall}
              style={{ display: 'grid', gap: '8px', paddingTop: '6px' }}
            >
              <input
                type="text" name="website_url" value={honeypot} onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {setupCallSlots().map((slot) => (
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
                  {bookingBusy ? 'Sending' : 'Ask For This Time'}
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
            href="https://smarter.poker/commander/login"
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
    </div>
  );
}
