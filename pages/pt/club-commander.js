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

const PAGE_URL = 'https://smarter.poker/pt/club-commander';
const PAGE_TITLE = 'Club Commander Software Para Clubes De Poker';
const PAGE_DESC =
  'Software Em Nuvem Para Clubes De Poker E Cassinos. Listas De Espera Ao Vivo, Relogios De Torneios, Telas De TV E Widgets Gratuitos Sem Servidores Proprietarios.';

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Club Commander: Software Em Nuvem Para Clubes De Poker',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Recursos Principais',
      '- Listas De Espera Ao Vivo Pelo Celular E Tablets',
      '- Relogios De Torneios Sincronizados Para Qualquer Smart TV',
      '- Comps Por Hora, Maos Altas E Jackpots Progressivos',
      '- Widgets Gratuitos Para Incorporar No Site Do Seu Clube',
      '',
      '## Comecar Gratis',
      '- Cadastrar Seu Clube Gratis: https://smarter.poker/hub/poker-near-me/claim-venue',
      '- Ver Versao Em Ingles: https://smarter.poker/club-commander',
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

export default function ClubCommanderPtPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander By Smarter.Poker',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      inLanguage: 'pt',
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
        canonical="/pt/club-commander"
        ogImage="https://smarter.poker/api/og/club-commander?title=Software+Para+Clubes+De+Poker&category=Club+Commander+Portugues"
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
            Sistema Operacional Em Nuvem Para Clubes De Poker
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 12px' }}>
            Club Commander: Software Para Clubes De Poker E Cassinos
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
              Cadastrar Meu Clube Gratis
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

        <CommanderDemoCallout lang="pt" />

        <AiQuickAnswerBox
          label="Resposta Rapida: Club Commander Em Portugues (2027)"
          summary="O Club Commander E O Sistema Em Nuvem Da Smarter.Poker Para Clubes De Poker E Cassinos Com Listas De Espera Ao Vivo, Relogios De Torneios Em Smart TV, Comps Por Hora E Widgets Sem Hardware Proprietario."
          links={[
            { href: '/hub/poker-near-me/claim-venue', label: 'Cadastrar Meu Clube' },
            { href: '/club-commander/demo', label: 'Ver Demo Club Commander' },
            { href: '/pt/jogos-poker-caseiros', label: 'Jogos De Poker Caseiros Em Portugues' },
            { href: '/club-commander', label: 'English Hub' },
          ]}
        />

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Operacao Completa Para Clubes Sem Hardware Proprietario
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, color: '#cbd5e1', fontSize: 14.5 }}>
            <li>Listas De Espera Ao Vivo Com Alertas Automaticos De Assento Disponivel.</li>
            <li>Relogios De Torneios Em Alta Definicao Para Qualquer Smart TV Com Navegador.</li>
            <li>Controle De Comps Por Hora, Maos Altas E Promocoes De Jackpot.</li>
            <li>Widgets Gratuitos Para Exibir Mesas E Torneios No Site Do Seu Clube.</li>
          </ul>
        </section>

        <div style={{ marginTop: 24 }}>
          <SmarterConversionCta
            compact
            eyebrow="Club Commander Para Clubes De Poker"
            title="Ative Listas De Espera Ao Vivo E Relogios De Torneios No Seu Clube"
            description="Cadastre Seu Clube Na Smarter.Poker Ou Agende Uma Demo Do Club Commander Para Gerenciar Mesas, Torneios E Comps Sem Servidores Proprietarios."
            primaryLabel="Cadastrar Meu Clube"
            primaryHref="/hub/poker-near-me/claim-venue"
            secondaryLabel="Ver Demo Club Commander"
            secondaryHref="/club-commander/demo"
          />
        </div>

        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context="pt-club-commander"
            redirectPath="/pt/club-commander"
          />
        </div>

        <SmarterExitIntentOffer
          context="pt-club-commander"
          redirectPath="/hub/poker-near-me/claim-venue"
          headline="Antes De Sair: Cadastre Seu Clube De Poker No Club Commander"
          subline="Crie Sua Conta Gratis Na Smarter.Poker Para Gerenciar Listas De Espera, Relogios De Torneios E Widgets Ao Vivo."
        />
      </main>
    </div>
  );
}
