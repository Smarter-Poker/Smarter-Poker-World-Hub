/**
 * ACADEMIA DE POKER GRATIS EN ESPANOL (/es/poker-academy)
 * ============================================================================
 * Dedicated Spanish SEO/GEO/AEO landing page for Smarter.Poker Zero-To-Hero
 * Poker Academy with bidirectional hreflang (en/es/pt/x-default), Course +
 * FAQPage + BreadcrumbList JSON-LD, and links into the interactive Academy,
 * 52 Spanish-captioned coaching films, and 146 trilingual lingo terms.
 * House style: Title Case, zero em dashes, #SMARTERDESIGN tokens.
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
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';

const PAGE_PATH = '/es/poker-academy';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const PHASES = [
  { num: 1, title: 'Fase 1: Reglas De Mesa Y Ranking De Manos', desc: 'Aprende Texas Hold’em Desde Cero: Cartas, Ciegas, Boton, Ranking De Manos, Fichas Y Posicion En 20 Lecciones Claras.' },
  { num: 2, title: 'Fase 2: Etiqueta En Vivo, Reglas TDA Y Vocabulario', desc: 'Domina El Lenguaje Del Casino, Acciones Legales Y 146 Terminos De Poker En Espanol, Ingles Y Portugues.' },
  { num: 3, title: 'Fase 3: Rangos Preflop, Posicion Y Pot Odds', desc: 'Calcula Probabilidades Del Bote, Equity Y Rangos De Apertura Por Posicion Sin Pagar Suscripciones.' },
  { num: 4, title: 'Fase 4: Juego Postflop, Texturas Y Apuestas', desc: 'Aplica Apuestas De Continuacion, Valor Fino Y Bluffs Equilibrados En El Laboratorio Interactivo 6-Max.' },
  { num: 5, title: 'Fase 5: Gestion De Bankroll Y Juego Mental', desc: 'Protege Tu Banca, Controla El Tilt Y Obten Tu Certificado Verificable De Graduacion En Smarter.Poker.' },
];

const FAQS = [
  {
    q: 'La Academia De Poker De Smarter.Poker Es 100% Gratis Para Siempre?',
    a: 'Si. Los 20 Cursos, 100 Micro-Lecciones, 52 Videos Con Subtitulos En Espanol, El Felt Lab 6-Max Y El Diccionario Trilingue Son 100% Gratis Sin Tarjeta Ni Apuestas Con Dinero Real.',
  },
  {
    q: 'Los Videos De La Academia Tienen Subtitulos En Espanol?',
    a: 'Si. Las 52 Peliculas Cortas De Entrenamiento Incluyen Subtitulos Oficiales En Ingles Y Espanol, Ademas De 146 Terminos De Poker Explicados En Espanol.',
  },
  {
    q: 'Hay Apuestas Con Dinero Real En Smarter.Poker?',
    a: 'No. Smarter.Poker Es Una Plataforma Educativa Y Social Gratuita Que Usa Unicamente Creditos De Practica Sin Valor En Efectivo.',
  },
];

export default function EsPokerAcademyPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Course',
        '@id': `${PAGE_URL}#course`,
        name: 'Academia De Poker Gratis De Cero A Heroe (Smarter.Poker)',
        description: 'Curso Interactivo De Poker 100% Gratis En Espanol E Ingles: 5 Fases, 20 Cursos, 100 Lecciones, 52 Videos Con Subtitulos En Espanol, Mesa 6-Max Felt Lab Y 52 Calculadoras Gratis.',
        url: PAGE_URL,
        inLanguage: 'es',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
        provider: { '@id': 'https://smarter.poker/#organization' },
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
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
          { '@type': 'ListItem', position: 2, name: 'Poker Academy', item: 'https://smarter.poker/hub/poker-academy' },
          { '@type': 'ListItem', position: 3, name: 'Academia En Espanol', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }} lang="es">
      <SEOHead
        title="Academia De Poker Gratis En Espanol"
        description="Aprende Poker Texas Holdem Gratis: 5 Fases, 20 Cursos, 100 Lecciones, 52 Videos Con Subtitulos En Espanol, Felt Lab 6-Max Y 52 Calculadoras."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Academia+De+Poker+Gratis&subtitle=100+Lecciones+%7C+52+Videos+Con+Subtitulos+En+Espanol+%7C+Felt+Lab+6-Max&badge=100%25+Gratis"
        jsonLd={jsonLd}
      >
        <link rel="alternate" hrefLang="en" href="https://smarter.poker/hub/poker-academy" />
        <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/poker-academy" />
        <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/poker-academy" />
        <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/hub/poker-academy" />
      </SEOHead>
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/hub/poker-academy" style={{ color: '#38bdf8' }}>Poker Academy</Link>
          {' / '}
          <span>Espanol</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            100% Gratis Para Siempre · Sin Dinero Real
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Academia De Poker Gratis De Cero A Heroe
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>
            Domina Texas Hold’em Con 5 Fases, 20 Cursos, 100 Micro-Lecciones, 52 Videos Con Subtitulos En Espanol, La Mesa Interactiva 6-Max Felt Lab Y Un Diccionario Trilingue De 146 Terminos De Poker.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href="/hub/poker-academy" style={{ background: '#1d4ed8', color: '#f8fafc', padding: '10px 18px', fontWeight: 700, textDecoration: 'none' }}>
              Entrar A La Academia Gratis
            </Link>
            <Link href="/hub/poker-academy/lingo" style={{ border: '1px solid rgba(148,184,224,0.36)', color: '#38bdf8', padding: '10px 18px', fontWeight: 600, textDecoration: 'none' }}>
              Diccionario De Poker En Espanol
            </Link>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="learn"
          label="Academia De Poker Gratis"
          redirectPath="/es/poker-academy"
        />

        <AiQuickAnswerBox
          label="Respuesta Rapida: Academia De Poker En Espanol (2027)"
          summary="La Academia De Poker De Smarter.Poker Incluye 5 Fases, 20 Cursos, 100 Micro-Lecciones, 52 Videos Con Subtitulos En Espanol, La Mesa Interactiva 6-Max Felt Lab Y 146 Terminos De Poker Sin Dinero Real."
          links={[
            { href: '/hub/poker-academy', label: 'Entrar A La Academia' },
            { href: '/es/herramientas-poker', label: 'Calculadoras De Poker' },
            { href: '/es/poker-trivia', label: 'Trivia De Poker' },
          ]}
        />

        <section aria-labelledby="es-phases" style={{ marginBottom: 28 }}>
          <h2 id="es-phases" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Plan De Estudios En 5 Fases</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {PHASES.map((p) => (
              <article key={p.num} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 18, color: '#f8fafc' }}>{p.title}</h3>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{p.desc}</p>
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

        <section aria-label="Recursos Gratis" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Herramientas Gratis En Smarter.Poker</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/hub/poker-academy/lessons" style={{ color: '#38bdf8' }}>20 Lecciones Gratis Para Principiantes</Link></li>
            <li><Link href="/hub/training/academy/felt-lab" style={{ color: '#38bdf8' }}>Mesa Interactiva 6-Max Felt Lab</Link></li>
            <li><Link href="/tools/poker-odds-calculator" style={{ color: '#38bdf8' }}>Calculadora De Probabilidades Y Equity Gratis</Link></li>
            <li><Link href="/pt/poker-academy" style={{ color: '#38bdf8' }}>Ver Academia De Poker Em Portugues</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="es-poker-academy" redirectPath={PAGE_PATH} />
        <SmarterExitIntentOffer
          context="es-poker-academy"
          redirectPath={PAGE_PATH}
          headline="Antes De Salir: Guarda Tu Progreso En La Academia Y Reclama 500 Diamantes"
          subline="Crea Tu Cuenta Gratis En Smarter.Poker Para Guardar Tus 100 Lecciones, Certificado De Graduacion Y Unirte A KINGS CLUB."
        />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Academia De Poker Gratis En Espanol"
            canonicalUrl={PAGE_URL}
            markdownUrl="https://smarter.poker/es/poker-academy.md"
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Academia De Poker Gratis En Espanol"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="Academia De Poker Gratis"
            badgeValue="5 Fases · 100 Lecciones"
            summary="Curso interactivo de poker 100% gratis en espanol e ingles con 5 fases, 20 cursos, 100 lecciones, 52 videos con subtitulos en espanol, mesa 6-Max Felt Lab y 52 calculadoras."
            publishedYear="2026"
            slug="es-poker-academy"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
