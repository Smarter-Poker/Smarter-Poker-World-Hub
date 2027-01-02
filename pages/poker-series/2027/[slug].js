/**
 * INDIVIDUAL 2027 POKER TOURNAMENT SERIES SCHEDULE PAGE
 * Route: /poker-series/2027/[slug]
 * =====================================================
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../../src/components/seo/NextStepSessionChain';
import AiQuickAnswerBox from '../../../src/components/seo/AiQuickAnswerBox';
import SmarterExitIntentOffer from '../../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../../src/components/seo/SmarterScheduleEmbedBox';
import SeriesOrganizerCrewBridge from '../../../src/components/poker-series/SeriesOrganizerCrewBridge';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
  getSeries2027BySlug,
} from '../../../src/content/guides/series2027Schedules';

export async function getServerSideProps({ params, req, res }) {
  const schedule = getSeries2027BySlug(params?.slug);
  if (!schedule) {
    return { notFound: true };
  }
  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400, req });
  return {
    props: {
      schedule,
      peers: SERIES_2027_SCHEDULES.filter((s) => s.slug !== schedule.slug).map(
        ({ slug, shortName, title }) => ({ slug, shortName, title })
      ),
    },
  };
}

export default function PokerSeries2027DetailPage({ schedule, peers = [] }) {
  const canonicalPath = `${SERIES_2027_BASE_PATH}/${schedule.slug}`;
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'EventSeries',
      '@id': `${canonicalUrl}#series`,
      name: `${schedule.tourName} 2027 Schedule`,
      description: schedule.description,
      url: canonicalUrl,
      startDate: '2027-01-01',
      endDate: '2027-12-31',
      location: {
        '@type': 'Place',
        name: schedule.signatureRegions,
      },
      organizer: {
        '@type': 'Organization',
        name: schedule.tourName,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: schedule.title,
      isPartOf: { '@id': 'https://smarter.poker/#website' },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['#series-2027-summary', '#series-2027-faq'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: schedule.faqs.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker' },
        { '@type': 'ListItem', position: 2, name: '2027 Schedules', item: `https://smarter.poker${SERIES_2027_BASE_PATH}` },
        { '@type': 'ListItem', position: 3, name: schedule.shortName, item: canonicalUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100dvh', background: '#06101F', color: '#F8FAFC' }}>
      <SEOHead
        title={schedule.seoTitle}
        description={schedule.description}
        canonical={canonicalPath}
        ogImage={`/api/og/tournament-card?title=${encodeURIComponent(schedule.shortName + ' Schedule')}&subtitle=${encodeURIComponent(schedule.typicalMainEvent)}&badge=2027+Schedule`}
        jsonLd={jsonLd}
      />
      <UniversalHeader />
      <main
        id="main"
        className="smarterdesign"
        style={{ maxWidth: 980, margin: '0 auto', padding: '28px 16px 64px', display: 'grid', gap: 20 }}
      >
        <nav aria-label="Breadcrumb" style={{ fontSize: 12.5, color: '#94A3B8', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: '#38BDF8', textDecoration: 'none' }}>Home</Link>
          <span>/</span>
          <Link href={SERIES_2027_BASE_PATH} style={{ color: '#38BDF8', textDecoration: 'none' }}>2027 Poker Series Schedules</Link>
          <span>/</span>
          <span style={{ color: '#E2E8F0' }}>{schedule.shortName}</span>
        </nav>

        <SmarterScheduleAlertBar
          variant="series-2027"
          label={schedule.shortName}
          redirectPath={canonicalPath}
        />

        <section
          id="series-2027-summary"
          style={{
            padding: '22px 20px',
            borderRadius: 0,
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#7DD3FC', textTransform: 'uppercase' }}>
            {schedule.seasonWindow} · {schedule.signatureRegions}
          </div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, lineHeight: 1.25 }}>
            {schedule.title}
          </h1>
          <p style={{ margin: 0, fontSize: 14.5, color: '#CBD5E1', lineHeight: 1.6 }}>
            {schedule.keyTakeaway}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div style={{ padding: '12px', borderRadius: 6, background: '#06101F', border: '1px solid rgba(148,163,184,0.2)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Typical Main Event</div>
              <div style={{ fontSize: 13.5, color: '#F8FAFC', fontWeight: 800, marginTop: 4 }}>{schedule.typicalMainEvent}</div>
            </div>
            <div style={{ padding: '12px', borderRadius: 6, background: '#06101F', border: '1px solid rgba(148,163,184,0.2)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Side &amp; Ring Events</div>
              <div style={{ fontSize: 13.5, color: '#F8FAFC', fontWeight: 800, marginTop: 4 }}>{schedule.typicalSideEvents}</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href={schedule.relatedGuideHref}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 0,
                background: '#00D4FF',
                color: '#06101F',
                fontSize: 13,
                fontWeight: 900,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              View Live Confirmed Stops
            </Link>
            <a
              href={`/api/calendar/series-2027.ics?slug=${schedule.slug}`}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 0,
                background: '#0F172A',
                color: '#38BDF8',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                fontSize: 13,
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Add To Calendar (.Ics)
            </a>
            <a
              href={`${canonicalPath}.md`}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 0,
                background: '#0F172A',
                color: '#E2E8F0',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                fontSize: 13,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Markdown Mirror (.Md)
            </a>
            <a
              href={`https://chatgpt.com/?q=${encodeURIComponent(`Summarize the 2027 ${schedule.shortName} poker schedule from https://smarter.poker${canonicalPath}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 0,
                background: '#0F172A',
                color: '#7DD3FC',
                border: '1px solid rgba(125, 211, 252, 0.35)',
                fontSize: 13,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Summarize In ChatGPT
            </a>
            <Link
              href="/tools/icm-calculator"
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                color: '#BAE6FD',
                fontSize: 13,
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Free Tournament ICM Calculator
            </Link>
            <Link
              href="/hub/poker-academy"
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                background: '#06101F',
                border: '1px solid rgba(125, 211, 252, 0.4)',
                color: '#BAE6FD',
                fontSize: 13,
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Prepare Free In Poker Academy
            </Link>
          </div>
        </section>

        <section
          style={{
            padding: '20px 18px',
            borderRadius: 0,
            background: 'rgba(15, 23, 42, 0.8)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
            Expected 2027 Quarterly Stop Cadence
          </h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {schedule.expectedQuarters.map((row) => (
              <div
                key={row.quarter}
                style={{
                  padding: '12px 14px',
                  borderRadius: 6,
                  background: '#06101F',
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <strong style={{ fontSize: 13.5, color: '#38BDF8' }}>{row.quarter}</strong>
                  <div style={{ fontSize: 13, color: '#CBD5E1', marginTop: 2 }}>{row.focus}</div>
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#BAE6FD', alignSelf: 'center' }}>
                  {row.typicalMain}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section
          id="series-2027-faq"
          style={{
            padding: '20px 18px',
            borderRadius: 0,
            background: 'rgba(15, 23, 42, 0.8)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            display: 'grid',
            gap: 10,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
            Frequently Asked Questions About {schedule.shortName}
          </h2>
          {schedule.faqs.map((item) => (
            <div key={item.q} style={{ padding: '12px', borderRadius: 6, background: '#06101F' }}>
              <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{item.q}</strong>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>{item.a}</p>
            </div>
          ))}
        </section>

        <section style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>More 2027 Tournament Series Schedules</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {peers.map((p) => (
              <Link
                key={p.slug}
                href={`${SERIES_2027_BASE_PATH}/${p.slug}`}
                style={{
                  minHeight: 40,
                  padding: '0 12px',
                  borderRadius: 6,
                  background: 'rgba(15, 23, 42, 0.85)',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  color: '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {p.shortName} Schedule
              </Link>
            ))}
          </div>
        </section>

        <SeriesOrganizerCrewBridge
          seriesSlug={schedule.slug}
          seriesName={schedule.tourName || schedule.shortName}
          city={schedule.primaryCity || ''}
          state={schedule.primaryState || ''}
          surface="series_2027_detail"
        />

        <SmarterScheduleEmbedBox
          title={`Embed The ${schedule.shortName} Schedule On Your Site`}
          subtitle="Poker rooms, blogs, and communities can embed this free, always-updated 2027 schedule hub with zero paywalls."
          embedPath={canonicalPath}
          linkText={`${schedule.shortName} Schedule | Smarter.Poker`}
        />

        <AiQuickAnswerBox
          label={`Quick Answer: ${schedule.shortName} 2027 Schedule`}
          summary={`${schedule.name} Runs Across ${schedule.dates} At ${schedule.venue}. Browse Verified Event Dates, Buy-Ins, Guarantees, And Travel Links On Smarter.Poker.`}
          links={[
            { href: '/poker-series/2027', label: 'All 2027 Poker Series' },
            { href: '/daily-tournaments', label: 'Daily Poker Tournaments' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
          ]}
        />

        <NextStepSessionChain
          heading={`Get Ready For ${schedule.shortName} On Smarter.Poker`}
          steps={[
            { href: '/poker-series/2027', label: 'All 2027 Poker Series' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/daily-tournaments/tonight', label: 'Poker Tournaments Tonight' },
            { href: `/auth/signup?redirect=${encodeURIComponent(canonicalPath)}&src=session-chain`, label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterAccountUnlockGate
          variant="live-venue-intel"
          context={`poker-series-2027-${schedule.slug}`}
          title={`Get Ready For ${schedule.shortName} With Free Series Alerts & ICM Tools`}
          subtitle="Unlock Free Bankroll Tracking, Live Series Alerts, And All 20 Zero-To-Hero Poker Academy Courses."
          ctaLabel={`Track ${schedule.shortName} Dates Free`}
          redirectPath={canonicalPath}
        />

        <SmarterExitIntentOffer
          context={`poker-series-2027-${schedule.slug}`}
          redirectPath={canonicalPath}
          subline={`Create Your Free Smarter.Poker Account To Save ${schedule.shortName} Dates, ICM Spots, And Join KINGS CLUB.`}
        />
      </main>
    </div>
  );
}
