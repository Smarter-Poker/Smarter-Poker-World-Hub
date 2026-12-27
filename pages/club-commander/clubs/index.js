import React from 'react';
import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import { isPublicDirectoryClub, publicClubSummary } from '../../../src/lib/clubs/publicClubDirectory.mjs';
import Round2PublicPage from '../../../src/components/seo/Round2PublicPage';

export async function getServerSideProps({ res }) {
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:club-commander/clubs');
  if (!url || !key) return { props: { clubs: [], degraded: true } };
  try {
    const supabase = createClient(url, key);
    const { data, error } = await supabase
      .from('clubs')
      .select('club_id, name, description, member_count, is_public, is_private, status, lifecycle_status')
      .eq('is_public', true)
      .order('member_count', { ascending: false })
      .limit(100);
    if (error) throw error;
    const clubs = (data || []).filter(isPublicDirectoryClub).map(publicClubSummary);
    return { props: { clubs, degraded: false } };
  } catch (_) {
    res.statusCode = 503;
    return { props: { clubs: [], degraded: true } };
  }
}

export default function PublicClubDirectoryPage({ clubs = [], degraded = false }) {
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: 'Public Poker Clubs',
        url: 'https://smarter.poker/club-commander/clubs',
      },
      {
        '@type': 'ItemList',
        numberOfItems: clubs.length,
        itemListElement: clubs.map((club, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: club.name,
          url: `https://smarter.poker${club.href}`,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
          { '@type': 'ListItem', position: 2, name: 'Public Clubs', item: 'https://smarter.poker/club-commander/clubs' },
        ],
      },
    ],
  };
  return (
    <Round2PublicPage
      title="Public Poker Clubs"
      description="Browse Poker Clubs That Opted Into The Public Smarter.Poker Directory. Each Profile Uses The Club Name And Member Count On File."
      canonical="/club-commander/clubs"
      heading="Public Poker Clubs"
      intro={degraded
        ? 'The Public Club Directory Is Temporarily Unavailable. No Club Is Invented While The Read Is Down.'
        : `Smarter.Poker Lists ${clubs.length} Public ${clubs.length === 1 ? 'Club' : 'Clubs'} That Opted Into This Directory.`}
      schema={schema}
      primaryHref="/hub/commander"
      primaryLabel="Add Your Club"
      secondaryHref="/club-commander/pricing-faq"
      secondaryLabel="Read Pricing FAQ"
    >
      <ul>
        {clubs.map((club) => (
          <li key={club.clubId} style={{ marginBottom: 12 }}>
            <Link href={club.href}>{club.name}</Link>
            {club.memberCount ? ` · ${club.memberCount} Members` : ''}
            {club.description ? <p>{club.description}</p> : null}
          </li>
        ))}
      </ul>
    </Round2PublicPage>
  );
}
