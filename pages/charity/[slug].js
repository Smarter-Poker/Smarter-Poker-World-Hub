import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

export default function PublicCharityEventPage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [eventData, setEventData] = useState(null);

  // Registration Form State
  const [pledgeType, setPledgeType] = useState('player_rsvp');
  const [displayName, setDisplayName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [onlineOptIn, setOnlineOptIn] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);

  const slug = typeof router.query.slug === 'string' ? router.query.slug.trim().toLowerCase() : '';
  const isEs = lang === 'es';

  const loadCharityEvent = useCallback(async (eventSlug) => {
    if (!eventSlug) return;
    setLoading(true);
    setNotFound(false);
    setLoadError('');
    try {
      const res = await fetch(`/api/growth/charity-event?slug=${encodeURIComponent(eventSlug)}`);
      const body = await res.json().catch(() => ({}));
      if (res.status === 404 || res.status === 400) {
        setNotFound(true);
        setEventData(null);
        return;
      }
      if (!res.ok || !body.ok || !body.event) {
        setLoadError(body.error || 'Unable To Load Charity Event Right Now.');
        return;
      }
      setEventData(body.event);
    } catch {
      setLoadError('Network Error Loading Charity Event.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    if (slug) {
      loadCharityEvent(slug);
    } else {
      setLoading(false);
      setNotFound(true);
    }
  }, [router.isReady, router.query.lang, slug, loadCharityEvent]);

  const toggleLanguage = () => {
    const nextLang = isEs ? 'en' : 'es';
    setLang(nextLang);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (nextLang === 'es') nextQuery.lang = 'es';
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const qrSvg = useMemo(() => {
    const code = eventData?.table_code;
    if (!code) return '';
    try {
      return renderQrSvgString(`https://smarter.poker/table-scan/${encodeURIComponent(code)}`, {
        margin: 3,
        pixelSize: 168,
        darkColor: '#070b14',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [eventData?.table_code]);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!slug) return;
    setSubmitting(true);
    setSubmitError('');
    setEmailSuggestion('');
    try {
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug,
          pledgeType,
          displayName,
          companyName: pledgeType === 'table_sponsor' ? companyName : undefined,
          email,
          phone,
          smsOptIn,
          onlineOptIn,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setSubmitError(
          data.error ||
            (isEs ? 'Por Favor Verifica Tu Correo O Celular.' : 'Please Check Your Email Address Or Mobile Number.')
        );
        return;
      }
      setSubmittedResult(data);
      setEventData((prev) =>
        prev
          ? {
              ...prev,
              rsvp_player_count:
                typeof data.rsvpPlayerCount === 'number' ? data.rsvpPlayerCount : prev.rsvp_player_count,
              sponsor_pledge_count:
                typeof data.sponsorPledgeCount === 'number' ? data.sponsorPledgeCount : prev.sponsor_pledge_count,
            }
          : prev
      );
    } catch {
      setSubmitError(isEs ? 'Error De Red Al Registrar.' : 'Network Error Submitting Registration.');
    } finally {
      setSubmitting(false);
    }
  };

  const pageTitle = eventData?.event_title
    ? `${eventData.event_title} - ${eventData.organization_name || 'Charity Poker'} | Smarter.Poker`
    : isEs
      ? 'Torneo De Poker Benefico - Registro Y Patrocinadores | Smarter.Poker'
      : 'Charity Poker Fundraiser RSVP And Table Sponsorship | Smarter.Poker';

  const blindLevels = Array.isArray(eventData?.blind_structure) ? eventData.blind_structure : [];
  const warmupHref =
    submittedResult?.onlineWarmupUrl ||
    (eventData?.table_code ? `/start/play-online?ref=lf_charity_${encodeURIComponent(eventData.table_code)}` : '/start/play-online');

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta
          name="description"
          content={
            isEs
              ? 'Reserva Tu Asiento De Donante O Patrocina Una Mesa De Poker Para Apoyar Esta Causa Benefica En Smarter.Poker.'
              : 'Reserve Your Donor Player Seat Or Sponsor An Official Poker Table To Support This Charity Poker Fundraiser Powered By Smarter.Poker.'
          }
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(16, 185, 129, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(245, 158, 11, 0.12), transparent 42%), #070b14',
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
              flexWrap: 'wrap',
              gap: '12px',
              paddingBottom: '18px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Link
              href={isEs ? '/start/charity-poker?lang=es' : '/start/charity-poker'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '48px',
                color: '#34d399',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '14.5px',
              }}
            >
              <span>{isEs ? 'Smarter.Poker Torneos Beneficos' : 'Smarter.Poker Charity Event Suite'}</span>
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
          </header>

          {loading ? (
            <section
              style={{
                marginTop: '32px',
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '44px 24px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#34d399' }}>
                {isEs ? 'Cargando Pagina Del Torneo Benefico...' : 'Loading Charity Fundraiser Details...'}
              </div>
            </section>
          ) : notFound ? (
            <section
              style={{
                marginTop: '32px',
                background: '#111827',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: '18px',
                padding: '40px 24px',
                textAlign: 'center',
                maxWidth: '640px',
                marginLeft: 'auto',
                marginRight: 'auto',
              }}
            >
              <h1 style={{ margin: '0 0 10px', fontSize: '26px', fontWeight: 900 }}>
                {isEs ? 'Evento Benefico No Encontrado' : 'Charity Poker Event Not Found'}
              </h1>
              <p style={{ margin: '0 0 22px', color: '#cbd5e1', fontSize: '15px', lineHeight: 1.55 }}>
                {isEs
                  ? 'Verifica El Enlace Con El Organizador O Crea Tu Propia Pagina Gratis De Torneo Benefico En Segundos.'
                  : 'Please Double-Check The Event Link With Your Organizer, Or Launch A Free Charity Poker Fundraiser Page In Seconds.'}
              </p>
              <Link
                href="/start/charity-poker"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 22px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '15px',
                }}
              >
                {isEs ? 'Crear Torneo Benefico Gratis' : 'Plan A Free Charity Poker Event'}
              </Link>
            </section>
          ) : loadError ? (
            <section
              role="alert"
              style={{
                marginTop: '32px',
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                borderRadius: '16px',
                padding: '24px',
                color: '#fca5a5',
                textAlign: 'center',
              }}
            >
              {loadError}
            </section>
          ) : (
            <>
              {/* EVENT HERO HEADER */}
              <section style={{ padding: '28px 0 20px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                  <span
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      background: 'rgba(16, 185, 129, 0.15)',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      color: '#34d399',
                      fontSize: '12px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                    }}
                  >
                    {eventData.organization_name}
                  </span>

                  {eventData.cobrand_vendor_name && (
                    <span
                      style={{
                        padding: '5px 12px',
                        borderRadius: '999px',
                        background: 'rgba(245, 158, 11, 0.16)',
                        border: '1px solid rgba(245, 158, 11, 0.45)',
                        color: '#fbbf24',
                        fontSize: '12px',
                        fontWeight: 800,
                      }}
                    >
                      {isEs
                        ? `Presentado Junto A ${eventData.cobrand_vendor_name}`
                        : `Presented With ${eventData.cobrand_vendor_name}`}
                    </span>
                  )}
                </div>

                <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(28px, 4.8vw, 42px)', fontWeight: 900 }}>
                  {eventData.event_title}
                </h1>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '15px', color: '#cbd5e1' }}>
                  {eventData.event_date && (
                    <span>
                      <strong>{isEs ? 'Fecha:' : 'Date:'}</strong> {eventData.event_date}
                    </span>
                  )}
                  {(eventData.city || eventData.state) && (
                    <span>
                      <strong>{isEs ? 'Ubicacion:' : 'Location:'}</strong>{' '}
                      {[eventData.city, eventData.state].filter(Boolean).join(', ')}
                    </span>
                  )}
                  {eventData.duration_hours && (
                    <span>
                      <strong>{isEs ? 'Formato:' : 'Format:'}</strong>{' '}
                      {`${eventData.duration_hours}h ${isEs ? 'Estructura Garantizada' : 'Structured Charity Tournament'}`}
                    </span>
                  )}
                </div>
              </section>

              {/* LIVE RSVP & SPONSOR COUNTERS */}
              <section
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '14px',
                  marginBottom: '24px',
                }}
              >
                <div
                  style={{
                    background: 'rgba(16, 185, 129, 0.12)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                    {isEs ? 'Jugadores Confirmados (RSVP)' : 'Confirmed Player Seat RSVPs'}
                  </div>
                  <div style={{ fontSize: '30px', fontWeight: 900, marginTop: '4px' }}>
                    {Number(eventData.rsvp_player_count || 0)}
                  </div>
                </div>

                <div
                  style={{
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#fbbf24', textTransform: 'uppercase' }}>
                    {isEs ? 'Mesas Patrocinadas' : 'Table Sponsors Pledged'}
                  </div>
                  <div style={{ fontSize: '30px', fontWeight: 900, marginTop: '4px' }}>
                    {Number(eventData.sponsor_pledge_count || 0)}
                  </div>
                </div>

                <div
                  style={{
                    background: '#111827',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                    {isEs ? 'Donacion Sugerida Jugador' : 'Suggested Player Donation'}
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 900, marginTop: '4px' }}>
                    {`$${Number(eventData.suggested_buyin_dollars || 100).toLocaleString()}`}
                  </div>
                </div>

                <div
                  style={{
                    background: '#111827',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                    {isEs ? 'Patrocinio Oficial De Mesa' : 'Official Table Sponsorship'}
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 900, color: '#fbbf24', marginTop: '4px' }}>
                    {`$${Number(eventData.table_sponsor_dollars || 250).toLocaleString()}`}
                  </div>
                </div>
              </section>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                  gap: '22px',
                  alignItems: 'start',
                }}
              >
                {/* LEFT: DUAL TAB REGISTRATION ("PLAYER SEAT RSVP" vs "SPONSOR A POKER TABLE") */}
                <section
                  style={{
                    background: '#111827',
                    border:
                      pledgeType === 'table_sponsor'
                        ? '2px solid rgba(245, 158, 11, 0.5)'
                        : '2px solid rgba(16, 185, 129, 0.5)',
                    borderRadius: '20px',
                    padding: '24px 22px',
                    boxShadow: '0 22px 50px rgba(0, 0, 0, 0.5)',
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '20px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPledgeType('player_rsvp');
                        setSubmittedResult(null);
                      }}
                      style={{
                        minHeight: '48px',
                        borderRadius: '12px',
                        border:
                          pledgeType === 'player_rsvp'
                            ? '2px solid #10b981'
                            : '1px solid rgba(255, 255, 255, 0.16)',
                        background: pledgeType === 'player_rsvp' ? 'rgba(16, 185, 129, 0.2)' : '#070b14',
                        color: pledgeType === 'player_rsvp' ? '#34d399' : '#cbd5e1',
                        fontWeight: 900,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      {isEs ? 'Reservar Asiento (RSVP)' : 'Player Seat RSVP'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPledgeType('table_sponsor');
                        setSubmittedResult(null);
                      }}
                      style={{
                        minHeight: '48px',
                        borderRadius: '12px',
                        border:
                          pledgeType === 'table_sponsor'
                            ? '2px solid #f59e0b'
                            : '1px solid rgba(255, 255, 255, 0.16)',
                        background: pledgeType === 'table_sponsor' ? 'rgba(245, 158, 11, 0.2)' : '#070b14',
                        color: pledgeType === 'table_sponsor' ? '#fbbf24' : '#cbd5e1',
                        fontWeight: 900,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      {isEs ? 'Patrocinar Una Mesa' : 'Sponsor A Poker Table'}
                    </button>
                  </div>

                  {submittedResult ? (
                    <div
                      style={{
                        background: 'rgba(16, 185, 129, 0.14)',
                        border: '1px solid rgba(16, 185, 129, 0.45)',
                        borderRadius: '16px',
                        padding: '20px',
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                        {submittedResult.pledgeType === 'table_sponsor'
                          ? isEs
                            ? 'COMPROMISO DE PATROCINIO REGISTRADO!'
                            : 'TABLE SPONSORSHIP PLEDGE RECORDED!'
                          : isEs
                            ? 'ASIENTO RESERVADO CON EXITO!'
                            : 'PLAYER SEAT RSVP CONFIRMED!'}
                      </div>
                      <h3 style={{ margin: '8px 0 10px', fontSize: '20px', fontWeight: 900 }}>
                        {isEs
                          ? `Gracias Por Apoyar A ${eventData.organization_name}!`
                          : `Thank You For Supporting ${eventData.organization_name}!`}
                      </h3>
                      <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                        {isEs
                          ? 'El Organizador Recibio Tu Registro Y Recibiras Las Actualizaciones Oficiales Del Torneo.'
                          : 'Your Registration Has Been Recorded With The Event Organizer Along With Live Blind And Check-In Access.'}
                      </p>

                      {eventData.online_warmup_enabled && (
                        <Link
                          href={warmupHref}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '12px',
                            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                            color: '#070b14',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14.5px',
                            padding: '0 16px',
                            textAlign: 'center',
                          }}
                        >
                          {isEs
                            ? 'Practicar Gratis En El Calentamiento Online De Donantes'
                            : 'Join Free Online Donor Warm-Up Satellite And EV Quiz'}
                        </Link>
                      )}
                    </div>
                  ) : (
                    <form onSubmit={handleRegister}>
                      <h2 style={{ margin: '0 0 8px', fontSize: '21px', fontWeight: 900 }}>
                        {pledgeType === 'table_sponsor'
                          ? isEs
                            ? `Patrocinar Una Mesa Oficial ($${Number(eventData.table_sponsor_dollars || 250).toLocaleString()})`
                            : `Sponsor An Official Poker Table ($${Number(eventData.table_sponsor_dollars || 250).toLocaleString()})`
                          : isEs
                            ? 'Reserva Tu Asiento En El Torneo Benefico'
                            : 'Reserve Your Charity Tournament Player Seat'}
                      </h2>

                      <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                        {pledgeType === 'table_sponsor'
                          ? isEs
                            ? 'Tu Marca Aparecera Destacada En La Carpa QR De La Mesa Y En La Pantalla Del Torneo.'
                            : 'Your Company Brand Receives Dedicated Recognition At Your Sponsored Table And QR Check-In Card.'
                          : isEs
                            ? 'Confirma Tu Asistencia Para Ayudar Al Organizador A Preparar Las Mesas Y Crupieres.'
                            : 'Confirm Your Seat RSVP So The Organizer Can Assign Tables, Chips, And Dealers Accurately.'}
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
                            fontSize: '14px',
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
                            htmlFor="ce-name"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                          >
                            {isEs ? 'Tu Nombre Completo' : 'Your Full Name'}
                          </label>
                          <input
                            id="ce-name"
                            type="text"
                            required
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Jordan Taylor"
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

                        {pledgeType === 'table_sponsor' && (
                          <div>
                            <label
                              htmlFor="ce-company"
                              style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#fbbf24', marginBottom: '5px' }}
                            >
                              {isEs ? 'Nombre De Tu Empresa O Marca' : 'Sponsor Company Or Brand Name'}
                            </label>
                            <input
                              id="ce-company"
                              type="text"
                              required
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              placeholder="Taylor Capital Advisors"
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
                            htmlFor="ce-email"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                          >
                            {isEs ? 'Correo Electronico' : 'Email Address'}
                          </label>
                          <input
                            id="ce-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Donor@Example.com"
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
                            htmlFor="ce-phone"
                            style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                          >
                            {isEs ? 'Celular (Para Alertas De Mesa)' : 'Mobile Number (For Table Assignment Alerts)'}
                          </label>
                          <input
                            id="ce-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="(555) 678-9012"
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

                        <button
                          type="submit"
                          disabled={submitting}
                          style={{
                            width: '100%',
                            minHeight: '52px',
                            borderRadius: '14px',
                            border: 'none',
                            background:
                              pledgeType === 'table_sponsor'
                                ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                                : 'linear-gradient(135deg, #10b981, #059669)',
                            color: '#070b14',
                            fontWeight: 900,
                            fontSize: '16px',
                            cursor: submitting ? 'wait' : 'pointer',
                          }}
                        >
                          {submitting
                            ? isEs
                              ? 'Registrando...'
                              : 'Recording Registration...'
                            : pledgeType === 'table_sponsor'
                              ? isEs
                                ? 'Confirmar Patrocinio De Mesa'
                                : 'Pledge Official Table Sponsorship'
                              : isEs
                                ? 'Confirmar Mi Asiento RSVP'
                                : 'Confirm My Player Seat RSVP'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                {/* RIGHT: QR CHECK-IN, ONLINE WARMUP SATELLITE, AND BLIND STRUCTURE */}
                <div style={{ display: 'grid', gap: '18px' }}>
                  {eventData.online_warmup_enabled && (
                    <section
                      style={{
                        background: 'rgba(245, 158, 11, 0.1)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        borderRadius: '18px',
                        padding: '20px',
                      }}
                    >
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#fbbf24', textTransform: 'uppercase' }}>
                        {isEs ? 'ENTRENAMIENTO Y SATELITE ONLINE GRATIS' : 'FREE ONLINE DONOR WARM-UP SATELLITE'}
                      </div>
                      <h3 style={{ margin: '6px 0 8px', fontSize: '18px', fontWeight: 900 }}>
                        {isEs
                          ? 'Practica Antes De La Noche Del Evento En Smarter.Poker'
                          : 'Warm Up Online Before Event Night With Fellow Supporters'}
                      </h3>
                      <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                        {isEs
                          ? 'Nuevo O Experto En Texas Holdem? Practica Con El Quiz De 3 Manos Y Mesas Gratis En Club Arena.'
                          : 'Brushing Up On Texas Holdem Before Fundraiser Night? Try The Free 3-Hand EV Quiz And Club Arena Practice Tables.'}
                      </p>
                      <Link
                        href={warmupHref}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '48px',
                          padding: '0 18px',
                          borderRadius: '12px',
                          background: '#f59e0b',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '14px',
                        }}
                      >
                        {isEs ? 'Abrir Calentamiento Online Gratis' : 'Open Free Online Warm-Up Suite'}
                      </Link>
                    </section>
                  )}

                  <section
                    style={{
                      background: '#111827',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '18px',
                      padding: '20px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '16px',
                    }}
                  >
                    {qrSvg && (
                      <div
                        style={{ background: '#ffffff', padding: '8px', borderRadius: '12px', lineHeight: 0 }}
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: '180px' }}>
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399' }}>
                        {`TABLE CODE: ${eventData.table_code}`}
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, margin: '4px 0 6px' }}>
                        {isEs ? 'Check-In Rapido En El Evento' : 'Event Night Fast QR Check-In'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#cbd5e1', marginBottom: '12px', lineHeight: 1.45 }}>
                        {isEs
                          ? 'Escanea Este Codigo Para Seguir El Reloj De Ciegas En Tu Celular.'
                          : 'Scan On Event Night For Live Mobile Blind Levels And Seat Updates.'}
                      </div>
                      <Link
                        href={`/table-tent/${encodeURIComponent(eventData.table_code)}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '48px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(16, 185, 129, 0.45)',
                          background: 'rgba(16, 185, 129, 0.12)',
                          color: '#34d399',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13.5px',
                        }}
                      >
                        {isEs ? 'Ver Cartel QR Imprimible' : 'Printable Table-Tent Poster'}
                      </Link>
                    </div>
                  </section>

                  {blindLevels.length > 0 && (
                    <section
                      style={{
                        background: '#111827',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '18px',
                        padding: '20px',
                      }}
                    >
                      <h3 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800 }}>
                        {isEs ? 'Estructura Oficial De Ciegas' : 'Official Fundraiser Blind Schedule'}
                      </h3>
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
                            <tr
                              style={{
                                borderBottom: '1px solid rgba(255,255,255,0.1)',
                                color: '#94a3b8',
                                textAlign: 'left',
                              }}
                            >
                              <th style={{ padding: '8px 12px' }}>{isEs ? 'Nivel' : 'Lvl'}</th>
                              <th style={{ padding: '8px 12px' }}>{isEs ? 'Ciegas' : 'SB / BB'}</th>
                              <th style={{ padding: '8px 12px' }}>Ante</th>
                              <th style={{ padding: '8px 12px' }}>Min</th>
                            </tr>
                          </thead>
                          <tbody>
                            {blindLevels.map((lvl) => (
                              <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                <td style={{ padding: '7px 12px', fontWeight: 800, color: '#34d399' }}>{lvl.level}</td>
                                <td style={{ padding: '7px 12px', fontWeight: 700 }}>
                                  {`${Number(lvl.smallBlind || 0).toLocaleString()} / ${Number(lvl.bigBlind || 0).toLocaleString()}`}
                                </td>
                                <td style={{ padding: '7px 12px', color: '#cbd5e1' }}>
                                  {lvl.ante ? Number(lvl.ante).toLocaleString() : '-'}
                                </td>
                                <td style={{ padding: '7px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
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
          )}
        </div>
      </div>
    </>
  );
}
