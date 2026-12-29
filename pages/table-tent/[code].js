import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';

const TableTentClient = dynamic(
  () => import('../../src/components/growth/clients/TableTentClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#070b14', color: '#f8fafc', padding: '32px 20px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 900, margin: 0 }}>
          Printable Poker QR Table-Tent Packet
        </h1>
      </main>
    ),
  }
);

export default function PrintableTableTentPage() {
  return (
    <>
      <Head>
        <title>Printable Poker QR Table-Tent | Smarter.Poker</title>
        <meta
          name="description"
          content="Print-Ready Folded Poker Table-Tent And Multi-Table Sponsor Tent Packet With Web Pocket Clock QR Mode, 1.5-Second Text-Message QR Mode, And Co-Brand Subtitle."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
      </Head>
      <TableTentClient />
    </>
  );
}
