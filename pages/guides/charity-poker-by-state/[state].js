/**
 * Programmatic 51-Jurisdiction Charity Poker Fundraiser State Guide (SSR)
 * ============================================================================
 * Route: /guides/charity-poker-by-state/[state]
 *
 * Resolves all 50 US states + District of Columbia via `getStateCharityGuide`.
 * Serves an AI-ready Markdown twin (`?format=md` or `Accept: text/markdown`)
 * with `X-Robots-Tag: noindex, follow` and RFC 8288 canonical `Link` header,
 * plus an interactive pre-configured `calculateCharityPlan` fundraiser planner.
 */

import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import FaqSection from '../../../src/components/seo/FaqSection';
import {
  CHARITY_COMPLIANCE_DISCLAIMER,
  STATE_CHARITY_GUIDES,
  getStateCharityGuide,
  renderSingleStateCharityGuideMarkdown,
} from '../../../src/lib/growth/stateCharityGuides.mjs';
import {
  buildGrowthToolJsonLd,
  buildPoweredByOrganizerUrl,
  calculateCharityPlan,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const rawParam = typeof params?.state === 'string' ? params.state.trim() : '';
  const guide = getStateCharityGuide(rawParam);
  if (!guide) {
    return { notFound: true };
  }

  const canonicalUrl = `https://smarter.poker/guides/charity-poker-by-state/${guide.slug}`;
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = renderSingleStateCharityGuideMarkdown(guide.slug);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${canonicalUrl}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md || '');
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }

  const currentIdx = STATE_CHARITY_GUIDES.findIndex((s) => s.code === guide.code);
  const relatedStates = [];
  for (let offset = 1; offset <= 6; offset += 1) {
    const candidate = STATE_CHARITY_GUIDES[(Math.max(0, currentIdx) + offset) % STATE_CHARITY_GUIDES.length];
    if (candidate && candidate.code !== guide.code) {
      relatedStates.push({
        code: candidate.code,
        slug: candidate.slug,
        name: candidate.name,
        recommendedPrizeMode: candidate.recommendedPrizeMode,
      });
    }
  }

  return {
    props: {
      guide: {
        code: guide.code,
        slug: guide.slug,
        name: guide.name,
        recommendedPrizeMode: guide.recommendedPrizeMode,
        agencyName: guide.agencyName,
        agencyUrl: guide.agencyUrl,
        summary: guide.summary,
        organizerChecklist: [...guide.organizerChecklist],
      },
      relatedStates,
    },
  };
}

