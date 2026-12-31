import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';

const PAGE_URL = 'https://smarter.poker/es/juegos-poker-caseros';
const PAGE_TITLE = 'Juegos De Poker Caseros Y Software Para Ligas | Smarter.Poker';
const PAGE_DESC =
  'Encuentra Y Organiza Juegos De Poker Caseros Gratis Con Reloj De Ciegas, Lista De Espera Y Club Commander Home Games ($29 Al Mes Despues De 3 Meses A $1 Al Mes).';

const ES_FAQS = [
  {
    q: 'Es Gratis Publicar Un Juego De Poker Casero En Smarter.Poker?',
    a: 'Si. Publicar Un Juego Casero En El Directorio Y Solicitar Asiento Es Gratis Para Anfitriones Y Jugadores. Smarter.Poker No Cobra Rake Ni Maneja Dinero.',
  },
  {
    q: 'Que Incluye Club Commander Para Ligas Y Juegos Caseros?',
    a: 'Club Commander ($29 Al Mes Despues De 3 Meses A $1 Al Mes; Gratis Para Jugadores) Agrega Reloj De Ciegas En Smart TV, Registro Por QR, Lista De Espera Automatica Y Tabla De Posiciones De Temporada.',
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
      '- Directorio De Juegos Caseros: https://smarter.poker/hub/home-games',
      '- Reloj De Ciegas Gratis: https://smarter.poker/tools/home-game-director',
      '- Calculadora De Fichas: https://smarter.poker/tools/home-game-kit',
      '- Club Commander Home Games ($29 Al Mes Despues De 3 Meses A $1 Al Mes): https://smarter.poker/club-commander/home-game-and-league-software',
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

export default function EsHomeGamesPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: ES_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Espanol', item: 'https://smarter.poker/es/herramientas-poker' },
        { '@type': 'ListItem', position: 3, name: 'Juegos De Poker Caseros', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=ESPANOL&statValue=HOME+GAMES`}
      />
      <Head>
        <link rel="alternate" hrefLang="es" href={PAGE_URL} />
        <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/jogos-poker-caseiros" />
        <link rel="alternate" hrefLang="en" href="https://smarter.poker/features/home-poker-games" />
        <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/features/home-poker-games" />
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Juegos De Poker Caseros RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Juegos De Poker Caseros JSON Feed - Smarter.Poker"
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
            Smarter.Poker En Espanol
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Juegos De Poker Caseros, Reloj De Ciegas Y Club Commander
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Organiza Tu Mesa Semanal O Liga De Poker Casera Con Herramientas Gratis En El Navegador: Reloj De Torneos,
            Calculadora De Fichas, Plantillas Imprimibles Y Software Club Commander Home Games ($29 Al Mes Despues De 3 Meses A $1 Al Mes).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/hub/home-games" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}>
              Explorar Juegos Caseros
            </Link>
            <Link href="/tools/home-game-director" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Reloj De Ciegas Gratis
            </Link>
            <Link href="/es/club-commander" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Club Commander En Espanol
            </Link>
          </div>
          <div data-testid="es-home-game-presets" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(148,184,224,0.18)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>Ajustes Rapidos:</span>
            <Link href="/tools/home-game-director?players=9&buyin=20&levelMins=15" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.35)', color: '#7dd3fc', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}>
              Torneo 9 Jugadores ($20, 15m)
            </Link>
            <Link href="/tools/home-game-kit?players=9" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}>
              Calculadora De Fichas (9 Jugadores)
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>Preguntas Frecuentes</h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {ES_FAQS.map((f) => (
              <div key={f.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{f.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        <NextStepSessionChain
          heading="Organiza Tu Partida Casera De Poker Gratis"
          steps={[
            { href: '/tools/home-game-director', label: 'Reloj De Ciegas En Vivo' },
            { href: '/tools/home-game-kit', label: 'Calculadora De Fichas' },
            { href: '/es/herramientas-poker', label: 'Herramientas De Poker Gratis' },
            { href: '/auth/signup?redirect=/es/juegos-poker-caseros&src=session-chain', label: 'Cuenta Gratis + 500 Diamantes' },
          ]}
        />
        <HomeGameSeoFooterKit
          canonicalPath="/es/juegos-poker-caseros"
          title={PAGE_TITLE}
          slug="es-home-games"
        />
      </main>
    </div>
  );
}
