import React from 'react';
import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey';
import { isPublicDirectoryClub, publicClubSummary } from '../../../src/lib/clubs/publicClubDirectory.mjs';
import Round2PublicPage from '../../../src/components/seo/Round2PublicPage';

export async function getServerSideProps({ params, res }) {
  const clubId = Number(params?.clubId);
  if (!Number.isFinite(clubId) || clubId <= 0) return { notFound: true };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:club-commander/clubs/[clubId]');
  if (!url || !key) {
    res.statusCode = 503;
    return { props: { club: null } };
  }
  try {
    const supabase = createClient(url, key);
    const { data, error } = await supabase
      .from('clubs')
      .select('club_id, name, description, member_count, is_public, is_private, status, lifecycle_status')
      .eq('club_id', clubId)
      .maybeSingle();
    if (error) throw error;
    if (!data || !isPublicDirectoryClub(data)) return { notFound: true };
    return { props: { club: publicClubSummary(data) } };
  } catch (_) {
    res.statusCode = 503;
    return { props: { club: null } };
  }
}

export default function PublicClubProfilePage({ club }) {
  if (!club) {
    return (
      <Round2PublicPage
        title="Public Poker Club"
        description="This Public Club Profile Is Temporarily Unavailable."
        canonical="/club-commander/clubs"
        heading="Public Poker Club"
        intro="This Public Club Profile Is Temporarily Unavailable."
        primaryHref="/club-commander/clubs"
        primaryLabel="Browse Public Clubs"
      />
    );
  }
  const canonical = club.href;
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: club.name,
        url: `https://smarter.poker${canonical}`,
        description: club.description || `${club.name} Is A Public Poker Club On Smarter.Poker.`,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
          { '@type': 'ListItem', position: 2, name: 'Public Clubs', item: 'https://smarter.poker/club-commander/clubs' },
          { '@type': 'ListItem', position: 3, name: club.name, item: `https://smarter.poker${canonical}` },
        ],
      },
    ],
  };
  return (
    <Round2PublicPage
      title={`${club.name} Poker Club`}
      description={`${club.name} Is A Public Poker Club On Smarter.Poker${club.memberCount ? ` With ${club.memberCount} Members` : ''}.`}
      canonical={canonical}
      heading={club.name}
      intro={club.description || `${club.name} Opted Into The Public Club Directory On Smarter.Poker.`}
      schema={schema}
      primaryHref="/hub/commander"
      primaryLabel="Add Your Club"
      secondaryHref="/club-commander/clubs"
      secondaryLabel="Browse Public Clubs"
    >
      {club.memberCount ? <p>{club.memberCount} Members On File.</p> : null}
    </Round2PublicPage>
  );
}
