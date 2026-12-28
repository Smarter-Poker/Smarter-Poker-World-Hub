import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';

const EV_QUIZ_SPOTS = [
  {
    id: 'nlh-btn-k72r',
    formatBadge: 'NLH 100BB 6-Max',
    heroCards: 'As 9c',
    board: 'Kd 7c 2h',
    potInfoEn: 'Pot: 5.5BB - BTN Vs BB Single-Raised Pot',
    potInfoEs: 'Bote: 5.5BB - BTN Contra BB Bote Subido',
    promptEn:
      'You Open 2.5BB On The Button And Big Blind Calls. Flop Comes Kd 7c 2h Rainbow And Big Blind Checks. What Is The Highest-EV Solver Action?',
    promptEs:
      'Abres A 2.5BB En El Boton Y La Ciega Grande Paga. El Flop Es Kd 7c 2h Arco Iris Y La Ciega Grande Pasa. Cual Es La Accion Con Mayor EV?',
    options: [
      {
        id: 'cbet33',
        labelEn: 'Range C-Bet 33% Pot (1.8BB)',
        labelEs: 'Apuesta De Continuacion 33% Del Bote (1.8BB)',
      },
      {
        id: 'cbet80',
        labelEn: 'Over-Bet Polarize 80% Pot (4.4BB)',
        labelEs: 'Apostar Fuerte 80% Del Bote (4.4BB)',
      },
      {
        id: 'foldflop',
        labelEn: 'Open-Fold Without Facing A Bet',
        labelEs: 'Foldear Sin Enfrentar Apuesta',
      },
    ],
    correctId: 'cbet33',
    feedbackEn:
      '+EV Solver Line: Button Holds Strong Range And Nut Advantage On Dry K-7-2 Rainbow. A Small 33% Bet Folds Out Unpaired Overcards Cleanly While Keeping Pot Size Manageable.',
    feedbackEs:
      'Linea +EV Del Solver: El Boton Tiene Ventaja De Rango En K-7-2 Seco. Una Apuesta Pequena De 33% Niega Equidad Al Rival Manteniendo El Bote Controlado.',
  },
  {
    id: 'plo-wrap-nfd',
    formatBadge: 'PLO4 100BB Deep',
    heroCards: 'As Ks Js Ts',
    board: 'Qs 9s 2c',
    potInfoEn: 'Pot: 18BB - In Position Facing 12BB C-Bet',
    potInfoEs: 'Bote: 18BB - En Posicion Enfrentando Apuesta De 12BB',
    promptEn:
      'In 4-Card PLO On Qs 9s 2c, You Hold As Ks Js Ts (Nut Flush Draw Plus Royal Straight Draw) In Position Facing A 12BB Flop Bet. What Maximizes EV?',
    promptEs:
      'En PLO4 En Un Flop Qs 9s 2c Con As Ks Js Ts (Proyecto Al Color Nut Mas Proyecto De Escalera Abierta), El Rival Apuesta 12BB. Mejor Jugada EV?',
    options: [
      {
        id: 'potraise',
        labelEn: 'Raise Pot To Build Equity And Fold Pressure',
        labelEs: 'Subir El Bote Para Maximizar Equidad Y Presion',
      },
      {
        id: 'openfold',
        labelEn: 'Fold Because You Only Have Ace-High Right Now',
        labelEs: 'Foldear Porque Solo Tienes As Alto En El Flop',
      },
      {
        id: 'minclick',
        labelEn: 'Sit Out And Auto-Muck',
        labelEs: 'Ausentarse Y Tirar Las Cartas',
      },
    ],
    correctId: 'potraise',
    feedbackEn:
      '+EV Solver Line: Nut Flush Draw + Open-Ended Royal Straight Draw Carries Over 60% Equity Even Against Top Set (QQxx). Raising Pot Maximizes Fold Equity And Realizes Massive Redraw Value.',
    feedbackEs:
      'Linea +EV Del Solver: Proyecto Al Color Nut + Escalera Abierta Tiene Mas De 60% De Equidad Incluso Contra Trio De Damas. Subir El Bote Maximiza Tu Valor Esperado.',
  },
  {
    id: 'mtt-12bb-push',
    formatBadge: 'Tournament 12BB BBA',
    heroCards: 'Kc 7c',
    board: 'Preflop',
    potInfoEn: 'Pot: 2.5BB Dead Money - Unopened On Button (12BB Stack)',
    potInfoEs: 'Bote: 2.5BB Muertas - Mano Limpia En Boton (12BB Stack)',
    promptEn:
      'Tournament Play With 12BB Effective And A Big Blind Ante. Action Folds To You On The Button Holding Kc 7c. What Is The Nash Equilibrium Play?',
    promptEs:
      'Torneo Con 12BB Efectivas Y Ante En La Ciega Grande. Todos Foldean Hasta Ti En El Boton Con Kc 7c. Cual Es La Jugada De Equilibrio Nash?',
    options: [
      {
        id: 'shove12',
        labelEn: 'All-In Shove 12BB',
        labelEs: 'Ir All-In Directo Por 12BB',
      },
      {
        id: 'limpfold',
        labelEn: 'Open-Limp 1BB And Fold To Any Raise',
        labelEs: 'Limpear 1BB Y Foldear Ante Subida',
      },
      {
        id: 'foldbtn',
        labelEn: 'Fold And Wait For Pocket Aces',
        labelEs: 'Foldear Y Esperar Par De Ases',
      },
    ],
    correctId: 'shove12',
    feedbackEn:
      '+EV Solver Line: Winning 2.5BB Uncontested Boosts A 12BB Stack By Over 20%. Suited King-Seven Blocks Strong King Calling Ranges And Retains Live Flush Equity When Called.',
    feedbackEs:
      'Linea +EV Del Solver: Ganar 2.5BB Sin Pelea Aumenta Tu Stack Mas De 20%. Kc 7c Bloquea Reyes Fuertes Y Mantiene Equidad Viva De Color Cuando Te Pagan.',
  },
];

