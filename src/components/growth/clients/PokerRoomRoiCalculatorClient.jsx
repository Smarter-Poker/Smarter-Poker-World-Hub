import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { callbackSavedText, setupCallSavedText, setupCallSlots } from '../../../lib/growth/commanderDemoRequest.mjs';
import { estimateMetroActivePlayerDemand } from '../../../lib/growth/structureSheetImporter.mjs';
import { useRouter } from 'next/router';

const COMMANDER_FLAT_MONTHLY_USD = 299;
const COMMANDER_CHARITY_MONTHLY_USD = 199;
const COMMANDER_FIRST_MONTH_USD = 1;
const OUTREACH_TOKEN_RE = /^ao_[0-9a-f]{16,64}$/i;
const EMAIL_BASIC_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function calculateRoiWithContractOverlap({
  tables = 14,
  dailyTournaments = 2,
  legacyPerTableFee = 85,
  legacyServerSupportMonthly = 180,
  tierMode = 'club',
  remainingContractMonths = 0,
} = {}) {
  const safeTables = clampInt(tables, 1, 120, 14);
  const safeTournaments = clampInt(dailyTournaments, 0, 12, 2);
  const safeLegacyFee = clampInt(legacyPerTableFee, 20, 250, 85);
  const safeSupport = clampInt(legacyServerSupportMonthly, 0, 600, 180);
  const overlapMonths = clampInt(remainingContractMonths, 0, 12, 0);

  const commanderMonthly =
    tierMode === 'charity' ? COMMANDER_CHARITY_MONTHLY_USD : COMMANDER_FLAT_MONTHLY_USD;
  const legacyTableMonthly = safeTables * safeLegacyFee;
  const legacyTournamentModuleMonthly = safeTournaments > 0 ? safeTournaments * 35 : 0;
  const legacyTotalMonthly =
    legacyTableMonthly + legacyTournamentModuleMonthly + safeSupport;

  const legacyAnnual = legacyTotalMonthly * 12;
  const commanderSteadyAnnual = commanderMonthly * 12;
  // Year 1 reflects the published $1 First-Month Parallel Floor Trial + 11 months at $199 or $299
  const commanderYear1Spend = COMMANDER_FIRST_MONTH_USD + commanderMonthly * 11;
  const firstMonthPromoDiscount = Math.max(0, commanderMonthly - COMMANDER_FIRST_MONTH_USD);

  const legacyOverlapCost = legacyTotalMonthly * overlapMonths;
  const legacyReplacedMonthsYear1 = 12 - overlapMonths;
  const legacyAvoidedYear1 = legacyTotalMonthly * legacyReplacedMonthsYear1;
  const totalYear1TransitionSpend = legacyOverlapCost + commanderYear1Spend;
  const rawNetYear1SavingsAfterOverlap = legacyAnnual - totalYear1TransitionSpend;
  const netYear1SavingsAfterOverlap = Math.max(0, rawNetYear1SavingsAfterOverlap);

  const monthlySavings = Math.max(0, legacyTotalMonthly - commanderMonthly);
  const annualSavings = Math.max(0, legacyAnnual - commanderSteadyAnnual);
  const threeYearSavings = netYear1SavingsAfterOverlap + annualSavings * 2;
  const deskHoursRecoveredMonthly = Math.round(safeTables * 1.5 + safeTournaments * 12);

  return {
    commanderFirstMonthUsd: COMMANDER_FIRST_MONTH_USD,
    commanderMonthly,
    commanderAnnual: commanderSteadyAnnual,
    commanderYear1Spend,
    firstMonthPromoDiscount,
    remainingContractMonths: overlapMonths,
    legacyReplacedMonthsYear1,
    legacyOverlapCost,
    legacyAvoidedYear1,
    totalYear1TransitionSpend,
    rawNetYear1SavingsAfterOverlap,
    netYear1SavingsAfterOverlap,
    legacyTableMonthly,
    legacyTournamentModuleMonthly,
    legacyTotalMonthly,
    legacyAnnual,
    monthlySavings,
    annualSavings,
    threeYearSavings,
    deskHoursRecoveredMonthly,
  };
}

function readJaqkOutreachCookie() {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') return '';
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx < 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== 'sp_jaqk_outreach') continue;
    let rawVal = part.slice(eqIdx + 1).trim();
    try {
      rawVal = decodeURIComponent(rawVal);
    } catch {
      /* keep raw cookie value */
    }
    const cleaned = sanitizeTextParam(rawVal, 80);
    if (OUTREACH_TOKEN_RE.test(cleaned)) return cleaned;
  }
  return '';
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeTextParam(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLen);
}

function copyTextToClipboardSafe(text) {
  const value = String(text ?? '');
  const fallback = () => {
    if (typeof document === 'undefined' || !document.body) return false;
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    let ok = false;
    try {
      ta.focus();
      ta.select();
      ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch {
      ok = false;
    } finally {
      ta.remove();
    }
    return ok;
  };

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    return navigator.clipboard
      .writeText(value)
      .then(() => true)
      .catch(() => fallback());
  }
  return Promise.resolve(fallback());
}

