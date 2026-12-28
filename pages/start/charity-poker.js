import React, { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { calculateCharityPlan } from '../../src/lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function StartCharityPokerPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');
  const [isVendorMode, setIsVendorMode] = useState(false);

  // Live Charity Revenue & Blind Structure Planner State
  const [expectedPlayers, setExpectedPlayers] = useState(60);
  const [buyIn, setBuyIn] = useState(100);
  const [tableSponsorPrice, setTableSponsorPrice] = useState(250);
  const [charityRetainPct, setCharityRetainPct] = useState(55);
  const [durationHours, setDurationHours] = useState(3.5);
  const [rebuyRate, setRebuyRate] = useState(0.45);

  // Step 1 Capture State
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  // Unlocked Projector Clock & Step 2 Public RSVP Page Provisioning
  const [captureToken, setCaptureToken] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [step1Done, setStep1Done] = useState(false);
  const [currentLevelIdx, setCurrentLevelIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [clockRunning, setClockRunning] = useState(false);

  const [organizationName, setOrganizationName] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [cobrandVendorName, setCobrandVendorName] = useState('');
  const [onlineWarmupEnabled, setOnlineWarmupEnabled] = useState(true);
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Error, setStep2Error] = useState('');
  const [charityEventUrl, setCharityEventUrl] = useState('');
  const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    if (router.query.mode === 'vendor') setIsVendorMode(true);
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
  }, [router.isReady, router.query.lang, router.query.mode, router.query.city]);

  const isEs = lang === 'es';

  const plan = useMemo(
    () =>
      calculateCharityPlan({
        expectedPlayers,
        buyIn,
        durationHours,
        rebuyRate,
        tableSponsorPrice,
        charityRetainPct,
      }),
    [expectedPlayers, buyIn, durationHours, rebuyRate, tableSponsorPrice, charityRetainPct]
  );

  useEffect(() => {
    if (!clockRunning) return undefined;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setCurrentLevelIdx((idx) => {
          const nextIdx = Math.min(plan.blindLevels.length - 1, idx + 1);
          const nextLvl = plan.blindLevels[nextIdx] || plan.blindLevels[plan.blindLevels.length - 1];
          setSecondsLeft((nextLvl?.minutes || 20) * 60);
          return nextIdx;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockRunning, plan.blindLevels]);

  const activeLevel = plan.blindLevels[currentLevelIdx] || plan.blindLevels[0];

  const qrSvg = useMemo(() => {
    if (!tableCode) return '';
    try {
      return renderQrSvgString(`https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}`, {
        margin: 3,
        pixelSize: 164,
        darkColor: '#070b14',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [tableCode]);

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
          vertical: isVendorMode ? 'casino_vendors' : 'charities',
          roleType: isVendorMode ? 'vendor_operator' : 'charity_organizer',
          email,
          phone,
          smsOptIn,
          onlineOptIn: true,
          ref,
          city: city || undefined,
          state: stateCode || undefined,
          language: isEs ? 'es' : 'en',
          landingPath: router.asPath || '/start/charity-poker',
          utmSource: typeof router.query.utm_source === 'string' ? router.query.utm_source : undefined,
          utmMedium: typeof router.query.utm_medium === 'string' ? router.query.utm_medium : undefined,
          utmCampaign: typeof router.query.utm_campaign === 'string' ? router.query.utm_campaign : undefined,
          utmContent: typeof router.query.utm_content === 'string' ? router.query.utm_content : undefined,
          toolConfig: {
            expectedPlayers: plan.expectedPlayers,
            buyIn: plan.buyIn,
            tableSponsorPrice: plan.tableSponsorPrice,
            charityRetainPct: plan.charityRetainPct,
            durationHours,
            cobrandVendorName: cobrandVendorName || null,
            blindLevels: plan.blindLevels,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            (isEs ? 'Por Favor Ingresa Un Correo O Celular Valido.' : 'Please Enter A Valid Organizer Email Or Mobile Number.')
        );
        return;
      }
      setCaptureToken(data.captureToken || '');
      setTableCode(data.tableCode || '');
      setCurrentLevelIdx(0);
      setSecondsLeft((plan.blindLevels[0]?.minutes || 20) * 60);
      setStep1Done(true);
    } catch {
      setStep1Error(isEs ? 'Error De Red Al Guardar.' : 'Network Error Unlocking Fundraiser Kit.');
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
      const fallbackOrg = organizationName.trim() || (isEs ? 'Fundacion Torneo Benefico' : 'Annual Charity Poker Fundraiser');
      const fallbackTitle =
        eventTitle.trim() || `${fallbackOrg} ${isEs ? 'Noche De Poker Benefica' : 'Charity Poker Night'}`;
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: isVendorMode ? 'vendor_operator' : 'charity_organizer',
          createCharityPage: true,
          organizationName: fallbackOrg,
          eventTitle: fallbackTitle,
          eventDate: eventDate || undefined,
          city: city || undefined,
          state: stateCode || undefined,
          expectedPlayers: plan.expectedPlayers,
          tableCount: plan.tablesNeeded,
          buyIn: plan.buyIn,
          tableSponsorDollars: plan.tableSponsorPrice,
          durationHours,
          cobrandVendorName: cobrandVendorName.trim() || undefined,
          onlineWarmupEnabled,
          toolConfig: {
            expectedPlayers: plan.expectedPlayers,
            buyIn: plan.buyIn,
            tableSponsorPrice: plan.tableSponsorPrice,
            charityRetainPct: plan.charityRetainPct,
            durationHours,
            cobrandVendorName: cobrandVendorName.trim() || null,
            blindLevels: plan.blindLevels,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(
          data.error || (isEs ? 'No Se Pudo Crear La Pagina Publica.' : 'Could Not Publish Charity Event Page.')
        );
        return;
      }
      if (data.tableCode) setTableCode(data.tableCode);
      if (data.charityEventUrl) setCharityEventUrl(data.charityEventUrl);
    } catch {
      setStep2Error(isEs ? 'Error De Conexion.' : 'Connection Error Creating Event Page.');
    } finally {
      setStep2Loading(false);
    }
  };

  const copyCharityPageLink = async () => {
    if (!charityEventUrl) return;
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${charityEventUrl}`
        : `https://smarter.poker${charityEventUrl}`;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
        setCopiedPublicUrl(true);
        window.setTimeout(() => setCopiedPublicUrl(false), 3500);
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <Head>
        <title>
          {isEs
            ? 'Planificador Gratis De Torneo De Poker Benefico Y Pagina De Patrocinadores | Smarter.Poker'
            : 'Free Charity Poker Fundraiser Revenue Planner And Sponsor RSVP Page | Smarter.Poker'}
        </title>
        <meta
          name="description"
          content={
            isEs
              ? 'Calcula Recaudacion Neta, Patrocinios De Mesa, Estructura De Ciegas De 3.5 Horas Y Crea Tu Pagina Publica De Registro Para Donantes.'
              : '100% Free Charity Poker Fundraiser Calculator, Guaranteed 3.5-Hour Blind Schedule, Projector Clock, Printable Table-Tents, And Public Donor And Table-Sponsor RSVP Page.'
          }
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(16, 185, 129, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(245, 158, 11, 0.12), transparent 40%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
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
                onClick={() => setIsVendorMode((v) => !v)}
                style={{
                  minHeight: '48px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: isVendorMode
                    ? '1px solid rgba(245, 158, 11, 0.6)'
                    : '1px solid rgba(255, 255, 255, 0.16)',
                  background: isVendorMode ? 'rgba(245, 158, 11, 0.16)' : '#111827',
                  color: isVendorMode ? '#fbbf24' : '#cbd5e1',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isEs ? 'Modo Proveedor / Liga De Bar' : 'Casino Vendor / Bar League Mode'}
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
                {isEs ? 'Kit 100% Gratis Para Recaudacion Benefica' : '100% Free Nonprofit Fundraiser Suite'}
              </span>
              {isVendorMode && (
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
                  {isEs ? 'Modo Co-Brandeado Para Proveedores Y Ligas' : 'Casino Rental And Bar League Partner Suite'}
                </span>
              )}
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {isVendorMode
                ? isEs
                  ? 'Reloj De Eventos Co-Brandeado Y Pagina De Patrocinadores Gratis'
                  : 'Partner Event Tournament Clock And Charity Fundraiser Builder'
                : isEs
                  ? 'Planificador De Ingresos Y Estructura De 3.5 Horas Para Torneo Benefico'
                  : 'Charity Poker Fundraiser Revenue And 3.5-Hour Blind Structure Planner'}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '780px' }}>
              {isEs
                ? 'Proyecta Tu Recaudacion Neta, Patrocinios De Mesa Y Crupieres Recomendados, Y Publica En 1 Clic Tu Pagina De Registro Y Patrocinio De Mesas.'
                : 'Model Net Charity Raise And Table Sponsorship Revenue Live, Unlock Your Projector Clock, And Publish A Live Public Donor RSVP And Sponsor-A-Table Page.'}
            </p>
          </section>

          {/* KPI METRIC CARDS */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '14px',
              marginBottom: '22px',
            }}
          >
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                {isEs ? 'Recaudacion Neta Proyectada' : 'Projected Net Charity Raise'}
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.netCharityRaise.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {isEs
                  ? `Incluye ${plan.charityRetainPct}% De Entradas + Patrocinios`
                  : `Includes ${plan.charityRetainPct}% Entry Retain + Table Sponsors`}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(245, 158, 11, 0.11)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#fbbf24', textTransform: 'uppercase' }}>
                {isEs ? 'Ingresos Por Patrocinio De Mesas' : 'Table Sponsorship Revenue'}
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.sponsorDollars.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {`${plan.tablesNeeded} ${isEs ? 'Mesas' : 'Tables'} x $${plan.tableSponsorPrice.toLocaleString()}`}
              </div>
            </div>

            <div
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                {isEs ? 'Fondo De Premios / Trofeos' : 'Prize And Trophy Pool'}
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.prizePoolDollars.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {isEs
                  ? `Con ${plan.estimatedRebuys} Re-Entradas Est. ($${plan.rebuyPrice})`
                  : `With ${plan.estimatedRebuys} Est. Re-Entries ($${plan.rebuyPrice})`}
              </div>
            </div>

            <div
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                {isEs ? 'Mesas Y Crupieres Recomendados' : 'Tables And Dealers Recommended'}
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, color: '#34d399', marginTop: '4px' }}>
                {`${plan.tablesNeeded} / ${plan.dealersRecommended}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {isEs
                  ? `${plan.tablesNeeded} Mesas (9-Max) Y ${plan.dealersRecommended} Crupieres`
                  : `${plan.tablesNeeded} Tables (9-Max) And ${plan.dealersRecommended} Dealers`}
              </div>
            </div>
          </section>

          {/* PROJECTOR CLOCK BAR WHEN UNLOCKED */}
          {step1Done && (
            <section
              style={{
                background: '#111827',
                border: '2px solid rgba(16, 185, 129, 0.45)',
                borderRadius: '18px',
                padding: '20px',
                marginBottom: '22px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '18px',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399' }}>
                  {isEs ? `RELOJ DE PROYECTOR ACTIVO - ${tableCode}` : `PROJECTOR CLOCK UNLOCKED - ${tableCode}`}
                </div>
                <div style={{ fontSize: '46px', fontWeight: 900, fontVariantNumeric: 'tabular-nums', margin: '4px 0' }}>
                  {formatClock(secondsLeft)}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#fbbf24', marginBottom: '12px' }}>
                  {`${isEs ? 'Nivel' : 'Level'} ${activeLevel?.level || 1}: ${activeLevel?.smallBlind?.toLocaleString()} / ${activeLevel?.bigBlind?.toLocaleString()}`}
                  {activeLevel?.ante ? ` (Ante ${activeLevel.ante.toLocaleString()})` : ''}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setClockRunning((r) => !r)}
                    style={{
                      minHeight: '48px',
                      padding: '0 18px',
                      borderRadius: '10px',
                      border: 'none',
                      background: clockRunning ? '#f59e0b' : '#10b981',
                      color: '#070b14',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {clockRunning ? (isEs ? 'Pausar' : 'Pause Clock') : isEs ? 'Iniciar Reloj' : 'Start Projector Clock'}
                  </button>
                  <Link
                    href={`/table-tent/${encodeURIComponent(tableCode)}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(16, 185, 129, 0.45)',
                      background: 'rgba(16, 185, 129, 0.14)',
                      color: '#34d399',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '14px',
                    }}
                  >
                    {isEs ? 'Imprimir Carpas QR De Mesa' : 'Printable Table-Tent QR'}
                  </Link>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', justifyContent: 'center' }}>
                {qrSvg && (
                  <div
                    style={{ background: '#ffffff', padding: '8px', borderRadius: '12px', lineHeight: 0 }}
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                )}
                <div style={{ fontSize: '13.5px', color: '#cbd5e1', maxWidth: '220px' }}>
                  <div style={{ fontWeight: 800, color: '#ffffff', marginBottom: '4px' }}>
                    {isEs ? 'QR De Check-In Para Donantes' : 'Donor Table Check-In QR'}
                  </div>
                  <div>
                    {isEs
                      ? 'Los Jugadores Escanean En Su Mesa Para Ver Las Ciegas Y Apoyar El Evento.'
                      : 'Donors Scan At Their Table For Live Blinds And Tournament Updates.'}
                  </div>
                </div>
              </div>
            </section>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '22px',
              alignItems: 'start',
            }}
          >
            {/* LEFT: FUNDRAISER SLIDERS & 3.5-HOUR SCHEDULE */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '22px',
              }}
            >
              <h2 style={{ margin: '0 0 14px', fontSize: '19px', fontWeight: 800 }}>
                {isEs ? '1. Ajusta Los Parametros Del Evento' : '1. Customize Fundraiser Assumptions'}
              </h2>

              <div style={{ display: 'grid', gap: '14px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <label htmlFor="ch-players" style={{ fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1' }}>
                      {isEs ? 'Jugadores / Donantes Esperados' : 'Expected Donor Players'}
                    </label>
                    <span style={{ fontWeight: 800, color: '#34d399' }}>{plan.expectedPlayers}</span>
                  </div>
                  <input
                    id="ch-players"
                    type="range"
                    min="18"
                    max="360"
                    step="9"
                    value={expectedPlayers}
                    onChange={(e) => setExpectedPlayers(Number(e.target.value))}
                    style={{ width: '100%', minHeight: '48px', accentColor: '#10b981', cursor: 'pointer' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label
                      htmlFor="ch-buyin"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {isEs ? 'Donacion De Entrada ($)' : 'Suggested Entry ($)'}
                    </label>
                    <input
                      id="ch-buyin"
                      type="number"
                      min="20"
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
                      htmlFor="ch-sponsor"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {isEs ? 'Patrocinio Por Mesa ($)' : 'Table Sponsor Tier ($)'}
                    </label>
                    <input
                      id="ch-sponsor"
                      type="number"
                      min="0"
                      max="25000"
                      value={tableSponsorPrice}
                      onChange={(e) => setTableSponsorPrice(Number(e.target.value))}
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

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label
                      htmlFor="ch-retain"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {isEs ? '% Para La Causa' : 'Charity Retain (%)'}
                    </label>
                    <input
                      id="ch-retain"
                      type="number"
                      min="20"
                      max="100"
                      value={charityRetainPct}
                      onChange={(e) => setCharityRetainPct(Number(e.target.value))}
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
                      htmlFor="ch-hours"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {isEs ? 'Duracion (Horas)' : 'Event Duration (Hours)'}
                    </label>
                    <input
                      id="ch-hours"
                      type="number"
                      min="2"
                      max="7"
                      step="0.5"
                      value={durationHours}
                      onChange={(e) => setDurationHours(Number(e.target.value))}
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <label htmlFor="ch-rebuy" style={{ fontSize: '13px', fontWeight: 700, color: '#cbd5e1' }}>
                      {isEs ? 'Tasa De Re-Entrada De Donantes' : 'Donor Re-Entry Rate'}
                    </label>
                    <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#fbbf24' }}>
                      {`${Math.round(rebuyRate * 100)}% (${plan.estimatedRebuys} Est.)`}
                    </span>
                  </div>
                  <input
                    id="ch-rebuy"
                    type="range"
                    min="0"
                    max="1.2"
                    step="0.05"
                    value={rebuyRate}
                    onChange={(e) => setRebuyRate(Number(e.target.value))}
                    style={{ width: '100%', minHeight: '48px', accentColor: '#f59e0b', cursor: 'pointer' }}
                  />
                </div>
              </div>

              <div style={{ marginTop: '18px' }}>
                <div style={{ fontSize: '14px', fontWeight: 800, color: '#cbd5e1', marginBottom: '8px' }}>
                  {isEs
                    ? `Estructura De Ciegas De ${durationHours} Horas (Stack Inicial ${plan.startingStack.toLocaleString()})`
                    : `${durationHours}-Hour Fundraiser Blind Schedule (Starting Stack ${plan.startingStack.toLocaleString()})`}
                </div>
                <div
                  style={{
                    maxHeight: '220px',
                    overflowY: 'auto',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    background: '#070b14',
                  }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                        <th style={{ padding: '8px 12px' }}>{isEs ? 'Nivel' : 'Lvl'}</th>
                        <th style={{ padding: '8px 12px' }}>{isEs ? 'Ciegas' : 'SB / BB'}</th>
                        <th style={{ padding: '8px 12px' }}>Ante</th>
                        <th style={{ padding: '8px 12px' }}>Min</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.blindLevels.map((lvl) => (
                        <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '7px 12px', fontWeight: 800, color: '#34d399' }}>{lvl.level}</td>
                          <td style={{ padding: '7px 12px', fontWeight: 700 }}>
                            {`${lvl.smallBlind.toLocaleString()} / ${lvl.bigBlind.toLocaleString()}`}
                          </td>
                          <td style={{ padding: '7px 12px', color: '#cbd5e1' }}>
                            {lvl.ante ? lvl.ante.toLocaleString() : '-'}
                          </td>
                          <td style={{ padding: '7px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE -> PUBLIC /charity/[slug] BUILDER */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '18px',
                padding: '24px 22px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
              }}
            >
              {!step1Done ? (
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
                    {isEs ? 'PASO 1 DE 2 - KIT GRATIS DEL ORGANIZADOR' : 'STEP 1 OF 2 - FREE ORGANIZER KIT'}
                  </div>

                  <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                    {isEs
                      ? 'Desbloquea El Reloj De Proyector Y Pagina De Patrocinadores'
                      : 'Unlock Projector Clock And Public Donor RSVP Page'}
                  </h2>

                  <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {isEs
                      ? 'Guarda Tu Plan Financiero Y Activa Tu Reloj De Torneo Con Carpas QR Imprimibles Para Cada Mesa Patrocinada.'
                      : 'Save Your Fundraiser Plan, Unlock The Projector Tournament Clock, And Prepare Your Public Donor And Table-Sponsor Page.'}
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
                    {isVendorMode && (
                      <div>
                        <label
                          htmlFor="ch-vendor-step1"
                          style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#fbbf24', marginBottom: '6px' }}
                        >
                          {isEs ? 'Nombre De Tu Empresa De Eventos O Liga' : 'Casino Event Vendor Or Bar League Name'}
                        </label>
                        <input
                          id="ch-vendor-step1"
                          type="text"
                          value={cobrandVendorName}
                          onChange={(e) => setCobrandVendorName(e.target.value)}
                          placeholder="Ace High Casino Events"
                          style={{
                            width: '100%',
                            minHeight: '48px',
                            borderRadius: '12px',
                            border: '1px solid rgba(245, 158, 11, 0.4)',
                            background: '#070b14',
                            color: '#ffffff',
                            padding: '0 14px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="ch-email"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {isEs ? 'Correo Del Organizador' : 'Organizer Email Address'}
                      </label>
                      <input
                        id="ch-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Director@CharityOrg.org"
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
                        htmlFor="ch-phone"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {isEs ? 'O Celular Del Organizador' : 'Or Organizer Mobile Number'}
                      </label>
                      <input
                        id="ch-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 345-6789"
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
                          ? 'Activando Kit Benefico...'
                          : 'Unlocking Charity Kit...'
                        : isEs
                          ? 'Desbloquear Reloj + Crear Pagina De Evento'
                          : 'Unlock Projector Clock And RSVP Builder'}
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  {charityEventUrl && (
                    <div
                      style={{
                        background: 'rgba(16, 185, 129, 0.16)',
                        border: '2px solid #10b981',
                        borderRadius: '16px',
                        padding: '18px',
                        marginBottom: '18px',
                      }}
                    >
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                        {isEs ? 'PAGINA PUBLICA DE EVENTO PUBLICADA!' : 'LIVE PUBLIC CHARITY RSVP PAGE CREATED!'}
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 900, color: '#ffffff', margin: '6px 0 12px' }}>
                        {isEs
                          ? 'Comparte Este Enlace Con Donantes Y Empresas Patrocinadoras De Mesas'
                          : 'Share Your Public Player RSVP And Sponsor-A-Table Page'}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        <Link
                          href={charityEventUrl}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            padding: '0 18px',
                            borderRadius: '12px',
                            background: '#10b981',
                            color: '#070b14',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14.5px',
                          }}
                        >
                          {isEs ? 'Abrir Pagina Publica Del Torneo' : 'View Live Charity RSVP Page'}
                        </Link>
                        <button
                          type="button"
                          onClick={copyCharityPageLink}
                          style={{
                            minHeight: '48px',
                            padding: '0 16px',
                            borderRadius: '12px',
                            border: '1px solid rgba(255, 255, 255, 0.2)',
                            background: '#070b14',
                            color: '#f8fafc',
                            fontWeight: 800,
                            fontSize: '14px',
                            cursor: 'pointer',
                          }}
                        >
                          {copiedPublicUrl
                            ? isEs
                              ? 'Enlace Copiado!'
                              : 'Link Copied!'
                            : isEs
                              ? 'Copiar Enlace De Donantes'
                              : 'Copy Public Donor Link'}
                        </button>
                      </div>
                    </div>
                  )}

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
                      {isEs ? 'PASO 2 DE 2 - PUBLICA TU PAGINA DE REGISTRO' : 'STEP 2 OF 2 - LAUNCH PUBLIC DONOR RSVP PAGE'}
                    </div>

                    <h2 style={{ margin: '0 0 12px', fontSize: '20px', fontWeight: 900 }}>
                      {isEs
                        ? 'Publica Tu Pagina De Registro Y Patrocinio De Mesas'
                        : 'Publish Your Public Donor RSVP And Table-Sponsor Page'}
                    </h2>

                    {step2Error && (
                      <div
                        role="alert"
                        style={{
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.45)',
                          color: '#fca5a5',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          fontSize: '13.5px',
                          marginBottom: '12px',
                        }}
                      >
                        {step2Error}
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: '12px' }}>
                      <div>
                        <label
                          htmlFor="ch-org"
                          style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                        >
                          {isEs ? 'Nombre De La Organizacion / Fundacion' : 'Nonprofit Or Organization Name'}
                        </label>
                        <input
                          id="ch-org"
                          type="text"
                          required
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder="Austin Rotary Foundation"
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
                          htmlFor="ch-title"
                          style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                        >
                          {isEs ? 'Titulo Del Torneo Benefico' : 'Fundraiser Event Title'}
                        </label>
                        <input
                          id="ch-title"
                          type="text"
                          value={eventTitle}
                          onChange={(e) => setEventTitle(e.target.value)}
                          placeholder="Annual Cards For Kids Charity Poker Night"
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

                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.2fr 0.7fr', gap: '8px' }}>
                        <div>
                          <label
                            htmlFor="ch-date"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                          >
                            {isEs ? 'Fecha' : 'Event Date'}
                          </label>
                          <input
                            id="ch-date"
                            type="date"
                            value={eventDate}
                            onChange={(e) => setEventDate(e.target.value)}
                            style={{
                              width: '100%',
                              minHeight: '48px',
                              borderRadius: '12px',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              background: '#070b14',
                              color: '#ffffff',
                              padding: '0 10px',
                              fontSize: '15px',
                              boxSizing: 'border-box',
                            }}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="ch-city"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                          >
                            {isEs ? 'Ciudad' : 'City'}
                          </label>
                          <input
                            id="ch-city"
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
                              padding: '0 12px',
                              fontSize: '16px',
                              boxSizing: 'border-box',
                            }}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="ch-state"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                          >
                            {isEs ? 'Estado' : 'State'}
                          </label>
                          <input
                            id="ch-state"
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
                              padding: '0 10px',
                              fontSize: '16px',
                              boxSizing: 'border-box',
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="ch-vendor-name"
                          style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                        >
                          {isEs
                            ? 'Proveedor De Mesas / Socio Co-Brandeado (Opcional)'
                            : 'Partner Casino Event Vendor Or League Name (Optional)'}
                        </label>
                        <input
                          id="ch-vendor-name"
                          type="text"
                          value={cobrandVendorName}
                          onChange={(e) => setCobrandVendorName(e.target.value)}
                          placeholder="Lone Star Casino Party Rentals"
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
                          background: 'rgba(245, 158, 11, 0.08)',
                          border: '1px solid rgba(245, 158, 11, 0.3)',
                          cursor: 'pointer',
                          fontSize: '13px',
                          color: '#fde68a',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={onlineWarmupEnabled}
                          onChange={(e) => setOnlineWarmupEnabled(e.target.checked)}
                          style={{ width: '20px', height: '20px', accentColor: '#f59e0b', flexShrink: 0 }}
                        />
                        <span>
                          {isEs
                            ? 'Incluir Torneo Satelite Gratis De Practica Online Para Donantes Registrados'
                            : 'Enable Free Online Donor Warm-Up Practice Satellite On Public RSVP Page'}
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={step2Loading}
                        style={{
                          width: '100%',
                          minHeight: '52px',
                          borderRadius: '14px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '15.5px',
                          cursor: step2Loading ? 'wait' : 'pointer',
                        }}
                      >
                        {step2Loading
                          ? isEs
                            ? 'Publicando Pagina De Evento...'
                            : 'Publishing Live Donor RSVP Page...'
                          : charityEventUrl
                            ? isEs
                              ? 'Actualizar Pagina Publica Del Torneo'
                              : 'Update Public Charity RSVP Page'
                            : isEs
                              ? 'Publicar Pagina De Registro Y Patrocinadores'
                              : 'Create Live Donor RSVP And Sponsor Page'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
