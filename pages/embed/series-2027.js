/**
 * /embed/series-2027
 * Zero-cookie embeddable 2027 Major Poker Series Schedule Widget for poker
 * blogs, Meetup home games, college poker clubs, and tournament guides.
 */
import React from 'react';
import Head from 'next/head';
import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
} from '../../src/content/guides/series2027Schedules';

export async function getServerSideProps({ query, res }) {
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  const limit = Math.min(12, Math.max(3, Number(query?.limit) || 6));
  const series = SERIES_2027_SCHEDULES.slice(0, limit).map((s) => ({
    slug: s.slug,
    tourName: s.tourName,
    shortName: s.shortName,
    seasonWindow: s.seasonWindow,
    typicalMainEvent: s.typicalMainEvent,
  }));
  return { props: { series } };
}

export default function Series2027EmbedWidget({ series }) {
  const fullUrl = `https://smarter.poker${SERIES_2027_BASE_PATH}`;

  return (
    <>
      <Head>
        <title>2027 Poker Series Schedule Widget | Smarter.Poker</title>
        <meta name="robots" content="noindex, follow" />
      </Head>
      <div
        style={{
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          background: '#08101c',
          color: '#e2e8f0',
          border: '1px solid #1e293b',
          borderRadius: 0,
          padding: 16,
          maxWidth: 680,
          margin: '0 auto',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderBottom: '1px solid #1e293b',
            paddingBottom: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, color: '#38bdf8' }}>
              SMARTER.POKER LIVE SCHEDULE TRACKER
            </div>
            <h1 style={{ fontSize: 18, fontWeight: 800, margin: '4px 0 0 0', color: '#ffffff' }}>
              2027 Major Poker Series Schedules
            </h1>
          </div>
          <a
            href={fullUrl}
            target="_blank"
            rel="noopener"
            style={{
              background: '#38bdf8',
              color: '#04111d',
              fontWeight: 800,
              fontSize: 12,
              padding: '8px 12px',
              textDecoration: 'none',
              borderRadius: 0,
              whiteSpace: 'nowrap',
            }}
          >
            Full 2027 Hub
          </a>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #1e293b', color: '#94a3b8', textAlign: 'left' }}>
              <th style={{ padding: '6px 8px 6px 0' }}>Series</th>
              <th style={{ padding: '6px 8px' }}>Season Window</th>
              <th style={{ padding: '6px 0 6px 8px' }}>Main Event</th>
            </tr>
          </thead>
          <tbody>
            {series.map((item) => (
              <tr key={item.slug} style={{ borderBottom: '1px solid #0f172a' }}>
                <td style={{ padding: '8px 8px 8px 0', fontWeight: 700 }}>
                  <a
                    href={`https://smarter.poker${SERIES_2027_BASE_PATH}/${item.slug}`}
                    target="_blank"
                    rel="noopener"
                    style={{ color: '#7dd3fc', textDecoration: 'none' }}
                  >
                    {item.tourName}
                  </a>
                </td>
                <td style={{ padding: '8px', color: '#cbd5e1' }}>{item.seasonWindow}</td>
                <td style={{ padding: '8px 0 8px 8px', color: '#94a3b8' }}>{item.typicalMainEvent}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div
          style={{
            marginTop: 12,
            paddingTop: 10,
            borderTop: '1px solid #1e293b',
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 12,
            color: '#94a3b8',
          }}
        >
          <span>Zero-Cookie Live Schedule Embed</span>
          <a href={fullUrl} target="_blank" rel="noopener" style={{ color: '#38bdf8', textDecoration: 'none', fontWeight: 700 }}>
            Powered By Smarter.Poker
          </a>
        </div>
      </div>
    </>
  );
}
