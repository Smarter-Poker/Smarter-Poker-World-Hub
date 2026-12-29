import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  buildPoweredByOrganizerUrl,
  normalizeGrowthLang,
} from '../../src/lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

export default function PrintableTableTentPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');
  const [table, setTable] = useState(null);
  const [loading, setLoading] = useState(true);

  // Toggle between 'web' (`/table-scan/${code}`) and 'sms' (`sms:...?body=JOIN%20${code}`)
  const [qrMode, setQrMode] = useState('web');
  const [cobrandSubtitle, setCobrandSubtitle] = useState('');
  const [packetTableCount, setPacketTableCount] = useState(1);

  const rawCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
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
    setLang(normalizeGrowthLang(router.query.lang));
    if (typeof router.query.brand === 'string' && router.query.brand.trim()) {
      setCobrandSubtitle(router.query.brand.trim());
    }
    if (router.query.mode === 'sms') {
      setQrMode('sms');
    }
    if (typeof router.query.tables === 'string' && /^\d+$/.test(router.query.tables.trim())) {
      const count = Math.max(1, Math.min(30, Number(router.query.tables.trim())));
      setPacketTableCount(count);
    }
    if (rawCode) {
      fetchTableDetails(rawCode);
    } else {
      setLoading(false);
    }
  }, [
    router.isReady,
    router.query.lang,
    router.query.brand,
    router.query.mode,
    router.query.tables,
    rawCode,
    fetchTableDetails,
  ]);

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

  const scanUrl = `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}`;
  const inboundDest = String(table?.inboundSmsNumber || '').replace(/[^\d+]/g, '');
  const smsQrPayload = inboundDest
    ? `sms:${inboundDest}?body=JOIN%20${encodeURIComponent(activeCode)}`
    : `sms:?body=JOIN%20${encodeURIComponent(activeCode)}`;

  const activeQrPayload = qrMode === 'sms' ? smsQrPayload : scanUrl;

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(activeQrPayload, {
        margin: 4,
        pixelSize: 268,
        darkColor: '#070b14',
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
  const displayHost = table?.hostName || 'Smarter.Poker Host';
  const locationLine = [table?.city, table?.state].filter(Boolean).join(', ');
  const activeBrand = cobrandSubtitle.trim() || table?.cobrandVendorName || '';
  const topLevels = Array.isArray(table?.blindLevels) ? table.blindLevels.slice(0, 4) : [];

  const safePacketCount = Math.max(1, Math.min(30, Math.round(Number(packetTableCount) || 1)));
  const packetNumbers = useMemo(
    () => Array.from({ length: safePacketCount }, (_, idx) => idx + 1),
    [safePacketCount]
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
      <Head>
        <title>Printable Poker QR Table-Tent | Smarter.Poker</title>
        <meta
          name="description"
          content="Print-Ready Folded Poker Table-Tent And Multi-Table Sponsor Tent Packet With Web Pocket Clock QR Mode, 1.5-Second Text-Message QR Mode, And Co-Brand Subtitle."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <style jsx global>{`
        @media print {
          @page {
            margin: 0.4in;
          }
          body {
            background: #ffffff !important;
            color: #070b14 !important;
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
            border: 3px solid #070b14 !important;
            margin: 0 auto !important;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .tent-page-break {
            page-break-after: always;
            break-after: page;
          }
        }
      `}</style>

      <div
        className="tent-page-shell"
        style={{
          minHeight: '100vh',
          background: '#070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: '880px', margin: '0 auto' }}>
          {/* SCREEN TOOLBAR (HIDDEN ON PRINT) */}
          <header
            className="no-print"
            style={{
              display: 'grid',
              gap: '14px',
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.12)',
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
                  href="/start"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    color: '#e2e8f0',
                    textDecoration: 'none',
                    fontWeight: 700,
                    fontSize: '14px',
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
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    background: 'rgba(16, 185, 129, 0.12)',
                    color: '#34d399',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '14px',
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
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: 'rgba(56, 189, 248, 0.12)',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '14px',
                  }}
                >
                  4K TV Clock Display
                </Link>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div
                  role="group"
                  aria-label="Select Language"
                  style={{
                    display: 'inline-flex',
                    borderRadius: '10px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: '#070b14',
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
                          background: active ? '#00d4ff' : 'transparent',
                          color: active ? '#070b14' : '#cbd5e1',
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
                    background: 'linear-gradient(135deg, #10b981, #34d399)',
                    color: '#070b14',
                    fontWeight: 900,
                    fontSize: '15px',
                    cursor: 'pointer',
                  }}
                >
                  {safePacketCount > 1
                    ? `Print All ${safePacketCount} Table-Tents / Save PDF`
                    : tr('Print Table-Tent / Save PDF', 'Imprimir Carpa / Guardar PDF', 'Imprimir Cartao / Salvar PDF')}
                </button>
              </div>
            </div>

            {/* QR MODE TOGGLE + MULTI-TABLE TENT PACKET + WHITE-LABEL CO-BRAND INPUT */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                gap: '12px',
                paddingTop: '12px',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                alignItems: 'end',
              }}
            >
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', marginBottom: '6px' }}>
                  Select Smartphone Scan QR Action Mode
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setQrMode('web')}
                    style={{
                      minHeight: '44px',
                      padding: '0 10px',
                      borderRadius: '10px',
                      border: qrMode === 'web' ? '2px solid #10b981' : '1px solid rgba(255, 255, 255, 0.16)',
                      background: qrMode === 'web' ? 'rgba(16, 185, 129, 0.18)' : '#070b14',
                      color: qrMode === 'web' ? '#34d399' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Web Browser QR Mode
                  </button>

                  <button
                    type="button"
                    onClick={() => setQrMode('sms')}
                    style={{
                      minHeight: '44px',
                      padding: '0 10px',
                      borderRadius: '10px',
                      border: qrMode === 'sms' ? '2px solid #00d4ff' : '1px solid rgba(255, 255, 255, 0.16)',
                      background: qrMode === 'sms' ? 'rgba(0, 212, 255, 0.16)' : '#070b14',
                      color: qrMode === 'sms' ? '#38bdf8' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    1.5-Second Text-Message QR Mode
                  </button>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label htmlFor="tent-packet-count" style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399' }}>
                    {`Multi-Table Tent Packet (Tables 1 To ${safePacketCount})`}
                  </label>
                  <span style={{ fontSize: '12.5px', fontWeight: 900, color: '#ffffff' }}>
                    {`${safePacketCount} ${safePacketCount === 1 ? 'Table' : 'Tables'}`}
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
                    style={{ flex: 1, accentColor: '#10b981', cursor: 'pointer' }}
                  />
                  <input
                    type="number"
                    min="1"
                    max="30"
                    aria-label="Number Of Numbered Table Tents In Packet"
                    value={safePacketCount}
                    onChange={(e) => setPacketTableCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                    style={{
                      width: '64px',
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(16, 185, 129, 0.45)',
                      background: '#070b14',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '15px',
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
                  {'Co-Brand Vendor, Sponsor, Or Club Subtitle (Optional)'}
                </label>
                <input
                  id="tent-cobrand"
                  type="text"
                  value={cobrandSubtitle}
                  onChange={(e) => setCobrandSubtitle(e.target.value)}
                  placeholder="Ace High Casino Rentals Or Sponsor Brand"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 12px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          </header>

          {/* PRINT-READY HIGH-CONTRAST FOLDED TABLE-TENT PACKET (TABLES 1 TO N) */}
          <div style={{ display: 'grid', gap: '28px' }}>
            {packetNumbers.map((tableNum) => {
              const pledgedSponsor = sponsorByTable.get(tableNum) || '';
              const showTableHeader = safePacketCount > 1 || Boolean(pledgedSponsor);
              const tableHeaderBadge = pledgedSponsor
                ? `Table ${tableNum} - Sponsored By ${pledgedSponsor}`
                : `Table ${tableNum} Official Check-In`;
              const isLastTent = tableNum === safePacketCount;

              return (
                <article
                  key={tableNum}
                  className={`tent-printable-card${isLastTent ? '' : ' tent-page-break'}`}
                  style={{
                    background: '#ffffff',
                    color: '#070b14',
                    borderRadius: '20px',
                    border: '3px solid #070b14',
                    padding: '28px 28px 26px',
                    maxWidth: '680px',
                    width: '100%',
                    boxSizing: 'border-box',
                    margin: '0 auto',
                    boxShadow: '0 28px 70px rgba(0, 0, 0, 0.65)',
                    textAlign: 'center',
                  }}
                >
                  {/* FOLD GUIDE STRIP FOR TABLE-TENT USE */}
                  <div
                    style={{
                      borderBottom: '2px dashed #94a3b8',
                      paddingBottom: '12px',
                      marginBottom: '18px',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      letterSpacing: '1.2px',
                      color: '#475569',
                      textTransform: 'uppercase',
                    }}
                  >
                    Optional Tent Fold Line | Fold For Poker Table Or Post At Check-In Desk
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginBottom: '12px' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '6px 16px',
                        borderRadius: '999px',
                        border: '2px solid #070b14',
                        background: '#f8fafc',
                        color: '#070b14',
                        fontSize: '13px',
                        fontWeight: 900,
                        letterSpacing: '1px',
                        textTransform: 'uppercase',
                      }}
                    >
                      {`OFFICIAL TABLE CODE: ${activeCode}`}
                    </span>

                    {showTableHeader && (
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '6px 16px',
                          borderRadius: '999px',
                          border: '2px solid #070b14',
                          background: '#070b14',
                          color: '#ffffff',
                          fontSize: '13px',
                          fontWeight: 900,
                          letterSpacing: '0.6px',
                        }}
                      >
                        {tableHeaderBadge}
                      </span>
                    )}
                  </div>

                  <h1
                    style={{
                      margin: '0 0 6px',
                      fontSize: '28px',
                      lineHeight: 1.18,
                      fontWeight: 900,
                      color: '#070b14',
                    }}
                  >
                    {loading && !table ? 'Loading Table...' : displayTitle}
                  </h1>

                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    {displayHost}
                    {locationLine ? ` | ${locationLine}` : ''}
                  </div>

                  {(pledgedSponsor || activeBrand) && (
                    <div
                      style={{
                        display: 'inline-block',
                        marginTop: '4px',
                        marginBottom: '8px',
                        padding: '5px 14px',
                        borderRadius: '8px',
                        border: '2px solid #070b14',
                        fontSize: '13.5px',
                        fontWeight: 900,
                        color: '#070b14',
                      }}
                    >
                      {pledgedSponsor
                        ? `Table ${tableNum} - Sponsored By ${pledgedSponsor}`
                        : `Powered By ${activeBrand} x Smarter.Poker`}
                    </div>
                  )}

                  <div
                    style={{
                      margin: '16px auto',
                      padding: '16px',
                      display: 'inline-block',
                      border: '3px solid #070b14',
                      borderRadius: '18px',
                      background: '#ffffff',
                      lineHeight: 0,
                    }}
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />

                  <h2
                    style={{
                      margin: '6px auto 8px',
                      maxWidth: '520px',
                      fontSize: '21px',
                      lineHeight: 1.25,
                      fontWeight: 900,
                      color: '#070b14',
                    }}
                  >
                    {qrMode === 'sms'
                      ? `Point Camera & Tap Send To Text "JOIN ${activeCode}" In 1.5 Seconds`
                      : 'Scan For Live Pocket Blind Clock, Seat Assignment & Alerts'}
                  </h2>

                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 800,
                      color: '#1e293b',
                      marginBottom: '16px',
                    }}
                  >
                    {`Smarter.Poker/Table-Scan/${activeCode}`}
                  </div>

                  {topLevels.length > 0 && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `repeat(${topLevels.length}, 1fr)`,
                        gap: '8px',
                        marginBottom: '16px',
                        padding: '12px',
                        borderRadius: '12px',
                        border: '1.5px solid #cbd5e1',
                        background: '#f8fafc',
                      }}
                    >
                      {topLevels.map((lvl) => (
                        <div key={lvl.level} style={{ fontSize: '12.5px' }}>
                          <div style={{ fontWeight: 900, color: '#070b14' }}>{`Level ${lvl.level}`}</div>
                          <div style={{ fontWeight: 700, color: '#334155' }}>
                            {`${Number(lvl.smallBlind || 0).toLocaleString()}/${Number(lvl.bigBlind || 0).toLocaleString()}`}
                          </div>
                          <div style={{ color: '#64748b' }}>{`${lvl.minutes}m`}</div>
                        </div>
                      ))}
                    </div>
                  )}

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
                    <span>Powered By Smarter.Poker</span>
                    <span>
                      {qrMode === 'sms'
                        ? '1.5-Second SMS Seat Check-In & Pocket Clock'
                        : 'Synchronized Pocket Blind Clock & Seat Waitlist'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          {/* SCREEN POWERED BY UTM FOOTER */}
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
              Powered By Smarter.Poker - Run Free Smart TV Poker Clocks & Printable QR Table-Tents
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
