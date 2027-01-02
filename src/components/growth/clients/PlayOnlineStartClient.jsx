import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
  buildGrowthToolJsonLd,
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const EV_QUIZ_SPOTS = [
  {
    id: 'nlh-btn-k72r',
    formatBadge: 'NLH 100BB 6-Max',
    heroCards: 'As 9c',
    board: 'Kd 7c 2h',
    potInfo: {
      en: 'Pot: 5.5BB · BTN Vs BB Single-Raised Pot',
      es: 'Bote: 5.5BB · BTN Contra BB Bote Subido',
      pt: 'Pote: 5.5BB · BTN Contra BB Pote Aumentado',
    },
    prompt: {
      en: 'You Open 2.5BB On The Button And Big Blind Calls. Flop Comes Kd 7c 2h Rainbow And Big Blind Checks. What Is The Highest-EV Solver Action?',
      es: 'Abres A 2.5BB En El Boton Y La Ciega Grande Paga. El Flop Es Kd 7c 2h Arco Iris Y La Ciega Grande Pasa. Cual Es La Accion Con Mayor EV?',
      pt: 'Voce Abre 2.5BB No Botao E O Big Blind Paga. O Flop Vem Kd 7c 2h Rainbow E O Big Blind Da Check. Qual E A Acao De Maior EV?',
    },
    options: [
      {
        id: 'cbet33',
        label: {
          en: 'Range C-Bet 33% Pot (1.8BB)',
          es: 'Apuesta De Continuacion 33% Del Bote (1.8BB)',
          pt: 'C-Bet De Range 33% Do Pote (1.8BB)',
        },
      },
      {
        id: 'cbet80',
        label: {
          en: 'Over-Bet Polarize 80% Pot (4.4BB)',
          es: 'Apostar Fuerte 80% Del Bote (4.4BB)',
          pt: 'Apostar Alto 80% Do Pote (4.4BB)',
        },
      },
      {
        id: 'foldflop',
        label: {
          en: 'Open-Fold Without Facing A Bet',
          es: 'Foldear Sin Enfrentar Apuesta',
          pt: 'Dar Fold Sem Enfrentar Aposta',
        },
      },
    ],
    correctId: 'cbet33',
    feedback: {
      en: '+EV Solver Line: Button Holds Strong Range And Nut Advantage On Dry K-7-2 Rainbow. A Small 33% Bet Folds Out Unpaired Overcards Cleanly While Keeping Pot Size Manageable.',
      es: 'Linea +EV Del Solver: El Boton Tiene Ventaja De Rango En K-7-2 Seco. Una Apuesta Pequena De 33% Niega Equidad Al Rival Manteniendo El Bote Controlado.',
      pt: 'Linha +EV Do Solver: O Botao Tem Vantagem De Range Em K-7-2 Seco. Uma Aposta De 33% Nega Equidade Sem Inflar O Pote.',
    },
  },
  {
    id: 'plo-wrap-nfd',
    formatBadge: 'PLO4 100BB Deep',
    heroCards: 'As Ks Js Ts',
    board: 'Qs 9s 2c',
    potInfo: {
      en: 'Pot: 18BB · In Position Facing 12BB C-Bet',
      es: 'Bote: 18BB · En Posicion Enfrentando Apuesta De 12BB',
      pt: 'Pote: 18BB · Em Posicao Enfrentando Aposta De 12BB',
    },
    prompt: {
      en: 'In 4-Card PLO On Qs 9s 2c, You Hold As Ks Js Ts (Nut Flush Draw Plus Royal Straight Draw) In Position Facing A 12BB Flop Bet. What Maximizes EV?',
      es: 'En PLO4 En Un Flop Qs 9s 2c Con As Ks Js Ts (Proyecto Al Color Nut Mas Proyecto De Escalera Abierta), El Rival Apuesta 12BB. Mejor Jugada EV?',
      pt: 'No PLO4 Em Flop Qs 9s 2c Com As Ks Js Ts (Nut Flush Draw Mais Royal Wrap), O Vilao Aposta 12BB. Qual Jogada Maximiza Seu EV?',
    },
    options: [
      {
        id: 'potraise',
        label: {
          en: 'Raise Pot To Build Equity And Fold Pressure',
          es: 'Subir El Bote Para Maximizar Equidad Y Presion',
          pt: 'Aumentar Pote Para Construir Equidade E Pressao',
        },
      },
      {
        id: 'openfold',
        label: {
          en: 'Fold Because You Only Have Ace-High Right Now',
          es: 'Foldear Porque Solo Tienes As Alto En El Flop',
          pt: 'Dar Fold Por Ter Apenas As-High Agora',
        },
      },
      {
        id: 'minclick',
        label: {
          en: 'Sit Out And Auto-Muck',
          es: 'Ausentarse Y Tirar Las Cartas',
          pt: 'Ficar Sit Out E Descartar',
        },
      },
    ],
    correctId: 'potraise',
    feedback: {
      en: '+EV Solver Line: Nut Flush Draw + Open-Ended Royal Straight Draw Carries Over 60% Equity Even Against Top Set (QQxx). Raising Pot Maximizes Fold Equity And Realizes Massive Redraw Value.',
      es: 'Linea +EV Del Solver: Proyecto Al Color Nut + Escalera Abierta Tiene Mas De 60% De Equidad Incluso Contra Trio De Damas. Subir El Bote Maximiza Tu Valor Esperado.',
      pt: 'Linha +EV Do Solver: Nut Flush Draw + Royal Straight Draw Tem Mais De 60% De Equidade Mesmo Contra Trinca De Damas. Aumentar O Pote Maximiza O EV.',
    },
  },
  {
    id: 'mtt-12bb-push',
    formatBadge: 'Tournament 12BB BBA',
    heroCards: 'Kc 7c',
    board: 'Preflop',
    potInfo: {
      en: 'Pot: 2.5BB Dead Money · Unopened On Button (12BB Stack)',
      es: 'Bote: 2.5BB Muertas · Mano Limpia En Boton (12BB Stack)',
      pt: 'Pote: 2.5BB Mortos · Mao Em Aberto No Botao (12BB Stack)',
    },
    prompt: {
      en: 'Tournament Play With 12BB Effective And A Big Blind Ante. Action Folds To You On The Button Holding Kc 7c. What Is The Nash Equilibrium Play?',
      es: 'Torneo Con 12BB Efectivas Y Ante En La Ciega Grande. Todos Foldean Hasta Ti En El Boton Con Kc 7c. Cual Es La Jugada De Equilibrio Nash?',
      pt: 'Torneio Com 12BB Efetivos E Big Blind Ante. A Acao Roda Em Fold Ate Voce No Botao Com Kc 7c. Qual E A Jogada De Equilibrio De Nash?',
    },
    options: [
      {
        id: 'shove12',
        label: {
          en: 'All-In Shove 12BB',
          es: 'Ir All-In Directo Por 12BB',
          pt: 'Shove All-In De 12BB',
        },
      },
      {
        id: 'limpfold',
        label: {
          en: 'Open-Limp 1BB And Fold To Any Raise',
          es: 'Limpear 1BB Y Foldear Ante Subida',
          pt: 'Entrar De Limp 1BB E Foldar Para Raise',
        },
      },
      {
        id: 'foldbtn',
        label: {
          en: 'Fold And Wait For Pocket Aces',
          es: 'Foldear Y Esperar Par De Ases',
          pt: 'Dar Fold E Esperar Par De Ases',
        },
      },
    ],
    correctId: 'shove12',
    feedback: {
      en: '+EV Solver Line: Winning 2.5BB Uncontested Boosts A 12BB Stack By Over 20%. Suited King-Seven Blocks Strong King Calling Ranges And Retains Live Flush Equity When Called.',
      es: 'Linea +EV Del Solver: Ganar 2.5BB Sin Pelea Aumenta Tu Stack Mas De 20%. Kc 7c Bloquea Reyes Fuertes Y Mantiene Equidad Viva De Color Cuando Te Pagan.',
      pt: 'Linha +EV Do Solver: Puxar 2.5BB Sem Disputa Aumenta Seu Stack Em Mais De 20%. Kc 7c Bloqueia Reis Fortes E Mantem Equidade De Flush Quando Pago.',
    },
  },
];

