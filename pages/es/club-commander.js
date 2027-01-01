import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';

const PAGE_URL = 'https://smarter.poker/es/club-commander';
const PAGE_TITLE = 'Club Commander Software Para Salas De Poker';
const PAGE_DESC =
  'Software En La Nube Para Salas De Poker, Casinos Y Clubes. Listas De Espera En Vivo, Relojes De Torneos, Pantallas TV Y Widgets Gratis Sin Servidores Propietarios.';

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Club Commander: Software En La Nube Para Salas De Poker',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Funciones Principales',
      '- Listas De Espera En Vivo Desde El Movil Y Tablets De Piso',
      '- Relojes De Torneos Sincronizados Para Smart TVs',
      '- Comps Por Hora, Manos Altas Y Jackpots Progresivos',
      '- Widgets Gratis Para Insertar En El Sitio Web De Tu Sala',
      '',
      '## Empezar Gratis',
      '- Reclama Tu Sala Gratis: https://smarter.poker/hub/poker-near-me/claim-venue',
      '- Ver Version En Ingles: https://smarter.poker/club-commander',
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

export default function ClubCommanderEsPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander By Smarter.Poker',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      inLanguage: 'es',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/es/club-commander"
        ogImage="https://smarter.poker/api/og/club-commander?title=Software+Para+Salas+De+Poker&category=Club+Commander+Espanol"
        jsonLd={jsonLd}
      />
      <Head>
        <link rel="alternate" hrefLang="en" href="https://smarter.poker/club-commander" />
        <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/club-commander" />
        <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/club-commander" />
        <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/club-commander" />
      </Head>
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', marginBottom: 6 }}>
            Sistema Operativo En La Nube Para Salas De Poker
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 12px' }}>
            Club Commander: Software Para Salas De Poker Y Clubes
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {PAGE_DESC}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link
              href="/hub/poker-near-me/claim-venue"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#04101d',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Reclamar Mi Sala Gratis
            </Link>
            <Link
              href="/club-commander"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              View English Hub
            </Link>
          </div>
        </header>

        <CommanderDemoCallout lang="es" />

        <AiQuickAnswerBox
          label="Respuesta Rapida: Club Commander En Espanol (2027)"
          summary="Club Commander Es El Sistema En La Nube De Smarter.Poker Para Salas De Poker Y Casinos Con Listas De Espera En Vivo, Relojes De Torneos En Smart TV, Comps Por Hora Y Widgets Sin Hardware Propietario."
          links={[
            { href: '/hub/poker-near-me/claim-venue', label: 'Reclamar Mi Sala' },
            { href: '/club-commander/demo', label: 'Ver Demo Club Commander' },
            { href: '/es/juegos-poker-caseros', label: 'Juegos De Poker Caseros En Espanol' },
            { href: '/club-commander', label: 'English Hub' },
          ]}
        />

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Todo Lo Que Tu Sala Necesita Sin Hardware Propietario
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, color: '#cbd5e1', fontSize: 14.5 }}>
            <li>Listas De Espera En Vivo Con Alertas Automaticas De Asiento Disponible.</li>
            <li>Relojes De Torneos En Alta Definicion Para Cualquier Smart TV Con Navegador.</li>
            <li>Control De Comps Por Hora, Manos Altas Y Promociones De Jackpot.</li>
            <li>Widgets Gratis Para Mostrar Mesas Y Torneos En El Sitio Web De Tu Club.</li>
          </ul>
        </section>

        <div style={{ marginTop: 24 }}>
          <SmarterConversionCta
            compact
            eyebrow="Club Commander Para Salas De Poker"
            title="Activa Listas De Espera En Vivo Y Relojes De Torneos En Tu Sala"
            description="Reclama Tu Sala En Smarter.Poker O Agenda Una Demo De Club Commander Para Digitalizar Mesas, Torneos Y Comps Sin Servidores Propietarios."
            primaryLabel="Reclamar Mi Sala"
            primaryHref="/hub/poker-near-me/claim-venue"
            secondaryLabel="Ver Demo Club Commander"
            secondaryHref="/club-commander/demo"
          />
        </div>

        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context="es-club-commander"
            redirectPath="/es/club-commander"
          />
        </div>

        <SmarterExitIntentOffer
          context="es-club-commander"
          redirectPath="/hub/poker-near-me/claim-venue"
          headline="Antes De Salir: Reclama Tu Sala De Poker En Club Commander"
          subline="Crea Tu Cuenta Gratis En Smarter.Poker Para Gestionar Listas De Espera, Relojes De Torneos Y Widgets En Vivo."
        />
      </main>
    </div>
  );
}
