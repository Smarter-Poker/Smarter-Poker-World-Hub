import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
  buildClubArenaRescueUrl,
  buildGroupChatInviteLinks,
  calculateHomeGamePlan,
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const BLIND_SPEED_OPTIONS = [
  { key: 'turbo', hours: 1.5, label: 'Turbo Stream Sprint (1.5h)' },
  { key: 'standard', hours: 2.5, label: 'Sub-Game Prime Night (2.5h)' },
  { key: 'deep', hours: 3.5, label: 'Creator Championship Deep (3.5h)' },
];

const BOT_COMMANDS = [
  {
    id: 'poker',
    cmdLabel: '!poker',
    chatInput: '!poker',
    botReply:
      'Smarter.Poker Stream Suite: Free GTO Calculators, Viewer Freerolls & Live Sub-Game Tables -> https://smarter.poker/start/creator',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=help)',
    streamElements: '${customapi.https://smarter.poker/api/stream/cmd?cmd=help}',
  },
  {
    id: 'odds',
    cmdLabel: '!odds',
    chatInput: '!odds AsKs vs QhQd',
    botReply:
      'AsKs (46.1% Equity) Vs QhQd (53.5% Equity, 0.4% Tie) Preflop All-In | Run Live Board -> https://smarter.poker/tools/poker-odds-calculator',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=odds&q=$(querystring))',
    streamElements: '${customapi.https://smarter.poker/api/stream/cmd?cmd=odds&q=${queryencode}}',
  },
  {
    id: 'hand',
    cmdLabel: '!hand',
    chatInput: '!hand 12bb BTN',
    botReply:
      '12BB Button Nash Push Range: 22+, A2s+, A7o+, K8s+, KTo+, Q9s+, J9s+, T8s+, 98s | Chart -> https://smarter.poker/tools/push-fold-calculator',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=pushfold&q=$(querystring))',
    streamElements: '${customapi.https://smarter.poker/api/stream/cmd?cmd=pushfold&q=${queryencode}}',
  },
  {
    id: 'join',
    cmdLabel: '!join',
    chatInput: '!join',
    botReply:
      'Join Tonight Viewer Poker Table & Pocket Blind Clock In 1 Tap -> https://smarter.poker/table-scan/CR-LIVE01',
    nightbot: 'Join Our Live Viewer Table & Pocket Clock: https://smarter.poker/table-scan/CR-LIVE01',
    streamElements: 'Join Our Live Viewer Table & Pocket Clock: https://smarter.poker/table-scan/CR-LIVE01',
  },
];

