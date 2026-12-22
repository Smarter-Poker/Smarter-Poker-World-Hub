import React, { useState } from 'react';
import Link from 'next/link';

/**
 * Interactive B2B Poker Room Hardware & Software ROI Estimator
 * Compares legacy on-premise cardroom hardware/box deployments against
 * Club Commander's 100% cloud browser, tablet, and Smart TV architecture.
 *
 * House style: Title Case, zero em dashes, borderRadius: 0, >= 44px controls.
 */
export default function CommanderRoiCalculator() {
  const [tables, setTables] = useState(14);
  const [tvScreens, setTvScreens] = useState(4);
  const [proposalCopied, setProposalCopied] = useState(false);

  // Conservative industry reference estimates for legacy proprietary deployments
  const legacyServerHardware = 6500;
  const legacyPerTvBox = 650;
  const legacyMonthlyPerTable = 45;
  const legacyAnnualHardwareYear1 = legacyServerHardware + tvScreens * legacyPerTvBox;
  const legacyAnnualSubscription = tables * legacyMonthlyPerTable * 12;
  const legacyYear1Total = legacyAnnualHardwareYear1 + legacyAnnualSubscription;

  // Club Commander runs on existing tablets/Smart TVs with zero proprietary server CapEx
  const commanderHardwareYear1 = 0;
  const estimatedHardwareSaved = legacyAnnualHardwareYear1 - commanderHardwareYear1;

  const adjustTables = (delta) => {
    setTables((prev) => Math.max(2, Math.min(60, prev + delta)));
  };

  const adjustScreens = (delta) => {
    setTvScreens((prev) => Math.max(1, Math.min(20, prev + delta)));
  };

  const handleCopyProposal = () => {
    const proposal = [
      'CLUB COMMANDER 1-PAGE EXECUTIVE SWITCH PROPOSAL',
      'Prepared Via Smarter.Poker (https://smarter.poker/club-commander)',
      '',
      `Room Profile: ${tables} Active Poker Tables | ${tvScreens} Floor TV Displays`,
      `Legacy Year-1 Server & TV Box Hardware CapEx Eliminated: $${estimatedHardwareSaved.toLocaleString()}`,
      `Estimated Legacy Year-1 Total Spend: $${legacyYear1Total.toLocaleString()}`,
      'Club Commander Hardware Cost: $0 (Runs On Existing Tablets & Smart TVs)',
      '',
      '15-Minute Zero-Downtime Switch Timeline:',
      '1. Claim Your Verified Room Profile On Smarter.Poker.',
      '2. Open Live Waitlists & Tournament Clocks On Existing Floor Tablets.',
      '3. Point Lobby Smart TVs To Your Synced Cloud Display URL.',
      '4. Embed Free Zero-Cookie Schedule Widgets On Your Room Website.',
    ].join('\n');
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(proposal).catch(() => {});
    }
    setProposalCopied(true);
    setTimeout(() => setProposalCopied(false), 2500);
  };

  return (
    <section
      aria-labelledby="commander-roi-heading"
      style={{
        background: '#0a1a2b',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        borderRadius: 0,
        padding: 22,
        marginBottom: 28,
      }}
    >
      <div
        style={{
          fontSize: 11.5,
          fontWeight: 800,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: '#34d399',
          marginBottom: 6,
        }}
      >
        Interactive B2B Operator Estimator
      </div>
      <h2 id="commander-roi-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 8px' }}>
        Poker Room Hardware &amp; Deployment Cost Estimator
      </h2>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px', maxWidth: 820 }}>
        Adjust Your Room Table Count And Floor TV Displays To Estimate First-Year Proprietary Hardware Overhead Eliminated By Club Commander Cloud Browser Deployment.
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 16,
          marginBottom: 18,
        }}
      >
        <div
          style={{
            background: '#06101f',
            border: '1px solid rgba(148,184,224,0.24)',
            borderRadius: 0,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase', marginBottom: 8 }}>
            Active Poker Tables
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => adjustTables(-2)}
              aria-label="Decrease Active Poker Tables"
              style={{
                minWidth: 44,
                minHeight: 44,
                background: '#0d2238',
                color: '#f8fafc',
                border: '1px solid rgba(148,184,224,0.35)',
                borderRadius: 0,
                fontSize: 18,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              -
            </button>
            <div style={{ flex: 1, textAlign: 'center', fontSize: 24, fontWeight: 900, color: '#00d4ff' }}>
              {tables} Tables
            </div>
            <button
              type="button"
              onClick={() => adjustTables(2)}
              aria-label="Increase Active Poker Tables"
              style={{
                minWidth: 44,
                minHeight: 44,
                background: '#0d2238',
                color: '#f8fafc',
                border: '1px solid rgba(148,184,224,0.35)',
                borderRadius: 0,
                fontSize: 18,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              +
            </button>
          </div>
        </div>

        <div
          style={{
            background: '#06101f',
            border: '1px solid rgba(148,184,224,0.24)',
            borderRadius: 0,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase', marginBottom: 8 }}>
            Floor TV Displays &amp; Kiosks
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => adjustScreens(-1)}
              aria-label="Decrease Floor TV Displays"
              style={{
                minWidth: 44,
                minHeight: 44,
                background: '#0d2238',
                color: '#f8fafc',
                border: '1px solid rgba(148,184,224,0.35)',
                borderRadius: 0,
                fontSize: 18,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              -
            </button>
            <div style={{ flex: 1, textAlign: 'center', fontSize: 24, fontWeight: 900, color: '#00d4ff' }}>
              {tvScreens} Screens
            </div>
            <button
              type="button"
              onClick={() => adjustScreens(1)}
              aria-label="Increase Floor TV Displays"
              style={{
                minWidth: 44,
                minHeight: 44,
                background: '#0d2238',
                color: '#f8fafc',
                border: '1px solid rgba(148,184,224,0.35)',
                borderRadius: 0,
                fontSize: 18,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', borderRadius: 0, padding: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase' }}>
            Legacy Server &amp; TV Box CapEx
          </div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#f87171', marginTop: 4 }}>
            ${legacyAnnualHardwareYear1.toLocaleString()}
          </div>
        </div>
        <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', borderRadius: 0, padding: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase' }}>
            Est. Legacy Year-1 Total Cost
          </div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#38bdf8', marginTop: 4 }}>
            ${legacyYear1Total.toLocaleString()}
          </div>
        </div>
        <div style={{ background: '#06101f', border: '1px solid rgba(52, 211, 153, 0.45)', borderRadius: 0, padding: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#34d399', textTransform: 'uppercase' }}>
            Club Commander Hardware Cost
          </div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#34d399', marginTop: 4 }}>
            $0 (Saves ${estimatedHardwareSaved.toLocaleString()})
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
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
          Claim Your Room Free
        </Link>
        <Link
          href="/club-commander/pricing"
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
          View Full Pricing &amp; Comparison
        </Link>
        <button
          type="button"
          onClick={handleCopyProposal}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 44,
            padding: '10px 18px',
            background: '#06101f',
            color: proposalCopied ? '#34d399' : '#f8fafc',
            border: '1px solid rgba(52, 211, 153, 0.5)',
            fontWeight: 800,
            fontSize: 14,
            borderRadius: 0,
            cursor: 'pointer',
          }}
        >
          {proposalCopied ? 'Copied 1-Page Executive Proposal' : 'Copy 1-Page Executive Proposal'}
        </button>
      </div>
    </section>
  );
}
