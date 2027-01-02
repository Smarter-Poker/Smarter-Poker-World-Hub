import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { normalizeGrowthLang } from '../../src/lib/growth/pokerLeadEngine.mjs';
import { isHeadlineListingCode } from '../../src/lib/growth/publicCharityListings.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;
const PAGE_DESC =
  '16:9 4K Smart TV And Chromecast Live Poker Tournament Blind Clock, Bomb-Pot Cash Timer, Table Assignments, And Rotating Sponsor Display On Smarter.Poker.';

const TvSpectatorClient = dynamic(
  () => import('../../src/components/growth/clients/TvSpectatorClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '32px 24px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 900, margin: 0 }}>
          Live Poker Tournament &amp; Seat Display
        </h1>
      </main>
    ),
  }
);

export async function getServerSideProps({ params, query }) {
  const rawCode = typeof params?.code === 'string' ? params.code.trim().toUpperCase() : 'HG-LIVE01';
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'HG-LIVE01';
  const initialLang = normalizeGrowthLang(query?.lang);
  const initialObsMode = typeof query?.obs === 'string' ? query.obs.trim().toLowerCase() : '';
  let initialEventTitle = 'Live Poker Tournament & Seat Display';
  let initialVertical = 'home_games';

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (supabaseUrl && hasServerKey && CODE_RE.test(rawCode)) {
    try {
      const adm = createClient(supabaseUrl);
      if (await isHeadlineListingCode(adm, rawCode)) return { notFound: true };
      const { data: clockRows, error: clockErr } = await adm
        .from('growth_live_clocks')
        .select('event_title, vertical, cobrand_vendor_name')
        .eq('table_code', initialCode)
        .limit(1);

      const clockRow = !clockErr && Array.isArray(clockRows) ? clockRows[0] : null;
      if (clockRow) {
        if (clockRow.event_title) initialEventTitle = String(clockRow.event_title);
        if (clockRow.vertical) initialVertical = String(clockRow.vertical);
      }
    } catch {
      /* graceful offline fallback */
    }
  }

  return {
    props: {
      initialCode,
      initialLang,
      initialObsMode,
      initialEventTitle,
      initialVertical,
    },
  };
}

export default function BigScreenTvSpectatorPage(props) {
  const initialCode = props?.initialCode || 'HG-LIVE01';
  const initialEventTitle = props?.initialEventTitle || 'Live Poker Tournament & Seat Display';
  const ogTitle = `${initialEventTitle} (${initialCode}) - Live 4K TV Blind Clock | Smarter.Poker`;
  const ogImage = `https://smarter.poker/api/og/table-invite?code=${encodeURIComponent(initialCode)}&title=${encodeURIComponent(initialEventTitle)}`;

  return (
    <>
      <Head>
        <title>Live Poker TV Blind Clock | Smarter.Poker</title>
        <meta name="description" content={PAGE_DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={PAGE_DESC} />
        <meta property="og:image" content={ogImage} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={PAGE_DESC} />
        <meta name="twitter:image" content={ogImage} />
      </Head>
      <TvSpectatorClient {...props} />
    </>
  );
}
