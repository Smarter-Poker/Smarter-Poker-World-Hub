import React, { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import FaqSection from '../../src/components/seo/FaqSection';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  GROWTH_UI_COPY,
  VERTICAL_CONFIG,
  buildGrowthToolJsonLd,
  normalizeGrowthLang,
} from '../../src/lib/growth/pokerLeadEngine.mjs';

const VERTICAL_CARDS = [
  {
    key: 'home_games',
    href: '/start/home-game',
    accent: 'emerald',
    badge: {
      en: 'No-Cost Host Suite',
      es: 'Suite Sin Costo Para Anfitriones',
      pt: 'Suite Sem Custo Para Anfitrioes',
    },
    title: {
      en: 'Run A Better Home Poker Game',
      es: 'Organiza Tu Partida De Poker En Casa',
      pt: 'Organize Seu Home Game De Poker',
    },
    desc: {
      en: 'Interactive Chip Breakdown Calculator, Offline-Ready Live TV Blind Clock, Synchronized Mobile Pocket Clocks, And Two-Way SMS Seat Waitlists.',
      es: 'Calculadora De Fichas, Reloj De Torneo En Pantalla Completa Para TV, Reloj De Bolsillo Sincronizado Y Lista De Espera Por SMS.',
      pt: 'Calculadora De Fichas, Relogio De Torneio Em Tela Cheia Para TV, Relogio De Bolso Sincronizado E Lista De Espera Por SMS.',
    },
    cta: {
      en: 'Launch Home Game Clock',
      es: 'Abrir Reloj De Partida',
      pt: 'Abrir Relogio De Home Game',
    },
  },
  {
    key: 'poker_clubs',
    href: '/start/poker-club',
    accent: 'cyan',
    badge: {
      en: 'Room Directory + Floor OS',
      es: 'Directorio Verificado + Consola De Sala',
      pt: 'Diretorio De Salas + Console De Salao',
    },
    title: {
      en: 'Claim Your Poker Club Or Card Room',
      es: 'Reclama Tu Club O Sala De Poker',
      pt: 'Reivindique Seu Clube Ou Sala De Poker',
    },
    desc: {
      en: 'Check Live Local Player Demand Signals In Your City, Claim Your Poker Room Directory Listing, And Demo Club Commander iPad Waitlist Tools.',
      es: 'Consulta La Demanda Local De Jugadores En Tu Ciudad, Reclama Tu Perfil En El Directorio Y Prueba El Demo Club Commander En iPad.',
      pt: 'Veja Sinais De Demanda Local Na Sua Cidade, Reivindique Seu Clube No Diretorio E Teste O Demo Club Commander No iPad.',
    },
    cta: {
      en: 'Check Local Player Demand',
      es: 'Ver Demanda De Jugadores',
      pt: 'Ver Demanda De Jogadores',
    },
  },
  {
    key: 'charities',
    href: '/start/charity-poker',
    accent: 'emerald',
    badge: {
      en: 'Nonprofit Night-In-A-Box',
      es: 'Kit Para Torneo Benefico',
      pt: 'Kit Para Torneio Beneficente',
    },
    title: {
      en: 'Plan A Charity Poker Fundraiser',
      es: 'Planifica Un Torneo De Poker Benefico',
      pt: 'Planeje Um Torneio De Poker Beneficente',
    },
    desc: {
      en: 'Model Cash Or Donated Prize-In-Kind Proceeds, Check 50-State Organizer Guides, Run A 3.5-Hour Projector Clock, And Publish A Sponsor RSVP Page.',
      es: 'Calcula Recaudacion En Efectivo O Premios Donados, Revisa Guias Estatales, Usa El Reloj De 3.5 Horas Y Publica Tu Pagina De Patrocinadores.',
      pt: 'Simule Arrecadacao Ou Premios Doados, Consulte Guias Estaduais, Use O Relogio De 3.5 Horas E Publique Sua Pagina De Patrocinadores.',
    },
    cta: {
      en: 'Open Charity Fundraiser Planner',
      es: 'Abrir Planificador Benefico',
      pt: 'Abrir Planejador Beneficente',
    },
  },
  {
    key: 'online_players',
    href: '/start/play-online',
    accent: 'cyan',
    badge: {
      en: '3-Hand EV Quiz + Freerolls',
      es: 'Quiz EV + Freerolls Diarios',
      pt: 'Quiz EV + Freerolls Diarios',
    },
    title: {
      en: 'Test Your EV And Play Online',
      es: 'Prueba Tu EV Y Juega Online',
      pt: 'Teste Seu EV E Jogue Online',
    },
    desc: {
      en: 'Take The 3-Hand NLH And PLO EV Decision Spot Quiz, Unlock Your No-Cost Daily Freeroll Pass, And Earn Bonus Hand Review Credits.',
      es: 'Completa El Quiz De 3 Manos NLH Y PLO, Desbloquea Tu Pase A Freerolls Diarios Sin Costo De Entrada Y Gana Revisiones De Manos.',
      pt: 'Resolva O Quiz De 3 Maos NLH E PLO, Desbloqueie Seu Passe Para Freerolls Diarios Sem Custo De Entrada E Ganhe Revisoes De Maos.',
    },
    cta: {
      en: 'Start 3-Hand EV Quiz',
      es: 'Iniciar Quiz De 3 Manos',
      pt: 'Iniciar Quiz De 3 Maos',
    },
  },
  {
    key: 'casino_vendors',
    href: '/start/casino-vendor',
    accent: 'cyan',
    badge: {
      en: 'Partner Fleet + Bar Leagues',
      es: 'Proveedores De Eventos Y Ligas',
      pt: 'Eventos De Cassino E Ligas De Bar',
    },
    title: {
      en: 'Casino Party Rentals And Bar Leagues',
      es: 'Alquiler De Mesas Y Ligas De Bar',
      pt: 'Aluguel De Mesas E Ligas De Bar',
    },
    desc: {
      en: 'Size Multi-Table Fleets From 1 To 40 Tables, Calculate Dealers And Chip Cases, And Print Co-Branded QR Table-Tents With Your Company Name.',
      es: 'Calcula Flotas De 1 A 40 Mesas, Crupieres Y Maletines De Fichas, E Imprime Carpas QR Co-Brandeadas Con El Nombre De Tu Empresa.',
      pt: 'Dimensione Frotas De 1 A 40 Mesas, Dealers E Maletas De Fichas, E Imprima Cartoes QR Co-Branded Com A Marca Da Sua Empresa.',
    },
    cta: {
      en: 'Open Vendor Fleet Calculator',
      es: 'Abrir Calculadora De Flota',
      pt: 'Abrir Calculadora De Frota',
    },
  },
  {
    key: 'college_corporate',
    href: '/start/campus-league',
    accent: 'emerald',
    badge: {
      en: 'University + Team Nights',
      es: 'Clubes Universitarios Y Equipos',
      pt: 'Clubes Universitarios E Empresas',
    },
    title: {
      en: 'Campus Clubs And Corporate Poker Nights',
      es: 'Clubes Universitarios Y Noches De Empresa',
      pt: 'Clubes Universitarios E Noites Corporativas',
    },
    desc: {
      en: 'Preview Semester Points Leaderboards With Square-Root Field Formulas, Run 2.5-Hour Weeknight Turbo Clocks, And Bridge To Online Tables.',
      es: 'Calcula Rankings Semestrales De Puntos, Ejecuta Relojes Turbo De 2.5 Horas Entre Semana Y Conecta Mesas Privadas Online.',
      pt: 'Simule Rankings Semestrais De Pontos, Rode Relogios Turbo De 2.5 Horas Durante A Semana E Conecte Mesas Privadas Online.',
    },
    cta: {
      en: 'Launch Campus League Planner',
      es: 'Abrir Suite Universitaria',
      pt: 'Abrir Suite Universitaria',
    },
  },
  {
    key: 'bar_leagues',
    href: '/start/bar-league',
    accent: 'cyan',
    badge: {
      en: 'Pub Poker + Season Points',
      es: 'Ligas De Bar + Ranking',
      pt: 'Ligas De Bar + Ranking',
    },
    title: {
      en: 'Start A Free Bar Or Pub Poker League',
      es: 'Inicia Una Liga De Poker En Bares',
      pt: 'Crie Uma Liga De Poker Em Bares',
    },
    desc: {
      en: 'Pitch Sports Bars With Nightly F&B Tab Revenue Projections, Run 2.5-Hour 4K Bar TV Clocks, And Track Multi-Week Season Points Standings.',
      es: 'Presenta Proyecciones De Ventas A Bares, Proyecta Relojes De 2.5 Horas En TV 4K Y Calcula Rankings De Temporada Automaticamente.',
      pt: 'Apresente Projecoes De Consumo A Bares, Rode Relogios De 2.5 Horas Em TV 4K E Acompanhe O Ranking De Temporada Automaticamente.',
    },
    cta: {
      en: 'Open Bar League Planner',
      es: 'Abrir Suite Para Bares',
      pt: 'Abrir Suite Para Bares',
    },
  },
];

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const START_HUB_FAQS = [
  {
    question: 'Are Smarter.Poker Tournament Clocks And QR Table-Tents Free For Hosts And Nonprofits?',
    answer: 'Yes. Home Game Hosts, Charity Fundraiser Chairs, Bar Leagues, And Campus Organizers Can Run Live TV Blind Clocks And Print QR Table-Tents At No Cost.',
  },
  {
    question: 'Do Players Need To Download An App To Scan A Table QR Code?',
    answer: 'No App Download Is Needed. Scanning Opens The Synchronized Mobile Pocket Blind Clock And Seat Check-In Directly In Any Smartphone Browser Or SMS App.',
  },
];