export default function CreatorStartClient() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  // Viewer Home-Game / Sub-Game Night Calculator State
  const [concurrentViewers, setConcurrentViewers] = useState(240);
  const [privateTables, setPrivateTables] = useState(4);
  const [seatsPerTable, setSeatsPerTable] = useState(9);
  const [blindSpeed, setBlindSpeed] = useState('standard');
  const [gameFormat, setGameFormat] = useState('NLH');
  const [activeBotCmdId, setActiveBotCmdId] = useState('odds');
  const [copiedBotKey, setCopiedBotKey] = useState('');

  // 2-Step Capture State
  const [channelHandle, setChannelHandle] = useState('');
  const [platformName, setPlatformName] = useState('Twitch / YouTube');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  const [captureToken, setCaptureToken] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [creatorReferralCode, setCreatorReferralCode] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [isPublicLeague, setIsPublicLeague] = useState(false);
  const [circuitCode, setCircuitCode] = useState('');
  const [qualifyingSpots, setQualifyingSpots] = useState(9);
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('none');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [partnerCode, setPartnerCode] = useState('');
  const [cobrandVendorName, setCobrandVendorName] = useState('');
  const [previewBannerLabel, setPreviewBannerLabel] = useState('');
  const [clonedBannerActive, setClonedBannerActive] = useState(false);
  const hydratedCodeRef = useRef('');
  const clonedKeyRef = useRef('');

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qTitle = typeof router.query.title === 'string' ? router.query.title.trim() : '';
    if (qTitle || qOrg) {
      setChannelHandle((prev) => prev || qOrg || qTitle);
      setPreviewBannerLabel(qTitle || qOrg);
    }
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qPartner) setPartnerCode(qPartner);
    if (qCobrand) setCobrandVendorName((prev) => prev || qCobrand);
    const qTables = Number(router.query.tables);
    const qPlayers = Number(router.query.players);
    if (Number.isFinite(qTables) && qTables >= 1) {
      setPrivateTables(Math.max(1, Math.min(40, Math.round(qTables))));
    } else if (Number.isFinite(qPlayers) && qPlayers >= 6) {
      const perTable = seatsPerTable === 6 ? 6 : 9;
      setPrivateTables(Math.max(1, Math.min(40, Math.ceil(qPlayers / perTable))));
    }
    if (typeof router.query.format === 'string' && router.query.format.trim()) {
      setGameFormat(router.query.format.trim().toUpperCase().includes('PLO') ? 'PLO' : 'NLH');
    }
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
    if (typeof router.query.state === 'string' && /^[A-Za-z]{2}$/.test(router.query.state.trim())) {
      setStateCode(router.query.state.trim().toUpperCase());
    }
    const qClone = typeof router.query.clone === 'string' ? router.query.clone.trim().toUpperCase() : '';
    const qCt = typeof router.query.ct === 'string' ? router.query.ct.trim() : '';
    if (qClone && qCt && clonedKeyRef.current !== `${qClone}:${qCt}`) {
      clonedKeyRef.current = `${qClone}:${qCt}`;
      fetch(`/api/growth/capture?clone=${encodeURIComponent(qClone)}&ct=${encodeURIComponent(qCt)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => {
          if (!body || body.ok === false) return;
          const src = body.clone || body.lead || body.event || body;
          const tc = src.tool_config || src.toolConfig || {};
          if (src.organization_name || src.display_name) {
            setChannelHandle(String(src.organization_name || src.display_name));
          }
          if (src.city) setCity(String(src.city));
          if (src.state) setStateCode(String(src.state).trim().toUpperCase().slice(0, 2));
          if (Number(tc.privateTables ?? src.table_count) >= 1) {
            setPrivateTables(Math.max(1, Math.min(40, Number(tc.privateTables ?? src.table_count))));
          }
          if (src.cobrand_vendor_name || tc.cobrandVendorName) {
            setCobrandVendorName(String(src.cobrand_vendor_name || tc.cobrandVendorName));
          }
          setClonedBannerActive(true);
        })
        .catch(() => {});
    }
    const rawRebook = typeof router.query.rebook === 'string' ? router.query.rebook.trim() : '';
    const rawCode = typeof router.query.code === 'string' ? router.query.code.trim() : '';
    const incomingCode = rawRebook || rawCode;
    if (incomingCode && /^[A-Z0-9-]{4,20}$/i.test(incomingCode)) {
      const cleanCode = incomingCode.toUpperCase();
      if (rawRebook) setRebookCode(cleanCode);
      setTableCode(cleanCode);
      setUnlocked(true);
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
            if (savedTitle) setChannelHandle(savedTitle);
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 6) {
              const perTable = seatsPerTable === 6 ? 6 : 9;
              setPrivateTables(Math.max(1, Math.min(40, Math.ceil(savedSeats / perTable))));
            }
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
    router.query.org,
    router.query.title,
    router.query.tables,
    router.query.players,
    router.query.format,
    router.query.partner,
    router.query.cobrand,
    router.query.clone,
    router.query.ct,
    seatsPerTable,
  ]);

  const selectedSpeedObj =
    BLIND_SPEED_OPTIONS.find((opt) => opt.key === blindSpeed) || BLIND_SPEED_OPTIONS[1];

  const viewerCalc = useMemo(() => {
    const safeViewers = Math.max(15, Math.min(25000, Number(concurrentViewers) || 240));
    const safeTables = Math.max(1, Math.min(40, Number(privateTables) || 4));
    const safeSeats = seatsPerTable === 6 ? 6 : 9;
    const maxSeatedPlayers = safeTables * safeSeats;
    const projectedOptIns = Math.max(safeSeats, Math.round(safeViewers * 0.14));
    const overflowWaitlist = Math.max(0, projectedOptIns - maxSeatedPlayers);
    const plan = calculateHomeGamePlan({
      players: Math.min(180, maxSeatedPlayers),
      buyIn: 25,
      durationHours: selectedSpeedObj.hours,
      smallestChip: 25,
      rebuysExpected: Math.round(maxSeatedPlayers * 0.25),
    });
    return {
      safeViewers,
      safeTables,
      safeSeats,
      maxSeatedPlayers,
      projectedOptIns,
      overflowWaitlist,
      levelMinutes: plan.levelMinutes,
      startingStack: plan.startingStack,
      blindLevels: plan.blindLevels,
    };
  }, [concurrentViewers, privateTables, seatsPerTable, selectedSpeedObj.hours]);

  const activeBlindLevels =
    hydratedBlindLevels && hydratedBlindLevels.length > 0
      ? hydratedBlindLevels
      : viewerCalc.blindLevels;

  const activeCode = useMemo(() => {
    if (tableCode && /^[A-Z0-9-]{4,20}$/i.test(tableCode)) return tableCode.toUpperCase();
    return 'CR-STREAM';
  }, [tableCode]);

  const resolvedCreatorCode = useMemo(() => {
    if (creatorReferralCode) return creatorReferralCode;
    const suffix = activeCode.replace(/^[A-Z]+-/, '') || 'STREAM';
    return `CREATOR-${suffix}`;
  }, [creatorReferralCode, activeCode]);

  const creatorReferralUrl = `https://smarter.poker/start/hub?utm_source=creator&utm_medium=stream&utm_campaign=${encodeURIComponent(
    resolvedCreatorCode
  )}&dealer=${encodeURIComponent(resolvedCreatorCode)}&creator=${encodeURIComponent(resolvedCreatorCode)}`;

  const clubArenaBridgeUrl = useMemo(
    () =>
      buildClubArenaRescueUrl({
        tableCode: activeCode,
        gameFormat: gameFormat.toLowerCase().includes('plo') ? 'plo' : 'nlh',
        playersConfirmed: viewerCalc.maxSeatedPlayers,
        fillWithAiHorses: false,
      }),
    [activeCode, gameFormat, viewerCalc.maxSeatedPlayers]
  );

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=qr_tent`,
        {
          margin: 3,
          pixelSize: 156,
          darkColor: '#060d1a',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [activeCode]);

  const inviteLinks = useMemo(
    () =>
      buildGroupChatInviteLinks({
        tableCode: activeCode,
        title: channelHandle.trim()
          ? `${channelHandle.trim()} Viewer Poker Night`
          : 'Creator Viewer Sub-Game Night',
        seatsTaken: 1,
        maxSeats: viewerCalc.maxSeatedPlayers,
      }),
    [activeCode, channelHandle, viewerCalc.maxSeatedPlayers]
  );

  const activeBotCmd =
    BOT_COMMANDS.find((c) => c.id === activeBotCmdId) || BOT_COMMANDS[1];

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

  const applyUnlockResponse = (data, profileSeed = {}) => {
    const nextToken = data.captureToken || '';
    const exactCode = String(data.tableCode || 'CR-LIVE01').trim().toUpperCase();
    const nextCreatorRef =
      data.creatorCode ||
      data.referralCode ||
      `CREATOR-${exactCode.replace(/^[A-Z]+-/, '')}`;

    setCaptureToken(nextToken);
    setTableCode(exactCode);
    setCreatorReferralCode(nextCreatorRef);
    if (profileSeed.email && !email) setEmail(profileSeed.email);
    if (profileSeed.displayName && !displayName) setDisplayName(profileSeed.displayName);
    setUnlocked(true);
    if (typeof window !== 'undefined' && nextToken) {
      try {
        window.localStorage.setItem(`sp_host_token_${exactCode}`, nextToken);
      } catch {
        /* ignore */
      }
    }
  };

  const buildCapturePayload = () => {
    const ref =
      (typeof router.query.ref === 'string' && router.query.ref) ||
      partnerCode ||
      undefined;
    const dealerReferralCode =
      (typeof router.query.dealer === 'string' && router.query.dealer) ||
      (partnerCode.startsWith('DEALER-') ? partnerCode : '');
    const inboundCreatorCode =
      (typeof router.query.creator === 'string' && router.query.creator) ||
      (partnerCode.startsWith('CREATOR-') ? partnerCode : '');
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
    return {
      step: 1,
      vertical: 'creators',
      roleType: 'creator_partner',
      organizationName: channelHandle.trim() || undefined,
      cobrandVendorName: cobrandVendorName.trim() || undefined,
      partnerCode: partnerCode || undefined,
      email,
      phone,
      smsOptIn,
      onlineOptIn: true,
      ref,
      refPlayer,
      refHandle,
      dealerReferralCode,
      creatorReferralCode: inboundCreatorCode || undefined,
      honeypot,
      website_url: honeypot,
      elapsedMs: Date.now() - mountedAtRef.current,
      city: city || undefined,
      state: stateCode || undefined,
      maxSeats: viewerCalc.maxSeatedPlayers,
      preferredGame: gameFormat,
      language: lang,
      landingPath: router.asPath || '/start/creator',
      ...utms,
      toolConfig: {
        platformName,
        concurrentViewers: viewerCalc.safeViewers,
        privateTables: viewerCalc.safeTables,
        seatsPerTable: viewerCalc.safeSeats,
        blindSpeed,
        durationHours: selectedSpeedObj.hours,
        blindLevels: activeBlindLevels,
      },
    };
  };

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    setStep1Loading(true);
    setStep1Error('');
    setEmailSuggestion('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildCapturePayload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            tr(
              'Please Enter A Valid Creator Email Or Mobile Number.',
              'Ingresa Un Correo O Celular Valido De Creador.',
              'Informe Um Email Ou Celular Valido De Criador.'
            )
        );
        return;
      }
      applyUnlockResponse(data);
    } catch {
      setStep1Error(
        tr(
          'Network Error Unlocking Creator Partner Kit.',
          'Error De Red Al Activar Kit De Creador.',
          'Erro De Rede Ao Ativar Kit De Criador.'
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
      const inboundCreatorCode = typeof router.query.creator === 'string' ? router.query.creator : '';
      const cleanCircuit = circuitCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
      const normalizedCircuit = cleanCircuit
        ? cleanCircuit.startsWith('CIRCUIT-')
          ? cleanCircuit
          : `CIRCUIT-${cleanCircuit}`
        : '';
      const safeCutline = [9, 18, 27].includes(Number(qualifyingSpots)) ? Number(qualifyingSpots) : 9;
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: 'creator_partner',
          displayName,
          organizationName: channelHandle.trim() || 'Poker Stream Partner',
          city,
          state: stateCode,
          isPublicLeague,
          circuitCode: normalizedCircuit || undefined,
          leagueCity: city || undefined,
          leagueState: stateCode || undefined,
          qualifyingSpots: safeCutline,
          tableCount: viewerCalc.safeTables,
          expectedPlayers: viewerCalc.maxSeatedPlayers,
          preferredGame: gameFormat,
          dealerReferralCode,
          creatorReferralCode: inboundCreatorCode || resolvedCreatorCode,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            platformName,
            creatorReferralCode: resolvedCreatorCode,
            concurrentViewers: viewerCalc.safeViewers,
            blindLevels: activeBlindLevels,
            isPublicLeague,
            circuitCode: normalizedCircuit || null,
            leagueCity: city || null,
            leagueState: stateCode || null,
            qualifyingSpots: safeCutline,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(
          data.error ||
            tr(
              'Could Not Save Creator Channel Profile.',
              'No Se Pudo Guardar El Perfil Del Canal.',
              'Nao Foi Possivel Salvar O Perfil Do Canal.'
            )
        );
        return;
      }
      if (activeCode) {
        fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            captureToken,
            tableCode: activeCode,
            eventTitle: channelHandle.trim()
              ? `${channelHandle.trim()} Viewer Poker League`
              : 'Creator Viewer Poker League',
            isPublicLeague,
            circuitCode: normalizedCircuit || null,
            leagueCity: city || null,
            leagueState: stateCode || null,
            qualifyingSpots: safeCutline,
          }),
        }).catch(() => {});
      }
      setStep2Saved(true);
    } catch {
      setStep2Error(
        tr(
          'Connection Error Saving Creator Profile.',
          'Error De Conexion Al Guardar Perfil.',
          'Erro De Conexao Ao Salvar Perfil.'
        )
      );
    } finally {
      setStep2Loading(false);
    }
  };

  const handleResetRecurringRoster = async () => {
    if (!activeCode) return;
    setResetRosterLoading(true);
    setResetRosterMsg('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_recurring_roster',
          tableCode: activeCode,
          captureToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setResetRosterMsg(data.error || 'Host Token Required On This Device To Reset Seat List.');
        return;
      }
      setResetRosterMsg('Seat List Reset For Next Game Night!');
    } catch {
      setResetRosterMsg('Network Error Resetting Seat List.');
    } finally {
      setResetRosterLoading(false);
    }
  };

  const copySnippet = async (key, value) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        setCopiedBotKey(key);
        window.setTimeout(() => setCopiedBotKey(''), 2400);
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <GrowthConversionBridge />
      <div
      style={{
        minHeight: '100vh',
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '20px 16px 40px',
      }}
    >
      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            paddingBottom: '18px',
            borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
          }}
        >
          <Link
            href={preservedBackHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '46px',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '15px',
            }}
          >
            {tr('<- All 8 Poker Organizer Suites', '<- Todas Las Herramientas', '<- Todas As Suites')}
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <Link
              href="/leagues"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '42px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                background: 'rgba(56, 189, 248, 0.12)',
                color: '#38bdf8',
                textDecoration: 'none',
                fontSize: '13px',
                fontWeight: 800,
              }}
            >
              Public Leagues Directory
            </Link>

            <div
              role="group"
              aria-label="Select Language"
            style={{
              display: 'inline-flex',
              borderRadius: '12px',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              background: '#081121',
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
                    padding: '0 12px',
                    borderRadius: '9px',
                    border: 'none',
                    background: active ? '#1d4ed8' : 'transparent',
                    color: active ? '#f8fafc' : '#cbd5e1',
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
          </div>
        </header>

        <section style={{ padding: '26px 0 18px' }}>
          {clonedBannerActive ? (
            <div
              role="status"
              data-testid="pre-anniversary-clone-banner"
              style={{
                marginBottom: '14px',
                padding: '14px 18px',
                borderRadius: '14px',
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1.5px solid #38bdf8',
                color: '#f8fafc',
                fontSize: '14.5px',
                fontWeight: 900,
              }}
            >
              Last Season Event Settings Cloned - Confirm New Date To Launch
            </div>
          ) : null}

          {previewBannerLabel && !unlocked ? (
            <div
              role="status"
              data-testid="personalized-live-preview-banner"
              style={{
                marginBottom: '14px',
                padding: '14px 18px',
                borderRadius: '14px',
                background: '#0c192e',
                border: '1.5px solid #38bdf8',
                color: '#f8fafc',
                fontSize: '14.5px',
                fontWeight: 900,
              }}
            >
              {`Personalized Live Preview Ready For ${previewBannerLabel}`}
            </div>
          ) : null}

          {cobrandVendorName ? (
            <div style={{ marginBottom: '10px' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 900,
                }}
              >
                {`Powered By ${cobrandVendorName} x Smarter.Poker`}
              </span>
            </div>
          ) : null}

          <div
            style={{
              display: 'inline-block',
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: '#38bdf8',
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
              marginBottom: '12px',
            }}
          >
            {tr(
              'Twitch, YouTube, Kick & TikTok Poker Creator Partner Suite',
              'Suite Para Streamers Y Creadores De Poker',
              'Suite Para Streamers E Criadores De Poker'
            )}
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
            {tr(
              'Run Viewer Sub-Game Nights, OBS 4K Clocks, And Live Chat Bots',
              'Organiza Torneos Con Suscriptores, Relojes OBS 4K Y Bots De Chat',
              'Organize Torneios Com Inscritos, Relogios OBS 4K E Bots De Chat'
            )}
          </h1>

          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '820px' }}>
            {tr(
              'Size Multi-Table Viewer Poker Nights, Preview Instant !Odds And !Hand Streamer Bot Commands, And Unlock Your CREATOR-XXXXXX Partner Code With Live OBS Browser-Source Overlays.',
              'Calcula Mesas Privadas Para Tus Espectadores, Prueba Comandos De Chat !Odds Y Activa Tu Codigo De Creador Con Overlay OBS En Vivo.',
              'Dimensione Mesas Privadas Para Seus Viewers, Teste Comandos De Chat !Odds E Ative Seu Codigo De Criador Com Overlay OBS Ao Vivo.'
            )}
          </p>
        </section>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 285px), 1fr))',
            gap: '22px',
            alignItems: 'start',
          }}
        >
          {/* LEFT: VIEWER SUB-GAME CALCULATOR + STREAMER BOT PREVIEW */}
          <section
            style={{
              background: '#081121',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              borderRadius: '18px',
              padding: '22px',
              display: 'grid',
              gap: '20px',
            }}
          >
            <div>
              <h2 style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 800 }}>
                {tr(
                  '1. Viewer Home-Game & Sub-Game Night Calculator',
                  '1. Calculadora De Torneo Con Espectadores',
                  '1. Calculadora De Torneio Com Viewers'
                )}
              </h2>

              <div style={{ display: 'grid', gap: '12px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label
                      htmlFor="cr-viewers"
                      style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {tr('Expected Stream Viewers', 'Espectadores En Vivo', 'Viewers Na Live')}
                    </label>
                    <input
                      id="cr-viewers"
                      type="number"
                      min="15"
                      max="25000"
                      value={concurrentViewers}
                      onChange={(e) => setConcurrentViewers(Number(e.target.value))}
                      style={{
                        width: '100%',
                        minHeight: '46px',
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

                  <div>
                    <label
                      htmlFor="cr-tables"
                      style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {tr('Private Viewer Tables', 'Mesas Privadas', 'Mesas Privadas')}
                    </label>
                    <input
                      id="cr-tables"
                      type="number"
                      min="1"
                      max="40"
                      value={privateTables}
                      onChange={(e) => setPrivateTables(Number(e.target.value))}
                      style={{
                        width: '100%',
                        minHeight: '46px',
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

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label
                      htmlFor="cr-speed"
                      style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {tr('Stream Blind Speed', 'Velocidad De Ciegas', 'Velocidade De Blinds')}
                    </label>
                    <select
                      id="cr-speed"
                      value={blindSpeed}
                      onChange={(e) => setBlindSpeed(e.target.value)}
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 184, 224, 0.28)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 10px',
                        fontSize: '16px',
                      }}
                    >
                      {BLIND_SPEED_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cr-format"
                      style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      {tr('Table Format & Seats', 'Formato De Juego', 'Formato Da Mesa')}
                    </label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <select
                        id="cr-format"
                        value={gameFormat}
                        onChange={(e) => setGameFormat(e.target.value)}
                        style={{
                          flex: 1,
                          minHeight: '46px',
                          borderRadius: '10px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 8px',
                          fontSize: '16px',
                        }}
                      >
                        <option value="NLH">NLH</option>
                        <option value="PLO4">PLO4</option>
                        <option value="PLO5">PLO5</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setSeatsPerTable((prev) => (prev === 6 ? 9 : 6))}
                        style={{
                          minHeight: '46px',
                          padding: '0 12px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          background: '#0c192e',
                          color: '#38bdf8',
                          fontWeight: 800,
                          fontSize: '13px',
                          cursor: 'pointer',
                        }}
                      >
                        {`${viewerCalc.safeSeats}-Max`}
                      </button>
                    </div>
                  </div>
                </div>

                {/* CALCULATED METRICS STRIP */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '10px',
                    marginTop: '4px',
                  }}
                >
                  <div
                    style={{
                      background: '#0c192e',
                      border: '1px solid rgba(148, 184, 224, 0.24)',
                      borderRadius: '12px',
                      padding: '12px',
                    }}
                  >
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>
                      {tr('Seated Capacity', 'Asientos Activos', 'Assentos Ativos')}
                    </div>
                    <div style={{ fontSize: '21px', fontWeight: 900, color: '#38bdf8', marginTop: '3px' }}>
                      {`${viewerCalc.maxSeatedPlayers} Seats`}
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#0c192e',
                      border: '1px solid rgba(148, 184, 224, 0.24)',
                      borderRadius: '12px',
                      padding: '12px',
                    }}
                  >
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>
                      {tr('Est. Chat Demand', 'Demanda De Chat', 'Demanda Do Chat')}
                    </div>
                    <div style={{ fontSize: '21px', fontWeight: 900, color: '#38bdf8', marginTop: '3px' }}>
                      {`${viewerCalc.projectedOptIns} Viewers`}
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#0c192e',
                      border: '1px solid rgba(148, 184, 224, 0.24)',
                      borderRadius: '12px',
                      padding: '12px',
                    }}
                  >
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>
                      {tr('Blind Intervals', 'Nivel De Ciegas', 'Nivel De Blinds')}
                    </div>
                    <div style={{ fontSize: '21px', fontWeight: 900, color: '#f8fafc', marginTop: '3px' }}>
                      {`${viewerCalc.levelMinutes}m Lvls`}
                    </div>
                  </div>
                </div>

                {/* CLUB ARENA PRIVATE VIEWER BRIDGE */}
                <div
                  style={{
                    background: '#0c192e',
                    border: '1px solid rgba(56, 189, 248, 0.32)',
                    borderRadius: '12px',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc' }}>
                      {tr(
                        'Club Arena Private Viewer Club Bridge',
                        'Puente A Club Privado En Club Arena',
                        'Ponte Para Clube Privado No Club Arena'
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                      {`${viewerCalc.safeTables} Private ${gameFormat} Tables + Overflow Queue (${viewerCalc.overflowWaitlist} Waitlisted)`}
                    </div>
                  </div>
                  {isClubArenaHref(clubArenaBridgeUrl) ? (
                    <a
                      href={clubArenaBridgeUrl}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '42px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '13px',
                      }}
                    >
                      {tr('Open Viewer Club Lobby', 'Abrir Club Online', 'Abrir Clube Online')}
                    </a>
                  ) : (
                    <Link
                      href={clubArenaBridgeUrl}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '42px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '13px',
                      }}
                    >
                      {tr('Open Viewer Club Lobby', 'Abrir Club Online', 'Abrir Clube Online')}
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* STREAMER BOT COMMAND PREVIEW */}
            <div
              style={{
                borderTop: '1px solid rgba(148, 184, 224, 0.2)',
                paddingTop: '18px',
              }}
            >
              <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800 }}>
                {tr(
                  '2. Live Streamer Chat Bot Command Preview (/api/stream/cmd)',
                  '2. Vista Previa De Comandos De Bot De Chat',
                  '2. Previa De Comandos Do Bot De Chat'
                )}
              </h2>
              <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#94a3b8' }}>
                {tr(
                  'Click Any Command To Preview Instant Nightbot & StreamElements Chat Replies.',
                  'Haz Clic En Un Comando Para Ver La Respuesta Instantanea En Twitch Y YouTube.',
                  'Clique Em Um Comando Para Ver A Resposta Instantanea Na Twitch E YouTube.'
                )}
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                {BOT_COMMANDS.map((cmd) => {
                  const active = cmd.id === activeBotCmd.id;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => setActiveBotCmdId(cmd.id)}
                      style={{
                        minHeight: '40px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: active
                          ? '1px solid #38bdf8'
                          : '1px solid rgba(148, 184, 224, 0.26)',
                        background: active ? '#1d4ed8' : '#060d1a',
                        color: '#f8fafc',
                        fontWeight: 800,
                        fontSize: '13.5px',
                        cursor: 'pointer',
                      }}
                    >
                      {cmd.cmdLabel}
                    </button>
                  );
                })}
              </div>

              <div
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  fontSize: '13px',
                  display: 'grid',
                  gap: '8px',
                }}
              >
                <div>
                  <span style={{ color: '#38bdf8', fontWeight: 800 }}>ViewerInChat: </span>
                  <code style={{ color: '#f8fafc' }}>
                    {activeBotCmd.id === 'join'
                      ? `${activeBotCmd.chatInput} ${activeCode}`
                      : activeBotCmd.chatInput}
                  </code>
                </div>
                <div
                  style={{
                    background: '#0c192e',
                    borderLeft: '3px solid #38bdf8',
                    padding: '8px 10px',
                    color: '#cbd5e1',
                    lineHeight: 1.45,
                  }}
                >
                  <span style={{ color: '#38bdf8', fontWeight: 800 }}>SmarterPokerBot: </span>
                  <span>
                    {activeBotCmd.id === 'join'
                      ? activeBotCmd.botReply.replace('CR-LIVE01', activeCode)
                      : activeBotCmd.botReply}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
                  <button
                    type="button"
                    onClick={() =>
                      copySnippet(
                        `nb-${activeBotCmd.id}`,
                        activeBotCmd.id === 'join'
                          ? activeBotCmd.nightbot.replace('CR-LIVE01', activeCode)
                          : activeBotCmd.nightbot
                      )
                    }
                    style={{
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      background: '#0c192e',
                      color: '#38bdf8',
                      fontWeight: 800,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedBotKey === `nb-${activeBotCmd.id}`
                      ? 'Copied Nightbot Command'
                      : 'Copy Nightbot Command'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      copySnippet(
                        `se-${activeBotCmd.id}`,
                        activeBotCmd.id === 'join'
                          ? activeBotCmd.streamElements.replace('CR-LIVE01', activeCode)
                          : activeBotCmd.streamElements
                      )
                    }
                    style={{
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      background: '#081121',
                      color: '#cbd5e1',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedBotKey === `se-${activeBotCmd.id}`
                      ? 'Copied StreamElements Command'
                      : 'Copy StreamElements Command'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT: 2-STEP CREATOR PARTNER UNLOCK */}
          <section
            style={{
              background: '#081121',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              borderRadius: '18px',
              padding: '24px 22px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
            }}
          >
            {!unlocked ? (
              <div>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: '#38bdf8',
                    fontSize: '12px',
                    fontWeight: 800,
                    marginBottom: '10px',
                  }}
                >
                  {tr(
                    'STEP 1 OF 2 | CREATOR PARTNER UNLOCK',
                    'PASO 1 DE 2 | KIT DE CREADOR',
                    'PASSO 1 DE 2 | KIT DE CRIADOR'
                  )}
                </div>

                <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                  {tr(
                    'Unlock CREATOR Referral Link, OBS 4K Clock & Viewer QR Card',
                    'Activa Tu Codigo De Creador, Reloj OBS 4K Y Tarjeta QR',
                    'Ative Seu Codigo De Criador, Relogio OBS 4K E Cartao QR'
                  )}
                </h2>

                <p style={{ margin: '0 0 14px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {tr(
                    'Generate Your Tracked CREATOR-XXXXXX Partner Code, Live /tv/CR-XXXXXX OBS Overlay Clock, And Instant Viewer Seat Check-In QR.',
                    'Genera Tu Codigo CREATOR-XXXXXX, Reloj En Vivo Para OBS Y QR De Asientos Para Suscriptores.',
                    'Gere Seu Codigo CREATOR-XXXXXX, Relogio Ao Vivo Para OBS E QR De Assentos Para Inscritos.'
                  )}
                </p>

                <GrowthFastUnlockBar
                  vertical="creators"
                  roleType="creator_partner"
                  lang={lang}
                  buildExtraPayload={() => buildCapturePayload()}
                  onGeoDetected={({ city: gCity, state: gState }) => {
                    if (gCity) setCity((prev) => prev || gCity);
                    if (gState) setStateCode((prev) => prev || gState);
                  }}
                  onFastUnlocked={(data, seed) => applyUnlockResponse(data, seed)}
                />

                <form onSubmit={handleStep1Submit}>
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

                  {step1Error ? (
                    <div
                      role="alert"
                      style={{
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid #ef4444',
                        color: '#fca5a5',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        fontSize: '13.5px',
                        marginBottom: '14px',
                      }}
                    >
                      <div>{step1Error}</div>
                      {emailSuggestion ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEmail(emailSuggestion);
                            setEmailSuggestion('');
                            setStep1Error('');
                          }}
                          style={{
                            marginTop: '8px',
                            minHeight: '42px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid #38bdf8',
                            background: 'rgba(56, 189, 248, 0.18)',
                            color: '#38bdf8',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {`Did You Mean ${emailSuggestion}? Tap To Fix`}
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <div style={{ display: 'grid', gap: '13px' }}>
                    <div>
                      <label
                        htmlFor="cr-handle"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                      >
                        {tr(
                          'Channel Name Or Stream Handle',
                          'Nombre Del Canal O Handle',
                          'Nome Do Canal Ou Handle'
                        )}
                      </label>
                      <input
                        id="cr-handle"
                        type="text"
                        value={channelHandle}
                        onChange={(e) => setChannelHandle(e.target.value)}
                        placeholder="PokerStreamTV"
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 14px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="cr-email"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                      >
                        {tr('Creator Or Business Email', 'Correo Del Creador', 'Email Do Criador')}
                      </label>
                      <input
                        id="cr-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Creator@Channel.com"
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 14px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="cr-phone"
                        style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                      >
                        {tr(
                          'Mobile Number (Optional With Email)',
                          'Celular (Opcional Con Correo)',
                          'Celular (Opcional Com Email)'
                        )}
                      </label>
                      <input
                        id="cr-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 234-5678"
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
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
                        gap: '10px',
                        padding: '8px 12px',
                        borderRadius: '12px',
                        background: '#0c192e',
                        border: '1px solid rgba(148, 184, 224, 0.22)',
                        fontSize: '12.5px',
                        color: '#cbd5e1',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={smsOptIn}
                        onChange={(e) => setSmsOptIn(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: '#38bdf8', flexShrink: 0 }}
                      />
                      <span>
                        {tr(
                          'Send Me Creator Sub-Game Alerts And Freeroll Drops (Reply STOP To Opt Out)',
                          'Enviame Alertas De Torneos Para Creadores (Responde STOP Para Cancelar)',
                          'Envie Alertas De Torneios Para Criadores (Responda STOP Para Sair)'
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
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        fontWeight: 900,
                        fontSize: '16px',
                        cursor: step1Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step1Loading
                        ? tr('Provisioning Creator Kit...', 'Activando Kit...', 'Ativando Kit...')
                        : tr(
                            'Unlock Creator Referral Code + OBS Overlay Clock',
                            'Desbloquear Codigo De Creador + Reloj OBS',
                            'Desbloquear Codigo De Criador + Relogio OBS'
                          )}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '16px' }}>
                <div
                  style={{
                    background: '#0c192e',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    borderRadius: '14px',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                    {`CREATOR PARTNER CODE: ${resolvedCreatorCode} | OVERLAY: ${activeCode}`}
                  </div>
                  <div style={{ fontSize: '19px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                    {tr(
                      'Creator Partner Suite & OBS Overlay Unlocked!',
                      'Suite De Creador Y Reloj OBS Desbloqueados!',
                      'Suite De Criador E Relogio OBS Desbloqueados!'
                    )}
                  </div>

                  <div
                    style={{
                      marginTop: '12px',
                      background: '#060d1a',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                    }}
                  >
                    <code style={{ fontSize: '12px', color: '#38bdf8', wordBreak: 'break-all' }}>
                      {creatorReferralUrl}
                    </code>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(creatorReferralUrl);
                          setCopiedRef(true);
                          window.setTimeout(() => setCopiedRef(false), 2400);
                        } catch {
                          /* ignore */
                        }
                      }}
                      style={{
                        minHeight: '38px',
                        padding: '0 12px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        fontWeight: 800,
                        fontSize: '12.5px',
                        cursor: 'pointer',
                      }}
                    >
                      {copiedRef ? 'Copied Referral Link' : 'Copy Creator Referral Link'}
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '14px',
                      marginTop: '14px',
                    }}
                  >
                    {qrSvg ? (
                      <div
                        style={{
                          background: '#ffffff',
                          padding: '8px',
                          borderRadius: '12px',
                          lineHeight: 0,
                        }}
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                      />
                    ) : null}

                    <div style={{ flex: 1, minWidth: '190px', display: 'grid', gap: '8px' }}>
                      <Link
                        href={`/tv/${encodeURIComponent(activeCode)}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          borderRadius: '10px',
                          background: '#1d4ed8',
                          color: '#f8fafc',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '13.5px',
                          padding: '0 12px',
                          textAlign: 'center',
                        }}
                      >
                        {`Launch Live OBS / TV Overlay (/tv/${activeCode})`}
                      </Link>

                      <Link
                        href={`/tv/${encodeURIComponent(activeCode)}?obs=1`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#081121',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '13px',
                          padding: '0 12px',
                          textAlign: 'center',
                        }}
                      >
                        {`Launch Transparent OBS HUD (/tv/${activeCode}?obs=1)`}
                      </Link>

                      <Link
                        href={`/table-tent/${encodeURIComponent(activeCode)}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          background: '#081121',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13px',
                          padding: '0 12px',
                          textAlign: 'center',
                        }}
                      >
                        {`Printable & OBS QR Card (/table-tent/${activeCode})`}
                      </Link>

                      <a
                        href={inviteLinks.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#cbd5e1',
                          textDecoration: 'none',
                          fontWeight: 700,
                          fontSize: '13px',
                          padding: '0 12px',
                          textAlign: 'center',
                        }}
                      >
                        Share Viewer Sub-Game Link To Discord / WhatsApp
                      </a>

                      <Link
                        href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.42)',
                          background: '#081121',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13px',
                          padding: '0 12px',
                          textAlign: 'center',
                        }}
                      >
                        Claim Permanent Creator Account
                      </Link>
                    </div>
                  </div>

                  {hydratedBlindLevels && hydratedBlindLevels.length > 0 && (
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: '#081121',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: '#38bdf8',
                      }}
                    >
                      {`Saved Stream Schedule Loaded (${hydratedBlindLevels.length} Blind Levels)`}
                    </div>
                  )}

                  {(Boolean(rebookCode) || (recurrenceRule !== 'none' && Boolean(captureToken))) && (
                    <div style={{ marginTop: '12px', display: 'grid', gap: '6px' }}>
                      <button
                        type="button"
                        disabled={resetRosterLoading}
                        onClick={handleResetRecurringRoster}
                        style={{
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#1d4ed8',
                          color: '#f8fafc',
                          fontWeight: 900,
                          fontSize: '13.5px',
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
                </div>

                <form onSubmit={handleStep2Submit} style={{ display: 'grid', gap: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800 }}>
                    {tr(
                      'Step 2: Complete Creator Channel Details',
                      'Paso 2: Completa Los Datos De Tu Canal',
                      'Passo 2: Complete Os Dados Do Seu Canal'
                    )}
                  </h3>

                  {step2Error ? (
                    <div
                      role="alert"
                      style={{
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid #ef4444',
                        color: '#fca5a5',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        fontSize: '13px',
                      }}
                    >
                      {step2Error}
                    </div>
                  ) : null}

                  {step2Saved ? (
                    <div
                      style={{
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        color: '#38bdf8',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        fontSize: '13px',
                        fontWeight: 800,
                      }}
                    >
                      Creator Partner Profile Saved!
                    </div>
                  ) : null}

                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Creator Name Or Host Alias"
                    aria-label="Creator Name Or Host Alias"
                    style={{
                      width: '100%',
                      minHeight: '46px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)', gap: '8px' }}>
                    <input
                      type="text"
                      value={platformName}
                      onChange={(e) => setPlatformName(e.target.value)}
                      placeholder="Twitch / YouTube"
                      aria-label="Streaming Platform"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 184, 224, 0.28)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 10px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      aria-label="City"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 184, 224, 0.28)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 10px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                    <input
                      type="text"
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                      placeholder="State"
                      aria-label="State"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 184, 224, 0.28)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 10px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '8px' }}>
                    <input
                      type="text"
                      value={circuitCode}
                      onChange={(e) => setCircuitCode(e.target.value.toUpperCase())}
                      placeholder="Creator Circuit (CIRCUIT-STRM1)"
                      aria-label="Regional Or Creator Circuit Code"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 12px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />

                    <select
                      value={qualifyingSpots}
                      onChange={(e) => setQualifyingSpots(Number(e.target.value) || 9)}
                      aria-label="Viewer Season Playoff Cutline"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 10px',
                        fontSize: '16px',
                        fontWeight: 700,
                        boxSizing: 'border-box',
                      }}
                    >
                      <option value={9}>Cutline: Top 9</option>
                      <option value={18}>Cutline: Top 18</option>
                      <option value={27}>Cutline: Top 27</option>
                    </select>
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      background: '#060d1a',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      fontSize: '12.5px',
                      color: '#cbd5e1',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isPublicLeague}
                      onChange={(e) => setIsPublicLeague(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#38bdf8', flexShrink: 0 }}
                    />
                    <span>List Viewer League In Public Leagues Directory</span>
                  </label>

                  <button
                    type="submit"
                    disabled={step2Loading}
                    style={{
                      width: '100%',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontWeight: 900,
                      fontSize: '14.5px',
                      cursor: step2Loading ? 'wait' : 'pointer',
                    }}
                  >
                    {step2Loading ? 'Saving Creator Details...' : 'Save Creator Partner Details'}
                  </button>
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
