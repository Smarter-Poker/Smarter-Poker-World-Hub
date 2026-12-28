import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';

export default function TableScanCheckInPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');

  const [loading, setLoading] = useState(true);
  const [table, setTable] = useState(null);
  const [showAllLevels, setShowAllLevels] = useState(false);

  // Fast 1-Tap Check-In State
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [preferredGame, setPreferredGame] = useState('NLH');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [onlineOptIn, setOnlineOptIn] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [checkInDone, setCheckInDone] = useState(null);

  const rawCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = table?.tableCode || rawCode || '';
  const isEs = lang === 'es';

  const loadTable = useCallback(async (codeStr) => {
    if (!codeStr) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/growth/table-scan?code=${encodeURIComponent(codeStr)}`);
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok && body.table) {
        setTable(body.table);
        if (body.table.preferredGame) {
          setPreferredGame(body.table.preferredGame);
        }
      }
    } catch {
      /* fallback gracefully */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    if (rawCode) {
      loadTable(rawCode);
    } else {
      setLoading(false);
    }
  }, [router.isReady, router.query.lang, rawCode, loadTable]);

  const toggleLanguage = () => {
    const nextLang = isEs ? 'en' : 'es';
    setLang(nextLang);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (nextLang === 'es') nextQuery.lang = 'es';
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const handleCheckIn = async (e) => {
    e.preventDefault();
    if (!activeCode) return;
    setSubmitting(true);
    setSubmitError('');
    setEmailSuggestion('');
    try {
      const res = await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableCode: activeCode,
          displayName: displayName.trim() || undefined,
          phone,
          email,
          city: table?.city || undefined,
          preferredGame,
          smsOptIn,
          onlineOptIn,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        if (body.suggestion) setEmailSuggestion(body.suggestion);
        setSubmitError(
          body.error ||
            (isEs
              ? 'Ingresa Tu Numero Celular O Correo Electronico Para Hacer Check-In.'
              : 'Please Enter Your Mobile Number Or Email Address To Check In.')
        );
        return;
      }
      setCheckInDone(body);
      setTable((prev) =>
        prev ? { ...prev, checkedInPlayers: Number(prev.checkedInPlayers || 0) + 1 } : prev
      );
    } catch {
      setSubmitError(isEs ? 'Error De Red Al Hacer Check-In.' : 'Network Error Completing Table Check-In.');
    } finally {
      setSubmitting(false);
    }
  };

  const blindLevels = Array.isArray(table?.blindLevels) ? table.blindLevels : [];
  const visibleLevels = showAllLevels ? blindLevels : blindLevels.slice(0, 5);

  return (
    <>
      <Head>
        <title>
          {isEs
            ? `Check-In De Mesa Y Ciegas En Vivo (${activeCode || 'QR'}) | Smarter.Poker`
            : `Live Table Seat Check-In And Blind Structure (${activeCode || 'QR'}) | Smarter.Poker`}
        </title>
        <meta
          name="description"
          content={
            isEs
              ? 'Check-In Rapido En 1 Toque Para Ver La Estructura De Ciegas En Vivo, Alertas De Asiento Por SMS Y Freerolls Gratis En Smarter.Poker.'
              : '1-Tap Mobile Poker Table Check-In For Live Tournament Blind Levels, SMS Seat Waitlist Alerts, And Free Daily Freeroll Invites.'
          }
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top center, rgba(16, 185, 129, 0.16), transparent 48%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '16px 14px 56px',
        }}
      >
        <div style={{ maxWidth: '540px', margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '16px',
            }}
          >
            <Link
              href="/start"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '48px',
                color: '#ffffff',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '16px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  background: '#10b981',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '14px',
                }}
              >
                SP
              </span>
              <span>Smarter.Poker</span>
            </Link>

            <button
              type="button"
              onClick={toggleLanguage}
              aria-label="Toggle Language English Or Spanish"
              style={{
                minHeight: '48px',
                padding: '0 14px',
                borderRadius: '12px',
                border: '1px solid rgba(255, 255, 255, 0.18)',
                background: '#111827',
                color: '#ffffff',
                fontSize: '13.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isEs ? 'EN / ES (ES)' : 'EN / ES (EN)'}
            </button>
          </header>

          {/* LIVE TABLE HEADER CARD */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '18px',
              padding: '20px 18px',
              marginBottom: '16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                marginBottom: '8px',
              }}
            >
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '8px',
                  background: 'rgba(16, 185, 129, 0.18)',
                  color: '#34d399',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {activeCode ? `TABLE ${activeCode}` : 'LIVE TABLE QR'}
              </span>

              {table && (
                <span style={{ fontSize: '12.5px', color: '#fbbf24', fontWeight: 800 }}>
                  {isEs
                    ? `${Number(table.checkedInPlayers || 0)} Jugadores En Check-In`
                    : `${Number(table.checkedInPlayers || 0)} Players Checked In`}
                </span>
              )}
            </div>

            <h1 style={{ margin: '0 0 6px', fontSize: '23px', lineHeight: 1.22, fontWeight: 900 }}>
              {loading && !table
                ? isEs
                  ? 'Conectando Con La Mesa En Vivo...'
                  : 'Loading Live Table Structure...'
                : table?.title ||
                  (isEs ? 'Check-In De Torneo Y Ciegas En Vivo' : 'Live Tournament Clock And Seat Check-In')}
            </h1>

            <div style={{ fontSize: '13.5px', color: '#cbd5e1' }}>
              {table?.hostName || 'Smarter.Poker Live Table'}
              {table?.city ? ` - ${[table.city, table.state].filter(Boolean).join(', ')}` : ''}
            </div>

            {table?.cobrandVendorName && (
              <div
                style={{
                  display: 'inline-block',
                  marginTop: '8px',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#fbbf24',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {isEs ? `Socio: ${table.cobrandVendorName}` : `Presented With ${table.cobrandVendorName}`}
              </div>
            )}
          </section>

          {/* 1-TAP MOBILE PLAYER CHECK-IN CARD */}
          <section
            style={{
              background: '#111827',
              border: '2px solid rgba(16, 185, 129, 0.5)',
              borderRadius: '20px',
              padding: '22px 18px',
              marginBottom: '18px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            }}
          >
            {checkInDone ? (
              <div>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: 'rgba(16, 185, 129, 0.2)',
                    color: '#34d399',
                    fontSize: '12px',
                    fontWeight: 800,
                    marginBottom: '8px',
                  }}
                >
                  {isEs
                    ? `CHECK-IN CONFIRMADO - PASE ${checkInDone.playerPassCode}`
                    : `SEAT CHECK-IN CONFIRMED - PASS ${checkInDone.playerPassCode}`}
                </div>

                <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                  {isEs
                    ? 'Ya Estas En La Lista De La Mesa!'
                    : 'You Are Checked In At This Table!'}
                </h2>

                <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {isEs
                    ? 'Sigue Los Niveles De Ciegas Abajo Y Aprovecha Tu Acceso Gratis Al Quiz EV Y Freerolls Diarios.'
                    : 'Your Seat And Blind Alert Preferences Are Active. Explore Live Blinds Below Or Warm Up With Our Free 3-Hand EV Spot Quiz.'}
                </p>

                <div style={{ display: 'grid', gap: '10px' }}>
                  <Link
                    href={checkInDone.playOnlineUrl || `/start/play-online?ref=lf_qr_${encodeURIComponent(activeCode)}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                      color: '#070b14',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '15px',
                    }}
                  >
                    {isEs ? 'Jugar Quiz EV De 3 Manos Gratis' : 'Take 3-Hand EV Spot Quiz + Freeroll Pass'}
                  </Link>

                  <Link
                    href="/freerolls"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      background: 'rgba(245, 158, 11, 0.14)',
                      color: '#fbbf24',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '14.5px',
                    }}
                  >
                    {isEs ? 'Ver Freerolls Diarios Gratis' : 'View Free Daily Online Freerolls'}
                  </Link>

                  {table?.charitySlug && (
                    <Link
                      href={`/charity/${encodeURIComponent(table.charitySlug)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#070b14',
                        color: '#e2e8f0',
                        textDecoration: 'none',
                        fontWeight: 700,
                        fontSize: '14px',
                      }}
                    >
                      {isEs ? 'Ver Pagina Del Torneo Benefico' : 'View Charity Event And Sponsors Page'}
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleCheckIn}>
                <h2 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 900 }}>
                  {isEs ? 'Check-In Rapido En 1 Toque' : '1-Tap Player Seat And Blind Alert Check-In'}
                </h2>

                <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  {isEs
                    ? 'Ingresa Tu Celular O Correo Para Recibir Avisos De Ciegas, Asientos Abiertos Y Torneos Gratis.'
                    : 'Enter Your Mobile Number Or Email For Live Seat Waitlist Updates, Blind Alerts, And Free Freeroll Invites.'}
                </p>

                {submitError && (
                  <div
                    role="alert"
                    style={{
                      background: 'rgba(239, 68, 68, 0.14)',
                      border: '1px solid rgba(239, 68, 68, 0.45)',
                      color: '#fca5a5',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      fontSize: '13.5px',
                      marginBottom: '14px',
                    }}
                  >
                    <div>{submitError}</div>
                    {emailSuggestion && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmail(emailSuggestion);
                          setEmailSuggestion('');
                          setSubmitError('');
                        }}
                        style={{
                          marginTop: '8px',
                          minHeight: '48px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid #34d399',
                          background: 'rgba(16, 185, 129, 0.2)',
                          color: '#34d399',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {isEs ? `Usar ${emailSuggestion}` : `Did You Mean ${emailSuggestion}? Tap To Fix`}
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gap: '12px' }}>
                  <div>
                    <label
                      htmlFor="ts-phone"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                    >
                      {isEs ? 'Numero Celular (Recomendado)' : 'Mobile Number (Fastest For Seat Alerts)'}
                    </label>
                    <input
                      id="ts-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(555) 234-5678"
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ts-email"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                    >
                      {isEs ? 'O Correo Electronico' : 'Or Email Address'}
                    </label>
                    <input
                      id="ts-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Player@Example.com"
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ts-name"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {isEs ? 'Tu Nombre O Iniciales (Para Lista De Espera)' : 'First Name Or Seat Initials (Optional)'}
                    </label>
                    <input
                      id="ts-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Chris M."
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minHeight: '48px',
                      padding: '8px 12px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      color: '#cbd5e1',
                      lineHeight: 1.4,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={smsOptIn}
                      onChange={(e) => setSmsOptIn(e.target.checked)}
                      style={{ width: '20px', height: '20px', accentColor: '#10b981', flexShrink: 0 }}
                    />
                    <span>
                      {isEs
                        ? 'Enviame Alertas Gratis Por SMS De Torneo Y Lista De Espera (Responde STOP Para Cancelar)'
                        : 'Send Me Free SMS Game And Waitlist Alerts (Reply STOP To Opt Out)'}
                    </span>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minHeight: '48px',
                      padding: '8px 12px',
                      borderRadius: '12px',
                      background: 'rgba(245, 158, 11, 0.07)',
                      border: '1px solid rgba(245, 158, 11, 0.25)',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      color: '#fde68a',
                      lineHeight: 1.4,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={onlineOptIn}
                      onChange={(e) => setOnlineOptIn(e.target.checked)}
                      style={{ width: '20px', height: '20px', accentColor: '#f59e0b', flexShrink: 0 }}
                    />
                    <span>
                      {isEs
                        ? 'Recibir Alertas Gratis De Freerolls Diarios Online Y Club Arena'
                        : 'Include Free Daily Online Freeroll Alerts And Club Arena Pass'}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      width: '100%',
                      minHeight: '54px',
                      borderRadius: '14px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '16.5px',
                      cursor: submitting ? 'wait' : 'pointer',
                    }}
                  >
                    {submitting
                      ? isEs
                        ? 'Confirmando Check-In...'
                        : 'Checking In...'
                      : isEs
                        ? 'Hacer Check-In En La Mesa Ahora'
                        : 'Check In To Table Now'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* LIVE BLIND STRUCTURE CARD */}
          {blindLevels.length > 0 && (
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '18px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '10px',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  {isEs ? 'Estructura De Ciegas De La Mesa' : 'Live Table Blind Schedule'}
                </h3>
                {blindLevels.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLevels((v) => !v)}
                    style={{
                      minHeight: '48px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      background: '#070b14',
                      color: '#34d399',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {showAllLevels
                      ? isEs
                        ? 'Ver Menos'
                        : 'Show Compact'
                      : isEs
                        ? `Ver Los ${blindLevels.length} Niveles`
                        : `View All ${blindLevels.length} Levels`}
                  </button>
                )}
              </div>

              <div
                style={{
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  background: '#070b14',
                  overflow: 'hidden',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                      <th style={{ padding: '9px 12px' }}>{isEs ? 'Nivel' : 'Lvl'}</th>
                      <th style={{ padding: '9px 12px' }}>{isEs ? 'Ciegas' : 'Blinds'}</th>
                      <th style={{ padding: '9px 12px' }}>Ante</th>
                      <th style={{ padding: '9px 12px' }}>Min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLevels.map((lvl) => (
                      <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 800, color: '#34d399' }}>{lvl.level}</td>
                        <td style={{ padding: '8px 12px', fontWeight: 700 }}>
                          {`${Number(lvl.smallBlind || 0).toLocaleString()} / ${Number(lvl.bigBlind || 0).toLocaleString()}`}
                        </td>
                        <td style={{ padding: '8px 12px', color: '#cbd5e1' }}>
                          {lvl.ante ? Number(lvl.ante).toLocaleString() : '-'}
                        </td>
                        <td style={{ padding: '8px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
