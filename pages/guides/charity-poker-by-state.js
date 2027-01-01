/**
 * 50-State + DC Charity Poker Fundraiser Organizer Guide & Agency Directory
 * ============================================================================
 * Route: /guides/charity-poker-by-state
 *
 * Public SSR educational organizer reference rendering all 51 jurisdictions
 * from `STATE_CHARITY_GUIDES` + `CHARITY_COMPLIANCE_DISCLAIMER`, instant client
 * search/filter, direct deep links to `/start/charity-poker?state=XX`, and an
 * authoritative Markdown twin (`?format=md` or `Accept: text/markdown`).
 */

import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import FaqSection from '../../src/components/seo/FaqSection';
import Link from 'next/link';
import {
  CHARITY_COMPLIANCE_DISCLAIMER,
  STATE_CHARITY_GUIDES,
  renderStateCharityGuidesMarkdown,
} from '../../src/lib/growth/stateCharityGuides.mjs';
import { buildGrowthToolJsonLd } from '../../src/lib/growth/pokerLeadEngine.mjs';

const PAGE_URL = 'https://smarter.poker/guides/charity-poker-by-state';
const PAGE_DESC =
  'Educational 50-State And DC Charity Poker Fundraiser Guide For Nonprofits: Official Charitable Gaming Agency Links, Prize Formats, And Event Checklists.';

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = renderStateCharityGuidesMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${PAGE_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }

  return {
    props: {
      guides: STATE_CHARITY_GUIDES.map((g) => ({
        code: g.code,
        slug: g.slug,
        name: g.name,
        recommendedPrizeMode: g.recommendedPrizeMode,
        agencyName: g.agencyName,
        agencyUrl: g.agencyUrl,
        summary: g.summary,
        organizerChecklist: [...g.organizerChecklist],
      })),
    },
  };
}

const GUIDE_FAQS = [
  {
    question: 'Should A Nonprofit Charity Poker Night Use Cash Prizes Or Donated Non-Cash Prizes?',
    answer: 'Prize Rules Vary By State. Many Jurisdictions Favor Donated Non-Cash Merchandise And Raffle Formats, While Licensed Millionaire Party Or Charitable Gaming States Allow Regulated Cash Splits. Always Confirm Directly With Your State Agency.',
  },
  {
    question: 'How Can Table Sponsorships Cover Event Overhead Before Cards Are In The Air?',
    answer: 'Selling $250 To $500 Branded Table Sponsorships With Custom Printed QR Table-Tents Covers Equipment And Refreshment Costs Up Front So Donor Proceeds Go To Your Cause.',
  },
];

