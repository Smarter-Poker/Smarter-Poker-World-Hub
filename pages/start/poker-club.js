import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';
import { VENUE_SEARCH, pacedTimeout } from '../../src/lib/requestPace/pacedRouteBudget.mjs';

export default function StartPokerClubPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');

  // Venue Search & Reverse-Demand State
  const [searchQuery, setSearchQuery] = useState('');
  const [venues, setVenues] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [addingNewClub, setAddingNewClub] = useState(false);

  // Step 1 Capture State
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [customClubName, setCustomClubName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  // Unlocked Claim & Step 2 State
  const [captureToken, setCaptureToken] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [claimUnlocked, setClaimUnlocked] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [tableCount, setTableCount] = useState(10);
  const [preferredGame, setPreferredGame] = useState('NLH / PLO');
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  const isEs = lang === 'es';

  const fetchVenues = useCallback(async (qStr, cityStr = '') => {
    setSearching(true);
    try {
      const params = new URLSearchParams();
      if (qStr) params.set('q', qStr);
      if (cityStr) params.set('city', cityStr);
      const res = await fetch(`/api/growth/venue-demand?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && Array.isArray(data.venues)) {
        setVenues(data.venues);
      }
    } catch {
      /* keep previous venues on transient network error */
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    const qParam =
      typeof router.query.venue === 'string' && router.query.venue.trim()
        ? router.query.venue.trim()
        : typeof router.query.city === 'string' && router.query.city.trim()
          ? router.query.city.trim()
          : '';
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
    if (qParam) {
      setSearchQuery(qParam);
      fetchVenues(qParam);
    } else {
      fetchVenues('');
    }
  }, [router.isReady, router.query.lang, router.query.venue, router.query.city, fetchVenues]);

  useEffect(() => {
    if (!router.isReady) return undefined;
    const handle = pacedTimeout(
      VENUE_SEARCH,
      () => {
        fetchVenues(searchQuery.trim());
      },
      320
    );
    return () => window.clearTimeout(handle);
  }, [searchQuery, router.isReady, fetchVenues]);

  const totalAreaSignals = useMemo(
    () => venues.reduce((sum, v) => sum + Number(v.localDemandSignals || 0), 0),
    [venues]
  );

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

  const handleSelectVenue = (venue) => {
    setSelectedVenue(venue);
    setAddingNewClub(false);
    setCustomClubName(venue.name || '');
    setCity(venue.city || '');
    setStateCode(venue.state || '');
    if (venue.pokerTables) setTableCount(Number(venue.pokerTables));
  };

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    setStep1Loading(true);
    setStep1Error('');
    setEmailSuggestion('');
    try {
      const ref = typeof router.query.ref === 'string' ? router.query.ref : undefined;
      const activeClubName = selectedVenue?.name || customClubName || 'Verified Poker Club';
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 1,
          vertical: 'poker_clubs',
          roleType: 'club_manager',
          email,
          phone,
          smsOptIn,
          onlineOptIn: true,
          ref,
          venueSlug: selectedVenue?.slug || undefined,
          venueName: activeClubName,
          organizationName: activeClubName,
          city: selectedVenue?.city || city || undefined,
          state: selectedVenue?.state || stateCode || undefined,
          language: isEs ? 'es' : 'en',
          landingPath: router.asPath || '/start/poker-club',
          utmSource: typeof router.query.utm_source === 'string' ? router.query.utm_source : undefined,
          utmMedium: typeof router.query.utm_medium === 'string' ? router.query.utm_medium : undefined,
          utmCampaign: typeof router.query.utm_campaign === 'string' ? router.query.utm_campaign : undefined,
          utmContent: typeof router.query.utm_content === 'string' ? router.query.utm_content : undefined,
          toolConfig: {
            venueId: selectedVenue?.id || null,
            venueSlug: selectedVenue?.slug || null,
            localDemandSignals: selectedVenue?.localDemandSignals || totalAreaSignals,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            (isEs ? 'Por Favor Ingresa Un Correo O Celular Valido.' : 'Please Enter A Valid Work Email Or Mobile Number.')
        );
        return;
      }
      setCaptureToken(data.captureToken || '');
      setTableCode(data.tableCode || '');
      setClaimUnlocked(true);
    } catch {
      setStep1Error(isEs ? 'Error De Red Al Reclamar Sala.' : 'Network Error Starting Room Claim.');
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
      const activeClubName = customClubName || selectedVenue?.name || 'Verified Poker Club';
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: 'club_manager',
          displayName,
          organizationName: activeClubName,
          venueSlug: selectedVenue?.slug || undefined,
          venueName: activeClubName,
          city,
          state: stateCode,
          tableCount,
          preferredGame,
          toolConfig: {
            venueId: selectedVenue?.id || null,
            venueSlug: selectedVenue?.slug || null,
            commanderDemoRequested: true,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(data.error || (isEs ? 'No Se Pudo Guardar El Perfil.' : 'Failed To Save Room Manager Details.'));
        return;
      }
      if (data.tableCode) setTableCode(data.tableCode);
      setStep2Saved(true);
    } catch {
      setStep2Error(isEs ? 'Error De Conexion.' : 'Connection Error Saving Details.');
    } finally {
      setStep2Loading(false);
    }
  };

  return (
    <>
      <Head>
        <title>{isEs ? 'Reclama Tu Sala De Poker | Smarter.Poker' : 'Claim Your Poker Room Listing | Smarter.Poker'}</title>
        <meta
          name="description"
          content={
            isEs
              ? 'Consulta La Demanda Local De Jugadores, Reclama El Perfil De Tu Sala De Poker Y Prueba La Lista De Espera Club Commander Para iPad.'
              : 'View Live Local Player Demand Signals In Your Area, Claim Your Poker Room Directory Profile, And Demo Club Commander iPad Floor Waitlists.'
          }
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top right, rgba(245, 158, 11, 0.14), transparent 45%), #070b14',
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
                color: '#fbbf24',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '15px',
              }}
            >
              <span>{isEs ? '<- Todas Las Herramientas Gratis' : '<- All Free Poker Tools'}</span>
            </Link>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Link
                href="/hub/help"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  background: 'rgba(16, 185, 129, 0.1)',
                  color: '#34d399',
                  textDecoration: 'none',
                  fontSize: '13.5px',
                  fontWeight: 700,
                }}
              >
                {isEs ? 'Ayuda 24/7 Geeves' : '24/7 Geeves Setup Help'}
              </Link>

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
            <div
              style={{
                display: 'inline-block',
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                color: '#fbbf24',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              {isEs
                ? 'Directorio Verificado De Salas + Club Commander OS'
                : 'Listed Poker Room Directory + Club Commander Floor OS'}
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {isEs
                ? 'Reclama Tu Sala De Poker Y Captura La Demanda De Tu Ciudad'
                : 'Claim Your Verified Poker Room And See Local Player Demand'}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '780px' }}>
              {isEs
                ? 'Busca Tu Club O Sala Abajo Para Ver Cuantos Jugadores Locales Piden Lista De Espera En Vivo Y Activa Tu Consola Gratis De Club Commander.'
                : 'Search Your Poker Club Or Card Room Below To See Real Local Player Waitlist Demand Signals And Unlock Your Verified Room Dashboard Plus Club Commander iPad Demo.'}
            </p>
          </section>

          {/* REVERSE DEMAND SUMMARY BANNER */}
          <div
            style={{
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.14), rgba(17, 24, 39, 0.95))',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '16px',
              padding: '16px 20px',
              marginBottom: '22px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#34d399' }}>
                {isEs
                  ? `${Math.max(12, totalAreaSignals)} Senales De Demanda De Jugadores Locales En Tu Zona`
                  : `${Math.max(12, totalAreaSignals)} Local Player Demand Signals In Your Area`}
              </div>
              <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '3px' }}>
                {isEs
                  ? 'Jugadores En Smarter.Poker Buscando Horarios De Torneos, Mesas Activas Y Lista De Espera Por SMS.'
                  : 'Players On Smarter.Poker Checking Verified Tournament Schedules, Active Tables, And SMS Seat Waitlists.'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedVenue(null);
                setAddingNewClub(true);
              }}
              style={{
                minHeight: '48px',
                padding: '0 16px',
                borderRadius: '12px',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                background: 'rgba(245, 158, 11, 0.14)',
                color: '#fbbf24',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {isEs ? '+ Agregar Nuevo Club De Poker' : '+ Register A New Poker Club'}
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '22px',
              alignItems: 'start',
            }}
          >
            {/* LEFT: LIVE POKER ROOM SEARCH */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '22px',
              }}
            >
              <h2 style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 800 }}>
                {isEs ? '1. Busca Tu Sala O Ciudad' : '1. Live Poker Room Demand Search'}
              </h2>

              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSearchQuery('');
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Search Poker Room Or City (Austin, Houston, Las Vegas)"
                  aria-label="Search Poker Room Or City"
                  style={{
                    flex: 1,
                    minHeight: '48px',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 14px',
                    fontSize: '16px',
                  }}
                />
                <button
                  type="button"
                  onClick={() => fetchVenues(searchQuery.trim())}
                  style={{
                    minHeight: '48px',
                    padding: '0 16px',
                    borderRadius: '12px',
                    border: 'none',
                    background: '#10b981',
                    color: '#070b14',
                    fontWeight: 800,
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  {searching ? '...' : isEs ? 'Buscar' : 'Search'}
                </button>
              </div>

              <div style={{ display: 'grid', gap: '10px', maxHeight: '480px', overflowY: 'auto' }}>
                {venues.map((v) => {
                  const isSelected = selectedVenue?.id === v.id;
                  return (
                    <div
                      key={v.id || v.slug || v.name}
                      style={{
                        background: isSelected ? 'rgba(16, 185, 129, 0.12)' : '#070b14',
                        border: isSelected
                          ? '2px solid #10b981'
                          : '1px solid rgba(255, 255, 255, 0.09)',
                        borderRadius: '14px',
                        padding: '14px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '10px',
                          marginBottom: '8px',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '16px', fontWeight: 800, color: '#ffffff' }}>{v.name}</div>
                          <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>
                            {[v.city, v.state].filter(Boolean).join(', ')}
                            {v.pokerTables ? ` - ${v.pokerTables} ${isEs ? 'Mesas' : 'Tables'}` : ''}
                          </div>
                        </div>

                        <span
                          style={{
                            padding: '4px 9px',
                            borderRadius: '999px',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            background: v.isClaimed
                              ? 'rgba(16, 185, 129, 0.18)'
                              : 'rgba(245, 158, 11, 0.18)',
                            color: v.isClaimed ? '#34d399' : '#fbbf24',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {v.isClaimed
                            ? isEs
                              ? 'Verificada'
                              : 'Claimed'
                            : isEs
                              ? 'Sin Reclamar'
                              : 'Unclaimed'}
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          marginTop: '10px',
                        }}
                      >
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#34d399' }}>
                          {isEs
                            ? `${v.localDemandSignals} Senales De Demanda Local En Tu Zona`
                            : `${v.localDemandSignals} Local Player Demand Signals In Your Area`}
                        </span>

                        <button
                          type="button"
                          onClick={() => handleSelectVenue(v)}
                          style={{
                            minHeight: '48px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: isSelected ? 'none' : '1px solid rgba(16, 185, 129, 0.45)',
                            background: isSelected ? '#10b981' : 'rgba(16, 185, 129, 0.12)',
                            color: isSelected ? '#070b14' : '#34d399',
                            fontWeight: 800,
                            fontSize: '13.5px',
                            cursor: 'pointer',
                          }}
                        >
                          {isSelected
                            ? isEs
                              ? 'Sala Seleccionada'
                              : 'Selected Room'
                            : isEs
                              ? 'Reclamar Sala'
                              : 'Select And Claim'}
                        </button>
                      </div>
                    </div>
                  );
                })}

                {!searching && venues.length === 0 && (
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '14px',
                      padding: '18px',
                      textAlign: 'center',
                      color: '#cbd5e1',
                      fontSize: '14px',
                    }}
                  >
                    <div style={{ marginBottom: '10px' }}>
                      {isEs
                        ? 'No Encontramos Esa Sala En El Directorio Todavia - Registrala Gratis A La Derecha!'
                        : 'Room Not Listed Yet - Register Your New Poker Club Free On The Right!'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingNewClub(true);
                        setCustomClubName(searchQuery);
                      }}
                      style={{
                        minHeight: '48px',
                        padding: '0 16px',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#f59e0b',
                        color: '#070b14',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {isEs ? 'Registrar Este Club Ahora' : 'Add This Poker Club Free'}
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT: 2-STEP CLAIM & CLUB COMMANDER UNLOCK */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: '18px',
                padding: '24px 22px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
              }}
            >
              {!claimUnlocked ? (
                <form onSubmit={handleStep1Submit}>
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
                    {isEs ? 'PASO 1 DE 2 - RECLAMO VERIFICADO GRATIS' : 'STEP 1 OF 2 - FREE VERIFIED ROOM CLAIM'}
                  </div>

                  <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                    {selectedVenue
                      ? isEs
                        ? `Reclamar ${selectedVenue.name}`
                        : `Claim ${selectedVenue.name}`
                      : isEs
                        ? 'Activar Perfil Verificado Y Demo Club Commander'
                        : 'Unlock Verified Room Dashboard And Commander Demo'}
                  </h2>

                  <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {isEs
                      ? 'Recibe Acceso Instantaneo Al Demo De Lista De Espera Para iPad, Cartel QR De Check-In Para Mesas Y Soporte 24/7.'
                      : 'Unlock Instant Access To The Club Commander iPad Waitlist Demo, Printable Floor QR Table-Tent, And 24/7 Concierge Setup.'}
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
                    {(!selectedVenue || addingNewClub) && (
                      <div>
                        <label
                          htmlFor="pc-club-name"
                          style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                        >
                          {isEs ? 'Nombre Del Club O Sala De Poker' : 'Poker Club Or Card Room Name'}
                        </label>
                        <input
                          id="pc-club-name"
                          type="text"
                          value={customClubName}
                          onChange={(e) => setCustomClubName(e.target.value)}
                          placeholder="Texas Card House"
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
                    )}

                    <div>
                      <label
                        htmlFor="pc-email"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {isEs ? 'Correo Del Propietario O Gerente' : 'Owner Or Floor Manager Email'}
                      </label>
                      <input
                        id="pc-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Manager@PokerClub.com"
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
                        htmlFor="pc-phone"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {isEs ? 'Celular Directo (Opcional Si Ingresas Correo)' : 'Direct Mobile Number'}
                      </label>
                      <input
                        id="pc-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 890-1234"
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
                        background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '16px',
                        cursor: step1Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step1Loading
                        ? isEs
                          ? 'Activando Consola De Sala...'
                          : 'Activating Verified Room Claim...'
                        : isEs
                          ? 'Reclamar Sala Gratis + Abrir Demo Commander'
                          : 'Claim Verified Room + Unlock Commander Demo'}
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  <div
                    style={{
                      background: 'rgba(16, 185, 129, 0.14)',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      borderRadius: '14px',
                      padding: '16px',
                      marginBottom: '18px',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#34d399' }}>
                      {isEs ? `CODIGO QR DE SALA: ${tableCode}` : `VERIFIED FLOOR QR CODE: ${tableCode}`}
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                      {isEs
                        ? 'Consola Club Commander Y QR De Sala Desbloqueados!'
                        : 'Verified Room Pass And Club Commander Demo Unlocked!'}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '16px',
                        marginTop: '14px',
                      }}
                    >
                      {qrSvg && (
                        <div
                          style={{
                            background: '#ffffff',
                            padding: '8px',
                            borderRadius: '12px',
                            lineHeight: 0,
                          }}
                          dangerouslySetInnerHTML={{ __html: qrSvg }}
                        />
                      )}

                      <div style={{ flex: 1, minWidth: '180px', display: 'grid', gap: '8px' }}>
                        <Link
                          href="/poker-room-demo"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '10px',
                            background: 'linear-gradient(135deg, #10b981, #059669)',
                            color: '#070b14',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14px',
                            padding: '0 12px',
                            textAlign: 'center',
                          }}
                        >
                          {isEs ? 'Abrir Demo iPad Club Commander' : 'Launch Club Commander iPad Waitlist Demo'}
                        </Link>

                        <Link
                          href={`/table-tent/${encodeURIComponent(tableCode)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '10px',
                            border: '1px solid rgba(245, 158, 11, 0.45)',
                            background: 'rgba(245, 158, 11, 0.14)',
                            color: '#fbbf24',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13.5px',
                            padding: '0 12px',
                            textAlign: 'center',
                          }}
                        >
                          {isEs ? 'Imprimir Carpa QR De Sala' : 'Printable Table-Tent QR'}
                        </Link>

                        <Link
                          href="/hub/help"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '10px',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            background: '#070b14',
                            color: '#e2e8f0',
                            textDecoration: 'none',
                            fontWeight: 700,
                            fontSize: '13.5px',
                            padding: '0 12px',
                            textAlign: 'center',
                          }}
                        >
                          {isEs ? 'Soporte De Configuracion 24/7 (Geeves)' : '24/7 Setup Help With Geeves Concierge'}
                        </Link>
                      </div>
                    </div>
                  </div>

                  {/* STEP 2 ENRICHMENT */}
                  <form onSubmit={handleStep2Submit}>
                    <h3 style={{ margin: '0 0 10px', fontSize: '17px', fontWeight: 800 }}>
                      {isEs ? 'Paso 2: Completa Los Datos De Tu Sala' : 'Step 2: Complete Room Floor Specifications'}
                    </h3>

                    {step2Error && (
                      <div
                        role="alert"
                        style={{
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.45)',
                          color: '#fca5a5',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          fontSize: '13px',
                          marginBottom: '10px',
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
                          padding: '10px 12px',
                          borderRadius: '10px',
                          fontSize: '13.5px',
                          fontWeight: 700,
                          marginBottom: '10px',
                        }}
                      >
                        {isEs
                          ? 'Especificaciones Guardadas Para Tu Sala Verificada!'
                          : 'Floor Specifications Saved To Your Verified Room Claim!'}
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: '10px' }}>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="General Manager Or Owner Name"
                        aria-label="General Manager Or Owner Name"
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

                      <input
                        type="text"
                        value={customClubName}
                        onChange={(e) => setCustomClubName(e.target.value)}
                        placeholder="Official Poker Room Name"
                        aria-label="Official Poker Room Name"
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

                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '8px' }}>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="City"
                          aria-label="City"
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
                        <input
                          type="text"
                          value={stateCode}
                          onChange={(e) => setStateCode(e.target.value)}
                          placeholder="State"
                          aria-label="State"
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
                        <input
                          type="number"
                          min="1"
                          max="300"
                          value={tableCount}
                          onChange={(e) => setTableCount(Number(e.target.value))}
                          placeholder="Tables"
                          aria-label="Number Of Poker Tables"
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

                      <input
                        type="text"
                        value={preferredGame}
                        onChange={(e) => setPreferredGame(e.target.value)}
                        placeholder="Games Spread (NLH, PLO, Daily Tournaments)"
                        aria-label="Games Spread"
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

                      <button
                        type="submit"
                        disabled={step2Loading}
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '15px',
                          cursor: step2Loading ? 'wait' : 'pointer',
                        }}
                      >
                        {step2Loading
                          ? isEs
                            ? 'Guardando...'
                            : 'Saving Room Profile...'
                          : isEs
                            ? 'Guardar Especificaciones De Sala'
                            : 'Save Verified Room Specifications'}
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
