/**
 * CALCULADORAS DE POKER E TREINADOR GTO EM PORTUGUES (/pt/ferramentas-poker)
 * ============================================================================
 * Dedicated Portuguese SEO/GEO/AEO hub for Smarter.Poker free calculators and
 * 107 GTO Training Games with bidirectional hreflang (en/es/pt/x-default),
 * CollectionPage + SoftwareApplication ($0) + FAQPage + BreadcrumbList JSON-LD,
 * and deep links to Odds, PLO, ICM, PKO, Preflop, Push/Fold, and Academy tools.
 * House style: Title Case, zero em/en dashes, #SMARTERDESIGN tokens.
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterShareableResultCard from '../../src/components/seo/SmarterShareableResultCard';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';

const PAGE_PATH = '/pt/ferramentas-poker';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-12';
const SRC_TAG = '?src=pt-tools';

const CORE_TOOLS = [
  {
    badge: 'Equity E Odds',
    title: 'Calculadora De Equity NLH, PLO4, PLO5, PLO6 E PLO8',
    desc: 'Simule Probabilidades Exatas Mao Contra Mao E Potes Multiway Com Frequencia Minima De Defesa (MDF) E Contagem Exata De Wrap Outs No Omaha.',
    href: `/hub/training/equity-calculator${SRC_TAG}`,
    cta: 'Abrir Calculadora De Equity',
  },
  {
    badge: 'Torneios ICM E PKO',
    title: 'Calculadora ICM Malmuth-Harville E Bounties PKO',
    desc: 'Converta Stacks De Mesa Final Em Valor Real Em Dolares, Fatores De Bolha Para 9 Jogadores E Odds Ajustadas Para Bounties Progressivos.',
    href: `/hub/training/icm-calculator${SRC_TAG}`,
    cta: 'Abrir Calculadora ICM E PKO',
  },
  {
    badge: 'Preflop GTO 6-Max',
    title: 'Tabelas Preflop GTO 13x13 Por Posicao',
    desc: 'Consulte Ranges De Abertura RFI, 3-Bet, 4-Bet E Defesa De Big Blind Com Matriz Interativa De 169 Maos Iniciais.',
    href: `/tools/preflop-ranges${SRC_TAG}`,
    cta: 'Explorar Ranges Preflop',
  },
  {
    badge: 'Short-Stack Push/Fold',
    title: 'Tabelas Push/Fold Por Posicao (5BB A 20BB)',
    desc: 'Domine Spots De All-In Ou Fold Em Torneios Com Big Blind Ante No Botao, Small Blind, Cutoff, Hijack E Bolha De ICM.',
    href: `/tools/push-fold-calculator${SRC_TAG}`,
    cta: 'Abrir Calculadora Push/Fold',
  },
  {
    badge: 'Omaha PLO4 E PLO5',
    title: 'Guias De Matchups PLO E Taxonomia De Maos',
    desc: 'Analise AAKK Double-Suited Contra Rundowns, Blockers De Flush Ao As, Wraps De 16 Outs E Maos Scoop Em PLO8.',
    href: `/tools/plo-matchups/aakk-ds-vs-jt98-ds${SRC_TAG}`,
    cta: 'Ver Matchups PLO',
  },
  {
    badge: '107 Jogos GTO',
    title: 'Centro De Treinamento GTO Com 107 Jogos Gratis',
    desc: 'Pratique Decisoes Pos-Flop, Spot Lab, Defesa Na Bolha E Treino Contra Inteligencia Artificial Sem Mensalidades.',
    href: `/hub/training${SRC_TAG}`,
    cta: 'Entrar No Treinador GTO',
  },
];

const FEATURED_GUIDES = [
  { label: 'Calculadora Classica De Probabilidades E Pot Odds', href: `/tools/poker-odds-calculator${SRC_TAG}` },
  { label: 'Calculadora De Bounties PKO E Mystery Bounty', href: `/tools/bounty-calculator${SRC_TAG}` },
  { label: 'Calculadora De Outs E Wraps Para Omaha PLO', href: `/tools/plo-outs-calculator${SRC_TAG}` },
  { label: 'Tabela Push/Fold 10BB No Botao (Equilibrio Nash)', href: `/tools/push-fold/10bb-btn-push-fold${SRC_TAG}` },
  { label: 'Matchup PLO4: AAKK Double-Suited Contra JT98', href: `/tools/plo-matchups/aakk-ds-vs-jt98-ds${SRC_TAG}` },
  { label: 'Academia De Poker Gratis Em Portugues (5 Fases)', href: `/pt/poker-academy${SRC_TAG}` },
  { label: 'Ver Herramientas De Poker En Espanol', href: `/es/herramientas-poker${SRC_TAG}` },
  { label: 'Diretorio Completo De Ferramentas Em Ingles', href: `/tools${SRC_TAG}` },
];

const FAQS = [
  {
    q: 'As Calculadoras De Poker E O Treinador GTO Sao 100% Gratuitos?',
    a: 'Sim. Todas As Calculadoras De Equity, ICM, PKO, Ranges Preflop, Tabelas Push/Fold E Os 107 Jogos De Treino GTO Na Smarter.Poker Sao 100% Gratuitos Sem Cartao E Sem Dinheiro Real.',
  },
  {
    q: 'Quais Variantes A Calculadora De Equity Da Smarter.Poker Suporta?',
    a: 'Suporta Texas Hold’em (NLH), Pot-Limit Omaha De 4 Cartas (PLO4), PLO5, PLO6, Omaha Hi-Lo (PLO8) E Potes Multiway Com Frequencia Minima De Defesa (MDF).',
  },
  {
    q: 'Preciso Baixar Software Ou Apostar Dinheiro Real Para Treinar?',
    a: 'Nao. Todas As Ferramentas Rodam Diretamente No Navegador Em Celular Ou Computador Usando Apenas Simulacoes Educacionais Sem Valor Monetario.',
  },
];

export default function PtFerramentasPokerPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${PAGE_URL}#collection`,
        name: 'Calculadoras De Poker Gratis E Treinador GTO Em Portugues',
        description: 'Calculadoras De Poker Gratis Em Portugues: Equity NLH, PLO4, PLO5, ICM E PKO, Ranges Preflop GTO E 107 Jogos De Treino Sem Cadastro Na Smarter.Poker.',
        url: PAGE_URL,
        inLanguage: 'pt',
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
        publisher: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${PAGE_URL}#app`,
        name: 'Smarter.Poker Calculadoras De Poker E Treinador GTO',
        applicationCategory: 'GameApplication',
        applicationSubCategory: 'Poker',
        operatingSystem: 'Web',
        inLanguage: 'pt',
        url: PAGE_URL,
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        provider: { '@id': 'https://smarter.poker/#organization' },
        featureList: CORE_TOOLS.map((t) => t.title),
      },
      {
        '@type': 'FAQPage',
        inLanguage: 'pt',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Poker Tools', item: 'https://smarter.poker/tools' },
          { '@type': 'ListItem', position: 3, name: 'Ferramentas Em Portugues', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }} lang="pt">
      <SEOHead
        title="Calculadoras De Poker E Treinador GTO"
        description="Calculadoras De Poker Gratis Em Portugues: Equity NLH, PLO4, PLO5, ICM E PKO, Ranges Preflop GTO E 107 Jogos De Treino Sem Cadastro Na Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=odds&title=Calculadoras+De+Poker+Gratis&subtitle=Equity+NLH+PLO4+PLO5+%7C+ICM+PKO+%7C+107+Jogos+GTO&badge=100%25+Gratis"
        jsonLd={jsonLd}
        disableDefaultHreflang
      >
        <link key="hreflang-en" rel="alternate" hrefLang="en" href="https://smarter.poker/tools" />
        <link key="hreflang-es" rel="alternate" hrefLang="es" href="https://smarter.poker/es/herramientas-poker" />
        <link key="hreflang-pt" rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/ferramentas-poker" />
        <link key="hreflang-x-default" rel="alternate" hrefLang="x-default" href="https://smarter.poker/tools" />
      </SEOHead>
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 16px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href={`/${SRC_TAG}`} style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href={`/tools${SRC_TAG}`} style={{ color: '#38bdf8' }}>Poker Tools</Link>
          {' / '}
          <span>Portugues</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF', margin: '0 0 8px', fontWeight: 700 }}>
            Suite Completa 100% Gratis · Sem Dinheiro Real
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Calculadoras De Poker Gratis E Treinador GTO
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>
            Aprimore Sua Estrategia Em Texas Hold’em, PLO4, PLO5, PLO6, PLO8 E Torneios MTT Com Calculadoras Instantaneas De Equity, ICM, Bounties PKO, Ranges Preflop GTO, Tabelas Push/Fold E 107 Jogos De Treinamento No Navegador.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href={`/hub/training/equity-calculator${SRC_TAG}`} style={{ background: '#1d4ed8', color: '#f8fafc', padding: '10px 18px', fontWeight: 700, textDecoration: 'none' }}>
              Abrir Calculadora De Equity
            </Link>
            <Link href={`/hub/training/icm-calculator${SRC_TAG}`} style={{ border: '1px solid rgba(0,212,255,0.45)', color: '#00D4FF', padding: '10px 18px', fontWeight: 700, textDecoration: 'none' }}>
              Calculadora ICM E PKO
            </Link>
            <Link href={`/hub/training${SRC_TAG}`} style={{ border: '1px solid rgba(148,184,224,0.36)', color: '#38bdf8', padding: '10px 18px', fontWeight: 600, textDecoration: 'none' }}>
              107 Jogos De Treino GTO
            </Link>
            <Link href={`/pt/poker-academy${SRC_TAG}`} style={{ border: '1px solid rgba(56,189,248,0.45)', color: '#38BDF8', padding: '10px 18px', fontWeight: 600, textDecoration: 'none' }}>
              Academia De Poker Em Portugues
            </Link>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="tool"
          label="Ferramentas De Poker Gratis"
          redirectPath="/pt/ferramentas-poker"
        />

        <AiQuickAnswerBox
          label="Resposta Rapida: Calculadoras De Poker Em Portugues (2027)"
          summary="A Smarter.Poker Oferece Calculadoras No Navegador Para Equity NLH, PLO4, PLO5 E PLO6, ICM De Torneios, Bounties PKO, Pot Odds E Tabelas Preflop GTO Sem Downloads E Sem Dinheiro Real."
          links={[
            { href: '/tools/poker-odds-calculator', label: 'Calculadora De Equity' },
            { href: '/tools/icm-calculator', label: 'Calculadora ICM' },
            { href: '/pt/poker-academy', label: 'Academia Em Portugues' },
          ]}
        />

        <section aria-labelledby="pt-tools-grid" style={{ marginBottom: 28 }}>
          <h2 id="pt-tools-grid" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Calculadoras Principais E Solvers Gratuitos
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
            {CORE_TOOLS.map((tool) => (
              <article
                key={tool.title}
                style={{
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.24)',
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#00D4FF', fontWeight: 700 }}>
                    {tool.badge}
                  </span>
                  <h3 style={{ margin: '6px 0 8px', fontSize: 18, color: '#f8fafc' }}>{tool.title}</h3>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#cbd5e1' }}>{tool.desc}</p>
                </div>
                <Link href={tool.href} style={{ color: '#38bdf8', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
                  {tool.cta}
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="pt-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="pt-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Perguntas Frequentes</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Recursos Adicionais De Poker" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Guias, Tabelas E Academia Na Smarter.Poker</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            {FEATURED_GUIDES.map((g) => (
              <li key={g.href}>
                <Link href={g.href} style={{ color: '#38bdf8' }}>{g.label}</Link>
              </li>
            ))}
          </ul>
        </section>

        <SmarterShareableResultCard
          path={PAGE_PATH}
          campaignSlug="pt-ferramentas-poker"
          title="Compartilhe Estas Calculadoras De Poker Com Seu Grupo De Estudo"
          shareText="Calculadoras De Equity NLH/PLO, ICM E PKO Em Portugues Na Smarter.Poker"
          ctaLabel="Crie Sua Conta Gratis E Ganhe 500 Diamantes"
        />

        <NextStepSessionChain
          heading="Continue Com Ferramentas De Poker Gratis"
          steps={[
            { href: '/tools/poker-odds-calculator', label: 'Calculadora De Odds Gratis' },
            { href: '/tools/icm-calculator', label: 'Calculadora ICM De Torneios' },
            { href: '/pt/jogos-poker-caseiros', label: 'Jogos De Poker Caseiros' },
            { href: '/auth/signup?redirect=/pt/ferramentas-poker&src=session-chain', label: 'Conta Gratis + 500 Diamantes' },
          ]}
        />
        <SmarterAccountUnlockGate variant="calculator-pro" context="pt-ferramentas-poker" redirectPath={PAGE_PATH} />
        <SmarterExitIntentOffer
          context="pt-ferramentas-poker"
          redirectPath={PAGE_PATH}
          headline="Antes De Sair: Ganhe 500 Diamantes Gratis E Salve Suas Calculadoras"
          subline="Crie Sua Conta Gratis Na Smarter.Poker Para Salvar Ranges, Alertas De Torneios E Entrar No KINGS CLUB."
        />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Calculadoras De Poker Gratis E Treinador GTO Em Portugues"
            canonicalUrl={PAGE_URL}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Calculadoras De Poker Gratis E Treinador GTO Em Portugues"
            canonicalUrl={PAGE_URL}
            badgeType="gto"
            badgeLabel="Suite GTO Gratis"
            badgeValue="Smarter.Poker Tools PT"
            summary="Suite Gratuita De Calculadoras De Poker Em Portugues Com Equity NLH E PLO, ICM, PKO, Ranges Preflop E 107 Jogos GTO."
            slug="pt-ferramentas-poker"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
