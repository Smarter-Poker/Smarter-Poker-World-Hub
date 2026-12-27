import Link from 'next/link';
import Round3PublicShell from '../../../src/components/seo/Round3PublicShell';
import { fetchPublicClubProfileBySlug } from '../../../src/lib/clubs/fetchPublicClubProfiles.mjs';
import { publicClubJsonLd, PUBLIC_CLUB_INDEX_PATH } from '../../../src/lib/clubs/publicClubProfile.mjs';
import { SIGNUP_DIAMONDS_SENTENCE } from '../../../src/lib/seo/round3Copy.mjs';

export async function getServerSideProps({ params, res }) {
  const slug = String(params?.slug || '').trim().toLowerCase();
  if (!slug) return { notFound: true };
  const result = await fetchPublicClubProfileBySlug(slug, 'page:hub/poker-clubs/slug');
  if (result.degraded) {
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    res.setHeader('Cache-Control', 'no-store');
    return { props: { club: null, degraded: true } };
  }
  if (!result.club) return { notFound: true };
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
  return { props: { club: result.club, degraded: false } };
}

export default function PublicPokerClubProfile({ club, degraded }) {
  if (degraded || !club) {
    return (
      <Round3PublicShell
        title="Public Poker Club"
        description="The Public Club Directory Is Temporarily Unavailable."
        canonical={`https://smarter.poker${PUBLIC_CLUB_INDEX_PATH}`}
      >
        <h1 className="r3-h1">Public Poker Club</h1>
        <p className="r3-lead">The Public Club Directory Is Temporarily Unavailable. Please Check Back Shortly.</p>
      </Round3PublicShell>
    );
  }

  const canonical = `https://smarter.poker${club.href}`;
  const title = `${club.name} Poker Club`;
  const description = club.description
    || `${club.name} Is A Public Poker Club On Smarter.Poker. Sign Up To Request A Seat.`;
  const faqs = [
    {
      q: `How Do I Join ${club.name}?`,
      a: `Sign Up For A Free Smarter.Poker Account, Then Open The Club In Club Arena. ${SIGNUP_DIAMONDS_SENTENCE}`,
    },
    {
      q: `Is ${club.name} A Public Club?`,
      a: 'Yes. This Page Lists Only Clubs That Opted Into The Public Directory.',
    },
  ];

  return (
    <Round3PublicShell
      title={title}
      description={description}
      canonical={canonical}
      ogImage={club.logoUrl || `https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(club.name)}&subtitle=${encodeURIComponent('Public Poker Club')}`}
      breadcrumbs={[
        { name: 'Home', href: '/' },
        { name: 'Public Poker Clubs', href: PUBLIC_CLUB_INDEX_PATH },
        { name: club.name, href: club.href },
      ]}
      jsonLd={[
        publicClubJsonLd(club, canonical),
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker/' },
            { '@type': 'ListItem', position: 2, name: 'Public Poker Clubs', item: `https://smarter.poker${PUBLIC_CLUB_INDEX_PATH}` },
            { '@type': 'ListItem', position: 3, name: club.name, item: canonical },
          ],
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqs.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a },
          })),
        },
      ].filter(Boolean)}
    >
      <h1 className="r3-h1">{club.name}</h1>
      {club.tagline ? <p className="r3-lead">{club.tagline}</p> : null}
      {club.description && club.description !== club.tagline ? <p className="r3-muted">{club.description}</p> : null}
      <p className="r3-muted">
        {club.memberCount ? `${club.memberCount} Members. ` : ''}
        {club.tableCount ? `${club.tableCount} Tables. ` : ''}
        {club.games.length ? `Games On File: ${club.games.join(', ')}.` : 'Open The Club In Club Arena For Current Tables.'}
      </p>
      <p style={{ marginTop: 24 }}>
        <a className="r3-cta" href={`/auth/signup?redirect=${encodeURIComponent(club.joinHref)}&src=public-club`}>
          Sign Up To Join This Club
        </a>
      </p>
      <p className="r3-muted">{SIGNUP_DIAMONDS_SENTENCE}</p>
      <section style={{ marginTop: 32 }}>
        <h2 className="r3-h1" style={{ fontSize: 24 }}>Frequently Asked Questions</h2>
        {faqs.map((item) => (
          <article className="r3-card" key={item.q}>
            <h3>{item.q}</h3>
            <p className="r3-muted">{item.a}</p>
          </article>
        ))}
      </section>
      <p style={{ marginTop: 24 }}>
        <Link href={PUBLIC_CLUB_INDEX_PATH}>All Public Poker Clubs</Link>
      </p>
    </Round3PublicShell>
  );
}