export default function SingleStateCharityPokerGuidePage({ guide, relatedStates = [] }) {
  const [expectedPlayers, setExpectedPlayers] = useState(63);
  const [buyIn, setBuyIn] = useState(100);
  const [tableSponsorPrice, setTableSponsorPrice] = useState(300);
  const [prizeMode, setPrizeMode] = useState(guide?.recommendedPrizeMode || 'prize_in_kind');
  const [charityRetainPct, setCharityRetainPct] = useState(60);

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

  const safeGuide = guide || STATE_CHARITY_GUIDES[0];
  const isRecommendedInKind = safeGuide.recommendedPrizeMode === 'prize_in_kind';
  const canonicalPath = `/guides/charity-poker-by-state/${safeGuide.slug}`;
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = `${safeGuide.name} Charity Poker Guide | Smarter.Poker`;
  const pageDesc = `${safeGuide.name} (${safeGuide.code}) Nonprofit Charity Poker Fundraiser Organizer Guide: ${safeGuide.agencyName} Reference, Prize Format Mode, And 3.5-Hour Event Calculator.`;

  const stateFaqs = useMemo(
    () => [
      {
        question: `Which Agency Oversees Charitable Gaming And Nonprofit Fundraisers In ${safeGuide.name}?`,
        answer: `Nonprofit Organizers In ${safeGuide.name} (${safeGuide.code}) Should Review Current Rules Directly With ${safeGuide.agencyName}. ${safeGuide.summary}`,
      },
      {
        question: `What Prize Format Mode Is Recommended For A ${safeGuide.name} Charity Poker Night?`,
        answer: isRecommendedInKind
          ? `Many ${safeGuide.name} Nonprofits Use Non-Cash Donated Prize And Raffle Mode Paired With $250 To $500 Branded Table Sponsorships So 100% Of Proceeds Support The Mission.`
          : `Qualified Licensed Organizations In ${safeGuide.name} Commonly Model Regulated Cash Prize Splits Or Donated Merchandise Packages After Confirming Permit Caps With ${safeGuide.agencyName}.`,
      },
      {
        question: `How Long Should A ${safeGuide.name} Charity Poker Fundraiser Run?`,
        answer: 'A 3.5-Hour Structure With Ten 20-Minute Levels And Big Blind Antes Starting At Level 4 Finishes Reliably On Time For Donors, Sponsors, And Venue Staff.',
      },
    ],
    [safeGuide, isRecommendedInKind]
  );

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: `${safeGuide.name} (${safeGuide.code}) Charity Poker Organizer Guide`,
        description: pageDesc,
        canonicalPath,
        faqs: stateFaqs,
      }),
    [safeGuide, pageDesc, canonicalPath, stateFaqs]
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'state_charity_guide',
        vertical: 'charities',
        code: safeGuide.code,
      }),
    [safeGuide.code]
  );

  return (
    <>
      <Head>
        <title>State Charity Poker Guide | Smarter.Poker</title>
        <meta name="description" content={pageDesc} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={canonicalUrl} />
        <link rel="alternate" type="text/markdown" href={`${canonicalUrl}?format=md`} />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDesc} />
        <meta property="og:url" content={canonicalUrl} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(56, 189, 248, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(0, 212, 255, 0.12), transparent 42%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 72px',
        }}
      >
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              paddingBottom: '18px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <Link
                href="/guides/charity-poker-by-state"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '46px',
                  color: '#5cc8fb',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '14.5px',
                }}
              >
                <span>{'<- All 51 State Charity Guides'}</span>
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link
                href={`/start/charity-poker?state=${encodeURIComponent(safeGuide.code)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '14px',
                }}
              >
                {`Launch ${safeGuide.name} Projector Clock & Sponsor Page`}
              </Link>

              <a
                href={`${canonicalPath}?format=md`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                {'Markdown Twin (.md)'}
              </a>
            </div>
          </header>

          {/* HERO & OFFICIAL STATE AGENCY CARD */}
          <section style={{ padding: '28px 0 20px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.38)',
                  color: '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                }}
              >
                {`${safeGuide.name} (${safeGuide.code}) Nonprofit Event Reference`}
              </span>

              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: isRecommendedInKind
                    ? 'rgba(244, 248, 255, 0.16)'
                    : 'rgba(56, 189, 248, 0.16)',
                  border: isRecommendedInKind
                    ? '1px solid rgba(244, 248, 255, 0.4)'
                    : '1px solid rgba(56, 189, 248, 0.4)',
                  color: isRecommendedInKind ? '#f4f8ff' : '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {isRecommendedInKind
                  ? 'Recommended: Non-Cash Donated Prize & Raffle Mode'
                  : 'Recommended: Regulated Cash Prize Split Permit Mode'}
              </span>
            </div>

            <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(28px, 4.6vw, 42px)', fontWeight: 900 }}>
              {`${safeGuide.name} (${safeGuide.code}) Charity Poker Fundraiser Organizer Guide`}
            </h1>

            <p style={{ margin: '0 0 18px', color: '#cbd5e1', fontSize: '16px', lineHeight: 1.6, maxWidth: '860px' }}>
              {safeGuide.summary}
            </p>

            <div
              style={{
                background: '#111827',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '16px',
                padding: '18px 20px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '14px',
                marginBottom: '16px',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  {`Official ${safeGuide.name} Charitable Gaming Authority`}
                </div>
                <div style={{ fontSize: '18px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                  {safeGuide.agencyName}
                </div>
              </div>

              <a
                href={safeGuide.agencyUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  background: '#00d4ff',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '14px',
                }}
              >
                {`Visit Official ${safeGuide.code} Agency Website`}
              </a>
            </div>

            <div
              style={{
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.32)',
                borderRadius: '14px',
                padding: '14px 18px',
                fontSize: '13.5px',
                lineHeight: 1.55,
                color: '#e2e8f0',
              }}
            >
              <strong style={{ color: '#38bdf8', marginRight: '6px' }}>Important Compliance Notice:</strong>
              <span>{CHARITY_COMPLIANCE_DISCLAIMER}</span>
            </div>
          </section>

          {/* EMBEDDED PRE-SET STATE CHARITY CALCULATOR */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              borderRadius: '20px',
              padding: '24px 22px',
              marginBottom: '26px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '18px',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  {`Interactive ${safeGuide.name} Fundraiser Revenue Simulator`}
                </div>
                <h2 style={{ margin: '4px 0 0', fontSize: '22px', fontWeight: 900 }}>
                  {`Model Your ${safeGuide.name} Net Charity Proceeds & Table Sponsors`}
                </h2>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setPrizeMode('prize_in_kind')}
                  style={{
                    minHeight: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: prizeMode === 'prize_in_kind' ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                    background: prizeMode === 'prize_in_kind' ? 'rgba(56, 189, 248, 0.18)' : '#070b14',
                    color: prizeMode === 'prize_in_kind' ? '#5cc8fb' : '#cbd5e1',
                    fontWeight: 800,
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  Non-Cash Donated Prize Mode
                </button>

                <button
                  type="button"
                  onClick={() => setPrizeMode('cash_split')}
                  style={{
                    minHeight: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: prizeMode === 'cash_split' ? '2px solid #00d4ff' : '1px solid rgba(255, 255, 255, 0.16)',
                    background: prizeMode === 'cash_split' ? 'rgba(0, 212, 255, 0.16)' : '#070b14',
                    color: prizeMode === 'cash_split' ? '#38bdf8' : '#cbd5e1',
                    fontWeight: 800,
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  Regulated Cash Prize Split
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '12px',
                marginBottom: '18px',
              }}
            >
              <div
                style={{
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  borderRadius: '14px',
                  padding: '16px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  Projected Net Charity Raise
                </div>
                <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                  {`$${plan.netCharityRaise.toLocaleString()}`}
                </div>
                <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                  {plan.prizeMode === 'prize_in_kind'
                    ? '100% Entry Donations + Table Sponsors'
                    : `${plan.charityRetainPct}% Entry Share + Table Sponsors`}
                </div>
              </div>

              <div
                style={{
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.38)',
                  borderRadius: '14px',
                  padding: '16px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Table Sponsorship Revenue
                </div>
                <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                  {`$${plan.sponsorDollars.toLocaleString()}`}
                </div>
                <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                  {`${plan.tablesNeeded} Tables At $${plan.tableSponsorPrice.toLocaleString()} Each`}
                </div>
              </div>

              <div
                style={{
                  background: '#070b14',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '14px',
                  padding: '16px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                  Floor & Dealer Setup
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                  {`${plan.tablesNeeded} Tables / ${plan.dealersRecommended} Dealers`}
                </div>
                <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                  {`${plan.blindLevels.length} Levels x ${plan.levelMinutes}m (3.5 Hours)`}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '14px',
                alignItems: 'end',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                  <label htmlFor="st-players">Expected Donor Players</label>
                  <span style={{ color: '#5cc8fb', fontWeight: 900 }}>{plan.expectedPlayers}</span>
                </div>
                <input
                  id="st-players"
                  type="range"
                  min="18"
                  max="270"
                  step="9"
                  value={expectedPlayers}
                  onChange={(e) => setExpectedPlayers(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
                />
              </div>

              <div>
                <label htmlFor="st-buyin" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                  Suggested Entry Donation ($)
                </label>
                <input
                  id="st-buyin"
                  type="number"
                  min="20"
                  max="2500"
                  value={buyIn}
                  onChange={(e) => setBuyIn(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label htmlFor="st-sponsor" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                  Table Sponsorship Price ($)
                </label>
                <input
                  id="st-sponsor"
                  type="number"
                  min="0"
                  max="10000"
                  value={tableSponsorPrice}
                  onChange={(e) => setTableSponsorPrice(Number(e.target.value))}
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {prizeMode === 'cash_split' && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    <label htmlFor="st-retain">Charity Retain Share</label>
                    <span style={{ color: '#38bdf8', fontWeight: 900 }}>{`${plan.charityRetainPct}%`}</span>
                  </div>
                  <input
                    id="st-retain"
                    type="range"
                    min="30"
                    max="100"
                    step="5"
                    value={charityRetainPct}
                    onChange={(e) => setCharityRetainPct(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#00d4ff', cursor: 'pointer' }}
                  />
                </div>
              )}
            </div>

            <div style={{ marginTop: '18px', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
              <Link
                href={`/start/charity-poker?state=${encodeURIComponent(safeGuide.code)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 22px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '15px',
                }}
              >
                {`Open Full ${safeGuide.name} Projector Clock & Public Sponsor RSVP Builder`}
              </Link>

              <Link
                href="/templates/charity-poker-blind-structure"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '14px',
                }}
              >
                View 3.5-Hour Blind Schedule Template
              </Link>
            </div>
          </section>

          {/* 4-STEP STATE ORGANIZER CHECKLIST */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '20px',
              padding: '24px 22px',
              marginBottom: '26px',
            }}
          >
            <h2 style={{ margin: '0 0 16px', fontSize: '21px', fontWeight: 900 }}>
              {`4-Step ${safeGuide.name} Nonprofit Poker Night Organizer Checklist`}
            </h2>
            <div style={{ display: 'grid', gap: '12px' }}>
              {safeGuide.organizerChecklist.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '14px',
                    background: '#070b14',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '14px',
                    padding: '14px 16px',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '30px',
                      height: '30px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.18)',
                      color: '#5cc8fb',
                      fontWeight: 900,
                      fontSize: '14px',
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <div style={{ fontSize: '14.5px', lineHeight: 1.55, color: '#e2e8f0', fontWeight: 600 }}>
                    {item}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* RELATED & ALL STATES DIRECTORY LINKS */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              borderRadius: '20px',
              padding: '22px',
              marginBottom: '26px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                marginBottom: '14px',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 900 }}>
                Explore Other State Charity Poker Guides
              </h2>
              <Link
                href="/guides/charity-poker-by-state"
                style={{ color: '#38bdf8', fontWeight: 800, fontSize: '13.5px', textDecoration: 'none' }}
              >
                Browse All 51 Jurisdictions -&gt;
              </Link>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '10px',
              }}
            >
              {relatedStates.map((st) => (
                <Link
                  key={st.code}
                  href={`/guides/charity-poker-by-state/${encodeURIComponent(st.slug)}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: '46px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    background: '#070b14',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#f8fafc',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '13.5px',
                  }}
                >
                  <span>{`${st.name} (${st.code})`}</span>
                  <span style={{ color: '#5cc8fb', fontSize: '12px' }}>Guide -&gt;</span>
                </Link>
              ))}
            </div>
          </section>

          <FaqSection faqs={stateFaqs} />

          <footer
            style={{
              marginTop: '32px',
              paddingTop: '18px',
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              textAlign: 'center',
            }}
          >
            <a
              href={poweredByHref}
              style={{
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13.5px',
                textDecoration: 'none',
              }}
            >
              Powered By Smarter.Poker - Run Your Own Free Charity Poker Night
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
