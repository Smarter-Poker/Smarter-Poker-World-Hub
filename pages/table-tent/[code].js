import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { normalizeGrowthLang } from '../../src/lib/growth/pokerLeadEngine.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;

const TableTentClient = dynamic(
  () => import('../../src/components/growth/clients/TableTentClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '32px 20px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 900, margin: 0 }}>
          Printable Poker QR Table-Tent Packet
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ params, query }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'HG-LIVE01';
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'HG-LIVE01';
  const initialLang = normalizeGrowthLang(query?.lang);
  const initialLayout = query?.layout === '4up' ? '4up' : 'single';
  return {
    props: {
      initialCode,
      initialLang,
      initialLayout,
    },
  };
}

export default function PrintableTableTentPage({
  initialCode = 'HG-LIVE01',
  initialLang = 'en',
  initialLayout = 'single',
}) {
  return (
    <>
      <Head>
        <title>Printable Poker QR Table-Tent | Smarter.Poker</title>
        <meta
          name="description"
          content="Print-Ready Tri-Lingual (EN/ES/PT) Folded Poker Table-Tent And Multi-Table Sponsor Packet With Web Pocket Clock QR Mode, SMS QR Mode, And TDA Floor Rules."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
      </Head>
      <TableTentClient
        initialCode={initialCode}
        initialLang={initialLang}
        initialLayout={initialLayout}
      />
    </>
  );
}
