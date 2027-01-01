/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INDIVIDUAL US REGIONAL LIVE POKER MARKET GUIDE (/poker-rooms/guides/[city])
 * ═══════════════════════════════════════════════════════════════════════════════
 * Static regional market strategy guide page for each of the 12 major US live
 * poker markets.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../../src/components/seo/NextStepSessionChain';
import AiQuickAnswerBox from '../../../src/components/seo/AiQuickAnswerBox';
import SmarterExitIntentOffer from '../../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import { openQuickSignup } from '../../../src/components/seo/SmarterQuickSignupSheet';
import SmarterConversionCta from '../../../src/components/seo/SmarterConversionCta';
import { trackSeoFunnelEvent } from '../../../src/lib/seo/seoFunnelTelemetry';
import seoKitStyles from '../../../src/components/seo/SmarterSeoKit.module.css';
import { SITE_URL, ORGANIZATION_ID } from '../../../src/lib/learn/learnSite.js';
import {
  MARKET_GUIDES_AS_OF,
  POKER_MARKET_GUIDES,
  marketGuidePath,
  getMarketGuideBySlug,
} from '../../../src/content/guides/markets.js';
import { useRoomLabel, withPageVenueStats } from '../../../src/lib/venueStatsContext.mjs';
import { getVenueStats, venueStatsProps, VENUE_STATS_REVALIDATE_S } from '../../../src/lib/server/venueStats.mjs';
import { withVenueStats } from '../../../src/lib/venueClaims.mjs';

export async function getStaticPaths() {
  return {
    paths: POKER_MARKET_GUIDES.map((g) => ({ params: { city: g.slug } })),
    fallback: 'blocking',
  };
}

export async function getStaticProps({ params }) {
  const found = getMarketGuideBySlug(params?.city);
  if (!found) return { notFound: true };
  // The guide's per-state room counts are getters over the current read:
  // serialise them inside this page's read so the props carry its figures.
  const stats = await getVenueStats();
  const guide = withVenueStats(stats, () => JSON.parse(JSON.stringify(found)));
  // ISR: the room count is re-read at most once an hour (venueStats).
  return { props: { guide, venueStats: venueStatsProps(stats) }, revalidate: VENUE_STATS_REVALIDATE_S };
}

const CITY_CONTEXT_LABELS = {
  'las-vegas-nevada': 'Las Vegas',
  'los-angeles-california': 'Los Angeles',
  'south-florida-miami-hollywood': 'South Florida',
  'houston-texas': 'Houston',
  'dallas-fort-worth-texas': 'Dallas-Fort Worth',
  'austin-san-antonio-texas': 'Austin & San Antonio',
  'tampa-central-florida': 'Tampa & Central Florida',
  'atlantic-city-new-jersey': 'Atlantic City',
  'philadelphia-pennsylvania': 'Philadelphia',
  'phoenix-scottsdale-arizona': 'Phoenix & Scottsdale',
  'chicagoland-midwest': 'Chicagoland',
  'new-england-connecticut-boston': 'New England',
};

