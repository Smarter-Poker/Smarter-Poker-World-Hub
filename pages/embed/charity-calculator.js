import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const EmbedCharityCalculatorClient = dynamic(
  () => import('../../src/components/growth/clients/EmbedCharityCalculatorClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '20px' }}>
        <h1 style={{ fontSize: '18px', fontWeight: 900, margin: 0 }}>
          Charity Poker Net Raise And Table Sponsor Calculator
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ res }) {
  if (res) {
    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }
  return { props: {} };
}

export default function EmbedCharityCalculatorWidget() {
  return (
    <>
      <Head>
        <title>Embed Charity Poker Calculator | Smarter.Poker</title>
        <meta
          name="description"
          content="Embeddable Zero-Cookie Charity Poker Fundraiser Proceeds, Table Sponsorship, And 3.5-Hour Blind Schedule Calculator From Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/start/charity-poker" />
      </Head>
      <EmbedCharityCalculatorClient />
    </>
  );
}
