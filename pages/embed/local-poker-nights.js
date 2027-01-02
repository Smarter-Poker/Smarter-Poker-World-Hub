import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { onlyShownCharityListings } from '../../src/lib/growth/publicCharityListings.mjs';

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

const CANONICAL_URL = 'https://smarter.poker/charity';
const SYNTHETIC_PROBE_RE =
  /(?:^|[-_\s:])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9])/i;

function isSyntheticProbeToken(raw) {
  if (!raw) return false;
  const s = String(raw).trim();
  if (!s) return false;
  return SYNTHETIC_PROBE_RE.test(s) || /audit\.smarter\.poker/i.test(s);
}

function isSyntheticGrowthRow(row, meta = null) {
  if (!row || typeof row !== 'object') return false;
  if (row.isSyntheticProbe === true || row.is_synthetic_probe === true) return true;
  if (
    row.payout_structure &&
    !Array.isArray(row.payout_structure) &&
    row.payout_structure.__clockMeta?.isSyntheticProbe
  ) {
    return true;
  }
  if (meta && (meta.isSyntheticProbe === true || meta.is_synthetic_probe === true)) return true;
  return [
    row.slug,
    row.table_code,
    row.league_code,
    row.organization_name,
    row.event_title,
    row.cobrand_vendor_name,
    row.circuit_code,
    meta?.circuit_code,
  ].some(isSyntheticProbeToken);
}

function mapPublicLeagueEvent(row) {
  if (!row || !row.table_code || row.is_public_league === false) return null;
  const meta = Array.isArray(row.payout_structure)
    ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true) || {}
    : {};
  if (isSyntheticGrowthRow(row, meta)) return null;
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

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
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
        onlyShownCharityListings(
          adm
            .from('growth_charity_events')
            .select('slug, table_code, organization_name, event_title, cobrand_vendor_name, city, state, event_date, is_public')
        )
          .order('event_date', { ascending: true, nullsFirst: false })
          .limit(40),
        adm
          .from('growth_live_clocks')
          .select(
            'table_code, vertical, event_title, cobrand_vendor_name, is_public_league, circuit_code, league_city, league_state, championship_date, payout_structure, updated_at'
          )
          .order('updated_at', { ascending: false })
          .limit(50),
      ]);

      const charities = (!charityRes.error && Array.isArray(charityRes.data) ? charityRes.data : [])
        .filter((ev) => ev && ev.slug && ev.is_public !== false && !isSyntheticGrowthRow(ev))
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

  if (wantsMd && res) {
    const filtered = initialEvents.filter((ev) => {
      if (initialState && ev.state !== initialState) return false;
      if (initialVertical !== 'all' && ev.kind !== initialVertical) return false;
      return true;
    });
    const rows = filtered.map(
      (ev) =>
        `| ${ev.title} | ${ev.organizer} | ${[ev.city, ev.state].filter(Boolean).join(', ') || 'US'} | ${ev.eventDate || 'Weekly'} | https://smarter.poker${ev.href} |`
    );
    const md = [
      `# Local Charity Poker Galas & Pub Poker Nights${initialState ? ` (${initialState})` : ''} | Smarter.Poker`,
      '',
      `Canonical URL: ${CANONICAL_URL}`,
      '',
      'Zero-Cookie Embeddable Local Charity Poker Galas And Free Bar Poker Leagues Calendar Widget Powered By Smarter.Poker.',
      '',
      '| Event | Organizer | Location | Date | Link |',
      '| --- | --- | --- | --- | --- |',
      ...(rows.length
        ? rows
        : ['| Public Charity & Bar Leagues Directory | Smarter.Poker | United States | Open | https://smarter.poker/charity |']),
      '',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${CANONICAL_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    setPublicSeoHtmlCache(res, { sMaxAge: 300, staleWhileRevalidate: 3600 });
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Vary', 'Accept');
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
