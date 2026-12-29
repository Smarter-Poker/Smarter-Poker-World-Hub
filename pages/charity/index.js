import React, { useMemo } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import FaqSection from '../../src/components/seo/FaqSection';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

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

export async function getServerSideProps({ res }) {
  try {
    if (res) setPublicSeoHtmlCache(res);
  } catch {
    /* ignore in unit tests */
  }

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
            'table_code, vertical, event_title, cobrand_vendor_name, max_seats, game_mode, updated_at'
          )
          .eq('vertical', 'bar_leagues')
          .order('updated_at', { ascending: false })
          .limit(40),
      ]);

      return {
        props: {
          initialCharityEvents:
            !charityRes.error && Array.isArray(charityRes.data) ? charityRes.data : [],
          initialBarLeagues:
            !barRes.error && Array.isArray(barRes.data) ? barRes.data : [],
        },
      };
    } catch {
      /* graceful offline fallback */
    }
  }

  return {
    props: {
      initialCharityEvents: [],
      initialBarLeagues: [],
    },
  };
}

export default function CharityDirectoryPage({
  initialCharityEvents = [],
  initialBarLeagues = [],
}) {
  const jsonLd = useMemo(() => {
    const collectionNode = {
      '@type': 'CollectionPage',
      '@id': 'https://smarter.poker/charity#webpage',
      name: 'Public Charity Poker Fundraisers And Free Bar Poker Leagues',
      description: PAGE_DESC,
      url: 'https://smarter.poker/charity',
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
          name="description"
          content="Browse Public Charity Poker Fundraisers, Nonprofit Casino Galas, And Free Bar Poker Leagues Across All 50 States With Official State Charitable Gaming Guides And Table Sponsorships."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/charity" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>
      <CharityDirectoryClient
        initialCharityEvents={initialCharityEvents}
        initialBarLeagues={initialBarLeagues}
      />
      <div style={{ maxWidth: '1140px', margin: '0 auto', padding: '0 16px 64px' }}>
        <FaqSection faqs={CHARITY_DIRECTORY_FAQS} />
      </div>
    </div>
  );
}
