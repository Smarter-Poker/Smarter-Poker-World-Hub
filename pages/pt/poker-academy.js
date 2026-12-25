/**
 * ACADEMIA DE POKER GRATIS EM PORTUGUES (/pt/poker-academy)
 * ============================================================================
 * Dedicated Portuguese SEO/GEO/AEO landing page for Smarter.Poker Zero-To-Hero
 * Poker Academy with bidirectional hreflang (en/es/pt/x-default), Course +
 * FAQPage + BreadcrumbList JSON-LD, and links into the interactive Academy,
 * trilingual poker lingo dictionary, Felt Lab, and 52 free calculators.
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

const PAGE_PATH = '/pt/poker-academy';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const PHASES = [
  { num: 1, title: 'Fase 1: Regras Da Mesa E Ranking De Maos', desc: 'Aprenda Texas Hold’em Do Zero: Cartas, Blinds, Botao, Ranking De Maos, Fichas E Posicao Em 20 Licoes Praticas.' },
  { num: 2, title: 'Fase 2: Etiqueta Ao Vivo, Regras TDA E Vocabulario', desc: 'Domine O Vocabulario De Poker Ao Vivo Com 146 Termos Explicados Em Portugues, Ingles E Espanhol.' },
  { num: 3, title: 'Fase 3: Ranges Preflop, Posicao E Pot Odds', desc: 'Aprenda Matematica Do Poker, Equity E Ranges GTO Por Posicao Sem Pagar Mensalidades.' },
  { num: 4, title: 'Fase 4: Jogo Pos-Flop, Texturas E Sizing', desc: 'Pratique C-Bets, Valor E Blefes Equilibrados Na Mesa Interativa 6-Max Felt Lab.' },
  { num: 5, title: 'Fase 5: Gestao De Bankroll E Jogo Mental', desc: 'Construa Disciplina Financeira, Controle O Tilt E Conquiste Seu Certificado Verificavel.' },
];

const FAQS = [
  {
    q: 'A Academia De Poker Da Smarter.Poker E 100% Gratuita?',
    a: 'Sim. Todos Os 20 Cursos, 100 Micro-Licoes, Mesa Interativa 6-Max Felt Lab, Dicionario Trilingue E 52 Calculadoras Sao 100% Gratuitos Para Sempre, Sem Cartao E Sem Dinheiro Real.',
  },
  {
    q: 'Existe Vocabulario De Poker Em Portugues Na Plataforma?',
    a: 'Sim. O Dicionario Oficial De Poker Lingo Inclui 146 Termos Com Traducao E Explicacao Em Portugues, Espanhol E Ingles.',
  },
  {
    q: 'A Smarter.Poker Envolve Apostas Com Dinheiro Real?',
    a: 'Nao. A Smarter.Poker E Uma Plataforma Educacional E Social Gratuita Baseada Apenas Em Creditos De Pratica Sem Valor Monetario.',
  },
];

export default function PtPokerAcademyPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Course',
        '@id': `${PAGE_URL}#course`,
        name: 'Academia De Poker Gratis Do Zero Ao Heroi (Smarter.Poker)',
        description: 'Curso Interativo De Poker 100% Gratuito: 5 Fases, 20 Cursos, 100 Licoes, Mesa 6-Max Felt Lab, Dicionario De Poker Em Portugues E 52 Calculadoras Gratuitas.',
        url: PAGE_URL,
        inLanguage: 'pt',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
        provider: { '@id': 'https://smarter.poker/#organization' },
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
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
          { '@type': 'ListItem', position: 2, name: 'Poker Academy', item: 'https://smarter.poker/hub/poker-academy' },
          { '@type': 'ListItem', position: 3, name: 'Academia Em Portugues', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }} lang="pt">
      <SEOHead
        title="Academia De Poker Gratis Em Portugues"
        description="Aprenda Poker Texas Hold’em Gratis: 5 Fases, 20 Cursos, 100 Licoes, Mesa 6-Max Felt Lab, Dicionario Em Portugues E 52 Calculadoras Na Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Academia+De+Poker+Gratis&subtitle=100+Licoes+%7C+Dicionario+Em+Portugues+%7C+Felt+Lab+6-Max&badge=100%25+Gratis"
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
          <span>Portugues</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            100% Gratis Para Sempre · Sem Dinheiro Real
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Academia De Poker Gratis Do Zero Ao Heroi
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>
            Aprenda Texas Hold’em Com 5 Fases, 20 Cursos, 100 Micro-Licoes, A Mesa Interativa 6-Max Felt Lab, 52 Calculadoras Gratuitas E 146 Termos De Poker Em Portugues, Ingles E Espanhol.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href="/hub/poker-academy" style={{ background: '#1d4ed8', color: '#f8fafc', padding: '10px 18px', fontWeight: 700, textDecoration: 'none' }}>
              Abrir Academia De Poker Gratis
            </Link>
            <Link href="/hub/poker-academy/lingo" style={{ border: '1px solid rgba(148,184,224,0.36)', color: '#38bdf8', padding: '10px 18px', fontWeight: 600, textDecoration: 'none' }}>
              Dicionario De Poker Em Portugues
            </Link>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="learn"
          label="Academia De Poker Gratis"
          redirectPath="/pt/poker-academy"
        />

        <AiQuickAnswerBox
          label="Resposta Rapida: Academia De Poker Em Portugues (2027)"
          summary="A Academia De Poker Da Smarter.Poker Inclui 5 Fases, 20 Cursos, 100 Micro-Licoes, A Mesa Interativa 6-Max Felt Lab E 146 Termos De Poker Em Portugues, Ingles E Espanhol Sem Dinheiro Real."
          links={[
            { href: '/hub/poker-academy', label: 'Abrir Academia De Poker' },
            { href: '/pt/ferramentas-poker', label: 'Calculadoras De Poker' },
            { href: '/pt/poker-trivia', label: 'Trivia De Poker' },
          ]}
        />

        <section aria-labelledby="pt-phases" style={{ marginBottom: 28 }}>
          <h2 id="pt-phases" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Curriculo Completo Em 5 Fases</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {PHASES.map((p) => (
              <article key={p.num} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 18, color: '#f8fafc' }}>{p.title}</h3>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{p.desc}</p>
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

        <section aria-label="Ferramentas Gratis" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Ferramentas Gratuitas Na Smarter.Poker</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/hub/poker-academy/lessons" style={{ color: '#38bdf8' }}>20 Licoes Gratuitas Para Iniciantes</Link></li>
            <li><Link href="/hub/training/academy/felt-lab" style={{ color: '#38bdf8' }}>Mesa Interativa 6-Max Felt Lab</Link></li>
            <li><Link href="/tools/poker-odds-calculator" style={{ color: '#38bdf8' }}>Calculadora Gratuita De Probabilidades E Equity</Link></li>
            <li><Link href="/es/poker-academy" style={{ color: '#38bdf8' }}>Ver Academia De Poker En Espanol</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="pt-poker-academy" redirectPath={PAGE_PATH} />
        <SmarterExitIntentOffer
          context="pt-poker-academy"
          redirectPath={PAGE_PATH}
          headline="Antes De Sair: Salve Seu Progresso Na Academia E Ganhe 500 Diamantes"
          subline="Crie Sua Conta Gratis Na Smarter.Poker Para Salvar Suas 100 Licoes, Certificado De Graduacao E Entrar No KINGS CLUB."
        />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Academia De Poker Gratis Em Portugues"
            canonicalUrl={PAGE_URL}
            markdownUrl="https://smarter.poker/pt/poker-academy.md"
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Academia De Poker Gratis Em Portugues"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="Academia De Poker Gratis"
            badgeValue="5 Fases · 100 Licoes"
            summary="Curso interativo de poker 100% gratuito com 5 fases, 20 cursos, 100 licoes, mesa interativa 6-Max Felt Lab, dicionario trilingue e 52 calculadoras gratuitas."
            publishedYear="2026"
            slug="pt-poker-academy"
          />
        </div>
      </main>
    </div>
  );
}

export async function getStaticProps() {
  return { props: {} };
}
