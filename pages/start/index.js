import React, { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { VERTICAL_CONFIG } from '../../src/lib/growth/pokerLeadEngine.mjs';

const PRIMARY_CARDS = [
  {
    key: 'home_games',
    href: '/start/home-game',
    badgeEn: '100% Free Host Suite',
    badgeEs: 'Suite Gratis Para Anfitriones',
    titleEn: 'Run A Better Home Poker Game',
    titleEs: 'Organiza Tu Partida De Poker En Casa',
    descEn:
      'Interactive Chip Breakdown Calculator, Live Full-Screen TV Tournament Blind Clock, Printable QR Table-Tent, And Two-Way SMS Seat Waitlist.',
    descEs:
      'Calculadora Interactiva De Fichas, Reloj De Torneo En Pantalla Completa Para TV, Codigo QR Imprimible De Mesa Y Lista De Espera Por SMS.',
    ctaEn: 'Launch Free Home Game Clock',
    ctaEs: 'Abrir Reloj Gratis De Partida',
    accent: '#10b981',
  },
  {
    key: 'poker_clubs',
    href: '/start/poker-club',
    badgeEn: 'Live Room Directory + Floor OS',
    badgeEs: 'Directorio Verificado + Consola De Sala',
    titleEn: 'Claim Your Poker Club Or Card Room',
    titleEs: 'Reclama Tu Club O Sala De Poker',
    descEn:
      'Check Live Local Player Demand Signals In Your City, Claim Your Verified Poker Room Listing, And Demo Club Commander iPad Waitlist Tools.',
    descEs:
      'Consulta La Demanda Local De Jugadores En Tu Ciudad, Verifica Tu Sala De Poker Y Prueba La Lista De Espera Club Commander En iPad.',
    ctaEn: 'Check Local Player Demand',
    ctaEs: 'Ver Demanda De Jugadores',
    accent: '#f59e0b',
  },
  {
    key: 'charities',
    href: '/start/charity-poker',
    badgeEn: 'Nonprofit Night-In-A-Box',
    badgeEs: 'Kit Gratis Para Torneo Benefico',
    titleEn: 'Plan A Charity Poker Fundraiser',
    titleEs: 'Planifica Un Torneo De Poker Benefico',
    descEn:
      'Model Net Charity Proceeds And Table Sponsorship Tiers, Generate A Guaranteed 3.5-Hour Blind Structure, And Publish A Public Donor RSVP Page.',
    descEs:
      'Calcula Recaudacion Neta Y Patrocinios De Mesa, Genera Una Estructura De Ciegas De 3.5 Horas Y Publica Tu Pagina De Registro Y Patrocinadores.',
    ctaEn: 'Open Charity Fundraiser Planner',
    ctaEs: 'Abrir Planificador Benefico',
    accent: '#10b981',
  },
  {
    key: 'online_players',
    href: '/start/play-online',
    badgeEn: 'GTO Quiz + Daily Freerolls',
    badgeEs: 'Quiz EV + Freerolls Diarios',
    titleEn: 'Test Your EV And Play Free Online',
    titleEs: 'Prueba Tu EV Y Juega Gratis Online',
    descEn:
      'Take The 3-Hand NLH And PLO EV Decision Spot Quiz, Unlock Your Free Daily Freeroll Pass, And Claim Bonus Jarvis AI Hand Reviews.',
    descEs:
      'Completa El Quiz De 3 Manos NLH Y PLO, Desbloquea Tu Pase Gratis A Freerolls Diarios Y Gana Revisiones De Manos Con Jarvis AI.',
    ctaEn: 'Start 3-Hand EV Quiz',
    ctaEs: 'Iniciar Quiz De 3 Manos',
    accent: '#f59e0b',
  },
];

const PARTNER_PILLS = [
  {
    key: 'college_corporate',
    href: '/start/home-game?mode=campus',
    labelEn: 'Campus And Corporate Poker Clubs',
    labelEs: 'Clubes Universitarios Y Corporativos',
  },
  {
    key: 'casino_vendors',
    href: '/start/charity-poker?mode=vendor',
    labelEn: 'Casino Event Vendors And Bar Leagues',
    labelEs: 'Proveedores De Eventos Y Ligas De Bar',
  },
];

export default function StartHubPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') {
      setLang('es');
    } else if (router.query.lang === 'en') {
      setLang('en');
    }
  }, [router.isReady, router.query.lang]);

  const isEs = lang === 'es';

  const preservedParams = useMemo(() => {
    const params = new URLSearchParams();
    if (router.isReady) {
      const keys = ['ref', 'city', 'venue', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
      for (const k of keys) {
        const val = router.query[k];
        if (typeof val === 'string' && val.trim()) {
          params.set(k, val.trim());
        }
      }
    }
    if (isEs) {
      params.set('lang', 'es');
    }
    return params.toString();
  }, [router.isReady, router.query, isEs]);

  const buildHref = (baseHref) => {
    if (!preservedParams) return baseHref;
    const sep = baseHref.includes('?') ? '&' : '?';
    return `${baseHref}${sep}${preservedParams}`;
  };

  const toggleLanguage = () => {
    const nextLang = isEs ? 'en' : 'es';
    setLang(nextLang);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (nextLang === 'es') nextQuery.lang = 'es';
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const pageTitle = isEs
    ? 'Herramientas Gratis De Torneos, Reloj De Ciegas Y Directorio De Clubes | Smarter.Poker'
    : 'Free Poker Tournament Clock, Chip Calculator, And Verified Club Tools | Smarter.Poker';
  const pageDesc = isEs
    ? 'Software 100% Gratis Para Partidas En Casa, Torneos Beneficos, Clubes De Poker Verificados, Entrenamiento GTO Y Freerolls.'
    : '100% Free Poker Event Software, Live TV Blind Clocks, Chip Calculators, Verified Club Directories, GTO AI Training, And Free-Entry Freerolls.';

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={pageDesc} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at 15% 0%, rgba(16, 185, 129, 0.14), transparent 42%), radial-gradient(circle at 85% 10%, rgba(245, 158, 11, 0.12), transparent 40%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: '1060px', margin: '0 auto' }}>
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
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '16px',
                }}
              >
                SP
              </span>
              <span>Smarter.Poker</span>
            </Link>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Link
                href="/freerolls"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  background: 'rgba(245, 158, 11, 0.1)',
                  color: '#fcd34d',
                  textDecoration: 'none',
                  fontSize: '14px',
                  fontWeight: 700,
                }}
              >
                {isEs ? 'Freerolls Gratis' : 'Free Freerolls'}
              </Link>

              <button
                type="button"
                onClick={toggleLanguage}
                aria-label="Toggle Language English Or Spanish"
                style={{
                  minHeight: '48px',
                  minWidth: '88px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  background: '#111827',
                  color: '#f8fafc',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isEs ? 'EN / ES (ES)' : 'EN / ES (EN)'}
              </button>
            </div>
          </header>

          <section style={{ textAlign: 'center', padding: '36px 8px 28px', maxWidth: '820px', margin: '0 auto' }}>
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
                letterSpacing: '1.4px',
                textTransform: 'uppercase',
                marginBottom: '16px',
              }}
            >
              {isEs
                ? 'Software 100% Gratis Para Eventos Y Entrenamiento De Poker'
                : '100% Free Poker Event Software, Directories, And GTO Training'}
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
              {isEs
                ? 'Elige Tu Suite Gratis De Poker En Segundos'
                : 'Choose Your Free Smarter.Poker Setup In Seconds'}
            </h1>

            <p
              style={{
                margin: '0 auto',
                fontSize: '16px',
                lineHeight: 1.6,
                color: '#cbd5e1',
                maxWidth: '680px',
              }}
            >
              {isEs
                ? 'Relojes De Torneo Para TV, Calculadoras De Fichas, Codigos QR Imprimibles Para Mesas, Directorio Verificado De Salas Y Entrenamiento Con Inteligencia Artificial.'
                : 'Instant TV Tournament Blind Clocks, Chip Breakdown Calculators, Printable Table-Tent QR Check-Ins, Verified Poker Room Claims, And Free Daily Freerolls.'}
            </p>
          </section>

          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '18px',
              marginTop: '12px',
            }}
          >
            {PRIMARY_CARDS.map((card) => {
              const cfg = VERTICAL_CONFIG[card.key];
              const isGold = card.accent === '#f59e0b';
              return (
                <Link
                  key={card.key}
                  href={buildHref(card.href)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    background: 'rgba(17, 24, 39, 0.92)',
                    border: `1px solid ${isGold ? 'rgba(245, 158, 11, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`,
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
                          background: isGold ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                          color: isGold ? '#fbbf24' : '#34d399',
                        }}
                      >
                        {isEs ? card.badgeEs : card.badgeEn}
                      </span>
                      {cfg ? (
                        <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>
                          {isEs ? cfg.labelEs : cfg.label}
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
                      {isEs ? card.titleEs : card.titleEn}
                    </h2>

                    <p
                      style={{
                        margin: '0 0 22px',
                        fontSize: '14.5px',
                        lineHeight: 1.55,
                        color: '#cbd5e1',
                      }}
                    >
                      {isEs ? card.descEs : card.descEn}
                    </p>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      borderRadius: '12px',
                      background: isGold
                        ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                        : 'linear-gradient(135deg, #10b981, #059669)',
                      color: '#070b14',
                      fontWeight: 800,
                      fontSize: '15px',
                      padding: '0 16px',
                    }}
                  >
                    {isEs ? card.ctaEs : card.ctaEn}
                  </div>
                </Link>
              );
            })}
          </section>

          <section
            style={{
              marginTop: '28px',
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '20px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#fbbf24', textTransform: 'uppercase' }}>
                {isEs ? 'Modos Especiales Co-Brandeados' : 'Specialized Partner And Campus Modes'}
              </div>
              <div style={{ fontSize: '14px', color: '#cbd5e1', marginTop: '4px' }}>
                {isEs
                  ? 'Configuraciones Gratis Para Clubes Universitarios, Empresas, Ligas De Bar Y Alquiler De Mesas.'
                  : 'Free Dedicated Presets For University Poker Clubs, Team Events, Bar Leagues, And Casino Party Vendors.'}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              {PARTNER_PILLS.map((pill) => (
                <Link
                  key={pill.key}
                  href={buildHref(pill.href)}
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
                  {isEs ? pill.labelEs : pill.labelEn}
                </Link>
              ))}
            </div>
          </section>

          <footer
            style={{
              marginTop: '32px',
              textAlign: 'center',
              fontSize: '13px',
              color: '#94a3b8',
              lineHeight: 1.6,
            }}
          >
            {isEs
              ? 'Smarter.Poker Ofrece Software 100% Gratis De Gestion De Torneos, Relojes De Ciegas, Directorios De Salas Y Entrenamiento GTO.'
              : 'Smarter.Poker Provides 100% Free Event Management Software, Blind Clocks, Verified Club Directories, GTO Training, And Free-Entry Freerolls.'}
          </footer>
        </div>
      </div>
    </>
  );
}
