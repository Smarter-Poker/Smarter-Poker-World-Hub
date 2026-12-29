import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';

const AdminGrowthLeadsClient = dynamic(
  () => import('../../src/components/growth/clients/AdminGrowthLeadsClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#070b14', color: '#f8fafc', padding: '32px 20px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 900, margin: 0 }}>
          Multi-Vertical Social Intent &amp; Inbound Growth CRM
        </h1>
      </main>
    ),
  }
);

export default function AdminGrowthLeadsConsole() {
  return (
    <>
      <Head>
        <title>Growth Leads CRM - Smarter.Poker Admin</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <AdminGrowthLeadsClient />
    </>
  );
}
