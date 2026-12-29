import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/fr/parties-poker-maison';
const PAGE_TITLE = 'Parties De Poker Maison & Logiciel | Smarter.Poker';
const PAGE_DESC =
  'Organisez Vos Parties De Poker Maison Gratuitement Avec Chronometre De Blindes, Calculateur De Jetons, Repartition Cash Game Et Club Commander ($49/Mois Apres $1).';

const FR_FAQS = [
  {
    q: 'Est-Ce Gratuit D Utiliser Le Chronometre De Blindes Et Le Calculateur De Jetons?',
    a: 'Oui. Le Chronometre De Tournoi Sur Navigateur, Le Calculateur De Jetons Et Le Calculateur De Reglement Cash Game En EUR Et CAD Sont Gratuits Sur Smarter.Poker Sans Rake Ni Commission.',
  },
  {
    q: 'Que Comprend Club Commander Pour Les Ligues Et Parties Maison?',
    a: 'Club Commander ($49 Par Mois Apres $1 Le Premier Mois; Gratuit Pour Les Joueurs) Ajoute Les Horloges Smart TV, Les Inscriptions QR, Les Listes D Attente Et Les Classements De Saison.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  if (wantsMd && res) {
    const md = [
      `# ${PAGE_TITLE}`,
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '- Repertoire Des Parties Maison: https://smarter.poker/hub/home-games',
      '- Chronometre De Blindes Gratuit: https://smarter.poker/tools/home-game-director',
      '- Calculateur De Jetons: https://smarter.poker/tools/home-game-kit',
      '- Club Commander Home Games: https://smarter.poker/club-commander/home-game-and-league-software',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }
  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }
  return { props: {} };
}

export default function FrHomeGamesPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FR_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Accueil', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Parties De Poker Maison', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=FRANCAIS&statValue=HOME+GAMES`}
      />
      <Head>
        <link rel="alternate" hrefLang="fr" href={PAGE_URL} />
        <link rel="alternate" hrefLang="de" href="https://smarter.poker/de/poker-heimspiele" />
        <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/juegos-poker-caseros" />
        <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/jogos-poker-caseiros" />
        <link rel="alternate" hrefLang="en" href="https://smarter.poker/features/home-poker-games" />
        <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/features/home-poker-games" />
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Parties De Poker Maison RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Parties De Poker Maison JSON Feed - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      </Head>

      <UniversalHeader pageDepth={2} />

      <main style={{ maxWidth: 1020, margin: '0 auto', padding: '28px 18px 16px' }}>
        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Smarter.Poker En Francais (EUR / CAD)
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Parties De Poker Maison, Chronometre De Blindes Et Club Commander
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Organisez Votre Soiree Poker Entre Amis En France, Au Quebec, En Belgique Ou En Suisse Avec Nos Outils Gratuits:
            Chronometre Smart TV, Calculateur De Jetons, Tirage De Sieges Equitable Et Logiciel Club Commander ($49/Mois Apres $1).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/home-game-director?players=9&buyin=20&levelMins=20" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}>
              Chronometre De Blindes Gratuit
            </Link>
            <Link href="/tools/home-game-kit" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Calculateur De Jetons
            </Link>
            <Link href="/club-commander/home-game-and-league-software" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.35)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Club Commander Home Games
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 19, fontWeight: 800, color: '#f8fafc' }}>Questions Frequentes</h2>
          {FR_FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 12 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{f.q}</h3>
              <p style={{ margin: 0, fontSize: 14, color: '#cbd5e1', lineHeight: 1.6 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/fr/parties-poker-maison"
          title={PAGE_TITLE}
          slug="fr-home-games"
        />
      </main>
    </div>
  );
}
