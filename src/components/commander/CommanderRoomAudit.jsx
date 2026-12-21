import React, { useState } from 'react';
import Link from 'next/link';

const AUDIT_CHECKS = [
  {
    id: 'claimed',
    label: 'Venue Listing Claimed & Verified On Smarter.Poker',
    points: 20,
    fix: 'Claim Your Venue Listing Free To Control Hours, Stakes, Promotions, And Contact Info.',
  },
  {
    id: 'waitlist',
    label: 'Live Cash Table Counts & Mobile Waitlists Broadcasted Online',
    points: 25,
    fix: 'Turn On Cloud Mobile Waitlists So Visiting Players See Active Tables Before Driving Over.',
  },
  {
    id: 'tournaments',
    label: 'Daily & Nightly Tournament Schedules Published With Guarantees',
    points: 20,
    fix: 'Publish Your Recurring Tournaments To Appear In State, City, Tonight, And Under-$100 Hubs.',
  },
  {
    id: 'tvs',
    label: 'Floor TV Displays Running Cloud Waitlists, Clocks & High Hands',
    points: 15,
    fix: 'Replace Static Signs Or Legacy Boxes With Browser-Native Smart TV Waitlist & Clock Feeds.',
  },
  {
    id: 'embed',
    label: 'Auto-Updating Live Waitlist Or Schedule Widget Embedded On Room Website',
    points: 20,
    fix: 'Paste One Free Zero-Cookie Club Commander Iframe On Your Website To Eliminate Stale PDFs.',
  },
];

/**
 * Interactive 0-100 Poker Room Discoverability & Operations Scorecard
 * Turns Club Commander B2B traffic into immediate self-diagnostic leads.
 */
export default function CommanderRoomAudit() {
  const [roomName, setRoomName] = useState('');
  const [checked, setChecked] = useState({
    claimed: false,
    waitlist: false,
    tournaments: true,
    tvs: false,
    embed: false,
  });

  const toggle = (id) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const score = AUDIT_CHECKS.reduce((acc, item) => acc + (checked[item.id] ? item.points : 0), 0);
  const missing = AUDIT_CHECKS.filter((item) => !checked[item.id]);
  const grade = score >= 85 ? 'Strong Floor Visibility' : score >= 55 ? 'Moderate Visibility Gaps' : 'High Uncaptured Player Demand';

  return (
    <section
      aria-labelledby="commander-audit-heading"
      style={{
        background: '#0a1a2b',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 0,
        padding: 22,
        marginBottom: 24,
      }}
    >
      <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
        Self-Service B2B Room Diagnostic
      </div>
      <h2 id="commander-audit-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 8px' }}>
        Check Your Poker Room Discoverability Score (0 To 100)
      </h2>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
        Enter Your Cardroom Or Club Name And Toggle Which Digital Operations You Currently Run To Spot Missed Local Player Traffic.
      </p>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16, maxWidth: 460 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#A9BDD1' }}>Poker Room Or Club Name</span>
        <input
          type="text"
          value={roomName}
          onChange={(e) => setRoomName(e.target.value)}
          placeholder="Enter Your Poker Room Name"
          style={{
            minHeight: 44,
            padding: '10px 12px',
            background: '#06101f',
            color: '#f8fafc',
            border: '1px solid rgba(148,184,224,0.35)',
            borderRadius: 0,
            fontSize: 14,
          }}
        />
      </label>

      <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
        {AUDIT_CHECKS.map((item) => {
          const isOn = Boolean(checked[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => toggle(item.id)}
              aria-pressed={isOn}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                textAlign: 'left',
                minHeight: 48,
                padding: '12px 14px',
                background: isOn ? '#0d2238' : '#06101f',
                border: isOn ? '1px solid #34d399' : '1px solid rgba(148,184,224,0.24)',
                borderRadius: 0,
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>
                {isOn ? '[YES] ' : '[NO] '}
                {item.label}
              </span>
              <span style={{ fontSize: 13, fontWeight: 800, color: isOn ? '#34d399' : '#A9BDD1', whiteSpace: 'nowrap' }}>
                +{item.points} Pts
              </span>
            </button>
          );
        })}
      </div>

      <div
        style={{
          background: '#06101f',
          border: '1px solid rgba(56, 189, 248, 0.4)',
          borderRadius: 0,
          padding: 18,
          marginBottom: 18,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase' }}>
              {roomName.trim() ? `${roomName.trim()} Scorecard` : 'Your Room Scorecard'}
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: score >= 85 ? '#34d399' : '#00d4ff', marginTop: 4 }}>
              {score} / 100 Points
            </div>
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#cbd5e1' }}>{grade}</div>
        </div>

        {missing.length > 0 ? (
          <ul style={{ margin: '14px 0 0', paddingLeft: 20, color: '#cbd5e1', fontSize: 13.5, lineHeight: 1.65 }}>
            {missing.map((m) => (
              <li key={m.id} style={{ marginBottom: 4 }}>{m.fix}</li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: '12px 0 0', color: '#34d399', fontSize: 14, fontWeight: 700 }}>
            All 5 Digital Discovery &amp; Floor Operations Pillars Are Covered.
          </p>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Link
          href="/hub/poker-near-me/claim-venue"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 44,
            padding: '10px 18px',
            background: '#00d4ff',
            color: '#04101d',
            fontWeight: 800,
            fontSize: 14,
            textDecoration: 'none',
            borderRadius: 0,
          }}
        >
          Claim &amp; Fix Your Room Free
        </Link>
        <Link
          href="/club-commander/embeds"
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
            borderRadius: 0,
          }}
        >
          Generate Free Website Embed
        </Link>
      </div>
    </section>
  );
}
