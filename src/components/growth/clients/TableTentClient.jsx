import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  buildPoweredByOrganizerUrl,
  normalizeGrowthLang,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const TDA_FLOOR_RULES_BY_LANG = Object.freeze({
  en: [
    'Big Blind Ante Posts First: Big Blind Covers Its Blind Before The Ante When Short-Stacked.',
    'Verbal Declarations In Turn Are Binding; Unannounced Chips Must Reach 50% Minimum Raise.',
    'One Player To A Hand: Never Discuss Or Expose Folded Cards While Live Action Continues.',
    'No String Bets: Announce Your Total Raise Amount Clearly Or Push Chips In One Motion.',
    'Odd Chips In Split Pots Go To The First Active Player Left Of The Dealer Button.',
    'Phones Off The Felt Once Cards Are Viewed; Table All Cards Promptly To Claim Showdown Pots.',
  ],
  es: [
    'Ante De Ciega Grande Primero: La Ciega Grande Cubre Su Ciega Antes Del Ante Si Esta Corto.',
    'Declaracion Verbal En Turno Es Obligatoria; Fichas Sin Anuncio Requieren 50% De Subida Minima.',
    'Un Jugador Por Mano: Prohibido Mostrar O Comentar Cartas Foldeadas Con Accion En Curso.',
    'Sin Apuestas En Cadena (String Bets): Anuncia El Monto Total O Mueve Fichas En Un Solo Gesto.',
    'Fichas Impares En Botes Divididos Van Al Primer Jugador Activo A La Izquierda Del Boton.',
    'Telefono Fuera Del Paño Al Mirar Tus Cartas; Muestra Ambas Cartas Para Reclamar El Bote.',
  ],
  pt: [
    'Big Blind Ante Primeiro: O Big Blind Cobre O Blind Antes Do Ante Quando Estiver Short-Stack.',
    'Declaracao Verbal Na Vez E Vinculante; Fichas Sem Anuncio Exigem 50% Do Raise Minimo.',
    'Um Jogador Por Mao: Nao Mostre Nem Comente Cartas Descartadas Com Acao Em Andamento.',
    'Sem String Bet: Anuncie O Valor Total Do Raise Ou Avance As Fichas Em Um Unico Movimento.',
    'Fichas Impares Em Potes Divididos Vao Para O Primeiro Jogador Ativo A Esquerda Do Botao.',
    'Celular Fora Do Feltro Ao Olhar As Cartas; Mostre Todas As Cartas No Showdown Para Vencer.',
  ],
});

