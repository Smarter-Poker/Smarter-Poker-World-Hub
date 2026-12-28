import React, { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { calculateHomeGamePlan } from '../../src/lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

const CHIP_DENOM_OPTIONS = [1, 5, 25, 100];
const GAME_OPTIONS = ['NLH', 'PLO', 'Mixed NLH / PLO', 'Short Deck'];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function StartHomeGamePage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');
  const [isCampus, setIsCampus] = useState(false);

  // Live Interactive Calculator State
  const [players, setPlayers] = useState(9);
  const [buyIn, setBuyIn] = useState(40);
  const [durationHours, setDurationHours] = useState(3.5);
  const [smallestChip, setSmallestChip] = useState(25);
  const [rebuysExpected, setRebuysExpected] = useState(3);

  // Step 1 Capture State
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [onlineOptIn, setOnlineOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  // Unlocked Clock & Session State
  const [captureToken, setCaptureToken] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [clockUnlocked, setClockUnlocked] = useState(false);
  const [fullScreenClock, setFullScreenClock] = useState(false);
  const [currentLevelIdx, setCurrentLevelIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [clockRunning, setClockRunning] = useState(false);

  // Step 2 Enrichment & Viral State
  const [displayName, setDisplayName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [preferredGame, setPreferredGame] = useState('NLH');
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  const [inviteCount, setInviteCount] = useState(0);
  const [inviteCopied, setInviteCopied] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    if (router.query.mode === 'campus') setIsCampus(true);
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
  }, [router.isReady, router.query.lang, router.query.mode, router.query.city]);

  const isEs = lang === 'es';

  const plan = useMemo(
    () =>
      calculateHomeGamePlan({
        players,
        buyIn,
        durationHours,
        smallestChip,
        rebuysExpected,
      }),
    [players, buyIn, durationHours, smallestChip, rebuysExpected]
  );

  useEffect(() => {
    if (!clockRunning) {
      const level = plan.blindLevels[currentLevelIdx] || plan.blindLevels[0];
      if (level) {
        setSecondsLeft(level.minutes * 60);
      }
    }
  }, [plan.levelMinutes]);

  useEffect(() => {
    if (!clockRunning) return undefined;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setCurrentLevelIdx((idx) => {
          const nextIdx = Math.min(plan.blindLevels.length - 1, idx + 1);
          const nextLevel = plan.blindLevels[nextIdx] || plan.blindLevels[plan.blindLevels.length - 1];
          setSecondsLeft((nextLevel?.minutes || 20) * 60);
          return nextIdx;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockRunning, plan.blindLevels]);

  const activeLevel = plan.blindLevels[currentLevelIdx] || plan.blindLevels[0];
  const nextLevel = plan.blindLevels[currentLevelIdx + 1] || null;

  const qrSvg = useMemo(() => {
    if (!tableCode) return '';
    try {
      return renderQrSvgString(`https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}`, {
        margin: 3,
        pixelSize: fullScreenClock ? 210 : 168,
        darkColor: '#070b14',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [tableCode, fullScreenClock]);

  const toggleLanguage = () => {
    const nextLang = isEs ? 'en' : 'es';
    setLang(nextLang);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (nextLang === 'es') nextQuery.lang = 'es';
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    setStep1Loading(true);
    setStep1Error('');
    setEmailSuggestion('');
    try {
      const ref = typeof router.query.ref === 'string' ? router.query.ref : undefined;
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 1,
          vertical: isCampus ? 'college_corporate' : 'home_games',
          roleType: 'host',
          email,
          phone,
          smsOptIn,
          onlineOptIn,
          ref,
          city: city || undefined,
          state: stateCode || undefined,
          language: isEs ? 'es' : 'en',
          landingPath: router.asPath || '/start/home-game',
          utmSource: typeof router.query.utm_source === 'string' ? router.query.utm_source : undefined,
          utmMedium: typeof router.query.utm_medium === 'string' ? router.query.utm_medium : undefined,
          utmCampaign: typeof router.query.utm_campaign === 'string' ? router.query.utm_campaign : undefined,
          utmContent: typeof router.query.utm_content === 'string' ? router.query.utm_content : undefined,
          toolConfig: {
            players: plan.players,
            buyIn: plan.buyIn,
            durationHours,
            smallestChip,
            rebuysExpected: plan.rebuysExpected,
            blindLevels: plan.blindLevels,
            campusMode: isCampus,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            (isEs ? 'Por Favor Revisa Tu Correo O Celular.' : 'Please Check Your Email Address Or Mobile Number.')
        );
        return;
      }
      setCaptureToken(data.captureToken || '');
      setTableCode(data.tableCode || '');
      setInviteCount(Number(data.inviteCount || 0));
      setCurrentLevelIdx(0);
      setSecondsLeft((plan.blindLevels[0]?.minutes || 20) * 60);
      setClockUnlocked(true);
    } catch {
      setStep1Error(
        isEs ? 'Error De Red Al Desbloquear El Reloj.' : 'Network Error While Unlocking Tournament Clock.'
      );
    } finally {
      setStep1Loading(false);
    }
  };

  const handleStep2Submit = async (e) => {
    e.preventDefault();
    if (!captureToken) return;
    setStep2Loading(true);
    setStep2Error('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: 'host',
          displayName,
          organizationName,
          city,
          state: stateCode,
          expectedPlayers: plan.players,
          tableCount: plan.tablesNeeded,
          buyIn: plan.buyIn,
          durationHours,
          preferredGame,
          toolConfig: {
            players: plan.players,
            buyIn: plan.buyIn,
            durationHours,
            smallestChip,
            rebuysExpected: plan.rebuysExpected,
            blindLevels: plan.blindLevels,
            campusMode: isCampus,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(data.error || (isEs ? 'No Se Pudo Guardar El Perfil.' : 'Could Not Save Host Settings.'));
        return;
      }
      if (data.tableCode) setTableCode(data.tableCode);
      setStep2Saved(true);
    } catch {
      setStep2Error(isEs ? 'Error De Conexion.' : 'Connection Error Saving Host Settings.');
    } finally {
      setStep2Loading(false);
    }
  };

  const handleInviteTable = async (viaSms = false) => {
    if (!tableCode) return;
    const scanUrl = `https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}`;
    const shareMsg = isEs
      ? `Mesa De Poker En Vivo (${tableCode}): Consulta Ciegas Y Haz Check-In Gratis En ${scanUrl}`
      : `Live Poker Table (${tableCode}): Check Live Blinds And Claim Your Seat Alert At ${scanUrl}`;

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareMsg);
        setInviteCopied(true);
        window.setTimeout(() => setInviteCopied(false), 3500);
      }
    } catch {
      /* clipboard unavailable */
    }

    if (captureToken) {
      fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_invite',
          captureToken,
          invitedCount: 1,
        }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d?.ok) setInviteCount(Number(d.inviteCount || 0));
        })
        .catch(() => {});
    }

    if (viaSms && typeof window !== 'undefined') {
      window.location.href = `sms:?&body=${encodeURIComponent(shareMsg)}`;
    }
  };

  const selectLevel = (idx) => {
    const clamped = Math.max(0, Math.min(plan.blindLevels.length - 1, idx));
    setCurrentLevelIdx(clamped);
    const lvl = plan.blindLevels[clamped];
    setSecondsLeft((lvl?.minutes || 20) * 60);
  };

  return (
    <>
      <Head>
        <title>
          {isEs
            ? 'Calculadora De Fichas Y Reloj De Torneo Gratis Para TV | Smarter.Poker'
            : 'Free Home Game Chip Calculator And Live TV Tournament Blind Clock | Smarter.Poker'}
        </title>
        <meta
          name="description"
          content={
            isEs
              ? 'Calculadora Interactiva De Fichas, Estructura De Ciegas, Reloj De Torneo En Pantalla Completa Con Codigo QR Y Lista De Espera Gratis.'
              : '100% Free Interactive Poker Chip Breakdown Calculator, Blind Schedule Generator, Live TV Tournament Clock With QR Seat Check-In, And Printable Table-Tents.'
          }
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(16, 185, 129, 0.14), transparent 45%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: fullScreenClock ? '16px' : '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: fullScreenClock ? '1280px' : '1080px', margin: '0 auto' }}>
          {!fullScreenClock && (
            <header
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                paddingBottom: '18px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <Link
                href={isEs ? '/start?lang=es' : '/start'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  minHeight: '48px',
                  color: '#34d399',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '15px',
                }}
              >
                <span>{isEs ? '<- Todas Las Herramientas Gratis' : '<- All Free Poker Tools'}</span>
              </Link>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsCampus((v) => !v)}
                  style={{
                    minHeight: '48px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: isCampus
                      ? '1px solid rgba(245, 158, 11, 0.6)'
                      : '1px solid rgba(255, 255, 255, 0.14)',
                    background: isCampus ? 'rgba(245, 158, 11, 0.16)' : '#111827',
                    color: isCampus ? '#fbbf24' : '#cbd5e1',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isEs ? 'Modo Campus / Empresa' : 'Campus And Corporate Mode'}
                </button>

                <button
                  type="button"
                  onClick={toggleLanguage}
                  aria-label="Toggle Language English Or Spanish"
                  style={{
                    minHeight: '48px',
                    minWidth: '84px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    background: '#111827',
                    color: '#ffffff',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isEs ? 'EN / ES (ES)' : 'EN / ES (EN)'}
                </button>
              </div>
            </header>
          )}

          {!fullScreenClock && (
            <section style={{ padding: '26px 0 18px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <span
                  style={{
                    padding: '5px 12px',
                    borderRadius: '999px',
                    background: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    color: '#34d399',
                    fontSize: '12px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                  }}
                >
                  {isEs ? 'Software 100% Gratis Para Torneos' : '100% Free Event Tournament Software'}
                </span>
                {isCampus && (
                  <span
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      background: 'rgba(245, 158, 11, 0.16)',
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      color: '#fbbf24',
                      fontSize: '12px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                    }}
                  >
                    {isEs
                      ? 'Edicion Club Universitario Y Corporativo'
                      : 'College And Corporate Poker Club Suite'}
                  </span>
                )}
              </div>

              <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
                {isCampus
                  ? isEs
                    ? 'Suite Gratis De Torneo Para Clubes Universitarios Y Equipos'
                    : 'Campus And Corporate Poker Tournament Clock And Chip Planner'
                  : isEs
                    ? 'Calculadora De Fichas Y Reloj De Torneo En Vivo Para TV'
                    : 'Home Game Chip Distribution And Live TV Tournament Clock'}
              </h1>

              <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '760px' }}>
                {isEs
                  ? 'Ajusta Tus Jugadores Y Duracion Abajo Para Calcular Las Fichas Exactas Por Jugador Y Desbloquear Tu Reloj En Pantalla Completa Con Check-In QR.'
                  : 'Adjust Your Players And Target Duration Below To Calculate Exact Starting Chip Stacks And Unlock Your Full-Screen Live TV Blind Clock With QR Check-In.'}
              </p>
            </section>
          )}

          {/* LIVE TV TOURNAMENT CLOCK MODE (UNLOCKED AFTER STEP 1) */}
          {clockUnlocked && (
            <section
              style={{
                background: 'linear-gradient(160deg, #0b1324 0%, #111827 100%)',
                border: '2px solid rgba(16, 185, 129, 0.5)',
                borderRadius: '22px',
                padding: fullScreenClock ? '32px 28px' : '24px 20px',
                marginBottom: '26px',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '18px',
                }}
              >
                <div>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      background: 'rgba(16, 185, 129, 0.2)',
                      color: '#34d399',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {isEs ? `CODIGO DE MESA: ${tableCode}` : `LIVE TABLE CODE: ${tableCode}`}
                  </span>
                  <h2 style={{ margin: '8px 0 0', fontSize: fullScreenClock ? '30px' : '22px', fontWeight: 900 }}>
                    {organizationName ||
                      (displayName
                        ? `${displayName} - ${isEs ? 'Torneo En Vivo' : 'Live Tournament Clock'}`
                        : isEs
                          ? 'Reloj De Torneo En Vivo Smarter.Poker'
                          : 'Smarter.Poker Live TV Tournament Clock')}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setFullScreenClock((v) => !v)}
                  style={{
                    minHeight: '48px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    border: '1px solid rgba(245, 158, 11, 0.45)',
                    background: 'rgba(245, 158, 11, 0.14)',
                    color: '#fbbf24',
                    fontWeight: 800,
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  {fullScreenClock
                    ? isEs
                      ? 'Salir De Modo TV'
                      : 'Exit Full-Screen TV Mode'
                    : isEs
                      ? 'Modo Pantalla Completa TV'
                      : 'Full-Screen TV Clock Mode'}
                </button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: '20px',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    background: '#070b14',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '18px',
                    padding: '22px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                    {isEs ? `Nivel Actual ${activeLevel?.level || 1}` : `Current Blind Level ${activeLevel?.level || 1}`}
                  </div>

                  <div
                    style={{
                      fontSize: fullScreenClock ? 'clamp(56px, 10vw, 104px)' : 'clamp(46px, 8vw, 72px)',
                      fontWeight: 900,
                      color: clockRunning ? '#34d399' : '#ffffff',
                      fontVariantNumeric: 'tabular-nums',
                      letterSpacing: '2px',
                      margin: '8px 0',
                    }}
                  >
                    {formatClock(secondsLeft)}
                  </div>

                  <div
                    style={{
                      fontSize: fullScreenClock ? '34px' : '26px',
                      fontWeight: 900,
                      color: '#fbbf24',
                      marginBottom: '6px',
                    }}
                  >
                    {`${activeLevel?.smallBlind?.toLocaleString()} / ${activeLevel?.bigBlind?.toLocaleString()}`}
                    {activeLevel?.ante ? ` (${isEs ? 'Ante' : 'BB Ante'} ${activeLevel.ante.toLocaleString()})` : ''}
                  </div>

                  <div style={{ fontSize: '14px', color: '#cbd5e1', marginBottom: '18px' }}>
                    {nextLevel
                      ? isEs
                        ? `Siguiente Nivel ${nextLevel.level}: ${nextLevel.smallBlind.toLocaleString()} / ${nextLevel.bigBlind.toLocaleString()}${nextLevel.ante ? ` (Ante ${nextLevel.ante.toLocaleString()})` : ''}`
                        : `Next Level ${nextLevel.level}: ${nextLevel.smallBlind.toLocaleString()} / ${nextLevel.bigBlind.toLocaleString()}${nextLevel.ante ? ` (BB Ante ${nextLevel.ante.toLocaleString()})` : ''}`
                      : isEs
                        ? 'Nivel Final Del Torneo'
                        : 'Final Scheduled Blind Level'}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setClockRunning((r) => !r)}
                      style={{
                        minHeight: '48px',
                        padding: '0 22px',
                        borderRadius: '12px',
                        border: 'none',
                        background: clockRunning ? '#f59e0b' : '#10b981',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '15px',
                        cursor: 'pointer',
                      }}
                    >
                      {clockRunning
                        ? isEs
                          ? 'Pausar Reloj'
                          : 'Pause Clock'
                        : isEs
                          ? 'Iniciar Reloj'
                          : 'Start / Resume Clock'}
                    </button>

                    <button
                      type="button"
                      onClick={() => selectLevel(currentLevelIdx - 1)}
                      disabled={currentLevelIdx === 0}
                      style={{
                        minHeight: '48px',
                        padding: '0 14px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#e2e8f0',
                        fontWeight: 700,
                        fontSize: '14px',
                        cursor: currentLevelIdx === 0 ? 'not-allowed' : 'pointer',
                        opacity: currentLevelIdx === 0 ? 0.5 : 1,
                      }}
                    >
                      {isEs ? 'Nivel Anterior' : 'Prev Level'}
                    </button>

                    <button
                      type="button"
                      onClick={() => selectLevel(currentLevelIdx + 1)}
                      disabled={currentLevelIdx >= plan.blindLevels.length - 1}
                      style={{
                        minHeight: '48px',
                        padding: '0 14px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#e2e8f0',
                        fontWeight: 700,
                        fontSize: '14px',
                        cursor: currentLevelIdx >= plan.blindLevels.length - 1 ? 'not-allowed' : 'pointer',
                        opacity: currentLevelIdx >= plan.blindLevels.length - 1 ? 0.5 : 1,
                      }}
                    >
                      {isEs ? 'Siguiente Nivel' : 'Next Level'}
                    </button>

                    <button
                      type="button"
                      onClick={() => selectLevel(currentLevelIdx)}
                      style={{
                        minHeight: '48px',
                        padding: '0 14px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#cbd5e1',
                        fontWeight: 700,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      {isEs ? 'Reiniciar Nivel' : 'Reset Level'}
                    </button>
                  </div>
                </div>

                {/* EMBEDDED LIVE QR CHECK-IN CARD */}
                <div
                  style={{
                    background: '#070b14',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: '18px',
                    padding: '22px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 800,
                      color: '#34d399',
                      textTransform: 'uppercase',
                      marginBottom: '10px',
                    }}
                  >
                    {isEs ? 'Check-In QR Para Jugadores En La Mesa' : 'Player Seat Check-In And Blind Alerts'}
                  </div>

                  {qrSvg && (
                    <div
                      style={{
                        background: '#ffffff',
                        padding: '10px',
                        borderRadius: '14px',
                        marginBottom: '12px',
                        lineHeight: 0,
                      }}
                      dangerouslySetInnerHTML={{ __html: qrSvg }}
                    />
                  )}

                  <div style={{ fontSize: '14px', color: '#e2e8f0', fontWeight: 700, marginBottom: '6px' }}>
                    {isEs
                      ? 'Escanea Con Tu Celular Para Ver Ciegas En Vivo Y Recibir Alertas Gratis'
                      : 'Players Scan From The TV Or Table To Follow Blinds In Real Time'}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#94a3b8', marginBottom: '14px' }}>
                    {`smarter.poker/table-scan/${tableCode}`}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', width: '100%' }}>
                    <Link
                      href={`/table-tent/${encodeURIComponent(tableCode)}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        padding: '0 16px',
                        borderRadius: '12px',
                        background: 'rgba(16, 185, 129, 0.16)',
                        border: '1px solid rgba(16, 185, 129, 0.45)',
                        color: '#34d399',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '14px',
                      }}
                    >
                      {isEs ? 'Imprimir Carpa QR De Mesa' : 'Printable QR Table-Tent'}
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleInviteTable(false)}
                      style={{
                        minHeight: '48px',
                        padding: '0 16px',
                        borderRadius: '12px',
                        border: '1px solid rgba(245, 158, 11, 0.45)',
                        background: 'rgba(245, 158, 11, 0.14)',
                        color: '#fbbf24',
                        fontWeight: 800,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      {inviteCopied
                        ? isEs
                          ? 'Enlace Copiado!'
                          : 'Invite Link Copied!'
                        : isEs
                          ? 'Invitar A Tu Mesa'
                          : 'Invite Your Table'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInviteTable(true)}
                      style={{
                        minHeight: '48px',
                        padding: '0 16px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#f8fafc',
                        fontWeight: 700,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      {isEs ? 'Enviar Invitacion SMS' : 'Text Table Via SMS'}
                    </button>
                  </div>

                  {inviteCount > 0 && (
                    <div style={{ marginTop: '10px', fontSize: '12.5px', color: '#34d399', fontWeight: 700 }}>
                      {isEs
                        ? `Invitaciones Enviadas A Jugadores: ${inviteCount}`
                        : `Table Invites Shared This Session: ${inviteCount}`}
                    </div>
                  )}
                </div>
              </div>

              {/* ONLINE BACKUP BRIDGE */}
              <div
                style={{
                  marginTop: '18px',
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.32)',
                  borderRadius: '14px',
                  padding: '16px 18px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: '#fbbf24' }}>
                    {isEs
                      ? 'Partida Con Pocos Jugadores O Cancelada? Abre Tu Mesa Privada Online En Club Arena'
                      : 'Game Short-Handed Or Rained Out? Launch Private Online Club Arena Table'}
                  </div>
                  <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '3px' }}>
                    {isEs
                      ? 'Manten Tu Grupo Activo Entre Partidas En Vivo Con Mesas Privadas Gratis NLH Y PLO.'
                      : 'Keep Your Regular Crew Playing Between Live Nights With Free Private NLH And PLO Tables.'}
                  </div>
                </div>
                <Link
                  href="/hub/club-arena"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '48px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                    color: '#070b14',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                  }}
                >
                  {isEs ? 'Abrir Mesa En Club Arena' : 'Launch Club Arena Table'}
                </Link>
              </div>
            </section>
          )}

          {!fullScreenClock && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: '22px',
                alignItems: 'start',
              }}
            >
              {/* LEFT: INTERACTIVE CHIP & BLIND CALCULATOR */}
              <section
                style={{
                  background: '#111827',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '18px',
                  padding: '22px',
                }}
              >
                <h2 style={{ margin: '0 0 16px', fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
                  {isEs ? '1. Configura Tu Torneo En Vivo' : '1. Live Chip And Blind Schedule Calculator'}
                </h2>

                <div style={{ display: 'grid', gap: '16px' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label htmlFor="hg-players" style={{ fontSize: '14px', fontWeight: 700, color: '#cbd5e1' }}>
                        {isEs ? 'Jugadores Esperados' : 'Expected Players'}
                      </label>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: '#34d399' }}>
                        {`${plan.players} (${plan.tablesNeeded} ${plan.tablesNeeded === 1 ? (isEs ? 'Mesa' : 'Table') : isEs ? 'Mesas' : 'Tables'})`}
                      </span>
                    </div>
                    <input
                      id="hg-players"
                      type="range"
                      min="4"
                      max="90"
                      value={players}
                      onChange={(e) => setPlayers(Number(e.target.value))}
                      style={{ width: '100%', minHeight: '48px', accentColor: '#10b981', cursor: 'pointer' }}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label htmlFor="hg-duration" style={{ fontSize: '14px', fontWeight: 700, color: '#cbd5e1' }}>
                        {isEs ? 'Duracion Objetivo (Horas)' : 'Target Tournament Duration (Hours)'}
                      </label>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: '#fbbf24' }}>
                        {`${durationHours}h (${plan.levelMinutes}m ${isEs ? 'Niveles' : 'Levels'})`}
                      </span>
                    </div>
                    <input
                      id="hg-duration"
                      type="range"
                      min="2"
                      max="8"
                      step="0.5"
                      value={durationHours}
                      onChange={(e) => setDurationHours(Number(e.target.value))}
                      style={{ width: '100%', minHeight: '48px', accentColor: '#f59e0b', cursor: 'pointer' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label
                        htmlFor="hg-buyin"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}
                      >
                        {isEs ? 'Puntos De Entrada' : 'Entry Stack Points'}
                      </label>
                      <input
                        id="hg-buyin"
                        type="number"
                        min="5"
                        max="5000"
                        value={buyIn}
                        onChange={(e) => setBuyIn(Number(e.target.value))}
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

                    <div>
                      <label
                        htmlFor="hg-rebuys"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}
                      >
                        {isEs ? 'Re-Entradas Est.' : 'Expected Re-Entries'}
                      </label>
                      <input
                        id="hg-rebuys"
                        type="number"
                        min="0"
                        max="100"
                        value={rebuysExpected}
                        onChange={(e) => setRebuysExpected(Number(e.target.value))}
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
                  </div>

                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '8px' }}>
                      {isEs ? 'Denominacion De Ficha Mas Pequena' : 'Smallest Chip Denomination'}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                      {CHIP_DENOM_OPTIONS.map((denom) => (
                        <button
                          key={denom}
                          type="button"
                          onClick={() => setSmallestChip(denom)}
                          style={{
                            minHeight: '48px',
                            borderRadius: '12px',
                            border:
                              smallestChip === denom
                                ? '2px solid #10b981'
                                : '1px solid rgba(255, 255, 255, 0.14)',
                            background: smallestChip === denom ? 'rgba(16, 185, 129, 0.18)' : '#070b14',
                            color: smallestChip === denom ? '#34d399' : '#e2e8f0',
                            fontWeight: 800,
                            fontSize: '15px',
                            cursor: 'pointer',
                          }}
                        >
                          {denom}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* STARTING STACK & CHIP BREAKDOWN */}
                <div
                  style={{
                    marginTop: '20px',
                    background: '#070b14',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '14px',
                    padding: '16px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 800, color: '#cbd5e1' }}>
                      {isEs ? 'Fichas Iniciales Por Jugador' : 'Starting Stack Per Player'}
                    </span>
                    <span style={{ fontSize: '20px', fontWeight: 900, color: '#34d399' }}>
                      {`${plan.startingStack.toLocaleString()} ${isEs ? 'Fichas' : 'Chips'}`}
                    </span>
                  </div>

                  <div style={{ display: 'grid', gap: '8px' }}>
                    {plan.chipsPerPlayer.map((chip) => (
                      <div
                        key={chip.denom}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 12px',
                          borderRadius: '10px',
                          background: '#111827',
                          fontSize: '13.5px',
                        }}
                      >
                        <span style={{ fontWeight: 700, color: '#f8fafc' }}>
                          {`${chip.color} (${chip.denom.toLocaleString()})`}
                        </span>
                        <span style={{ color: '#fbbf24', fontWeight: 800 }}>
                          {`${chip.count}x = ${chip.subtotal.toLocaleString()}`}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div
                    style={{
                      marginTop: '12px',
                      paddingTop: '12px',
                      borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontSize: '13px',
                      color: '#94a3b8',
                    }}
                  >
                    <span>
                      {isEs
                        ? `Distribucion De Premios (${plan.totalPrizePool.toLocaleString()} Total):`
                        : `Trophy Split (${plan.totalPrizePool.toLocaleString()} Total Points):`}
                    </span>
                    <span style={{ color: '#e2e8f0', fontWeight: 700 }}>
                      {plan.payouts.map((p) => `#${p.place}: ${p.pct}% (${p.amount})`).join(' | ')}
                    </span>
                  </div>
                </div>

                {/* BLIND LEVELS PREVIEW */}
                <div style={{ marginTop: '18px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#cbd5e1', marginBottom: '10px' }}>
                    {isEs
                      ? `Estructura De Ciegas (${plan.blindLevels.length} Niveles De ${plan.levelMinutes} Min)`
                      : `Generated Blind Schedule (${plan.blindLevels.length} Levels x ${plan.levelMinutes} Min)`}
                  </div>
                  <div
                    style={{
                      maxHeight: '240px',
                      overflowY: 'auto',
                      borderRadius: '12px',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      background: '#070b14',
                    }}
                  >
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                          <th style={{ padding: '10px 12px' }}>{isEs ? 'Nivel' : 'Lvl'}</th>
                          <th style={{ padding: '10px 12px' }}>{isEs ? 'Ciegas' : 'SB / BB'}</th>
                          <th style={{ padding: '10px 12px' }}>Ante</th>
                          <th style={{ padding: '10px 12px' }}>Min</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plan.blindLevels.map((lvl) => (
                          <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                            <td style={{ padding: '8px 12px', fontWeight: 800, color: '#34d399' }}>{lvl.level}</td>
                            <td style={{ padding: '8px 12px', fontWeight: 700 }}>
                              {`${lvl.smallBlind.toLocaleString()} / ${lvl.bigBlind.toLocaleString()}`}
                            </td>
                            <td style={{ padding: '8px 12px', color: '#cbd5e1' }}>
                              {lvl.ante ? lvl.ante.toLocaleString() : '-'}
                            </td>
                            <td style={{ padding: '8px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE */}
              <section
                style={{
                  background: '#111827',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '18px',
                  padding: '24px 22px',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
                }}
              >
                {!clockUnlocked ? (
                  <form onSubmit={handleStep1Submit}>
                    <div
                      style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '8px',
                        background: 'rgba(16, 185, 129, 0.16)',
                        color: '#34d399',
                        fontSize: '12px',
                        fontWeight: 800,
                        marginBottom: '10px',
                      }}
                    >
                      {isEs ? 'PASO 1 DE 2 - DESBLOQUEO INSTANTANEO' : 'STEP 1 OF 2 - INSTANT FREE UNLOCK'}
                    </div>

                    <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900, color: '#ffffff' }}>
                      {isEs
                        ? 'Desbloquea Tu Reloj De Torneo En Pantalla Completa + QR De Mesa'
                        : 'Unlock Full-Screen Live TV Clock And Table QR Check-In'}
                    </h2>

                    <p style={{ margin: '0 0 18px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                      {isEs
                        ? 'Ingresa Tu Correo O Celular Para Guardar Tu Estructura, Activar El Reloj Con Sonido/Conteo Y Generar El Codigo QR De Tu Mesa.'
                        : 'Enter Your Email Or Mobile Number To Save Your Blind Structure, Launch Full-Screen TV Clock Mode, And Generate Your Table Check-In QR.'}
                    </p>

                    {step1Error && (
                      <div
                        role="alert"
                        style={{
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.45)',
                          color: '#fca5a5',
                          padding: '12px 14px',
                          borderRadius: '12px',
                          fontSize: '14px',
                          marginBottom: '14px',
                        }}
                      >
                        <div>{step1Error}</div>
                        {emailSuggestion && (
                          <button
                            type="button"
                            onClick={() => {
                              setEmail(emailSuggestion);
                              setEmailSuggestion('');
                              setStep1Error('');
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

                    <div style={{ display: 'grid', gap: '14px' }}>
                      <div>
                        <label
                          htmlFor="hg-email"
                          style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                        >
                          {isEs ? 'Correo Electronico Del Anfitrion' : 'Host Email Address'}
                        </label>
                        <input
                          id="hg-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Host@Example.com"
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
                          htmlFor="hg-phone"
                          style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                        >
                          {isEs ? 'O Numero Celular (Para Alertas SMS)' : 'Or Mobile Number (For SMS Seat Waitlist)'}
                        </label>
                        <input
                          id="hg-phone"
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
                          fontSize: '13px',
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

                      <button
                        type="submit"
                        disabled={step1Loading}
                        style={{
                          width: '100%',
                          minHeight: '52px',
                          borderRadius: '14px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #10b981, #059669)',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '16px',
                          cursor: step1Loading ? 'wait' : 'pointer',
                        }}
                      >
                        {step1Loading
                          ? isEs
                            ? 'Activando Reloj De Torneo...'
                            : 'Unlocking Live TV Clock...'
                          : isEs
                            ? 'Activar Reloj De Torneo Gratis En Vivo'
                            : 'Launch Free Full-Screen TV Clock Now'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleStep2Submit}>
                    <div
                      style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '8px',
                        background: 'rgba(245, 158, 11, 0.16)',
                        color: '#fbbf24',
                        fontSize: '12px',
                        fontWeight: 800,
                        marginBottom: '10px',
                      }}
                    >
                      {isEs ? 'PASO 2 DE 2 - PERSONALIZA TU MESA' : 'STEP 2 OF 2 - CUSTOMIZE YOUR TABLE'}
                    </div>

                    <h2 style={{ margin: '0 0 8px', fontSize: '21px', fontWeight: 900, color: '#ffffff' }}>
                      {isEs
                        ? 'Personaliza Tu Carpa QR Imprimible Y Nombre De Partida'
                        : 'Personalize Your Printable Table-Tent And Host Branding'}
                    </h2>

                    <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                      {isEs
                        ? 'Agrega Tu Nombre Y Ciudad Para Que Aparezcan En El Reloj De TV Y En El Cartel QR Imprimible De Tu Mesa.'
                        : 'Add Your Host Name And City So Players See Your Custom Table Title When Scanning Your QR Table-Tent.'}
                    </p>

                    {step2Error && (
                      <div
                        role="alert"
                        style={{
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.45)',
                          color: '#fca5a5',
                          padding: '10px 14px',
                          borderRadius: '10px',
                          fontSize: '13.5px',
                          marginBottom: '12px',
                        }}
                      >
                        {step2Error}
                      </div>
                    )}

                    {step2Saved && (
                      <div
                        style={{
                          background: 'rgba(16, 185, 129, 0.16)',
                          border: '1px solid rgba(16, 185, 129, 0.45)',
                          color: '#34d399',
                          padding: '12px 14px',
                          borderRadius: '12px',
                          fontSize: '14px',
                          fontWeight: 700,
                          marginBottom: '14px',
                        }}
                      >
                        {isEs
                          ? 'Configuracion Guardada! Tu Carpa QR De Mesa Ya Incluye Tu Nombre.'
                          : 'Host Profile Saved! Your Printable Table-Tent And Live QR Are Updated.'}
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: '12px' }}>
                      <div>
                        <label
                          htmlFor="hg-host-name"
                          style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                        >
                          {isEs ? 'Tu Nombre De Anfitrion' : 'Host Name'}
                        </label>
                        <input
                          id="hg-host-name"
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Mike Anderson"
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

                      <div>
                        <label
                          htmlFor="hg-org-name"
                          style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                        >
                          {isCampus
                            ? isEs
                              ? 'Nombre Del Club Universitario O Equipo'
                              : 'Campus Club Or Corporate League Name'
                            : isEs
                              ? 'Nombre De Tu Partida Regular'
                              : 'Home Game Or League Title'}
                        </label>
                        <input
                          id="hg-org-name"
                          type="text"
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder="Friday Night Championship"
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

                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
                        <div>
                          <label
                            htmlFor="hg-city"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                          >
                            {isEs ? 'Ciudad' : 'City'}
                          </label>
                          <input
                            id="hg-city"
                            type="text"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            placeholder="Austin"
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

                        <div>
                          <label
                            htmlFor="hg-state"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                          >
                            {isEs ? 'Estado' : 'State'}
                          </label>
                          <input
                            id="hg-state"
                            type="text"
                            value={stateCode}
                            onChange={(e) => setStateCode(e.target.value)}
                            placeholder="TX"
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
                      </div>

                      <div>
                        <label
                          htmlFor="hg-game"
                          style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                        >
                          {isEs ? 'Formato Habitual' : 'Usual Poker Format'}
                        </label>
                        <select
                          id="hg-game"
                          value={preferredGame}
                          onChange={(e) => setPreferredGame(e.target.value)}
                          style={{
                            width: '100%',
                            minHeight: '48px',
                            borderRadius: '12px',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            background: '#070b14',
                            color: '#ffffff',
                            padding: '0 14px',
                            fontSize: '16px',
                          }}
                        >
                          {GAME_OPTIONS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={step2Loading}
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #10b981, #059669)',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '15px',
                          cursor: step2Loading ? 'wait' : 'pointer',
                        }}
                      >
                        {step2Loading
                          ? isEs
                            ? 'Guardando...'
                            : 'Saving Table Profile...'
                          : isEs
                            ? 'Guardar Y Actualizar Carpa QR'
                            : 'Save Host Profile And Table-Tent'}
                      </button>

                      <div style={{ display: 'grid', gap: '10px', marginTop: '6px' }}>
                        <Link
                          href={`/table-tent/${encodeURIComponent(tableCode)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '12px',
                            border: '1px solid rgba(16, 185, 129, 0.45)',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#34d399',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '14.5px',
                          }}
                        >
                          {isEs ? 'Abrir Carpa QR Imprimible De Mesa' : 'Open 1-Click Printable QR Table-Tent'}
                        </Link>

                        <Link
                          href="/hub/club-arena"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '12px',
                            border: '1px solid rgba(245, 158, 11, 0.4)',
                            background: 'rgba(245, 158, 11, 0.1)',
                            color: '#fbbf24',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '14px',
                            textAlign: 'center',
                            padding: '0 12px',
                          }}
                        >
                          {isEs
                            ? 'Partida Cancelada? Abrir Mesa Privada Online En Club Arena'
                            : 'Game Short-Handed Or Rained Out? Launch Private Online Club Arena Table'}
                        </Link>
                      </div>
                    </div>
                  </form>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
