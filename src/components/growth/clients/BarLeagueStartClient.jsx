/**
 * 7th Acquisition Vertical: Free Bar, Pub & Tavern Poker League Suite
 * ============================================================================
 * Route: /start/bar-league
 *
 * Interactive Pub & Bar Poker League Planner powered by `calculateBarLeaguePlan`:
 *  - Bar Manager F&B Revenue & Patron Tab ROI Pitch Card
 *  - 2.5-Hour Fast Pub Poker Blind Schedule + Top-10 Season Points Scale
 *  - 2-Step Progressive Capture (`vertical: 'bar_leagues'`), saving `captureToken`
 *    into `localStorage` (`sp_host_token_<code>`) for instant Wireless Host Remote
 *  - Direct launch links to `/tv/[code]`, `/league/[code]`, and `/table-tent/[code]`
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
  buildGroupChatInviteLinks,
  buildGrowthToolJsonLd,
  calculateBarLeaguePlan,
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import {
  convertImportedLevelsToClockBlinds,
  parseTournamentStructureText,
} from '../../../lib/growth/structureSheetImporter.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const SAMPLE_BAR_FLYER_TEXT = [
  '15,000 Starting Chips - $75 Bar Gift Card Nightly',
  'Level 1: 100/200 - 15 min',
  'Level 2: 200/400 (400) 15m',
  'Level 3: 400/800 (800) 15m',
  'Break 10 min',
  'Level 4: 600/1200 (1200) 15m',
  '1st 50%, 2nd 30%, 3rd 20%',
].join('\n');

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const BAR_FAQS = [
  {
    question: 'How Do Free-To-Play Bar And Pub Poker Leagues Generate Revenue For Sports Bars?',
    answer: 'A 28-Player Free Pub Poker Night Keeps Patrons Seated For 2.5 Hours Ordering Food And Drinks On Slower Weeknights Like Tuesday Or Wednesday, Driving Predictable Repeat Bar Tab Sales.',
  },
  {
    question: 'Can The Tournament Director Control The Bar TV Clock From A Smartphone Behind The Bar?',
    answer: 'Yes. Unlocking Your League Saves Your Host Token So You Can Pause Blinds, Balance Tables, Add Knockouts, And Record Season Standings Wirelessly From Your Phone.',
  },
];

export default function StartBarLeaguePage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  // Interactive Pub & Bar League Planner State
  const [venuesCount, setVenuesCount] = useState(2);
  const [nightsPerWeek, setNightsPerWeek] = useState(2);
  const [avgPlayersPerNight, setAvgPlayersPerNight] = useState(28);
  const [seasonWeeks, setSeasonWeeks] = useState(10);
  const [nightlyBarGiftCard, setNightlyBarGiftCard] = useState(75);
  const [championshipPrizePool, setChampionshipPrizePool] = useState(1000);
  const [avgPatronSpendUsd, setAvgPatronSpendUsd] = useState(32);

  // 2-Step Progressive Capture State
  const [leagueName, setLeagueName] = useState('');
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
  const [isPublicLeague, setIsPublicLeague] = useState(true);
  const [circuitCode, setCircuitCode] = useState('');
  const [qualifyingSpots, setQualifyingSpots] = useState(9);
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');
  const [showProposalSheet, setShowProposalSheet] = useState(false);
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('weekly');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [liveConfirmedCount, setLiveConfirmedCount] = useState(1);
  const [liveWaitlistCount, setLiveWaitlistCount] = useState(0);
  const [liveRosterFirstNames, setLiveRosterFirstNames] = useState([]);
  const [copiedRollCallBlast, setCopiedRollCallBlast] = useState(false);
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
  const [flyerImporterOpen, setFlyerImporterOpen] = useState(false);
  const [flyerRawText, setFlyerRawText] = useState('');
  const [importedStructureMeta, setImportedStructureMeta] = useState(null);
  const hydratedCodeRef = useRef('');
  const clonedKeyRef = useRef('');

  const handleImportMigratedStandings = async (e) => {
    e.preventDefault();
    const targetCode = tableCode || activeCode;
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

  const proposalQrSvg = useMemo(() => {
    try {
      return renderQrSvgString('https://smarter.poker/start/bar-league', {
        margin: 3,
        pixelSize: 132,
        darkColor: '#060d1a',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, []);

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qTitle = typeof router.query.title === 'string' ? router.query.title.trim() : '';
    if (qTitle || qOrg) {
      setLeagueName((prev) => prev || qTitle || qOrg);
      setPreviewBannerLabel(qTitle || qOrg);
    }
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qPartner) setPartnerCode(qPartner);
    if (qCobrand) setCobrandVendorName((prev) => prev || qCobrand);
    const qPlayers = Number(router.query.players);
    const qTables = Number(router.query.tables);
    if (Number.isFinite(qPlayers) && qPlayers >= 6) {
      setAvgPlayersPerNight(Math.min(108, Math.round(qPlayers)));
    } else if (Number.isFinite(qTables) && qTables >= 1) {
      setAvgPlayersPerNight(Math.min(108, Math.round(qTables * 9)));
    }
    const qBuyIn = Number(router.query.buyIn);
    if (Number.isFinite(qBuyIn) && qBuyIn >= 10) {
      setNightlyBarGiftCard(Math.min(1000, Math.round(qBuyIn)));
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
            setLeagueName(String(src.organization_name || src.organizationName || src.event_title));
          }
          if (src.city) setCity(String(src.city));
          if (src.state) setStateCode(String(src.state).trim().toUpperCase().slice(0, 2));
          const clPlayers = Number(src.expected_players ?? src.max_seats ?? tc.avgPlayersPerNight);
          if (Number.isFinite(clPlayers) && clPlayers >= 6) setAvgPlayersPerNight(Math.min(108, Math.round(clPlayers)));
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
            if (savedTitle) setLeagueName(savedTitle);
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 6) {
              setAvgPlayersPerNight(Math.min(108, savedSeats));
            }
            if (body.table?.city) setCity((prev) => prev || body.table.city);
            if (body.table?.state) {
              setStateCode((prev) => prev || String(body.table.state).trim().toUpperCase().slice(0, 2));
            }
            if (body.table?.recurrenceRule) setRecurrenceRule(body.table.recurrenceRule);
            if (Number.isFinite(Number(body.seatsTaken)) && Number(body.seatsTaken) >= 0) {
              setLiveConfirmedCount(Number(body.seatsTaken));
            }
            if (Number.isFinite(Number(body.waitlistCount)) && Number(body.waitlistCount) >= 0) {
              setLiveWaitlistCount(Number(body.waitlistCount));
            }
            const rawSeats = Array.isArray(body.liveClock?.seat_assignments)
              ? body.liveClock.seat_assignments
              : [];
            if (rawSeats.length > 0) {
              setLiveRosterFirstNames(
                rawSeats
                  .map((s) => String(s?.displayName || '').trim().split(/\s+/)[0])
                  .filter(Boolean)
                  .slice(0, 8)
              );
            }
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
    router.query.buyIn,
    router.query.format,
    router.query.partner,
    router.query.cobrand,
    router.query.clone,
    router.query.ct,
  ]);

  const plan = useMemo(
    () =>
      calculateBarLeaguePlan({
        venuesCount,
        nightsPerWeek,
        avgPlayersPerNight,
        seasonWeeks,
        nightlyBarGiftCard,
        championshipPrizePool,
        avgPatronSpendUsd,
      }),
    [
      venuesCount,
      nightsPerWeek,
      avgPlayersPerNight,
      seasonWeeks,
      nightlyBarGiftCard,
      championshipPrizePool,
      avgPatronSpendUsd,
    ]
  );

  const activeBlindLevels =
    hydratedBlindLevels && hydratedBlindLevels.length > 0
      ? hydratedBlindLevels
      : plan.blindLevels;

  const parsedFlyerStructure = useMemo(
    () => parseTournamentStructureText(flyerRawText),
    [flyerRawText]
  );

  const handleApplyFlyerStructure = () => {
    const clockLevels = convertImportedLevelsToClockBlinds(parsedFlyerStructure);
    if (clockLevels.length === 0) return;
    setHydratedBlindLevels(clockLevels);
    if (parsedFlyerStructure.buyInDollars) {
      setNightlyBarGiftCard(Math.min(2000, Math.max(0, Math.round(parsedFlyerStructure.buyInDollars))));
    }
    setImportedStructureMeta({
      summaryLabel: parsedFlyerStructure.summaryLabel,
      buyInDollars: parsedFlyerStructure.buyInDollars,
      guaranteeDollars: parsedFlyerStructure.guaranteeDollars,
      startingChips: parsedFlyerStructure.startingChips,
      payoutPercentages: parsedFlyerStructure.payoutPercentages,
      parsedLevelCount: parsedFlyerStructure.parsedLevelCount,
    });
    if (unlocked && tableCode && captureToken) {
      fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captureToken,
          tableCode,
          eventTitle: leagueName.trim() || 'Pub Poker Season League',
          blindStructure: clockLevels,
          blind_structure: clockLevels,
        }),
      }).catch(() => {});
    }
  };

  const activeCode = tableCode || 'BL-PUB01';

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=qr_tent`,
        {
          margin: 3,
          pixelSize: 156,
          darkColor: '#070b14',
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
        title: leagueName.trim() || 'Tuesday Night Pub Poker League',
        seatsTaken: 1,
        maxSeats: plan.avgPlayersPerNight,
      }),
    [activeCode, leagueName, plan.avgPlayersPerNight]
  );

  useEffect(() => {
    if (!unlocked || !tableCode) return undefined;
    let cancelled = false;
    fetch(`/api/growth/clock-sync?code=${encodeURIComponent(tableCode)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body?.ok) return;
        if (Number.isFinite(Number(body.seatsTaken)) && Number(body.seatsTaken) >= 0) {
          setLiveConfirmedCount(Number(body.seatsTaken));
        }
        const seats = Array.isArray(body.clock?.seat_assignments)
          ? body.clock.seat_assignments
          : Array.isArray(body.clock?.seatAssignments)
            ? body.clock.seatAssignments
            : [];
        if (seats.length > 0) {
          setLiveRosterFirstNames(
            seats
              .map((s) => String(s?.displayName || '').trim().split(/\s+/)[0])
              .filter(Boolean)
              .slice(0, 8)
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [unlocked, tableCode]);

  const rollCallBlast = useMemo(() => {
    const codeForLink = tableCode || activeCode;
    const titleStr = leagueName.trim() || 'Tuesday Night Pub Poker League';
    const safeMax = Math.max(2, Number(plan.avgPlayersPerNight || 28));
    const confirmedCount = Math.max(0, Number(liveConfirmedCount || 0));
    const seatsRemaining = Math.max(0, safeMax - confirmedCount);
    const rsvpUrl = `https://smarter.poker/table-scan/${encodeURIComponent(codeForLink)}?rsvp=confirmed`;
    const namesPart = liveRosterFirstNames.length > 0 ? ` (${liveRosterFirstNames.join(', ')})` : '';
    const openPart =
      seatsRemaining > 0
        ? `${seatsRemaining} Open Seats Remaining`
        : `League Full - Waitlist Active (${liveWaitlistCount} Waiting)`;
    const waitlistPart =
      seatsRemaining > 0 && liveWaitlistCount > 0 ? ` | Waitlist: ${liveWaitlistCount}` : '';
    const text = `Tonight's Live Roster Roll-Call: ${titleStr} (${codeForLink})\nConfirmed: ${confirmedCount}/${safeMax}${namesPart} | ${openPart}${waitlistPart}\n1-Tap Seat Confirmation: ${rsvpUrl}`;
    return {
      confirmedCount,
      seatsRemaining,
      rsvpUrl,
      text,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
    };
  }, [tableCode, activeCode, leagueName, plan.avgPlayersPerNight, liveConfirmedCount, liveRosterFirstNames, liveWaitlistCount]);

  const handleCopyRollCallBlast = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rollCallBlast.text);
        setCopiedRollCallBlast(true);
        window.setTimeout(() => setCopiedRollCallBlast(false), 2600);
      }
    } catch {
      /* ignore */
    }
  };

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
          vertical: 'bar_leagues',
          roleType: 'bar_league_director',
          organizationName: leagueName.trim() || undefined,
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
          maxSeats: plan.avgPlayersPerNight,
          language: lang,
          landingPath: router.asPath || '/start/bar-league',
          ...utms,
          toolConfig: {
            venuesCount: plan.venuesCount,
            nightsPerWeek: plan.nightsPerWeek,
            avgPlayersPerNight: plan.avgPlayersPerNight,
            seasonWeeks: plan.seasonWeeks,
            nightlyBarGiftCard: plan.nightlyBarGiftCard,
            championshipPrizePool: plan.championshipPrizePool,
            avgPatronSpendUsd: plan.avgPatronSpendUsd,
            estimatedSeasonBarRevenue: plan.estimatedSeasonBarRevenue,
            cobrandVendorName: cobrandVendorName.trim() || null,
            blindLevels: activeBlindLevels,
            importedStructure: importedStructureMeta || null,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(data.error || 'Please Enter A Valid League Director Email Or Mobile Number.');
        return;
      }
      const nextToken = data.captureToken || '';
      const nextCode = data.tableCode || '';
      setCaptureToken(nextToken);
      setTableCode(nextCode);
      setUnlocked(true);
      if (typeof window !== 'undefined' && nextToken && nextCode) {
        try {
          window.localStorage.setItem(`sp_host_token_${nextCode}`, nextToken);
        } catch {
          /* ignore */
        }
      }
    } catch {
      setStep1Error('Network Error Unlocking Bar League Suite.');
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
          roleType: 'bar_league_director',
          displayName,
          organizationName: leagueName.trim() || 'Pub Poker Season League',
          city,
          state: stateCode,
          isPublicLeague,
          circuitCode: normalizedCircuit || undefined,
          leagueCity: city || undefined,
          leagueState: stateCode || undefined,
          qualifyingSpots: safeCutline,
          tableCount: plan.tablesPerNight,
          expectedPlayers: plan.avgPlayersPerNight,
          durationHours: 2.5,
          recurrenceRule: recurrenceRule || 'weekly',
          maxSeats: plan.avgPlayersPerNight,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            venuesCount: plan.venuesCount,
            nightsPerWeek: plan.nightsPerWeek,
            avgPlayersPerNight: plan.avgPlayersPerNight,
            seasonWeeks: plan.seasonWeeks,
            estimatedSeasonBarRevenue: plan.estimatedSeasonBarRevenue,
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
        setStep2Error(data.error || 'Could Not Save Bar League Venue Profile.');
        return;
      }
      const syncedCode = data.tableCode || tableCode;
      if (data.tableCode) {
        setTableCode(data.tableCode);
        if (typeof window !== 'undefined' && captureToken) {
          try {
            window.localStorage.setItem(`sp_host_token_${data.tableCode}`, captureToken);
          } catch {
            /* ignore */
          }
        }
      }
      if (syncedCode) {
        fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            captureToken,
            tableCode: syncedCode,
            eventTitle: leagueName.trim() || 'Pub Poker Season League',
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
      setStep2Error('Connection Error Saving Bar League Details.');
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

  const pageTitle = tr(
    'Free Bar & Pub Poker League Software | Smarter.Poker',
    'Software Gratis Para Ligas De Poker En Bares | Smarter.Poker',
    'Software Gratis Para Ligas De Poker Em Bares | Smarter.Poker'
  );
  const pageDesc = tr(
    'Run Free 2.5-Hour Bar And Pub Poker Leagues With 4K Smart TV Blind Clocks, Door QR Seat Check-Ins, Bar Manager F&B Revenue Projections, And Multi-Week Season Standings.',
    'Organiza Ligas De Poker En Bares Con Reloj De 2.5 Horas Para TV, Check-In QR En Puerta, Proyeccion De Consumo Para El Bar Y Ranking De Temporada.',
    'Organize Ligas De Poker Em Bares Com Relogio De 2.5 Horas Na TV, Check-In QR, Projecao De Receita Para O Bar E Ranking De Temporada.'
  );

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker Free Bar & Pub Poker League Suite',
        description: pageDesc,
        canonicalPath: '/start/bar-league',
        faqs: BAR_FAQS,
      }),
    [pageDesc]
  );

  const roiMultiple =
    plan.totalSeasonPrizeCost > 0
      ? Math.round((plan.estimatedSeasonBarRevenue / plan.totalSeasonPrizeCost) * 10) / 10
      : 0;

  return (
    <>
      <GrowthConversionBridge />
      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(56, 189, 248, 0.15), transparent 44%), radial-gradient(circle at top right, rgba(56, 189, 248, 0.13), transparent 42%), #070b14',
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
              <span>{tr('<- All 7 Poker Event Verticals', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}</span>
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
              <Link
                href="/start/casino-vendor"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '42px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.38)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontSize: '13px',
                  fontWeight: 800,
                }}
              >
                Multi-Table Fleet Sizing
              </Link>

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

          {/* HERO */}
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
                background: 'rgba(56, 189, 248, 0.15)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                color: '#5cc8fb',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              {tr(
                'No-Cost Pub, Sports Bar & Brewery Poker League OS',
                'Suite Sin Costo Para Ligas De Poker En Bares',
                'Suite Sem Custo Para Ligas De Poker Em Bares'
              )}
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {tr(
                'Free 2.5-Hour Bar Poker Blind Clock, Door QR Check-In & Season Leaderboard',
                'Reloj De 2.5 Horas Para Bares, Check-In QR Y Ranking De Temporada',
                'Relogio De 2.5 Horas Para Bares, Check-In QR E Ranking De Temporada'
              )}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '820px' }}>
              {tr(
                'Pitch Sports Bars With Real Food & Beverage Tab Projections, Cast A 4K TV Blind Clock With Rotating Sponsor Signage, And Track Multi-Week Season Points Automatically.',
                'Presenta Proyecciones De Ventas De Alimentos Y Bebidas A Gerentes De Bares, Proyecta El Reloj En TV 4K Y Calcula El Ranking De Temporada.',
                'Apresente Projecoes De Consumo Para Donos De Bares, Exiba O Relogio Em TV 4K E Acompanhe O Ranking Da Temporada Automaticamente.'
              )}
            </p>
          </section>

          {/* BAR MANAGER F&B REVENUE PROJECTION PITCH CARD */}
          <section
            aria-label="Bar Manager Food And Beverage Revenue Pitch Card"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
              gap: '14px',
              marginBottom: '22px',
            }}
          >
            <div
              style={{
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                Projected Season Bar F&B Sales
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.estimatedSeasonBarRevenue.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '3px' }}>
                {`${plan.totalPlayerCheckIns.toLocaleString()} Check-Ins x $${plan.avgPatronSpendUsd} Avg Tab`}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                Estimated Nightly Bar Ring
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.estimatedNightlyBarSales.toLocaleString()} / Night`}
              </div>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '3px' }}>
                {`${plan.avgPlayersPerNight} Patrons Across ${plan.tablesPerNight} Tables`}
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
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                Season Gift Card & Prize Budget
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                {`$${plan.totalSeasonPrizeCost.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12px', color: '#5cc8fb', fontWeight: 800, marginTop: '3px' }}>
                {roiMultiple > 0 ? `${roiMultiple}x Gross Bar Tab Return Vs. Prizes` : 'No-Cost Pub Poker Format'}
              </div>
            </div>
          </section>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 285px), 1fr))',
              gap: '22px',
              alignItems: 'start',
            }}
          >
            {/* LEFT: INTERACTIVE BAR LEAGUE & F&B REVENUE PLANNER */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '22px',
                display: 'grid',
                gap: '14px',
              }}
            >
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800 }}>
                1. Configure Venue Schedule & Bar Manager Revenue Pitch
              </h2>

              <div>
                <label htmlFor="bl-name" style={{ display: 'block', fontSize: '13px', fontWeight: 800, color: '#38bdf8', marginBottom: '5px' }}>
                  Bar Poker League Or Host Tavern Name
                </label>
                <input
                  id="bl-name"
                  type="text"
                  value={leagueName}
                  onChange={(e) => setLeagueName(e.target.value)}
                  placeholder="Lone Star Craft House Poker League"
                  style={{
                    width: '100%',
                    minHeight: '46px',
                    borderRadius: '12px',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 14px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    <label htmlFor="bl-venues">Host Bar Venues</label>
                    <span style={{ color: '#5cc8fb', fontWeight: 900 }}>{plan.venuesCount}</span>
                  </div>
                  <input
                    id="bl-venues"
                    type="range"
                    min="1"
                    max="25"
                    value={venuesCount}
                    onChange={(e) => setVenuesCount(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    <label htmlFor="bl-nights">Nights / Week</label>
                    <span style={{ color: '#38bdf8', fontWeight: 900 }}>{plan.nightsPerWeek}</span>
                  </div>
                  <input
                    id="bl-nights"
                    type="range"
                    min="1"
                    max="7"
                    value={nightsPerWeek}
                    onChange={(e) => setNightsPerWeek(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#00d4ff', cursor: 'pointer' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    <label htmlFor="bl-players">Players / Night</label>
                    <span style={{ color: '#5cc8fb', fontWeight: 900 }}>
                      {`${plan.avgPlayersPerNight} (${plan.tablesPerNight}T)`}
                    </span>
                  </div>
                  <input
                    id="bl-players"
                    type="range"
                    min="9"
                    max="108"
                    step="3"
                    value={avgPlayersPerNight}
                    onChange={(e) => setAvgPlayersPerNight(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    <label htmlFor="bl-weeks">Season Weeks</label>
                    <span style={{ color: '#38bdf8', fontWeight: 900 }}>{`${plan.seasonWeeks} Wks`}</span>
                  </div>
                  <input
                    id="bl-weeks"
                    type="range"
                    min="4"
                    max="26"
                    value={seasonWeeks}
                    onChange={(e) => setSeasonWeeks(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#00d4ff', cursor: 'pointer' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label htmlFor="bl-spend" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    Avg Bar Tab ($)
                  </label>
                  <input
                    id="bl-spend"
                    type="number"
                    min="10"
                    max="250"
                    value={avgPatronSpendUsd}
                    onChange={(e) => setAvgPatronSpendUsd(Number(e.target.value))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#070b14',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="bl-gift" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    Nightly Tab Prize ($)
                  </label>
                  <input
                    id="bl-gift"
                    type="number"
                    min="0"
                    max="2000"
                    value={nightlyBarGiftCard}
                    onChange={(e) => setNightlyBarGiftCard(Number(e.target.value))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#070b14',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="bl-champ" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    Season Finale ($)
                  </label>
                  <input
                    id="bl-champ"
                    type="number"
                    min="0"
                    max="50000"
                    value={championshipPrizePool}
                    onChange={(e) => setChampionshipPrizePool(Number(e.target.value))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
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

              {/* INSTANT FLYER / BLIND SHEET IMPORTER (15-SEC AUTO-SETUP) */}
              <div
                data-testid="structure-flyer-importer-panel"
                style={{
                  background: '#070b14',
                  border: '1px solid rgba(56, 189, 248, 0.38)',
                  borderRadius: '14px',
                  padding: '14px',
                  display: 'grid',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                      Instant Pub Structure Importer
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                      Paste Flyer Or Blind Sheet (15-Sec Auto-Setup)
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="toggle-flyer-importer-btn"
                    aria-expanded={flyerImporterOpen}
                    onClick={() => setFlyerImporterOpen((v) => !v)}
                    style={{
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '9px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: flyerImporterOpen ? '#1d4ed8' : '#0c192e',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {flyerImporterOpen ? 'Hide Importer' : 'Open Flyer Importer'}
                  </button>
                </div>

                {importedStructureMeta ? (
                  <div
                    role="status"
                    data-testid="imported-structure-active-badge"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '9px',
                      background: 'rgba(56, 189, 248, 0.16)',
                      border: '1px solid #38bdf8',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      color: '#5cc8fb',
                    }}
                  >
                    <span>{`Custom Structure Active: ${importedStructureMeta.summaryLabel}`}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setHydratedBlindLevels(null);
                        setImportedStructureMeta(null);
                      }}
                      style={{
                        minHeight: '30px',
                        padding: '0 10px',
                        borderRadius: '6px',
                        border: '1px solid rgba(148, 184, 224, 0.35)',
                        background: '#070b14',
                        color: '#cbd5e1',
                        fontWeight: 700,
                        fontSize: '11.5px',
                        cursor: 'pointer',
                      }}
                    >
                      Reset Default
                    </button>
                  </div>
                ) : null}

                {flyerImporterOpen ? (
                  <div style={{ display: 'grid', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                        Paste Any League Flyer, TD Blind Schedule, Or CSV Sheet
                      </span>
                      <button
                        type="button"
                        data-testid="load-sample-flyer-btn"
                        onClick={() => setFlyerRawText(SAMPLE_BAR_FLYER_TEXT)}
                        style={{
                          minHeight: '32px',
                          padding: '0 10px',
                          borderRadius: '7px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: 'rgba(56, 189, 248, 0.14)',
                          color: '#5cc8fb',
                          fontWeight: 800,
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        Load Sample Flyer
                      </button>
                    </div>

                    <textarea
                      rows={5}
                      data-testid="flyer-importer-textarea"
                      value={flyerRawText}
                      onChange={(e) => setFlyerRawText(e.target.value)}
                      placeholder={'Level 1: 100/200 - 15 min\n200 / 400 (400) 15m\nBreak 10 min\n1st 50%, 2nd 30%, 3rd 20%'}
                      aria-label="Paste Bar League Flyer Or Blind Sheet"
                      style={{
                        width: '100%',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 184, 224, 0.3)',
                        background: '#111827',
                        color: '#f8fafc',
                        padding: '10px 12px',
                        fontSize: '13.5px',
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        boxSizing: 'border-box',
                      }}
                    />

                    {flyerRawText.trim() ? (
                      <div
                        data-testid="flyer-importer-preview"
                        style={{
                          background: '#111827',
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          borderRadius: '10px',
                          padding: '10px 12px',
                          display: 'grid',
                          gap: '8px',
                        }}
                      >
                        <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                          {parsedFlyerStructure.summaryLabel}
                        </div>
                        {parsedFlyerStructure.levels.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {parsedFlyerStructure.levels.slice(0, 8).map((item, idx) => (
                              <span
                                key={`bl-imp-${idx}`}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '6px',
                                  background: item.isBreak ? 'rgba(56, 189, 248, 0.16)' : 'rgba(244, 248, 255, 0.14)',
                                  border: item.isBreak ? '1px solid #38bdf8' : '1px solid rgba(244, 248, 255, 0.4)',
                                  color: item.isBreak ? '#38bdf8' : '#e2e8f0',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                }}
                              >
                                {item.isBreak
                                  ? `Break (${item.durationMinutes}m)`
                                  : `L${item.level}: ${item.smallBlind}/${item.bigBlind}${item.bigBlindAnte ? ` (${item.bigBlindAnte})` : ''} ${item.durationMinutes}m`}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <button
                          type="button"
                          data-testid="apply-imported-structure-btn"
                          disabled={parsedFlyerStructure.parsedLevelCount === 0}
                          onClick={handleApplyFlyerStructure}
                          style={{
                            minHeight: '42px',
                            borderRadius: '10px',
                            border: 'none',
                            background: parsedFlyerStructure.parsedLevelCount > 0 ? '#38bdf8' : '#1e293b',
                            color: parsedFlyerStructure.parsedLevelCount > 0 ? '#070b14' : '#64748b',
                            fontWeight: 900,
                            fontSize: '13.5px',
                            cursor: parsedFlyerStructure.parsedLevelCount > 0 ? 'pointer' : 'not-allowed',
                          }}
                        >
                          Apply Structure To Live 4K Clock
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* 2.5-HOUR PUB BLIND SCHEDULE + POINTS PREVIEW */}
              <div
                style={{
                  background: '#070b14',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '14px',
                  padding: '14px',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#5cc8fb', marginBottom: '8px' }}>
                  {`2.5-Hour Fast Pub Blind Structure (${activeBlindLevels.length} Levels x ${plan.levelMinutes}m)`}
                </div>
                <div style={{ maxHeight: '165px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px' }}>Lvl</th>
                        <th style={{ padding: '6px 8px' }}>SB / BB</th>
                        <th style={{ padding: '6px 8px' }}>BBA</th>
                        <th style={{ padding: '6px 8px' }}>Min</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeBlindLevels.map((lvl) => (
                        <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '6px 8px', fontWeight: 800, color: '#5cc8fb' }}>{lvl.level}</td>
                          <td style={{ padding: '6px 8px', fontWeight: 700 }}>
                            {`${lvl.smallBlind.toLocaleString()} / ${lvl.bigBlind.toLocaleString()}`}
                          </td>
                          <td style={{ padding: '6px 8px', color: '#cbd5e1' }}>
                            {lvl.ante ? lvl.ante.toLocaleString() : '-'}
                          </td>
                          <td style={{ padding: '6px 8px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE + DIRECT LAUNCH LINKS */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(56, 189, 248, 0.4)',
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
                    STEP 1 OF 2 | FREE BAR LEAGUE UNLOCK
                  </div>

                  <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                    Launch 4K Bar TV Clock, Door QR Check-In & Season Leaderboard
                  </h2>

                  <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    Save Your 2.5-Hour Pub Blind Schedule, Enable Wireless Host Remote Control On Your Phone, And Print Numbered QR Table-Tents For Every Bar Table.
                  </p>

                  <GrowthFastUnlockBar
                    vertical="bar_leagues"
                    roleType="bar_league_director"
                    lang={lang}
                    buildExtraPayload={() => ({
                      organizationName: leagueName.trim() || undefined,
                      city: city || undefined,
                      state: stateCode || undefined,
                      maxSeats: plan.avgPlayersPerNight,
                      ref: typeof router.query.ref === 'string' ? router.query.ref : undefined,
                      refPlayer:
                        typeof router.query.ref_player === 'string' && router.query.ref_player.trim()
                          ? router.query.ref_player.trim()
                          : undefined,
                      refHandle:
                        typeof router.query.ref_handle === 'string' && router.query.ref_handle.trim()
                          ? router.query.ref_handle.trim()
                          : undefined,
                      dealerReferralCode: typeof router.query.dealer === 'string' ? router.query.dealer : '',
                      creatorReferralCode: typeof router.query.creator === 'string' ? router.query.creator : undefined,
                      landingPath: router.asPath || '/start/bar-league',
                      ...resolveGrowthAttributionUtms({
                        query: router.query,
                        firstTouch: firstTouchMetadata(),
                      }),
                      toolConfig: {
                        venuesCount: plan.venuesCount,
                        nightsPerWeek: plan.nightsPerWeek,
                        avgPlayersPerNight: plan.avgPlayersPerNight,
                        seasonWeeks: plan.seasonWeeks,
                        avgPatronSpendUsd: plan.avgPatronSpendUsd,
                        estimatedSeasonBarRevenue: plan.estimatedSeasonBarRevenue,
                        blindLevels: activeBlindLevels,
                      },
                    })}
                    onGeoDetected={({ city: gCity, state: gState }) => {
                      if (gCity) setCity((prev) => prev || gCity);
                      if (gState) setStateCode((prev) => prev || gState);
                    }}
                    onFastUnlocked={(data, seed) => {
                      const nextToken = data.captureToken || '';
                      const nextCode = data.tableCode || '';
                      setCaptureToken(nextToken);
                      setTableCode(nextCode);
                      if (seed.email && !email) setEmail(seed.email);
                      if (seed.displayName && !displayName) setDisplayName(seed.displayName);
                      setUnlocked(true);
                      if (typeof window !== 'undefined' && nextToken && nextCode) {
                        try {
                          window.localStorage.setItem(`sp_host_token_${nextCode}`, nextToken);
                        } catch {
                          /* ignore */
                        }
                      }
                    }}
                  />

                  {step1Error && (
                    <div
                      role="alert"
                      style={{
                        background: 'rgba(248, 113, 113, 0.14)',
                        border: '1px solid #f87171',
                        color: '#f87171',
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
                      <label htmlFor="bl-email" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        League Director Or Bar Manager Email
                      </label>
                      <input
                        id="bl-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Director@PubPokerLeague.com"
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
                      <label htmlFor="bl-phone" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Or Mobile Number (For SMS Player Check-In Alerts)
                      </label>
                      <input
                        id="bl-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 432-1098"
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
                        minHeight: '46px',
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
                      <span>Send Me SMS League Check-In And Waitlist Alerts (Reply STOP To Opt Out)</span>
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
                      {step1Loading ? 'Provisioning Bar League...' : 'Unlock Free Bar League TV Clock & Standings'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'grid', gap: '16px' }}>
                  <div
                    style={{
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      borderRadius: '16px',
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                      {`BAR LEAGUE CODE LIVE | ${tableCode}`}
                    </div>
                    <h3 style={{ margin: '4px 0 12px', fontSize: '18px', fontWeight: 900 }}>
                      Your 4K TV Display, Wireless Remote & Season Standings Are Ready
                    </h3>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '14px' }}>
                      {qrSvg && (
                        <div
                          style={{ background: '#ffffff', padding: '8px', borderRadius: '12px', lineHeight: 0 }}
                          dangerouslySetInnerHTML={{ __html: qrSvg }}
                        />
                      )}
                      <div style={{ flex: 1, minWidth: '180px', display: 'grid', gap: '8px' }}>
                        <Link
                          href={`/tv/${encodeURIComponent(tableCode)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '44px',
                            borderRadius: '10px',
                            background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                            color: '#070b14',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '13.5px',
                          }}
                        >
                          Open 4K Bar TV Clock Display
                        </Link>

                        <Link
                          href={`/league/${encodeURIComponent(tableCode)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '44px',
                            borderRadius: '10px',
                            background: 'rgba(56, 189, 248, 0.2)',
                            border: '1px solid #38bdf8',
                            color: '#5cc8fb',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '13.5px',
                          }}
                        >
                          Open Season Points Leaderboard
                        </Link>

                        <Link
                          href={`/table-tent/${encodeURIComponent(tableCode)}?tables=${plan.tablesPerNight}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '44px',
                            borderRadius: '10px',
                            background: '#070b14',
                            border: '1px solid rgba(255, 255, 255, 0.18)',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13px',
                          }}
                        >
                          {`Print Tables 1 To ${plan.tablesPerNight} QR Tent Packet`}
                        </Link>

                        <Link
                          href={`/table-scan/${encodeURIComponent(tableCode)}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '44px',
                            borderRadius: '10px',
                            background: '#070b14',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            color: '#38bdf8',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13px',
                          }}
                        >
                          Open Mobile Wireless Host Remote
                        </Link>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      <a
                        href={inviteLinks.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          minHeight: '40px',
                          padding: '0 14px',
                          borderRadius: '8px',
                          background: '#38bdf8',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '13px',
                        }}
                      >
                        Share On WhatsApp
                      </a>
                      <a
                        href={inviteLinks.smsShareUrl}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          minHeight: '40px',
                          padding: '0 14px',
                          borderRadius: '8px',
                          background: '#00d4ff',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '13px',
                        }}
                      >
                        Share Via SMS
                      </a>

                      {tableCode ? (
                        <a
                          href={`/api/calendar/charity-event.ics?code=${encodeURIComponent(tableCode)}&recurrence=weekly`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minHeight: '40px',
                            padding: '0 14px',
                            borderRadius: '8px',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: '#081121',
                            color: '#38bdf8',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '13px',
                          }}
                        >
                          {'Add Game Night To Calendar (.ics)'}
                        </a>
                      ) : null}
                    </div>

                    {tableCode ? (
                      <div
                        data-testid="live-rollcall-blast-card"
                        style={{
                          marginTop: '14px',
                          background: '#081121',
                          border: '1px solid rgba(56, 189, 248, 0.38)',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          display: 'grid',
                          gap: '8px',
                          minWidth: 0,
                          maxWidth: '100%',
                        }}
                      >
                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 900, color: '#38bdf8' }}>
                            {"Tonight's Live Roster Roll-Call Blast"}
                          </span>
                          <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8' }}>
                            {`${rollCallBlast.confirmedCount} Confirmed · ${rollCallBlast.seatsRemaining} Open`}
                          </span>
                        </div>
                        <pre
                          style={{
                            margin: 0,
                            padding: '8px 10px',
                            borderRadius: '8px',
                            background: '#060d1a',
                            border: '1px solid rgba(148, 184, 224, 0.2)',
                            color: '#cbd5e1',
                            fontSize: '12px',
                            lineHeight: 1.45,
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                          }}
                        >
                          {rollCallBlast.text}
                        </pre>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => void handleCopyRollCallBlast()}
                            style={{
                              minHeight: '40px',
                              padding: '0 14px',
                              borderRadius: '8px',
                              border: '1px solid rgba(56, 189, 248, 0.45)',
                              background: '#1d4ed8',
                              color: '#f8fafc',
                              fontWeight: 900,
                              fontSize: '12.5px',
                              cursor: 'pointer',
                            }}
                          >
                            {copiedRollCallBlast ? 'Roll-Call Blast Copied!' : 'Copy Live Roll-Call Blast'}
                          </button>
                          <a
                            href={rollCallBlast.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '40px',
                              padding: '0 14px',
                              borderRadius: '8px',
                              background: '#38bdf8',
                              color: '#060d1a',
                              textDecoration: 'none',
                              fontWeight: 900,
                              fontSize: '12.5px',
                            }}
                          >
                            Send To WhatsApp Group
                          </a>
                        </div>
                      </div>
                    ) : null}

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

                  {/* STEP 2 VENUE ENRICHMENT */}
                  <form onSubmit={handleStep2Submit} style={{ display: 'grid', gap: '10px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                      Step 2 Of 2 | Host Venue & Director Profile
                    </div>
                    {step2Error && (
                      <div style={{ color: '#f87171', fontSize: '13px', fontWeight: 700 }}>{step2Error}</div>
                    )}
                    {step2Saved && (
                      <div style={{ color: '#5cc8fb', fontSize: '13px', fontWeight: 800 }}>
                        Bar League Director & Venue Schedule Saved!
                      </div>
                    )}
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Tournament Director Name"
                      aria-label="Tournament Director Name"
                      style={{
                        minHeight: '44px',
                        borderRadius: '10px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 12px',
                        fontSize: '16px',
                      }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 0.8fr)', gap: '8px' }}>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="League City"
                        aria-label="League City"
                        style={{
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 12px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                          width: '100%',
                        }}
                      />
                      <input
                        type="text"
                        value={stateCode}
                        onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                        placeholder="State"
                        aria-label="League State"
                        style={{
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 12px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                          width: '100%',
                        }}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '8px' }}>
                      <input
                        type="text"
                        value={circuitCode}
                        onChange={(e) => setCircuitCode(e.target.value.toUpperCase())}
                        placeholder="Regional Circuit (CIRCUIT-ATX1)"
                        aria-label="Regional Circuit Code"
                        style={{
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 12px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                          width: '100%',
                        }}
                      />

                      <select
                        value={qualifyingSpots}
                        onChange={(e) => setQualifyingSpots(Number(e.target.value) || 9)}
                        aria-label="Season Playoff Cutline"
                        style={{
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 10px',
                          fontSize: '16px',
                          fontWeight: 700,
                          boxSizing: 'border-box',
                          width: '100%',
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
                      <span>List League In Public Leagues Directory With Live Standings</span>
                    </label>
                    <button
                      type="submit"
                      disabled={step2Loading}
                      style={{
                        minHeight: '46px',
                        borderRadius: '12px',
                        border: 'none',
                        background: '#00d4ff',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '14.5px',
                        cursor: step2Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step2Loading ? 'Saving...' : 'Save Bar League Venue Profile'}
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
                          placeholder={'1. Mike R - 420 pts, 3 wins\n2. Sarah C - 385 pts, 2 wins'}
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

          {/* DELIVERABLE #18: 1-CLICK PRINTABLE BAR OWNER F&B REVENUE PROPOSAL SHEET */}
          <style>{`
            @media print {
              body { background: #ffffff !important; color: #060d1a !important; }
              .sp-bar-proposal-sheet {
                background: #ffffff !important;
                color: #060d1a !important;
                border: 2px solid #060d1a !important;
                box-shadow: none !important;
              }
              .sp-no-print { display: none !important; }
            }
          `}</style>
          <section
            style={{
              marginTop: '24px',
              background: '#081121',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              borderRadius: '18px',
              padding: '20px 22px',
            }}
          >
            <div
              className="sp-no-print"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  B2B Venue Pitch One-Pager
                </div>
                <h2 style={{ margin: '4px 0 0', fontSize: '19px', fontWeight: 900 }}>
                  Bar Owner F&amp;B Revenue Proposal Sheet
                </h2>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowProposalSheet((prev) => !prev)}
                  style={{
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: showProposalSheet ? '#1d4ed8' : '#0c192e',
                    color: '#f8fafc',
                    fontWeight: 800,
                    fontSize: '13.5px',
                    cursor: 'pointer',
                  }}
                >
                  {showProposalSheet ? 'Hide Bar Owner Revenue Proposal' : 'Print Bar Owner Revenue Proposal'}
                </button>

                {showProposalSheet ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined' && typeof window.print === 'function') {
                        window.print();
                      }
                    }}
                    style={{
                      minHeight: '44px',
                      padding: '0 18px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Print Or Save Proposal PDF
                  </button>
                ) : null}
              </div>
            </div>

            {showProposalSheet ? (
              <div
                className="sp-bar-proposal-sheet"
                data-testid="bar-owner-proposal-sheet"
                style={{
                  marginTop: '16px',
                  background: '#0c192e',
                  border: '1px solid rgba(148, 184, 224, 0.34)',
                  borderRadius: '14px',
                  padding: '22px',
                  display: 'grid',
                  gap: '16px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '14px',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.24)',
                    paddingBottom: '14px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                      Weeknight Sports Bar &amp; Tavern Partnership Proposal
                    </div>
                    <h3 style={{ margin: '4px 0', fontSize: '22px', fontWeight: 900 }}>
                      {leagueName.trim() || 'Free Weeknight Pub Poker League Proposal'}
                    </h3>
                    <div style={{ fontSize: '13.5px', color: '#cbd5e1' }}>
                      {`Prepared For Tuesday / Wednesday Slow-Night F&B Lift${city ? ` · ${city}${stateCode ? `, ${stateCode}` : ''}` : ''}`}
                    </div>
                  </div>

                  {proposalQrSvg ? (
                    <div
                      style={{
                        background: '#ffffff',
                        padding: '6px',
                        borderRadius: '10px',
                        lineHeight: 0,
                      }}
                      dangerouslySetInnerHTML={{ __html: proposalQrSvg }}
                    />
                  ) : null}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                    gap: '12px',
                  }}
                >
                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>Projected Tuesday / Wednesday Players</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                      {`${plan.avgPlayersPerNight} Seated Patrons`}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>2.5-Hour Seated Dwell Time</div>
                  </div>

                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>Average Patron Food &amp; Drink Tab</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                      {`$${plan.avgPatronSpendUsd} / Player`}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                      {`$${plan.estimatedNightlyBarSales.toLocaleString()} Estimated Nightly Bar Sales`}
                    </div>
                  </div>

                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>8-Week Bar Revenue Lift</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                      {`$${(plan.estimatedNightlyBarSales * plan.nightsPerWeek * 8).toLocaleString()}`}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                      {`$${plan.estimatedSeasonBarRevenue.toLocaleString()} Across ${plan.seasonWeeks}-Week Season`}
                    </div>
                  </div>

                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>Venue Software &amp; Clock Cost</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>$0 Venue Cost</div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>Includes 4K TV Clock &amp; QR Check-In</div>
                  </div>
                </div>

                <div style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  <strong>How Free-To-Play Pub Poker Works:</strong>{' '}
                  {'Zero Entry Fee For Bar Patrons, Optional Bar Tab Gift Card For Top Finishers, Automated 4K HDMI / Smart-TV Blind Clock, Door QR Check-In, And Persistent Multi-Week Season Points Standings At https://smarter.poker/start/bar-league.'}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </>
  );
}