export default function StartHubPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
  }, [router.isReady, router.query.lang]);

  const copy = GROWTH_UI_COPY[lang] || GROWTH_UI_COPY.en;

  const preservedParams = useMemo(() => {
    const params = new URLSearchParams();
    if (router.isReady) {
      const keys = [
        'ref',
        'city',
        'venue',
        'dealer',
        'utm_source',
        'utm_medium',
        'utm_campaign',
        'utm_content',
      ];
      for (const k of keys) {
        const val = router.query[k];
        if (typeof val === 'string' && val.trim()) {
          params.set(k, val.trim());
        }
      }
    }
    if (lang === 'es' || lang === 'pt') {
      params.set('lang', lang);
    }
    return params.toString();
  }, [router.isReady, router.query, lang]);

  const buildHref = (baseHref) => {
    if (!preservedParams) return baseHref;
    const sep = baseHref.includes('?') ? '&' : '?';
    return `${baseHref}${sep}${preservedParams}`;
  };

  const selectLanguage = (nextCode) => {
    const norm = normalizeGrowthLang(nextCode);
    setLang(norm);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (norm === 'es' || norm === 'pt') nextQuery.lang = norm;
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const pageTitle =
    lang === 'es'
      ? 'Relojes Y Suite De Eventos Poker | Smarter.Poker'
      : lang === 'pt'
        ? 'Relogios E Suite De Eventos Poker | Smarter.Poker'
        : 'Poker Event Clocks And Host Tools | Smarter.Poker';

  const pageDesc =
    lang === 'es'
      ? 'Herramientas Sin Costo Para Partidas En Casa, Torneos Beneficos, Proveedores De Casino, Ligas Universitarias, Salas De Poker Y Freerolls Diarios.'
      : lang === 'pt'
        ? 'Ferramentas Sem Custo Para Home Games, Torneios Beneficentes, Eventos De Cassino, Ligas Universitarias, Clubes De Poker E Freerolls Diarios.'
        : 'No-Cost Poker Event Tools, Live TV Blind Clocks, Chip Breakdown Calculators, 50-State Charity Guides, Listed Room Claims, And Daily Freerolls.';

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker Multi-Vertical Host, Club & Charity Suite',
        description: pageDesc,
        canonicalPath: '/start/hub',
        faqs: START_HUB_FAQS,
      }),
    [pageDesc]
  );

  return (
    <>
      <Head>
        <title>Poker Organizer &amp; Host Hub | Smarter.Poker</title>
        <meta name="description" content={pageDesc} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://smarter.poker/start/hub" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at 15% 0%, rgba(16, 185, 129, 0.14), transparent 42%), radial-gradient(circle at 85% 10%, rgba(0, 212, 255, 0.12), transparent 40%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
              paddingBottom: '20px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Link
              href="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                minHeight: '48px',
                textDecoration: 'none',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '18px',
                letterSpacing: '0.4px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #10b981, #00d4ff)',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '16px',
                }}
              >
                SP
              </span>
              <span>Smarter.Poker</span>
            </Link>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Link
                href="/freerolls"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(0, 212, 255, 0.38)',
                  background: 'rgba(0, 212, 255, 0.1)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontSize: '13.5px',
                  fontWeight: 800,
                }}
              >
                {lang === 'es' ? 'Freerolls Diarios' : lang === 'pt' ? 'Freerolls Diarios' : 'Daily Freerolls'}
              </Link>

              <div
                role="group"
                aria-label="Select Language"
                style={{
                  display: 'inline-flex',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: '#111827',
                  padding: '3px',
                  gap: '4px',
                }}
              >
                {LANG_OPTIONS.map((opt) => {
                  const active = lang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => selectLanguage(opt.code)}
                      style={{
                        minHeight: '38px',
                        padding: '0 12px',
                        borderRadius: '9px',
                        border: 'none',
                        background: active ? '#00d4ff' : 'transparent',
                        color: active ? '#070b14' : '#cbd5e1',
                        fontSize: '13px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </header>

          <section style={{ textAlign: 'center', padding: '34px 8px 26px', maxWidth: '860px', margin: '0 auto' }}>
            <div
              style={{
                display: 'inline-block',
                padding: '6px 14px',
                borderRadius: '999px',
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#34d399',
                fontSize: '12px',
                fontWeight: 800,
                letterSpacing: '1.2px',
                textTransform: 'uppercase',
                marginBottom: '14px',
              }}
            >
              {copy.hubBadge}
            </div>

            <h1
              style={{
                margin: '0 0 14px',
                fontSize: 'clamp(28px, 5vw, 44px)',
                lineHeight: 1.15,
                fontWeight: 900,
                color: '#ffffff',
              }}
            >
              {copy.hubHeadline}
            </h1>

            <p
              style={{
                margin: '0 auto',
                fontSize: '16px',
                lineHeight: 1.6,
                color: '#cbd5e1',
                maxWidth: '720px',
              }}
            >
              {copy.hubSubtitle}
            </p>
          </section>

          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
              gap: '18px',
              marginTop: '10px',
            }}
          >
            {VERTICAL_CARDS.map((card) => {
              const cfg = VERTICAL_CONFIG[card.key];
              const isCyan = card.accent === 'cyan';
              const verticalLabel =
                lang === 'es' ? cfg?.labelEs : lang === 'pt' ? cfg?.labelPt : cfg?.label;
              return (
                <Link
                  key={card.key}
                  href={buildHref(card.href)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    background: 'rgba(17, 24, 39, 0.94)',
                    border: `1px solid ${isCyan ? 'rgba(0, 212, 255, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`,
                    borderRadius: '18px',
                    padding: '24px 22px',
                    textDecoration: 'none',
                    color: '#f8fafc',
                    boxShadow: '0 18px 40px rgba(0, 0, 0, 0.42)',
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '14px',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '5px 11px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 800,
                          background: isCyan ? 'rgba(0, 212, 255, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                          color: isCyan ? '#38bdf8' : '#34d399',
                        }}
                      >
                        {card.badge[lang] || card.badge.en}
                      </span>
                      {verticalLabel ? (
                        <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>
                          {verticalLabel}
                        </span>
                      ) : null}
                    </div>

                    <h2
                      style={{
                        margin: '0 0 10px',
                        fontSize: '21px',
                        lineHeight: 1.25,
                        fontWeight: 800,
                        color: '#ffffff',
                      }}
                    >
                      {card.title[lang] || card.title.en}
                    </h2>

                    <p
                      style={{
                        margin: '0 0 22px',
                        fontSize: '14.5px',
                        lineHeight: 1.55,
                        color: '#cbd5e1',
                      }}
                    >
                      {card.desc[lang] || card.desc.en}
                    </p>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      borderRadius: '12px',
                      background: isCyan
                        ? 'linear-gradient(135deg, #00d4ff, #38bdf8)'
                        : 'linear-gradient(135deg, #10b981, #34d399)',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '15px',
                      padding: '0 16px',
                    }}
                  >
                    {card.cta[lang] || card.cta.en}
                  </div>
                </Link>
              );
            })}
          </section>

          {/* 50-STATE CHARITY POKER GUIDE + EMBED WIDGETS CALLOUT */}
          <section
            style={{
              marginTop: '28px',
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.28)',
              borderRadius: '18px',
              padding: '22px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
            }}
          >
            <div style={{ maxWidth: '660px' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                {lang === 'es'
                  ? 'Referencia Educativa De 50 Estados + DC'
                  : lang === 'pt'
                    ? 'Guia Educativo Dos 50 Estados + DC'
                    : '50-State + DC Nonprofit Organizer Reference'}
              </div>
              <h2 style={{ margin: '6px 0 6px', fontSize: '20px', fontWeight: 900, color: '#ffffff' }}>
                {lang === 'es'
                  ? 'Guia Estatal Para Torneos De Poker Beneficos Y Clubes Sociales'
                  : lang === 'pt'
                    ? 'Guia Estadual Para Torneios De Poker Beneficentes E Eventos'
                    : '50-State Charity Poker Organizer Guide And Agency Directory'}
              </h2>
              <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                {lang === 'es'
                  ? 'Consulta Enlaces Oficiales De Agencias Estatales Y Formatos De Premios Recomendados Antes De Publicar Tu Torneo.'
                  : lang === 'pt'
                    ? 'Consulte Orgaos Oficiais De Cada Estado E Formatos Recomendados De Premiacao Antes De Abrir Inscricoes.'
                    : 'Review Official State Charitable Gaming Agency Links, Permit Checklists, And Recommended Cash Vs Donated Prize Formats.'}
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link
                href="/guides/charity-poker-by-state"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  background: '#00d4ff',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontSize: '14.5px',
                  fontWeight: 900,
                }}
              >
                {lang === 'es'
                  ? 'Ver Guia De 50 Estados'
                  : lang === 'pt'
                    ? 'Abrir Guia Dos 50 Estados'
                    : 'Browse 50-State Charity Guide'}
              </Link>

              <Link
                href="/embed/home-game-clock"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#e2e8f0',
                  textDecoration: 'none',
                  fontSize: '14px',
                  fontWeight: 700,
                }}
              >
                {lang === 'es'
                  ? 'Widgets Para Tu Web'
                  : lang === 'pt'
                    ? 'Widgets Para Seu Site'
                    : 'Embed Clock Widget'}
              </Link>
            </div>
          </section>


          <div style={{ marginTop: '28px' }}><FaqSection faqs={START_HUB_FAQS} /></div>
          <footer
            style={{
              marginTop: '32px',
              textAlign: 'center',
              fontSize: '13px',
              color: '#94a3b8',
              lineHeight: 1.6,
            }}
          >
            {lang === 'es'
              ? 'Smarter.Poker Ofrece Relojes De Torneo, Calculadoras De Fichas, Directorio De Salas De Poker Y Freerolls Sin Costo De Entrada.'
              : lang === 'pt'
                ? 'Smarter.Poker Oferece Relogios De Torneio, Calculadoras De Fichas, Diretorio De Salas De Poker E Freerolls Sem Custo De Entrada.'
                : 'Smarter.Poker Provides Event Management Tools, Tournament Blind Clocks, Listed Poker Room Directories, And Free-Entry Freerolls.'}
          </footer>
        </div>
      </div>
    </>
  );
}
