import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const LocalPokerNightsEmbedClient = dynamic(
  () => import('../../src/components/growth/LocalPokerNightsEmbedClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#060d1a', color: '#f8fafc', padding: '16px' }}>
        <h1 style={{ fontSize: '18px', fontWeight: 900, margin: 0 }}>
          Local Charity Galas &amp; Pub Poker Nights
        </h1>
      </main>
    ),
  }
);

function normalizeVerticalFilter(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'charities' || clean === 'charity') return 'charities';
  if (clean === 'bar_leagues' || clean === 'bar') return 'bar_leagues';
  return 'all';
}

function isSyntheticEventToken(raw) {
  const s = String(raw || '').trim();
  return /^(?:[A-Z]{2,4}-)?E2E/i.test(s) || /(?:^|[-_\s])e2e(?:[-_\s0-9]|$)/i.test(s);
}

function mapPublicLeagueEvent(row) {
  if (!row || !row.table_code || row.is_public_league === false) return null;
  if (isSyntheticEventToken(row.table_code) || isSyntheticEventToken(row.event_title)) return null;
  const meta = Array.isArray(row.payout_structure)
    ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true) || {}
    : {};
  if (meta.is_public_league === false || meta.isPublicLeague === false) return null;
  const optedIn =
    row.is_public_league === true ||
    meta.is_public_league === true ||
    row.vertical === 'bar_leagues';
  if (!optedIn) return null;
  const city = String(row.league_city || meta.league_city || meta.leagueCity || '').trim() || null;
  const state =
    String(row.league_state || meta.league_state || meta.leagueState || '')
      .trim()
      .toUpperCase()
      .slice(0, 2) || null;
  return {
    id: `league-${row.table_code}`,
    kind: 'bar_leagues',
    title: String(row.event_title || 'Free Pub Poker League Night'),
    organizer: row.cobrand_vendor_name ? String(row.cobrand_vendor_name) : 'No-Cost Season League',
    city,
    state,
    eventDate: row.championship_date || meta.championship_date || null,
    href: `/league/${encodeURIComponent(String(row.table_code).trim().toUpperCase())}`,
    codeOrSlug: String(row.table_code).trim().toUpperCase(),
  };
}

export async function getServerSideProps({ res, query }) {
  if (res) {
    setPublicSeoHtmlCache(res, { sMaxAge: 300, staleWhileRevalidate: 3600 });
    res.setHeader('X-Robots-Tag', 'noindex, follow');
  }
  const initialState =
    typeof query?.state === 'string' ? query.state.trim().toUpperCase().slice(0, 2) : '';
  const initialVertical = normalizeVerticalFilter(query?.vertical);
  let initialEvents = [];

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (supabaseUrl && hasServerKey) {
    try {
      const adm = createClient(supabaseUrl);
      const [charityRes, leagueRes] = await Promise.all([
        adm
          .from('growth_charity_events')
          .select('slug, organization_name, event_title, city, state, event_date, is_public')
          .eq('is_public', true)
          .order('event_date', { ascending: true, nullsFirst: false })
          .limit(40),
        adm
          .from('growth_live_clocks')
          .select(
            'table_code, vertical, event_title, cobrand_vendor_name, is_public_league, league_city, league_state, championship_date, payout_structure, updated_at'
          )
          .order('updated_at', { ascending: false })
          .limit(50),
      ]);

      const charities = (!charityRes.error && Array.isArray(charityRes.data) ? charityRes.data : [])
        .filter((ev) => ev && ev.slug && ev.is_public !== false && !isSyntheticEventToken(ev.slug) && !isSyntheticEventToken(ev.event_title))
        .map((ev) => ({
          id: `charity-${ev.slug}`,
          kind: 'charities',
          title: String(ev.event_title || 'Charity Poker Gala'),
          organizer: String(ev.organization_name || 'Verified Nonprofit'),
          city: ev.city ? String(ev.city).trim() : null,
          state: ev.state ? String(ev.state).trim().toUpperCase().slice(0, 2) : null,
          eventDate: ev.event_date ? String(ev.event_date).slice(0, 10) : null,
          href: `/charity/${encodeURIComponent(ev.slug)}`,
          codeOrSlug: String(ev.slug),
        }));

      const leagues = (!leagueRes.error && Array.isArray(leagueRes.data) ? leagueRes.data : [])
        .map(mapPublicLeagueEvent)
        .filter(Boolean);

      initialEvents = [...charities, ...leagues];
    } catch {
      /* graceful offline fallback */
    }
  }

  return {
    props: {
      initialEvents,
      initialState,
      initialVertical,
    },
  };
}

export default function LocalPokerNightsEmbedPage({
  initialEvents = [],
  initialState = '',
  initialVertical = 'all',
}) {
  return (
    <>
      <Head>
        <title>Local Charity Galas &amp; Pub Poker | Smarter.Poker</title>
        <meta
          name="description"
          content="Zero-Cookie Embeddable Local Charity Poker Galas And Free Bar Poker Leagues Calendar Widget Powered By Smarter.Poker."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/charity" />
      </Head>
      <LocalPokerNightsEmbedClient
        initialEvents={initialEvents}
        initialState={initialState}
        initialVertical={initialVertical}
      />
    </>
  );
}
