import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

export default function PrintableTableTentPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');
  const [table, setTable] = useState(null);
  const [loading, setLoading] = useState(true);

  const rawCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = table?.tableCode || rawCode || 'HG-LIVE01';
  const isEs = lang === 'es';

  const fetchTableDetails = useCallback(async (codeStr) => {
    if (!codeStr) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/growth/table-scan?code=${encodeURIComponent(codeStr)}`);
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok && body.table) {
        setTable(body.table);
      }
    } catch {
      /* fallback to URL code metadata */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    if (rawCode) {
      fetchTableDetails(rawCode);
    } else {
      setLoading(false);
    }
  }, [router.isReady, router.query.lang, rawCode, fetchTableDetails]);

  const toggleLanguage = () => {
    const nextLang = isEs ? 'en' : 'es';
    setLang(nextLang);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (nextLang === 'es') nextQuery.lang = 'es';
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const scanUrl = `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}`;

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(scanUrl, {
        margin: 4,
        pixelSize: 276,
        darkColor: '#070b14',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [scanUrl]);

  const displayTitle =
    table?.title ||
    (isEs ? 'Reloj De Torneo En Vivo Y Check-In De Mesa' : 'Live Tournament Clock And Table Seat Check-In');
  const displayHost = table?.hostName || 'Smarter.Poker Verified Host';
  const locationLine = [table?.city, table?.state].filter(Boolean).join(', ');
  const topLevels = Array.isArray(table?.blindLevels) ? table.blindLevels.slice(0, 4) : [];

  return (
    <>
      <Head>
        <title>
          {isEs
            ? `Carpa QR Imprimible De Mesa (${activeCode}) | Smarter.Poker`
            : `Printable Poker Table-Tent And QR Poster (${activeCode}) | Smarter.Poker`}
        </title>
        <meta
          name="description"
          content={
            isEs
              ? 'Carpa De Mesa Y Poster QR Listo Para Imprimir Para Check-In De Jugadores, Ciegas En Vivo Y Alertas De Lista De Espera.'
              : 'High-Contrast Print-Ready Folded Poker Table-Tent And Wall Poster With Inline QR Code For Live Blinds, Seat Waitlists, And Tournament Alerts.'
          }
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
        <div style={{ maxWidth: '860px', margin: '0 auto' }}>
          {/* SCREEN TOOLBAR (HIDDEN ON PRINT) */}
          <header
            className="no-print"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '16px',
              padding: '14px 18px',
              marginBottom: '24px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
              <Link
                href={isEs ? '/start?lang=es' : '/start'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '48px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  color: '#e2e8f0',
                  textDecoration: 'none',
                  fontWeight: 700,
                  fontSize: '14px',
                }}
              >
                {isEs ? '<- Volver Al Panel' : '<- Back To Setup'}
              </Link>

              <Link
                href={`/table-scan/${encodeURIComponent(activeCode)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '48px',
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
                {isEs ? 'Probar Vista Del Jugador' : 'Preview Player Check-In View'}
              </Link>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={toggleLanguage}
                aria-label="Toggle Language English Or Spanish"
                style={{
                  minHeight: '48px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  background: '#070b14',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                {isEs ? 'EN / ES (ES)' : 'EN / ES (EN)'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') window.print();
                }}
                style={{
                  minHeight: '48px',
                  padding: '0 20px',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '15px',
                  cursor: 'pointer',
                }}
              >
                {isEs ? 'Imprimir Carpa / Guardar PDF' : 'Print Table-Tent / Save As PDF'}
              </button>
            </div>
          </header>

          {/* PRINT-READY HIGH-CONTRAST FOLDED TABLE-TENT & WALL POSTER */}
          <article
            className="tent-printable-card"
            style={{
              background: '#ffffff',
              color: '#070b14',
              borderRadius: '20px',
              border: '3px solid #070b14',
              padding: '28px 28px 26px',
              maxWidth: '680px',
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
                marginBottom: '20px',
                fontSize: '11.5px',
                fontWeight: 800,
                letterSpacing: '1.2px',
                color: '#475569',
                textTransform: 'uppercase',
              }}
            >
              {isEs
                ? 'Linea De Pliegue Opcional - Doblar Para Mesa O Colocar En Pared / Recepcion'
                : 'Optional Tent Fold Line - Fold For Poker Table Or Post At Check-In Desk'}
            </div>

            <div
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
                marginBottom: '12px',
              }}
            >
              {`${isEs ? 'MESA VERIFICADA' : 'OFFICIAL TABLE CODE'}: ${activeCode}`}
            </div>

            <h1
              style={{
                margin: '0 0 6px',
                fontSize: '30px',
                lineHeight: 1.18,
                fontWeight: 900,
                color: '#070b14',
              }}
            >
              {loading && !table ? (isEs ? 'Cargando Mesa...' : 'Loading Table...') : displayTitle}
            </h1>

            <div style={{ fontSize: '15px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              {displayHost}
              {locationLine ? ` - ${locationLine}` : ''}
            </div>

            {table?.cobrandVendorName && (
              <div
                style={{
                  display: 'inline-block',
                  marginTop: '4px',
                  marginBottom: '8px',
                  padding: '4px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #070b14',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#070b14',
                }}
              >
                {isEs
                  ? `Socio Oficial De Evento: ${table.cobrandVendorName}`
                  : `Presented With ${table.cobrandVendorName}`}
              </div>
            )}

            <div
              style={{
                margin: '18px auto',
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
                fontSize: '22px',
                lineHeight: 1.25,
                fontWeight: 900,
                color: '#070b14',
              }}
            >
              {isEs
                ? 'Escanea Para Ver Ciegas En Vivo, Lista De Espera Y Alertas Gratis De Torneo'
                : 'Scan For Live Blinds, Seat Waitlist & Free Tournament Alerts'}
            </h2>

            <div
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: '#1e293b',
                marginBottom: '18px',
              }}
            >
              {`smarter.poker/table-scan/${activeCode}`}
            </div>

            {topLevels.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${topLevels.length}, 1fr)`,
                  gap: '8px',
                  marginBottom: '18px',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1.5px solid #cbd5e1',
                  background: '#f8fafc',
                }}
              >
                {topLevels.map((lvl) => (
                  <div key={lvl.level} style={{ fontSize: '12.5px' }}>
                    <div style={{ fontWeight: 900, color: '#070b14' }}>{`${isEs ? 'Nivel' : 'Level'} ${lvl.level}`}</div>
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
              <span>Smarter.Poker</span>
              <span>
                {isEs
                  ? 'Software 100% Gratis De Reloj De Torneo Y Lista De Espera'
                  : '100% Free Live Tournament Clock, Waitlist & GTO Suite'}
              </span>
            </div>
          </article>
        </div>
      </div>
    </>
  );
}
