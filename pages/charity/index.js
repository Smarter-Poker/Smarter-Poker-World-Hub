import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import * as pokerLeadEngine from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_URL = 'https://smarter.poker/charity';
const isSyntheticGrowthRow = (row) => {
  const meta = Array.isArray(row?.payout_structure) ? row.payout_structure.find((x) => x?.__clockMeta === true) : null;
  return Boolean(pokerLeadEngine.isSyntheticGrowthRecord(row) || (meta && pokerLeadEngine.isSyntheticGrowthRecord(meta)));
};
const CHARITY_DIRECTORY_FAQS = [
  {
    question: 'How Do Nonprofits List A Public Charity Poker Fundraiser On Smarter.Poker?',
    answer: 'Organizers Plan Their 3.5-Hour Blind Schedule And Table Sponsorships At /start/charity-poker, Which Provisions An Indexable /charity/Event-Slug Donor And Table-Sponsor Page At No Cost.',
  },
  {
    question: 'Where Can We Check Official State Charitable Gaming Agency Permit Rules Before Hosting?',
    answer: 'Every State Filter Links Directly To Our 50-State + DC Charity Poker Organizer Guide With Official State Agency URLs And Cash Split Vs Donated Prize-In-Kind Checklists.',
  },
];

const PAGE_DESC =
  'Browse Public Charity Poker Fundraisers, Nonprofit Casino Galas, And Free Bar Poker Leagues Across All 50 States With Official State Charitable Gaming Guides And Table Sponsorships.';

