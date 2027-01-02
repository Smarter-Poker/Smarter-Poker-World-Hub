import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { supabase } from '../../../lib/supabase';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import { settleHomeGameCashLedger } from '../../../lib/home-games/homeGameSolvers.mjs';
import { solveChop } from '../../../lib/poker/tools/chop-calculator.mjs';
import {
  announceBlindLevel,
  playBlindClockChime,
} from '../../../lib/growth/blindClockAudio.mjs';
import {
  buildClubArenaRescueUrl,
  buildGroupChatInviteLinks,
  buildGrowthToolJsonLd,
  calculateHomeGamePlan,
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import {
  convertImportedLevelsToClockBlinds,
  parseTournamentStructureText,
} from '../../../lib/growth/structureSheetImporter.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const SAMPLE_FLYER_TEXT = [
  '$150 Buy-In - $10,000 Guaranteed',
  '25,000 Starting Chips',
  'Level 1: 100/200 (200) 20m',
  'Level 2: 200/400 (400) 20m',
  'Level 3: 300/600 (600) 20m',
  'Break 10 min',
  'Level 4: 500/1000 (1000) 20m',
  'Level 5: 1000/2000 (2000) 20m',
  '1st 50%, 2nd 30%, 3rd 20%',
].join('\n');

const STORAGE_KEY = 'sp_hg_clock_v2';
const CHIP_DENOM_OPTIONS = [1, 5, 25, 100];
const GAME_OPTIONS = ['NLH', 'PLO', 'Mixed NLH / PLO', 'Short Deck'];
const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];
const RECURRENCE_OPTIONS = [
  { value: 'none', label: 'One-Time Poker Night' },
  { value: 'weekly', label: 'Weekly Regular Game' },
  { value: 'biweekly', label: 'Every Two Weeks (Biweekly)' },
  { value: 'monthly', label: 'Monthly League Night' },
];
const WEEKDAY_OPTIONS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

