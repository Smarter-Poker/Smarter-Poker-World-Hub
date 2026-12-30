/**
 * 2027 POKER TOURNAMENT SERIES SCHEDULES INDEX (/poker-series/2027)
 * =================================================================
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../../src/components/seo/NextStepSessionChain';
import SmarterScheduleEmbedBox from '../../../src/components/seo/SmarterScheduleEmbedBox';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import SmarterExitIntentOffer from '../../../src/components/seo/SmarterExitIntentOffer';
import AiQuickAnswerBox from '../../../src/components/seo/AiQuickAnswerBox';
import SeriesOrganizerCrewBridge from '../../../src/components/poker-series/SeriesOrganizerCrewBridge';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
} from '../../../src/content/guides/series2027Schedules';

export async function getServerSideProps({ req, res }) {
  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400, req });
  return { props: {} };
}

export default function PokerSeries2027IndexPage() {
  const canonicalUrl = `https://smarter.poker${SERIES_2027_BASE_PATH}`;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${canonicalUrl}#collection`,
      name: '2027 Poker Tournament Series Schedules (RunGood, WSOP, WPT, MSPT, WSOPC, Venetian)',
      description:
        'Plan Your 2027 Live Tournament Calendar Across RunGood Poker Series, WSOP Las Vegas, WPT, MSPT, WSOP Circuit, And Venetian DeepStack.',
      url: canonicalUrl,
      isAccessibleForFree: true,
      publisher: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: SERIES_2027_SCHEDULES.length,
        itemListElement: SERIES_2027_SCHEDULES.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.title,
          url: `https://smarter.poker${SERIES_2027_BASE_PATH}/${item.slug}`,
        })),
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker' },
        { '@type': 'ListItem', position: 2, name: 'Poker Series', item: 'https://smarter.poker/hub/poker-series' },
        { '@type': 'ListItem', position: 3, name: '2027 Schedules', item: canonicalUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100dvh', background: '#06101F', color: '#F8FAFC' }}>
      <SEOHead
        title="2027 Poker Tournament Series Schedules"
        description="Complete 2027 Poker Tournament Series Schedule Hub: RunGood Poker Series, WSOP Las Vegas, WPT, MSPT, WSOP Circuit & Venetian DeepStack Planning Guides."
        canonical={SERIES_2027_BASE_PATH}
        ogImage="/api/og/tournament-card?title=2027+Poker+Series+Schedules&subtitle=RunGood+WSOP+WPT+MSPT+WSOPC+Venetian&badge=2027+Planner"
        jsonLd={jsonLd}
      />
      <UniversalHeader />
      <main
        id="main"
        className="smarterdesign"
        style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 16px 64px', display: 'grid', gap: 20 }}
      >
        <section
          id="series-2027-aeo-summary"
          style={{
            padding: '22px 20px',
            borderRadius: 0,
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
            2027 Live Tournament Planning Hub · Free Tools &amp; Live Calendar Sync
          </div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, lineHeight: 1.25 }}>
            2027 Poker Tournament Series Schedules &amp; Stop Guides
          </h1>
          <AiQuickAnswerBox
            label="Quick Answer (2027) - U.S. Poker Series Schedules"
            summary="Smarter.Poker Publishes 2027 Stop Windows, Buy-In Ranges, And Structure Guides Across 12 Premier U.S. Poker Tours Including WSOP, WPT, RunGood Poker Series, MSPT, WSOP Circuit, Venetian DeepStack, Wynn Millions, Seminole Hard Rock, Borgata, Lodge, PokerGO Tour, And NAPT."
            links={[
              { label: 'RunGood 2027 Schedule', href: '/poker-series/2027/rungood-poker-series-2027-schedule' },
              { label: 'WSOP 2027 Schedule', href: '/poker-series/2027/wsop-2027-schedule' },
              { label: 'WPT 2027 Schedule', href: '/poker-series/2027/wpt-2027-schedule' },
            ]}
          />
          <p style={{ margin: 0, fontSize: 14, color: '#CBD5E1', lineHeight: 1.6 }}>
            Compare Expected 2027 Stop Windows, Main Event Buy-Ins, Regional Corridors, And Structure
            Prep Across Six Premier North American Live Poker Tours. Pair Every Stop With Our{' '}
            <Link href="/hub/poker-series" style={{ color: '#38BDF8', fontWeight: 700 }}>
              Live Poker Series Tracker
            </Link>
            ,{' '}
            <Link href="/tools/icm-calculator" style={{ color: '#38BDF8', fontWeight: 700 }}>
              Free ICM Calculator
            </Link>
            , And{' '}
            <Link href="/hub/poker-academy" style={{ color: '#38BDF8', fontWeight: 700 }}>
              Free Zero-To-Hero Poker Academy
            </Link>
            .
          </p>
        </section>


        <SmarterExitIntentOffer
          context="poker-series-2027-hub"
          redirectPath="/poker-series/2027"
          headline="Before You Go: Unlock 2027 Poker Series Alerts & 500 Free Diamonds"
          subline="Save Custom Stop Schedules, Sync Calendar Feeds & Join KINGS CLUB With Your Free Account."
        />

        <SmarterScheduleAlertBar
          variant="series-2027"
          label="2027 Poker Tournament Series"
          redirectPath="/poker-series/2027"
        />

        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))',
            gap: 14,
          }}
        >
          {SERIES_2027_SCHEDULES.map((item) => (
            <article
              key={item.slug}
              style={{
                padding: '18px 16px',
                borderRadius: 0,
                background: 'rgba(15, 23, 42, 0.78)',
                border: '1px solid rgba(148, 163, 184, 0.22)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80' }}>
                {item.seasonWindow}
              </div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: '#F8FAFC' }}>
                <Link
                  href={`${SERIES_2027_BASE_PATH}/${item.slug}`}
                  style={{ color: '#F8FAFC', textDecoration: 'none' }}
                >
                  {item.title}
                </Link>
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>
                {item.keyTakeaway}
              </p>
              <div style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 700 }}>
                Main Event: {item.typicalMainEvent}
              </div>
              <Link
                href={`${SERIES_2027_BASE_PATH}/${item.slug}`}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                  color: '#BAE6FD',
                  fontSize: 13,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 4,
                }}
              >
                Open {item.shortName} Schedule Guide
              </Link>
            </article>
          ))}
        </section>

        <SeriesOrganizerCrewBridge
          seriesSlug="poker-series-2027"
          seriesName="2027 Major Poker Series"
          surface="series_2027_index"
        />

        <SmarterScheduleEmbedBox
          embedUrl="https://smarter.poker/embed/series-2027"
          label="Embed Live 2027 Major Poker Series Schedules On Your Site"
          height={420}
        />

        <NextStepSessionChain
          heading="Prepare For The 2027 Poker Tournament Season"
          steps={[
            { href: '/daily-tournaments', label: 'Daily U.S. Poker Tournaments' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/tools/bankroll-calculator', label: 'Bankroll & Risk Of Ruin Calculator' },
            { href: '/auth/signup?redirect=/poker-series/2027&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterAccountUnlockGate
          context="poker-series-2027-index"
          redirectPath="/poker-series/2027"
          headline="Track Every 2027 Poker Stop & Train Tournament ICM Free"
          subhead="Save 2027 Series Alerts, Log Bankroll Sessions, And Complete All 20 Free Poker Academy Courses."
        />
      </main>
    </div>
  );
}