export default function PrintableTableTentPage({
  initialCode = 'HG-LIVE01',
  initialLang = 'en',
  initialLayout = 'single',
}) {
  const router = useRouter();
  const [lang, setLang] = useState(normalizeGrowthLang(initialLang));
  const [layout, setLayout] = useState(initialLayout === '4up' ? '4up' : 'single');
  const [table, setTable] = useState(null);
  const [loading, setLoading] = useState(true);

  const [qrMode, setQrMode] = useState('web');
  const [cobrandSubtitle, setCobrandSubtitle] = useState('');
  const [packetTableCount, setPacketTableCount] = useState(1);
  const [includeTdaPlacard, setIncludeTdaPlacard] = useState(true);
  const [guestWifiSsid, setGuestWifiSsid] = useState('');
  const [guestWifiPassword, setGuestWifiPassword] = useState('');
  const [houseRuleNote, setHouseRuleNote] = useState('');
  const [copiedHostReferral, setCopiedHostReferral] = useState(false);

  const rawCode =
    typeof router.query.code === 'string' && router.query.code.trim()
      ? router.query.code.trim().toUpperCase()
      : initialCode;
  const activeCode = table?.tableCode || rawCode || 'HG-LIVE01';

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const fetchTableDetails = useCallback(async (codeStr) => {
    if (!codeStr) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/growth/table-scan?code=${encodeURIComponent(codeStr)}`);
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok && body.table) {
        setTable(body.table);
        if (body.table.cobrandVendorName) {
          setCobrandSubtitle((prev) => prev || body.table.cobrandVendorName);
        }
        const slots = Array.isArray(body.table.sponsorSlots) ? body.table.sponsorSlots : [];
        if (slots.length > 1) {
          const maxSlotTable = slots.reduce(
            (m, s, idx) => Math.max(m, Number(s?.tableNumber || s?.table_number || idx + 1) || 1),
            1
          );
          setPacketTableCount((prev) => (prev === 1 ? Math.min(30, maxSlotTable) : prev));
        }
      }
    } catch {
      /* fallback to URL code metadata */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang) {
      setLang(normalizeGrowthLang(router.query.lang));
    }
    if (typeof router.query.brand === 'string' && router.query.brand.trim()) {
      setCobrandSubtitle(router.query.brand.trim());
    }
    if (router.query.mode === 'sms') {
      setQrMode('sms');
    }
    if (router.query.layout === '4up') {
      setLayout('4up');
    } else if (router.query.layout === 'single') {
      setLayout('single');
    }
    if (typeof router.query.tables === 'string' && /^\d+$/.test(router.query.tables.trim())) {
      const count = Math.max(1, Math.min(30, Number(router.query.tables.trim())));
      setPacketTableCount(count);
    }
    if (rawCode) {
      void fetchTableDetails(rawCode);
    } else {
      setLoading(false);
    }
  }, [
    router.isReady,
    router.query.lang,
    router.query.brand,
    router.query.mode,
    router.query.layout,
    router.query.tables,
    rawCode,
    fetchTableDetails,
  ]);

  const selectLayout = (nextLayout) => {
    const cleanLayout = nextLayout === '4up' ? '4up' : 'single';
    setLayout(cleanLayout);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (cleanLayout === '4up') nextQuery.layout = '4up';
    else delete nextQuery.layout;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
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

  const sponsorByTable = useMemo(() => {
    const map = new Map();
    const rawSlots = Array.isArray(table?.sponsorSlots)
      ? table.sponsorSlots
      : Array.isArray(table?.sponsor_slots)
        ? table.sponsor_slots
        : [];
    rawSlots.forEach((slot, idx) => {
      if (!slot || typeof slot !== 'object') return;
      const tNum = Number(slot.tableNumber || slot.table_number || idx + 1);
      const biz =
        slot.businessName ||
        slot.companyName ||
        slot.company_name ||
        slot.sponsorName ||
        slot.displayName ||
        '';
      if (biz && !map.has(tNum)) {
        map.set(tNum, String(biz).trim());
      }
    });
    return map;
  }, [table?.sponsorSlots, table?.sponsor_slots]);

  const langSuffix = lang === 'es' || lang === 'pt' ? `&lang=${lang}` : '';
  const scanUrl = `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=qr_tent${langSuffix}`;
  const inboundDest = String(table?.inboundSmsNumber || '').replace(/[^\d+]/g, '');
  const smsQrPayload = inboundDest
    ? `sms:${inboundDest}?body=JOIN%20${encodeURIComponent(activeCode)}`
    : `sms:?body=JOIN%20${encodeURIComponent(activeCode)}`;

  const activeQrPayload = qrMode === 'sms' ? smsQrPayload : scanUrl;

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(activeQrPayload, {
        margin: 4,
        pixelSize: 264,
        darkColor: '#060d1a',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [activeQrPayload]);

  const compactQrSvg = useMemo(() => {
    try {
      return renderQrSvgString(activeQrPayload, {
        margin: 3,
        pixelSize: 152,
        darkColor: '#060d1a',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [activeQrPayload]);

  const displayTitle =
    table?.title ||
    tr(
      'Live Tournament Clock And Table Seat Check-In',
      'Reloj De Torneo En Vivo Y Check-In De Mesa',
      'Relogio De Torneio Ao Vivo E Check-In De Mesa'
    );
  const displayHost =
    table?.hostName ||
    tr('Smarter.Poker Official Floor', 'Anfitrion Oficial Smarter.Poker', 'Organizador Oficial Smarter.Poker');
  const locationLine = [table?.city, table?.state].filter(Boolean).join(', ');
  const activeBrand = cobrandSubtitle.trim() || table?.cobrandVendorName || '';
  const topLevels = Array.isArray(table?.blindLevels) ? table.blindLevels.slice(0, 4) : [];
  const tdaRules = TDA_FLOOR_RULES_BY_LANG[lang] || TDA_FLOOR_RULES_BY_LANG.en;

  const safePacketCount = Math.max(1, Math.min(30, Math.round(Number(packetTableCount) || 1)));
  const packetNumbers = useMemo(
    () => Array.from({ length: safePacketCount }, (_, idx) => idx + 1),
    [safePacketCount]
  );

  const fourUpSheetPages = useMemo(() => {
    const items =
      safePacketCount <= 1
        ? [1, 2, 3, 4]
        : Array.from({ length: Math.ceil(safePacketCount / 4) * 4 }, (_, idx) => (idx % safePacketCount) + 1);
    const pages = [];
    for (let i = 0; i < items.length; i += 4) {
      pages.push(items.slice(i, i + 4));
    }
    return pages;
  }, [safePacketCount]);

  const hasHospitalityBlock = Boolean(
    guestWifiSsid.trim() || guestWifiPassword.trim() || houseRuleNote.trim()
  );

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'table_tent',
        vertical: table?.vertical || 'home_games',
        code: activeCode,
      }),
    [table?.vertical, activeCode]
  );

  return (
    <>
      <style>{`
        @media print {
          @page {
            margin: 0.4in;
          }
          body {
            background: #ffffff !important;
            color: #060d1a !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          .tent-page-shell {
            background: #ffffff !important;
            padding: 0 !important;
            min-height: auto !important;
          }
          .tent-printable-card {
            box-shadow: none !important;
            border: 3px solid #060d1a !important;
            margin: 0 auto !important;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tent-page-break {
            page-break-after: always;
            break-after: page;
          }
          .tent-4up-sheet {
            box-shadow: none !important;
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `}</style>

      <div
        className="tent-page-shell"
        style={{
          minHeight: '100vh',
          background: '#060d1a',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
          boxSizing: 'border-box',
          maxWidth: '100%',
          overflowX: 'hidden',
        }}
      >
        <div style={{ maxWidth: '880px', margin: '0 auto', minWidth: 0 }}>
          {/* SCREEN TOOLBAR (HIDDEN ON PRINT) */}
          <header
            className="no-print"
            style={{
              display: 'grid',
              gap: '14px',
              background: '#081121',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              borderRadius: '16px',
              padding: '16px 18px',
              marginBottom: '24px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                <Link
                  href="/start/hub"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#cbd5e1',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '13.5px',
                  }}
                >
                  {tr('<- Back To Setup', '<- Volver Al Panel', '<- Voltar Ao Painel')}
                </Link>

                <Link
                  href={`/table-scan/${encodeURIComponent(activeCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '13.5px',
                  }}
                >
                  {tr('Preview Player Pocket Clock', 'Probar Vista Del Jugador', 'Testar Visao Do Jogador')}
                </Link>

                <Link
                  href={`/tv/${encodeURIComponent(activeCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '13.5px',
                  }}
                >
                  {tr('4K TV Clock Display', 'Pantalla TV 4K', 'Tela Smart TV 4K')}
                </Link>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div
                  role="group"
                  aria-label="Select Language"
                  style={{
                    display: 'inline-flex',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    padding: '2px',
                    gap: '3px',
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
                          minHeight: '36px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: 'none',
                          background: active ? '#1d4ed8' : 'transparent',
                          color: active ? '#f8fafc' : '#cbd5e1',
                          fontWeight: 800,
                          fontSize: '12.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') window.print();
                  }}
                  style={{
                    minHeight: '46px',
                    padding: '0 20px',
                    borderRadius: '12px',
                    border: 'none',
                    background: '#38bdf8',
                    color: '#060d1a',
                    fontWeight: 900,
                    fontSize: '14.5px',
                    cursor: 'pointer',
                  }}
                >
                  {safePacketCount > 1
                    ? tr(
                        `Print All ${safePacketCount} Table-Tents / Save PDF`,
                        `Imprimir ${safePacketCount} Carpas De Mesa / PDF`,
                        `Imprimir ${safePacketCount} Cartoes De Mesa / PDF`
                      )
                    : tr(
                        'Print Table-Tent / Save PDF',
                        'Imprimir Carpa / Guardar PDF',
                        'Imprimir Cartao / Salvar PDF'
                      )}
                </button>
              </div>
            </div>

            {/* QR MODE TOGGLE + MULTI-TABLE TENT PACKET + TDA PLACARD + CO-BRAND INPUT */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '12px',
                paddingTop: '12px',
                borderTop: '1px solid rgba(148, 184, 224, 0.18)',
                alignItems: 'end',
              }}
            >
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', marginBottom: '6px' }}>
                  {tr(
                    'Select Smartphone Scan QR Action Mode',
                    'Modo De Escaneo QR Para Jugadores',
                    'Modo De Leitura QR Para Jogadores'
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setQrMode('web')}
                    style={{
                      minHeight: '44px',
                      padding: '0 10px',
                      borderRadius: '10px',
                      border: qrMode === 'web' ? '2px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.28)',
                      background: qrMode === 'web' ? 'rgba(56, 189, 248, 0.18)' : '#060d1a',
                      color: qrMode === 'web' ? '#38bdf8' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {tr('Web Browser QR Mode', 'Modo Web QR', 'Modo Web QR')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setQrMode('sms')}
                    style={{
                      minHeight: '44px',
                      padding: '0 10px',
                      borderRadius: '10px',
                      border: qrMode === 'sms' ? '2px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.28)',
                      background: qrMode === 'sms' ? '#1d4ed8' : '#060d1a',
                      color: qrMode === 'sms' ? '#f8fafc' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {tr('1.5s Text-Message QR', 'Modo SMS Rapido', 'Modo SMS Rapido')}
                  </button>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label htmlFor="tent-packet-count" style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                    {tr(
                      `Multi-Table Tent Packet (1 To ${safePacketCount})`,
                      `Paquete De Mesas (1 A ${safePacketCount})`,
                      `Pacote De Mesas (1 A ${safePacketCount})`
                    )}
                  </label>
                  <span style={{ fontSize: '12.5px', fontWeight: 900, color: '#f8fafc' }}>
                    {`${safePacketCount}`}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    id="tent-packet-count"
                    type="range"
                    min="1"
                    max="30"
                    value={safePacketCount}
                    onChange={(e) => setPacketTableCount(Number(e.target.value))}
                    style={{ flex: 1, accentColor: '#38bdf8', cursor: 'pointer', fontSize: '16px' }}
                  />
                  <input
                    type="number"
                    min="1"
                    max="30"
                    aria-label="Number Of Numbered Table Tents In Packet"
                    value={safePacketCount}
                    onChange={(e) =>
                      setPacketTableCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                    }
                    style={{
                      width: '64px',
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 10px',
                      fontSize: '16px',
                      fontWeight: 800,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tent-cobrand"
                  style={{ display: 'block', fontSize: '12.5px', fontWeight: 800, color: '#cbd5e1', marginBottom: '6px' }}
                >
                  {tr(
                    'Co-Brand Vendor Or Sponsor Subtitle',
                    'Marca O Patrocinador Co-Brandeado',
                    'Marca Ou Patrocinador Co-Branded'
                  )}
                </label>
                <input
                  id="tent-cobrand"
                  type="text"
                  value={cobrandSubtitle}
                  onChange={(e) => setCobrandSubtitle(e.target.value)}
                  placeholder="Ace High Rentals Or Sponsor Brand"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                paddingTop: '12px',
                borderTop: '1px solid rgba(148, 184, 224, 0.18)',
              }}
            >
              <div
                role="group"
                aria-label="Select Table-Tent Print Layout"
                style={{
                  display: 'inline-flex',
                  flexWrap: 'wrap',
                  gap: '6px',
                  background: '#060d1a',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: '10px',
                  padding: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={() => selectLayout('single')}
                  style={{
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '8px',
                    border: 'none',
                    background: layout === 'single' ? '#1d4ed8' : 'transparent',
                    color: layout === 'single' ? '#f8fafc' : '#cbd5e1',
                    fontWeight: 900,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                  }}
                >
                  Single Folded Table Tent
                </button>
                <button
                  type="button"
                  onClick={() => selectLayout('4up')}
                  style={{
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '8px',
                    border: 'none',
                    background: layout === '4up' ? '#38bdf8' : 'transparent',
                    color: layout === '4up' ? '#060d1a' : '#38bdf8',
                    fontWeight: 900,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                  }}
                >
                  4-Up Cut Sheet (4 Cards Per Page)
                </button>
              </div>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#cbd5e1',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={includeTdaPlacard}
                  onChange={(e) => setIncludeTdaPlacard(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: '#38bdf8', fontSize: '16px' }}
                />
                <span>
                  {tr(
                    'Include Official TDA Floor Rules Placard On Printed Table-Tents',
                    'Incluir Reglas Oficiales De Mesa TDA En Cada Carpa Impresa',
                    'Incluir Regras Oficiais De Mesa TDA Em Cada Cartao Impresso'
                  )}
                </span>
              </label>
            </div>

            {/* GUEST WI-FI & CUSTOM HOUSE RULE INPUTS (NO-PRINT CONTROLS, RENDERED ON CARDS) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                gap: '10px',
                paddingTop: '12px',
                borderTop: '1px solid rgba(148, 184, 224, 0.18)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="tent-wifi-ssid"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#38bdf8', marginBottom: '5px' }}
                >
                  Guest Wi-Fi Network
                </label>
                <input
                  id="tent-wifi-ssid"
                  type="text"
                  value={guestWifiSsid}
                  onChange={(e) => setGuestWifiSsid(e.target.value)}
                  placeholder="PokerRoom_Guest_5G"
                  style={{
                    width: '100%',
                    minHeight: '42px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="tent-wifi-pass"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#38bdf8', marginBottom: '5px' }}
                >
                  Wi-Fi Password
                </label>
                <input
                  id="tent-wifi-pass"
                  type="text"
                  value={guestWifiPassword}
                  onChange={(e) => setGuestWifiPassword(e.target.value)}
                  placeholder="RoyalFlush2027"
                  style={{
                    width: '100%',
                    minHeight: '42px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ minWidth: 0 }}>
                <label
                  htmlFor="tent-house-rule"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#38bdf8', marginBottom: '5px' }}
                >
                  House Rule Note
                </label>
                <input
                  id="tent-house-rule"
                  type="text"
                  value={houseRuleNote}
                  onChange={(e) => setHouseRuleNote(e.target.value)}
                  placeholder="Rebuys Close At End Of Level 6"
                  style={{
                    width: '100%',
                    minHeight: '42px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          </header>

          {/* PRINT-READY HIGH-CONTRAST TRI-LINGUAL TABLE-TENT PACKET (SINGLE FOLDED OR 4-UP PERFORATED CUT SHEET) */}
          {layout === '4up' ? (
            <div style={{ display: 'grid', gap: '24px' }}>
              {fourUpSheetPages.map((sheetCards, pageIdx) => {
                const isLastPage = pageIdx === fourUpSheetPages.length - 1;
                return (
                  <section
                    key={`sheet-${pageIdx}`}
                    data-testid="table-tent-4up-grid"
                    className={`tent-4up-sheet${isLastPage ? '' : ' tent-page-break'}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      background: '#ffffff',
                      color: '#060d1a',
                      border: '2px solid #060d1a',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
                    }}
                  >
                    {sheetCards.map((tableNum, slotIdx) => {
                      const pledgedSponsor = sponsorByTable.get(tableNum) || '';
                      return (
                        <article
                          key={`4up-${pageIdx}-${slotIdx}`}
                          style={{
                            border: '1px dashed #334155',
                            padding: '16px 14px',
                            textAlign: 'center',
                            background: '#ffffff',
                            color: '#060d1a',
                            boxSizing: 'border-box',
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div>
                            <div
                              style={{
                                display: 'inline-block',
                                padding: '3px 10px',
                                borderRadius: '999px',
                                border: '1.5px solid #060d1a',
                                background: '#f8fafc',
                                fontSize: '10.5px',
                                fontWeight: 900,
                                textTransform: 'uppercase',
                                marginBottom: '6px',
                              }}
                            >
                              {safePacketCount > 1 || pledgedSponsor
                                ? `Table ${tableNum} · Code ${activeCode}`
                                : `Official Code: ${activeCode}`}
                            </div>
                            <h2 style={{ margin: '0 0 3px', fontSize: '15px', lineHeight: 1.2, fontWeight: 900, color: '#060d1a' }}>
                              {displayTitle}
                            </h2>
                            <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#334155' }}>
                              {pledgedSponsor
                                ? `Sponsored By ${pledgedSponsor}`
                                : activeBrand
                                  ? `Presented By ${activeBrand}`
                                  : displayHost}
                            </div>
                          </div>

                          <div
                            style={{
                              margin: '4px auto',
                              padding: '8px',
                              display: 'inline-block',
                              border: '2px solid #060d1a',
                              borderRadius: '12px',
                              background: '#ffffff',
                              lineHeight: 0,
                            }}
                            dangerouslySetInnerHTML={{ __html: compactQrSvg }}
                          />

                          <div>
                            <div style={{ fontSize: '12px', fontWeight: 900, color: '#060d1a', marginBottom: '3px' }}>
                              {qrMode === 'sms'
                                ? `Scan To Text "JOIN ${activeCode}"`
                                : 'Scan For Pocket Blind Clock & Seat'}
                            </div>
                            <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#334155' }}>
                              {`Smarter.Poker/Table-Scan/${activeCode}?src=qr_tent`}
                            </div>
                          </div>

                          {hasHospitalityBlock ? (
                            <div
                              data-testid="tent-hospitality-strip"
                              style={{
                                textAlign: 'left',
                                padding: '7px 9px',
                                borderRadius: '8px',
                                border: '1.5px solid #060d1a',
                                background: '#f8fafc',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                color: '#060d1a',
                                display: 'grid',
                                gap: '2px',
                              }}
                            >
                              {(guestWifiSsid.trim() || guestWifiPassword.trim()) ? (
                                <div>
                                  {`Guest Wi-Fi: ${guestWifiSsid.trim() || 'Ask Floor'}${
                                    guestWifiPassword.trim() ? ` | Password: ${guestWifiPassword.trim()}` : ''
                                  }`}
                                </div>
                              ) : null}
                              {houseRuleNote.trim() ? (
                                <div>{`House Rule: ${houseRuleNote.trim()}`}</div>
                              ) : null}
                            </div>
                          ) : null}

                          <div style={{ fontSize: '10px', fontWeight: 800, color: '#475569', borderTop: '1px solid #e2e8f0', paddingTop: '6px' }}>
                            Powered By Smarter.Poker · Cut Along Dashed Border
                          </div>
                        </article>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          ) : (
          <div style={{ display: 'grid', gap: '28px' }}>
            {packetNumbers.map((tableNum) => {
              const pledgedSponsor = sponsorByTable.get(tableNum) || '';
              const showTableHeader = safePacketCount > 1 || Boolean(pledgedSponsor);
              const tableHeaderBadge = pledgedSponsor
                ? tr(
                    `Table ${tableNum} - Sponsored By ${pledgedSponsor}`,
                    `Mesa ${tableNum} - Patrocinada Por ${pledgedSponsor}`,
                    `Mesa ${tableNum} - Patrocinada Por ${pledgedSponsor}`
                  )
                : tr(
                    `Table ${tableNum} Official Check-In`,
                    `Mesa ${tableNum} Check-In Oficial`,
                    `Mesa ${tableNum} Check-In Oficial`
                  );
              const isLastTent = tableNum === safePacketCount;

              return (
                <article
                  key={tableNum}
                  className={`tent-printable-card${isLastTent ? '' : ' tent-page-break'}`}
                  style={{
                    background: '#ffffff',
                    color: '#060d1a',
                    borderRadius: '20px',
                    border: '3px solid #060d1a',
                    padding: '26px 24px 24px',
                    maxWidth: '680px',
                    width: '100%',
                    boxSizing: 'border-box',
                    margin: '0 auto',
                    boxShadow: '0 28px 70px rgba(0, 0, 0, 0.65)',
                    textAlign: 'center',
                  }}
                >
                  {/* FOLD GUIDE STRIP */}
                  <div
                    style={{
                      borderBottom: '2px dashed #64748b',
                      paddingBottom: '12px',
                      marginBottom: '18px',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      letterSpacing: '1.1px',
                      color: '#334155',
                      textTransform: 'uppercase',
                    }}
                  >
                    {tr(
                      'Optional Tent Fold Line | Fold For Poker Table Or Post At Check-In Desk',
                      'Linea De Pliegue Opcional | Doblar Para La Mesa De Poker O Mostrar En Entrada',
                      'Linha De Dobra Opcional | Dobre Para A Mesa De Poker Ou Fixe Na Recepcao'
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      gap: '8px',
                      marginBottom: '12px',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '6px 16px',
                        borderRadius: '999px',
                        border: '2px solid #060d1a',
                        background: '#f8fafc',
                        color: '#060d1a',
                        fontSize: '13px',
                        fontWeight: 900,
                        letterSpacing: '0.8px',
                        textTransform: 'uppercase',
                      }}
                    >
                      {tr(
                        `OFFICIAL TABLE CODE: ${activeCode}`,
                        `CODIGO OFICIAL DE MESA: ${activeCode}`,
                        `CODIGO OFICIAL DA MESA: ${activeCode}`
                      )}
                    </span>

                    {showTableHeader ? (
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '6px 16px',
                          borderRadius: '999px',
                          border: '2px solid #060d1a',
                          background: '#060d1a',
                          color: '#ffffff',
                          fontSize: '13px',
                          fontWeight: 900,
                          letterSpacing: '0.5px',
                        }}
                      >
                        {tableHeaderBadge}
                      </span>
                    ) : null}
                  </div>

                  <h1
                    style={{
                      margin: '0 0 6px',
                      fontSize: '27px',
                      lineHeight: 1.18,
                      fontWeight: 900,
                      color: '#060d1a',
                    }}
                  >
                    {loading && !table
                      ? tr('Loading Table...', 'Cargando Mesa...', 'Carregando Mesa...')
                      : displayTitle}
                  </h1>

                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {displayHost}
                    {locationLine ? ` | ${locationLine}` : ''}
                  </div>

                  {pledgedSponsor || activeBrand ? (
                    <div
                      style={{
                        display: 'inline-block',
                        marginTop: '4px',
                        marginBottom: '8px',
                        padding: '5px 14px',
                        borderRadius: '8px',
                        border: '2px solid #060d1a',
                        fontSize: '13.5px',
                        fontWeight: 900,
                        color: '#060d1a',
                      }}
                    >
                      {pledgedSponsor
                        ? tr(
                            `Table ${tableNum} - Sponsored By ${pledgedSponsor}`,
                            `Mesa ${tableNum} - Patrocinada Por ${pledgedSponsor}`,
                            `Mesa ${tableNum} - Patrocinada Por ${pledgedSponsor}`
                          )
                        : tr(
                            `Presented By ${activeBrand} x Smarter.Poker`,
                            `Presentado Por ${activeBrand} x Smarter.Poker`,
                            `Apresentado Por ${activeBrand} x Smarter.Poker`
                          )}
                    </div>
                  ) : null}

                  <div
                    style={{
                      margin: '14px auto',
                      padding: '14px',
                      display: 'inline-block',
                      border: '3px solid #060d1a',
                      borderRadius: '18px',
                      background: '#ffffff',
                      lineHeight: 0,
                      maxWidth: '100%',
                      boxSizing: 'border-box',
                    }}
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />

                  <h2
                    style={{
                      margin: '6px auto 8px',
                      maxWidth: '540px',
                      fontSize: '20px',
                      lineHeight: 1.25,
                      fontWeight: 900,
                      color: '#060d1a',
                    }}
                  >
                    {qrMode === 'sms'
                      ? tr(
                          `Point Camera & Tap Send To Text "JOIN ${activeCode}" In 1.5 Seconds`,
                          `Apunta Tu Camara Y Toca Enviar Con "JOIN ${activeCode}" En 1.5 Segundos`,
                          `Aponte A Camera E Toque Enviar Com "JOIN ${activeCode}" Em 1.5 Segundos`
                        )
                      : tr(
                          'Scan For Live Pocket Blind Clock, Seat Assignment & Alerts',
                          'Escanea Para Ver Reloj De Ciegas En Vivo, Asiento Y Alertas',
                          'Escaneie Para Relogio De Blinds Ao Vivo, Assento E Alertas'
                        )}
                  </h2>

                  <div
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 800,
                      color: '#1e293b',
                      marginBottom: '14px',
                    }}
                  >
                    {`Smarter.Poker/Table-Scan/${activeCode}?src=qr_tent`}
                  </div>

                  {topLevels.length > 0 ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `repeat(${topLevels.length}, minmax(0, 1fr))`,
                        gap: '8px',
                        marginBottom: '14px',
                        padding: '10px',
                        borderRadius: '12px',
                        border: '1.5px solid #cbd5e1',
                        background: '#f8fafc',
                      }}
                    >
                      {topLevels.map((lvl) => (
                        <div key={lvl.level} style={{ fontSize: '12.5px' }}>
                          <div style={{ fontWeight: 900, color: '#060d1a' }}>
                            {`${tr('Level', 'Nivel', 'Nivel')} ${lvl.level}`}
                          </div>
                          <div style={{ fontWeight: 700, color: '#334155' }}>
                            {`${Number(lvl.smallBlind || 0).toLocaleString()}/${Number(
                              lvl.bigBlind || 0
                            ).toLocaleString()}`}
                          </div>
                          <div style={{ color: '#475569' }}>{`${lvl.minutes}m`}</div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {hasHospitalityBlock ? (
                    <div
                      data-testid="tent-hospitality-strip"
                      style={{
                        textAlign: 'left',
                        marginBottom: '14px',
                        padding: '11px 14px',
                        borderRadius: '12px',
                        border: '2px solid #060d1a',
                        background: '#f8fafc',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: '#060d1a',
                        display: 'grid',
                        gap: '4px',
                      }}
                    >
                      {(guestWifiSsid.trim() || guestWifiPassword.trim()) ? (
                        <div>
                          {`Guest Wi-Fi: ${guestWifiSsid.trim() || 'Ask Floor'}${
                            guestWifiPassword.trim() ? ` | Password: ${guestWifiPassword.trim()}` : ''
                          }`}
                        </div>
                      ) : null}
                      {houseRuleNote.trim() ? (
                        <div>{`House Rule: ${houseRuleNote.trim()}`}</div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* TRI-LINGUAL TDA FLOOR RULES PLACARD */}
                  {includeTdaPlacard ? (
                    <div
                      data-testid="tda-floor-rules-placard"
                      style={{
                        textAlign: 'left',
                        marginBottom: '14px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        border: '2px solid #060d1a',
                        background: '#f8fafc',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '12px',
                          fontWeight: 900,
                          color: '#060d1a',
                          textTransform: 'uppercase',
                          letterSpacing: '0.6px',
                          marginBottom: '6px',
                        }}
                      >
                        {tr(
                          'Official TDA Poker Floor Etiquette & House Rules',
                          'Reglas Oficiales De Mesa Y Etiqueta TDA De Poker',
                          'Regras Oficiais De Mesa E Etiqueta TDA De Poker'
                        )}
                      </div>
                      <ul
                        style={{
                          margin: 0,
                          paddingLeft: '18px',
                          fontSize: '11.5px',
                          lineHeight: 1.45,
                          fontWeight: 700,
                          color: '#1e293b',
                          display: 'grid',
                          gap: '3px',
                        }}
                      >
                        {tdaRules.map((rule, rIdx) => (
                          <li key={rIdx}>{rule}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div
                    style={{
                      paddingTop: '12px',
                      borderTop: '2px solid #e2e8f0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      color: '#334155',
                    }}
                  >
                    <span>
                      {tr(
                        'Powered By Smarter.Poker',
                        'Impulsado Por Smarter.Poker',
                        'Desenvolvido Por Smarter.Poker'
                      )}
                    </span>
                    <span>
                      {qrMode === 'sms'
                        ? tr(
                            '1.5-Second SMS Seat Check-In & Pocket Clock',
                            'Check-In Por SMS En 1.5s Y Reloj De Bolsillo',
                            'Check-In Por SMS Em 1.5s E Relogio De Bolso'
                          )
                        : tr(
                            'Synchronized Pocket Blind Clock & Seat Waitlist',
                            'Reloj De Ciegas Sincronizado Y Lista De Espera',
                            'Relogio De Blinds Sincronizado E Fila De Espera'
                          )}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
          )}

          <section
            aria-label="Host-Get-Host Referral Ladder And Rainout Online Bridge"
            data-testid="tent-host-referral-and-rainout-bridge"
            className="no-print"
            style={{
              marginTop: '24px',
              background: '#081526',
              border: '1.5px solid rgba(56, 189, 248, 0.42)',
              borderRadius: '16px',
              padding: '20px',
              display: 'grid',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                Host-Get-Host Referral Ladder &amp; Mid-Week Online Backup
              </div>
              <h2 style={{ margin: '4px 0 4px', fontSize: '19px', fontWeight: 900, color: '#f8fafc' }}>
                Unlock Pro Host Table Perks Or Move Tonight's Game Online
              </h2>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                Share Your Personal Host Referral Link To Unlock Club-Branded TV Headers (1 Referral), Multi-Table Balanced Draws (3 Referrals), And VIP Club Perks (5 Referrals).
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                gap: '8px',
              }}
            >
              {[
                { tier: '1 Referral', perk: 'Club-Branded 4K TV Clock Header' },
                { tier: '3 Referrals', perk: 'Multi-Table Balanced Seat Draw' },
                { tier: '5 Referrals', perk: 'Pro Host VIP Club Arena Suite' },
              ].map((item) => (
                <div
                  key={item.tier}
                  style={{
                    background: '#060d1a',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    borderRadius: '10px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb' }}>{item.tier}</div>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#f8fafc', marginTop: '2px' }}>
                    {item.perk}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              <button
                type="button"
                data-testid="tent-copy-host-referral-btn"
                onClick={async () => {
                  const refUrl = `https://smarter.poker/start/home-game?ref=${encodeURIComponent(activeCode)}`;
                  try {
                    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(refUrl);
                    }
                    setCopiedHostReferral(true);
                    if (typeof window !== 'undefined') {
                      window.setTimeout(() => setCopiedHostReferral(false), 2400);
                    }
                  } catch {
                    /* ignore */
                  }
                }}
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid #38bdf8',
                  background: copiedHostReferral ? '#38bdf8' : '#1d4ed8',
                  color: copiedHostReferral ? '#060d1a' : '#f8fafc',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                {copiedHostReferral
                  ? 'Copied Host Referral Link!'
                  : `Copy Host Referral Link (?ref=${activeCode})`}
              </button>

              <a
                href={`/hub/club-arena/?rescue=1&auto=1&table=${encodeURIComponent(activeCode)}`}
                data-testid="tent-rainout-online-bridge-link"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                }}
              >
                Move Tonight's Game Online (Rainout / Mid-Week Table)
              </a>

              <button
                type="button"
                data-testid="tent-quick-print-qr-btn"
                onClick={() => {
                  if (typeof window !== 'undefined') window.print();
                }}
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.35)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                Print QR Table Tent
              </button>
            </div>
          </section>

          <footer
            className="no-print"
            style={{
              marginTop: '28px',
              textAlign: 'center',
            }}
          >
            <a
              href={poweredByHref}
              style={{
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13.5px',
                textDecoration: 'none',
              }}
            >
              {tr(
                'Powered By Smarter.Poker - Run No-Cost Smart TV Poker Clocks & Printable QR Table-Tents',
                'Impulsado Por Smarter.Poker - Relojes De Poker Para Smart TV Y Carpas QR Sin Costo',
                'Smarter.Poker - Relogios De Poker Para Smart TV E Cartoes QR De Mesa Sem Custo'
              )}
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
