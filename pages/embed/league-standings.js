import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;

const EmbedLeagueStandingsClient = dynamic(
  () => import('../../src/components/growth/clients/EmbedLeagueStandingsClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '20px' }}>
        <h1 style={{ fontSize: '18px', fontWeight: 900, margin: 0 }}>
          Smarter.Poker Live Season League Standings
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ res, query }) {
  if (res) {
    setPublicSeoHtmlCache(res, { sMaxAge: 300, staleWhileRevalidate: 3600 });
  }
  const rawCode = typeof query?.code === 'string' ? query.code.trim().toUpperCase() : 'BL-SEASON';
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'BL-SEASON';
  return {
    props: {
      initialCode,
    },
  };
}

export default function EmbedLeagueStandingsWidget({ initialCode = 'BL-SEASON' }) {
  return (
    <>
      <Head>
        <title>Embed Poker League Standings | Smarter.Poker</title>
        <meta
          name="description"
          content="Embeddable Zero-Cookie Poker League Season Points Leaderboard Widget For Sports Bars, Pub Leagues, Campus Clubs, And Streamers From Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/start/bar-league" />
      </Head>
      <EmbedLeagueStandingsClient initialCode={initialCode} />
    </>
  );
}
