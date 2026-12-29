import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { normalizeGrowthLang } from '../../src/lib/growth/pokerLeadEngine.mjs';

const TvSpectatorClient = dynamic(
  () => import('../../src/components/growth/clients/TvSpectatorClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#050811', color: '#f8fafc', padding: '32px 24px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 900, margin: 0 }}>
          Live Poker Tournament &amp; Seat Display
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ params, query }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'HG-LIVE01';
  const initialLang = normalizeGrowthLang(query?.lang);
  return {
    props: {
      initialCode: rawCode || 'HG-LIVE01',
      initialLang,
    },
  };
}

export default function BigScreenTvSpectatorPage(props) {
  const titleCode = props?.initialCode || 'HG-LIVE01';
  return (
    <>
      <Head>
        <title>{`${titleCode} - Live TV Clock | Smarter.Poker`}</title>
        <meta
          name="description"
          content="16:9 4K Smart TV And Chromecast Live Poker Tournament Blind Clock, Bomb-Pot Cash Timer, Table Assignments, And Rotating Sponsor Display On Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
      </Head>
      <TvSpectatorClient {...props} />
    </>
  );
}
