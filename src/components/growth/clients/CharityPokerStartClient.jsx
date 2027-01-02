import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
  buildClubArenaRescueUrl,
  calculateCharityPlan,
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import {
  CHARITY_COMPLIANCE_DISCLAIMER,
  STATE_CHARITY_GUIDES,
  getStateCharityGuide,
} from '../../../lib/growth/stateCharityGuides.mjs';
import {
  convertImportedLevelsToClockBlinds,
  parseTournamentStructureText,
} from '../../../lib/growth/structureSheetImporter.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const SAMPLE_CHARITY_FLYER_TEXT = [
  '$150 Buy-In - $25,000 Guaranteed',
  '20,000 Starting Chips',
  'Level 1: 100/200 (200) 20m',
  'Level 2: 200/400 (400) 20m',
  'Level 3: 300/600 (600) 20m',
  'Break 15 min',
  'Level 4: 500/1000 (1000) 20m',
  '1st 50%, 2nd 30%, 3rd 20%',
].join('\n');

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseInitialTableSponsorsText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);
  const parsed = [];
  for (let i = 0; i < lines.length; i += 1) {
    const parts = lines[i]
      .split('|')
      .map((p) => p.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim());
    const name = (parts[0] || '').slice(0, 100);
    if (!name) continue;
    const tier = (parts[1] || '').slice(0, 60) || 'Table Sponsor';
    const tagline = (parts[2] || '').slice(0, 140) || null;
    parsed.push({
      id: `sp_init_${parsed.length + 1}`,
      name,
      businessName: name,
      tier,
      tagline,
      tableNumber: parsed.length + 1,
    });
  }
  return parsed;
}