const CharityDirectoryClient = dynamic(
  () => import('../../src/components/growth/clients/CharityDirectoryClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '60vh', background: '#060d1a', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '1140px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '30px', fontWeight: 900, margin: 0 }}>
            Public Charity Poker Fundraisers And Free Bar Poker Leagues
          </h1>
        </div>
      </main>
    ),
  }
);

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  const lang = pokerLeadEngine.normalizeGrowthLang(query?.lang);
  const stateFilter =
    typeof query?.state === 'string' ? query.state.trim().toUpperCase().slice(0, 2) : '';

  let initialCharityEvents = [];
  let initialBarLeagues = [];

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (supabaseUrl && hasServerKey) {
    try {
      const adm = createClient(supabaseUrl);
      const [charityRes, barRes] = await Promise.all([
        adm
          .from('growth_charity_events')
          .select(
            'id, slug, table_code, organization_name, event_title, city, state, event_date, event_month, expected_players, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, duration_hours, prize_mode, rsvp_player_count, sponsor_pledge_count, is_public, created_at'
          )
          .eq('is_public', true)
          .order('event_date', { ascending: true, nullsFirst: false })
          .limit(60),
        adm
          .from('growth_live_clocks')
          .select(
            'table_code, vertical, event_title, cobrand_vendor_name, max_seats, game_mode, is_public_league, circuit_code, league_city, league_state, payout_structure, updated_at'
          )
          .eq('vertical', 'bar_leagues')
          .order('updated_at', { ascending: false })
          .limit(40),
      ]);

      initialCharityEvents = (
        !charityRes.error && Array.isArray(charityRes.data) ? charityRes.data : []
      ).filter((ev) => ev && !isSyntheticGrowthRow(ev));
      const rawBars = !barRes.error && Array.isArray(barRes.data) ? barRes.data : [];
      initialBarLeagues = rawBars
        .filter((row) => {
          if (!row || row.is_public_league === false || isSyntheticGrowthRow(row)) return false;
          const meta = Array.isArray(row.payout_structure)
            ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
            : null;
          if (meta && (meta.is_public_league === false || meta.isPublicLeague === false)) return false;
          return true;
        })
        .map((row) => {
          const meta = Array.isArray(row.payout_structure)
            ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
            : null;
          return {
            table_code: row.table_code,
            vertical: row.vertical,
            event_title: row.event_title,
            cobrand_vendor_name: row.cobrand_vendor_name,
            max_seats: row.max_seats,
            game_mode: row.game_mode,
            is_public_league: row.is_public_league !== false,
            league_city: row.league_city || meta?.league_city || meta?.leagueCity || null,
            league_state:
              String(row.league_state || meta?.league_state || meta?.leagueState || '')
                .trim()
                .toUpperCase() || null,
            updated_at: row.updated_at,
          };
        });
    } catch {
      /* graceful offline fallback */
    }
  }

  if (wantsMd && res) {
    const filteredEvents = stateFilter
      ? initialCharityEvents.filter((ev) => String(ev?.state || '').toUpperCase() === stateFilter)
      : initialCharityEvents;
    const md =
      typeof pokerLeadEngine.renderGrowthPageMarkdown === 'function'
        ? pokerLeadEngine.renderGrowthPageMarkdown({
            pageKey: 'charity_directory',
            lang,
            events: filteredEvents,
            stateFilter,
          })
        : `# Public Charity Poker Fundraisers & Bar Leagues | Smarter.Poker\n\nCanonical URL: ${CANONICAL_URL}\n\n${PAGE_DESC}\n`;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${CANONICAL_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  try {
      if (res) { setPublicSeoHtmlCache(res, { req }); res.setHeader('Vary', 'Accept'); }
  } catch { /* ignore in unit tests */ }
  return { props: { initialCharityEvents, initialBarLeagues, initialStateFilter: stateFilter } };
}

export default function CharityDirectoryPage({
  initialCharityEvents = [],
  initialBarLeagues = [],
  initialStateFilter = '',
}) {
  const jsonLd = useMemo(() => {
    const collectionNode = {
      '@type': 'CollectionPage',
      '@id': 'https://smarter.poker/charity#webpage',
      name: 'Public Charity Poker Fundraisers And Free Bar Poker Leagues',
      description: PAGE_DESC,
      url: CANONICAL_URL,
    };
    const itemElements = (Array.isArray(initialCharityEvents) ? initialCharityEvents : [])
      .filter((ev) => ev && ev.slug)
      .map((ev, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: ev.event_title || ev.organization_name || 'Charity Poker Gala',
        url: `https://smarter.poker/charity/${encodeURIComponent(ev.slug)}`,
      }));
    if (itemElements.length > 0) {
      collectionNode.mainEntity = {
        '@type': 'ItemList',
        itemListElement: itemElements,
      };
    }
    const faqNode = {
      '@type': 'FAQPage',
      '@id': 'https://smarter.poker/charity#faq',
      mainEntity: CHARITY_DIRECTORY_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.answer,
        },
      })),
    };
    return {
      '@context': 'https://schema.org',
      '@graph': [collectionNode, faqNode],
    };
  }, [initialCharityEvents]);

  return (
    <div style={{ background: '#060d1a', color: '#f8fafc', minHeight: '100vh' }}>
      <Head>
        <title>Charity Poker And Bar Leagues | Smarter.Poker</title>
        <meta
          key="description"
          name="description"
          content="Browse Public Charity Poker Fundraisers, Nonprofit Casino Galas, And Free Bar Poker Leagues Across All 50 States With Official State Charitable Gaming Guides And Table Sponsorships."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link key="canonical" rel="canonical" href={CANONICAL_URL} />
        <link rel="alternate" type="text/markdown" href={`${CANONICAL_URL}?format=md`} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <CharityDirectoryClient
        initialCharityEvents={initialCharityEvents}
        initialBarLeagues={initialBarLeagues}
        initialStateFilter={initialStateFilter}
      />
      <div style={{ maxWidth: '1140px', margin: '0 auto', padding: '0 16px 64px' }}>
        <NextStepSessionChain
          heading="Plan & Run Your Next Charity Poker Event"
          steps={[
            { href: '/tools/home-game-director', label: 'Live Tournament Blind Clock' },
            { href: '/club-commander/home-game-and-league-software', label: 'Club Commander League Software' },
            { href: '/hub/home-games', label: 'Browse Local Home Games' },
            { href: '/auth/signup?redirect=/charity&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />
        <FaqSection faqs={CHARITY_DIRECTORY_FAQS} />
      </div>
    </div>
  );
}