function PokerMarketCityGuidePage({ guide }) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const [copiedMarketEmbed, setCopiedMarketEmbed] = useState('');
  const canonicalPath = marketGuidePath(guide.slug);
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;
  const cityContextLabel = CITY_CONTEXT_LABELS[guide.slug] || guide.regionShort || guide.regionName;

  const handleFollowLocalRooms = () => {
    trackSeoFunnelEvent('seo_local_action_bar_click', {
      vertical: 'city',
      slug: guide.slug,
    });
    openQuickSignup({
      unlockKey: 'local-city-rooms',
      source: 'local-city-action-bar',
      redirectPath: canonicalPath,
      eyebrow: `Free ${cityContextLabel} Poker Alerts`,
      title: `Follow ${cityContextLabel} Poker Rooms Free`,
      subtitle: 'Save Favorite Rooms, Get Tournament Start Reminders & Track Live Bankroll Sessions Free',
      benefits: [
        `Save Favorite ${cityContextLabel} Listed Poker Rooms & Quick Access`,
        'Get Tournament Start Reminders & Series Alerts Free',
        'Log Cash & Tournament Sessions In Free Bankroll Manager',
      ],
    });
  };
  const otherGuides = POKER_MARKET_GUIDES.filter((g) => g.slug !== guide.slug);
  const badgeSvgUrl = `${SITE_URL}/api/seo/badge?type=directory-listing&label=${encodeURIComponent(`Listed In ${guide.regionName} Directory`)}&value=${encodeURIComponent('Smarter.Poker Public Guide')}`;
  const venueBadgeHtml = `<a href="${canonicalUrl}" target="_blank" rel="noopener" title="${guide.h1}"><img src="${badgeSvgUrl}" alt="Publicly Listed In ${guide.regionName} Poker Room Directory On Smarter.Poker" height="28" style="border:0;height:28px;" /></a>`;
  const marketTableHtml = `<div style="padding:14px;background:#060d1a;border:1px solid rgba(148,184,224,0.28);border-radius:0;color:#e2e8f0;font-family:Inter,system-ui,sans-serif;"><div style="font-size:14px;font-weight:700;color:#38bdf8;margin-bottom:8px;">${guide.regionName} Live Poker Room Guide (${guide.activeRoomsEstimate})</div><p style="margin:0 0 10px 0;font-size:12.5px;color:#cbd5e1;">Standard Rake Model: ${guide.typicalRakeModel} | Stakes: ${guide.signatureStakes}</p><a href="${canonicalUrl}" target="_blank" rel="noopener" style="font-size:12px;font-weight:700;color:#38bdf8;text-decoration:none;">View Full ${guide.regionName} Live Poker Directory &amp; Rake Guide At Smarter.Poker</a></div>`;

  const handleCopyMarketSnippet = async (key, text) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedMarketEmbed(key);
        setTimeout(() => setCopiedMarketEmbed(''), 2200);
      }
      if (typeof fetch === 'function') {
        fetch(
          `/api/seo/referral-stats?event=record&category=widget_embeds&item=market-${encodeURIComponent(guide.slug)}&source=market-guide`,
          { method: 'POST', keepalive: true }
        ).catch(() => {});
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  const jsonLd = [
    {
      '@type': 'Article',
      '@id': `${canonicalUrl}#article`,
      headline: guide.h1,
      name: guide.title,
      description: guide.summary,
      url: canonicalUrl,
      inLanguage: 'en-US',
      datePublished: MARKET_GUIDES_AS_OF,
      dateModified: MARKET_GUIDES_AS_OF,
      isAccessibleForFree: true,
      publisher: { '@id': ORGANIZATION_ID },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '#quick-answer-summary'],
      },
    },
    {
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: guide.faqs.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Poker Near Me', item: `${SITE_URL}/hub/poker-near-me/lobby` },
        { '@type': 'ListItem', position: 3, name: 'US Regional Poker Market Guides', item: `${SITE_URL}/poker-rooms/guides` },
        { '@type': 'ListItem', position: 4, name: guide.regionName, item: canonicalUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#060d1a', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={(() => {
          const full = `${guide.regionName} Poker Rooms & Casino Guide`;
          if (full.length <= 52) return full;
          const short = `${guide.regionName} Poker Rooms Guide`;
          if (short.length <= 52) return short;
          return short.slice(0, 52).replace(/\s+\S*$/, '').trim();
        })()}
        description={guide.summary}
        canonical={canonicalPath}
        ogImage={`/api/og/tool-card?tool=poker-rooms&title=${encodeURIComponent(`${guide.regionName} Poker Guide`)}&statLabel=${encodeURIComponent(`${guide.stateCode} Market`)}&statValue=${encodeURIComponent(guide.activeRoomsEstimate || 'Regional Guide')}`}
        jsonLd={jsonLd}
      />

      <UniversalHeader />

      <main style={{ maxWidth: 1020, margin: '0 auto', padding: '36px 20px 80px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
          <Link href="/" style={{ color: '#38bdf8', textDecoration: 'none' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/hub/poker-near-me/lobby" style={{ color: '#38bdf8', textDecoration: 'none' }}>Poker Near Me</Link>
          {' / '}
          <Link href="/poker-rooms/guides" style={{ color: '#38bdf8', textDecoration: 'none' }}>Regional Market Guides</Link>
          {' / '}
          <span>{guide.regionName}</span>
        </nav>

        <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
          {guide.stateCode} Regional Poker Intelligence · Verified {MARKET_GUIDES_AS_OF}
        </div>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#ffffff', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          {guide.h1}
        </h1>

        <p id="quick-answer-summary" style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 28px 0' }}>
          <strong>Direct Market Overview:</strong> {guide.summary}
        </p>

        <SmarterScheduleAlertBar
          variant="map"
          label={`${cityContextLabel} Poker Rooms`}
          redirectPath={`/poker-rooms/guides/${guide.slug}`}
        />

        {/* Regional Market KPI Grid */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 16, marginBottom: 32 }}>
          <div style={{ background: '#0d1f33', padding: 18, borderRadius: 0, border: '1px solid #2b4663' }}>
            <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
              Listed Rooms In The Directory
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#38bdf8', marginTop: 6 }}>
              {guide.activeRoomsEstimate}
            </div>
          </div>

          <div style={{ background: '#0d1f33', padding: 18, borderRadius: 0, border: '1px solid #2b4663' }}>
            <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
              Standard House Rake / Time Model
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#ffffff', marginTop: 6 }}>
              {guide.typicalRakeModel}
            </div>
          </div>

          <div style={{ background: '#0d1f33', padding: 18, borderRadius: 0, border: '1px solid #2b4663' }}>
            <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
              Signature Cash Game Stakes
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#ffffff', marginTop: 6 }}>
              {guide.signatureStakes}
            </div>
          </div>

          <div style={{ background: '#0d1f33', padding: 18, borderRadius: 0, border: '1px solid #2b4663' }}>
            <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
              Peak Season &amp; Flagship Series
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#5cc8fb', marginTop: 6 }}>
              {guide.peakSeasonAndSeries}
            </div>
          </div>
        </section>

        {/* #SMARTERDESIGN Local Player Action Strip */}
        <section
          aria-label={`Follow ${cityContextLabel} Poker Rooms And Log Sessions`}
          data-testid="local-player-action-strip"
          className={seoKitStyles.kit}
          style={{
            marginBottom: 32,
            padding: '16px 18px',
            background: 'linear-gradient(180deg, #111827 0%, #0b1120 100%)',
            border: '1px solid #2563eb',
            boxShadow: 'inset 0 1px 0 rgba(56, 189, 248, 0.35), 0 8px 20px rgba(0, 0, 0, 0.45)',
            borderRadius: 0,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px 16px',
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <span className={seoKitStyles.eyebrowTag}>
              Free {cityContextLabel} Player Action Bar
            </span>
            <h2
              style={{
                margin: '8px 0 4px 0',
                fontSize: 17,
                fontWeight: 800,
                color: '#f8fafc',
                lineHeight: 1.25,
              }}
            >
              Follow {cityContextLabel} Poker Rooms &amp; Log Live Sessions Free
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: 13.5,
                lineHeight: 1.5,
                color: '#cbd5e1',
              }}
            >
              Save Favorite Rooms, Get Tournament Start Reminders &amp; Track Live Bankroll Sessions Free.
            </p>
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 10,
              flex: '1 1 260px',
              justifyContent: 'flex-start',
              maxWidth: '100%',
              minWidth: 0,
            }}
          >
            <button
              type="button"
              data-testid="local-follow-rooms-cta"
              onClick={handleFollowLocalRooms}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#2563eb',
                border: '1px solid #38bdf8',
                borderRadius: 0,
                color: '#ffffff',
                fontSize: 13.5,
                fontWeight: 800,
                lineHeight: 1.25,
                textAlign: 'center',
                whiteSpace: 'normal',
                maxWidth: '100%',
                boxSizing: 'border-box',
                cursor: 'pointer',
              }}
            >
              Follow {cityContextLabel} Poker Rooms Free
            </button>
            <Link
              href="/hub/bankroll-manager"
              data-testid="local-bankroll-cta"
              onClick={() =>
                trackSeoFunnelEvent('seo_local_action_bar_click', {
                  vertical: 'city',
                  slug: guide.slug,
                  action: 'bankroll',
                })
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#0b1120',
                border: '1px solid #38bdf8',
                borderRadius: 0,
                color: '#38bdf8',
                fontSize: 13.5,
                fontWeight: 700,
                lineHeight: 1.25,
                textAlign: 'center',
                textDecoration: 'none',
                whiteSpace: 'normal',
                maxWidth: '100%',
                boxSizing: 'border-box',
              }}
            >
              {"Log Tonight's Session Free"}
            </Link>
          </div>
        </section>

        {/* Top Venue Highlights Table */}
        <section style={{ marginBottom: 34, overflowX: 'auto' }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#ffffff', margin: '0 0 12px 0' }}>
            Flagship Poker Rooms &amp; Card Clubs In {guide.regionName}
          </h2>
          <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0d1f33', borderRadius: 0, border: '1px solid #2b4663' }}>
            <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
              Anchor Venues, Table Counts, And Signature Cash And Tournament Offerings In {guide.regionName}
            </caption>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(148,184,224,0.28)', color: '#38bdf8', textAlign: 'left' }}>
                <th scope="col" style={{ padding: '10px 14px' }}>Venue Name</th>
                <th scope="col" style={{ padding: '10px 14px' }}>Location</th>
                <th scope="col" style={{ padding: '10px 14px' }}>Poker Tables</th>
                <th scope="col" style={{ padding: '10px 14px' }}>Signature Action &amp; Series</th>
              </tr>
            </thead>
            <tbody>
              {guide.topVenueHighlights.map((venue) => (
                <tr key={venue.name} style={{ borderBottom: '1px solid rgba(148,184,224,0.18)' }}>
                  <td style={{ padding: '10px 14px', fontWeight: 700, color: '#ffffff' }}>{venue.name}</td>
                  <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{venue.city}</td>
                  <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{venue.tables || 'Not On File'}</td>
                  <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{venue.knownFor}</td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        </section>

        <div style={{ marginBottom: 34 }}>
          <SmarterConversionCta
            eyebrow={`Free ${guide.regionName} Live Poker Companion`}
            title={`Track Live Games, Waitlists & Bankroll In ${guide.regionName} Free`}
            description={`Create A Free Smarter.Poker Account To Save Favorite ${guide.regionName} Cardrooms, Check Live Cash Action, And Track Your Session Profit.`}
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=${encodeURIComponent(canonicalPath)}&src=poker-rooms-city-guide`}
            secondaryLabel="Sign In"
            secondaryHref={`/auth/login?redirect=${encodeURIComponent(canonicalPath)}`}
            highlights={['Free Account', `${roomLabel} Poker Rooms`, 'Bankroll Tracker']}
          />
        </div>

        {/* Venue Manager Badge & Regional Market Snapshot Embed */}
        <section
          aria-label="Venue Manager Badge And Regional Market Embed"
          style={{
            marginBottom: 34,
            padding: 20,
            background: '#0d1f33',
            borderRadius: 0,
            border: '1px solid #2b4663',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                For Cardroom Publishers &amp; Regional Poker Media
              </div>
              <h2 style={{ fontSize: 19, fontWeight: 700, color: '#ffffff', margin: '4px 0 6px 0' }}>
                Embed {guide.regionName} Public Directory Listing Badge Or Market Snapshot
              </h2>
              <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0 }}>
                Display The Smarter.Poker {guide.regionName} Public Directory Listing Badge Or Regional Rake &amp; Stakes Snapshot On Your Website Or Blog.
              </p>
              <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 0 0', lineHeight: 1.5 }}>
                Listing Status Distinction: This Self-Service Badge Indicates A Public Directory Listing Compiled From State Gaming Commission Records And Published Cardroom Schedules. It Does Not Represent An Owner-Claimed Club Commander Venue Or A Commercial Partnership With Smarter.Poker.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                onClick={() => handleCopyMarketSnippet('badge', venueBadgeHtml)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  fontSize: 12,
                  fontWeight: 700,
                  background: copiedMarketEmbed === 'badge' ? '#0369a1' : '#1d4ed8',
                  color: '#ffffff',
                  border: '1px solid #2b4663',
                  borderRadius: 0,
                  cursor: 'pointer',
                }}
              >
                {copiedMarketEmbed === 'badge'
                  ? 'Copied Public Directory Badge'
                  : 'Copy Public Directory Listing Badge HTML'}
              </button>
              <button
                type="button"
                onClick={() => handleCopyMarketSnippet('snapshot', marketTableHtml)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  fontSize: 12,
                  fontWeight: 700,
                  background: copiedMarketEmbed === 'snapshot' ? '#0369a1' : '#060d1a',
                  color: copiedMarketEmbed === 'snapshot' ? '#ffffff' : '#38bdf8',
                  border: '1px solid #2b4663',
                  borderRadius: 0,
                  cursor: 'pointer',
                }}
              >
                {copiedMarketEmbed === 'snapshot'
                  ? 'Copied Market Snapshot Widget'
                  : 'Copy Regional Market Snapshot HTML'}
              </button>
            </div>
          </div>
        </section>

        {/* Regional Tactical Adjustments */}
        <section style={{ marginBottom: 34, padding: 22, background: '#0d1f33', borderRadius: 0, border: '1px solid #2b4663' }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#38bdf8', margin: '0 0 12px 0' }}>
            Winning Cash Game &amp; Bankroll Adjustments For {guide.regionName}
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, color: '#cbd5e1', fontSize: 15 }}>
            {guide.playerStrategyTips.map((tip) => (
              <li key={tip} style={{ marginBottom: 8 }}>{tip}</li>
            ))}
          </ul>
        </section>

        {/* FAQs */}
        <section style={{ marginBottom: 34 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#ffffff', margin: '0 0 14px 0' }}>
            Frequently Asked Questions: {guide.regionName} Live Poker
          </h2>
          {guide.faqs.map((item) => (
            <div key={item.q} style={{ marginBottom: 16, padding: 18, background: '#0d1f33', borderRadius: 0, border: '1px solid #2b4663' }}>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#38bdf8', margin: '0 0 6px 0' }}>{item.q}</h3>
              <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>{item.a}</p>
            </div>
          ))}
        </section>

        {/* Cross-Links To Live Directory, Research & Rake Calculator */}
        <section style={{ marginBottom: 34, padding: 20, background: '#0d1f33', borderRadius: 0, border: '1px solid #2b4663' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#ffffff', margin: '0 0 12px 0' }}>
            Verify Live Waitlists &amp; Compute Your {guide.regionName} Rake Impact
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/hub/poker-near-me/lobby" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#1d4ed8', color: '#ffffff', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Find Live Poker Rooms Near Me
            </Link>
            {/^[A-Za-z]{2}$/.test(String(guide.stateCode || '').trim()) && (
              <Link href={`/hub/poker-near-me/in/${String(guide.stateCode).trim().toLowerCase()}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#38bdf8', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
                Browse All {guide.stateCode} Poker Rooms
              </Link>
            )}
            <Link href="/hub/poker-near-me/compare" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#38bdf8', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Compare Live Poker Rooms
            </Link>
            <Link href="/hub/daily-tournaments" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#38bdf8', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Daily Poker Tournaments
            </Link>
            <Link href="/hub/poker-series" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#38bdf8', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Major Poker Series Calendar
            </Link>
            <Link href="/tools/rake-calculator" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#38bdf8', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Interactive Rake &amp; Time Calculator
            </Link>
            <Link href="/research/us-live-poker-room-rake-and-jackpot-benchmark" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#cbd5e1', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              US Live Poker Room Rake Study
            </Link>
            <Link href="/poker-rooms/guides" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#060d1a', color: '#cbd5e1', border: '1px solid #2b4663', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              All 12 US Regional Market Guides
            </Link>
            <Link href="/hub/training/academy/phase-2/course-2-2" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: 'rgba(56, 189, 248, 0.14)', color: '#bae6fd', border: '1px solid rgba(125, 211, 252, 0.45)', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 800 }}>
              First Time Playing Live? Free Live Room Etiquette Course
            </Link>
            <Link href="/hub/poker-academy" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#0d1f33', color: '#86daff', border: '1px solid #38bdf8', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 800 }}>
              Free 100-Lesson Poker Academy &amp; 6-Max Felt Lab
            </Link>
          </div>
        </section>

        {/* Other Regional Guides */}
        <section style={{ marginBottom: 32 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#ffffff', margin: '0 0 12px 0' }}>
            Explore Other Major US Live Poker Markets
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {otherGuides.map((other) => (
              <Link
                key={other.slug}
                href={marketGuidePath(other.slug)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '0 12px',
                  background: '#0d1f33',
                  border: '1px solid #2b4663',
                  borderRadius: 0,
                  color: '#38bdf8',
                  fontSize: 13,
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                {other.regionName} ({other.stateCode})
              </Link>
            ))}
          </div>
        </section>

        <div style={{ margin: '24px 0' }}>
          <AiQuickAnswerBox
            label={`Quick Answer (2027) - ${guide.regionName} Live Poker Guide`}
            summary={`Explore ${guide.regionName} (${guide.stateCode}) Live Cash Game Rake Caps, Peak Hours, Listed Poker Rooms, And Nightly Tournament Action On Smarter.Poker.`}
            links={[
              { label: 'U.S. Daily Tournaments', href: '/daily-tournaments' },
              { label: 'Club Commander Room Software', href: '/club-commander/best-poker-room-management-software' },
              { label: 'Live Cash Rake Calculator', href: '/tools/rake-calculator' },
            ]}
          />
          <SmarterExitIntentOffer
            context={`poker-rooms-guide-${guide.slug}`}
            redirectPath={canonicalPath}
            headline={`Before You Go: Save ${guide.regionName} Rooms & 500 Free Diamonds`}
            subline={`Create Your Free Account To Save ${guide.regionName} Cardrooms, Track Live Schedules & Join KINGS CLUB.`}
          />
          <NextStepSessionChain
            heading="Plan Your Next Live Poker Trip On Smarter.Poker"
            steps={[
              { href: '/daily-tournaments/tonight', label: 'Poker Tournaments Tonight' },
              { href: '/tools/bankroll-calculator', label: 'Bankroll & Risk Of Ruin Calculator' },
              { href: '/poker-rooms', label: 'All Live U.S. Poker Rooms' },
              { href: '/auth/signup?redirect=/poker-rooms&src=session-chain', label: 'Free Account + 500 Diamonds' },
            ]}
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={`poker-rooms-guide-${guide.slug}`}
            title={`See Live ${guide.regionName} Waitlists, Peak Hours & Seat Alerts Free`}
            redirectPath={canonicalPath}
          />
        </div>

        <CitationBacklinkBox
          title={guide.h1}
          canonicalUrl={canonicalUrl}
          badgeType="directory-listing"
          badgeLabel="Public Directory Guide"
          badgeValue={`${guide.regionName} (${guide.stateCode})`}
          summary={guide.summary}
          slug={`poker-market-guide-${guide.slug}`}
          doi="10.5281/zenodo.24115447"
        />

        <AiPromptLauncher
          title={guide.h1}
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </main>
    </div>
  );
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PokerMarketCityGuidePage);