export default function StartCharityPokerPage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  // Live Charity Revenue, Prize Mode & 50-State Guide State
  const [expectedPlayers, setExpectedPlayers] = useState(63);
  const [buyIn, setBuyIn] = useState(100);
  const [tableSponsorPrice, setTableSponsorPrice] = useState(300);
  const [charityRetainPct, setCharityRetainPct] = useState(60);
  const [prizeMode, setPrizeMode] = useState('prize_in_kind');
  const [selectedStateCode, setSelectedStateCode] = useState('TX');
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
  const [stateCode, setStateCode] = useState('TX');
  const [cobrandVendorName, setCobrandVendorName] = useState('');
  const [onlineWarmupEnabled, setOnlineWarmupEnabled] = useState(true);
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Error, setStep2Error] = useState('');
  const [charityEventUrl, setCharityEventUrl] = useState('');
  const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);

  // Opted-In Donor/Player Roster Importer State
  const [rosterText, setRosterText] = useState('');
  const [optedInConfirmed, setOptedInConfirmed] = useState(true);
  const [rosterImporting, setRosterImporting] = useState(false);
  const [rosterResult, setRosterResult] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [showBoardPacket, setShowBoardPacket] = useState(false);
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('none');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [exportHostPin, setExportHostPin] = useState('');
  const [exportSponsorsBusy, setExportSponsorsBusy] = useState(false);
  const [exportSponsorsMsg, setExportSponsorsMsg] = useState('');
  const [exportSponsorsErr, setExportSponsorsErr] = useState('');
  const [requestVendorRfp, setRequestVendorRfp] = useState(false);
  const [rfpTablesRequested, setRfpTablesRequested] = useState('');
  const [initialSponsorsText, setInitialSponsorsText] = useState('');
  const parsedInitialSponsors = useMemo(
    () => parseInitialTableSponsorsText(initialSponsorsText),
    [initialSponsorsText]
  );
  const [rfpDealersRequested, setRfpDealersRequested] = useState('');
  const [vendorRfpMatchSummary, setVendorRfpMatchSummary] = useState(null);
  const [partnerCode, setPartnerCode] = useState('');
  const [previewBannerLabel, setPreviewBannerLabel] = useState('');
  const [clonedBannerActive, setClonedBannerActive] = useState(false);
  const [flyerImporterOpen, setFlyerImporterOpen] = useState(false);
  const [flyerRawText, setFlyerRawText] = useState('');
  const [importedStructureMeta, setImportedStructureMeta] = useState(null);
  const hydratedCodeRef = useRef('');
  const clonedKeyRef = useRef('');

  const resolvedCharitySlug = useMemo(() => {
    if (charityEventUrl) {
      const m = /\/charity\/([a-z0-9-]{2,80})/i.exec(charityEventUrl);
      if (m?.[1]) return m[1].toLowerCase();
    }
    const qSlug = typeof router.query?.slug === 'string' ? router.query.slug.trim().toLowerCase() : '';
    return /^[a-z0-9-]{2,80}$/.test(qSlug) ? qSlug : '';
  }, [charityEventUrl, router.query?.slug]);

  const handleExportCharitySponsorsCsv = async () => {
    if (!resolvedCharitySlug && !tableCode) return;
    setExportSponsorsBusy(true);
    setExportSponsorsErr('');
    setExportSponsorsMsg('');
    try {
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'export_sponsors_csv',
          slug: resolvedCharitySlug || undefined,
          code: tableCode || undefined,
          captureToken: captureToken || undefined,
          hostPin: exportHostPin.trim() || undefined,
        }),
      });
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        setExportSponsorsErr(
          errBody?.error || 'Publish Your Charity Page Or Enter Valid Host PIN To Export Sponsor CSV.'
        );
        return;
      }
      let csvText = '';
      if (contentType.includes('text/csv')) {
        csvText = await res.text();
      } else {
        const body = await res.json().catch(() => ({}));
        if (!body?.ok && !body?.csv) {
          setExportSponsorsErr(body?.error || 'Could Not Export 501(c)(3) Sponsor & Pledge CSV.');
          return;
        }
        csvText = String(body.csv || '');
      }
      const fileSlug = resolvedCharitySlug || (tableCode ? tableCode.toLowerCase() : 'event');
      if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', `charity-sponsors-${fileSlug}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      setExportSponsorsMsg(`Downloaded charity-sponsors-${fileSlug}.csv`);
    } catch {
      setExportSponsorsErr('Network Error Exporting 501(c)(3) Sponsor & Pledge CSV.');
    } finally {
      setExportSponsorsBusy(false);
    }
  };

  const boardPacketQrSvg = useMemo(() => {
    const targetUrl =
      charityEventUrl ||
      (tableCode
        ? `https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}?src=qr_tent`
        : 'https://smarter.poker/start/charity-poker');
    try {
      return renderQrSvgString(targetUrl, {
        margin: 3,
        pixelSize: 132,
        darkColor: '#060d1a',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [charityEventUrl, tableCode]);

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qTitle = typeof router.query.title === 'string' ? router.query.title.trim() : '';
    if (qOrg) setOrganizationName((prev) => prev || qOrg);
    if (qTitle) setEventTitle((prev) => prev || qTitle);
    if (qOrg || qTitle) setPreviewBannerLabel(qTitle || qOrg);
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qPartner) setPartnerCode(qPartner);
    if (qCobrand) setCobrandVendorName((prev) => prev || qCobrand);
    const qPlayers = Number(router.query.players);
    const qTables = Number(router.query.tables);
    if (Number.isFinite(qPlayers) && qPlayers >= 9) {
      setExpectedPlayers(Math.min(360, Math.round(qPlayers)));
    } else if (Number.isFinite(qTables) && qTables >= 1) {
      setExpectedPlayers(Math.min(360, Math.round(qTables * 9)));
    }
    const qBuyIn = Number(router.query.buyIn);
    if (Number.isFinite(qBuyIn) && qBuyIn >= 10) {
      setBuyIn(Math.min(5000, Math.round(qBuyIn)));
    }
    const qFormat = typeof router.query.format === 'string' ? router.query.format.trim().toLowerCase() : '';
    if (qFormat === 'prize_in_kind' || qFormat === 'cash_split') {
      setPrizeMode(qFormat);
    }
    if (typeof router.query.city === 'string' && router.query.city.trim()) {
      setCity(router.query.city.trim());
    }
    if (typeof router.query.state === 'string' && router.query.state.trim()) {
      const cleanState = router.query.state.trim().toUpperCase();
      const matched = getStateCharityGuide(cleanState);
      if (matched) {
        setSelectedStateCode(matched.code);
        setStateCode(matched.code);
        if (!qFormat) setPrizeMode(matched.recommendedPrizeMode);
      } else if (/^[A-Z]{2}$/.test(cleanState)) {
        setStateCode(cleanState);
      }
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
          if (src.organization_name || src.organizationName) {
            setOrganizationName(String(src.organization_name || src.organizationName));
          }
          if (src.event_title || src.eventTitle || tc.eventTitle) {
            setEventTitle(String(src.event_title || src.eventTitle || tc.eventTitle));
          }
          if (src.city) setCity(String(src.city));
          if (src.state) {
            const st = String(src.state).trim().toUpperCase().slice(0, 2);
            setStateCode(st);
            setSelectedStateCode(st);
          }
          const clonedPlayers = Number(src.expected_players ?? src.expectedPlayers ?? tc.expectedPlayers ?? src.max_seats ?? src.maxSeats);
          if (Number.isFinite(clonedPlayers) && clonedPlayers >= 9) setExpectedPlayers(Math.min(360, Math.round(clonedPlayers)));
          const clonedBuyIn = Number(src.suggested_buyin_dollars ?? src.buyIn ?? tc.buyIn);
          if (Number.isFinite(clonedBuyIn) && clonedBuyIn >= 10) setBuyIn(Math.round(clonedBuyIn));
          const clonedSponsor = Number(src.table_sponsor_dollars ?? tc.tableSponsorPrice);
          if (Number.isFinite(clonedSponsor) && clonedSponsor >= 25) setTableSponsorPrice(Math.round(clonedSponsor));
          if (src.cobrand_vendor_name || src.cobrandVendorName || tc.cobrandVendorName) {
            setCobrandVendorName(String(src.cobrand_vendor_name || src.cobrandVendorName || tc.cobrandVendorName));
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
      setStep1Done(true);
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
            if (savedTitle) {
              setEventTitle(savedTitle);
              setOrganizationName((prev) => prev || savedTitle);
            }
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 9) {
              setExpectedPlayers(Math.min(360, savedSeats));
            }
            if (body.table?.city) setCity((prev) => prev || body.table.city);
            if (body.table?.state) {
              const matched = getStateCharityGuide(String(body.table.state).trim());
              if (matched) {
                setSelectedStateCode(matched.code);
                setStateCode(matched.code);
              }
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

  const activeStateGuide = useMemo(
    () => getStateCharityGuide(selectedStateCode) || STATE_CHARITY_GUIDES[0],
    [selectedStateCode]
  );

  const handleStateGuideChange = (nextCode) => {
    setSelectedStateCode(nextCode);
    setStateCode(nextCode);
    const guide = getStateCharityGuide(nextCode);
    if (guide) {
      setPrizeMode(guide.recommendedPrizeMode);
    }
  };

  const plan = useMemo(
    () =>
      calculateCharityPlan({
        expectedPlayers,
        buyIn,
        durationHours,
        rebuyRate,
        tableSponsorPrice,
        charityRetainPct,
        prizeMode,
      }),
    [expectedPlayers, buyIn, durationHours, rebuyRate, tableSponsorPrice, charityRetainPct, prizeMode]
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
    setCurrentLevelIdx(0);
    setSecondsLeft((clockLevels[0]?.minutes || parsedFlyerStructure.defaultLevelMinutes || 20) * 60);
    if (parsedFlyerStructure.buyInDollars) {
      setBuyIn(Math.min(5000, Math.max(20, Math.round(parsedFlyerStructure.buyInDollars))));
    }
    setImportedStructureMeta({
      summaryLabel: parsedFlyerStructure.summaryLabel,
      buyInDollars: parsedFlyerStructure.buyInDollars,
      guaranteeDollars: parsedFlyerStructure.guaranteeDollars,
      startingChips: parsedFlyerStructure.startingChips,
      payoutPercentages: parsedFlyerStructure.payoutPercentages,
      parsedLevelCount: parsedFlyerStructure.parsedLevelCount,
    });
    if (step1Done && tableCode && captureToken) {
      fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captureToken,
          tableCode,
          code: tableCode,
          vertical: 'charities',
          eventTitle: eventTitle.trim() || organizationName.trim() || 'Charity Poker Fundraiser',
          currentLevel: 1,
          current_level: 1,
          remainingSeconds: (clockLevels[0]?.minutes || 20) * 60,
          remaining_seconds: (clockLevels[0]?.minutes || 20) * 60,
          isPaused: !clockRunning,
          is_paused: !clockRunning,
          blindStructure: clockLevels,
          blind_structure: clockLevels,
        }),
      }).catch(() => {});
    }
  };

  // Local-only 1-second projector timer (zero network calls)
  useEffect(() => {
    if (!clockRunning) return undefined;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        setCurrentLevelIdx((idx) => {
          const nextIdx = Math.min(activeBlindLevels.length - 1, idx + 1);
          const nextLvl = activeBlindLevels[nextIdx] || activeBlindLevels[activeBlindLevels.length - 1];
          setSecondsLeft((nextLvl?.minutes || 20) * 60);
          return nextIdx;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockRunning, activeBlindLevels]);

  const activeLevel = activeBlindLevels[currentLevelIdx] || activeBlindLevels[0];

  const syncCharityProjectorClock = useCallback(
    async ({
      nextLevelIdx = currentLevelIdx,
      nextSeconds = secondsLeft,
      nextPaused = !clockRunning,
    } = {}) => {
      if (!tableCode) return;
      const nowIso = new Date().toISOString();
      try {
        await fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            captureToken: captureToken || undefined,
            tableCode,
            code: tableCode,
            vertical: 'charities',
            eventTitle:
              eventTitle.trim() || organizationName.trim() || 'Charity Poker Fundraiser',
            currentLevel: nextLevelIdx + 1,
            current_level: nextLevelIdx + 1,
            remainingSeconds: nextSeconds,
            remaining_seconds: nextSeconds,
            isPaused: nextPaused,
            is_paused: nextPaused,
            levelStartedAt: nextPaused ? null : nowIso,
            level_started_at: nextPaused ? null : nowIso,
            maxSeats: plan.expectedPlayers,
            blindStructure: activeBlindLevels,
            blind_structure: activeBlindLevels,
            targetRaiseDollars: plan.estimatedNetRaise,
            target_raise_dollars: plan.estimatedNetRaise,
            suggestedBuyinDollars: buyIn,
            suggested_buyin_dollars: buyIn,
            tableSponsorDollars: tableSponsorPrice,
            table_sponsor_dollars: tableSponsorPrice,
            ...(parsedInitialSponsors.length > 0
              ? {
                  sponsorBanners: parsedInitialSponsors,
                  sponsor_banners: parsedInitialSponsors,
                }
              : {}),
          }),
        });
      } catch {
        /* local projector timer continues offline */
      }
    },
    [
      tableCode,
      captureToken,
      eventTitle,
      organizationName,
      currentLevelIdx,
      secondsLeft,
      clockRunning,
      plan.expectedPlayers,
      plan.estimatedNetRaise,
      activeBlindLevels,
      buyIn,
      tableSponsorPrice,
      parsedInitialSponsors,
    ]
  );

  const handleToggleProjectorClock = () => {
    const nextRunning = !clockRunning;
    setClockRunning(nextRunning);
    void syncCharityProjectorClock({
      nextLevelIdx: currentLevelIdx,
      nextSeconds: secondsLeft,
      nextPaused: !nextRunning,
    });
  };

  const handleStepProjectorLevel = (delta) => {
    const maxIdx = Math.max(0, activeBlindLevels.length - 1);
    const nextIdx = Math.max(0, Math.min(maxIdx, currentLevelIdx + delta));
    const nextSpec = activeBlindLevels[nextIdx] || activeBlindLevels[0];
    const nextSecs = (nextSpec?.minutes || 20) * 60;
    setCurrentLevelIdx(nextIdx);
    setSecondsLeft(nextSecs);
    void syncCharityProjectorClock({
      nextLevelIdx: nextIdx,
      nextSeconds: nextSecs,
      nextPaused: !clockRunning,
    });
  };

  const qrSvg = useMemo(() => {
    if (!tableCode) return '';
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}?src=qr_tent`,
        {
          margin: 3,
          pixelSize: 164,
          darkColor: '#070b14',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [tableCode]);

  const onlineWarmupUrl = useMemo(
    () =>
      buildClubArenaRescueUrl({
        tableCode: tableCode || 'CH-WARMUP',
        gameFormat: 'nlh',
        playersConfirmed: 6,
        fillWithAiHorses: true,
      }),
    [tableCode]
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
          vertical: 'charities',
          roleType: 'charity_organizer',
          organizationName: organizationName.trim() || eventTitle.trim() || undefined,
          eventTitle: eventTitle.trim() || undefined,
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
          state: stateCode || selectedStateCode || undefined,
          maxSeats: plan.expectedPlayers,
          language: lang,
          landingPath: router.asPath || '/start/charity-poker',
          requestVendorRfp,
          vendorRfpRequested: requestVendorRfp,
          ...utms,
          toolConfig: {
            expectedPlayers: plan.expectedPlayers,
            buyIn: plan.buyIn,
            tableSponsorPrice: plan.tableSponsorPrice,
            charityRetainPct: plan.charityRetainPct,
            prizeMode: plan.prizeMode,
            stateGuideCode: selectedStateCode,
            durationHours,
            cobrandVendorName: cobrandVendorName || null,
            blindLevels: activeBlindLevels,
            importedStructure: importedStructureMeta || null,
            requestVendorRfp,
            rfpTablesCount: Number(rfpTablesRequested) > 0 ? Number(rfpTablesRequested) : plan.tablesNeeded,
            rfpDealersCount: Number(rfpDealersRequested) > 0 ? Number(rfpDealersRequested) : plan.dealersRecommended,
            ...(parsedInitialSponsors.length > 0 ? { sponsorBanners: parsedInitialSponsors } : {}),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            tr(
              'Please Enter A Valid Organizer Email Or Mobile Number.',
              'Por Favor Ingresa Un Correo O Celular Valido.',
              'Por Favor Informe Um Email Ou Celular Valido.'
            )
        );
        return;
      }
      if (data.vendorRfpMatchSummary) {
        setVendorRfpMatchSummary(data.vendorRfpMatchSummary);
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
      setCurrentLevelIdx(0);
      setSecondsLeft((activeBlindLevels[0]?.minutes || 20) * 60);
      setStep1Done(true);
    } catch {
      setStep1Error(
        tr(
          'Network Error Unlocking Fundraiser Kit.',
          'Error De Red Al Guardar.',
          'Erro De Rede Ao Ativar Kit.'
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
      const fallbackOrg =
        organizationName.trim() ||
        tr('Annual Charity Poker Fundraiser', 'Fundacion Torneo Benefico', 'Torneio De Poker Beneficente');
      const fallbackTitle =
        eventTitle.trim() ||
        `${fallbackOrg} ${tr('Charity Poker Night', 'Noche De Poker Benefica', 'Noite De Poker Beneficente')}`;
      const dealerReferralCode = typeof router.query.dealer === 'string' ? router.query.dealer : '';
      const creatorReferralCode = typeof router.query.creator === 'string' ? router.query.creator : '';
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: 'charity_organizer',
          createCharityPage: true,
          organizationName: fallbackOrg,
          eventTitle: fallbackTitle,
          eventDate: eventDate || undefined,
          city: city || undefined,
          state: stateCode || selectedStateCode || undefined,
          expectedPlayers: plan.expectedPlayers,
          maxSeats: plan.expectedPlayers,
          tableCount: plan.tablesNeeded,
          buyIn: plan.buyIn,
          tableSponsorDollars: plan.tableSponsorPrice,
          prizeMode: plan.prizeMode,
          durationHours,
          cobrandVendorName: cobrandVendorName.trim() || undefined,
          onlineWarmupEnabled,
          requestVendorRfp,
          vendorRfpRequested: requestVendorRfp,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            expectedPlayers: plan.expectedPlayers,
            buyIn: plan.buyIn,
            tableSponsorPrice: plan.tableSponsorPrice,
            charityRetainPct: plan.charityRetainPct,
            prizeMode: plan.prizeMode,
            durationHours,
            cobrandVendorName: cobrandVendorName.trim() || null,
            blindLevels: activeBlindLevels,
            requestVendorRfp,
            rfpTablesCount: Number(rfpTablesRequested) > 0 ? Number(rfpTablesRequested) : plan.tablesNeeded,
            rfpDealersCount: Number(rfpDealersRequested) > 0 ? Number(rfpDealersRequested) : plan.dealersRecommended,
            ...(parsedInitialSponsors.length > 0 ? { sponsorBanners: parsedInitialSponsors } : {}),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(
          data.error ||
            tr(
              'Could Not Publish Charity Event Page.',
              'No Se Pudo Crear La Pagina Publica.',
              'Nao Foi Possivel Publicar A Pagina.'
            )
        );
        return;
      }
      if (data.tableCode) setTableCode(data.tableCode);
      if (data.charityEventUrl) setCharityEventUrl(data.charityEventUrl);
      if (data.vendorRfpMatchSummary) setVendorRfpMatchSummary(data.vendorRfpMatchSummary);
    } catch {
      setStep2Error(
        tr('Connection Error Creating Event Page.', 'Error De Conexion.', 'Erro De Conexao Ao Publicar.')
      );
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
          vertical: 'charities',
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
        setRosterError(data.error || 'Could Not Import Donor Roster.');
        return;
      }
      setRosterResult({
        imported: Number(data.importedCount ?? data.imported ?? data.rows?.length ?? 0),
        rejected: Number(data.rejectedCount ?? 0),
      });
      setRosterText('');
    } catch {
      setRosterError('Network Error Importing Donor Roster.');
    } finally {
      setRosterImporting(false);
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
      <GrowthConversionBridge />
      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(56, 189, 248, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(0, 212, 255, 0.12), transparent 40%), #070b14',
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
                <span>
                  {tr('<- All Poker Event Tools', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}
                </span>
              </Link>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <Link
                href="/guides/charity-poker-by-state"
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
                {tr('50-State Charity Guide', 'Guia De 50 Estados', 'Guia Dos 50 Estados')}
              </Link>

              <Link
                href="/start/casino-vendor"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: '#111827',
                  color: '#cbd5e1',
                  textDecoration: 'none',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                {tr('Casino Vendor Fleet Suite', 'Modo Proveedor De Mesas', 'Modo Aluguel De Mesas')}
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

            {previewBannerLabel && !step1Done ? (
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
              <div
                style={{
                  display: 'inline-block',
                  marginBottom: '10px',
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
              </div>
            ) : null}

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
                  'No-Cost Nonprofit Fundraiser Night-In-A-Box',
                  'Kit Sin Costo Para Recaudacion Benefica',
                  'Kit Sem Custo Para Evento Beneficente'
                )}
              </span>
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {tr(
                'Charity Poker Fundraiser Revenue And 3.5-Hour Blind Structure Planner',
                'Planificador De Ingresos Y Estructura De 3.5 Horas Para Torneo Benefico',
                'Planejador De Arrecadacao E Estrutura De 3.5 Horas Para Torneio Beneficente'
              )}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '800px' }}>
              {tr(
                'Select Your State Organizer Guide And Prize Format Below To Model Net Charity Proceeds, Unlock Your Projector Clock, And Publish A Public Donor & Table-Sponsor Page.',
                'Selecciona Tu Guia Estatal Y Formato De Premios Para Proyectar Tu Recaudacion Neta, Activar El Reloj De Proyector Y Publicar Tu Pagina De Patrocinadores.',
                'Selecione O Guia Do Seu Estado E O Formato De Premios Para Projetar Sua Arrecadacao, Ativar O Relogio De Projetor E Publicar Sua Pagina De Patrocinadores.'
              )}
            </p>
          </section>

          {/* 50-STATE ORGANIZER GUIDE SELECTOR & PRIZE MODE TOGGLE */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.32)',
              borderRadius: '18px',
              padding: '20px',
              marginBottom: '20px',
              display: 'grid',
              gap: '14px',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '14px',
                alignItems: 'end',
              }}
            >
              <div>
                <label
                  htmlFor="ch-state-guide"
                  style={{ display: 'block', fontSize: '13px', fontWeight: 800, color: '#38bdf8', marginBottom: '6px' }}
                >
                  50-State + DC Charitable Gaming Organizer Guide
                </label>
                <select
                  id="ch-state-guide"
                  value={selectedStateCode}
                  onChange={(e) => handleStateGuideChange(e.target.value)}
                  style={{
                    width: '100%',
                    minHeight: '48px',
                    borderRadius: '12px',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 14px',
                    fontSize: '16px',
                    fontWeight: 700,
                  }}
                >
                  {STATE_CHARITY_GUIDES.map((g) => (
                    <option key={g.code} value={g.code}>
                      {`${g.name} (${g.code}) · Recommended: ${g.recommendedPrizeMode === 'prize_in_kind' ? 'Donated Prizes' : 'Cash Split Permit'}`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#cbd5e1', marginBottom: '6px' }}>
                  Prize Format Mode
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setPrizeMode('prize_in_kind')}
                    style={{
                      minHeight: '48px',
                      padding: '0 12px',
                      borderRadius: '12px',
                      border:
                        prizeMode === 'prize_in_kind'
                          ? '2px solid #38bdf8'
                          : '1px solid rgba(255, 255, 255, 0.16)',
                      background: prizeMode === 'prize_in_kind' ? 'rgba(56, 189, 248, 0.18)' : '#070b14',
                      color: prizeMode === 'prize_in_kind' ? '#5cc8fb' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Non-Cash Donated Prize & Raffle Mode
                  </button>

                  <button
                    type="button"
                    onClick={() => setPrizeMode('cash_split')}
                    style={{
                      minHeight: '48px',
                      padding: '0 12px',
                      borderRadius: '12px',
                      border:
                        prizeMode === 'cash_split'
                          ? '2px solid #00d4ff'
                          : '1px solid rgba(255, 255, 255, 0.16)',
                      background: prizeMode === 'cash_split' ? 'rgba(0, 212, 255, 0.16)' : '#070b14',
                      color: prizeMode === 'cash_split' ? '#38bdf8' : '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Cash Prize Split
                  </button>
                </div>
              </div>
            </div>

            {activeStateGuide && (
              <div
                style={{
                  background: '#070b14',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '14px',
                  padding: '14px 16px',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#ffffff' }}>
                    {`${activeStateGuide.name} Official Agency: `}
                    <a
                      href={activeStateGuide.agencyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#38bdf8', textDecoration: 'underline' }}
                    >
                      {activeStateGuide.agencyName}
                    </a>
                  </div>

                  <Link
                    href={`/guides/charity-poker-by-state/${encodeURIComponent(activeStateGuide.slug)}`}
                    style={{ fontSize: '13px', fontWeight: 800, color: '#5cc8fb', textDecoration: 'none' }}
                  >
                    {`Read ${activeStateGuide.name} State Guide & Checklist ->`}
                  </Link>
                </div>

                <div style={{ fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {activeStateGuide.summary}
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: 1.45 }}>
                  {CHARITY_COMPLIANCE_DISCLAIMER}
                </div>
              </div>
            )}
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
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                {tr('Projected Net Charity Raise', 'Recaudacion Neta Proyectada', 'Arrecadacao Liquida Projetada')}
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.netCharityRaise.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {plan.prizeMode === 'prize_in_kind'
                  ? '100% Entry Donations Retained + Table Sponsors'
                  : `Includes ${plan.charityRetainPct}% Entry Retain + Table Sponsors`}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(0, 212, 255, 0.11)',
                border: '1px solid rgba(0, 212, 255, 0.35)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                {tr('Table Sponsorship Revenue', 'Ingresos Por Patrocinio De Mesas', 'Receita De Patrocinio De Mesas')}
              </div>
              <div style={{ fontSize: '30px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {`$${plan.sponsorDollars.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {`${plan.tablesNeeded} ${tr('Tables', 'Mesas', 'Mesas')} x $${plan.tableSponsorPrice.toLocaleString()}`}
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
                {plan.prizeMode === 'prize_in_kind'
                  ? 'Donated Prize & Trophy Format'
                  : tr('Cash Prize Pool Allocation', 'Fondo De Premios En Efectivo', 'Premiacao Em Dinheiro')}
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                {plan.prizeMode === 'prize_in_kind'
                  ? 'Donated Sponsors'
                  : `$${plan.prizePoolDollars.toLocaleString()}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {`With ${plan.estimatedRebuys} Est. Add-On Boosts ($${plan.rebuyPrice})`}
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
                {tr('Tables And Dealers Recommended', 'Mesas Y Crupieres Recomendados', 'Mesas E Dealers Recomendados')}
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, color: '#5cc8fb', marginTop: '4px' }}>
                {`${plan.tablesNeeded} / ${plan.dealersRecommended}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '4px' }}>
                {`${plan.tablesNeeded} Tables (9-Max) And ${plan.dealersRecommended} Dealers`}
              </div>
            </div>
          </section>

          {/* PROJECTOR CLOCK BAR WHEN UNLOCKED */}
          {step1Done && (
            <section
              style={{
                background: '#111827',
                border: '2px solid rgba(56, 189, 248, 0.45)',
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
                <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb' }}>
                  {`PROJECTOR CLOCK UNLOCKED · ${tableCode}`}
                </div>
                <div style={{ fontSize: '46px', fontWeight: 900, fontVariantNumeric: 'tabular-nums', margin: '4px 0' }}>
                  {formatClock(secondsLeft)}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: '#38bdf8', marginBottom: '12px' }}>
                  {`Level ${activeLevel?.level || 1}: ${activeLevel?.smallBlind?.toLocaleString()} / ${activeLevel?.bigBlind?.toLocaleString()}`}
                  {activeLevel?.ante ? ` (Ante ${activeLevel.ante.toLocaleString()})` : ''}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={handleToggleProjectorClock}
                    style={{
                      minHeight: '48px',
                      padding: '0 18px',
                      borderRadius: '10px',
                      border: 'none',
                      background: clockRunning ? '#00d4ff' : '#f4f8ff',
                      color: '#070b14',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {clockRunning ? 'Pause Projector Clock' : 'Start Projector Clock'}
                  </button>

                  <button
                    type="button"
                    disabled={currentLevelIdx <= 0}
                    onClick={() => handleStepProjectorLevel(-1)}
                    style={{
                      minHeight: '48px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.32)',
                      background: '#081121',
                      color: '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '13.5px',
                      cursor: currentLevelIdx <= 0 ? 'default' : 'pointer',
                    }}
                  >
                    Prev Level
                  </button>

                  <button
                    type="button"
                    disabled={currentLevelIdx >= activeBlindLevels.length - 1}
                    onClick={() => handleStepProjectorLevel(1)}
                    style={{
                      minHeight: '48px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.32)',
                      background: '#081121',
                      color: '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '13.5px',
                      cursor: currentLevelIdx >= activeBlindLevels.length - 1 ? 'default' : 'pointer',
                    }}
                  >
                    Next Level
                  </button>

                  <Link
                    href={`/tv/${encodeURIComponent(tableCode)}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.48)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '14px',
                    }}
                  >
                    Launch 4K Gala TV Clock
                  </Link>

                  <Link
                    href={`/table-tent/${encodeURIComponent(tableCode)}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#5cc8fb',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '14px',
                    }}
                  >
                    Printable Table-Tent QR
                  </Link>

                  <a
                    href={onlineWarmupUrl}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '48px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(0, 212, 255, 0.45)',
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '14px',
                    }}
                  >
                    Pre-Event Online Warmup Table
                  </a>

                  {(Boolean(rebookCode) || (recurrenceRule !== 'none' && Boolean(captureToken))) && (
                    <button
                      type="button"
                      disabled={resetRosterLoading}
                      onClick={handleResetRecurringRoster}
                      style={{
                        minHeight: '48px',
                        padding: '0 16px',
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
                  )}
                </div>
                {resetRosterMsg && (
                  <div style={{ marginTop: '8px', fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                    {resetRosterMsg}
                  </div>
                )}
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
                    Donor Table Check-In QR
                  </div>
                  <div>
                    Donors Scan At Their Sponsored Table For Live Pocket Blinds And Updates.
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
                {tr(
                  '1. Customize Fundraiser Assumptions',
                  '1. Ajusta Los Parametros Del Evento',
                  '1. Ajuste Os Parametros Do Evento'
                )}
              </h2>

              <div style={{ display: 'grid', gap: '14px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <label htmlFor="ch-players" style={{ fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1' }}>
                      Expected Donor Players
                    </label>
                    <span style={{ fontWeight: 800, color: '#5cc8fb' }}>{plan.expectedPlayers}</span>
                  </div>
                  <input
                    id="ch-players"
                    type="range"
                    min="18"
                    max="360"
                    step="9"
                    value={expectedPlayers}
                    onChange={(e) => setExpectedPlayers(Number(e.target.value))}
                    style={{ width: '100%', minHeight: '48px', accentColor: '#38bdf8', cursor: 'pointer' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label htmlFor="ch-buyin" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                      Suggested Entry ($)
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
                    <label htmlFor="ch-sponsor" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                      Table Sponsor Tier ($)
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
                    <label htmlFor="ch-retain" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                      Charity Retain (%)
                    </label>
                    <input
                      id="ch-retain"
                      type="number"
                      min="20"
                      max="100"
                      disabled={prizeMode === 'prize_in_kind'}
                      value={prizeMode === 'prize_in_kind' ? 100 : charityRetainPct}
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
                        opacity: prizeMode === 'prize_in_kind' ? 0.65 : 1,
                      }}
                    />
                  </div>

                  <div>
                    <label htmlFor="ch-hours" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                      Event Duration (Hours)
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
                      Donor Add-On / Re-Entry Rate
                    </label>
                    <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#38bdf8' }}>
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
                    style={{ width: '100%', minHeight: '48px', accentColor: '#00d4ff', cursor: 'pointer' }}
                  />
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
                      Instant Gala Structure Importer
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
                        Paste Any Charity Gala Flyer, TD Blind Sheet, Or CSV Schedule
                      </span>
                      <button
                        type="button"
                        data-testid="load-sample-flyer-btn"
                        onClick={() => setFlyerRawText(SAMPLE_CHARITY_FLYER_TEXT)}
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
                      aria-label="Paste Charity Tournament Flyer Or Blind Sheet"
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
                                key={`ch-imp-${idx}`}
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

              <div style={{ marginTop: '18px' }}>
                <div style={{ fontSize: '14px', fontWeight: 800, color: '#cbd5e1', marginBottom: '8px' }}>
                  {`${durationHours}-Hour Fundraiser Blind Schedule (Starting Stack ${plan.startingStack.toLocaleString()})`}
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
                        <th style={{ padding: '8px 12px' }}>Lvl</th>
                        <th style={{ padding: '8px 12px' }}>SB / BB</th>
                        <th style={{ padding: '8px 12px' }}>Ante</th>
                        <th style={{ padding: '8px 12px' }}>Min</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeBlindLevels.map((lvl) => (
                        <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '7px 12px', fontWeight: 800, color: '#5cc8fb' }}>{lvl.level}</td>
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

            {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE -> PUBLIC /charity/[slug] BUILDER + ROSTER IMPORTER */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '18px',
                padding: '24px 22px',
                boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
              }}
            >
              {!step1Done ? (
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
                      'STEP 1 OF 2 · NO-COST ORGANIZER KIT',
                      'PASO 1 DE 2 · KIT DEL ORGANIZADOR',
                      'PASSO 1 DE 2 · KIT DO ORGANIZADOR'
                    )}
                  </div>

                  <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                    {tr(
                      'Unlock Projector Clock And Public Donor RSVP Page',
                      'Desbloquea El Reloj De Proyector Y Pagina De Patrocinadores',
                      'Desbloqueie O Relogio De Projetor E Pagina De Patrocinadores'
                    )}
                  </h2>

                  <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {tr(
                      'Save Your Fundraiser Revenue Model, Unlock The Projector Tournament Clock, And Prepare Your Public Donor & Table-Sponsor Page.',
                      'Guarda Tu Plan Financiero Y Activa Tu Reloj De Torneo Con Carpas QR Imprimibles Para Cada Mesa Patrocinada.',
                      'Salve Seu Plano Financeiro E Ative O Relogio De Torneio Com Cartoes QR Imprimiveis Para Cada Mesa Patrocinada.'
                    )}
                  </p>

                  <GrowthFastUnlockBar
                    vertical="charities"
                    roleType="charity_organizer"
                    lang={lang}
                    buildExtraPayload={() => ({
                      city: city || undefined,
                      state: stateCode || selectedStateCode || undefined,
                      maxSeats: plan.expectedPlayers,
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
                      landingPath: router.asPath || '/start/charity-poker',
                      requestVendorRfp,
                      vendorRfpRequested: requestVendorRfp,
                      ...resolveGrowthAttributionUtms({
                        query: router.query,
                        firstTouch: firstTouchMetadata(),
                      }),
                      toolConfig: {
                        expectedPlayers: plan.expectedPlayers,
                        buyIn: plan.buyIn,
                        tableSponsorPrice: plan.tableSponsorPrice,
                        charityRetainPct: plan.charityRetainPct,
                        prizeMode: plan.prizeMode,
                        stateGuideCode: selectedStateCode,
                        durationHours,
                        blindLevels: activeBlindLevels,
                        requestVendorRfp,
                        rfpTablesCount: Number(rfpTablesRequested) > 0 ? Number(rfpTablesRequested) : plan.tablesNeeded,
                        rfpDealersCount: Number(rfpDealersRequested) > 0 ? Number(rfpDealersRequested) : plan.dealersRecommended,
                        ...(parsedInitialSponsors.length > 0
                          ? { sponsorBanners: parsedInitialSponsors }
                          : {}),
                      },
                    })}
                    onGeoDetected={({ city: gCity, state: gState }) => {
                      if (gCity) setCity((prev) => prev || gCity);
                      if (gState) {
                        const matched = getStateCharityGuide(gState);
                        if (matched && !router.query.state) {
                          setSelectedStateCode(matched.code);
                          setStateCode(matched.code);
                        }
                      }
                    }}
                    onFastUnlocked={(data, seed) => {
                      const nextToken = data.captureToken || '';
                      const nextCode = data.tableCode || '';
                      setCaptureToken(nextToken);
                      setTableCode(nextCode);
                      if (data.vendorRfpMatchSummary) {
                        setVendorRfpMatchSummary(data.vendorRfpMatchSummary);
                      }
                      if (seed.email && !email) setEmail(seed.email);
                      if (typeof window !== 'undefined' && nextToken && nextCode) {
                        try {
                          window.localStorage.setItem(`sp_host_token_${nextCode}`, nextToken);
                        } catch {
                          /* ignore */
                        }
                      }
                      setCurrentLevelIdx(0);
                      setSecondsLeft((plan.blindLevels[0]?.minutes || 20) * 60);
                      setStep1Done(true);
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
                          {`Did You Mean ${emailSuggestion}? Tap To Fix`}
                        </button>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: '14px' }}>
                    <div>
                      <label htmlFor="ch-email" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Organizer Email Address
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
                      <label htmlFor="ch-phone" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Or Organizer Mobile Number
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

                    <div>
                      <label
                        htmlFor="ch-initial-sponsors"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        Initial Table Sponsors (For 4K Wall TV Rotation)
                      </label>
                      <textarea
                        id="ch-initial-sponsors"
                        data-testid="charity-initial-sponsors-input"
                        rows={3}
                        value={initialSponsorsText}
                        onChange={(e) => setInitialSponsorsText(e.target.value)}
                        placeholder="Example: Lone Star Steakhouse | Title Gala Sponsor | Official Dinner Partner"
                        aria-label="Initial Table Sponsors For 4K Wall TV Rotation"
                        style={{
                          width: '100%',
                          borderRadius: '12px',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: '#070b14',
                          color: '#ffffff',
                          padding: '10px 14px',
                          fontSize: '14px',
                          boxSizing: 'border-box',
                        }}
                      />
                      {parsedInitialSponsors.length > 0 ? (
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#38bdf8', marginTop: '4px' }}>
                          {`${parsedInitialSponsors.length} Sponsor${parsedInitialSponsors.length === 1 ? '' : 's'} Queued For 4K TV Spotlight Rotation`}
                        </div>
                      ) : null}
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
                        Send Me SMS Donor RSVP And Sponsor Pledge Alerts (Reply STOP To Opt Out)
                      </span>
                    </label>

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        minHeight: '48px',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        background: '#081121',
                        border: '1px solid rgba(56, 189, 248, 0.38)',
                        cursor: 'pointer',
                        fontSize: '13px',
                        color: '#f8fafc',
                        lineHeight: 1.4,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={requestVendorRfp}
                        onChange={(e) => setRequestVendorRfp(e.target.checked)}
                        style={{ width: '20px', height: '20px', accentColor: '#38bdf8', flexShrink: 0, fontSize: '16px' }}
                      />
                      <span>
                        Need Certified Poker Tables &amp; Professional Dealers For This Gala? Match With Local Casino Party Vendors
                      </span>
                    </label>

                    {requestVendorRfp ? (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                          gap: '10px',
                        }}
                      >
                        <input
                          type="number"
                          min="1"
                          max="200"
                          value={rfpTablesRequested}
                          onChange={(e) => setRfpTablesRequested(e.target.value)}
                          placeholder={`Tables Needed (${plan.tablesNeeded})`}
                          aria-label="Poker Tables Requested"
                          style={{
                            width: '100%',
                            minHeight: '44px',
                            borderRadius: '10px',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            background: '#060d1a',
                            color: '#f8fafc',
                            padding: '0 12px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                          }}
                        />
                        <input
                          type="number"
                          min="1"
                          max="200"
                          value={rfpDealersRequested}
                          onChange={(e) => setRfpDealersRequested(e.target.value)}
                          placeholder={`Dealers Needed (${plan.dealersRecommended})`}
                          aria-label="Professional Dealers Requested"
                          style={{
                            width: '100%',
                            minHeight: '44px',
                            borderRadius: '10px',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            background: '#060d1a',
                            color: '#f8fafc',
                            padding: '0 12px',
                            fontSize: '16px',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    ) : null}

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
                        ? 'Unlocking Charity Kit...'
                        : 'Unlock Projector Clock & Public RSVP Builder'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'grid', gap: '20px' }}>
                  {vendorRfpMatchSummary ? (
                    <div
                      role="status"
                      data-testid="vendor-rfp-match-summary"
                      style={{
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '1.5px solid #38bdf8',
                        borderRadius: '14px',
                        padding: '14px 16px',
                        color: '#f8fafc',
                        fontSize: '13.5px',
                        fontWeight: 800,
                      }}
                    >
                      {typeof vendorRfpMatchSummary === 'string'
                        ? vendorRfpMatchSummary
                        : vendorRfpMatchSummary.summary ||
                          vendorRfpMatchSummary.message ||
                          `Casino Party Vendor & Certified Dealer RFP Dispatched (${Number(
                            vendorRfpMatchSummary.matchedVendorsCount ??
                              vendorRfpMatchSummary.matchedVendors ??
                              0
                          )} Local Vendors, ${Number(
                            vendorRfpMatchSummary.matchedDealersCount ??
                              vendorRfpMatchSummary.matchedDealers ??
                              0
                          )} Certified Dealers Matched)!`}
                    </div>
                  ) : null}

                  {charityEventUrl && (
                    <div
                      style={{
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '2px solid #38bdf8',
                        borderRadius: '16px',
                        padding: '18px',
                      }}
                    >
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                        LIVE PUBLIC CHARITY RSVP PAGE CREATED!
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 900, color: '#ffffff', margin: '6px 0 12px' }}>
                        Share Your Public Donor Seat RSVP And Sponsor-A-Table Page
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        {isClubArenaHref(charityEventUrl) ? (
                          <a
                            href={charityEventUrl}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '48px',
                              padding: '0 18px',
                              borderRadius: '12px',
                              background: '#38bdf8',
                              color: '#070b14',
                              textDecoration: 'none',
                              fontWeight: 900,
                              fontSize: '14.5px',
                            }}
                          >
                            View Live Charity RSVP Page
                          </a>
                        ) : (
                          <Link
                            href={charityEventUrl}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '48px',
                              padding: '0 18px',
                              borderRadius: '12px',
                              background: '#38bdf8',
                              color: '#070b14',
                              textDecoration: 'none',
                              fontWeight: 900,
                              fontSize: '14.5px',
                            }}
                          >
                            View Live Charity RSVP Page
                          </Link>
                        )}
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
                          {copiedPublicUrl ? 'Link Copied!' : 'Copy Public Donor Link'}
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
                        background: 'rgba(0, 212, 255, 0.14)',
                        color: '#38bdf8',
                        fontSize: '12px',
                        fontWeight: 800,
                        marginBottom: '10px',
                      }}
                    >
                      STEP 2 OF 2 · LAUNCH PUBLIC DONOR RSVP PAGE
                    </div>

                    <h2 style={{ margin: '0 0 12px', fontSize: '20px', fontWeight: 900 }}>
                      Publish Your Public Donor RSVP And Table-Sponsor Page
                    </h2>

                    {step2Error && (
                      <div
                        role="alert"
                        style={{
                          background: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid #ef4444',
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
                        <label htmlFor="ch-org" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                          Nonprofit Or Organization Name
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
                        <label htmlFor="ch-title" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                          Fundraiser Event Title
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
                          <label htmlFor="ch-date" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                            Event Date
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
                              fontSize: '16px',
                              boxSizing: 'border-box',
                            }}
                          />
                        </div>

                        <div>
                          <label htmlFor="ch-city" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                            City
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
                          <label htmlFor="ch-state" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                            State
                          </label>
                          <input
                            id="ch-state"
                            type="text"
                            value={stateCode}
                            onChange={(e) => setStateCode(e.target.value.toUpperCase())}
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
                        <label htmlFor="ch-vendor-name" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                          Partner Casino Event Vendor Name (Optional)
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
                          background: 'rgba(0, 212, 255, 0.08)',
                          border: '1px solid rgba(0, 212, 255, 0.3)',
                          cursor: 'pointer',
                          fontSize: '13px',
                          color: '#e2e8f0',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={onlineWarmupEnabled}
                          onChange={(e) => setOnlineWarmupEnabled(e.target.checked)}
                          style={{ width: '20px', height: '20px', accentColor: '#00d4ff', flexShrink: 0 }}
                        />
                        <span>
                          Enable Pre-Event Online Donor Warm-Up Practice Table On Public RSVP Page
                        </span>
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          minHeight: '48px',
                          padding: '8px 12px',
                          borderRadius: '12px',
                          background: '#081121',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          cursor: 'pointer',
                          fontSize: '13px',
                          color: '#f8fafc',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={requestVendorRfp}
                          onChange={(e) => setRequestVendorRfp(e.target.checked)}
                          style={{ width: '20px', height: '20px', accentColor: '#38bdf8', flexShrink: 0, fontSize: '16px' }}
                        />
                        <span>
                          Need Certified Poker Tables &amp; Professional Dealers For This Gala? Match With Local Casino Party Vendors
                        </span>
                      </label>

                      {requestVendorRfp ? (
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                            gap: '10px',
                          }}
                        >
                          <input
                            type="number"
                            min="1"
                            max="200"
                            value={rfpTablesRequested}
                            onChange={(e) => setRfpTablesRequested(e.target.value)}
                            placeholder={`Tables Needed (${plan.tablesNeeded})`}
                            aria-label="Step 2 Poker Tables Requested"
                            style={{
                              width: '100%',
                              minHeight: '44px',
                              borderRadius: '10px',
                              border: '1px solid rgba(56, 189, 248, 0.4)',
                              background: '#060d1a',
                              color: '#f8fafc',
                              padding: '0 12px',
                              fontSize: '16px',
                              boxSizing: 'border-box',
                            }}
                          />
                          <input
                            type="number"
                            min="1"
                            max="200"
                            value={rfpDealersRequested}
                            onChange={(e) => setRfpDealersRequested(e.target.value)}
                            placeholder={`Dealers Needed (${plan.dealersRecommended})`}
                            aria-label="Step 2 Professional Dealers Requested"
                            style={{
                              width: '100%',
                              minHeight: '44px',
                              borderRadius: '10px',
                              border: '1px solid rgba(56, 189, 248, 0.4)',
                              background: '#060d1a',
                              color: '#f8fafc',
                              padding: '0 12px',
                              fontSize: '16px',
                              boxSizing: 'border-box',
                            }}
                          />
                        </div>
                      ) : null}

                      <button
                        type="submit"
                        disabled={step2Loading}
                        style={{
                          width: '100%',
                          minHeight: '52px',
                          borderRadius: '14px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                          color: '#070b14',
                          fontWeight: 900,
                          fontSize: '15.5px',
                          cursor: step2Loading ? 'wait' : 'pointer',
                        }}
                      >
                        {step2Loading
                          ? 'Publishing Live Donor RSVP Page...'
                          : charityEventUrl
                            ? 'Update Public Charity RSVP Page'
                            : 'Create Live Donor RSVP And Sponsor Page'}
                      </button>
                    </div>
                  </form>

                  {/* 1-CLICK OPTED-IN DONOR / PLAYER ROSTER IMPORTER */}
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
                    <div style={{ fontSize: '14px', fontWeight: 900, color: '#5cc8fb' }}>
                      1-Click Opted-In Donor & Past Player Roster Importer
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                      Paste Prior Year Opted-In Donor Or Sponsor Contacts (Name, Email, Or Phone Per Line) To Pre-Load Your Event Guest List.
                    </div>

                    {rosterError && (
                      <div style={{ color: '#fca5a5', fontSize: '13px', fontWeight: 700 }}>{rosterError}</div>
                    )}
                    {rosterResult && (
                      <div style={{ color: '#5cc8fb', fontSize: '13px', fontWeight: 800 }}>
                        {`Imported ${rosterResult.imported} Opted-In Donor Contacts (${rosterResult.rejected} Skipped).`}
                      </div>
                    )}

                    <textarea
                      rows={3}
                      value={rosterText}
                      onChange={(e) => setRosterText(e.target.value)}
                      placeholder={'Jordan Taylor, Jordan@SponsorCo.com, 555-321-7890'}
                      aria-label="Paste Opted-In Donor Roster"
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
                      <span>I Confirm Every Imported Donor Or Sponsor Contact Explicitly Opted In</span>
                    </label>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                      <button
                        type="submit"
                        disabled={rosterImporting || !rosterText.trim() || !optedInConfirmed}
                        style={{
                          flex: 1,
                          minHeight: '46px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: 'rgba(56, 189, 248, 0.16)',
                          color: '#5cc8fb',
                          fontWeight: 900,
                          fontSize: '14px',
                          cursor: rosterImporting ? 'wait' : 'pointer',
                        }}
                      >
                        {rosterImporting ? 'Importing Donors...' : 'Import Opted-In Donor Roster'}
                      </button>

                      <a
                        href={onlineWarmupUrl}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(0, 212, 255, 0.4)',
                          background: 'rgba(0, 212, 255, 0.12)',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13.5px',
                        }}
                      >
                        Pre-Event Online Warmup
                      </a>
                    </div>
                  </form>

                  {/* HOST-AUTHENTICATED 501(C)(3) SPONSOR & PLEDGE CSV EXPORT */}
                  {(resolvedCharitySlug || tableCode) ? (
                    <div
                      data-testid="charity-start-sponsors-csv-card"
                      style={{
                        background: '#081121',
                        border: '1px solid rgba(56, 189, 248, 0.38)',
                        borderRadius: '16px',
                        padding: '16px',
                        display: 'grid',
                        gap: '10px',
                        minWidth: 0,
                        maxWidth: '100%',
                      }}
                    >
                      <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#38bdf8' }}>
                        {'501(c)(3) Donor Receipt & Sponsor Accounting Ledger Export'}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <input
                          type="password"
                          autoComplete="off"
                          value={exportHostPin}
                          onChange={(e) => setExportHostPin(e.target.value)}
                          placeholder="Host PIN (Optional When Unlocked)"
                          aria-label="Host PIN For Accounting CSV Export"
                          style={{
                            flex: '1 1 180px',
                            minWidth: 0,
                            maxWidth: '100%',
                            minHeight: '44px',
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
                          type="button"
                          disabled={exportSponsorsBusy}
                          onClick={() => void handleExportCharitySponsorsCsv()}
                          data-testid="export-charity-sponsors-csv-btn"
                          style={{
                            minHeight: '44px',
                            padding: '0 16px',
                            borderRadius: '10px',
                            border: '1px solid rgba(56, 189, 248, 0.5)',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            fontWeight: 900,
                            fontSize: '13.5px',
                            cursor: exportSponsorsBusy ? 'wait' : 'pointer',
                          }}
                        >
                          {exportSponsorsBusy
                            ? 'Exporting CSV...'
                            : 'Export 501(c)(3) Sponsor & Pledge CSV'}
                        </button>
                      </div>
                      {exportSponsorsErr ? (
                        <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                          {exportSponsorsErr}
                        </div>
                      ) : null}
                      {exportSponsorsMsg ? (
                        <div role="status" style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                          {exportSponsorsMsg}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )}
            </section>
          </div>

          {/* DELIVERABLE #18: 1-CLICK PRINTABLE NONPROFIT BOARD & TABLE-SPONSOR APPROVAL PACKET */}
          <style>{`
            @media print {
              body { background: #ffffff !important; color: #060d1a !important; }
              .sp-charity-board-packet {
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
                  {'501(c)(3) Committee & Corporate Sponsor One-Pager'}
                </div>
                <h2 style={{ margin: '4px 0 0', fontSize: '19px', fontWeight: 900 }}>
                  Nonprofit Board &amp; Table-Sponsor Approval Packet
                </h2>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowBoardPacket((prev) => !prev)}
                  style={{
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: showBoardPacket ? '#1d4ed8' : '#0c192e',
                    color: '#f8fafc',
                    fontWeight: 800,
                    fontSize: '13.5px',
                    cursor: 'pointer',
                  }}
                >
                  {showBoardPacket ? 'Hide Board And Sponsor Packet' : 'Print Board And Sponsor Packet'}
                </button>

                {showBoardPacket ? (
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
                    Print Or Save Board Packet PDF
                  </button>
                ) : null}
              </div>
            </div>

            {showBoardPacket ? (
              <div
                className="sp-charity-board-packet"
                data-testid="charity-board-sponsor-packet"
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
                      Nonprofit Board Resolution &amp; Corporate Table-Sponsor Brief
                    </div>
                    <h3 style={{ margin: '4px 0', fontSize: '22px', fontWeight: 900 }}>
                      {eventTitle.trim() || organizationName.trim() || 'Annual Charity Poker Gala Fundraiser'}
                    </h3>
                    <div style={{ fontSize: '13.5px', color: '#cbd5e1' }}>
                      {`${activeStateGuide.name} (${activeStateGuide.code}) · ${
                        prizeMode === 'prize_in_kind'
                          ? 'Non-Cash Donated Prize-In-Kind Compliance Format'
                          : 'Regulated Charity Cash Prize Split Format'
                      }`}
                    </div>
                  </div>

                  {boardPacketQrSvg ? (
                    <div
                      style={{
                        background: '#ffffff',
                        padding: '6px',
                        borderRadius: '10px',
                        lineHeight: 0,
                      }}
                      dangerouslySetInnerHTML={{ __html: boardPacketQrSvg }}
                    />
                  ) : null}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                    gap: '12px',
                  }}
                >
                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>Projected Net Charity Proceeds</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                      {`$${Number(plan.netCharityRaise ?? plan.netToCharity ?? 0).toLocaleString()}`}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                      {`${plan.expectedPlayers} Donors Across ${plan.tablesNeeded} Tables`}
                    </div>
                  </div>

                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>Table Sponsorship Revenue</div>
                    <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                      {`$${Number(plan.sponsorDollars ?? plan.totalSponsorRevenue ?? 0).toLocaleString()}`}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                      {`${plan.tablesNeeded} Tables At $${tableSponsorPrice} / Table`}
                    </div>
                  </div>

                  <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', fontWeight: 700 }}>Prize Structure &amp; Timing</div>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                      {prizeMode === 'prize_in_kind' ? '100% Retained + Donated Prizes' : `${charityRetainPct}% Retained By Charity`}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                      {`Capped ${durationHours}-Hour Gala Schedule`}
                    </div>
                  </div>
                </div>

                <div style={{ background: '#081121', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px', fontSize: '13px', color: '#cbd5e1', lineHeight: 1.55 }}>
                  <div>
                    <strong>Table-Sponsor Tier Benefits:</strong>{' '}
                    {'Dedicated Company Logo On Felt QR Table-Tent, Recognition On The 4K Gala Projector Blind Clock, 2 Complimentary VIP Player Seats At Sponsored Table, And Public Link On The Official /charity Event Page.'}
                  </div>
                  <div style={{ marginTop: '6px', color: '#94a3b8', fontSize: '12px' }}>
                    {`${activeStateGuide.agencyName}: ${activeStateGuide.summary} ${CHARITY_COMPLIANCE_DISCLAIMER}`}
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </>
  );
}
