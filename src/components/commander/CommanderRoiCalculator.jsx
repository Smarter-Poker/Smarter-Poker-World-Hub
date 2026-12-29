import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../../lib/commanderPlans.mjs';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

/**
 * First-year cost estimator. The room types what it pays or was quoted; our
 * side is the plan price Stripe charges. We used to fill in another system's
 * server, TV box and per-table fees ourselves, and none had a source.
 *
 * House style: Title Case, zero em dashes, borderRadius: 0, >= 44px controls.
 */
const PLANS = Object.values(COMMANDER_PLANS);
const firstYear = (plan) => (FIRST_MONTH_CENTS + 11 * plan.cents) / 100;
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const amount = (raw) => Math.max(0, Math.min(1000000, Number(raw) || 0));

const boxStyle = { background: '#06101f', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 16 };
const labelStyle = { display: 'block', fontSize: 12, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase', marginBottom: 8 };
const fieldStyle = {
  width: '100%', minHeight: 44, padding: '8px 12px', background: '#0d2238', color: '#f8fafc',
  border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 18, fontWeight: 800,
};

export default function CommanderRoiCalculator() {
  const [monthly, setMonthly] = useState('');
  const [setup, setSetup] = useState('');
  const [planIndex, setPlanIndex] = useState(PLANS.length - 1);
  const [proposalCopied, setProposalCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const plan = PLANS[planIndex];
  const currentFirstYear = amount(setup) + amount(monthly) * 12;
  const commanderFirstYear = firstYear(plan);
  const difference = currentFirstYear - commanderFirstYear;

  const handleCopyProposal = () => {
    const proposal = [
      'CLUB COMMANDER 1-PAGE EXECUTIVE SWITCH PROPOSAL',
      'Prepared Via Smarter.Poker (https://smarter.poker/club-commander)',
      '',
      `Current System, First Year (Your Figures): ${money(currentFirstYear)}`,
      `Club Commander ${plan.name} Plan, First Year: ${money(commanderFirstYear)}`,
      'Runs On The Tablets And Smart TVs You Already Have',
      '',
      '15-Minute Zero-Downtime Switch Timeline:',
      '1. Claim Your Verified Room Profile On Smarter.Poker.',
      '2. Open Live Waitlists & Tournament Clocks On Existing Floor Tablets.',
      '3. Point Lobby Smart TVs To Your Synced Cloud Display URL.',
      '4. Embed Free Zero-Cookie Schedule Widgets On Your Room Website.',
    ].join('\n');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(proposal).catch(() => {});
      } else if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = proposal;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch (_e) {
      // Clipboard blocked
    }
    trackSeoFunnelEvent('club_commander_roi_proposal_copied', { plan: plan.name, savings: Math.round(difference) });
    setProposalCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setProposalCopied(false), 2500);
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
        Poker Room First-Year Cost Estimator
      </h2>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px', maxWidth: 820 }}>
        Enter What You Pay Now, Or The Quote You Were Given, And See It Beside A Club Commander Plan.
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: 16,
          marginBottom: 18,
        }}
      >
        <div style={boxStyle}>
          <label htmlFor="roi-monthly" style={labelStyle}>Your Monthly Software Cost ($)</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              aria-label="Decrease Monthly Software Cost"
              onClick={() => setMonthly(String(Math.max(0, amount(monthly) - 50)))}
              style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}
            >
              -
            </button>
            <input id="roi-monthly" type="number" inputMode="decimal" min="0" placeholder="0" value={monthly} onChange={(e) => setMonthly(e.target.value)} style={fieldStyle} />
            <button
              type="button"
              aria-label="Increase Monthly Software Cost"
              onClick={() => setMonthly(String(Math.min(1000000, amount(monthly) + 50)))}
              style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}
            >
              +
            </button>
          </div>
        </div>
        <div style={boxStyle}>
          <label htmlFor="roi-setup" style={labelStyle}>Your One-Time Setup Or Hardware Quote ($)</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              aria-label="Decrease One-Time Setup Or Hardware Quote"
              onClick={() => setSetup(String(Math.max(0, amount(setup) - 250)))}
              style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}
            >
              -
            </button>
            <input id="roi-setup" type="number" inputMode="decimal" min="0" placeholder="0" value={setup} onChange={(e) => setSetup(e.target.value)} style={fieldStyle} />
            <button
              type="button"
              aria-label="Increase One-Time Setup Or Hardware Quote"
              onClick={() => setSetup(String(Math.min(1000000, amount(setup) + 250)))}
              style={{ minWidth: 44, minHeight: 44, background: '#0d2238', color: '#f8fafc', border: '1px solid rgba(148,184,224,0.35)', borderRadius: 0, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}
            >
              +
            </button>
          </div>
        </div>
        <div style={boxStyle}>
          <label htmlFor="roi-plan" style={labelStyle}>Club Commander Plan</label>
          <select id="roi-plan" value={planIndex} onChange={(e) => setPlanIndex(Number(e.target.value))} style={fieldStyle}>
            {PLANS.map((item, i) => <option key={item.name} value={i}>{`${item.name} (${money(item.cents / 100)} A Month)`}</option>)}
          </select>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', borderRadius: 0, padding: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase' }}>
            Your System, First Year
          </div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#f8fafc', marginTop: 4 }}>
            {money(currentFirstYear)}
          </div>
        </div>
        <div style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', borderRadius: 0, padding: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#A9BDD1', textTransform: 'uppercase' }}>
            Club Commander, First Year
          </div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#38bdf8', marginTop: 4 }}>
            {money(commanderFirstYear)}
          </div>
        </div>
        <div style={{ background: '#06101f', border: '1px solid rgba(52, 211, 153, 0.45)', borderRadius: 0, padding: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#34d399', textTransform: 'uppercase' }}>
            Difference
          </div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#34d399', marginTop: 4 }}>
            {currentFirstYear === 0 ? 'Enter Your Cost' : `${money(Math.abs(difference))} ${difference >= 0 ? 'Less' : 'More'} With Club Commander`}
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
          data-testid="commander-roi-copy-proposal-btn"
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
        <button
          type="button"
          data-testid="commander-roi-print-proposal-btn"
          onClick={() => {
            trackSeoFunnelEvent('club_commander_roi_proposal_printed', { plan: plan.name });
            if (typeof window !== 'undefined') window.print();
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 44,
            padding: '10px 18px',
            background: '#06101f',
            color: '#cbd5e1',
            border: '1px solid rgba(148, 184, 224, 0.4)',
            fontWeight: 700,
            fontSize: 14,
            borderRadius: 0,
            cursor: 'pointer',
          }}
        >
          Print GM Proposal
        </button>
      </div>
    </section>
  );
}
