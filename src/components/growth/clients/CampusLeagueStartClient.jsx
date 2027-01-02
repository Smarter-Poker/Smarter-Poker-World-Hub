import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
  buildGroupChatInviteLinks,
  calculateHomeGamePlan,
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

export default function StartCampusLeaguePage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  // Semester Points & 2.5-Hour Weeknight Turbo State
  const [fieldSize, setFieldSize] = useState(36);
  const [semesterWeeks, setSemesterWeeks] = useState(10);
  const [clubTitle, setClubTitle] = useState('');

  // 2-Step Capture State
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  const [captureToken, setCaptureToken] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [unlocked, setUnlocked] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [isPublicLeague, setIsPublicLeague] = useState(false);
  const [circuitCode, setCircuitCode] = useState('');
  const [qualifyingSpots, setQualifyingSpots] = useState(9);
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');
  const [discordCopied, setDiscordCopied] = useState(false);
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('weekly');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [migratedImporterOpen, setMigratedImporterOpen] = useState(false);
  const [rawStandingsText, setRawStandingsText] = useState('');
  const [importHostPin, setImportHostPin] = useState('');
  const [importingStandings, setImportingStandings] = useState(false);
  const [importedStandingsResult, setImportedStandingsResult] = useState(null);
  const [importStandingsError, setImportStandingsError] = useState('');
  const [partnerCode, setPartnerCode] = useState('');
  const [cobrandVendorName, setCobrandVendorName] = useState('');
  const [previewBannerLabel, setPreviewBannerLabel] = useState('');
  const [clonedBannerActive, setClonedBannerActive] = useState(false);
  const hydratedCodeRef = useRef('');
  const clonedKeyRef = useRef('');

  const handleImportMigratedStandings = async (e) => {
    e.preventDefault();
    const targetCode = tableCode || 'CC-CAMPUS';
    if (!targetCode || !rawStandingsText.trim() || importingStandings) return;
    setImportingStandings(true);
    setImportStandingsError('');
    try {
      const res = await fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableCode: targetCode,
          code: targetCode,
          action: 'import_migrated_standings',
          rawStandingsText,
          captureToken: captureToken || undefined,
          hostPin: importHostPin.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setImportStandingsError(
          body?.error || 'Could Not Import Standings. Check Format (Name, Points Per Line).'
        );
        return;
      }
      const importedCount = Number(
        body.importedCount ??
          body.imported ??
          body.playersImported ??
          (Array.isArray(body.standings) ? body.standings.length : 0)
      );
      setImportedStandingsResult({
        importedCount,
        claimUrl:
          body.claimUrl || `https://smarter.poker/league/${encodeURIComponent(targetCode)}`,
        leaguePath: `/league/${encodeURIComponent(targetCode)}`,
      });
    } catch {
      setImportStandingsError('Network Error Importing Competitor Standings.');
    } finally {
      setImportingStandings(false);
    }
  };

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qTitle = typeof router.query.title === 'string' ? router.query.title.trim() : '';
    if (qTitle || qOrg) {
      setClubTitle((prev) => prev || qTitle || qOrg);
      setPreviewBannerLabel(qTitle || qOrg);
    }
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qPartner) setPartnerCode(qPartner);
    if (qCobrand) setCobrandVendorName((prev) => prev || qCobrand);
    const qPlayers = Number(router.query.players);
    const qTables = Number(router.query.tables);
    if (Number.isFinite(qPlayers) && qPlayers >= 6) {
      setFieldSize(Math.min(180, Math.round(qPlayers)));
    } else if (Number.isFinite(qTables) && qTables >= 1) {
      setFieldSize(Math.min(180, Math.round(qTables * 9)));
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
          if (src.organization_name || src.organizationName || src.event_title) {
            setClubTitle(String(src.organization_name || src.organizationName || src.event_title));
          }
          if (src.city) setCity(String(src.city));
          if (src.state) setStateCode(String(src.state).trim().toUpperCase().slice(0, 2));
          const clPlayers = Number(src.expected_players ?? src.max_seats ?? tc.fieldSize);
          if (Number.isFinite(clPlayers) && clPlayers >= 6) setFieldSize(Math.min(180, Math.round(clPlayers)));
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
            if (savedTitle) setClubTitle(savedTitle);
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 6) {
              setFieldSize(Math.min(180, savedSeats));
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
    router.query.partner,
    router.query.cobrand,
    router.query.clone,
    router.query.ct,
  ]);

  // 100 * sqrt(Field / Finish) Semester Leaderboard Preview
  const pointsPreview = useMemo(() => {
    const safeField = Math.max(6, Math.min(180, Number(fieldSize) || 36));
    const finishes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((f) => f <= safeField);
    return finishes.map((finish) => ({
      finish,
      points: Math.round(100 * Math.sqrt(safeField / finish) * 10) / 10,
    }));
  }, [fieldSize]);

  // 2.5-Hour Weeknight Turbo Blind Clock Plan
  const turboPlan = useMemo(
    () =>
      calculateHomeGamePlan({
        players: fieldSize,
        buyIn: 25,
        durationHours: 2.5,
        smallestChip: 25,
      }),
    [fieldSize]
  );

  const activeBlindLevels =
    hydratedBlindLevels && hydratedBlindLevels.length > 0
      ? hydratedBlindLevels
      : turboPlan.blindLevels;

  const inviteLinks = useMemo(
    () =>
      buildGroupChatInviteLinks({
        tableCode: tableCode || 'CC-CAMPUS',
        title: clubTitle.trim() || 'Campus & Team Poker League',
        seatsTaken: 1,
        maxSeats: fieldSize,
      }),
    [tableCode, clubTitle, fieldSize]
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

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    setStep1Loading(true);
    setStep1Error('');
    setEmailSuggestion('');
    try {
      const ref =
        (typeof router.query.ref === 'string' && router.query.ref) ||
        partnerCode ||
        undefined;
      const dealerReferralCode =
        (typeof router.query.dealer === 'string' && router.query.dealer) ||
        (partnerCode.startsWith('DEALER-') ? partnerCode : '');
      const creatorReferralCode =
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
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 1,
          vertical: 'college_corporate',
          roleType: 'campus_organizer',
          organizationName: clubTitle.trim() || undefined,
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
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          city: city || undefined,
          state: stateCode || undefined,
          maxSeats: fieldSize,
          language: lang,
          landingPath: router.asPath || '/start/campus-league',
          ...utms,
          toolConfig: {
            fieldSize,
            semesterWeeks,
            formula: '100 * sqrt(Field / Finish)',
            pointsPreview,
            cobrandVendorName: cobrandVendorName.trim() || null,
            blindLevels: activeBlindLevels,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(data.error || 'Please Enter Your University, Work, Or Personal Email.');
        return;
      }
      setCaptureToken(data.captureToken || '');
      setTableCode(data.tableCode || '');
      if (typeof window !== 'undefined' && data.captureToken && data.tableCode) {
        try {
          window.localStorage.setItem(`sp_host_token_${data.tableCode}`, data.captureToken);
        } catch {
          /* ignore */
        }
      }
      setUnlocked(true);
    } catch {
      setStep1Error('Network Error Unlocking Campus & Team League Kit.');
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
          roleType: 'campus_organizer',
          displayName,
          organizationName: clubTitle.trim() || 'Campus Poker League',
          city,
          state: stateCode,
          isPublicLeague,
          circuitCode: normalizedCircuit || undefined,
          leagueCity: city || undefined,
          leagueState: stateCode || undefined,
          qualifyingSpots: safeCutline,
          expectedPlayers: fieldSize,
          tableCount: turboPlan.tablesNeeded,
          durationHours: 2.5,
          recurrenceRule: recurrenceRule || 'weekly',
          maxSeats: fieldSize,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            fieldSize,
            semesterWeeks,
            formula: '100 * sqrt(Field / Finish)',
            pointsPreview,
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
        setStep2Error(data.error || 'Could Not Save League Officer Details.');
        return;
      }
      const syncedCode = data.tableCode || tableCode;
      if (data.tableCode) setTableCode(data.tableCode);
      if (syncedCode) {
        fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            captureToken,
            tableCode: syncedCode,
            eventTitle: clubTitle.trim() || 'Campus Poker League',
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
      setStep2Error('Connection Error Saving League Details.');
    } finally {
      setStep2Loading(false);
    }
  };

  const handleResetRecurringRoster = async () => {
    if (!tableCode) return;
    setResetRosterLoading(true);
    setResetRosterMsg('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_recurring_roster',
          tableCode,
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

  const copyDiscordInvite = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteLinks.discordCopyText);
        setDiscordCopied(true);
        window.setTimeout(() => setDiscordCopied(false), 3000);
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
          background:
            'radial-gradient(circle at top left, rgba(56, 189, 248, 0.14), transparent 44%), radial-gradient(circle at bottom right, rgba(0, 212, 255, 0.12), transparent 42%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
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
                <span>{tr('<- All Poker Event Tools', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}</span>
              </Link>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <Link
                href="/leagues"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '12px',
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
              <a
                href="/hub/club-arena"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(0, 212, 255, 0.4)',
                  background: 'rgba(0, 212, 255, 0.12)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontSize: '13px',
                  fontWeight: 800,
                }}
              >
                Online Weeknight Table Bridge
              </a>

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
                color: '#5cc8fb',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              {tr(
                'University Poker Clubs · Alumni Chapters · Corporate Team Nights',
                'Clubes Universitarios · Capitulos De Exalumnos · Equipos',
                'Clubes Universitarios · Ex-Alunos · Equipes Corporativas'
              )}
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {tr(
                'Semester Points Leaderboard And 2.5-Hour Weeknight Turbo Suite',
                'Ranking Semestral De Puntos Y Reloj Turbo De 2.5 Horas',
                'Ranking Semestral De Pontos E Relogio Turbo De 2.5 Horas'
              )}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '800px' }}>
              {tr(
                'Calculate Fair Square-Root Semester Standings (100 * Sqrt(Field / Finish)), Generate A Crisp 2.5-Hour Weeknight Blind Structure, And Bridge Members To Online Weeknight Tables.',
                'Calcula Puntos Semestrales Con Formula De Raiz Cuadrada, Genera Una Estructura De Ciegas De 2.5 Horas Entre Semana Y Conecta Mesas Online.',
                'Calcule Pontos Semestrais Com Formula De Raiz Quadrada, Gere Uma Estrutura De Blinds De 2.5 Horas E Conecte Mesas Online.'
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
            {/* LEFT: SEMESTER POINTS FORMULA & 2.5-HOUR TURBO SCHEDULE */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '22px',
                display: 'grid',
                gap: '16px',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800 }}>
                1. Semester Points Formula: 100 * Sqrt(Field / Finish)
              </h2>

              <div>
                <label htmlFor="cc-title" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>
                  University Club Or Corporate Team Name
                </label>
                <input
                  id="cc-title"
                  type="text"
                  value={clubTitle}
                  onChange={(e) => setClubTitle(e.target.value)}
                  placeholder="Longhorn Quantitative Poker Society"
                  style={{
                    width: '100%',
                    minHeight: '46px',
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
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <label htmlFor="cc-field" style={{ fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1' }}>
                    Weeknight Entrant Field Size
                  </label>
                  <span style={{ fontWeight: 900, color: '#5cc8fb' }}>
                    {`${fieldSize} Players (${turboPlan.tablesNeeded} Tables)`}
                  </span>
                </div>
                <input
                  id="cc-field"
                  type="range"
                  min="9"
                  max="180"
                  step="3"
                  value={fieldSize}
                  onChange={(e) => setFieldSize(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <label htmlFor="cc-weeks" style={{ fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1' }}>
                    Weeks In Semester / Quarter Series
                  </label>
                  <span style={{ fontWeight: 900, color: '#38bdf8' }}>{`${semesterWeeks} Sessions`}</span>
                </div>
                <input
                  id="cc-weeks"
                  type="range"
                  min="4"
                  max="16"
                  value={semesterWeeks}
                  onChange={(e) => setSemesterWeeks(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#00d4ff', cursor: 'pointer' }}
                />
              </div>

              {/* FINAL TABLE POINTS AWARDED PREVIEW */}
              <div
                style={{
                  background: '#070b14',
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                  borderRadius: '14px',
                  padding: '14px',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8', marginBottom: '10px' }}>
                  Final Table Semester Points Awarded ({fieldSize} Entrants)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {pointsPreview.map((row) => (
                    <div
                      key={row.finish}
                      style={{
                        background: '#111827',
                        borderRadius: '10px',
                        padding: '8px 10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '13px',
                      }}
                    >
                      <span style={{ color: '#94a3b8', fontWeight: 700 }}>{`#${row.finish}`}</span>
                      <span style={{ color: row.finish <= 3 ? '#5cc8fb' : '#f8fafc', fontWeight: 900 }}>
                        {`${row.points} Pts`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2.5-HOUR WEEKNIGHT TURBO BLIND STRUCTURE */}
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#cbd5e1', marginBottom: '8px' }}>
                  {`2.5-Hour Weeknight Turbo Blind Clock (${activeBlindLevels.length} Levels x ${turboPlan.levelMinutes}m)`}
                </div>
                <div
                  style={{
                    maxHeight: '190px',
                    overflowY: 'auto',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    background: '#070b14',
                  }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                        <th style={{ padding: '7px 10px' }}>Lvl</th>
                        <th style={{ padding: '7px 10px' }}>SB / BB</th>
                        <th style={{ padding: '7px 10px' }}>Ante</th>
                        <th style={{ padding: '7px 10px' }}>Min</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeBlindLevels.map((lvl) => (
                        <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '6px 10px', fontWeight: 800, color: '#5cc8fb' }}>{lvl.level}</td>
                          <td style={{ padding: '6px 10px', fontWeight: 700 }}>
                            {`${lvl.smallBlind.toLocaleString()} / ${lvl.bigBlind.toLocaleString()}`}
                          </td>
                          <td style={{ padding: '6px 10px', color: '#cbd5e1' }}>
                            {lvl.ante ? lvl.ante.toLocaleString() : '-'}
                          </td>
                          <td style={{ padding: '6px 10px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE + ONLINE WEEKNIGHT BRIDGE */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(56, 189, 248, 0.38)',
                borderRadius: '18px',
                padding: '24px 22px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
              }}
            >
              {!unlocked ? (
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
                    STEP 1 OF 2 · CAMPUS & CORPORATE KIT
                  </div>

                  <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                    Unlock Semester Projector Clock, Discord Invite Card & QR Check-In
                  </h2>

                  <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    Save Your 2.5-Hour Weeknight Structure, Generate Student/Team Mobile QR Seat Check-Ins, And Bridge Off-Night Sessions Online.
                  </p>

                  <GrowthFastUnlockBar
                    vertical="college_corporate"
                    roleType="campus_organizer"
                    lang={lang}
                    buildExtraPayload={() => ({
                      organizationName: clubTitle.trim() || undefined,
                      city: city || undefined,
                      state: stateCode || undefined,
                      maxSeats: fieldSize,
                      ref: typeof router.query.ref === 'string' ? router.query.ref : undefined,
                      dealerReferralCode: typeof router.query.dealer === 'string' ? router.query.dealer : '',
                      creatorReferralCode: typeof router.query.creator === 'string' ? router.query.creator : undefined,
                      landingPath: router.asPath || '/start/campus-league',
                      ...resolveGrowthAttributionUtms({
                        query: router.query,
                        firstTouch: firstTouchMetadata(),
                      }),
                      toolConfig: {
                        fieldSize,
                        semesterWeeks,
                        formula: '100 * sqrt(Field / Finish)',
                        pointsPreview,
                        blindLevels: activeBlindLevels,
                      },
                    })}
                    onGeoDetected={({ city: gCity, state: gState }) => {
                      if (gCity) setCity((prev) => prev || gCity);
                      if (gState) setStateCode((prev) => prev || gState);
                    }}
                    onFastUnlocked={(data, seed) => {
                      setCaptureToken(data.captureToken || '');
                      setTableCode(data.tableCode || '');
                      if (seed.email && !email) setEmail(seed.email);
                      if (seed.displayName && !displayName) setDisplayName(seed.displayName);
                      if (typeof window !== 'undefined' && data.captureToken && data.tableCode) {
                        try {
                          window.localStorage.setItem(`sp_host_token_${data.tableCode}`, data.captureToken);
                        } catch {
                          /* ignore */
                        }
                      }
                      setUnlocked(true);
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
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid #5cc8fb',
                            background: 'rgba(56, 189, 248, 0.2)',
                            color: '#5cc8fb',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {`Did You Mean ${emailSuggestion}? Tap To Fix`}
                        </button>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: '14px' }}>
                    <div>
                      <label htmlFor="cc-email" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Club President Or Team Organizer Email
                      </label>
                      <input
                        id="cc-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="President@UniversityPoker.edu"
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
                      <label htmlFor="cc-phone" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Or Organizer Mobile Number
                      </label>
                      <input
                        id="cc-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 654-3210"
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
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={smsOptIn}
                        onChange={(e) => setSmsOptIn(e.target.checked)}
                        style={{ width: '20px', height: '20px', accentColor: '#38bdf8', flexShrink: 0 }}
                      />
                      <span>Send Me SMS Member Check-In And League Alerts (Reply STOP To Opt Out)</span>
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
                      {step1Loading ? 'Unlocking League Suite...' : 'Launch Campus & Corporate League Kit'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'grid', gap: '16px' }}>
                  <div
                    style={{
                      background: 'rgba(56, 189, 248, 0.15)',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      borderRadius: '14px',
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb' }}>
                      {`LEAGUE TABLE CODE ACTIVE · ${tableCode}`}
                    </div>
                    <div style={{ fontSize: '17px', fontWeight: 900, margin: '4px 0 12px' }}>
                      Share With Campus Discord, Slack, Or WhatsApp Group
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={copyDiscordInvite}
                        style={{
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#00d4ff',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '13.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {discordCopied ? 'Discord Invite Copied!' : 'Copy Discord / Slack Card'}
                      </button>

                      <Link
                        href={`/table-tent/${encodeURIComponent(tableCode)}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          background: '#38bdf8',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '13.5px',
                        }}
                      >
                        Print Meeting Room QR Tent
                      </Link>

                      <a
                        href="/hub/club-arena"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#070b14',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13.5px',
                        }}
                      >
                        Open Online Weeknight Table
                      </a>
                    </div>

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
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8' }}>
                      Step 2: Save Chapter Officer & Campus Details
                    </div>

                    {step2Error && (
                      <div style={{ color: '#fca5a5', fontSize: '13px', fontWeight: 700 }}>{step2Error}</div>
                    )}
                    {step2Saved && (
                      <div style={{ color: '#5cc8fb', fontSize: '13px', fontWeight: 800 }}>
                        Campus & Team Profile Saved!
                      </div>
                    )}

                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Club President Or Organizer Name"
                      aria-label="Club President Or Organizer Name"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 12px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />

                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: '8px' }}>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Campus Or Office City"
                        aria-label="Campus Or Office City"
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
                        placeholder="Regional Circuit (CIRCUIT-UNI1)"
                        aria-label="Regional Circuit Code"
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
                        aria-label="Semester Playoff Cutline"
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
                      <span>Opt In To Public Leagues Directory &amp; Regional Standings</span>
                    </label>

                    <button
                      type="submit"
                      disabled={step2Loading}
                      style={{
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '14.5px',
                        cursor: step2Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step2Loading ? 'Saving League Profile...' : 'Save Campus & Corporate League Profile'}
                    </button>
                  </form>

                  {/* #12: 1-PASTE COMPETITOR STANDINGS IMPORTER */}
                  <div
                    data-testid="competitor-standings-importer"
                    style={{
                      background: '#081121',
                      border: '1px solid rgba(56, 189, 248, 0.38)',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'grid',
                      gap: '10px',
                      minWidth: 0,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setMigratedImporterOpen((v) => !v)}
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.42)',
                        background: '#0c192e',
                        color: '#f8fafc',
                        fontWeight: 900,
                        fontSize: '13px',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      Switching From Pokerrrr 2, Meetup, Or Excel? Paste Season Standings (60-Sec Import)
                    </button>

                    {migratedImporterOpen ? (
                      <form onSubmit={handleImportMigratedStandings} style={{ display: 'grid', gap: '10px' }}>
                        <textarea
                          rows={4}
                          value={rawStandingsText}
                          onChange={(e) => setRawStandingsText(e.target.value)}
                          placeholder={'1. Elena V - 360 pts, 3 wins\n2. Jordan T - 295 pts, 2 wins'}
                          aria-label="Paste Competitor Season Standings"
                          style={{
                            width: '100%',
                            borderRadius: '10px',
                            border: '1px solid rgba(148, 184, 224, 0.32)',
                            background: '#060d1a',
                            color: '#f8fafc',
                            padding: '10px 12px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                            fontFamily: 'inherit',
                          }}
                        />
                        <input
                          type="password"
                          autoComplete="off"
                          value={importHostPin}
                          onChange={(e) => setImportHostPin(e.target.value)}
                          placeholder="Optional Host PIN (If Protected)"
                          aria-label="Optional Host PIN"
                          style={{
                            width: '100%',
                            minHeight: '42px',
                            borderRadius: '10px',
                            border: '1px solid rgba(148, 184, 224, 0.28)',
                            background: '#060d1a',
                            color: '#f8fafc',
                            padding: '0 12px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                          }}
                        />
                        <button
                          type="submit"
                          disabled={importingStandings || !rawStandingsText.trim()}
                          style={{
                            minHeight: '44px',
                            borderRadius: '10px',
                            border: 'none',
                            background: '#38bdf8',
                            color: '#060d1a',
                            fontWeight: 900,
                            fontSize: '13.5px',
                            cursor: importingStandings ? 'wait' : 'pointer',
                          }}
                        >
                          {importingStandings
                            ? 'Importing Season Standings...'
                            : 'Import Standings Into Leaderboard'}
                        </button>
                        {importStandingsError ? (
                          <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                            {importStandingsError}
                          </div>
                        ) : null}
                        {importedStandingsResult ? (
                          <div
                            role="status"
                            style={{
                              padding: '10px 12px',
                              borderRadius: '10px',
                              background: 'rgba(56, 189, 248, 0.16)',
                              border: '1px solid #38bdf8',
                              fontSize: '12.5px',
                              color: '#f8fafc',
                              display: 'grid',
                              gap: '6px',
                            }}
                          >
                            <div style={{ fontWeight: 900, color: '#38bdf8' }}>
                              {`Imported ${importedStandingsResult.importedCount} Ranked Players Into Live Leaderboard!`}
                            </div>
                            <Link
                              href={importedStandingsResult.leaguePath}
                              style={{ color: '#38bdf8', fontWeight: 800, wordBreak: 'break-all' }}
                            >
                              {importedStandingsResult.claimUrl}
                            </Link>
                          </div>
                        ) : null}
                      </form>
                    ) : null}
                  </div>
                </div>
              )}
            </section>
          </div>

          
        </div>
      </div>
    </>
  );
}
