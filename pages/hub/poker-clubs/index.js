import Link from 'next/link';
import Round3PublicShell from '../../../src/components/seo/Round3PublicShell';
import { fetchPublicClubProfiles } from '../../../src/lib/clubs/fetchPublicClubProfiles.mjs';
import { PUBLIC_CLUB_INDEX_PATH } from '../../../src/lib/clubs/publicClubProfile.mjs';
import { SIGNUP_DIAMONDS_SENTENCE } from '../../../src/lib/seo/round3Copy.mjs';

export async function getServerSideProps({ res }) {
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
  const directory = await fetchPublicClubProfiles('page:hub/poker-clubs');
  if (directory.degraded) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    res.setHeader('Cache-Control', 'no-store');
  }
  return { props: { clubs: directory.clubs, degraded: directory.degraded } };
}

export default function PublicPokerClubsIndex({ clubs = [], degraded = false }) {
  const title = 'Public Poker Clubs';
  const description = 'Public Poker Clubs That Opted Into The Smarter.Poker Directory. Open A Club Profile, Then Sign Up To Join.';
  const canonical = `https://smarter.poker${PUBLIC_CLUB_INDEX_PATH}`;
  return (
    <Round3PublicShell
      title={title}
      description={description}
      canonical={canonical}
      ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(title)}&subtitle=${encodeURIComponent('Opted In Clubs')}`}
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Private Poker Clubs', href: '/features/private-poker-clubs' },
        { name: title, href: PUBLIC_CLUB_INDEX_PATH },
      ]}
      jsonLd={[{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        url: canonical,
        description,
      }]}
    >
      <h1 className="r3-h1">{title}</h1>
      <p className="r3-lead">
        {degraded
          ? 'The Public Club Directory Is Temporarily Unavailable. No Club Is Invented While The Read Is Down.'
          : `Smarter.Poker Lists ${clubs.length} Public ${clubs.length === 1 ? 'Club' : 'Clubs'} That Opted Into This Directory.`}
      </p>
      {clubs.map((club) => (
        <article className="r3-card" key={club.clubId}>
          <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>
            <Link href={club.href}>{club.name}</Link>
          </h2>
          {club.memberCount ? <p className="r3-muted">{club.memberCount} Members</p> : null}
          {club.description ? <p className="r3-muted">{club.description}</p> : null}
        </article>
      ))}
      <p style={{ marginTop: 24 }}>
        <a className="r3-cta" href={`/auth/signup?redirect=${encodeURIComponent(PUBLIC_CLUB_INDEX_PATH)}&src=public-clubs`}>
          Sign Up To Join A Club
        </a>
      </p>
      <p className="r3-muted">{SIGNUP_DIAMONDS_SENTENCE}</p>
    </Round3PublicShell>
  );
}
