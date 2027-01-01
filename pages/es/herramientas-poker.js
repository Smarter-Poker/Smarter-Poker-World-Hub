/**
 * CALCULADORAS DE POKER Y ENTRENADOR GTO EN ESPANOL (/es/herramientas-poker)
 * ============================================================================
 * Dedicated Spanish SEO/GEO/AEO hub for Smarter.Poker free calculators and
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

const PAGE_PATH = '/es/herramientas-poker';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-12';
const SRC_TAG = '?src=es-tools';

const CORE_TOOLS = [
  {
    badge: 'Equity Y Odds',
    title: 'Calculadora De Equity NLH, PLO4, PLO5, PLO6 Y PLO8',
    desc: 'Simula Probabilidades Exactas Mano Contra Mano Y Botes Multiway Con Frecuencia Minima De Defensa (MDF) Y Conteo Exacto De Wrap Outs En Omaha.',
    href: `/hub/training/equity-calculator${SRC_TAG}`,
    cta: 'Abrir Calculadora De Equity',
  },
  {
    badge: 'Torneos ICM Y PKO',
    title: 'Calculadora ICM Malmuth-Harville Y Bounties PKO',
    desc: 'Convierte Stacks De Mesa Final En Valor Real En Dolares, Factores De Burbuja Para 9 Jugadores Y Odds Ajustadas Por Bounties Progresivos.',
    href: `/hub/training/icm-calculator${SRC_TAG}`,
    cta: 'Abrir Calculadora ICM Y PKO',
  },
  {
    badge: 'Preflop GTO 6-Max',
    title: 'Tablas Preflop GTO 13x13 Por Posicion',
    desc: 'Consulta Rangos De Apertura RFI, 3-Bet, 4-Bet Y Defensa De Ciega Grande Con Matriz Interactiva De 169 Manos Iniciales.',
    href: `/tools/preflop-ranges${SRC_TAG}`,
    cta: 'Explorar Rangos Preflop',
  },
  {
    badge: 'Short-Stack Push/Fold',
    title: 'Tablas Push/Fold Por Posicion (5BB A 20BB)',
    desc: 'Domina Spots De All-In O Fold En Torneos Con Big Blind Ante Desde Boton, Ciega Pequena, Cutoff, Hijack Y Burbuja ICM.',
    href: `/tools/push-fold-calculator${SRC_TAG}`,
    cta: 'Abrir Calculadora Push/Fold',
  },
  {
    badge: 'Omaha PLO4 Y PLO5',
    title: 'Guias De Matchups PLO Y Taxonomia De Manos',
    desc: 'Analiza AAKK Double-Suited Contra Rundowns, Blockers De Color Al As, Wraps De 16 Outs Y Manos Scoop En PLO8.',
    href: `/tools/plo-matchups/aakk-ds-vs-jt98-ds${SRC_TAG}`,
    cta: 'Ver Matchups PLO',
  },
  {
    badge: '107 Juegos GTO',
    title: 'Centro De Entrenamiento GTO Con 107 Juegos Gratis',
    desc: 'Practica Decisiones Postflop, Spot Lab, Defensa En Burbuja Y Entrenamiento Contra Inteligencia Artificial Sin Suscripciones.',
    href: `/hub/training${SRC_TAG}`,
    cta: 'Entrar Al Entrenador GTO',
  },
];

const FEATURED_GUIDES = [
  { label: 'Calculadora De Probabilidades De Póker', href: '/es/calculadora-de-probabilidades-de-poker' },
  { label: 'Registro De Propinas Para Dealers', href: '/es/registro-de-propinas-para-dealers' },
  { label: 'Calculadora De Bounties PKO Y Mystery Bounty', href: `/tools/bounty-calculator${SRC_TAG}` },
  { label: 'Calculadora De Outs Y Wraps Para Omaha PLO', href: `/tools/plo-outs-calculator${SRC_TAG}` },
  { label: 'Tabla Push/Fold 10BB Desde Boton (Equilibrio Nash)', href: `/tools/push-fold/10bb-btn-push-fold${SRC_TAG}` },
  { label: 'Matchup PLO4: AAKK Double-Suited Contra JT98', href: `/tools/plo-matchups/aakk-ds-vs-jt98-ds${SRC_TAG}` },
  { label: 'Academia De Poker Gratis En Espanol (5 Fases)', href: `/es/poker-academy${SRC_TAG}` },
  { label: 'Ver Herramientas De Poker Em Portugues', href: `/pt/ferramentas-poker${SRC_TAG}` },
  { label: 'Directorio Completo De Herramientas En Ingles', href: `/tools${SRC_TAG}` },
];

const FAQS = [
  {
    q: 'Las Calculadoras De Poker Y El Entrenador GTO Son 100% Gratis?',
    a: 'Si. Todas Las Calculadoras De Equity, ICM, PKO, Rangos Preflop, Tablas Push/Fold Y Los 107 Juegos De Entrenamiento GTO En Smarter.Poker Son 100% Gratis Sin Tarjeta De Credito Ni Apuestas Con Dinero Real.',
  },
  {
    q: 'Que Variantes Soporta La Calculadora De Equity De Smarter.Poker?',
    a: 'Soporta Texas Hold’em (NLH), Pot-Limit Omaha De 4 Cartas (PLO4), PLO5, PLO6, Omaha Hi-Lo (PLO8) Y Botes Multiway Con Frecuencia Minima De Defensa (MDF).',
  },
  {
    q: 'Necesito Descargar Software O Apostar Dinero Real Para Practicar?',
    a: 'No. Todas Las Herramientas Funcionan Directamente En El Navegador Movil O De Escritorio Y Usan Unicamente Simulaciones Educativas Sin Dinero Real.',
  },
];

export default function EsHerramientasPokerPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${PAGE_URL}#collection`,
        name: 'Calculadoras De Poker Gratis Y Entrenador GTO En Espanol',
        description: 'Calculadoras De Poker Gratis En Espanol: Equity NLH, PLO4, PLO5, ICM Y PKO, Rangos Preflop GTO Y 107 Juegos De Entrenamiento Sin Registro En Smarter.Poker.',
        url: PAGE_URL,
        inLanguage: 'es',
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
        publisher: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${PAGE_URL}#app`,
        name: 'Smarter.Poker Calculadoras De Poker Y Entrenador GTO',
        applicationCategory: 'GameApplication',
        applicationSubCategory: 'Poker',
        operatingSystem: 'Web',
        inLanguage: 'es',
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
        inLanguage: 'es',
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
          { '@type': 'ListItem', position: 3, name: 'Herramientas En Espanol', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }} lang="es">
      <SEOHead
        title="Calculadoras De Poker Y Entrenador GTO"
        description="Calculadoras De Poker Gratis En Espanol: Equity NLH, PLO4, PLO5, ICM Y PKO, Rangos Preflop GTO Y 107 Juegos De Entrenamiento Sin Registro En Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=odds&title=Calculadoras+De+Poker+Gratis&subtitle=Equity+NLH+PLO4+PLO5+%7C+ICM+PKO+%7C+107+Juegos+GTO&badge=100%25+Gratis"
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
          <span>Espanol</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF', margin: '0 0 8px', fontWeight: 700 }}>
            Suite Completa 100% Gratis · Sin Dinero Real
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Calculadoras De Poker Gratis Y Entrenador GTO
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>
            Mejora Tu Estrategia En Texas Hold’em, PLO4, PLO5, PLO6, PLO8 Y Torneos MTT Con Calculadoras Instantaneas De Equity, ICM, Bounties PKO, Rangos Preflop GTO, Tablas Push/Fold Y 107 Juegos De Entrenamiento En El Navegador.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href={`/hub/training/equity-calculator${SRC_TAG}`} style={{ background: '#1d4ed8', color: '#f8fafc', padding: '10px 18px', fontWeight: 700, textDecoration: 'none' }}>
              Abrir Calculadora De Equity
            </Link>
            <Link href={`/hub/training/icm-calculator${SRC_TAG}`} style={{ border: '1px solid rgba(0,212,255,0.45)', color: '#00D4FF', padding: '10px 18px', fontWeight: 700, textDecoration: 'none' }}>
              Calculadora ICM Y PKO
            </Link>
            <Link href={`/hub/training${SRC_TAG}`} style={{ border: '1px solid rgba(148,184,224,0.36)', color: '#38bdf8', padding: '10px 18px', fontWeight: 600, textDecoration: 'none' }}>
              107 Juegos De Entrenamiento GTO
            </Link>
            <Link href={`/es/poker-academy${SRC_TAG}`} style={{ border: '1px solid rgba(56,189,248,0.45)', color: '#38BDF8', padding: '10px 18px', fontWeight: 600, textDecoration: 'none' }}>
              Academia De Poker En Espanol
            </Link>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="tool"
          label="Herramientas De Poker Gratis"
          redirectPath="/es/herramientas-poker"
        />

        <AiQuickAnswerBox
          label="Respuesta Rapida: Calculadoras De Poker En Espanol (2027)"
          summary="Smarter.Poker Ofrece Calculadoras En El Navegador Para Equity NLH, PLO4, PLO5 Y PLO6, ICM De Torneos, Bounties PKO, Pot Odds Y Tablas Preflop GTO Sin Descargas Ni Dinero Real."
          links={[
            { href: '/tools/poker-odds-calculator', label: 'Calculadora De Equity' },
            { href: '/tools/icm-calculator', label: 'Calculadora ICM' },
            { href: '/es/poker-academy', label: 'Academia En Espanol' },
          ]}
        />

        <section aria-labelledby="es-tools-grid" style={{ marginBottom: 28 }}>
          <h2 id="es-tools-grid" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Calculadoras Principales Y Solvers Gratuitos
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

        <section aria-labelledby="es-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="es-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Preguntas Frecuentes</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Recursos Adicionales De Poker" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Guias, Tablas Y Academia En Smarter.Poker</h2>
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
          campaignSlug="es-herramientas-poker"
          title="Comparte Estas Calculadoras De Poker Con Tu Grupo De Estudio"
          shareText="Calculadoras De Equity NLH/PLO, ICM Y PKO En Espanol En Smarter.Poker"
          ctaLabel="Crea Tu Cuenta Gratis Y Reclama 500 Diamantes"
        />

        <NextStepSessionChain
          heading="Continua Con Herramientas De Poker Gratis"
          steps={[
            { href: '/tools/poker-odds-calculator', label: 'Calculadora De Odds Gratis' },
            { href: '/tools/icm-calculator', label: 'Calculadora ICM De Torneos' },
            { href: '/es/juegos-poker-caseros', label: 'Juegos De Poker Caseros' },
            { href: '/auth/signup?redirect=/es/herramientas-poker&src=session-chain', label: 'Cuenta Gratis + 500 Diamantes' },
          ]}
        />
        <SmarterAccountUnlockGate variant="calculator-pro" context="es-herramientas-poker" redirectPath={PAGE_PATH} />
        <SmarterExitIntentOffer
          context="es-herramientas-poker"
          redirectPath={PAGE_PATH}
          headline="Antes De Salir: Reclama 500 Diamantes Gratis Y Guarda Tus Calculadoras"
          subline="Crea Tu Cuenta Gratis En Smarter.Poker Para Guardar Rangos, Alertas De Torneos Y Unirte A KINGS CLUB."
        />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Calculadoras De Poker Gratis Y Entrenador GTO En Espanol"
            canonicalUrl={PAGE_URL}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Calculadoras De Poker Gratis Y Entrenador GTO En Espanol"
            canonicalUrl={PAGE_URL}
            badgeType="gto"
            badgeLabel="Suite GTO Gratis"
            badgeValue="Smarter.Poker Tools ES"
            summary="Suite Gratuita De Calculadoras De Poker En Espanol Con Equity NLH Y PLO, ICM, PKO, Rangos Preflop Y 107 Juegos GTO."
            slug="es-herramientas-poker"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