const FORMAT_OPTIONS = ['NLH', 'PLO4', 'PLO5', 'MTT Freerolls'];

export default function StartPlayOnlinePage() {
  const router = useRouter();
  const [lang, setLang] = useState('en');

  // 3-Hand EV Quiz State
  const [answers, setAnswers] = useState({});

  // Step 1 & Step 2 Capture State
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  const [captureToken, setCaptureToken] = useState('');
  const [playerCode, setPlayerCode] = useState('');
  const [passUnlocked, setPassUnlocked] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [preferredGame, setPreferredGame] = useState('NLH');
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  // Viral Give-To-Get Jarvis AI Unlock State
  const [inviteCount, setInviteCount] = useState(0);
  const [rewardUnlocked, setRewardUnlocked] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.lang === 'es') setLang('es');
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
  }, [router.isReady, router.query.lang, router.query.city]);

  const isEs = lang === 'es';

  const answeredCount = Object.keys(answers).length;
  const quizScore = EV_QUIZ_SPOTS.reduce(
    (sum, spot) => sum + (answers[spot.id] === spot.correctId ? 1 : 0),
    0
  );

  const toggleLanguage = () => {
    const nextLang = isEs ? 'en' : 'es';
    setLang(nextLang);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (nextLang === 'es') nextQuery.lang = 'es';
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const chooseAnswer = (spotId, optionId) => {
    setAnswers((prev) => ({ ...prev, [spotId]: optionId }));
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
          vertical: 'online_players',
          roleType: 'online_player',
          email,
          phone,
          smsOptIn,
          onlineOptIn: true,
          ref,
          city: city || undefined,
          language: isEs ? 'es' : 'en',
          landingPath: router.asPath || '/start/play-online',
          utmSource: typeof router.query.utm_source === 'string' ? router.query.utm_source : undefined,
          utmMedium: typeof router.query.utm_medium === 'string' ? router.query.utm_medium : undefined,
          utmCampaign: typeof router.query.utm_campaign === 'string' ? router.query.utm_campaign : undefined,
          utmContent: typeof router.query.utm_content === 'string' ? router.query.utm_content : undefined,
          toolConfig: {
            quizScore,
            answeredCount,
            answers,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            (isEs ? 'Por Favor Ingresa Tu Correo O Celular.' : 'Please Enter A Valid Email Address Or Mobile Number.')
        );
        return;
      }
      setCaptureToken(data.captureToken || '');
      setPlayerCode(data.tableCode || '');
      const count = Number(data.inviteCount || 0);
      setInviteCount(count);
      setRewardUnlocked(count >= 2);
      setPassUnlocked(true);
    } catch {
      setStep1Error(isEs ? 'Error De Red Al Reclamar Tu Pase.' : 'Network Error Unlocking Freeroll Pass.');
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
          roleType: 'online_player',
          displayName,
          city,
          preferredGame,
          toolConfig: {
            quizScore,
            answeredCount,
            answers,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(data.error || (isEs ? 'No Se Pudo Guardar Tu Handle.' : 'Failed To Save Player Handle.'));
        return;
      }
      setStep2Saved(true);
    } catch {
      setStep2Error(isEs ? 'Error De Conexion.' : 'Connection Error Saving Handle.');
    } finally {
      setStep2Loading(false);
    }
  };

  const handleInviteBuddy = async (viaSms = false) => {
    const shareLink = `https://smarter.poker/start/play-online?ref=lf_buddy_${encodeURIComponent(playerCode || 'ev')}`;
    const shareText = isEs
      ? `Hice ${quizScore}/3 En El Quiz GTO De Smarter.Poker! Prueba Tus 3 Manos Y Desbloquea Freerolls Gratis Aqui: ${shareLink}`
      : `I Scored ${quizScore}/3 On The Smarter.Poker 3-Hand EV Quiz! Test Your Spot Decisions And Claim A Free Daily Freeroll Pass: ${shareLink}`;

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 3500);
      }
    } catch {
      /* ignore */
    }

    if (captureToken) {
      try {
        const res = await fetch('/api/growth/capture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'record_invite',
            captureToken,
            invitedCount: 1,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          setInviteCount(Number(data.inviteCount || 0));
          setRewardUnlocked(Boolean(data.rewardUnlocked));
        }
      } catch {
        /* ignore */
      }
    }

    if (viaSms && typeof window !== 'undefined') {
      window.location.href = `sms:?&body=${encodeURIComponent(shareText)}`;
    }
  };

  return (
    <>
      <Head>
        <title>
          {isEs
            ? 'Quiz GTO De 3 Manos NLH Y PLO + Pase Gratis A Freerolls Diarios | Smarter.Poker'
            : '3-Hand NLH And PLO EV Spot Quiz + Free Daily Freeroll Pass | Smarter.Poker'}
        </title>
        <meta
          name="description"
          content={
            isEs
              ? 'Pon A Prueba Tus Decisiones EV En 3 Manos Reales De NLH Y PLO, Desbloquea Tu Pase Gratis A Freerolls Diarios Y Entrena Con Jarvis AI.'
              : 'Test Your EV Decisions Across 3 Realistic NLH And PLO Spots, Unlock Your Free Daily Freeroll Pass On Club Arena, And Earn Jarvis AI Hand Reviews.'
          }
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top right, rgba(245, 158, 11, 0.14), transparent 44%), radial-gradient(circle at bottom left, rgba(16, 185, 129, 0.12), transparent 44%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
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

          <section style={{ padding: '26px 0 20px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(245, 158, 11, 0.16)',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  color: '#fbbf24',
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                }}
              >
                {isEs ? 'Entrenamiento GTO Gratis + Freerolls Sin Costo' : '100% Free GTO Spot Quiz + Free-Entry Freerolls'}
              </span>

              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#34d399',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {isEs
                  ? `Puntuacion EV: ${quizScore} / 3 (${answeredCount}/3 Respondidas)`
                  : `Live EV Score: ${quizScore} / 3 (${answeredCount}/3 Answered)`}
              </span>
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {isEs
                ? 'Supera El Reto EV De 3 Manos (NLH Y PLO) Y Reclama Tu Pase Gratis'
                : 'Take The 3-Hand NLH And PLO EV Spot Quiz And Unlock Daily Freerolls'}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '760px' }}>
              {isEs
                ? 'Resuelve Estas 3 Situaciones Reales De Solver Con Feedback Instantaneo Y Desbloquea Tu Pase A Freerolls Diarios Y Mesas Con Amigos En Club Arena.'
                : 'Make Your Decision On 3 Real Solver-Backed Spots For Instant EV Feedback, Then Unlock Your Free Daily Freeroll Pass And Jarvis AI Hand Reviews.'}
            </p>
          </section>

          {/* 3-HAND INTERACTIVE EV SPOT QUIZ */}
          <section style={{ display: 'grid', gap: '16px', marginBottom: '26px' }}>
            {EV_QUIZ_SPOTS.map((spot, idx) => {
              const selected = answers[spot.id] || null;
              const isCorrect = selected === spot.correctId;
              const boardText = spot.boardOverride || spot.board;
              const promptText = isEs ? spot.promptEs : spot.cleanPromptEn || spot.promptEn;

              return (
                <div
                  key={spot.id}
                  style={{
                    background: '#111827',
                    border: selected
                      ? isCorrect
                        ? '1px solid rgba(16, 185, 129, 0.55)'
                        : '1px solid rgba(245, 158, 11, 0.55)'
                      : '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '18px',
                    padding: '20px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      marginBottom: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: 'rgba(16, 185, 129, 0.16)',
                          color: '#34d399',
                          fontSize: '12px',
                          fontWeight: 800,
                        }}
                      >
                        {`${isEs ? 'MANO' : 'HAND'} ${idx + 1} OF 3 - ${spot.formatBadge}`}
                      </span>
                      <span style={{ fontSize: '13px', color: '#94a3b8', fontWeight: 700 }}>
                        {isEs ? spot.potInfoEs : spot.potInfoEn}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', fontSize: '13.5px', fontWeight: 800 }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#070b14',
                          border: '1px solid rgba(255,255,255,0.14)',
                          color: '#fbbf24',
                        }}
                      >
                        {`Hero: ${spot.heroCards}`}
                      </span>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#070b14',
                          border: '1px solid rgba(255,255,255,0.14)',
                          color: '#e2e8f0',
                        }}
                      >
                        {`Board: ${boardText}`}
                      </span>
                    </div>
                  </div>

                  <p style={{ margin: '0 0 14px', fontSize: '15.5px', lineHeight: 1.5, color: '#ffffff', fontWeight: 700 }}>
                    {promptText}
                  </p>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    {spot.options.map((opt) => {
                      const chosen = selected === opt.id;
                      const showRight = Boolean(selected) && opt.id === spot.correctId;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => chooseAnswer(spot.id, opt.id)}
                          style={{
                            minHeight: '48px',
                            padding: '10px 14px',
                            borderRadius: '12px',
                            border: showRight
                              ? '2px solid #10b981'
                              : chosen
                                ? '2px solid #f59e0b'
                                : '1px solid rgba(255, 255, 255, 0.16)',
                            background: showRight
                              ? 'rgba(16, 185, 129, 0.18)'
                              : chosen
                                ? 'rgba(245, 158, 11, 0.15)'
                                : '#070b14',
                            color: '#f8fafc',
                            fontWeight: 800,
                            fontSize: '14px',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          {isEs ? opt.labelEs : opt.labelEn}
                        </button>
                      );
                    })}
                  </div>

                  {selected && (
                    <div
                      style={{
                        marginTop: '14px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: isCorrect ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                        border: isCorrect
                          ? '1px solid rgba(16, 185, 129, 0.35)'
                          : '1px solid rgba(245, 158, 11, 0.35)',
                        fontSize: '13.5px',
                        lineHeight: 1.5,
                        color: '#e2e8f0',
                      }}
                    >
                      <strong style={{ color: isCorrect ? '#34d399' : '#fbbf24', marginRight: '6px' }}>
                        {isCorrect
                          ? isEs
                            ? 'Decision +EV Correcta!'
                            : 'Optimal +EV Decision!'
                          : isEs
                            ? 'Ajuste De Solver:'
                            : 'Solver EV Adjustment:'}
                      </strong>
                      <span>{isEs ? spot.feedbackEs : spot.feedbackEn}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* 2-STEP PROGRESSIVE CAPTURE & VIRAL JARVIS AI GIVE-TO-GET */}
          <section
            style={{
              background: '#111827',
              border: '2px solid rgba(16, 185, 129, 0.45)',
              borderRadius: '20px',
              padding: '26px 22px',
              boxShadow: '0 24px 55px rgba(0, 0, 0, 0.5)',
            }}
          >
            {!passUnlocked ? (
              <form onSubmit={handleStep1Submit} style={{ maxWidth: '640px', margin: '0 auto' }}>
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
                  {isEs
                    ? `RESULTADO QUIZ: ${quizScore}/3 - PASO 1 DE 2`
                    : `YOUR EV SCORE: ${quizScore}/3 - STEP 1 OF 2`}
                </div>

                <h2 style={{ margin: '0 0 8px', fontSize: '24px', fontWeight: 900 }}>
                  {isEs
                    ? 'Desbloquea Tu Pase Gratis A Freerolls Diarios Y Club Arena'
                    : 'Unlock Your Free Daily Freeroll Pass And Club Arena Handle'}
                </h2>

                <p style={{ margin: '0 0 18px', fontSize: '14.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {isEs
                    ? 'Ingresa Tu Correo O Celular Para Recibir Horarios De Freerolls Sin Costo De Entrada, Mesas Privadas Con Amigos Y Entrenamiento Jarvis AI.'
                    : 'Enter Your Email Or Mobile Number To Claim Your Free-Entry Daily Freeroll Schedule, Private Online Tables With Friends, And Jarvis AI Coaching.'}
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
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
                    <div>
                      <label
                        htmlFor="op-email"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {isEs ? 'Correo Electronico' : 'Player Email Address'}
                      </label>
                      <input
                        id="op-email"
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
                        htmlFor="op-phone"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {isEs ? 'O Celular (Para Alertas De Freeroll)' : 'Or Mobile Number (Freeroll Alerts)'}
                      </label>
                      <input
                        id="op-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 456-7890"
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
                        ? 'Activando Pase Gratis...'
                        : 'Unlocking Free Freeroll Pass...'
                      : isEs
                        ? 'Reclamar Pase Gratis A Freerolls Y Club Arena'
                        : 'Claim Free Daily Freeroll Pass Now'}
                  </button>
                </div>
              </form>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                  gap: '22px',
                }}
              >
                {/* UNLOCKED FREEROLL PASS + GIVE-TO-GET JARVIS REWARD */}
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
                    {isEs ? `PASE ACTIVO: ${playerCode}` : `FREEROLL PASS ACTIVE: ${playerCode}`}
                  </div>

                  <h2 style={{ margin: '0 0 10px', fontSize: '22px', fontWeight: 900 }}>
                    {isEs
                      ? 'Tu Pase A Freerolls Diarios Y Club Arena Esta Listo!'
                      : 'Your Free Daily Freeroll Pass And Club Arena Access Are Ready!'}
                  </h2>

                  <div style={{ display: 'grid', gap: '10px', marginBottom: '18px' }}>
                    <Link
                      href="/freerolls"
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
                      {isEs ? 'Ver Calendario De Freerolls Gratis' : 'Browse Free Daily Freeroll Schedule'}
                    </Link>

                    <Link
                      href="/hub/club-arena"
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
                        fontSize: '15px',
                      }}
                    >
                      {isEs ? 'Reservar Handle Online En Club Arena' : 'Launch Club Arena Online Tables'}
                    </Link>
                  </div>

                  {/* GIVE-TO-GET VIRAL REWARD BOX */}
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      borderRadius: '16px',
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#fbbf24', marginBottom: '6px' }}>
                      {isEs
                        ? `BONO JARVIS AI (${Math.min(2, inviteCount)}/2 AMIGOS INVITADOS)`
                        : `GIVE-TO-GET BONUS (${Math.min(2, inviteCount)}/2 BUDDIES INVITED)`}
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', marginBottom: '10px' }}>
                      {isEs
                        ? 'Invita A 2 Amigos De Poker Para Desbloquear Revisiones De Manos Con Jarvis AI'
                        : 'Invite 2 Poker Buddies To Unlock Bonus Jarvis AI Hand Reviews'}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleInviteBuddy(false)}
                        style={{
                          flex: 1,
                          minHeight: '48px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#f59e0b',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '14px',
                          cursor: 'pointer',
                        }}
                      >
                        {shareCopied
                          ? isEs
                            ? 'Reto Copiado!'
                            : 'Quiz Challenge Copied!'
                          : isEs
                            ? 'Copiar Reto Para Amigos'
                            : 'Copy Buddy Challenge Link'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleInviteBuddy(true)}
                        style={{
                          minHeight: '48px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(255, 255, 255, 0.18)',
                          background: '#111827',
                          color: '#f8fafc',
                          fontWeight: 700,
                          fontSize: '14px',
                          cursor: 'pointer',
                        }}
                      >
                        {isEs ? 'Enviar Por SMS' : 'Send Via SMS'}
                      </button>
                    </div>

                    {rewardUnlocked && (
                      <div style={{ marginTop: '12px' }}>
                        <Link
                          href="/pokerbrain"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '48px',
                            borderRadius: '10px',
                            background: 'rgba(16, 185, 129, 0.2)',
                            border: '1px solid #10b981',
                            color: '#34d399',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14px',
                          }}
                        >
                          {isEs ? 'Bono Desbloqueado! Abrir Jarvis AI Ahora' : 'Unlocked! Open Jarvis AI Hand Reviewer'}
                        </Link>
                      </div>
                    )}
                  </div>
                </div>

                {/* STEP 2 HANDLE & FORMAT ENRICHMENT */}
                <form onSubmit={handleStep2Submit}>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399', marginBottom: '6px' }}>
                    {isEs ? 'PASO 2 DE 2 - PERSONALIZA TU PERFIL' : 'STEP 2 OF 2 - RESERVE PLAYER PROFILE'}
                  </div>
                  <h3 style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 800 }}>
                    {isEs ? 'Configura Tu Handle Y Juego Favorito' : 'Set Your Preferred Poker Handle And Format'}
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
                      {isEs ? 'Perfil De Jugador Guardado!' : 'Player Preferences Saved!'}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: '12px' }}>
                    <div>
                      <label
                        htmlFor="op-handle"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                      >
                        {isEs ? 'Handle O Apodo De Poker' : 'Preferred Club Arena Handle'}
                      </label>
                      <input
                        id="op-handle"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="RiverKing99"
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
                        htmlFor="op-city"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                      >
                        {isEs ? 'Tu Ciudad (Para Alertas De Freerolls Locales)' : 'City (For Local Club Freeroll Alerts)'}
                      </label>
                      <input
                        id="op-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Dallas"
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
                        htmlFor="op-format"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                      >
                        {isEs ? 'Formato Favorito' : 'Favorite Game Format'}
                      </label>
                      <select
                        id="op-format"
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
                        {FORMAT_OPTIONS.map((fmt) => (
                          <option key={fmt} value={fmt}>
                            {fmt}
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
                          : 'Saving Preferences...'
                        : isEs
                          ? 'Guardar Preferencias De Juego'
                          : 'Save Handle And Freeroll Preferences'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