const FORMAT_OPTIONS = ['NLH', 'PLO4', 'PLO5', 'MTT Freerolls'];

const PLAY_ONLINE_FAQS = [
  {
    question: 'How Does The 3-Hand NLH And PLO EV Spot Quiz Work?',
    answer: 'Each Hand Presents A Real Preflop Or Postflop Tournament And Cash Game Decision With Instant Solver-Backed EV Explanations.',
  },
  {
    question: 'How Do Daily Freeroll Passes Work On Smarter.Poker?',
    answer: 'Completing Step 1 Unlocks Free-Entry Daily Freeroll Schedules And Play-Credit Online Table Invites With Friends.',
  },
];

export default function StartPlayOnlinePage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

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
  const [stateCode, setStateCode] = useState('');
  const [preferredGame, setPreferredGame] = useState('NLH');
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('none');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const hydratedCodeRef = useRef('');
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  // Viral Give-To-Get Hand Review Unlock State
  const [inviteCount, setInviteCount] = useState(0);
  const [rewardUnlocked, setRewardUnlocked] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
    if (typeof router.query.state === 'string' && /^[A-Za-z]{2}$/.test(router.query.state.trim())) {
      setStateCode(router.query.state.trim().toUpperCase());
    }
    const rawRebook = typeof router.query.rebook === 'string' ? router.query.rebook.trim() : '';
    const rawCode = typeof router.query.code === 'string' ? router.query.code.trim() : '';
    const incomingCode = rawRebook || rawCode;
    if (incomingCode && /^[A-Z0-9-]{4,20}$/i.test(incomingCode)) {
      const cleanCode = incomingCode.toUpperCase();
      if (rawRebook) setRebookCode(cleanCode);
      setPlayerCode(cleanCode);
      setPassUnlocked(true);
      if (typeof window !== 'undefined') {
        try {
          const savedToken = window.localStorage.getItem(`sp_host_token_${cleanCode}`);
          if (savedToken) setCaptureToken(savedToken);
        } catch {
          /* ignore */
        }
      }
      if (hydratedCodeRef.current !== cleanCode) {
        hydratedCodeRef.current = cleanCode;
        fetch(`/api/growth/table-scan?code=${encodeURIComponent(cleanCode)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((body) => {
            if (!body || !body.ok) return;
            const savedTitle = body.table?.title || body.liveClock?.event_title || '';
            if (savedTitle) setDisplayName((prev) => prev || savedTitle);
            if (body.table?.city) setCity((prev) => prev || body.table.city);
            if (body.table?.state) {
              setStateCode((prev) => prev || String(body.table.state).trim().toUpperCase().slice(0, 2));
            }
            if (body.table?.recurrenceRule) setRecurrenceRule(body.table.recurrenceRule);
            const blinds =
              Array.isArray(body.table?.blindLevels) && body.table.blindLevels.length > 0
                ? body.table.blindLevels
                : Array.isArray(body.liveClock?.blind_structure) && body.liveClock.blind_structure.length > 0
                  ? body.liveClock.blind_structure
                  : null;
            if (blinds) setHydratedBlindLevels(blinds);
          })
          .catch(() => {});
      }
    }
  }, [
    router.isReady,
    router.query.lang,
    router.query.city,
    router.query.state,
    router.query.code,
    router.query.rebook,
  ]);

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const answeredCount = Object.keys(answers).length;
  const quizScore = EV_QUIZ_SPOTS.reduce(
    (sum, spot) => sum + (answers[spot.id] === spot.correctId ? 1 : 0),
    0
  );

  const preservedBackHref = useMemo(() => {
    const params = new URLSearchParams();
    if (router.isReady) {
      for (const k of [
        'ref',
        'ref_player',
        'ref_handle',
        'city',
        'state',
        'lang',
        'venue',
        'dealer',
        'creator',
        'utm_source',
        'utm_medium',
        'utm_campaign',
      ]) {
        const val = router.query[k];
        if (typeof val === 'string' && val.trim()) params.set(k, val.trim());
      }
    }
    if (lang === 'es' || lang === 'pt') params.set('lang', lang);
    const qs = params.toString();
    return qs ? `/start/hub?${qs}` : '/start/hub';
  }, [router.isReady, router.query, lang]);

  const selectLanguage = (nextCode) => {
    const norm = normalizeGrowthLang(nextCode);
    setLang(norm);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (norm === 'es' || norm === 'pt') nextQuery.lang = norm;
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
      const dealerReferralCode = typeof router.query.dealer === 'string' ? router.query.dealer : '';
      const creatorReferralCode = typeof router.query.creator === 'string' ? router.query.creator : '';
      const refPlayer =
        typeof router.query.ref_player === 'string' && router.query.ref_player.trim()
          ? router.query.ref_player.trim()
          : undefined;
      const refHandle =
        typeof router.query.ref_handle === 'string' && router.query.ref_handle.trim()
          ? router.query.ref_handle.trim()
          : undefined;
      const utms = resolveGrowthAttributionUtms({
        query: router.query,
        firstTouch: firstTouchMetadata(),
      });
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
          refPlayer,
          refHandle,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          city: city || undefined,
          state: stateCode || undefined,
          language: lang,
          landingPath: router.asPath || '/start/play-online',
          ...utms,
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
            tr(
              'Please Enter A Valid Email Address Or Mobile Number.',
              'Por Favor Ingresa Tu Correo O Celular.',
              'Por Favor Informe Seu Email Ou Celular.'
            )
        );
        return;
      }
      setCaptureToken(data.captureToken || '');
      setPlayerCode(data.tableCode || '');
      if (typeof window !== 'undefined' && data.captureToken && data.tableCode) {
        try {
          window.localStorage.setItem(`sp_host_token_${data.tableCode}`, data.captureToken);
        } catch {
          /* ignore */
        }
      }
      const count = Number(data.inviteCount || 0);
      setInviteCount(count);
      setRewardUnlocked(count >= 2);
      setPassUnlocked(true);
    } catch {
      setStep1Error(
        tr(
          'Network Error Unlocking Freeroll Pass.',
          'Error De Red Al Reclamar Tu Pase.',
          'Erro De Rede Ao Ativar Seu Passe.'
        )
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
      const dealerReferralCode = typeof router.query.dealer === 'string' ? router.query.dealer : '';
      const creatorReferralCode = typeof router.query.creator === 'string' ? router.query.creator : '';
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: 'online_player',
          displayName,
          city,
          state: stateCode || undefined,
          preferredGame,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            quizScore,
            answeredCount,
            answers,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(
          data.error ||
            tr('Failed To Save Player Handle.', 'No Se Pudo Guardar Tu Handle.', 'Falha Ao Salvar Seu Handle.')
        );
        return;
      }
      setStep2Saved(true);
    } catch {
      setStep2Error(
        tr('Connection Error Saving Handle.', 'Error De Conexion.', 'Erro De Conexao Ao Salvar.')
      );
    } finally {
      setStep2Loading(false);
    }
  };

  const handleResetRecurringRoster = async () => {
    if (!playerCode) return;
    setResetRosterLoading(true);
    setResetRosterMsg('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_recurring_roster',
          tableCode: playerCode,
          captureToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setResetRosterMsg(data.error || 'Could Not Reset Seat List On This Device.');
        return;
      }
      setResetRosterMsg('Seat List Reset For Next Game Night!');
    } catch {
      setResetRosterMsg('Network Error Resetting Seat List.');
    } finally {
      setResetRosterLoading(false);
    }
  };

  const handleInviteBuddy = async (viaSms = false) => {
    const shareLink = `https://smarter.poker/start/play-online?ref=lf_buddy_${encodeURIComponent(playerCode || 'ev')}`;
    const shareText = tr(
      `I Scored ${quizScore}/3 On The Smarter.Poker 3-Hand EV Quiz! Test Your Spot Decisions And Claim A Free-Entry Daily Freeroll Pass: ${shareLink}`,
      `Hice ${quizScore}/3 En El Quiz EV De Smarter.Poker! Prueba Tus 3 Manos Y Desbloquea Freerolls Diarios Aqui: ${shareLink}`,
      `Fiz ${quizScore}/3 No Quiz EV Do Smarter.Poker! Teste Suas 3 Maos E Desbloqueie Freerolls Diarios Aqui: ${shareLink}`
    );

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

  const pageTitle = tr(
    '3-Hand EV Spot Quiz And Freerolls | Smarter.Poker',
    'Quiz EV De 3 Manos Y Freerolls | Smarter.Poker',
    'Quiz EV De 3 Maos E Freerolls | Smarter.Poker'
  );
  const pageDesc = tr(
    'Test Your EV Decisions Across 3 Realistic NLH And PLO Spots, Claim A Free-Entry Daily Freeroll Schedule Pass, And Open Online Practice Tables.',
    'Pon A Prueba Tus Decisiones EV En 3 Manos Reales De NLH Y PLO, Reclama Tu Pase A Freerolls Diarios Sin Costo De Entrada Y Practica Online.',
    'Teste Suas Decisoes De EV Em 3 Maos Reais De NLH E PLO, Ative Seu Passe Para Freerolls Diarios Sem Custo De Entrada E Pratique Online.'
  );

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker 3-Hand NLH & PLO EV Spot Quiz',
        description: pageDesc,
        canonicalPath: '/start/play-online',
        faqs: PLAY_ONLINE_FAQS,
      }),
    [pageDesc]
  );

  const clubArenaHref = '/hub/club-arena';

  return (
    <>
      <GrowthConversionBridge />
      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top right, rgba(0, 212, 255, 0.14), transparent 44%), radial-gradient(circle at bottom left, rgba(56, 189, 248, 0.12), transparent 44%), #070b14',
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
            {isClubArenaHref(preservedBackHref) ? (
              <a
                href={preservedBackHref}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '48px',
                  color: '#5cc8fb',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '15px',
                }}
              >
                {tr('<- All Poker Event Tools', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}
              </a>
            ) : (
              <Link
                href={preservedBackHref}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '48px',
                  color: '#5cc8fb',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '15px',
                }}
              >
                <span>
                  {tr('<- All Poker Event Tools', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}
                </span>
              </Link>
            )}

            <div
              role="group"
              aria-label="Select Language"
              style={{
                display: 'inline-flex',
                borderRadius: '12px',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#111827',
                padding: '3px',
                gap: '4px',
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
                      minHeight: '38px',
                      padding: '0 11px',
                      borderRadius: '9px',
                      border: 'none',
                      background: active ? '#00d4ff' : 'transparent',
                      color: active ? '#070b14' : '#cbd5e1',
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </header>

          <section style={{ padding: '26px 0 20px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.38)',
                  color: '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                }}
              >
                {tr(
                  'No-Cost 3-Hand EV Spot Quiz + Daily Freerolls',
                  'Quiz EV De 3 Manos + Freerolls Sin Costo',
                  'Quiz EV De 3 Maos + Freerolls Sem Custo'
                )}
              </span>

              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.15)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: '#5cc8fb',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {tr(
                  `Live EV Score: ${quizScore} / 3 (${answeredCount}/3 Answered)`,
                  `Puntuacion EV: ${quizScore} / 3 (${answeredCount}/3 Respondidas)`,
                  `Pontuacao EV: ${quizScore} / 3 (${answeredCount}/3 Respondidas)`
                )}
              </span>
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {tr(
                'Take The 3-Hand NLH And PLO EV Spot Quiz And Unlock Daily Freerolls',
                'Supera El Reto EV De 3 Manos (NLH Y PLO) Y Reclama Tu Pase',
                'Resolva O Desafio EV De 3 Maos (NLH E PLO) E Ative Seu Passe'
              )}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '760px' }}>
              {tr(
                'Make Your Decision On 3 Real Solver-Backed Spots For Instant EV Feedback, Then Claim Your Free-Entry Daily Freeroll Pass And Hand Review Bonus.',
                'Resuelve Estas 3 Situaciones Reales De Solver Con Feedback Instantaneo Y Desbloquea Tu Pase A Freerolls Diarios Sin Costo De Entrada.',
                'Decida Em 3 Situacoes Reais De Solver Com Feedback Instantaneo E Desbloqueie Seu Passe Para Freerolls Diarios Sem Custo De Entrada.'
              )}
            </p>
          </section>

          {/* 3-HAND INTERACTIVE EV SPOT QUIZ */}
          <section style={{ display: 'grid', gap: '16px', marginBottom: '26px' }}>
            {EV_QUIZ_SPOTS.map((spot, idx) => {
              const selected = answers[spot.id] || null;
              const isCorrect = selected === spot.correctId;

              return (
                <div
                  key={spot.id}
                  style={{
                    background: '#111827',
                    border: selected
                      ? isCorrect
                        ? '1px solid rgba(91, 157, 255, 0.55)'
                        : '1px solid rgba(0, 212, 255, 0.55)'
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
                          background: 'rgba(56, 189, 248, 0.16)',
                          color: '#5cc8fb',
                          fontSize: '12px',
                          fontWeight: 800,
                        }}
                      >
                        {`${tr('HAND', 'MANO', 'MAO')} ${idx + 1} OF 3 · ${spot.formatBadge}`}
                      </span>
                      <span style={{ fontSize: '13px', color: '#94a3b8', fontWeight: 700 }}>
                        {spot.potInfo[lang] || spot.potInfo.en}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', fontSize: '13.5px', fontWeight: 800 }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#070b14',
                          border: '1px solid rgba(0, 212, 255, 0.3)',
                          color: '#38bdf8',
                        }}
                      >
                        {`Hero: ${spot.heroCards}`}
                      </span>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#070b14',
                          border: '1px solid rgba(255, 255, 255, 0.14)',
                          color: '#e2e8f0',
                        }}
                      >
                        {`Board: ${spot.board}`}
                      </span>
                    </div>
                  </div>

                  <p style={{ margin: '0 0 14px', fontSize: '15.5px', lineHeight: 1.5, color: '#ffffff', fontWeight: 700 }}>
                    {spot.prompt[lang] || spot.prompt.en}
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
                              ? '2px solid #5b9dff'
                              : chosen
                                ? '2px solid #00d4ff'
                                : '1px solid rgba(255, 255, 255, 0.16)',
                            background: showRight
                              ? 'rgba(91, 157, 255, 0.18)'
                              : chosen
                                ? 'rgba(0, 212, 255, 0.15)'
                                : '#070b14',
                            color: '#f8fafc',
                            fontWeight: 800,
                            fontSize: '14px',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          {opt.label[lang] || opt.label.en}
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
                        background: isCorrect ? 'rgba(91, 157, 255, 0.12)' : 'rgba(0, 212, 255, 0.12)',
                        border: isCorrect
                          ? '1px solid rgba(91, 157, 255, 0.35)'
                          : '1px solid rgba(0, 212, 255, 0.35)',
                        fontSize: '13.5px',
                        lineHeight: 1.5,
                        color: '#e2e8f0',
                      }}
                    >
                      <strong style={{ color: isCorrect ? '#f4f8ff' : '#38bdf8', marginRight: '6px' }}>
                        {isCorrect
                          ? tr('Optimal +EV Decision!', 'Decision +EV Correcta!', 'Decisao +EV Correta!')
                          : tr('Solver EV Adjustment:', 'Ajuste De Solver:', 'Ajuste Do Solver:')}
                      </strong>
                      <span>{spot.feedback[lang] || spot.feedback.en}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* 2-STEP PROGRESSIVE CAPTURE & GIVE-TO-GET BONUS */}
          <section
            style={{
              background: '#111827',
              border: '2px solid rgba(56, 189, 248, 0.45)',
              borderRadius: '20px',
              padding: '26px 22px',
              boxShadow: '0 24px 55px rgba(0, 0, 0, 0.5)',
            }}
          >
            {!passUnlocked ? (
              <form onSubmit={handleStep1Submit} style={{ maxWidth: '640px', margin: '0 auto' }}>
                <input
                  type="text"
                  name="website_url"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  style={{ position: 'absolute', left: -9999, opacity: 0, height: 0, width: 0 }}
                />

                <div
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: 'rgba(56, 189, 248, 0.16)',
                    color: '#5cc8fb',
                    fontSize: '12px',
                    fontWeight: 800,
                    marginBottom: '10px',
                  }}
                >
                  {tr(
                    `YOUR EV SCORE: ${quizScore}/3 · STEP 1 OF 2`,
                    `RESULTADO QUIZ: ${quizScore}/3 · PASO 1 DE 2`,
                    `RESULTADO QUIZ: ${quizScore}/3 · PASSO 1 DE 2`
                  )}
                </div>

                <h2 style={{ margin: '0 0 8px', fontSize: '24px', fontWeight: 900 }}>
                  {tr(
                    'Unlock Your Daily Freeroll Pass And Online Handle',
                    'Desbloquea Tu Pase A Freerolls Diarios Y Mesas Online',
                    'Desbloqueie Seu Passe De Freerolls Diarios E Mesas Online'
                  )}
                </h2>

                <p style={{ margin: '0 0 18px', fontSize: '14.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {tr(
                    'Enter Your Email Or Mobile Number To Claim Your Free-Entry Daily Freeroll Schedule And Play-Credit Online Tables With Friends.',
                    'Ingresa Tu Correo O Celular Para Recibir Horarios De Freerolls Sin Costo De Entrada Y Mesas Online Con Amigos.',
                    'Informe Seu Email Ou Celular Para Receber Horarios De Freerolls Sem Custo De Entrada E Mesas Online Com Amigos.'
                  )}
                </p>

                <GrowthFastUnlockBar
                  vertical="online_players"
                  roleType="online_player"
                  lang={lang}
                  buildExtraPayload={() => ({
                    city: city || undefined,
                    state: stateCode || undefined,
                    ref: typeof router.query.ref === 'string' ? router.query.ref : undefined,
                    dealerReferralCode: typeof router.query.dealer === 'string' ? router.query.dealer : '',
                    creatorReferralCode: typeof router.query.creator === 'string' ? router.query.creator : undefined,
                    landingPath: router.asPath || '/start/play-online',
                    ...resolveGrowthAttributionUtms({
                      query: router.query,
                      firstTouch: firstTouchMetadata(),
                    }),
                    toolConfig: {
                      quizScore,
                      answeredCount,
                      answers,
                    },
                  })}
                  onGeoDetected={({ city: gCity, state: gState }) => {
                    if (gCity) setCity((prev) => prev || gCity);
                    if (gState) setStateCode((prev) => prev || gState);
                  }}
                  onFastUnlocked={(data, seed) => {
                    setCaptureToken(data.captureToken || '');
                    setPlayerCode(data.tableCode || '');
                    if (typeof window !== 'undefined' && data.captureToken && data.tableCode) {
                      try {
                        window.localStorage.setItem(`sp_host_token_${data.tableCode}`, data.captureToken);
                      } catch {
                        /* ignore */
                      }
                    }
                    if (seed.email && !email) setEmail(seed.email);
                    if (seed.displayName && !displayName) setDisplayName(seed.displayName);
                    const count = Number(data.inviteCount || 0);
                    setInviteCount(count);
                    setRewardUnlocked(count >= 2);
                    setPassUnlocked(true);
                  }}
                />

                {step1Error && (
                  <div
                    role="alert"
                    style={{
                      background: 'rgba(239, 68, 68, 0.14)',
                      border: '1px solid #ef4444',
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
                          border: '1px solid #5cc8fb',
                          background: 'rgba(56, 189, 248, 0.2)',
                          color: '#5cc8fb',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {tr(
                          `Did You Mean ${emailSuggestion}? Tap To Fix`,
                          `Usar ${emailSuggestion}`,
                          `Usar ${emailSuggestion}`
                        )}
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
                        {tr('Player Email Address', 'Correo Electronico', 'Email Do Jogador')}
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
                        {tr(
                          'Or Mobile Number (Freeroll Alerts)',
                          'O Celular (Para Alertas De Freeroll)',
                          'Ou Celular (Alertas De Freeroll)'
                        )}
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
                      style={{ width: '20px', height: '20px', accentColor: '#38bdf8', flexShrink: 0 }}
                    />
                    <span>
                      {tr(
                        'Send Me SMS Tournament And Freeroll Alerts (Reply STOP To Opt Out)',
                        'Enviame Alertas Por SMS De Torneos Y Freerolls (Responde STOP Para Cancelar)',
                        'Envie Alertas Por SMS De Torneios E Freerolls (Responda STOP Para Sair)'
                      )}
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
                      background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '16px',
                      cursor: step1Loading ? 'wait' : 'pointer',
                    }}
                  >
                    {step1Loading
                      ? tr('Unlocking Freeroll Pass...', 'Activando Pase...', 'Ativando Passe...')
                      : tr(
                          'Claim Daily Freeroll Pass Now',
                          'Reclamar Pase A Freerolls Diarios',
                          'Ativar Passe De Freerolls Diarios'
                        )}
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
                {/* UNLOCKED FREEROLL PASS + GIVE-TO-GET REWARD */}
                <div>
                  <div
                    style={{
                      display: 'inline-block',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      background: 'rgba(56, 189, 248, 0.2)',
                      color: '#5cc8fb',
                      fontSize: '12px',
                      fontWeight: 800,
                      marginBottom: '8px',
                    }}
                  >
                    {`${tr('FREEROLL PASS ACTIVE', 'PASE ACTIVO', 'PASSE ATIVO')}: ${playerCode}`}
                  </div>

                  <h2 style={{ margin: '0 0 10px', fontSize: '22px', fontWeight: 900 }}>
                    {tr(
                      'Your Daily Freeroll Schedule And Online Table Access Are Ready!',
                      'Tu Pase A Freerolls Diarios Y Mesas Online Esta Listo!',
                      'Seu Passe Para Freerolls Diarios E Mesas Online Esta Pronto!'
                    )}
                  </h2>

                  {hydratedBlindLevels && hydratedBlindLevels.length > 0 && (
                    <div
                      style={{
                        marginBottom: '12px',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: '#081121',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: '#38bdf8',
                      }}
                    >
                      {`Saved Schedule Loaded (${hydratedBlindLevels.length} Blind Levels)`}
                    </div>
                  )}

                  {(Boolean(rebookCode) || (recurrenceRule !== 'none' && Boolean(captureToken))) && (
                    <div style={{ marginBottom: '14px', display: 'grid', gap: '6px' }}>
                      <button
                        type="button"
                        disabled={resetRosterLoading}
                        onClick={handleResetRecurringRoster}
                        style={{
                          width: '100%',
                          minHeight: '46px',
                          borderRadius: '12px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#1d4ed8',
                          color: '#f8fafc',
                          fontWeight: 900,
                          fontSize: '14px',
                          cursor: resetRosterLoading ? 'wait' : 'pointer',
                        }}
                      >
                        {resetRosterLoading ? 'Resetting Seat List...' : 'Reset Seat List For Next Game Night'}
                      </button>
                      {resetRosterMsg && (
                        <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                          {resetRosterMsg}
                        </div>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: '10px', marginBottom: '18px' }}>
                    <Link
                      href="/freerolls"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        borderRadius: '12px',
                        background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                        color: '#070b14',
                        textDecoration: 'none',
                        fontWeight: 900,
                        fontSize: '15px',
                      }}
                    >
                      {tr(
                        'Browse Daily Freeroll Schedule',
                        'Ver Calendario De Freerolls',
                        'Ver Grade De Freerolls Diarios'
                      )}
                    </Link>

                    <a
                      href={clubArenaHref}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(0, 212, 255, 0.45)',
                        background: 'rgba(0, 212, 255, 0.14)',
                        color: '#38bdf8',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '15px',
                      }}
                    >
                      {tr(
                        'Launch Club Arena Online Tables',
                        'Abrir Mesas Online En Club Arena',
                        'Abrir Mesas Online No Club Arena'
                      )}
                    </a>
                  </div>

                  {/* GIVE-TO-GET VIRAL REWARD BOX */}
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(0, 212, 255, 0.38)',
                      borderRadius: '16px',
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8', marginBottom: '6px' }}>
                      {tr(
                        `GIVE-TO-GET BONUS (${Math.min(2, inviteCount)}/2 BUDDIES INVITED)`,
                        `BONO DE MANOS (${Math.min(2, inviteCount)}/2 AMIGOS INVITADOS)`,
                        `BONUS DE MAOS (${Math.min(2, inviteCount)}/2 AMIGOS CONVIDADOS)`
                      )}
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', marginBottom: '10px' }}>
                      {tr(
                        'Invite 2 Poker Buddies To Unlock Bonus AI Hand Replay Reviews',
                        'Invita A 2 Amigos De Poker Para Desbloquear Revisiones De Manos',
                        'Convide 2 Amigos De Poker Para Desbloquear Revisoes De Maos'
                      )}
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
                          background: '#00d4ff',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '14px',
                          cursor: 'pointer',
                        }}
                      >
                        {shareCopied
                          ? tr('Quiz Challenge Copied!', 'Reto Copiado!', 'Desafio Copiado!')
                          : tr('Copy Buddy Challenge Link', 'Copiar Reto Para Amigos', 'Copiar Link Do Desafio')}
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
                        {tr('Send Via SMS', 'Enviar Por SMS', 'Enviar Por SMS')}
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
                            background: 'rgba(56, 189, 248, 0.2)',
                            border: '1px solid #38bdf8',
                            color: '#5cc8fb',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14px',
                          }}
                        >
                          {tr(
                            'Unlocked! Open AI Hand Reviewer',
                            'Desbloqueado! Abrir Revisor De Manos',
                            'Desbloqueado! Abrir Revisor De Maos'
                          )}
                        </Link>
                      </div>
                    )}
                  </div>
                </div>

                {/* STEP 2 HANDLE & FORMAT ENRICHMENT */}
                <form onSubmit={handleStep2Submit}>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb', marginBottom: '6px' }}>
                    {tr(
                      'STEP 2 OF 2 · RESERVE PLAYER PROFILE',
                      'PASO 2 DE 2 · PERSONALIZA TU PERFIL',
                      'PASSO 2 DE 2 · PERSONALIZE SEU PERFIL'
                    )}
                  </div>
                  <h3 style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 800 }}>
                    {tr(
                      'Set Your Preferred Poker Handle And Format',
                      'Configura Tu Handle Y Juego Favorito',
                      'Defina Seu Handle E Formato Favorito'
                    )}
                  </h3>

                  {step2Error && (
                    <div
                      role="alert"
                      style={{
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid #ef4444',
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
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        color: '#5cc8fb',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        marginBottom: '10px',
                      }}
                    >
                      {tr('Player Preferences Saved!', 'Perfil De Jugador Guardado!', 'Preferencias Do Jogador Salvas!')}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: '12px' }}>
                    <div>
                      <label
                        htmlFor="op-handle"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                      >
                        {tr('Preferred Online Poker Handle', 'Handle O Apodo De Poker', 'Handle Ou Apelido De Poker')}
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
                        {tr(
                          'City (For Local Room Freeroll Alerts)',
                          'Tu Ciudad (Para Alertas Locales)',
                          'Sua Cidade (Para Alertas Locais)'
                        )}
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
                        {tr('Favorite Game Format', 'Formato Favorito', 'Formato Favorito')}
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
                        background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '15px',
                        cursor: step2Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step2Loading
                        ? tr('Saving Preferences...', 'Guardando...', 'Salvando...')
                        : tr(
                            'Save Handle And Freeroll Preferences',
                            'Guardar Preferencias De Juego',
                            'Salvar Preferencias De Jogo'
                          )}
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