const HOME_GAME_FAQS = [
  {
    question: 'Does The Smarter.Poker Home Game Blind Clock Work Offline In Basements?',
    answer: 'Yes. Offline Basement Mode Automatically Saves Your Active Blind Level, Countdown Seconds, And Chip Structure Locally So Refreshing Or Losing Wi-Fi Never Resets Your Clock.',
  },
  {
    question: 'How Do Seated Players View The Synchronized Pocket Blind Clock On Their Phones?',
    answer: 'Players Scan Your TV Or Printable Table-Tent QR Code To Open A Live Synchronized Pocket Blind Clock And Confirm Their Seat In Seconds.',
  },
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function StartHomeGamePage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const hydratedStorageRef = useRef(false);
  const realtimeChannelRef = useRef(null);
  const realtimeCodeRef = useRef('');

  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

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
  const [syncStatus, setSyncStatus] = useState('');

  // Step 2 Enrichment & Recurring Schedule State
  const [displayName, setDisplayName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [preferredGame, setPreferredGame] = useState('NLH');
  const [recurrenceRule, setRecurrenceRule] = useState('weekly');
  const [recurrenceWeekday, setRecurrenceWeekday] = useState(5);
  const [maxSeats, setMaxSeats] = useState(9);
  const [seatsTaken, setSeatsTaken] = useState(1);
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  // Group-Chat Share & Roster Importer State
  const [discordCopied, setDiscordCopied] = useState(false);
  const [seatClaimCopied, setSeatClaimCopied] = useState(false);
  const [rosterText, setRosterText] = useState('');
  const [optedInConfirmed, setOptedInConfirmed] = useState(true);
  const [rosterImporting, setRosterImporting] = useState(false);
  const [rosterResult, setRosterResult] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [bragShareCopied, setBragShareCopied] = useState(false);
  const [liveRosterFirstNames, setLiveRosterFirstNames] = useState([]);
  const [liveWaitlistCount, setLiveWaitlistCount] = useState(0);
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
  const [hostRefCopied, setHostRefCopied] = useState(false);
  const [flyerImporterOpen, setFlyerImporterOpen] = useState(false);
  const [flyerRawText, setFlyerRawText] = useState('');
  const [importedStructureMeta, setImportedStructureMeta] = useState(null);
  const hydratedCodeRef = useRef('');
  const clonedKeyRef = useRef('');

  const handleImportMigratedStandings = async (e) => {
    e.preventDefault();
    const targetCode = tableCode || 'HG-LIVE01';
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

  // Rainout Rescue & Podium 9:16 Brag Card Modal State
  const [fillWithAiHorses, setFillWithAiHorses] = useState(true);
  const [rescueSynced, setRescueSynced] = useState(false);
  const [playerRescueClubUrl, setPlayerRescueClubUrl] = useState('');
  const [rescueBroadcastError, setRescueBroadcastError] = useState('');
  const [podiumModalOpen, setPodiumModalOpen] = useState(false);
  const [firstPlace, setFirstPlace] = useState('');
  const [secondPlace, setSecondPlace] = useState('');
  const [thirdPlace, setThirdPlace] = useState('');
  const [podiumSynced, setPodiumSynced] = useState(false);

  // Phase 3: Sound & Voice Chimes, Rebook Banner, Cash/Bomb-Pot Mode, and ICM Chop Drawer
  const [soundEnabled, setSoundEnabled] = useState(false);
  const soundEnabledRef = useRef(false);
  const langRef = useRef('en');
  const [rebookCode, setRebookCode] = useState('');
  const [gameMode, setGameMode] = useState('tournament');
  const [cashStakes, setCashStakes] = useState('$1 / $2 NLH');
  const [bombPotIntervalMinutes, setBombPotIntervalMinutes] = useState(20);
  const [cashLedgerPlayers, setCashLedgerPlayers] = useState([
    { name: 'Player 1', buyIn: 200, cashOut: 340 },
    { name: 'Player 2', buyIn: 200, cashOut: 110 },
    { name: 'Player 3', buyIn: 200, cashOut: 150 },
  ]);
  const [chopDrawerOpen, setChopDrawerOpen] = useState(false);
  const [chopPlayerCount, setChopPlayerCount] = useState(3);
  const [chopStacks, setChopStacks] = useState([220000, 150000, 90000, 55000, 40000, 25000]);
  const [chopPayouts, setChopPayouts] = useState([260, 140, 80, 40, 20, 10]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  // Hydrate Offline Basement Mode state on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          if (Number.isFinite(saved.players)) setPlayers(saved.players);
          if (Number.isFinite(saved.buyIn)) setBuyIn(saved.buyIn);
          if (Number.isFinite(saved.durationHours)) setDurationHours(saved.durationHours);
          if (CHIP_DENOM_OPTIONS.includes(saved.smallestChip)) setSmallestChip(saved.smallestChip);
          if (Number.isFinite(saved.rebuysExpected)) setRebuysExpected(saved.rebuysExpected);
          if (Number.isInteger(saved.levelIndex) && saved.levelIndex >= 0) {
            setCurrentLevelIdx(saved.levelIndex);
          }
          if (Number.isFinite(saved.secondsLeft) && saved.secondsLeft > 0) {
            setSecondsLeft(saved.secondsLeft);
          }
          const urlParams = new URLSearchParams(window.location.search || '');
          const incomingUrlCode = (urlParams.get('rebook') || urlParams.get('code') || '').trim().toUpperCase();
          const hasValidUrlCode = Boolean(incomingUrlCode && /^[A-Z0-9-]{4,20}$/i.test(incomingUrlCode));
          if (!hasValidUrlCode) {
            if (typeof saved.tableCode === 'string' && saved.tableCode) setTableCode(saved.tableCode);
            if (typeof saved.captureToken === 'string' && saved.captureToken) {
              setCaptureToken(saved.captureToken);
            }
            if (saved.clockUnlocked || saved.tableCode) setClockUnlocked(true);
          } else if (
            typeof saved.tableCode === 'string' &&
            saved.tableCode.toUpperCase() === incomingUrlCode &&
            typeof saved.captureToken === 'string' &&
            saved.captureToken
          ) {
            setCaptureToken(saved.captureToken);
          }
          if (typeof saved.displayName === 'string') setDisplayName(saved.displayName);
          if (typeof saved.organizationName === 'string') setOrganizationName(saved.organizationName);
          if (typeof saved.city === 'string' && saved.city) setCity(saved.city);
          if (typeof saved.stateCode === 'string') setStateCode(saved.stateCode);
          if (typeof saved.recurrenceRule === 'string') setRecurrenceRule(saved.recurrenceRule);
          if (Number.isInteger(saved.recurrenceWeekday)) setRecurrenceWeekday(saved.recurrenceWeekday);
          if (Number.isFinite(saved.maxSeats) && saved.maxSeats >= 2) setMaxSeats(saved.maxSeats);
        }
      }
    } catch {
      /* ignore restricted storage */
    } finally {
      hydratedStorageRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qTitle = typeof router.query.title === 'string' ? router.query.title.trim() : '';
    if (qTitle || qOrg) {
      setOrganizationName((prev) => prev || qTitle || qOrg);
      setPreviewBannerLabel(qTitle || qOrg);
    }
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qPartner) setPartnerCode(qPartner);
    if (qCobrand) setCobrandVendorName((prev) => prev || qCobrand);
    const qPlayers = Number(router.query.players);
    const qTables = Number(router.query.tables);
    if (Number.isFinite(qPlayers) && qPlayers >= 2) {
      setPlayers(Math.max(4, Math.min(90, Math.round(qPlayers))));
      setMaxSeats(Math.min(180, Math.round(qPlayers)));
    } else if (Number.isFinite(qTables) && qTables >= 1) {
      const calcSeats = Math.round(qTables * 9);
      setPlayers(Math.max(4, Math.min(90, calcSeats)));
      setMaxSeats(Math.min(180, calcSeats));
    }
    const qBuyIn = Number(router.query.buyIn);
    if (Number.isFinite(qBuyIn) && qBuyIn >= 5) {
      setBuyIn(Math.min(2500, Math.round(qBuyIn)));
    }
    const qFormat = typeof router.query.format === 'string' ? router.query.format.trim() : '';
    if (qFormat) {
      if (qFormat.toLowerCase() === 'cash') setGameMode('cash');
      else setPreferredGame(qFormat.toUpperCase().includes('PLO') ? 'PLO' : 'NLH');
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
            setOrganizationName(String(src.organization_name || src.organizationName || src.event_title));
          }
          if (src.display_name || src.displayName) setDisplayName(String(src.display_name || src.displayName));
          if (src.city) setCity(String(src.city));
          if (src.state) setStateCode(String(src.state).trim().toUpperCase().slice(0, 2));
          const clPlayers = Number(src.expected_players ?? src.max_seats ?? tc.players);
          if (Number.isFinite(clPlayers) && clPlayers >= 4) {
            setPlayers(Math.min(90, Math.round(clPlayers)));
            setMaxSeats(Math.min(180, Math.round(clPlayers)));
          }
          const clBuyIn = Number(src.buyIn ?? tc.buyIn);
          if (Number.isFinite(clBuyIn) && clBuyIn >= 5) setBuyIn(Math.round(clBuyIn));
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
      setClockUnlocked(true);
      if (typeof window !== 'undefined') {
        try {
          const savedToken = window.localStorage.getItem(`sp_host_token_${cleanCode}`);
          if (savedToken) {
            setCaptureToken(savedToken);
          }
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
            if (savedTitle) setOrganizationName(savedTitle);
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 2) {
              setMaxSeats(Math.min(180, savedSeats));
              setPlayers(Math.max(4, Math.min(90, savedSeats)));
            }
            if (Number.isFinite(Number(body.seatsTaken)) && Number(body.seatsTaken) >= 0) {
              setSeatsTaken(Number(body.seatsTaken));
            }
            if (Number.isFinite(Number(body.waitlistCount)) && Number(body.waitlistCount) >= 0) {
              setLiveWaitlistCount(Number(body.waitlistCount));
            }
            const rawSeats = Array.isArray(body.liveClock?.seat_assignments)
              ? body.liveClock.seat_assignments
              : Array.isArray(body.table?.seatAssignments)
                ? body.table.seatAssignments
                : [];
            if (rawSeats.length > 0) {
              setLiveRosterFirstNames(
                rawSeats
                  .map((s) => String(s?.displayName || '').trim().split(/\s+/)[0])
                  .filter(Boolean)
                  .slice(0, 8)
              );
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
            if (blinds) {
              setHydratedBlindLevels(blinds);
              setSecondsLeft((blinds[0]?.minutes || 20) * 60);
            }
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
      calculateHomeGamePlan({
        players,
        buyIn,
        durationHours,
        smallestChip,
        rebuysExpected,
      }),
    [players, buyIn, durationHours, smallestChip, rebuysExpected]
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
    setGameMode('tournament');
    setCurrentLevelIdx(0);
    setSecondsLeft((clockLevels[0]?.minutes || parsedFlyerStructure.defaultLevelMinutes || 20) * 60);
    if (parsedFlyerStructure.buyInDollars) {
      setBuyIn(Math.min(5000, Math.max(5, Math.round(parsedFlyerStructure.buyInDollars))));
    }
    setImportedStructureMeta({
      summaryLabel: parsedFlyerStructure.summaryLabel,
      buyInDollars: parsedFlyerStructure.buyInDollars,
      guaranteeDollars: parsedFlyerStructure.guaranteeDollars,
      startingChips: parsedFlyerStructure.startingChips,
      payoutPercentages: parsedFlyerStructure.payoutPercentages,
      parsedLevelCount: parsedFlyerStructure.parsedLevelCount,
    });
    if (clockUnlocked && tableCode && captureToken) {
      fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captureToken,
          tableCode,
          eventTitle,
          currentLevel: 1,
          current_level: 1,
          remainingSeconds: (clockLevels[0]?.minutes || 20) * 60,
          remaining_seconds: (clockLevels[0]?.minutes || 20) * 60,
          isPaused: !clockRunning,
          is_paused: !clockRunning,
          blindStructure: clockLevels,
          blind_structure: clockLevels,
          ...(parsedFlyerStructure.startingChips
            ? { startingStack: parsedFlyerStructure.startingChips, starting_stack: parsedFlyerStructure.startingChips }
            : {}),
        }),
      }).catch(() => {});
    }
  };

  // Persist Offline Basement Mode state (`sp_hg_clock_v2`)
  useEffect(() => {
    if (!hydratedStorageRef.current || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          players,
          buyIn,
          durationHours,
          smallestChip,
          rebuysExpected,
          levelIndex: currentLevelIdx,
          secondsLeft,
          tableCode,
          captureToken,
          clockUnlocked,
          displayName,
          organizationName,
          city,
          stateCode,
          recurrenceRule,
          recurrenceWeekday,
          maxSeats,
          savedAt: Date.now(),
        })
      );
    } catch {
      /* ignore storage quota errors */
    }
  }, [
    players,
    buyIn,
    durationHours,
    smallestChip,
    rebuysExpected,
    currentLevelIdx,
    secondsLeft,
    tableCode,
    captureToken,
    clockUnlocked,
    displayName,
    organizationName,
    city,
    stateCode,
    recurrenceRule,
    recurrenceWeekday,
    maxSeats,
  ]);

  // Local-only 1-second countdown (ZERO network calls inside setInterval!)
  useEffect(() => {
    if (!clockRunning) return undefined;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === 61 && soundEnabledRef.current) {
          playBlindClockChime('warning_60s');
        }
        if (prev > 1) return prev - 1;
        if (gameMode === 'cash') {
          if (soundEnabledRef.current) {
            playBlindClockChime('bomb_pot');
            announceBlindLevel({ isBombPot: true, lang: langRef.current });
          }
          return Math.max(60, bombPotIntervalMinutes * 60);
        }
        setCurrentLevelIdx((idx) => {
          const nextIdx = Math.min(activeBlindLevels.length - 1, idx + 1);
          const nextLevel = activeBlindLevels[nextIdx] || activeBlindLevels[activeBlindLevels.length - 1];
          setSecondsLeft((nextLevel?.minutes || 20) * 60);
          if (soundEnabledRef.current && nextLevel) {
            playBlindClockChime('level_up');
            announceBlindLevel({
              level: nextLevel.level,
              smallBlind: nextLevel.smallBlind,
              bigBlind: nextLevel.bigBlind,
              ante: nextLevel.ante || 0,
              lang: langRef.current,
            });
          }
          return nextIdx;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockRunning, gameMode, bombPotIntervalMinutes, activeBlindLevels]);

  // Cleanup Realtime channel on unmount
  useEffect(() => {
    return () => {
      if (realtimeChannelRef.current) {
        try {
          supabase.removeChannel(realtimeChannelRef.current);
        } catch {
          /* ignore */
        }
        realtimeChannelRef.current = null;
      }
    };
  }, []);

  const eventTitle =
    organizationName.trim() ||
    (displayName.trim() ? `${displayName.trim()} Poker Night` : 'Smarter.Poker Home Game');

  // Explicit click-driven sync to `/api/growth/clock-sync` + Supabase Realtime broadcast
  const broadcastAndSyncClock = useCallback(
    async ({
      levelIndex = currentLevelIdx,
      remainingSeconds = secondsLeft,
      isPaused = !clockRunning,
      clubArenaRescueUrl = null,
      podiumWinners = null,
    } = {}) => {
      if (!tableCode) return;
      const nowIso = new Date().toISOString();
      const payload = {
        captureToken,
        tableCode,
        eventTitle,
        currentLevel: levelIndex + 1,
        current_level: levelIndex + 1,
        levelIndex,
        remainingSeconds,
        remaining_seconds: remainingSeconds,
        secondsLeft: remainingSeconds,
        isPaused,
        is_paused: isPaused,
        levelStartedAt: isPaused ? null : nowIso,
        level_started_at: isPaused ? null : nowIso,
        maxSeats,
        max_seats: maxSeats,
        gameMode,
        game_mode: gameMode,
        cashStakes,
        cash_stakes: cashStakes,
        bombPotIntervalMinutes,
        bomb_pot_interval_minutes: bombPotIntervalMinutes,
        blindStructure: activeBlindLevels,
        blind_structure: activeBlindLevels,
        payoutStructure: plan.payouts,
        payout_structure: plan.payouts,
        ...(clubArenaRescueUrl ? { clubArenaRescueUrl, club_arena_rescue_url: clubArenaRescueUrl } : {}),
        ...(Array.isArray(podiumWinners) ? { podiumWinners, podium_winners: podiumWinners } : {}),
      };

      // Broadcast over Supabase Realtime channel `growth-clock:${tableCode}`
      try {
        if (!realtimeChannelRef.current || realtimeCodeRef.current !== tableCode) {
          if (realtimeChannelRef.current) {
            try {
              supabase.removeChannel(realtimeChannelRef.current);
            } catch {
              /* ignore */
            }
          }
          const ch = supabase.channel(`growth-clock:${tableCode}`);
          ch.subscribe();
          realtimeChannelRef.current = ch;
          realtimeCodeRef.current = tableCode;
        }
        const broadcastPayload = { ...payload };
        delete broadcastPayload.captureToken;
        void Promise.resolve(
          realtimeChannelRef.current.send({
            type: 'broadcast',
            event: 'clock_state',
            payload: broadcastPayload,
          })
        ).catch(() => {});
      } catch {
        /* realtime unavailable offline */
      }

      if (!captureToken) return;
      try {
        const res = await fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          setSyncStatus('Pocket Clocks Synced Live');
        }
      } catch {
        setSyncStatus('Offline Basement Mode Active · Local Clock Saved');
      }
    },
    [
      captureToken,
      tableCode,
      eventTitle,
      currentLevelIdx,
      secondsLeft,
      clockRunning,
      maxSeats,
      gameMode,
      cashStakes,
      bombPotIntervalMinutes,
      activeBlindLevels,
      plan,
    ]
  );

  const handleToggleClock = () => {
    const nextRunning = !clockRunning;
    setClockRunning(nextRunning);
    void broadcastAndSyncClock({
      levelIndex: currentLevelIdx,
      remainingSeconds: secondsLeft,
      isPaused: !nextRunning,
    });
  };

  const selectLevel = (idx) => {
    const clamped = Math.max(0, Math.min(activeBlindLevels.length - 1, idx));
    const lvl = activeBlindLevels[clamped];
    const nextSecs = (lvl?.minutes || 20) * 60;
    setCurrentLevelIdx(clamped);
    setSecondsLeft(nextSecs);
    void broadcastAndSyncClock({
      levelIndex: clamped,
      remainingSeconds: nextSecs,
      isPaused: !clockRunning,
    });
  };

  const activeLevel = activeBlindLevels[currentLevelIdx] || activeBlindLevels[0];
  const nextLevel = activeBlindLevels[currentLevelIdx + 1] || null;

  const qrSvg = useMemo(() => {
    if (!tableCode) return '';
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}?src=qr_tent`,
        {
          margin: 3,
          pixelSize: fullScreenClock ? 210 : 168,
          darkColor: '#070b14',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [tableCode, fullScreenClock]);

  const inviteLinks = useMemo(
    () =>
      buildGroupChatInviteLinks({
        tableCode: tableCode || 'HG-LIVE01',
        title: eventTitle,
        seatsTaken,
        maxSeats,
      }),
    [tableCode, eventTitle, seatsTaken, maxSeats]
  );

  const groupSeatClaimShare = useMemo(() => {
    const codeForShare = tableCode || 'HG-LIVE01';
    const seatClaimUrl = `https://smarter.poker/table-scan/${encodeURIComponent(codeForShare)}`;
    const safeMax = Math.max(2, Number(maxSeats || 9));
    const safeTaken = Math.max(0, Number(seatsTaken || 0));
    const openCount = Math.max(0, safeMax - safeTaken);
    const seatMsg =
      openCount > 0
        ? `${eventTitle} (${codeForShare}): ${openCount} Of ${safeMax} Seats Open Before Game Night! Claim Your Seat & Open Live Pocket Blind Clock: ${seatClaimUrl}`
        : `${eventTitle} (${codeForShare}): Table Full (${safeTaken}/${safeMax}) - Join The Live Automatic Waitlist & Pocket Blind Clock: ${seatClaimUrl}`;
    return {
      seatClaimUrl,
      openCount,
      safeMax,
      smsGroupHref: `sms:?&body=${encodeURIComponent(seatMsg)}`,
      whatsappGroupHref: `https://wa.me/?text=${encodeURIComponent(seatMsg)}`,
    };
  }, [tableCode, maxSeats, seatsTaken, eventTitle]);

  const handleCopySeatClaimLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(groupSeatClaimShare.seatClaimUrl);
        setSeatClaimCopied(true);
        window.setTimeout(() => setSeatClaimCopied(false), 2600);
      }
    } catch {
      /* ignore clipboard restriction */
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
      }).catch(() => {});
    }
  };

  useEffect(() => {
    if (!clockUnlocked || !tableCode) return undefined;
    let cancelled = false;
    fetch(`/api/growth/clock-sync?code=${encodeURIComponent(tableCode)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body?.ok) return;
        if (Number.isFinite(Number(body.seatsTaken)) && Number(body.seatsTaken) >= 0) {
          setSeatsTaken(Number(body.seatsTaken));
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
  }, [clockUnlocked, tableCode]);

  const rollCallBlast = useMemo(() => {
    const codeForLink = tableCode || 'HG-LIVE01';
    const confirmedCount = Math.max(0, Number(seatsTaken || 0));
    const safeMax = Math.max(2, Number(maxSeats || 9));
    const seatsRemaining = Math.max(0, safeMax - confirmedCount);
    const rsvpUrl = `https://smarter.poker/table-scan/${encodeURIComponent(codeForLink)}?rsvp=confirmed`;
    const namesStr = liveRosterFirstNames.length > 0 ? ` (${liveRosterFirstNames.join(', ')})` : '';
    const openStr =
      seatsRemaining > 0
        ? `${seatsRemaining} Open Seats Remaining`
        : `Table Full - Waitlist Open (${liveWaitlistCount} Waiting)`;
    const waitlistStr =
      seatsRemaining > 0 && liveWaitlistCount > 0 ? ` | Waitlist: ${liveWaitlistCount}` : '';
    const text = `Tonight's Live Roster Roll-Call: ${eventTitle} (${codeForLink})\nConfirmed: ${confirmedCount}/${safeMax}${namesStr} | ${openStr}${waitlistStr}\n1-Tap Seat Confirmation: ${rsvpUrl}`;
    return {
      confirmedCount,
      seatsRemaining,
      rsvpUrl,
      text,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
    };
  }, [tableCode, seatsTaken, maxSeats, liveRosterFirstNames, liveWaitlistCount, eventTitle]);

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

  const rescueUrl = useMemo(
    () =>
      buildClubArenaRescueUrl({
        tableCode,
        gameFormat: preferredGame.toLowerCase().includes('plo') ? 'plo' : 'nlh',
        playersConfirmed: Math.max(2, Math.min(9, seatsTaken || 4)),
        fillWithAiHorses,
      }),
    [tableCode, preferredGame, seatsTaken, fillWithAiHorses]
  );

  const podiumCardUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('code', tableCode || 'HG-LIVE01');
    params.set('title', eventTitle);
    params.set('first', firstPlace.trim() || 'Champion');
    if (secondPlace.trim()) params.set('second', secondPlace.trim());
    if (thirdPlace.trim()) params.set('third', thirdPlace.trim());
    params.set('p1', firstPlace.trim() || 'Champion');
    if (secondPlace.trim()) params.set('p2', secondPlace.trim());
    if (thirdPlace.trim()) params.set('p3', thirdPlace.trim());
    params.set('players', String(plan.players));
    params.set('prize', String(plan.totalPrizePool));
    return `/api/og/podium-card?${params.toString()}`;
  }, [tableCode, eventTitle, firstPlace, secondPlace, thirdPlace, plan.players, plan.totalPrizePool]);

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
          vertical: 'home_games',
          roleType: 'host',
          organizationName: organizationName.trim() || undefined,
          cobrandVendorName: cobrandVendorName.trim() || undefined,
          partnerCode: partnerCode || undefined,
          email,
          phone,
          smsOptIn,
          onlineOptIn,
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
          maxSeats,
          language: lang,
          landingPath: router.asPath || '/start/home-game',
          ...utms,
          toolConfig: {
            players: plan.players,
            buyIn: plan.buyIn,
            durationHours,
            smallestChip,
            rebuysExpected: plan.rebuysExpected,
            blindLevels: activeBlindLevels,
            importedStructure: importedStructureMeta || null,
            maxSeats,
            gameMode,
            cashStakes,
            bombPotIntervalMinutes,
            cobrandVendorName: cobrandVendorName.trim() || null,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            tr(
              'Please Check Your Email Address Or Mobile Number.',
              'Por Favor Revisa Tu Correo O Celular.',
              'Por Favor Verifique Seu Email Ou Celular.'
            )
        );
        return;
      }
      const nextToken = data.captureToken || '';
      const nextCode = data.tableCode || '';
      const initSecs =
        gameMode === 'cash'
          ? bombPotIntervalMinutes * 60
          : (activeBlindLevels[0]?.minutes || 20) * 60;
      setCaptureToken(nextToken);
      setTableCode(nextCode);
      setMaxSeats(plan.players);
      setCurrentLevelIdx(0);
      setSecondsLeft(initSecs);
      setClockUnlocked(true);
      if (typeof window !== 'undefined' && nextToken && nextCode) {
        try {
          window.localStorage.setItem(`sp_host_token_${nextCode}`, nextToken);
        } catch {
          /* ignore */
        }
      }
    } catch {
      setStep1Error(
        tr(
          'Network Error While Unlocking Tournament Clock.',
          'Error De Red Al Desbloquear El Reloj.',
          'Erro De Rede Ao Desbloquear O Relogio.'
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
          recurrenceRule,
          recurrenceWeekday: recurrenceRule === 'none' ? null : Number(recurrenceWeekday),
          maxSeats: Number(maxSeats) || 9,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            players: plan.players,
            buyIn: plan.buyIn,
            durationHours,
            smallestChip,
            rebuysExpected: plan.rebuysExpected,
            blindLevels: activeBlindLevels,
            recurrenceRule,
            recurrenceWeekday: recurrenceRule === 'none' ? null : Number(recurrenceWeekday),
            maxSeats: Number(maxSeats) || 9,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(
          data.error ||
            tr('Could Not Save Host Settings.', 'No Se Pudo Guardar El Perfil.', 'Nao Foi Possivel Salvar.')
        );
        return;
      }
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
      setStep2Saved(true);
    } catch {
      setStep2Error(
        tr('Connection Error Saving Host Settings.', 'Error De Conexion.', 'Erro De Conexao Ao Salvar.')
      );
    } finally {
      setStep2Loading(false);
    }
  };

  const handleCopyDiscordCard = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteLinks.discordCopyText);
        setDiscordCopied(true);
        window.setTimeout(() => setDiscordCopied(false), 3200);
      }
    } catch {
      /* ignore */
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
      }).catch(() => {});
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
      setSeatsTaken(1);
      setResetRosterMsg('Seat List Reset For Next Game Night!');
    } catch {
      setResetRosterMsg('Network Error Resetting Seat List.');
    } finally {
      setResetRosterLoading(false);
    }
  };

  const handleImportRoster = async (e) => {
    e.preventDefault();
    if (!captureToken || !rosterText.trim()) return;
    if (!optedInConfirmed) {
      setRosterError('Please Confirm Contacts Opted In Before Importing.');
      return;
    }
    setRosterImporting(true);
    setRosterError('');
    setRosterResult(null);
    try {
      const dealerReferralCode = typeof router.query.dealer === 'string' ? router.query.dealer : '';
      const creatorReferralCode = typeof router.query.creator === 'string' ? router.query.creator : '';
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import_roster',
          captureToken,
          tableCode,
          vertical: 'home_games',
          rosterText,
          rawText: rosterText,
          optedInConfirmed: true,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setRosterError(data.error || 'Could Not Import Roster Contacts.');
        return;
      }
      const imported = Number(data.importedCount ?? data.imported ?? data.rows?.length ?? 0);
      setRosterResult({
        imported,
        rejected: Number(data.rejectedCount ?? 0),
      });
      if (imported > 0) {
        setSeatsTaken((prev) => Math.min(maxSeats, prev + imported));
      }
      setRosterText('');
    } catch {
      setRosterError('Network Error Importing Opted-In Roster.');
    } finally {
      setRosterImporting(false);
    }
  };

  const isPlayerJoinableClubInviteUrl = (rawUrl) => {
    const clean = String(rawUrl || '').trim();
    if (!clean) return false;
    if (/[?&](?:rescue|auto)=1(?:$|[&#])/i.test(clean)) return false;
    const isAllowedOrigin =
      (clean.startsWith('/') && !clean.startsWith('//') && !clean.startsWith('/\\')) ||
      /^https:\/\/smarter\.poker\//i.test(clean);
    if (!isAllowedOrigin) return false;
    return (
      /[?&](?:join|club|clubId|invite)=[A-Za-z0-9_-]+/i.test(clean) ||
      /\/(?:clubs|invite)\/[A-Za-z0-9_-]+/i.test(clean)
    );
  };

  const handleSyncRainoutRescue = () => {
    const candidate = playerRescueClubUrl.trim();
    if (!isPlayerJoinableClubInviteUrl(candidate)) {
      setRescueSynced(false);
      setRescueBroadcastError(
        'Open The Club Setup Tab First, Copy Your Created Club Invite Link (?join= Or /clubs/), Paste It Below, And Tap Broadcast Online Club To Table Players.'
      );
      return;
    }
    setRescueBroadcastError('');
    setRescueSynced(true);
    void broadcastAndSyncClock({
      levelIndex: currentLevelIdx,
      remainingSeconds: secondsLeft,
      isPaused: !clockRunning,
      clubArenaRescueUrl: candidate,
    });
  };

  const handleCrownPodium = (e) => {
    e.preventDefault();
    const winners = [
      { place: 1, name: firstPlace.trim() || '1st Place Winner' },
      ...(secondPlace.trim() ? [{ place: 2, name: secondPlace.trim() }] : []),
      ...(thirdPlace.trim() ? [{ place: 3, name: thirdPlace.trim() }] : []),
    ];
    setClockRunning(false);
    setPodiumSynced(true);
    void broadcastAndSyncClock({
      levelIndex: currentLevelIdx,
      remainingSeconds: secondsLeft,
      isPaused: true,
      podiumWinners: winners,
    });
  };

  const pageTitle = tr(
    'Home Game Clock And Chip Planner | Smarter.Poker',
    'Reloj De Torneo Y Fichas En Casa | Smarter.Poker',
    'Relogio De Torneio E Fichas Casa | Smarter.Poker'
  );
  const pageDesc = tr(
    'Interactive Poker Chip Breakdown Calculator, Offline-Ready Live TV Blind Clock, Synchronized Mobile Pocket Clocks, And Printable QR Table-Tents.',
    'Calculadora Interactiva De Fichas, Reloj De Torneo En Pantalla Completa Para TV Con Modo Offline, Reloj De Bolsillo Y Carpas QR Imprimibles.',
    'Calculadora De Fichas, Relogio De Torneio Em Tela Cheia Para TV Com Modo Offline, Relogio De Bolso Sincronizado E Cartoes QR De Mesa.'
  );

  const cashSettlement = useMemo(
    () => settleHomeGameCashLedger({ players: cashLedgerPlayers, currency: 'USD' }),
    [cashLedgerPlayers]
  );

  const chopSolution = useMemo(() => {
    try {
      const stacks = chopStacks.slice(0, chopPlayerCount).map((n) => Math.max(1, Number(n) || 1000));
      const payouts = chopPayouts.slice(0, chopPlayerCount).map((n) => Math.max(0, Number(n) || 0));
      return solveChop({ stacks, payouts, save: 0 });
    } catch {
      return null;
    }
  }, [chopStacks, chopPayouts, chopPlayerCount]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playBlindClockChime(gameMode === 'cash' ? 'bomb_pot' : 'level_up');
      announceBlindLevel({
        level: activeLevel?.level || 1,
        smallBlind: activeLevel?.smallBlind || 25,
        bigBlind: activeLevel?.bigBlind || 50,
        ante: activeLevel?.ante || 0,
        lang,
        isBombPot: gameMode === 'cash',
      });
    }
  };

  const jsonLd = useMemo(
    () =>
      buildGrowthToolJsonLd({
        name: 'Smarter.Poker Home Game Blind Clock & Chip Calculator',
        description: pageDesc,
        canonicalPath: '/start/home-game',
        faqs: HOME_GAME_FAQS,
      }),
    [pageDesc]
  );

  return (
    <>
      <GrowthConversionBridge />
      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(56, 189, 248, 0.14), transparent 45%), radial-gradient(circle at top right, rgba(0, 212, 255, 0.11), transparent 42%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: fullScreenClock ? '16px' : '20px 16px 64px',
        }}
      >
        <div style={{ maxWidth: fullScreenClock ? '1280px' : '1100px', margin: '0 auto' }}>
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

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Link
                  href="/start/campus-league"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: '1px solid rgba(0, 212, 255, 0.38)',
                    background: 'rgba(0, 212, 255, 0.1)',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontSize: '13px',
                    fontWeight: 800,
                  }}
                >
                  {tr('Campus & Corporate Suite', 'Modo Campus Y Empresa', 'Modo Campus E Empresa')}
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
          )}

          {!fullScreenClock && clonedBannerActive && (
            <div
              role="status"
              data-testid="pre-anniversary-clone-banner"
              style={{
                marginTop: '16px',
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
          )}

          {!fullScreenClock && previewBannerLabel && !clockUnlocked && (
            <div
              role="status"
              data-testid="personalized-live-preview-banner"
              style={{
                marginTop: '16px',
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
          )}

          {!fullScreenClock && cobrandVendorName && (
            <div style={{ marginTop: '14px' }}>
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
          )}

          {!fullScreenClock && rebookCode && (
            <div
              role="status"
              style={{
                marginTop: '16px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: '16px',
                padding: '14px 18px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  Next-Game Instant Rebook Ready
                </div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', marginTop: '2px' }}>
                  {`Welcome Back! Table Code ${rebookCode} Is Loaded For Your Next Scheduled Session.`}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  disabled={resetRosterLoading}
                  onClick={handleResetRecurringRoster}
                  style={{
                    minHeight: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    fontWeight: 900,
                    fontSize: '13px',
                    cursor: resetRosterLoading ? 'wait' : 'pointer',
                  }}
                >
                  {resetRosterLoading ? 'Resetting Seat List...' : 'Reset Seat List For Next Game Night'}
                </button>
                <Link
                  href={`/tv/${encodeURIComponent(rebookCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '42px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    background: '#38bdf8',
                    color: '#070b14',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '13.5px',
                  }}
                >
                  Open 4K TV Clock Display
                </Link>
              </div>
              {resetRosterMsg && (
                <div style={{ width: '100%', fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                  {resetRosterMsg}
                </div>
              )}
            </div>
          )}

          {!fullScreenClock && (
            <section style={{ padding: '26px 0 18px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                <span
                  style={{
                    padding: '5px 12px',
                    borderRadius: '999px',
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    color: '#5cc8fb',
                    fontSize: '12px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                  }}
                >
                  {tr(
                    'No-Cost Host Suite · Offline Basement Mode Ready',
                    'Suite Sin Costo · Modo Offline Para Sotano Activo',
                    'Suite Sem Custo · Modo Offline Ativo'
                  )}
                </span>
              </div>

              <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
                {tr(
                  'Home Game Chip Distribution And Live Synchronized TV Clock',
                  'Calculadora De Fichas Y Reloj De Torneo Sincronizado Para TV',
                  'Calculadora De Fichas E Relogio De Torneio Sincronizado Na TV'
                )}
              </h1>

              <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '780px' }}>
                {tr(
                  'Calculate Exact Starting Chip Stacks Below, Launch Your Offline-Protected Full-Screen TV Blind Clock, And Sync Live Pocket Clocks To Every Player At The Table.',
                  'Calcula Las Fichas Exactas Por Jugador, Abre Tu Reloj En Pantalla Completa Para TV Y Sincroniza El Reloj De Bolsillo Con Los Celulares De Tu Mesa.',
                  'Calcule As Fichas Iniciais Por Jogador, Abra O Relogio Em Tela Cheia Na TV E Sincronize O Relogio De Bolso No Celular De Cada Jogador.'
                )}
              </p>
            </section>
          )}

          {/* LIVE TV TOURNAMENT CLOCK MODE (UNLOCKED AFTER STEP 1) */}
          {clockUnlocked && (
            <section
              style={{
                background: 'linear-gradient(160deg, #0b1324 0%, #111827 100%)',
                border: '2px solid rgba(56, 189, 248, 0.5)',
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
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '8px',
                        background: 'rgba(56, 189, 248, 0.2)',
                        color: '#5cc8fb',
                        fontSize: '12px',
                        fontWeight: 800,
                      }}
                    >
                      {`${tr('LIVE TABLE CODE', 'CODIGO DE MESA', 'CODIGO DA MESA')}: ${tableCode}`}
                    </span>
                    {syncStatus && (
                      <span style={{ fontSize: '12px', fontWeight: 700, color: '#38bdf8' }}>{syncStatus}</span>
                    )}
                  </div>
                  <h2 style={{ margin: '8px 0 0', fontSize: fullScreenClock ? '30px' : '22px', fontWeight: 900 }}>
                    {eventTitle}
                  </h2>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    style={{
                      minHeight: '48px',
                      padding: '0 14px',
                      borderRadius: '12px',
                      border: soundEnabled ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.2)',
                      background: soundEnabled ? 'rgba(56, 189, 248, 0.2)' : '#070b14',
                      color: soundEnabled ? '#5cc8fb' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {soundEnabled ? 'Sound & Voice Alerts: On' : 'Sound & Voice Alerts: Off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setChopDrawerOpen((v) => !v)}
                    style={{
                      minHeight: '48px',
                      padding: '0 14px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: chopDrawerOpen ? '#00d4ff' : 'rgba(56, 189, 248, 0.14)',
                      color: chopDrawerOpen ? '#070b14' : '#38bdf8',
                      fontWeight: 800,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Final-Table ICM Chop
                  </button>

                  {tableCode && (
                    <Link
                      href={`/tv/${encodeURIComponent(tableCode)}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        padding: '0 14px',
                        borderRadius: '12px',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        background: '#070b14',
                        color: '#38bdf8',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '13.5px',
                      }}
                    >
                      Cast 4K TV View
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => setPodiumModalOpen(true)}
                    style={{
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      background: 'rgba(56, 189, 248, 0.16)',
                      color: '#5cc8fb',
                      fontWeight: 800,
                      fontSize: '14px',
                      cursor: 'pointer',
                    }}
                  >
                    {tr('Finish Game & Crown Podium', 'Finalizar Y Coronar Podio', 'Finalizar E Coroar Podio')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFullScreenClock((v) => !v)}
                    style={{
                      minHeight: '48px',
                      padding: '0 18px',
                      borderRadius: '12px',
                      border: '1px solid rgba(0, 212, 255, 0.45)',
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#38bdf8',
                      fontWeight: 800,
                      fontSize: '14px',
                      cursor: 'pointer',
                    }}
                  >
                    {fullScreenClock
                      ? tr('Exit Full-Screen TV Mode', 'Salir De Modo TV', 'Sair Do Modo TV')
                      : tr('Full-Screen TV Clock Mode', 'Modo Pantalla Completa TV', 'Modo Tela Cheia TV')}
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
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
                    {gameMode === 'cash'
                      ? `Cash Game & ${bombPotIntervalMinutes}m Bomb-Pot Timer`
                      : `${tr('Current Blind Level', 'Nivel Actual', 'Nivel Atual')} ${activeLevel?.level || 1}`}
                  </div>

                  <div
                    style={{
                      fontSize: fullScreenClock ? 'clamp(56px, 10vw, 104px)' : 'clamp(46px, 8vw, 72px)',
                      fontWeight: 900,
                      color: clockRunning ? '#5cc8fb' : '#ffffff',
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
                      color: '#38bdf8',
                      marginBottom: '6px',
                    }}
                  >
                    {gameMode === 'cash'
                      ? cashStakes
                      : `${activeLevel?.smallBlind?.toLocaleString()} / ${activeLevel?.bigBlind?.toLocaleString()}${
                          activeLevel?.ante ? ` (BB Ante ${activeLevel.ante.toLocaleString()})` : ''
                        }`}
                  </div>

                  <div style={{ fontSize: '14px', color: '#cbd5e1', marginBottom: '18px' }}>
                    {nextLevel
                      ? `${tr('Next Level', 'Siguiente Nivel', 'Proximo Nivel')} ${nextLevel.level}: ${nextLevel.smallBlind.toLocaleString()} / ${nextLevel.bigBlind.toLocaleString()}${nextLevel.ante ? ` (BB Ante ${nextLevel.ante.toLocaleString()})` : ''}`
                      : tr('Final Scheduled Blind Level', 'Nivel Final Del Torneo', 'Nivel Final Programado')}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={handleToggleClock}
                      style={{
                        minHeight: '48px',
                        padding: '0 22px',
                        borderRadius: '12px',
                        border: 'none',
                        background: clockRunning ? '#00d4ff' : '#f4f8ff',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '15px',
                        cursor: 'pointer',
                      }}
                    >
                      {clockRunning
                        ? tr('Pause & Sync Clock', 'Pausar Reloj', 'Pausar Relogio')
                        : tr('Start & Sync Clock', 'Iniciar Reloj', 'Iniciar Relogio')}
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
                      {tr('Prev Level', 'Nivel Anterior', 'Nivel Anterior')}
                    </button>

                    <button
                      type="button"
                      onClick={() => selectLevel(currentLevelIdx + 1)}
                      disabled={currentLevelIdx >= activeBlindLevels.length - 1}
                      style={{
                        minHeight: '48px',
                        padding: '0 14px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#e2e8f0',
                        fontWeight: 700,
                        fontSize: '14px',
                        cursor: currentLevelIdx >= activeBlindLevels.length - 1 ? 'not-allowed' : 'pointer',
                        opacity: currentLevelIdx >= activeBlindLevels.length - 1 ? 0.5 : 1,
                      }}
                    >
                      {tr('Next Level', 'Siguiente Nivel', 'Proximo Nivel')}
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
                      {tr('Reset Level', 'Reiniciar Nivel', 'Reiniciar Nivel')}
                    </button>
                  </div>
                </div>

                {/* EMBEDDED LIVE QR CHECK-IN + POCKET CLOCK CARD */}
                <div
                  style={{
                    background: '#070b14',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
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
                      color: '#5cc8fb',
                      textTransform: 'uppercase',
                      marginBottom: '10px',
                    }}
                  >
                    {tr(
                      'Pocket Blind Clock & Seat Check-In QR',
                      'Reloj De Bolsillo Y Check-In QR',
                      'Relogio De Bolso E Check-In QR'
                    )}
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

                  <div style={{ fontSize: '14px', color: '#e2e8f0', fontWeight: 700, marginBottom: '4px' }}>
                    {`${inviteLinks.seatsLeft} Of ${inviteLinks.maxSeats} Seats Left`}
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
                        minHeight: '46px',
                        padding: '0 16px',
                        borderRadius: '12px',
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        color: '#5cc8fb',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '14px',
                      }}
                    >
                      {tr('Printable QR Table-Tent', 'Imprimir Carpa QR', 'Imprimir Cartao QR')}
                    </Link>

                    <Link
                      href={`/table-scan/${encodeURIComponent(tableCode)}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '46px',
                        padding: '0 16px',
                        borderRadius: '12px',
                        border: '1px solid rgba(0, 212, 255, 0.4)',
                        background: 'rgba(0, 212, 255, 0.12)',
                        color: '#38bdf8',
                        textDecoration: 'none',
                        fontWeight: 800,
                        fontSize: '14px',
                      }}
                    >
                      {tr('Open Pocket Clock View', 'Ver Reloj De Bolsillo', 'Ver Relogio De Bolso')}
                    </Link>
                  </div>
                </div>
              </div>

              {/* GROUP-CHAT NATIVE SHARE BAR (#14) */}
              <div
                data-testid="home-game-group-share-bar"
                style={{
                  marginTop: '18px',
                  background: '#070b14',
                  border: '1.5px solid rgba(56, 189, 248, 0.42)',
                  borderRadius: '16px',
                  padding: '16px 18px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    marginBottom: '6px',
                  }}
                >
                  <div style={{ fontSize: '15px', fontWeight: 900, color: '#ffffff' }}>
                    {tr(
                      '1-Tap Group-Chat Seat-Claim Invite',
                      'Invitacion Directa A Tu Grupo De Chat',
                      'Convite Direto Para O Grupo Do Jogo'
                    )}
                  </div>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.16)',
                      color: '#5cc8fb',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {`${groupSeatClaimShare.openCount} Of ${groupSeatClaimShare.safeMax} Seats Open`}
                  </span>
                </div>

                <div style={{ fontSize: '13px', color: '#cbd5e1', marginBottom: '12px' }}>
                  {tr(
                    'Drop Your Seat-Claim Link Into Your Group Text Or WhatsApp Thread So Players Lock In Open Seats Before Game Night.',
                    'Comparte El Enlace De Reserva En Tu Grupo Para Confirmar Asientos Antes De La Partida.',
                    'Compartilhe O Link De Reserva No Grupo Para Confirmar Assentos Antes Do Jogo.'
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  <a
                    href={groupSeatClaimShare.smsGroupHref}
                    data-testid="home-game-sms-group-invite"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      background: '#00d4ff',
                      color: '#070b14',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '13.5px',
                    }}
                  >
                    Text Group Invite
                  </a>

                  <a
                    href={groupSeatClaimShare.whatsappGroupHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="home-game-whatsapp-group-invite"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      background: '#38bdf8',
                      color: '#070b14',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '13.5px',
                    }}
                  >
                    Share To WhatsApp Group
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleCopySeatClaimLink()}
                    data-testid="home-game-copy-seat-claim-link"
                    style={{
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      background: '#1d4ed8',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {seatClaimCopied ? 'Seat-Claim Link Copied!' : 'Copy Seat-Claim Link'}
                  </button>

                  <a
                    href={inviteLinks.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '13.5px',
                    }}
                  >
                    Telegram
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyDiscordCard}
                    style={{
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      background: '#111827',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {discordCopied ? 'Discord Card Copied!' : 'Copy Discord Card'}
                  </button>

                  {tableCode ? (
                    <a
                      href={`/api/calendar/charity-event.ics?code=${encodeURIComponent(tableCode)}&recurrence=weekly`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: '#081121',
                        color: '#38bdf8',
                        textDecoration: 'none',
                        fontWeight: 900,
                        fontSize: '13.5px',
                      }}
                    >
                      {'Add Game Night To Calendar (.ics)'}
                    </a>
                  ) : null}
                </div>
              </div>

              {/* TONIGHT'S LIVE ROSTER ROLL-CALL BLAST COMPOSER */}
              {tableCode ? (
                <div
                  data-testid="live-rollcall-blast-card"
                  style={{
                    marginTop: '16px',
                    background: '#081121',
                    border: '1px solid rgba(56, 189, 248, 0.38)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                    display: 'grid',
                    gap: '10px',
                    minWidth: 0,
                    maxWidth: '100%',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#38bdf8' }}>
                      {"Tonight's Live Roster Roll-Call Blast"}
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8' }}>
                      {`${rollCallBlast.confirmedCount} Confirmed · ${rollCallBlast.seatsRemaining} Open${
                        liveWaitlistCount > 0 ? ` · ${liveWaitlistCount} Waitlist` : ''
                      }`}
                    </span>
                  </div>

                  <pre
                    style={{
                      margin: 0,
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: '#060d1a',
                      border: '1px solid rgba(148, 184, 224, 0.22)',
                      color: '#cbd5e1',
                      fontSize: '12.5px',
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {rollCallBlast.text}
                  </pre>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => void handleCopyRollCallBlast()}
                      style={{
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        fontWeight: 900,
                        fontSize: '13.5px',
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
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: '10px',
                        background: '#38bdf8',
                        color: '#060d1a',
                        textDecoration: 'none',
                        fontWeight: 900,
                        fontSize: '13.5px',
                      }}
                    >
                      Send To WhatsApp Group
                    </a>
                  </div>
                </div>
              ) : null}

              {/* SHORT-HANDED RAINOUT RESCUE PANEL */}
              <div
                style={{
                  marginTop: '16px',
                  background: 'rgba(0, 212, 255, 0.08)',
                  border: '1px solid rgba(0, 212, 255, 0.34)',
                  borderRadius: '16px',
                  padding: '16px 18px',
                  display: 'grid',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '15px', fontWeight: 900, color: '#38bdf8' }}>
                      {tr(
                        'Short-Handed Rainout Rescue Bridge',
                        'Rescate Online Si Faltan Jugadores',
                        'Resgate Online Para Jogo Com Poucos Jogadores'
                      )}
                    </div>
                    <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '2px' }}>
                      {tr(
                        'Too Few Confirmations Tonight? Move Your Crew Online And Broadcast The Rescue Link To Checked-In Phones.',
                        'Faltaron Jugadores Esta Noche? Mueve Tu Grupo A Una Mesa Privada Online Con Creditos De Juego.',
                        'Poucos Confirmados Hoje? Mova Sua Turma Para Uma Mesa Privada Online Com Creditos De Jogo.'
                      )}
                    </div>
                  </div>

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#e2e8f0',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={fillWithAiHorses}
                      onChange={(e) => setFillWithAiHorses(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#00d4ff' }}
                    />
                    <span>Fill Open Seats With AI Horses</span>
                  </label>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  <a
                    href={rescueUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      padding: '0 18px',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                      color: '#070b14',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '14px',
                    }}
                  >
                    {"Move Tonight's Crew To Private Online Table (18+ Play Credits)"}
                  </a>

                  <input
                    type="text"
                    value={playerRescueClubUrl}
                    onChange={(e) => {
                      setPlayerRescueClubUrl(e.target.value);
                      if (rescueBroadcastError) setRescueBroadcastError('');
                      if (rescueSynced) setRescueSynced(false);
                    }}
                    placeholder="Paste Created Club Invite Link"
                    aria-label="Club Invite Link For Seated Players"
                    style={{
                      flex: '1 1 250px',
                      minHeight: '48px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 14px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />

                  <button
                    type="button"
                    onClick={handleSyncRainoutRescue}
                    style={{
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: '#070b14',
                      color: '#38bdf8',
                      fontWeight: 800,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {rescueSynced
                      ? 'Online Club Broadcast To Table Players!'
                      : 'Broadcast Online Club To Table Players'}
                  </button>
                </div>
                {rescueBroadcastError ? (
                  <div
                    role="alert"
                    style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', marginTop: '6px' }}
                  >
                    {rescueBroadcastError}
                  </div>
                ) : null}
              </div>
            </section>
          )}

          {/* FINISH GAME & CROWN PODIUM 9:16 BRAG CARD MODAL */}
          {podiumModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Finish Game And Crown Podium Brag Card"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 60,
                background: 'rgba(7, 11, 20, 0.86)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
              }}
            >
              <div
                style={{
                  background: '#111827',
                  border: '2px solid rgba(56, 189, 248, 0.55)',
                  borderRadius: '20px',
                  padding: '24px',
                  maxWidth: '640px',
                  width: '100%',
                  maxHeight: '90vh',
                  overflowY: 'auto',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 900 }}>
                    Finish Game & Crown 9:16 Podium Brag Card
                  </h2>
                  <button
                    type="button"
                    onClick={() => setPodiumModalOpen(false)}
                    style={{
                      minHeight: '40px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      background: '#070b14',
                      color: '#cbd5e1',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>
                </div>

                <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  Enter Tonight Top Finishers To Generate A 9:16 Story & Group-Chat Winner Brag Card And Broadcast Final Podium Results To Seated Phones.
                </p>

                <form onSubmit={handleCrownPodium} style={{ display: 'grid', gap: '12px' }}>
                  <input
                    type="text"
                    required
                    value={firstPlace}
                    onChange={(e) => setFirstPlace(e.target.value)}
                    placeholder="1st Place Champion Name"
                    aria-label="1st Place Champion Name"
                    style={{
                      width: '100%',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      background: '#070b14',
                      color: '#ffffff',
                      padding: '0 14px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <input
                      type="text"
                      value={secondPlace}
                      onChange={(e) => setSecondPlace(e.target.value)}
                      placeholder="2nd Place Runner-Up"
                      aria-label="2nd Place Runner-Up"
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                    <input
                      type="text"
                      value={thirdPlace}
                      onChange={(e) => setThirdPlace(e.target.value)}
                      placeholder="3rd Place Finisher"
                      aria-label="3rd Place Finisher"
                      style={{
                        width: '100%',
                        minHeight: '46px',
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

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <button
                      type="submit"
                      style={{
                        flex: 1,
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '15px',
                        cursor: 'pointer',
                      }}
                    >
                      {podiumSynced ? 'Podium Synced To Table Phones!' : 'Crown Podium & Sync To Table'}
                    </button>

                    <a
                      href={podiumCardUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '48px',
                        padding: '0 18px',
                        borderRadius: '12px',
                        background: '#00d4ff',
                        color: '#070b14',
                        textDecoration: 'none',
                        fontWeight: 900,
                        fontSize: '14.5px',
                      }}
                    >
                      Open 9:16 Brag Card Image
                    </a>

                    <button
                      type="button"
                      onClick={async () => {
                        const shareUrl = `https://smarter.poker/table-scan/${encodeURIComponent(
                          tableCode || 'HG-LIVE01'
                        )}?src=brag_card`;
                        try {
                          if (navigator?.clipboard?.writeText) {
                            await navigator.clipboard.writeText(shareUrl);
                            setBragShareCopied(true);
                            window.setTimeout(() => setBragShareCopied(false), 2800);
                          }
                        } catch {
                          /* ignore */
                        }
                      }}
                      style={{
                        minHeight: '48px',
                        padding: '0 16px',
                        borderRadius: '12px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: '#081121',
                        color: '#38bdf8',
                        fontWeight: 800,
                        fontSize: '13.5px',
                        cursor: 'pointer',
                      }}
                    >
                      {bragShareCopied ? 'Copied Brag Card Link!' : 'Copy Brag Card Share Link'}
                    </button>
                  </div>
                </form>

                {firstPlace.trim() && (
                  <div style={{ marginTop: '16px', textAlign: 'center' }}>
                    <img
                      src={podiumCardUrl}
                      alt="9:16 Tournament Winner Brag Card Preview"
                      style={{
                        maxWidth: '240px',
                        width: '100%',
                        borderRadius: '14px',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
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
                <h2 style={{ margin: '0 0 14px', fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
                  {tr(
                    '1. Live Chip, Blind & Cash-Game Mode Planner',
                    '1. Configura Tu Torneo O Partida Cash',
                    '1. Calculadora De Fichas, Blinds E Cash Game'
                  )}
                </h2>

                {/* TOURNAMENT VS. CASH-GAME & BOMB-POT MODE TOGGLE + SOUND CHIMES */}
                <div style={{ display: 'grid', gap: '10px', marginBottom: '16px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setGameMode('tournament');
                        setSecondsLeft((plan.blindLevels[currentLevelIdx]?.minutes || 20) * 60);
                      }}
                      style={{
                        minHeight: '44px',
                        borderRadius: '10px',
                        border: gameMode === 'tournament' ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                        background: gameMode === 'tournament' ? 'rgba(56, 189, 248, 0.18)' : '#070b14',
                        color: gameMode === 'tournament' ? '#5cc8fb' : '#cbd5e1',
                        fontWeight: 900,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      Tournament Blind Mode
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setGameMode('cash');
                        setSecondsLeft(bombPotIntervalMinutes * 60);
                      }}
                      style={{
                        minHeight: '44px',
                        borderRadius: '10px',
                        border: gameMode === 'cash' ? '2px solid #00d4ff' : '1px solid rgba(255, 255, 255, 0.16)',
                        background: gameMode === 'cash' ? 'rgba(0, 212, 255, 0.18)' : '#070b14',
                        color: gameMode === 'cash' ? '#38bdf8' : '#cbd5e1',
                        fontWeight: 900,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      Cash-Game & Bomb-Pot Mode
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={handleToggleSound}
                      style={{
                        flex: 1,
                        minHeight: '42px',
                        borderRadius: '10px',
                        border: soundEnabled ? '1.5px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                        background: soundEnabled ? 'rgba(56, 189, 248, 0.16)' : '#070b14',
                        color: soundEnabled ? '#5cc8fb' : '#cbd5e1',
                        fontWeight: 800,
                        fontSize: '12.5px',
                        cursor: 'pointer',
                      }}
                    >
                      {soundEnabled ? 'Sound & Voice Alerts: On' : 'Sound & Voice Alerts: Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setChopDrawerOpen((v) => !v)}
                      style={{
                        flex: 1,
                        minHeight: '42px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        background: chopDrawerOpen ? '#00d4ff' : 'rgba(56, 189, 248, 0.12)',
                        color: chopDrawerOpen ? '#070b14' : '#38bdf8',
                        fontWeight: 800,
                        fontSize: '12.5px',
                        cursor: 'pointer',
                      }}
                    >
                      {chopDrawerOpen ? 'Hide ICM Chop Drawer' : 'Final-Table ICM & Chip-Chop'}
                    </button>
                  </div>
                </div>

                {/* CASH-GAME STAKES, BOMB-POT INTERVAL & MINIMUM-TRANSFER CASH-OUT SOLVER */}
                {gameMode === 'cash' && (
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      borderRadius: '14px',
                      padding: '14px',
                      marginBottom: '16px',
                      display: 'grid',
                      gap: '12px',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                      Cash-Game Bomb-Pot Timer & Minimum-Transfer Settlement Solver
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '8px' }}>
                      <div>
                        <label htmlFor="hg-cash-stakes" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                          Cash Stakes
                        </label>
                        <input
                          id="hg-cash-stakes"
                          type="text"
                          value={cashStakes}
                          onChange={(e) => setCashStakes(e.target.value)}
                          placeholder="$1 / $2 NLH"
                          style={{
                            width: '100%',
                            minHeight: '42px',
                            borderRadius: '8px',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            background: '#111827',
                            color: '#ffffff',
                            padding: '0 10px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>

                      <div>
                        <label htmlFor="hg-bomb-mins" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                          Bomb-Pot Every (Min)
                        </label>
                        <input
                          id="hg-bomb-mins"
                          type="number"
                          min="5"
                          max="120"
                          value={bombPotIntervalMinutes}
                          onChange={(e) => {
                            const mins = Math.max(5, Number(e.target.value) || 20);
                            setBombPotIntervalMinutes(mins);
                            if (!clockRunning) setSecondsLeft(mins * 60);
                          }}
                          style={{
                            width: '100%',
                            minHeight: '42px',
                            borderRadius: '8px',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            background: '#111827',
                            color: '#ffffff',
                            padding: '0 10px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: '8px' }}>
                      {cashLedgerPlayers.map((pl, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '6px' }}>
                          <input
                            type="text"
                            value={pl.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCashLedgerPlayers((prev) => prev.map((r, i) => (i === idx ? { ...r, name: val } : r)));
                            }}
                            aria-label={`Player ${idx + 1} Name`}
                            placeholder="Player Name"
                            style={{
                              minHeight: '40px',
                              borderRadius: '8px',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              background: '#111827',
                              color: '#ffffff',
                              padding: '0 8px',
                              fontSize: '16px',
                            }}
                          />
                          <input
                            type="number"
                            min="0"
                            value={pl.buyIn}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setCashLedgerPlayers((prev) => prev.map((r, i) => (i === idx ? { ...r, buyIn: val } : r)));
                            }}
                            aria-label={`Player ${idx + 1} Buy-In`}
                            placeholder="Buy-In $"
                            style={{
                              minHeight: '40px',
                              borderRadius: '8px',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              background: '#111827',
                              color: '#ffffff',
                              padding: '0 8px',
                              fontSize: '16px',
                            }}
                          />
                          <input
                            type="number"
                            min="0"
                            value={pl.cashOut}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setCashLedgerPlayers((prev) => prev.map((r, i) => (i === idx ? { ...r, cashOut: val } : r)));
                            }}
                            aria-label={`Player ${idx + 1} Cash-Out`}
                            placeholder="Cash-Out $"
                            style={{
                              minHeight: '40px',
                              borderRadius: '8px',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              background: '#111827',
                              color: '#ffffff',
                              padding: '0 8px',
                              fontSize: '16px',
                            }}
                          />
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          setCashLedgerPlayers((prev) => [
                            ...prev,
                            { name: `Player ${prev.length + 1}`, buyIn: 200, cashOut: 200 },
                          ])
                        }
                        style={{
                          minHeight: '36px',
                          borderRadius: '8px',
                          border: '1px dashed rgba(56, 189, 248, 0.4)',
                          background: 'transparent',
                          color: '#38bdf8',
                          fontWeight: 800,
                          fontSize: '12.5px',
                          cursor: 'pointer',
                        }}
                      >
                        + Add Cash-Game Seat To Ledger
                      </button>
                    </div>

                    <div
                      style={{
                        background: '#111827',
                        borderRadius: '10px',
                        padding: '10px 12px',
                        border: cashSettlement.balanced
                          ? '1px solid rgba(56, 189, 248, 0.4)'
                          : '1px solid rgba(248, 113, 113, 0.4)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 800, marginBottom: '6px' }}>
                        <span style={{ color: '#cbd5e1' }}>
                          {`Bank: $${cashSettlement.totalBuyIn.toLocaleString()} In / $${cashSettlement.totalCashOut.toLocaleString()} Out`}
                        </span>
                        <span style={{ color: cashSettlement.balanced ? '#5cc8fb' : '#f87171' }}>
                          {cashSettlement.balanced
                            ? 'Zero-Sum Balanced'
                            : `Discrepancy: $${cashSettlement.discrepancy}`}
                        </span>
                      </div>
                      {cashSettlement.transfers.length === 0 ? (
                        <div style={{ fontSize: '12.5px', color: '#94a3b8' }}>
                          Enter Buy-In And Cash-Out Totals To Solve Minimum Venmo Or Zelle Transfers.
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 800, color: '#5cc8fb' }}>
                          {cashSettlement.transfers.map((trItem, idx) => (
                            <div key={idx}>{`${idx + 1}. ${trItem.formatted}`}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* FINAL-TABLE ICM & CHIP-CHOP DRAWER */}
                {chopDrawerOpen && (
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      borderRadius: '14px',
                      padding: '14px',
                      marginBottom: '16px',
                      display: 'grid',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                        Exact Malmuth-Harville ICM Vs. Chip Chop
                      </span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {[2, 3, 4, 5, 6].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setChopPlayerCount(cnt)}
                            style={{
                              minHeight: '32px',
                              padding: '0 9px',
                              borderRadius: '6px',
                              border: chopPlayerCount === cnt ? '1.5px solid #38bdf8' : '1px solid rgba(255,255,255,0.16)',
                              background: chopPlayerCount === cnt ? 'rgba(56,189,248,0.2)' : '#111827',
                              color: chopPlayerCount === cnt ? '#5cc8fb' : '#cbd5e1',
                              fontWeight: 800,
                              fontSize: '12px',
                              cursor: 'pointer',
                            }}
                          >
                            {`${cnt}P`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gap: '6px' }}>
                      {Array.from({ length: chopPlayerCount }, (_, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '60px 1fr 1fr', gap: '6px', alignItems: 'center' }}>
                          <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8' }}>{`Seat ${idx + 1}`}</span>
                          <input
                            type="number"
                            min="1"
                            value={chopStacks[idx]}
                            onChange={(e) => {
                              const v = Math.max(1, Number(e.target.value) || 1);
                              setChopStacks((prev) => prev.map((x, i) => (i === idx ? v : x)));
                            }}
                            aria-label={`Chop Seat ${idx + 1} Chips`}
                            style={{
                              minHeight: '40px',
                              borderRadius: '8px',
                              border: '1px solid rgba(255,255,255,0.16)',
                              background: '#111827',
                              color: '#ffffff',
                              padding: '0 8px',
                              fontSize: '16px',
                            }}
                          />
                          <input
                            type="number"
                            min="0"
                            value={chopPayouts[idx]}
                            onChange={(e) => {
                              const v = Math.max(0, Number(e.target.value) || 0);
                              setChopPayouts((prev) => prev.map((x, i) => (i === idx ? v : x)));
                            }}
                            aria-label={`Chop Place ${idx + 1} Prize`}
                            style={{
                              minHeight: '40px',
                              borderRadius: '8px',
                              border: '1px solid rgba(56,189,248,0.35)',
                              background: '#111827',
                              color: '#ffffff',
                              padding: '0 8px',
                              fontSize: '16px',
                            }}
                          />
                        </div>
                      ))}
                    </div>

                    {chopSolution && (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                            <th style={{ padding: '6px 8px' }}>Seat</th>
                            <th style={{ padding: '6px 8px' }}>Chips</th>
                            <th style={{ padding: '6px 8px', color: '#5cc8fb' }}>ICM Chop</th>
                            <th style={{ padding: '6px 8px', color: '#38bdf8' }}>Chip Chop</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chopSolution.players.map((p) => (
                            <tr key={p.seat} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                              <td style={{ padding: '6px 8px', fontWeight: 800 }}>{`#${p.seat}`}</td>
                              <td style={{ padding: '6px 8px', color: '#cbd5e1' }}>{`${p.chipSharePct.toFixed(1)}%`}</td>
                              <td style={{ padding: '6px 8px', fontWeight: 900, color: '#5cc8fb' }}>
                                {`$${Math.round(p.icmChop).toLocaleString()}`}
                              </td>
                              <td style={{ padding: '6px 8px', fontWeight: 800, color: '#38bdf8' }}>
                                {`$${Math.round(p.chipChop).toLocaleString()}`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gap: '16px' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label htmlFor="hg-players" style={{ fontSize: '14px', fontWeight: 700, color: '#cbd5e1' }}>
                        {tr('Expected Players', 'Jugadores Esperados', 'Jogadores Esperados')}
                      </label>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: '#5cc8fb' }}>
                        {`${plan.players} (${plan.tablesNeeded} ${plan.tablesNeeded === 1 ? tr('Table', 'Mesa', 'Mesa') : tr('Tables', 'Mesas', 'Mesas')})`}
                      </span>
                    </div>
                    <input
                      id="hg-players"
                      type="range"
                      min="4"
                      max="90"
                      value={players}
                      onChange={(e) => {
                        setHydratedBlindLevels(null);
                        setPlayers(Number(e.target.value));
                      }}
                      style={{ width: '100%', minHeight: '48px', accentColor: '#38bdf8', cursor: 'pointer' }}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label htmlFor="hg-duration" style={{ fontSize: '14px', fontWeight: 700, color: '#cbd5e1' }}>
                        {tr(
                          'Target Tournament Duration (Hours)',
                          'Duracion Objetivo (Horas)',
                          'Duracao Alvo (Horas)'
                        )}
                      </label>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: '#38bdf8' }}>
                        {`${durationHours}h (${plan.levelMinutes}m ${tr('Levels', 'Niveles', 'Niveis')})`}
                      </span>
                    </div>
                    <input
                      id="hg-duration"
                      type="range"
                      min="2"
                      max="8"
                      step="0.5"
                      value={durationHours}
                      onChange={(e) => {
                        setHydratedBlindLevels(null);
                        setDurationHours(Number(e.target.value));
                      }}
                      style={{ width: '100%', minHeight: '48px', accentColor: '#00d4ff', cursor: 'pointer' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label
                        htmlFor="hg-buyin"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}
                      >
                        {tr('Entry Stack Points', 'Puntos De Entrada', 'Pontos De Entrada')}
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
                        {tr('Expected Re-Entries', 'Re-Entradas Est.', 'Re-Entradas Est.')}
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
                      {tr(
                        'Smallest Chip Denomination',
                        'Denominacion De Ficha Mas Pequena',
                        'Menor Valor De Ficha'
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                      {CHIP_DENOM_OPTIONS.map((denom) => (
                        <button
                          key={denom}
                          type="button"
                          onClick={() => {
                            setHydratedBlindLevels(null);
                            setSmallestChip(denom);
                          }}
                          style={{
                            minHeight: '48px',
                            borderRadius: '12px',
                            border:
                              smallestChip === denom
                                ? '2px solid #38bdf8'
                                : '1px solid rgba(255, 255, 255, 0.14)',
                            background: smallestChip === denom ? 'rgba(56, 189, 248, 0.18)' : '#070b14',
                            color: smallestChip === denom ? '#5cc8fb' : '#e2e8f0',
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
                      {tr('Starting Stack Per Player', 'Fichas Iniciales Por Jugador', 'Stack Inicial Por Jogador')}
                    </span>
                    <span style={{ fontSize: '20px', fontWeight: 900, color: '#5cc8fb' }}>
                      {`${plan.startingStack.toLocaleString()} ${tr('Chips', 'Fichas', 'Fichas')}`}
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
                        <span style={{ color: '#38bdf8', fontWeight: 800 }}>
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
                      {tr(
                        `Trophy Split (${plan.totalPrizePool.toLocaleString()} Total Points):`,
                        `Distribucion (${plan.totalPrizePool.toLocaleString()} Total):`,
                        `Premiacao (${plan.totalPrizePool.toLocaleString()} Total):`
                      )}
                    </span>
                    <span style={{ color: '#e2e8f0', fontWeight: 700 }}>
                      {plan.payouts.map((p) => `#${p.place}: ${p.pct}% (${p.amount})`).join(' | ')}
                    </span>
                  </div>
                </div>

                {/* INSTANT FLYER / BLIND SHEET IMPORTER (15-SEC AUTO-SETUP) */}
                <div
                  data-testid="structure-flyer-importer-panel"
                  style={{
                    marginTop: '18px',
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
                        Instant Structure Importer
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
                          Paste Any Flyer Text, PokerAtlas Schedule, Or CSV Rows (Example: Level 1: 100/200 (200) 20m)
                        </span>
                        <button
                          type="button"
                          data-testid="load-sample-flyer-btn"
                          onClick={() => setFlyerRawText(SAMPLE_FLYER_TEXT)}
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
                        placeholder={'$150 Buy-In\nLevel 1: 100/200 (200) 20m\n200 / 400 - 15 min\nBreak 10 min\n1st 50%, 2nd 30%, 3rd 20%'}
                        aria-label="Paste Tournament Flyer Or Blind Sheet"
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
                                  key={`imp-${idx}`}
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

                {/* BLIND LEVELS PREVIEW */}
                <div style={{ marginTop: '18px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#cbd5e1', marginBottom: '10px' }}>
                    {tr(
                      `Generated Blind Schedule (${activeBlindLevels.length} Levels x ${plan.levelMinutes} Min)`,
                      `Estructura De Ciegas (${activeBlindLevels.length} Niveles De ${plan.levelMinutes} Min)`,
                      `Estrutura De Blinds (${activeBlindLevels.length} Niveis De ${plan.levelMinutes} Min)`
                    )}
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
                          <th style={{ padding: '10px 12px' }}>Lvl</th>
                          <th style={{ padding: '10px 12px' }}>SB / BB</th>
                          <th style={{ padding: '10px 12px' }}>Ante</th>
                          <th style={{ padding: '10px 12px' }}>Min</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeBlindLevels.map((lvl) => (
                          <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                            <td style={{ padding: '8px 12px', fontWeight: 800, color: '#5cc8fb' }}>{lvl.level}</td>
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

              {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE + RECURRING PICKER + ROSTER IMPORTER */}
              <section
                style={{
                  background: '#111827',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: '18px',
                  padding: '24px 22px',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
                }}
              >
                {!clockUnlocked ? (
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
                      {tr(
                        'STEP 1 OF 2 · INSTANT NO-COST UNLOCK',
                        'PASO 1 DE 2 · DESBLOQUEO INSTANTANEO',
                        'PASSO 1 DE 2 · DESBLOQUEIO INSTANTANEO'
                      )}
                    </div>

                    <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900, color: '#ffffff' }}>
                      {tr(
                        'Unlock Full-Screen Live TV Clock And Pocket Clock Sync',
                        'Desbloquea Tu Reloj En Pantalla Completa + QR De Mesa',
                        'Desbloqueie O Relogio Em Tela Cheia + QR Da Mesa'
                      )}
                    </h2>

                    <p style={{ margin: '0 0 18px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                      {tr(
                        'Enter Your Email Or Mobile Number To Save Your Blind Structure, Activate Offline Basement Persistence, And Sync Pocket Clocks To Seated Players.',
                        'Ingresa Tu Correo O Celular Para Guardar Tu Estructura, Activar El Modo Offline Y Generar El Codigo QR De Tu Mesa.',
                        'Informe Seu Email Ou Celular Para Salvar Sua Estrutura, Ativar O Modo Offline E Gerar O Codigo QR Da Mesa.'
                      )}
                    </p>

                    <GrowthFastUnlockBar
                      vertical="home_games"
                      roleType="host"
                      lang={lang}
                      buildExtraPayload={() => ({
                        city: city || undefined,
                        state: stateCode || undefined,
                        maxSeats,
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
                        landingPath: router.asPath || '/start/home-game',
                        ...resolveGrowthAttributionUtms({
                          query: router.query,
                          firstTouch: firstTouchMetadata(),
                        }),
                        toolConfig: {
                          players: plan.players,
                          buyIn: plan.buyIn,
                          durationHours,
                          smallestChip,
                          rebuysExpected: plan.rebuysExpected,
                          blindLevels: activeBlindLevels,
                          maxSeats,
                          gameMode,
                          cashStakes,
                          bombPotIntervalMinutes,
                        },
                      })}
                      onGeoDetected={({ city: gCity, state: gState }) => {
                        if (gCity) setCity((prev) => prev || gCity);
                        if (gState) setStateCode((prev) => prev || gState);
                      }}
                      onFastUnlocked={(data, seed) => {
                        const nextToken = data.captureToken || '';
                        const nextCode = data.tableCode || '';
                        const initSecs =
                          gameMode === 'cash'
                            ? bombPotIntervalMinutes * 60
                            : (plan.blindLevels[0]?.minutes || 20) * 60;
                        setCaptureToken(nextToken);
                        setTableCode(nextCode);
                        if (seed.email && !email) setEmail(seed.email);
                        if (seed.displayName && !displayName) setDisplayName(seed.displayName);
                        setMaxSeats(plan.players);
                        setCurrentLevelIdx(0);
                        setSecondsLeft(initSecs);
                        setClockUnlocked(true);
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
                      <div>
                        <label
                          htmlFor="hg-email"
                          style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                        >
                          {tr('Host Email Address', 'Correo Electronico Del Anfitrion', 'Email Do Anfitriao')}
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
                          {tr(
                            'Or Mobile Number (For SMS Seat Waitlist)',
                            'O Numero Celular (Para Lista Por SMS)',
                            'Ou Celular (Para Lista De Espera SMS)'
                          )}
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
                          style={{ width: '20px', height: '20px', accentColor: '#38bdf8', flexShrink: 0 }}
                        />
                        <span>
                          {tr(
                            'Send Me SMS Game And Seat Waitlist Alerts (Reply STOP To Opt Out)',
                            'Enviame Alertas Por SMS De Torneo Y Lista De Espera (Responde STOP Para Cancelar)',
                            'Envie Alertas Por SMS De Torneio E Lista De Espera (Responda STOP Para Sair)'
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
                          ? tr('Unlocking Live TV Clock...', 'Activando Reloj...', 'Ativando Relogio...')
                          : tr(
                              'Save Preset & Launch Live TV Clock',
                              'Guardar Y Abrir Reloj De TV En Vivo',
                              'Salvar E Abrir Relogio De TV Ao Vivo'
                            )}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div style={{ display: 'grid', gap: '20px' }}>
                    <form onSubmit={handleStep2Submit}>
                      <div
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: 'rgba(0, 212, 255, 0.14)',
                          color: '#38bdf8',
                          fontSize: '12px',
                          fontWeight: 800,
                          marginBottom: '10px',
                        }}
                      >
                        {tr(
                          'STEP 2 OF 2 · RECURRING SCHEDULE & TABLE BRANDING',
                          'PASO 2 DE 2 · HORARIO RECURRENTE Y MESA',
                          'PASSO 2 DE 2 · AGENDA RECORRENTE E MESA'
                        )}
                      </div>

                      <h2 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 900, color: '#ffffff' }}>
                        {tr(
                          'Configure Recurring Game Night, Max Seats & Table-Tent',
                          'Personaliza Tu Horario Regular, Asientos Y Carpa QR',
                          'Configure Agenda Recorrente, Assentos E Cartao QR'
                        )}
                      </h2>

                      {step2Error && (
                        <div
                          role="alert"
                          style={{
                            background: 'rgba(239, 68, 68, 0.14)',
                            border: '1px solid #ef4444',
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
                            background: 'rgba(56, 189, 248, 0.16)',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            color: '#5cc8fb',
                            padding: '12px 14px',
                            borderRadius: '12px',
                            fontSize: '13.5px',
                            fontWeight: 700,
                            marginBottom: '12px',
                          }}
                        >
                          {tr(
                            'Host Profile, Recurring Schedule, And Seat Cap Saved!',
                            'Perfil, Horario Recurrente Y Limite De Asientos Guardados!',
                            'Perfil, Agenda Recorrente E Limite De Assentos Salvos!'
                          )}
                        </div>
                      )}

                      <div style={{ display: 'grid', gap: '12px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div>
                            <label htmlFor="hg-host-name" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                              Host Name
                            </label>
                            <input
                              id="hg-host-name"
                              type="text"
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                              placeholder="Mike Anderson"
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
                          </div>

                          <div>
                            <label htmlFor="hg-org-name" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                              Home Game Title
                            </label>
                            <input
                              id="hg-org-name"
                              type="text"
                              value={organizationName}
                              onChange={(e) => setOrganizationName(e.target.value)}
                              placeholder="Friday Night Championship"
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
                          </div>
                        </div>

                        {/* RECURRING SCHEDULE & MAX SEATS PICKER */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 0.7fr', gap: '8px' }}>
                          <div>
                            <label htmlFor="hg-recurrence" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#38bdf8', marginBottom: '4px' }}>
                              Recurrence Schedule
                            </label>
                            <select
                              id="hg-recurrence"
                              value={recurrenceRule}
                              onChange={(e) => setRecurrenceRule(e.target.value)}
                              style={{
                                width: '100%',
                                minHeight: '46px',
                                borderRadius: '10px',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                background: '#070b14',
                                color: '#ffffff',
                                padding: '0 10px',
                                fontSize: '16px',
                              }}
                            >
                              {RECURRENCE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="hg-weekday" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                              Game Day
                            </label>
                            <select
                              id="hg-weekday"
                              value={recurrenceWeekday}
                              disabled={recurrenceRule === 'none'}
                              onChange={(e) => setRecurrenceWeekday(Number(e.target.value))}
                              style={{
                                width: '100%',
                                minHeight: '46px',
                                borderRadius: '10px',
                                border: '1px solid rgba(255, 255, 255, 0.16)',
                                background: '#070b14',
                                color: '#ffffff',
                                padding: '0 10px',
                                fontSize: '16px',
                                opacity: recurrenceRule === 'none' ? 0.5 : 1,
                              }}
                            >
                              {WEEKDAY_OPTIONS.map((d) => (
                                <option key={d.value} value={d.value}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="hg-max-seats" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#5cc8fb', marginBottom: '4px' }}>
                              Max Seats
                            </label>
                            <input
                              id="hg-max-seats"
                              type="number"
                              min="2"
                              max="180"
                              value={maxSeats}
                              onChange={(e) => setMaxSeats(Math.max(2, Math.min(180, Number(e.target.value) || 9)))}
                              style={{
                                width: '100%',
                                minHeight: '46px',
                                borderRadius: '10px',
                                border: '1px solid rgba(56, 189, 248, 0.4)',
                                background: '#070b14',
                                color: '#ffffff',
                                padding: '0 10px',
                                fontSize: '16px',
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.7fr 1.1fr', gap: '8px' }}>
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
                              minHeight: '46px',
                              borderRadius: '10px',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              background: '#070b14',
                              color: '#ffffff',
                              padding: '0 10px',
                              fontSize: '16px',
                              boxSizing: 'border-box',
                            }}
                          />
                          <select
                            value={preferredGame}
                            onChange={(e) => setPreferredGame(e.target.value)}
                            aria-label="Usual Poker Format"
                            style={{
                              width: '100%',
                              minHeight: '46px',
                              borderRadius: '10px',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              background: '#070b14',
                              color: '#ffffff',
                              padding: '0 10px',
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
                            background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                            color: '#070b14',
                            fontWeight: 900,
                            fontSize: '15px',
                            cursor: step2Loading ? 'wait' : 'pointer',
                          }}
                        >
                          {step2Loading ? 'Saving Table Profile...' : 'Save Recurring Schedule & Table-Tent'}
                        </button>

                        {(Boolean(rebookCode) || (recurrenceRule !== 'none' && Boolean(captureToken))) && (
                          <div style={{ display: 'grid', gap: '6px' }}>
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
                      </div>
                    </form>

                    {/* 1-CLICK OPTED-IN ROSTER IMPORTER */}
                    <form
                      onSubmit={handleImportRoster}
                      style={{
                        background: '#070b14',
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        borderRadius: '16px',
                        padding: '16px',
                        display: 'grid',
                        gap: '10px',
                      }}
                    >
                      <div style={{ fontSize: '14px', fontWeight: 900, color: '#38bdf8' }}>
                        1-Click Opted-In Regulars Roster Importer
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                        Paste Opted-In Player Lines (Name, Email, Or Mobile Number Per Line) To Pre-Seat Your Regular Crew And Reserve Waitlist Spots.
                      </div>

                      {rosterError && (
                        <div style={{ color: '#fca5a5', fontSize: '13px', fontWeight: 700 }}>{rosterError}</div>
                      )}
                      {rosterResult && (
                        <div style={{ color: '#5cc8fb', fontSize: '13px', fontWeight: 800 }}>
                          {`Imported ${rosterResult.imported} Opted-In Players (${rosterResult.rejected} Skipped).`}
                        </div>
                      )}

                      <textarea
                        rows={4}
                        value={rosterText}
                        onChange={(e) => setRosterText(e.target.value)}
                        placeholder={'Alex Carter, Alex@Example.com, 555-234-5678\nSam Rivera, 555-987-6543'}
                        aria-label="Paste Opted-In Player Roster"
                        style={{
                          width: '100%',
                          borderRadius: '10px',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          background: '#111827',
                          color: '#ffffff',
                          padding: '10px 12px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                          fontFamily: 'inherit',
                        }}
                      />

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '8px 10px',
                          borderRadius: '10px',
                          background: '#081121',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          fontSize: '12.5px',
                          color: '#cbd5e1',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={optedInConfirmed}
                          onChange={(e) => setOptedInConfirmed(e.target.checked)}
                          style={{ width: '18px', height: '18px', accentColor: '#38bdf8', flexShrink: 0 }}
                        />
                        <span>I Confirm Every Imported Player Contact Explicitly Opted In</span>
                      </label>

                      <button
                        type="submit"
                        disabled={rosterImporting || !rosterText.trim() || !optedInConfirmed}
                        style={{
                          minHeight: '46px',
                          borderRadius: '10px',
                          border: '1px solid rgba(0, 212, 255, 0.45)',
                          background: 'rgba(0, 212, 255, 0.14)',
                          color: '#38bdf8',
                          fontWeight: 900,
                          fontSize: '14px',
                          cursor: rosterImporting ? 'wait' : 'pointer',
                        }}
                      >
                        {rosterImporting ? 'Importing Roster...' : 'Import Opted-In Roster'}
                      </button>
                    </form>

                    {/* #12: 1-PASTE COMPETITOR STANDINGS IMPORTER */}
                    <div
                      data-testid="competitor-standings-importer"
                      style={{
                        background: '#081121',
                        border: '1px solid rgba(56, 189, 248, 0.38)',
                        borderRadius: '16px',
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
                            placeholder={'1. Alex Carter - 310 pts, 2 wins\n2. Sam Rivera - 275 pts, 1 win'}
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
          )}

          {/* PHASE 18: HOST-GET-HOST REFERRAL LADDER & RAINOUT ONLINE BRIDGE */}
          <section
            aria-label="Host-Get-Host Referral Ladder And Rainout Online Bridge"
            data-testid="home-game-host-referral-and-rainout-bridge"
            style={{
              marginTop: '24px',
              background: '#081526',
              border: '1.5px solid rgba(56, 189, 248, 0.42)',
              borderRadius: '18px',
              padding: '22px',
              display: 'grid',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                Host-Get-Host Referral Ladder &amp; Instant Online Backup Table
              </div>
              <h2 style={{ margin: '4px 0 6px', fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
                Invite Fellow Hosts For Pro Table Perks Or Move Tonight's Game Online
              </h2>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                Share Your Tracked Host Link With Fellow Home-Game Organizers To Unlock Pro Host Perks At 1, 3, And 5 Referrals, Or Spin Up An Instant Online Table When Players Cancel.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                gap: '10px',
              }}
            >
              {[
                { count: '1 Host Referral', reward: 'Custom Club-Branded 4K TV Clock Header' },
                { count: '3 Host Referrals', reward: 'Multi-Table Balanced Seat Draw & League Badge' },
                { count: '5 Host Referrals', reward: 'Pro Host VIP Toolkit & Private Club Arena Bridge' },
              ].map((stepItem) => (
                <div
                  key={stepItem.count}
                  style={{
                    background: '#060d1a',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    borderRadius: '12px',
                    padding: '12px 14px',
                  }}
                >
                  <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb' }}>{stepItem.count}</div>
                  <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc', marginTop: '3px' }}>
                    {stepItem.reward}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              <button
                type="button"
                data-testid="home-game-copy-host-referral-btn"
                onClick={async () => {
                  const activeHostCode = tableCode || 'HG-LIVE01';
                  const refLink = `https://smarter.poker/start/home-game?ref=${encodeURIComponent(activeHostCode)}`;
                  try {
                    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(refLink);
                    }
                    setHostRefCopied(true);
                    if (typeof window !== 'undefined') {
                      window.setTimeout(() => setHostRefCopied(false), 2400);
                    }
                  } catch {
                    /* ignore */
                  }
                }}
                style={{
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '11px',
                  border: '1px solid #38bdf8',
                  background: hostRefCopied ? '#38bdf8' : '#1d4ed8',
                  color: hostRefCopied ? '#060d1a' : '#f8fafc',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                {hostRefCopied
                  ? 'Copied Host Referral Link!'
                  : `Copy Host Referral Link (?ref=${tableCode || 'HG-LIVE01'})`}
              </button>

              <a
                href={`/hub/club-arena/?rescue=1&auto=1&table=${encodeURIComponent(tableCode || 'HG-LIVE01')}`}
                data-testid="home-game-rainout-online-bridge-link"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 18px',
                  borderRadius: '11px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                }}
              >
                Move Tonight's Game Online (Rainout / Mid-Week Table)
              </a>

              <Link
                href={`/table-tent/${encodeURIComponent(tableCode || 'HG-LIVE01')}`}
                data-testid="home-game-print-qr-tent-link"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '11px',
                  border: '1px solid rgba(148, 184, 224, 0.36)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                }}
              >
                Print QR Table Tent
              </Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