export default function PokerRoomRoiCalculatorClient() {
  const router = useRouter();
  const [roomName, setRoomName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [venueId, setVenueId] = useState('');
  const [outreachToken, setOutreachToken] = useState('');
  const [tierMode, setTierMode] = useState('club');
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const copyResetTimerRef = useRef(null);
  const roiTelemetryTimerRef = useRef(null);
  const lastRecordedRoiKeyRef = useRef('');

  const [ownerProposalOpen, setOwnerProposalOpen] = useState(false);
  const [ownerProposalEmail, setOwnerProposalEmail] = useState('');
  const [ownerProposalBusy, setOwnerProposalBusy] = useState(false);
  const [ownerProposalError, setOwnerProposalError] = useState('');
  const [ownerProposalSentEmail, setOwnerProposalSentEmail] = useState('');

  const [whisperOpen, setWhisperOpen] = useState(false);
  const [whisperPhone, setWhisperPhone] = useState('');
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperError, setWhisperError] = useState('');
  const [whisperDone, setWhisperDone] = useState(null);

  const [setupCallOpen, setSetupCallOpen] = useState(false);
  const [setupCallSlot, setSetupCallSlot] = useState('Tomorrow 10:00 AM CT');
  const [setupCallContact, setSetupCallContact] = useState('');
  const [setupCallBusy, setSetupCallBusy] = useState(false);
  const [setupCallError, setSetupCallError] = useState('');
  const [setupCallDone, setSetupCallDone] = useState(null);

  const [tables, setTables] = useState(14);
  const [dailyTournaments, setDailyTournaments] = useState(2);
  const [legacyPerTableFee, setLegacyPerTableFee] = useState(85);
  const [legacyServerSupportMonthly, setLegacyServerSupportMonthly] = useState(180);
  const [remainingContractMonths, setRemainingContractMonths] = useState(0);
  const [showPrintableProposal, setShowPrintableProposal] = useState(false);

  const applyHydratedParams = useCallback((rawParams) => {
    if (!rawParams || typeof rawParams !== 'object') return;
    const qOrg = sanitizeTextParam(rawParams.org, 100);
    const qCity = sanitizeTextParam(rawParams.city, 80);
    const qState = sanitizeTextParam(rawParams.state, 2).toUpperCase();
    const rawVenueId = sanitizeTextParam(
      rawParams.venueId || rawParams.venue_id || '',
      64
    );
    const qOutreach = sanitizeTextParam(rawParams.outreach, 80);
    const qTier = sanitizeTextParam(rawParams.tier, 16).toLowerCase();

    if (qOrg) setRoomName((prev) => prev || qOrg);
    if (qCity) setCity((prev) => prev || qCity);
    if (/^[A-Z]{2}$/.test(qState)) setStateCode((prev) => prev || qState);
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(rawVenueId)) setVenueId((prev) => prev || rawVenueId);
    if (OUTREACH_TOKEN_RE.test(qOutreach)) setOutreachToken((prev) => prev || qOutreach);
    if (qTier === 'charity' || qTier === 'club') setTierMode(qTier);

    if (rawParams.tables !== undefined && rawParams.tables !== null && rawParams.tables !== '') {
      setTables(clampInt(rawParams.tables, 1, 120, 14));
    }
    const rawEvents =
      rawParams.events !== undefined && rawParams.events !== null && rawParams.events !== ''
        ? rawParams.events
        : rawParams.tournaments;
    if (rawEvents !== undefined && rawEvents !== null && rawEvents !== '') {
      setDailyTournaments(clampInt(rawEvents, 0, 12, 2));
    }
    if (rawParams.fee !== undefined && rawParams.fee !== null && rawParams.fee !== '') {
      setLegacyPerTableFee(clampInt(rawParams.fee, 20, 250, 85));
    }
    if (rawParams.overlap !== undefined && rawParams.overlap !== null && rawParams.overlap !== '') {
      setRemainingContractMonths(clampInt(rawParams.overlap, 0, 12, 0));
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search || '');
    const cookieOutreach = readJaqkOutreachCookie();
    applyHydratedParams({
      org: sp.get('org') || '',
      city: sp.get('city') || '',
      state: sp.get('state') || '',
      venueId: sp.get('venueId') || '',
      venue_id: sp.get('venue_id') || '',
      outreach: sp.get('outreach') || cookieOutreach || '',
      tier: sp.get('tier') || '',
      tables: sp.get('tables'),
      events: sp.get('events'),
      tournaments: sp.get('tournaments'),
      fee: sp.get('fee'),
      overlap: sp.get('overlap'),
    });
  }, [applyHydratedParams]);

  useEffect(() => {
    if (!router.isReady) return;
    applyHydratedParams({
      org: typeof router.query.org === 'string' ? router.query.org : '',
      city: typeof router.query.city === 'string' ? router.query.city : '',
      state: typeof router.query.state === 'string' ? router.query.state : '',
      venueId: typeof router.query.venueId === 'string' ? router.query.venueId : '',
      venue_id: typeof router.query.venue_id === 'string' ? router.query.venue_id : '',
      outreach: typeof router.query.outreach === 'string' ? router.query.outreach : '',
      tier: typeof router.query.tier === 'string' ? router.query.tier : '',
      tables: router.query.tables,
      events: router.query.events,
      tournaments: router.query.tournaments,
      fee: router.query.fee,
      overlap: router.query.overlap,
    });
  }, [
    applyHydratedParams,
    router.isReady,
    router.query.org,
    router.query.city,
    router.query.state,
    router.query.venue_id,
    router.query.venueId,
    router.query.outreach,
    router.query.tier,
    router.query.tables,
    router.query.events,
    router.query.tournaments,
    router.query.fee,
    router.query.overlap,
  ]);

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current) {
        clearTimeout(copyResetTimerRef.current);
      }
      if (roiTelemetryTimerRef.current) {
        clearTimeout(roiTelemetryTimerRef.current);
      }
    };
  }, []);

  const cleanOrg = useMemo(() => sanitizeTextParam(roomName, 100), [roomName]);
  const cleanCity = useMemo(() => sanitizeTextParam(city, 80), [city]);
  const cleanState = useMemo(() => {
    const candidate = sanitizeTextParam(stateCode, 2).toUpperCase();
    return /^[A-Z]{2}$/.test(candidate) ? candidate : '';
  }, [stateCode]);
  const cleanOutreach = useMemo(() => {
    if (OUTREACH_TOKEN_RE.test(outreachToken)) return outreachToken;
    return readJaqkOutreachCookie();
  }, [outreachToken]);

  const preparedForLabel = useMemo(() => {
    if (!cleanOrg) return '';
    return `Prepared For ${cleanOrg}${cleanCity ? ` (${cleanCity}${cleanState ? `, ${cleanState}` : ''})` : ''}`;
  }, [cleanOrg, cleanCity, cleanState]);

  const metrics = useMemo(
    () =>
      calculateRoiWithContractOverlap({
        tables,
        dailyTournaments,
        legacyPerTableFee,
        legacyServerSupportMonthly,
        tierMode,
        remainingContractMonths,
      }),
    [
      tables,
      dailyTournaments,
      legacyPerTableFee,
      legacyServerSupportMonthly,
      tierMode,
      remainingContractMonths,
    ]
  );

  const localDemand = useMemo(
    () =>
      estimateMetroActivePlayerDemand({
        city: cleanCity,
        state: cleanState,
        tableCount: tables,
      }),
    [cleanCity, cleanState, tables]
  );

  const selfServeTrialHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set('tier', tierMode === 'charity' ? 'charity' : 'club');
    if (cleanOrg) params.set('org', cleanOrg);
    if (cleanCity) params.set('city', cleanCity);
    if (cleanState) params.set('state', cleanState);
    params.set('tables', String(tables));
    if (venueId) {
      params.set('venueId', venueId);
      params.set('venue_id', venueId);
    }
    if (cleanOutreach) params.set('outreach', cleanOutreach);
    params.set('from', 'roi_calculator');
    return `/commander/register?${params.toString()}`;
  }, [tierMode, cleanOrg, cleanCity, cleanState, tables, venueId, cleanOutreach]);

  const sampleFloorHref = useMemo(() => {
    const params = new URLSearchParams();
    if (cleanOrg) params.set('org', cleanOrg);
    if (cleanCity) params.set('city', cleanCity);
    if (cleanState) params.set('state', cleanState);
    params.set('tables', String(tables));
    if (venueId) params.set('venueId', venueId);
    if (cleanOutreach) params.set('outreach', cleanOutreach);
    return `/commander/demo?${params.toString()}`;
  }, [cleanOrg, cleanCity, cleanState, tables, venueId, cleanOutreach]);

  const claimRoomHref = useMemo(() => {
    const params = new URLSearchParams();
    if (cleanOrg) params.set('org', cleanOrg);
    if (cleanCity) params.set('city', cleanCity);
    if (cleanState) params.set('state', cleanState);
    params.set('tables', String(tables));
    if (venueId) params.set('venueId', venueId);
    if (cleanOutreach) params.set('outreach', cleanOutreach);
    return `/start/poker-club?${params.toString()}`;
  }, [cleanOrg, cleanCity, cleanState, tables, venueId, cleanOutreach]);

  const customRoomRoiShareUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('tables', String(tables));
    params.set('events', String(dailyTournaments));
    params.set('fee', String(legacyPerTableFee));
    if (remainingContractMonths > 0) params.set('overlap', String(remainingContractMonths));
    if (tierMode === 'charity') params.set('tier', 'charity');
    if (cleanOrg) params.set('org', cleanOrg);
    if (cleanCity) params.set('city', cleanCity);
    if (cleanState) params.set('state', cleanState);
    if (venueId) params.set('venueId', venueId);
    if (cleanOutreach) params.set('outreach', cleanOutreach);
    return `https://smarter.poker/club-commander/poker-room-roi-calculator?${params.toString()}`;
  }, [
    tables,
    dailyTournaments,
    legacyPerTableFee,
    remainingContractMonths,
    tierMode,
    cleanOrg,
    cleanCity,
    cleanState,
    venueId,
    cleanOutreach,
  ]);

  const handleCopyCustomRoiLink = async () => {
    const ok = await copyTextToClipboardSafe(customRoomRoiShareUrl);
    if (!ok) return;
    setCopiedShareLink(true);
    if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
    copyResetTimerRef.current = setTimeout(() => {
      setCopiedShareLink(false);
    }, 2500);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return undefined;
    const activeOutreach = cleanOutreach || readJaqkOutreachCookie();
    const candidateEmail = EMAIL_BASIC_RE.test(ownerProposalEmail.trim())
      ? ownerProposalEmail.trim().toLowerCase()
      : '';
    if (!activeOutreach && !cleanOrg && !candidateEmail) return undefined;

    const dedupKey = `${tables}:${legacyPerTableFee}:${dailyTournaments}:${candidateEmail}`;
    if (lastRecordedRoiKeyRef.current === dedupKey) return undefined;

    if (roiTelemetryTimerRef.current) {
      clearTimeout(roiTelemetryTimerRef.current);
    }
    roiTelemetryTimerRef.current = setTimeout(() => {
      if (lastRecordedRoiKeyRef.current === dedupKey) return;
      lastRecordedRoiKeyRef.current = dedupKey;
      fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_roi_calculation',
          outreachToken: activeOutreach || undefined,
          email: candidateEmail || undefined,
          organizationName: cleanOrg || undefined,
          city: cleanCity || undefined,
          state: cleanState || undefined,
          pokerTables: tables,
          legacyMonthlyFee: legacyPerTableFee,
          modeledAnnualSavingsDollars: metrics.annualSavings,
        }),
      }).catch(() => {
        /* fail-soft non-blocking telemetry */
      });
    }, 3000);

    return () => {
      if (roiTelemetryTimerRef.current) {
        clearTimeout(roiTelemetryTimerRef.current);
      }
    };
  }, [
    cleanOutreach,
    cleanOrg,
    cleanCity,
    cleanState,
    ownerProposalEmail,
    tables,
    legacyPerTableFee,
    dailyTournaments,
    metrics.annualSavings,
  ]);

  const handleRequestWhisperCallback = async (e) => {
    e.preventDefault();
    if (whisperBusy) return;
    const rawPhone = sanitizeTextParam(whisperPhone, 32);
    if (!rawPhone) {
      setWhisperError('Enter A 10-Digit US Or Mobile Number For 60-Second Callback.');
      return;
    }
    setWhisperBusy(true);
    setWhisperError('');
    const activeOutreach = cleanOutreach || readJaqkOutreachCookie();
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_whisper_callback',
          phone: rawPhone,
          organizationName: cleanOrg || undefined,
          source: '/club-commander/poker-room-roi-calculator',
          city: cleanCity || undefined,
          state: cleanState || undefined,
          tables,
          modeledAnnualSavingsDollars: metrics.annualSavings,
          outreachToken: activeOutreach || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        setWhisperError(body?.error || 'Could Not Queue Setup Callback. Check Phone Number.');
        return;
      }
      setWhisperDone({ bridgeInitiated: Boolean(body.bridgeInitiated), phone: rawPhone });
    } catch {
      setWhisperError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setWhisperBusy(false);
    }
  };

  const handleBookSetupCall = async (e) => {
    e.preventDefault();
    if (setupCallBusy) return;
    const rawContact = sanitizeTextParam(setupCallContact || ownerProposalEmail, 160);
    if (!rawContact) {
      setSetupCallError('Enter Work Email Or Mobile Phone To Confirm Your 10-Min Setup Call.');
      return;
    }
    const isEm = rawContact.includes('@');
    setSetupCallBusy(true);
    setSetupCallError('');
    const activeOutreach = cleanOutreach || readJaqkOutreachCookie();
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'book_setup_call',
          organizationName: cleanOrg || undefined,
          source: '/club-commander/poker-room-roi-calculator',
          email: isEm ? rawContact : undefined,
          phone: !isEm ? rawContact : undefined,
          preferredSlot: setupCallSlot,
          city: cleanCity || undefined,
          state: cleanState || undefined,
          tables,
          outreachToken: activeOutreach || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        setSetupCallError(body?.error || 'Could Not Book 10-Min Setup Call. Check Contact.');
        return;
      }
      setSetupCallDone({ preferredSlot: body.preferredSlot || setupCallSlot, receiptSent: body.confirmationEmailSent === true });
    } catch {
      setSetupCallError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setSetupCallBusy(false);
    }
  };

  const handleSendOwnerProposal = async (e) => {
    e.preventDefault();
    if (ownerProposalBusy) return;
    const recipientEmail = sanitizeTextParam(ownerProposalEmail, 160).toLowerCase();
    if (!EMAIL_BASIC_RE.test(recipientEmail)) {
      setOwnerProposalError('Enter A Valid Owner Or Partner Email Address.');
      return;
    }
    setOwnerProposalBusy(true);
    setOwnerProposalError('');
    const activeOutreach = cleanOutreach || readJaqkOutreachCookie();
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_commander_owner_proposal',
          outreachToken: activeOutreach || undefined,
          organizationName: cleanOrg || undefined,
          city: cleanCity || undefined,
          state: cleanState || undefined,
          pokerTables: tables,
          recipientEmail,
          modeledAnnualSavingsDollars: metrics.annualSavings,
          remainingContractMonths,
          netYear1SavingsAfterOverlapDollars: metrics.netYear1SavingsAfterOverlap,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        setOwnerProposalError(
          body?.error || 'Unable To Send Owner Proposal Right Now. Please Try Again.'
        );
        return;
      }
      setOwnerProposalSentEmail(recipientEmail);
    } catch {
      setOwnerProposalError('Network Error Sending Owner Proposal.');
    } finally {
      setOwnerProposalBusy(false);
    }
  };

  return (
    <div
      data-testid="poker-room-roi-calculator"
      style={{
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '22px 16px 36px',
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
            borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <Link
              href={claimRoomHref}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '14.5px',
              }}
            >
              {'<- Poker Room Directory & Claim'}
            </Link>
            <Link
              href="/club-commander"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                color: '#cbd5e1',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '13.5px',
              }}
            >
              Club Commander Overview
            </Link>
          </div>

          <div
            role="group"
            aria-label="Select Room Operating Tier"
            style={{
              display: 'inline-flex',
              borderRadius: '10px',
              border: '1px solid rgba(148, 184, 224, 0.35)',
              background: '#081121',
              padding: '3px',
              gap: '4px',
            }}
          >
            {[
              { key: 'club', label: 'Commercial Club ($299 Flat)' },
              { key: 'charity', label: 'Charity Room ($199 Flat)' },
            ].map((opt) => {
              const active = tierMode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTierMode(opt.key)}
                  style={{
                    minHeight: '40px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: active ? '#1d4ed8' : 'transparent',
                    color: '#f8fafc',
                    fontSize: '12.5px',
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
            <div
              style={{
                display: 'inline-block',
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.38)',
                color: '#10b981',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
              }}
            >
              Per-Table Fee Replacement &amp; Cloud Floor Economics
            </div>

            {preparedForLabel ? (
              <div
                data-testid="roi-prepared-for-badge"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '5px 14px',
                  borderRadius: '999px',
                  background: 'linear-gradient(135deg, #0c192e 0%, #102445 100%)',
                  border: '1.5px solid #1d4ed8',
                  color: '#f8fafc',
                  fontSize: '12.5px',
                  fontWeight: 900,
                }}
              >
                {preparedForLabel}
              </div>
            ) : null}
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
            Poker Room Software ROI &amp; Per-Table Savings Calculator
          </h1>

          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '820px' }}>
            Benchmark Legacy Per-Table Licensing, Tournament Clock Add-Ons, And On-Premise Server Maintenance Against Club Commander Flat-Rate Cloud Operations.
          </p>
        </section>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
            gap: '22px',
            alignItems: 'start',
          }}
        >
          {/* LEFT: SLIDERS & FLOOR CONFIGURATION */}
          <section
            aria-label="Floor Configuration Controls"
            style={{
              background: '#081121',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              borderRadius: '16px',
              padding: '22px',
              display: 'grid',
              gap: '18px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-tables-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Active Poker Tables
                </label>
                <span data-testid="roi-tables-value" style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
                  {`${tables} ${tables === 1 ? 'Table' : 'Tables'}`}
                </span>
              </div>
              <input
                id="roi-tables-slider"
                data-testid="roi-tables-slider"
                type="range"
                min={1}
                max={120}
                value={tables}
                onChange={(e) => setTables(clampInt(e.target.value, 1, 120, 14))}
                aria-label="Active Poker Tables"
                style={{ width: '100%', accentColor: '#1d4ed8', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                <span>1 Table Boutique</span>
                <span>30 Table Card Club</span>
                <span>120 Table Casino</span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-tournaments-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Daily Scheduled Tournaments
                </label>
                <span data-testid="roi-tournaments-value" style={{ fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
                  {`${dailyTournaments} Per Day`}
                </span>
              </div>
              <input
                id="roi-tournaments-slider"
                data-testid="roi-tournaments-slider"
                type="range"
                min={0}
                max={12}
                value={dailyTournaments}
                onChange={(e) => setDailyTournaments(clampInt(e.target.value, 0, 12, 2))}
                aria-label="Daily Scheduled Tournaments"
                style={{ width: '100%', accentColor: '#1d4ed8', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                <span>Cash Only (0)</span>
                <span>4 Daily Events</span>
                <span>12 Series Flights</span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-legacy-fee-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Legacy Monthly Fee Per Table
                </label>
                <span data-testid="roi-legacy-fee-value" style={{ fontSize: '20px', fontWeight: 900, color: '#10b981' }}>
                  {`$${legacyPerTableFee} / Table`}
                </span>
              </div>
              <input
                id="roi-legacy-fee-slider"
                data-testid="roi-legacy-fee-slider"
                type="range"
                min={20}
                max={250}
                step={5}
                value={legacyPerTableFee}
                onChange={(e) => setLegacyPerTableFee(clampInt(e.target.value, 20, 250, 85))}
                aria-label="Legacy Monthly Fee Per Table"
                style={{ width: '100%', accentColor: '#10b981', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                <span>$20 Basic</span>
                <span>$85 Industry Avg</span>
                <span>$250 Enterprise</span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
                <label htmlFor="roi-server-support-slider" style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
                  Legacy Server &amp; Display Box Maintenance
                </label>
                <span style={{ fontSize: '17px', fontWeight: 800, color: '#cbd5e1' }}>
                  {`$${legacyServerSupportMonthly} / Mo`}
                </span>
              </div>
              <input
                id="roi-server-support-slider"
                type="range"
                min={0}
                max={600}
                step={20}
                value={legacyServerSupportMonthly}
                onChange={(e) => setLegacyServerSupportMonthly(clampInt(e.target.value, 0, 600, 180))}
                aria-label="Legacy Server And Display Box Maintenance"
                style={{ width: '100%', accentColor: '#1d4ed8', cursor: 'pointer' }}
              />
            </div>

            <div
              data-testid="roi-contract-overlap-control"
              style={{
                background: '#060d1a',
                border: '1px solid rgba(56, 189, 248, 0.36)',
                borderRadius: '12px',
                padding: '12px 14px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px', gap: '8px' }}>
                <label htmlFor="roi-contract-overlap-slider" style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc' }}>
                  Remaining Months On Current Legacy Contract (0 - 12)
                </label>
                <span data-testid="roi-contract-overlap-value" style={{ fontSize: '17px', fontWeight: 900, color: '#38bdf8', whiteSpace: 'nowrap' }}>
                  {`${remainingContractMonths} ${remainingContractMonths === 1 ? 'Month' : 'Months'}`}
                </span>
              </div>
              <input
                id="roi-contract-overlap-slider"
                data-testid="roi-contract-overlap-slider"
                type="range"
                min={0}
                max={12}
                step={1}
                value={remainingContractMonths}
                onChange={(e) => setRemainingContractMonths(clampInt(e.target.value, 0, 12, 0))}
                aria-label="Remaining Months On Current Legacy Contract"
                style={{ width: '100%', accentColor: '#38bdf8', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#94a3b8', marginTop: '4px' }}>
                <span>0 Mo (Month-To-Month)</span>
                <span>6 Mo Overlap</span>
                <span>12 Mo Locked</span>
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid rgba(148, 184, 224, 0.2)',
                paddingTop: '14px',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
                Personalize Your Self-Serve Trial Or Sample Floor (Optional)
              </div>
              <input
                type="text"
                maxLength={100}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value.slice(0, 100))}
                placeholder="Enter Poker Room Or Social Club Name"
                aria-label="Poker Room Or Social Club Name"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '15px',
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                <input
                  type="text"
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value.slice(0, 80))}
                  placeholder="City (Austin)"
                  aria-label="Room City"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
                <input
                  type="text"
                  maxLength={2}
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                  placeholder="State"
                  aria-label="Room State"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '15px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          </section>

          {/* RIGHT: SAVINGS BREAKDOWN & 1-CLICK SELF-SERVE CTAS */}
          <section
            aria-label="Projected Annual Room Savings"
            style={{
              background: '#081121',
              border: '1.5px solid rgba(148, 184, 224, 0.36)',
              borderRadius: '16px',
              padding: '22px',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #0c192e 0%, #071b24 100%)',
                border: '1px solid rgba(16, 185, 129, 0.5)',
                borderRadius: '14px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#10b981', textTransform: 'uppercase' }}>
                {remainingContractMonths > 0
                  ? `Net Year-1 Savings After ${remainingContractMonths}-Month Legacy Contract Overlap`
                  : 'Net Year-1 Room Software Savings (Includes $1 First Month)'}
              </div>
              <div
                data-testid="roi-annual-savings-amount"
                style={{ fontSize: 'clamp(32px, 5vw, 44px)', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}
              >
                {`$${metrics.netYear1SavingsAfterOverlap.toLocaleString()} / Year 1`}
              </div>
              <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '6px' }}>
                {`Year 2+ Steady Savings: $${metrics.annualSavings.toLocaleString()}/Yr · 36-Month Net: $${metrics.threeYearSavings.toLocaleString()} · Est. ${metrics.deskHoursRecoveredMonthly} Brush Desk Hours Recovered Monthly`}
              </div>
            </div>

            <div
              data-testid="roi-first-month-parallel-banner"
              style={{
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'grid',
                gap: '4px',
              }}
            >
              <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
                $1 First-Month Parallel Floor Trial
              </div>
              <div style={{ fontSize: '13px', color: '#e2e8f0', lineHeight: 1.45 }}>
                {`Test Waitlist TVs And 4K Blind Clocks Alongside Your Current System For $1 In Month 1, Then $${metrics.commanderMonthly}/Mo Flat (${tierMode === 'charity' ? 'Charity $199' : 'Club $299'} Tier).${
                  remainingContractMonths > 0
                    ? ` Overlap Impact Modeled: ${remainingContractMonths} Legacy Months ($${metrics.legacyOverlapCost.toLocaleString()}) + $${metrics.commanderYear1Spend.toLocaleString()} Year-1 Commander Billing.`
                    : ''
                }`}
              </div>
            </div>

            <div
              data-testid="roi-local-demand-proof"
              style={{
                background: '#060d1a',
                border: '1px solid rgba(56, 189, 248, 0.38)',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'grid',
                gap: '4px',
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                Estimated Local Poker Reach Within 25 Miles
              </div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#f8fafc' }}>
                {localDemand.demandHeadline}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.24)',
                  borderRadius: '12px',
                  padding: '14px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#94a3b8' }}>
                  Legacy Seat &amp; Table Stack
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#cbd5e1', marginTop: '4px' }}>
                  {`$${metrics.legacyTotalMonthly.toLocaleString()} / Mo`}
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                  {`$${metrics.legacyAnnual.toLocaleString()} Annual Spend`}
                </div>
              </div>

              <div
                style={{
                  background: '#0c192e',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  borderRadius: '12px',
                  padding: '14px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#e2e8f0' }}>
                  Club Commander Flat Tier
                </div>
                <div style={{ fontSize: '22px', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
                  {`$${metrics.commanderMonthly.toLocaleString()} / Mo`}
                </div>
                <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '4px' }}>
                  Unlimited Tables &amp; Smart TVs
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#060d1a',
                border: '1px solid rgba(148, 184, 224, 0.2)',
                borderRadius: '12px',
                padding: '14px',
                display: 'grid',
                gap: '8px',
                fontSize: '13px',
                color: '#cbd5e1',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{`Per-Table Licensing (${tables} x $${legacyPerTableFee})`}</span>
                <strong style={{ color: '#f8fafc' }}>{`$${metrics.legacyTableMonthly.toLocaleString()}/Mo`}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{`Daily Tournament Modules (${dailyTournaments}/Day)`}</span>
                <strong style={{ color: '#f8fafc' }}>{`$${metrics.legacyTournamentModuleMonthly.toLocaleString()}/Mo`}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>On-Premise Server &amp; Display Hardware Maintenance</span>
                <strong style={{ color: '#f8fafc' }}>{`$${legacyServerSupportMonthly.toLocaleString()}/Mo`}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid rgba(148, 184, 224, 0.18)', paddingTop: '8px' }}>
                <span style={{ color: '#10b981', fontWeight: 800 }}>Club Commander All-Inclusive Cloud Rate</span>
                <strong style={{ color: '#10b981' }}>{`$${metrics.commanderMonthly}/Mo Flat`}</strong>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '10px' }}>
              <a
                href={selfServeTrialHref}
                data-testid="roi-launch-self-serve-trial-cta"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '50px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  background: '#10b981',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '15px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                {`Start $1 First-Month Parallel Floor Trial - Then $${metrics.commanderMonthly}/Mo`}
              </a>

              <a
                href={sampleFloorHref}
                data-testid="roi-test-live-sample-floor-cta"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  border: '1px solid #1d4ed8',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  fontWeight: 900,
                  fontSize: '14.5px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                Test 24/7 Live Sample Floor
              </a>

              <button
                type="button"
                data-testid="roi-copy-share-link-btn"
                onClick={handleCopyCustomRoiLink}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: copiedShareLink
                    ? '1.5px solid #10b981'
                    : '1px solid rgba(148, 184, 224, 0.36)',
                  background: copiedShareLink ? 'rgba(16, 185, 129, 0.18)' : '#0c192e',
                  color: copiedShareLink ? '#34d399' : '#f8fafc',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                {copiedShareLink ? 'Copied ROI Link' : 'Copy Custom Room ROI Link'}
              </button>

              <button
                type="button"
                data-testid="roi-print-owner-proposal-btn"
                onClick={() => setShowPrintableProposal((v) => !v)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  background: showPrintableProposal ? 'rgba(16, 185, 129, 0.2)' : '#0c192e',
                  color: '#34d399',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                {showPrintableProposal
                  ? 'Hide Printable Owner Proposal Packet'
                  : 'Open Printable Owner Proposal Packet'}
              </button>

              {showPrintableProposal ? (
                <div
                  data-testid="roi-printable-owner-proposal"
                  style={{
                    background: '#060d1a',
                    border: '1.5px solid #10b981',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'grid',
                    gap: '10px',
                    fontSize: '13px',
                    color: '#e2e8f0',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <strong style={{ fontSize: '14.5px', color: '#f8fafc' }}>
                      {`1-Page Executive Owner Proposal: ${cleanOrg || 'Your Poker Room'}`}
                    </strong>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== 'undefined' && typeof window.print === 'function') {
                          window.print();
                        }
                      }}
                      style={{
                        minHeight: '34px',
                        padding: '0 12px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#10b981',
                        color: '#060d1a',
                        fontWeight: 900,
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      Print / Save PDF
                    </button>
                  </div>
                  <div>
                    {`Floor Footprint: ${tables} Tables · ${dailyTournaments} Daily Tournaments · Tier: ${tierMode === 'charity' ? 'Charity $199/Mo' : 'Club $299/Mo'} ($1 First Month)`}
                  </div>
                  <div>
                    {`Current Legacy Annual Spend: $${metrics.legacyAnnual.toLocaleString()}/Yr ($${metrics.legacyTotalMonthly.toLocaleString()}/Mo)`}
                  </div>
                  <div>
                    {`Remaining Legacy Contract Overlap: ${remainingContractMonths} Months ($${metrics.legacyOverlapCost.toLocaleString()} Overlap) · Year-1 Commander Billing: $${metrics.commanderYear1Spend.toLocaleString()}`}
                  </div>
                  <div style={{ fontWeight: 900, color: '#34d399' }}>
                    {`Net Year-1 Savings After Transition Overlap: $${metrics.netYear1SavingsAfterOverlap.toLocaleString()} · Year-2+ Annual Savings: $${metrics.annualSavings.toLocaleString()}/Yr`}
                  </div>
                  <div style={{ color: '#7dd3fc', fontWeight: 700 }}>
                    {localDemand.demandHeadline}
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                data-testid="roi-open-owner-proposal-btn"
                aria-expanded={ownerProposalOpen}
                onClick={() => {
                  setOwnerProposalOpen((prev) => !prev);
                  setOwnerProposalError('');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: ownerProposalOpen
                    ? '1.5px solid #38bdf8'
                    : '1px solid rgba(56, 189, 248, 0.42)',
                  background: ownerProposalOpen ? 'rgba(56, 189, 248, 0.16)' : '#0c192e',
                  color: '#38bdf8',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                Email Proposal To Owner
              </button>

              {ownerProposalSentEmail ? (
                <div
                  role="status"
                  data-testid="roi-owner-proposal-sent-badge"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: 'rgba(16, 185, 129, 0.16)',
                    border: '1px solid #10b981',
                    color: '#34d399',
                    fontSize: '13px',
                    fontWeight: 800,
                  }}
                >
                  <span>{`Proposal Sent - ${ownerProposalSentEmail}`}</span>
                  <span style={{ color: '#f8fafc', fontSize: '12px', fontWeight: 700 }}>
                    {`$${metrics.annualSavings.toLocaleString()}/Yr Savings Summary Included`}
                  </span>
                </div>
              ) : null}

              {ownerProposalOpen ? (
                <form
                  data-testid="roi-owner-proposal-form"
                  onSubmit={handleSendOwnerProposal}
                  style={{
                    background: '#060d1a',
                    border: '1px solid rgba(56, 189, 248, 0.38)',
                    borderRadius: '12px',
                    padding: '14px',
                    display: 'grid',
                    gap: '10px',
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#f8fafc' }}>
                    Send 1-Page Executive ROI Summary &amp; Live Sandbox Links To Room Owner Or Partner
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                      gap: '8px',
                    }}
                  >
                    <input
                      type="email"
                      required
                      maxLength={160}
                      data-testid="roi-owner-proposal-email-input"
                      value={ownerProposalEmail}
                      onChange={(e) => {
                        setOwnerProposalEmail(e.target.value.slice(0, 160));
                        if (ownerProposalError) setOwnerProposalError('');
                      }}
                      placeholder="owner@pokerroom.com"
                      aria-label="Owner Or Partner Email Address"
                      style={{
                        width: '100%',
                        minHeight: '44px',
                        borderRadius: '10px',
                        border: '1px solid rgba(148, 184, 224, 0.32)',
                        background: '#081121',
                        color: '#f8fafc',
                        padding: '0 12px',
                        fontSize: '15px',
                        boxSizing: 'border-box',
                      }}
                    />
                    <button
                      type="submit"
                      disabled={ownerProposalBusy}
                      data-testid="roi-send-owner-proposal-btn"
                      style={{
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#10b981',
                        color: '#060d1a',
                        fontWeight: 900,
                        fontSize: '13.5px',
                        cursor: ownerProposalBusy ? 'wait' : 'pointer',
                      }}
                    >
                      {ownerProposalBusy ? 'Sending Proposal...' : 'Send Proposal & ROI'}
                    </button>
                  </div>
                  {ownerProposalError ? (
                    <div
                      role="alert"
                      style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}
                    >
                      {ownerProposalError}
                    </div>
                  ) : null}
                </form>
              ) : null}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '8px' }}>
                <button
                  type="button"
                  data-testid="roi-book-setup-call-btn"
                  onClick={() => {
                    setSetupCallOpen((prev) => !prev);
                    setWhisperOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid #38bdf8',
                    background: setupCallOpen ? '#1d4ed8' : '#0c192e',
                    color: '#f8fafc',
                    fontWeight: 800,
                    fontSize: '13.5px',
                    cursor: 'pointer',
                  }}
                >
                  Book 10-Min Setup Call
                </button>

                <button
                  type="button"
                  data-testid="roi-call-me-60s-btn"
                  onClick={() => {
                    setWhisperOpen((prev) => !prev);
                    setSetupCallOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid #10b981',
                    background: 'rgba(16, 185, 129, 0.16)',
                    color: '#34d399',
                    fontWeight: 900,
                    fontSize: '13.5px',
                    cursor: 'pointer',
                  }}
                >
                  Ask Us To Call You
                </button>
              </div>

              {whisperOpen ? (
                whisperDone ? (
                  <div
                    role="status"
                    data-testid="roi-whisper-confirmed"
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'rgba(16, 185, 129, 0.16)',
                      border: '1px solid #10b981',
                      color: '#34d399',
                      fontSize: '13px',
                      fontWeight: 800,
                    }}
                  >
                    {callbackSavedText(whisperDone)}
              </div>
                ) : (
                  <form
                    data-testid="roi-whisper-form"
                    onSubmit={handleRequestWhisperCallback}
                    style={{
                      background: '#060d1a',
                      border: '1px solid rgba(16, 185, 129, 0.45)',
                      borderRadius: '12px',
                      padding: '12px',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <input
                      type="tel"
                      required
                      value={whisperPhone}
                      onChange={(e) => setWhisperPhone(e.target.value)}
                      placeholder="Direct Mobile Phone (10-Digit US)"
                      aria-label="Direct Mobile Phone For 60-Second Callback"
                      style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#081121', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                    />
                    <button
                      type="submit"
                      disabled={whisperBusy}
                      style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#10b981', color: '#060d1a', fontWeight: 900, fontSize: '13.5px', cursor: whisperBusy ? 'wait' : 'pointer' }}
                    >
                      {whisperBusy ? 'Sending' : 'Ask Us To Call You'}
                    </button>
                    {whisperError ? (
                      <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                        {whisperError}
                      </div>
                    ) : null}
                  </form>
                )
              ) : null}

              {setupCallOpen ? (
                setupCallDone ? (
                  <div
                    role="status"
                    data-testid="roi-setup-call-confirmed"
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'rgba(16, 185, 129, 0.16)',
                      border: '1px solid #10b981',
                      color: '#34d399',
                      fontSize: '13px',
                      fontWeight: 800,
                    }}
                  >
                    {setupCallSavedText(setupCallDone)}
                  </div>
                ) : (
                  <form
                    data-testid="roi-setup-call-form"
                    onSubmit={handleBookSetupCall}
                    style={{
                      background: '#060d1a',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      borderRadius: '12px',
                      padding: '12px',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {setupCallSlots().map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSetupCallSlot(slot)}
                          style={{
                            minHeight: '36px',
                            padding: '0 10px',
                            borderRadius: '8px',
                            border: setupCallSlot === slot ? '1.5px solid #38bdf8' : '1px solid rgba(148,184,224,0.28)',
                            background: setupCallSlot === slot ? '#1d4ed8' : '#081121',
                            color: '#f8fafc',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      required
                      value={setupCallContact}
                      onChange={(e) => setSetupCallContact(e.target.value)}
                      placeholder="Work Email Or Mobile Phone"
                      aria-label="Work Email Or Mobile Phone For Setup Call"
                      style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#081121', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                    />
                    <button
                      type="submit"
                      disabled={setupCallBusy}
                      style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: setupCallBusy ? 'wait' : 'pointer' }}
                    >
                      {setupCallBusy ? 'Booking Setup Call...' : 'Confirm 10-Min Setup Call'}
                    </button>
                    {setupCallError ? (
                      <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                        {setupCallError}
                      </div>
                    ) : null}
                  </form>
                )
              ) : null}

              <Link
                href={claimRoomHref}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: 'transparent',
                  color: '#cbd5e1',
                  fontWeight: 700,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                Claim Listed Room &amp; Check Local Player Demand
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