export default function CharityPokerByStateGuidePage({ guides = STATE_CHARITY_GUIDES }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState('all');

  const filteredGuides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return guides.filter((g) => {
      if (modeFilter !== 'all' && g.recommendedPrizeMode !== modeFilter) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.code.toLowerCase().includes(q) ||
        g.agencyName.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q)
      );
    });
  }, [guides, searchQuery, modeFilter]);

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: '50-State Charity Poker Organizer Guide | Smarter.Poker',
        description: PAGE_DESC,
        canonicalPath: '/guides/charity-poker-by-state',
        faqs: GUIDE_FAQS,
      }),
    []
  );

  return (
    <>
      <Head>
        <title>50-State Charity Poker Guide | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={PAGE_URL} />
        <link rel="alternate" type="text/markdown" href={`${PAGE_URL}?format=md`} />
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
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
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
            <Link
              href="/start/hub"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '48px',
                color: '#5cc8fb',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '15px',
              }}
            >
              <span>{'<- Back To Poker Event Tools'}</span>
            </Link>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link
                href="/start/charity-poker"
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
                Open Charity Fundraiser Calculator
              </Link>

              <a
                href="/guides/charity-poker-by-state?format=md"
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

          <section style={{ padding: '28px 0 18px' }}>
            <div
              style={{
                display: 'inline-block',
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(0, 212, 255, 0.14)',
                border: '1px solid rgba(0, 212, 255, 0.38)',
                color: '#38bdf8',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              50 States + District Of Columbia · Nonprofit Event Reference
            </div>

            <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(28px, 4.6vw, 42px)', fontWeight: 900 }}>
              50-State Charity Poker Fundraiser Organizer Guide
            </h1>

            <p style={{ margin: '0 0 16px', color: '#cbd5e1', fontSize: '16px', lineHeight: 1.6, maxWidth: '840px' }}>
              Explore Official State Charitable Gaming Agencies, Recommended Non-Cash Donated Prize Vs Regulated Cash Split Modes, And Direct Links Into Our 3.5-Hour Fundraiser Calculator.
            </p>

            {/* COMPLIANCE DISCLAIMER BANNER */}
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

          {/* SEARCH & FILTER BAR */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '16px',
              marginBottom: '22px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ flex: '1 1 280px', display: 'flex', gap: '8px' }}>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && searchQuery) {
                    e.preventDefault();
                    setSearchQuery('');
                  }
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="Search State Name, Abbreviation, Or Agency (TX, California, Michigan)"
                aria-label="Search State Charity Poker Guide"
                style={{
                  width: '100%',
                  minHeight: '48px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  background: '#070b14',
                  color: '#ffffff',
                  padding: '0 14px',
                  fontSize: '16px',
                  boxSizing: 'border-box',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{
                    minHeight: '48px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: '#070b14',
                    color: '#cbd5e1',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Clear
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {[
                { key: 'all', label: `All Jurisdictions (${guides.length})` },
                { key: 'prize_in_kind', label: 'Non-Cash Donated Prize Mode' },
                { key: 'cash_split', label: 'Regulated Cash Split States' },
              ].map((pill) => {
                const active = modeFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setModeFilter(pill.key)}
                    style={{
                      minHeight: '44px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: active ? '2px solid #00d4ff' : '1px solid rgba(255, 255, 255, 0.16)',
                      background: active ? 'rgba(0, 212, 255, 0.16)' : '#070b14',
                      color: active ? '#38bdf8' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* ALL 51 JURISDICTIONS GRID */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '16px',
            }}
          >
            {filteredGuides.map((g) => {
              const isPrizeInKind = g.recommendedPrizeMode === 'prize_in_kind';
              return (
                <article
                  key={g.code}
                  id={`state-${g.code.toLowerCase()}`}
                  style={{
                    background: '#111827',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '18px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '14px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '10px',
                      }}
                    >
                      <Link
                        href={`/guides/charity-poker-by-state/${encodeURIComponent(g.slug)}`}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          color: '#ffffff',
                          fontSize: '13px',
                          fontWeight: 900,
                          textDecoration: 'none',
                        }}
                      >
                        {`${g.name} (${g.code})`}
                      </Link>

                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 800,
                          background: isPrizeInKind
                            ? 'rgba(244, 248, 255, 0.16)'
                            : 'rgba(0, 212, 255, 0.15)',
                          color: isPrizeInKind ? '#f4f8ff' : '#38bdf8',
                        }}
                      >
                        {isPrizeInKind ? 'Donated Prize & Raffle Mode' : 'Cash Split Permit Format'}
                      </span>
                    </div>

                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#e2e8f0', marginBottom: '6px' }}>
                      <span>Official Agency: </span>
                      <a
                        href={g.agencyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#38bdf8', textDecoration: 'underline' }}
                      >
                        {g.agencyName}
                      </a>
                    </div>

                    <p style={{ margin: '0 0 12px', fontSize: '14px', lineHeight: 1.55, color: '#cbd5e1' }}>
                      {g.summary}
                    </p>

                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: '18px',
                        fontSize: '12.5px',
                        lineHeight: 1.5,
                        color: '#94a3b8',
                        display: 'grid',
                        gap: '4px',
                      }}
                    >
                      {g.organizerChecklist.slice(0, 2).map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div style={{ display: 'grid', gap: '8px' }}>
                    <Link
                      href={`/guides/charity-poker-by-state/${encodeURIComponent(g.slug)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '44px',
                        borderRadius: '12px',
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        color: '#f8fafc',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '13px',
                      }}
                    >
                      {`Read ${g.name} Charity Guide & Agency Rules`}
                    </Link>

                    <Link
                      href={`/start/charity-poker?state=${encodeURIComponent(g.code)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '46px',
                        borderRadius: '12px',
                        background: isPrizeInKind
                          ? 'rgba(244, 248, 255, 0.16)'
                          : 'rgba(0, 212, 255, 0.15)',
                        border: isPrizeInKind
                          ? '1px solid rgba(244, 248, 255, 0.45)'
                          : '1px solid rgba(0, 212, 255, 0.45)',
                        color: isPrizeInKind ? '#f4f8ff' : '#38bdf8',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '13.5px',
                      }}
                    >
                      {`Plan ${g.name} Fundraiser In Calculator`}
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>

          {filteredGuides.length === 0 && (
            <div
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '28px',
                textAlign: 'center',
                color: '#cbd5e1',
              }}
            >
              No State Matched Your Search Filter. Press Escape Or Clear To View All 51 Jurisdictions.
            </div>
          )}

          <div style={{ marginTop: '28px' }}><FaqSection faqs={GUIDE_FAQS} /></div>
        </div>
      </div>
    </>
  );
}
