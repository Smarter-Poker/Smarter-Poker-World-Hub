import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthConversionBridge from '../GrowthConversionBridge';
import {
  GROWTH_UI_COPY,
  VERTICAL_CONFIG,
  normalizeGrowthLang,
} from '../../../lib/growth/pokerLeadEngine.mjs';

const PRESERVED_QUERY_KEYS = [
  'ref',
  'ref_player',
  'ref_handle',
  'city',
  'state',
  'lang',
  'venue',
  'q',
  'dealer',
  'creator',
  'partner',
  'cobrand',
  'org',
  'title',
  'tables',
  'players',
  'buyIn',
  'format',
  'clone',
  'ct',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
];

const VERTICAL_CARDS = [
  {
    key: 'home_games',
    href: '/start/home-game',
    cobalt: false,
    badge: { en: 'No-Cost Host Suite', es: 'Suite Para Anfitriones', pt: 'Suite Para Anfitrioes' },
    title: { en: 'Run A Better Home Poker Game', es: 'Organiza Tu Partida En Casa', pt: 'Organize Seu Home Game De Poker' },
    desc: {
      en: 'Interactive Chip Breakdown Calculator, Offline-Ready Live TV Blind Clock, Synchronized Mobile Pocket Clocks, And Two-Way SMS Seat Waitlists.',
      es: 'Calculadora De Fichas, Reloj De Torneo Para TV, Reloj De Bolsillo Sincronizado Y Lista De Espera Por SMS.',
      pt: 'Calculadora De Fichas, Relogio De Torneio Para TV, Relogio De Bolso Sincronizado E Lista De Espera Por SMS.',
    },
    cta: { en: 'Launch Home Game Clock', es: 'Abrir Reloj De Partida', pt: 'Abrir Relogio De Home Game' },
  },
  {
    key: 'poker_clubs',
    href: '/start/poker-club',
    cobalt: true,
    badge: { en: 'Room Directory + Floor OS', es: 'Directorio + Consola De Sala', pt: 'Diretorio + Console De Salao' },
    title: { en: 'Claim Your Poker Club Or Card Room', es: 'Reclama Tu Club O Sala De Poker', pt: 'Reivindique Seu Clube Ou Sala De Poker' },
    desc: {
      en: 'Check Live Local Player Demand Signals In Your City, Claim Your Poker Room Directory Listing, And Demo Personalized Club Commander Floor Tools.',
      es: 'Consulta La Demanda Local De Jugadores En Tu Ciudad, Reclama Tu Perfil En El Directorio Y Prueba Club Commander.',
      pt: 'Veja Sinais De Demanda Local Na Sua Cidade, Reivindique Seu Clube No Diretorio E Teste O Club Commander.',
    },
    cta: { en: 'Check Local Player Demand', es: 'Ver Demanda De Jugadores', pt: 'Ver Demanda De Jogadores' },
  },
  {
    key: 'charities',
    href: '/start/charity-poker',
    cobalt: false,
    badge: { en: 'Nonprofit Night-In-A-Box', es: 'Kit Para Torneo Benefico', pt: 'Kit Para Torneio Beneficente' },
    title: { en: 'Plan A Charity Poker Fundraiser', es: 'Planifica Un Torneo De Poker Benefico', pt: 'Planeje Um Torneio De Poker Beneficente' },
    desc: {
      en: 'Model Cash Or Donated Prize-In-Kind Proceeds, Print Board Approval Packets, Run A 3.5-Hour Projector Clock, And Publish A Public Sponsor Page.',
      es: 'Calcula Recaudacion O Premios Donados, Imprime Paquetes De Junta, Usa El Reloj De 3.5 Horas Y Publica Tu Pagina.',
      pt: 'Simule Arrecadacao Ou Premios Doados, Imprima Pacotes De Diretoria, Use O Relogio De 3.5 Horas E Publique Sua Pagina.',
    },
    cta: { en: 'Open Charity Fundraiser Planner', es: 'Abrir Planificador Benefico', pt: 'Abrir Planejador Beneficente' },
  },
  {
    key: 'bar_leagues',
    href: '/start/bar-league',
    cobalt: true,
    badge: { en: 'Pub Poker + Season Points', es: 'Ligas De Bar + Ranking', pt: 'Ligas De Bar + Ranking' },
    title: { en: 'Start A No-Cost Bar Or Pub Poker League', es: 'Inicia Una Liga De Poker En Bares', pt: 'Crie Uma Liga De Poker Em Bares' },
    desc: {
      en: 'Print Bar Owner F&B Revenue Proposals, Run 2.5-Hour 4K Bar TV Clocks, Balance Multi-Table Walk-Ins, And Track Season Points Standings.',
      es: 'Imprime Propuestas De Ventas Para Bares, Proyecta Relojes De 2.5 Horas En TV 4K Y Calcula Rankings De Temporada.',
      pt: 'Imprima Propostas De Consumo Para Bares, Rode Relogios De 2.5 Horas Em TV 4K E Acompanhe O Ranking De Temporada.',
    },
    cta: { en: 'Open Bar League Planner', es: 'Abrir Suite Para Bares', pt: 'Abrir Suite Para Bares' },
  },
  {
    key: 'online_players',
    href: '/start/play-online',
    cobalt: true,
    badge: { en: '3-Hand EV Quiz + Freerolls', es: 'Quiz EV + Freerolls Diarios', pt: 'Quiz EV + Freerolls Diarios' },
    title: { en: 'Test Your EV And Play Online', es: 'Prueba Tu EV Y Juega Online', pt: 'Teste Seu EV E Jogue Online' },
    desc: {
      en: 'Take The 3-Hand NLH And PLO EV Decision Spot Quiz, Unlock Your No-Cost Daily Freeroll Pass, And Earn Bonus Hand Review Credits.',
      es: 'Completa El Quiz De 3 Manos NLH Y PLO, Desbloquea Tu Pase A Freerolls Diarios Sin Costo Y Gana Revisiones De Manos.',
      pt: 'Resolva O Quiz De 3 Maos NLH E PLO, Desbloqueie Seu Passe Para Freerolls Diarios Sem Custo E Ganhe Revisoes De Maos.',
    },
    cta: { en: 'Start 3-Hand EV Quiz', es: 'Iniciar Quiz De 3 Manos', pt: 'Iniciar Quiz De 3 Maos' },
  },
  {
    key: 'casino_vendors',
    href: '/start/casino-vendor',
    cobalt: false,
    badge: { en: 'Partner Fleet + Rentals', es: 'Proveedores De Eventos', pt: 'Eventos De Cassino' },
    title: { en: 'Casino Party Rentals And Event Fleets', es: 'Alquiler De Mesas Para Eventos', pt: 'Aluguel De Mesas Para Eventos' },
    desc: {
      en: 'Size Multi-Table Fleets From 1 To 40 Tables, Calculate Dealers And Chip Cases, And Print Co-Branded QR Table-Tents With Your Company Name.',
      es: 'Calcula Flotas De 1 A 40 Mesas, Crupieres Y Maletines De Fichas, E Imprime Carpas QR Co-Brandeadas Con Tu Marca.',
      pt: 'Dimensione Frotas De 1 A 40 Mesas, Dealers E Maletas De Fichas, E Imprima Cartoes QR Co-Branded Com Sua Marca.',
    },
    cta: { en: 'Open Vendor Fleet Calculator', es: 'Abrir Calculadora De Flota', pt: 'Abrir Calculadora De Frota' },
  },
  {
    key: 'college_corporate',
    href: '/start/campus-league',
    cobalt: false,
    badge: { en: 'University + Team Nights', es: 'Clubes Universitarios Y Equipos', pt: 'Clubes Universitarios E Empresas' },
    title: { en: 'Campus Clubs And Corporate Poker Nights', es: 'Clubes Universitarios Y Noches De Empresa', pt: 'Clubes Universitarios E Noites Corporativas' },
    desc: {
      en: 'Preview Semester Points Leaderboards With Square-Root Field Formulas, Run 2.5-Hour Weeknight Turbo Clocks, And Bridge To Online Tables.',
      es: 'Calcula Rankings Semestrales De Puntos, Ejecuta Relojes Turbo De 2.5 Horas Entre Semana Y Conecta Mesas Online.',
      pt: 'Simule Rankings Semestrais De Pontos, Rode Relogios Turbo De 2.5 Horas Durante A Semana E Conecte Mesas Online.',
    },
    cta: { en: 'Launch Campus League Planner', es: 'Abrir Suite Universitaria', pt: 'Abrir Suite Universitaria' },
  },
  {
    key: 'creators',
    href: '/start/creator',
    cobalt: true,
    badge: { en: 'Streamers + Chat Bot + OBS', es: 'Streamers + Bot De Chat + OBS', pt: 'Streamers + Bot De Chat + OBS' },
    title: { en: 'Poker Creator And Streamer Partner Kit', es: 'Kit Para Creadores Y Streamers De Poker', pt: 'Kit Para Criadores E Streamers De Poker' },
    desc: {
      en: 'Plan Multi-Table Viewer Sub-Game Nights, Preview Live !Odds And !Hand Streamer Bot Commands, And Unlock OBS 4K Clocks Plus CREATOR Referral Links.',
      es: 'Organiza Torneos Con Suscriptores, Configura Comandos !Odds En Tu Chat Y Activa Relojes OBS 4K Con Codigo De Creador.',
      pt: 'Organize Torneios Com Inscritos, Configure Comandos !Odds No Chat E Ative Relogios OBS 4K Com Codigo De Criador.',
    },
    cta: { en: 'Open Creator Partner Kit', es: 'Abrir Kit De Creador', pt: 'Abrir Kit De Criador' },
  },
];

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const S = {
  hdr: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', paddingBottom: '18px', borderBottom: '1px solid rgba(148, 184, 224, 0.22)' },
  brand: { display: 'inline-flex', alignItems: 'center', gap: '10px', minHeight: '46px', textDecoration: 'none', color: '#f8fafc', fontWeight: 800, fontSize: '18px' },
  logo: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '10px', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '15px' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 285px), 1fr))', gap: '18px', marginTop: '14px' },
  card: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#081121', border: '1px solid rgba(148, 184, 224, 0.28)', borderRadius: '16px', padding: '22px 20px', textDecoration: 'none', color: '#f8fafc' },
  banner: { marginTop: '24px', background: '#0c192e', border: '1px solid rgba(56, 189, 248, 0.34)', borderRadius: '16px', padding: '20px 22px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px' },
  btnCobalt: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '46px', padding: '0 18px', borderRadius: '12px', background: '#1d4ed8', color: '#f8fafc', textDecoration: 'none', fontSize: '14px', fontWeight: 900 },
  btnSteel: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '46px', padding: '0 16px', borderRadius: '12px', border: '1px solid rgba(148, 184, 224, 0.32)', background: '#081121', color: '#cbd5e1', textDecoration: 'none', fontSize: '13.5px', fontWeight: 800 },
};

