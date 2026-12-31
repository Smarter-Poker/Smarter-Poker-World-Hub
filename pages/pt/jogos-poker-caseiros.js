import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';

const PAGE_URL = 'https://smarter.poker/pt/jogos-poker-caseiros';
const PAGE_TITLE = 'Jogos De Poker Caseiros E Software Para Ligas | Smarter.Poker';
const PAGE_DESC =
  'Organize Jogos De Poker Caseiros Gratis Com Relogio De Blinds, Lista De Espera E Club Commander Home Games ($29 Por Mes Apos 3 Meses A $1 Por Mes).';

const PT_FAQS = [
  {
    q: 'E Gratis Divulgar Um Jogo De Poker Caseiro Na Smarter.Poker?',
    a: 'Sim. Divulgar Seu Jogo Caseiro No Diretorio E Pedir Assento E Gratis Para Anfitrioes E Jogadores. A Smarter.Poker Nao Cobra Rake Nem Movimenta Dinheiro.',
  },
  {
    q: 'O Que O Club Commander Oferece Para Ligas E Jogos Caseiros?',
    a: 'O Club Commander ($29 Por Mes Apos 3 Meses A $1 Por Mes; Gratis Para Jogadores) Oferece Relogio De Blinds Na Smart TV, Check-In Por QR Code, Lista De Espera Automatica E Ranking De Temporada.',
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
      '- Diretorio De Jogos Caseiros: https://smarter.poker/hub/home-games',
      '- Relogio De Blinds Gratis: https://smarter.poker/tools/home-game-director',
      '- Calculadora De Fichas: https://smarter.poker/tools/home-game-kit',
      '- Club Commander Home Games ($29 Por Mes Apos 3 Meses A $1 Por Mes): https://smarter.poker/club-commander/home-game-and-league-software',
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

export default function PtHomeGamesPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: PT_FAQS.map((f) => ({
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
        { '@type': 'ListItem', position: 2, name: 'Portugues', item: 'https://smarter.poker/pt/ferramentas-poker' },
        { '@type': 'ListItem', position: 3, name: 'Jogos De Poker Caseiros', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=PORTUGUES&statValue=HOME+GAMES`}
      />
      <Head>
        <link rel="alternate" hrefLang="pt" href={PAGE_URL} />
        <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/juegos-poker-caseros" />
        <link rel="alternate" hrefLang="en" href="https://smarter.poker/features/home-poker-games" />
        <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/features/home-poker-games" />
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Jogos De Poker Caseiros RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Jogos De Poker Caseiros JSON Feed - Smarter.Poker"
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
            Smarter.Poker Em Portugues
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Jogos De Poker Caseiros, Relogio De Blinds E Club Commander
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Organize Sua Mesa Semanal Ou Liga De Poker Caseiro Com Ferramentas Gratis No Navegador: Relogio De Torneios,
            Calculadora De Fichas, Modelos Imprimiveis E Software Club Commander Home Games ($29 Por Mes Apos 3 Meses A $1 Por Mes).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/hub/home-games" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}>
              Explorar Jogos Caseiros
            </Link>
            <Link href="/tools/home-game-director" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Relogio De Blinds Gratis
            </Link>
            <Link href="/pt/club-commander" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Club Commander Em Portugues
            </Link>
          </div>
          <div data-testid="pt-home-game-presets" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(148,184,224,0.18)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>Predefinicoes Rapidas:</span>
            <Link href="/tools/home-game-director?players=9&buyin=20&levelMins=15" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.35)', color: '#7dd3fc', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}>
              Torneio 9 Jogadores ($20, 15m)
            </Link>
            <Link href="/tools/home-game-kit?players=9" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}>
              Calculadora De Fichas (9 Jogadores)
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>Perguntas Frequentes</h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {PT_FAQS.map((f) => (
              <div key={f.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{f.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        <NextStepSessionChain
          heading="Organize Seu Jogo Caseiro De Poker Gratis"
          steps={[
            { href: '/tools/home-game-director', label: 'Relogio De Blinds Ao Vivo' },
            { href: '/tools/home-game-kit', label: 'Calculadora De Fichas' },
            { href: '/pt/ferramentas-poker', label: 'Ferramentas De Poker Gratis' },
            { href: '/auth/signup?redirect=/pt/jogos-poker-caseiros&src=session-chain', label: 'Conta Gratis + 500 Diamantes' },
          ]}
        />
        <HomeGameSeoFooterKit
          canonicalPath="/pt/jogos-poker-caseiros"
          title={PAGE_TITLE}
          slug="pt-home-games"
        />
      </main>
    </div>
  );
}
