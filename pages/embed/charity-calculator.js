/**
 * Embeddable Zero-Cookie Charity Poker Fundraiser Revenue & Blind Calculator
 * ============================================================================
 * Route: /embed/charity-calculator
 *
 * Designed for iframe embedding on nonprofit consulting sites, VFW/Rotary
 * event guides, casino rental vendor websites, and charity fundraiser blogs.
 * Zero cookies, zero DB writes on load, edge-cached SSR HTML, and canonical
 * attribution to /start/charity-poker.
 */

import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  buildPoweredByOrganizerUrl,
  calculateCharityPlan,
} from '../../src/lib/growth/pokerLeadEngine.mjs';

export async function getServerSideProps({ res }) {
  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
  return { props: {} };
}

const EMBED_SNIPPET =
  '<iframe src="https://smarter.poker/embed/charity-calculator" title="Smarter.Poker Charity Poker Fundraiser Calculator" width="100%" height="620" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>';

export default function EmbedCharityCalculatorWidget() {
  const [expectedPlayers, setExpectedPlayers] = useState(63);
  const [buyIn, setBuyIn] = useState(100);
  const [tableSponsorPrice, setTableSponsorPrice] = useState(300);
  const [prizeMode, setPrizeMode] = useState('prize_in_kind');
  const [charityRetainPct, setCharityRetainPct] = useState(60);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const plan = useMemo(
    () =>
      calculateCharityPlan({
        expectedPlayers,
        buyIn,
        durationHours: 3.5,
        rebuyRate: 0.45,
        tableSponsorPrice,
        charityRetainPct,
        prizeMode,
      }),
    [expectedPlayers, buyIn, tableSponsorPrice, charityRetainPct, prizeMode]
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'embed_charity_calculator',
        vertical: 'charities',
      }),
    []
  );

  const handleCopyEmbed = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(EMBED_SNIPPET)
        .then(() => {
          setCopiedEmbed(true);
          window.setTimeout(() => setCopiedEmbed(false), 2600);
        })
        .catch(() => {});
    }
  };

  return (
    <>
      <Head>
        <title>Embed Charity Poker Calculator | Smarter.Poker</title>
        <meta
          name="description"
          content="Embeddable Zero-Cookie Charity Poker Fundraiser Proceeds, Table Sponsorship, And 3.5-Hour Blind Schedule Calculator From Smarter.Poker."
        />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/start/charity-poker" />
      </Head>

      <div
        style={{
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          background: '#070b14',
          color: '#f8fafc',
          padding: '16px',
          minHeight: '100vh',
          boxSizing: 'border-box',
          display: 'grid',
          gap: '14px',
        }}
      >
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            paddingBottom: '10px',
            borderBottom: '1px solid rgba(16, 185, 129, 0.32)',
          }}
        >
          <div>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
              Zero-Cookie Nonprofit Fundraiser Widget
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
              Charity Poker Net Raise And Table Sponsor Calculator
            </h1>
          </div>

          <a
            href="https://smarter.poker/start/charity-poker"
            target="_blank"
            rel="noopener"
            style={{
              minHeight: '42px',
              padding: '0 14px',
              borderRadius: '10px',
              background: '#10b981',
              color: '#070b14',
              fontSize: '13.5px',
              fontWeight: 900,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            Open Full Tool On Smarter.Poker
          </a>
        </header>

        {/* PRIZE MODE TOGGLE */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setPrizeMode('prize_in_kind')}
            style={{
              minHeight: '42px',
              borderRadius: '10px',
              border: prizeMode === 'prize_in_kind' ? '2px solid #10b981' : '1px solid rgba(255, 255, 255, 0.16)',
              background: prizeMode === 'prize_in_kind' ? 'rgba(16, 185, 129, 0.18)' : '#111827',
              color: prizeMode === 'prize_in_kind' ? '#34d399' : '#cbd5e1',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            Non-Cash Donated Prize & Raffle Mode
          </button>

          <button
            type="button"
            onClick={() => setPrizeMode('cash_split')}
            style={{
              minHeight: '42px',
              borderRadius: '10px',
              border: prizeMode === 'cash_split' ? '2px solid #00d4ff' : '1px solid rgba(255, 255, 255, 0.16)',
              background: prizeMode === 'cash_split' ? 'rgba(0, 212, 255, 0.16)' : '#111827',
              color: prizeMode === 'cash_split' ? '#38bdf8' : '#cbd5e1',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            Cash Prize Split Mode
          </button>
        </div>

        {/* KPI ROW */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '10px',
          }}
        >
          <div
            style={{
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              borderRadius: '12px',
              padding: '12px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
              Projected Net Charity Raise
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
              {`$${plan.netCharityRaise.toLocaleString()}`}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(0, 212, 255, 0.1)',
              border: '1px solid rgba(0, 212, 255, 0.35)',
              borderRadius: '12px',
              padding: '12px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              Table Sponsorships
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
              {`$${plan.sponsorDollars.toLocaleString()}`}
            </div>
          </div>

          <div
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '12px',
              padding: '12px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Tables / Dealers Needed
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${plan.tablesNeeded} Tables / ${plan.dealersRecommended} Dealers`}
            </div>
          </div>
        </section>

        {/* SLIDERS & BLIND PREVIEW */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '14px',
              padding: '14px',
              display: 'grid',
              gap: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700 }}>
                <label htmlFor="emb-ch-players">Expected Donor Players</label>
                <span style={{ color: '#34d399' }}>{plan.expectedPlayers}</span>
              </div>
              <input
                id="emb-ch-players"
                type="range"
                min="18"
                max="270"
                step="9"
                value={expectedPlayers}
                onChange={(e) => setExpectedPlayers(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#10b981' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div>
                <label htmlFor="emb-ch-buyin" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                  Suggested Entry ($)
                </label>
                <input
                  id="emb-ch-buyin"
                  type="number"
                  min="20"
                  max="2000"
                  value={buyIn}
                  onChange={(e) => setBuyIn(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minHeight: '40px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 10px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label htmlFor="emb-ch-sponsor" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                  Table Sponsor ($)
                </label>
                <input
                  id="emb-ch-sponsor"
                  type="number"
                  min="0"
                  max="10000"
                  value={tableSponsorPrice}
                  onChange={(e) => setTableSponsorPrice(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minHeight: '40px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 10px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            {prizeMode === 'cash_split' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 700 }}>
                  <label htmlFor="emb-ch-retain">Charity Entry Retain (%)</label>
                  <span style={{ color: '#38bdf8' }}>{`${plan.charityRetainPct}%`}</span>
                </div>
                <input
                  id="emb-ch-retain"
                  type="range"
                  min="30"
                  max="100"
                  step="5"
                  value={charityRetainPct}
                  onChange={(e) => setCharityRetainPct(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#00d4ff' }}
                />
              </div>
            )}
          </div>

          <div
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '14px',
              padding: '14px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 800, color: '#cbd5e1', marginBottom: '8px' }}>
              3.5-Hour Fundraiser Blind Schedule Preview
            </div>
            <div style={{ maxHeight: '160px', overflowY: 'auto', background: '#070b14', borderRadius: '8px', padding: '6px 10px' }}>
              {plan.blindLevels.slice(0, 8).map((lvl) => (
                <div
                  key={lvl.level}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '12.5px',
                    padding: '4px 0',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                  }}
                >
                  <span style={{ color: '#34d399', fontWeight: 800 }}>{`Lvl ${lvl.level}`}</span>
                  <span style={{ fontWeight: 700 }}>{`${lvl.smallBlind.toLocaleString()} / ${lvl.bigBlind.toLocaleString()}`}</span>
                  <span style={{ color: '#94a3b8' }}>{`${lvl.minutes}m`}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <footer
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            paddingTop: '10px',
            borderTop: '1px solid rgba(148, 163, 184, 0.18)',
            fontSize: '12.5px',
            color: '#cbd5e1',
          }}
        >
          <button
            type="button"
            onClick={handleCopyEmbed}
            style={{
              minHeight: '40px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: 'rgba(56, 189, 248, 0.12)',
              color: '#38bdf8',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {copiedEmbed ? 'Embed Code Copied' : 'Copy Free Embed Code'}
          </button>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>
            <a
              href="https://smarter.poker/guides/charity-poker-by-state"
              target="_blank"
              rel="noopener"
              style={{ color: '#38bdf8', fontWeight: 800, textDecoration: 'none' }}
            >
              51-State Charity Poker Guide
            </a>
            <a
              href={poweredByHref}
              target="_blank"
              rel="noopener"
              style={{ color: '#34d399', fontWeight: 800, textDecoration: 'none' }}
            >
              Powered By Smarter.Poker - Run Your Own Free Charity Poker Night
            </a>
          </div>
        </footer>
      </div>
    </>
  );
}