export default function StartHubClient({ initialLang = 'en' }) {
  const router = useRouter();
  const [lang, setLang] = useState(normalizeGrowthLang(initialLang));

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang) {
      setLang(normalizeGrowthLang(router.query.lang));
    }
  }, [router.isReady, router.query.lang]);

  const copy = GROWTH_UI_COPY[lang] || GROWTH_UI_COPY.en;
  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const preservedParams = useMemo(() => {
    const params = new URLSearchParams();
    if (router.isReady) {
      for (const k of PRESERVED_QUERY_KEYS) {
        const val = router.query[k];
        if (typeof val === 'string' && val.trim()) params.set(k, val.trim());
      }
    }
    if (lang === 'es' || lang === 'pt') params.set('lang', lang);
    else if (params.get('lang')) params.set('lang', lang);
    return params.toString();
  }, [router.isReady, router.query, lang]);

  const buildHref = (baseHref) =>
    !preservedParams ? baseHref : `${baseHref}${baseHref.includes('?') ? '&' : '?'}${preservedParams}`;

  const selectLanguage = (nextCode) => {
    const norm = normalizeGrowthLang(nextCode);
    setLang(norm);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (norm === 'es' || norm === 'pt') nextQuery.lang = norm;
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  return (
    <div>
      <GrowthConversionBridge />
      <header style={S.hdr}>
        <Link href="/" style={S.brand}>
          <span style={S.logo}>SP</span>
          <span>Smarter.Poker</span>
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Link href={buildHref('/leagues')} style={S.btnSteel}>
            {tr('Public Poker Leagues', 'Ligas Publicas De Poker', 'Ligas Publicas De Poker')}
          </Link>
          <Link href={buildHref('/charity')} style={S.btnSteel}>
            {tr('Public Charity & Bar Events', 'Eventos Beneficos Y Bares', 'Eventos Beneficentes E Bares')}
          </Link>
          <Link href="/freerolls" style={S.btnSteel}>
            {tr('Daily Freerolls', 'Freerolls Diarios', 'Freerolls Diarios')}
          </Link>
          <div
            role="group"
            aria-label="Select Language"
            style={{ display: 'inline-flex', borderRadius: '12px', border: '1px solid rgba(148, 184, 224, 0.28)', background: '#081121', padding: '3px', gap: '4px' }}
          >
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => selectLanguage(opt.code)}
                style={{
                  minHeight: '38px',
                  padding: '0 11px',
                  borderRadius: '9px',
                  border: 'none',
                  background: lang === opt.code ? '#1d4ed8' : 'transparent',
                  color: '#f8fafc',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <section style={{ textAlign: 'center', padding: '30px 8px 18px', maxWidth: '860px', margin: '0 auto' }}>
        <div
          style={{
            display: 'inline-block',
            padding: '5px 14px',
            borderRadius: '999px',
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#38bdf8',
            fontSize: '12px',
            fontWeight: 800,
            textTransform: 'uppercase',
            marginBottom: '12px',
          }}
        >
          {copy.hubBadge}
        </div>
        <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(28px, 4.8vw, 42px)', lineHeight: 1.15, fontWeight: 900 }}>
          {copy.hubHeadline}
        </h1>
        <p style={{ margin: '0 auto', fontSize: '15.5px', lineHeight: 1.55, color: '#cbd5e1', maxWidth: '720px' }}>
          {copy.hubSubtitle}
        </p>
      </section>

      <section style={{ ...S.banner, marginTop: '6px', marginBottom: '18px' }}>
        <div style={{ maxWidth: '680px' }}>
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            {tr('Live Public Event Directory', 'Directorio Publico De Eventos', 'Diretorio Publico De Eventos')}
          </div>
          <h2 style={{ margin: '4px 0', fontSize: '19px', fontWeight: 900 }}>
            {tr(
              'Browse Upcoming Charity Poker Galas And No-Cost Bar Poker Nights',
              'Explora Torneos De Poker Beneficos Y Noches De Poker En Bares Sin Costo',
              'Explore Torneios De Poker Beneficentes E Ligas De Poker Em Bares Sem Custo'
            )}
          </h2>
          <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
            {tr(
              'Explore Public Nonprofit Fundraisers, Sponsor An Official Charity Table, Or Find No-Cost Weeknight Pub Poker Leagues By State.',
              'Descubre Eventos Beneficos Publicos, Patrocina Una Mesa Oficial O Encuentra Ligas De Poker En Bares Por Estado.',
              'Descubra Eventos Beneficentes Publicos, Patrocine Uma Mesa Oficial Ou Encontre Ligas De Poker Em Bares Por Estado.'
            )}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Link href={buildHref('/leagues')} style={S.btnCobalt}>
            {tr('Browse Public Leagues Directory', 'Ver Directorio De Ligas', 'Ver Diretorio De Ligas')}
          </Link>
          <Link href={buildHref('/charity')} style={S.btnSteel}>
            {tr('Browse Charity & Bar Events', 'Ver Eventos Beneficos Y Bares', 'Ver Eventos Beneficentes E Bares')}
          </Link>
        </div>
      </section>

      <section style={S.grid}>
        {VERTICAL_CARDS.map((card) => {
          const cfg = VERTICAL_CONFIG[card.key];
          const verticalLabel = lang === 'es' ? cfg?.labelEs : lang === 'pt' ? cfg?.labelPt : cfg?.label;
          return (
            <Link key={card.key} href={buildHref(card.href)} style={S.card}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px' }}>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      background: card.cobalt ? 'rgba(56, 189, 248, 0.14)' : 'rgba(244, 248, 255, 0.14)',
                      color: card.cobalt ? '#38bdf8' : '#f4f8ff',
                    }}
                  >
                    {card.badge[lang] || card.badge.en}
                  </span>
                  {verticalLabel ? <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>{verticalLabel}</span> : null}
                </div>
                <h2 style={{ margin: '0 0 8px', fontSize: '20px', lineHeight: 1.25, fontWeight: 800 }}>
                  {card.title[lang] || card.title.en}
                </h2>
                <p style={{ margin: '0 0 20px', fontSize: '14px', lineHeight: 1.55, color: '#cbd5e1' }}>
                  {card.desc[lang] || card.desc.en}
                </p>
              </div>
              <div
                style={{
                  ...S.btnCobalt,
                  width: '100%',
                  boxSizing: 'border-box',
                  background: card.cobalt ? '#1d4ed8' : '#0c192e',
                  border: card.cobalt ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(244, 248, 255, 0.45)',
                  color: card.cobalt ? '#f8fafc' : '#38bdf8',
                }}
              >
                {card.cta[lang] || card.cta.en}
              </div>
            </Link>
          );
        })}
      </section>

      <section style={S.banner}>
        <div style={{ maxWidth: '620px' }}>
          <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            {tr(
              '50-State + DC Reference & No-Cookie Embed Widgets',
              'Guia De 50 Estados + DC Y Widgets Embebibles Sin Cookies',
              'Guia Dos 50 Estados + DC E Widgets Incorporaveis Sem Cookies'
            )}
          </div>
          <h2 style={{ margin: '5px 0', fontSize: '19px', fontWeight: 900 }}>
            {tr(
              '50-State Charity Poker Guide And Live Embeddable Widgets',
              'Guia Estatal De Poker Benefico Y Widgets En Vivo Para Sitios Web',
              'Guia Estadual De Poker Beneficente E Widgets Ao Vivo Para Sites'
            )}
          </h2>
          <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
            {tr(
              'Review Official State Charitable Gaming Agency Links Or Embed Live Clocks, Charity Calculators, And Season League Standings On Any Website.',
              'Consulta Enlaces Oficiales De Agencias Estatales O Inserta Relojes En Vivo, Calculadoras Beneficas Y Rankings De Liga En Cualquier Web.',
              'Consulte Links Oficiais De Agencias Estaduais Ou Incorpore Relogios Ao Vivo, Calculadoras Beneficentes E Rankings De Liga Em Qualquer Site.'
            )}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Link href="/guides/charity-poker-by-state" style={S.btnCobalt}>
            {tr('Browse 50-State Charity Guide', 'Ver Guia De 50 Estados', 'Ver Guia Dos 50 Estados')}
          </Link>
          <Link href="/embed/home-game-clock" style={S.btnSteel}>
            {tr('Embed Clock Widget', 'Widget De Reloj', 'Widget De Relogio')}
          </Link>
          <Link href="/embed/league-standings" style={S.btnSteel}>
            {tr('Embed League Standings', 'Widget De Ranking', 'Widget De Ranking')}
          </Link>
        </div>
      </section>
    </div>
  );
}
