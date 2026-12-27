import React from 'react';
import Link from 'next/link';
import FeatureLanderLayout from '../../src/components/features/FeatureLanderLayout';
import gaps from '../../src/content/seo/pageOneGaps/private-poker-clubs.mjs';
import comparison from '../../src/content/compare/tables/private-poker-clubs.mjs';
import facts from '../../src/content/product/facts/private-poker-clubs.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';

const CLUB_LIST_STYLE = {
  marginTop: 44,
  paddingTop: 32,
  borderTop: '1px solid #243c56',
};

const CLUB_CARD_STYLE = {
  display: 'block',
  padding: '14px 16px',
  marginBottom: 10,
  background: '#0a1a2b',
  border: '1px solid rgba(56, 189, 248, 0.28)',
  color: '#e2e8f0',
  textDecoration: 'none',
};

function clubOrganizationJsonLd(clubs) {
  return (Array.isArray(clubs) ? clubs : []).map((club) => ({
    '@type': 'Organization',
    '@id': `https://smarter.poker/features/private-poker-clubs?club=${encodeURIComponent(String(club.clubId))}`,
    name: club.name,
    url: `https://smarter.poker${club.href || `/features/private-poker-clubs?club=${encodeURIComponent(String(club.clubId))}`}`,
    ...(club.description ? { description: club.description } : {}),
  }));
}

function PublicClubDirectory({ publicClubs = [], clubsDegraded = false }) {
  return (
    <section style={CLUB_LIST_STYLE} aria-labelledby="public-poker-clubs-heading">
      <h2 id="public-poker-clubs-heading" style={{ fontSize: 26, fontWeight: 800, color: '#f2f7ff', margin: '0 0 16px' }}>
        Public Poker Clubs
      </h2>
      <p style={{ color: '#bdd0e2', lineHeight: 1.6, margin: '0 0 18px' }}>
        {clubsDegraded
          ? 'The Public Club Directory Is Temporarily Unavailable. No Club Is Invented While The Read Is Down.'
          : `Smarter.Poker Lists ${publicClubs.length} Public ${publicClubs.length === 1 ? 'Club' : 'Clubs'} That Opted Into This Directory.`}
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {publicClubs.map((club) => (
          <li key={club.clubId} id={`club-${club.clubId}`}>
            <Link href={club.href || `/features/private-poker-clubs?club=${encodeURIComponent(String(club.clubId))}`} style={CLUB_CARD_STYLE}>
              <strong style={{ color: '#f8fafc' }}>{club.name}</strong>
              {club.memberCount ? ` · ${club.memberCount} Members` : ''}
              {club.description ? <p style={{ margin: '8px 0 0', color: '#bdd0e2' }}>{club.description}</p> : null}
            </Link>
          </li>
        ))}
      </ul>
      <p style={{ marginTop: 18 }}>
        <Link
          href="/hub/commander"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 44,
            padding: '10px 18px',
            background: 'linear-gradient(180deg, #1f6feb 0%, #11449e 100%)',
            border: '1px solid #5bc0ff',
            color: '#ffffff',
            fontWeight: 800,
            textDecoration: 'none',
          }}
        >
          Add Your Club
        </Link>
        {' · '}
        Every Player Gets 500+ Free Diamonds When They Sign Up.
      </p>
    </section>
  );
}

function PrivatePokerClubsFeaturePage({ publicClubs = [], clubsDegraded = false }) {
  // Product claims come from the shared facts, checked against the gates.
  const { features } = facts;

  const howItWorks = [
    {
      step: '1',
      title: 'Create Your Club',
      description: 'Choose A Name, Then Set Up A Cash Game Or Tournament.',
    },
    {
      step: '2',
      title: 'Invite Players Or Join A Union',
      description: 'Share Your Club Link, Or Join A Union So Members Of Several Clubs Can Play Together.',
    },
    {
      step: '3',
      title: 'Open The Tables',
      description: 'Deal Your Own Mix Of Games. Players Can Use Text Or Voice Chat At The Table.',
    },
  ];

  const faqs = [
    {
      question: 'How Much Does It Cost To Create A Poker Club On Smarter.Poker?',
      answer: facts.answer,
    },
    {
      question: 'Can Multiple Poker Clubs Form A Union?',
      answer: 'Yes. Clubs In A Union Share Tables And Tournaments, And Each Club Keeps Its Own Cashier.',
    },
    {
      question: 'Do Club Members Need To Download An App To Play?',
      answer: 'No. Club Arena Runs In Safari, Chrome, Firefox And Edge On Phones And Computers.',
    },
  ];

  return (
    <FeatureLanderLayout
      title="Private Poker Clubs and Union Hosting"
      metaTitle="Private Poker Clubs and Union Hosting | Smarter.Poker"
      description="Host Private Poker Clubs And Unions With Cash Games, Tournaments, Agents, Rakeback Records And Table Voice Chat. Free To Create And Join."
      canonical="/features/private-poker-clubs"
      gaps={gaps}
      badgeText="Free To Create And Join"
      primaryCtaText="Launch Club Arena"
      primaryCtaHref="/hub/club-arena"
      secondaryCtaText="View Plain-Text Spec"
      secondaryCtaHref="/features/private-poker-clubs.md"
      markdownUrl="https://smarter.poker/features/private-poker-clubs.md"
      features={features}
      comparison={comparison}
      howItWorks={howItWorks}
      faqs={faqs}
      jsonLd={clubOrganizationJsonLd(publicClubs)}
      afterContent={<PublicClubDirectory publicClubs={publicClubs} clubsDegraded={clubsDegraded} />}
    />
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderPrivatePokerClubsMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPrivatePokerClubsMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  const { fetchPublicDirectoryClubs } = await import('../../src/lib/clubs/fetchPublicDirectoryClubs.mjs');
  const directory = await fetchPublicDirectoryClubs('page:features/private-poker-clubs');
  // FeatureLanderLayout states this read (venueStatsContext).
  return {
    props: {
      venueStats: await getVenueStatsProps(),
      publicClubs: directory.clubs,
      clubsDegraded: directory.degraded,
    },
  };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PrivatePokerClubsFeaturePage);
