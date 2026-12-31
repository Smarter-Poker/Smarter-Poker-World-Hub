import React, { useState } from 'react';
import { DEMO_FORM_ID } from '../../../lib/growth/commanderDemoRequest.mjs';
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

export default function ClubCommanderLiveDemoClient({ initialTelemetry = null, children = null }) {
  const [copiedKey, setCopiedKey] = useState('');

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
