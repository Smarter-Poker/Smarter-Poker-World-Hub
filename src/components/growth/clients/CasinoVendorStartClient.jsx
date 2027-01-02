import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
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

export default function StartCasinoVendorPage() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  // Multi-Table Fleet Calculator State (1 to 40 Tables)
  const [fleetTables, setFleetTables] = useState(8);
  const [seatsPerTable, setSeatsPerTable] = useState(9);
  const [durationHours, setDurationHours] = useState(3);
  const [companyName, setCompanyName] = useState('');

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
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  // Opted-In Roster Importer State
  const [rosterText, setRosterText] = useState('');
  const [optedInConfirmed, setOptedInConfirmed] = useState(true);
  const [rosterImporting, setRosterImporting] = useState(false);
  const [rosterResult, setRosterResult] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('none');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [partnerCode, setPartnerCode] = useState('');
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
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qOrg || qTitle || qCobrand) {
      setCompanyName((prev) => prev || qCobrand || qOrg || qTitle);
      if (qOrg || qTitle) setPreviewBannerLabel(qOrg || qTitle);
    }
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    if (qPartner) setPartnerCode(qPartner);
    const qTables = Number(router.query.tables);
    const qPlayers = Number(router.query.players);
    if (Number.isFinite(qTables) && qTables >= 1) {
      setFleetTables(Math.max(1, Math.min(40, Math.round(qTables))));
    } else if (Number.isFinite(qPlayers) && qPlayers >= 9) {
      setFleetTables(Math.max(1, Math.min(40, Math.ceil(qPlayers / 9))));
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
          if (src.organization_name || src.cobrand_vendor_name || tc.cobrandVendorName) {
            setCompanyName(String(src.organization_name || src.cobrand_vendor_name || tc.cobrandVendorName));
          }
          if (src.city) setCity(String(src.city));
          if (src.state) setStateCode(String(src.state).trim().toUpperCase().slice(0, 2));
          if (Number(tc.fleetTables ?? src.table_count) >= 1) {
            setFleetTables(Math.max(1, Math.min(40, Number(tc.fleetTables ?? src.table_count))));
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
            const savedBrand =
              body.table?.cobrandVendorName ||
              body.liveClock?.cobrand_vendor_name ||
              body.table?.title ||
              body.liveClock?.event_title ||
              '';
            if (savedBrand) setCompanyName(savedBrand);
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 9) {
              const perTable = seatsPerTable === 10 ? 10 : 9;
              setFleetTables(Math.max(1, Math.min(40, Math.ceil(savedSeats / perTable))));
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
    seatsPerTable,
  ]);

  const fleetMetrics = useMemo(() => {
    const safeTables = Math.max(1, Math.min(40, Number(fleetTables) || 8));
    const safeSeats = seatsPerTable === 10 ? 10 : 9;
    const totalPlayers = safeTables * safeSeats;
    const reliefDealers = Math.max(1, Math.ceil(safeTables / 4));
    const dealersNeeded = safeTables + reliefDealers;
    const totalPhysicalChips = totalPlayers * 34;
    const chipCasesNeeded = Math.max(1, Math.ceil(totalPhysicalChips / 500));
    const basePlan = calculateHomeGamePlan({
      players: Math.min(180, totalPlayers),
      buyIn: 100,
      durationHours,
      smallestChip: 100,
    });
    return {
      tables: safeTables,
      seatsPerTable: safeSeats,
      totalPlayers,
      dealersNeeded,
      reliefDealers,
      chipCasesNeeded,
      totalPhysicalChips,
      startingStack: basePlan.startingStack,
      levelMinutes: basePlan.levelMinutes,
      blindLevels: basePlan.blindLevels,
    };
  }, [fleetTables, seatsPerTable, durationHours]);

  const activeBlindLevels =
    hydratedBlindLevels && hydratedBlindLevels.length > 0
      ? hydratedBlindLevels
      : fleetMetrics.blindLevels;

  const previewCode = tableCode || 'VN-FLEET1';
  const brandLine = `Powered By ${companyName.trim() || 'Your Company'} x Smarter.Poker`;

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(previewCode)}?src=qr_tent`,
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
  }, [previewCode]);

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
          vertical: 'casino_vendors',
          roleType: 'vendor_operator',
          organizationName: companyName.trim() || undefined,
          cobrandVendorName: companyName.trim() || undefined,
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
          maxSeats: fleetMetrics.totalPlayers,
          language: lang,
          landingPath: router.asPath || '/start/casino-vendor',
          ...utms,
          toolConfig: {
            fleetTables: fleetMetrics.tables,
            seatsPerTable: fleetMetrics.seatsPerTable,
            dealersNeeded: fleetMetrics.dealersNeeded,
            chipCasesNeeded: fleetMetrics.chipCasesNeeded,
            cobrandVendorName: companyName.trim() || null,
            blindLevels: activeBlindLevels,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(data.error || 'Please Enter A Valid Business Email Or Mobile Number.');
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
      setStep1Error('Network Error Unlocking Partner Fleet Suite.');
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
          roleType: 'vendor_operator',
          displayName,
          organizationName: companyName.trim() || 'Casino Event Partner',
          city,
          state: stateCode,
          tableCount: fleetMetrics.tables,
          expectedPlayers: fleetMetrics.totalPlayers,
          maxSeats: fleetMetrics.totalPlayers,
          durationHours,
          cobrandVendorName: companyName.trim() || undefined,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            fleetTables: fleetMetrics.tables,
            seatsPerTable: fleetMetrics.seatsPerTable,
            dealersNeeded: fleetMetrics.dealersNeeded,
            chipCasesNeeded: fleetMetrics.chipCasesNeeded,
            cobrandVendorName: companyName.trim() || null,
            blindLevels: activeBlindLevels,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(data.error || 'Could Not Save Vendor Partner Profile.');
        return;
      }
      if (data.tableCode) setTableCode(data.tableCode);
      setStep2Saved(true);
    } catch {
      setStep2Error('Connection Error Saving Vendor Partner Details.');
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
          vertical: 'casino_vendors',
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
        setRosterError(data.error || 'Could Not Import League Roster.');
        return;
      }
      setRosterResult({
        imported: Number(data.importedCount ?? data.imported ?? data.rows?.length ?? 0),
        rejected: Number(data.rejectedCount ?? 0),
      });
      setRosterText('');
    } catch {
      setRosterError('Network Error Importing League Roster.');
    } finally {
      setRosterImporting(false);
    }
  };

  return (
    <>
      <GrowthConversionBridge />
      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top right, rgba(0, 212, 255, 0.15), transparent 44%), radial-gradient(circle at bottom left, rgba(56, 189, 248, 0.12), transparent 42%), #070b14',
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
                color: '#38bdf8',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '15px',
              }}
            >
              <span>{tr('<- All Poker Event Tools', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}</span>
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

            <div
              style={{
                display: 'inline-block',
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'rgba(0, 212, 255, 0.14)',
                border: '1px solid rgba(0, 212, 255, 0.38)',
                color: '#38bdf8',
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              {tr(
                'Partner Multiplier Suite · Casino Rentals & Bar Poker Leagues',
                'Suite Para Alquiler De Mesas Y Ligas De Bar',
                'Suite Para Aluguel De Mesas E Ligas De Bar'
              )}
            </div>

            <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
              {tr(
                'Multi-Table Fleet Calculator And Co-Branded Event QR Suite',
                'Calculadora De Flota De Mesas Y Carpas QR Co-Brandeadas',
                'Calculadora De Frota De Mesas E Cartoes QR Co-Branded'
              )}
            </h1>

            <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '800px' }}>
              {tr(
                'Size Rental Events From 1 To 40 Tables, Estimate Active Plus Relief Dealers And 500-Chip Cases, And Print Co-Branded QR Table-Tents Featuring Your Company Brand.',
                'Dimensiona Eventos De 1 A 40 Mesas, Calcula Crupieres Y Maletines De 500 Fichas E Imprime Carpas QR Con La Marca De Tu Empresa.',
                'Dimensione Eventos De 1 A 40 Mesas, Calcule Dealers E Maletas De 500 Fichas E Imprima Cartoes QR Com A Marca Da Sua Empresa.'
              )}
            </p>
          </section>

          {/* FLEET KPI ROW */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '14px',
              marginBottom: '22px',
            }}
          >
            <div
              style={{
                background: 'rgba(0, 212, 255, 0.12)',
                border: '1px solid rgba(0, 212, 255, 0.4)',
                borderRadius: '16px',
                padding: '18px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                Fleet Table Capacity
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, marginTop: '4px' }}>
                {`${fleetMetrics.tables} Tables · ${fleetMetrics.totalPlayers} Seats`}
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
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                Dealers Needed (With Relief)
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, marginTop: '4px' }}>
                {`${fleetMetrics.dealersNeeded} Dealers`}
              </div>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                {`${fleetMetrics.tables} Table + ${fleetMetrics.reliefDealers} Relief Breakers`}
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
                500-Chip Carrier Cases
              </div>
              <div style={{ fontSize: '28px', fontWeight: 900, marginTop: '4px' }}>
                {`${fleetMetrics.chipCasesNeeded} Cases`}
              </div>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                {`${fleetMetrics.totalPhysicalChips.toLocaleString()} Total Physical Chips`}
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
            {/* LEFT: MULTI-TABLE FLEET CALCULATOR & CO-BRANDED TABLE-TENT PREVIEW */}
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
                {'1. Configure Fleet Size & Co-Branded Table-Tent'}
              </h2>

              <div>
                <label htmlFor="vn-company" style={{ display: 'block', fontSize: '13px', fontWeight: 800, color: '#38bdf8', marginBottom: '6px' }}>
                  Your Casino Event Company Or Bar League Name
                </label>
                <input
                  id="vn-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ace High Casino Rentals"
                  style={{
                    width: '100%',
                    minHeight: '48px',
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

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <label htmlFor="vn-tables" style={{ fontSize: '13.5px', fontWeight: 700, color: '#cbd5e1' }}>
                    Active Poker Tables In Fleet (1 To 40)
                  </label>
                  <span style={{ fontWeight: 900, color: '#38bdf8' }}>{`${fleetMetrics.tables} Tables`}</span>
                </div>
                <input
                  id="vn-tables"
                  type="range"
                  min="1"
                  max="40"
                  value={fleetTables}
                  onChange={(e) => setFleetTables(Number(e.target.value))}
                  style={{ width: '100%', minHeight: '44px', accentColor: '#00d4ff', cursor: 'pointer' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>
                    Seats Per Table
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    {[9, 10].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSeatsPerTable(s)}
                        style={{
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: seatsPerTable === s ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                          background: seatsPerTable === s ? 'rgba(56, 189, 248, 0.18)' : '#070b14',
                          color: seatsPerTable === s ? '#5cc8fb' : '#cbd5e1',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {`${s}-Max`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="vn-hours" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>
                    Event Window (Hours)
                  </label>
                  <input
                    id="vn-hours"
                    type="number"
                    min="2"
                    max="6"
                    step="0.5"
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    style={{
                      width: '100%',
                      minHeight: '44px',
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

              {/* LIVE CO-BRANDED QR TABLE-TENT PREVIEW */}
              <div
                style={{
                  background: '#ffffff',
                  color: '#070b14',
                  borderRadius: '16px',
                  border: '3px solid #070b14',
                  padding: '18px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 900, letterSpacing: '1px', color: '#334155', textTransform: 'uppercase' }}>
                  CO-BRANDED PRINTABLE QR TABLE-TENT PREVIEW
                </div>
                <div style={{ fontSize: '18px', fontWeight: 900, margin: '6px 0 4px', color: '#070b14' }}>
                  {brandLine}
                </div>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#475569', marginBottom: '10px' }}>
                  Scan For Live Pocket Blind Clock & Next Event Alerts
                </div>
                {qrSvg && (
                  <div
                    style={{
                      display: 'inline-block',
                      padding: '8px',
                      border: '2px solid #070b14',
                      borderRadius: '12px',
                      lineHeight: 0,
                    }}
                    dangerouslySetInnerHTML={{ __html: qrSvg }}
                  />
                )}
                <div style={{ marginTop: '8px', fontSize: '12px', fontWeight: 800, color: '#1e293b' }}>
                  {`smarter.poker/table-scan/${previewCode}`}
                </div>
              </div>
            </section>

            {/* RIGHT: 2-STEP PROGRESSIVE CAPTURE + ROSTER IMPORTER */}
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(0, 212, 255, 0.38)',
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
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 800,
                      marginBottom: '10px',
                    }}
                  >
                    STEP 1 OF 2 · PARTNER FLEET UNLOCK
                  </div>

                  <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                    {'Unlock Co-Branded Fleet QR Table-Tents & Event Clock'}
                  </h2>

                  <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {'Save Your Fleet Preset And Generate Your Master Co-Branded Printable QR Table-Tent Code For Every Client Casino Night And Bar League Venue.'}
                  </p>

                  <GrowthFastUnlockBar
                    vertical="casino_vendors"
                    roleType="vendor_operator"
                    lang={lang}
                    buildExtraPayload={() => ({
                      organizationName: companyName.trim() || undefined,
                      city: city || undefined,
                      state: stateCode || undefined,
                      maxSeats: fleetMetrics.totalPlayers,
                      ref: typeof router.query.ref === 'string' ? router.query.ref : undefined,
                      dealerReferralCode: typeof router.query.dealer === 'string' ? router.query.dealer : '',
                      creatorReferralCode: typeof router.query.creator === 'string' ? router.query.creator : undefined,
                      landingPath: router.asPath || '/start/casino-vendor',
                      ...resolveGrowthAttributionUtms({
                        query: router.query,
                        firstTouch: firstTouchMetadata(),
                      }),
                      toolConfig: {
                        fleetTables: fleetMetrics.tables,
                        seatsPerTable: fleetMetrics.seatsPerTable,
                        dealersNeeded: fleetMetrics.dealersNeeded,
                        chipCasesNeeded: fleetMetrics.chipCasesNeeded,
                        cobrandVendorName: companyName.trim() || null,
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
                      <label htmlFor="vn-email" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Operator Or League Director Email
                      </label>
                      <input
                        id="vn-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Events@CasinoRentals.com"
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
                      <label htmlFor="vn-phone" style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>
                        Or Direct Mobile Number
                      </label>
                      <input
                        id="vn-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 789-0123"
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
                        style={{ width: '20px', height: '20px', accentColor: '#00d4ff', flexShrink: 0 }}
                      />
                      <span>Send Me SMS Partner Lead Referrals And Event Alerts (Reply STOP To Opt Out)</span>
                    </label>

                    <button
                      type="submit"
                      disabled={step1Loading}
                      style={{
                        width: '100%',
                        minHeight: '52px',
                        borderRadius: '14px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '16px',
                        cursor: step1Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step1Loading ? 'Activating Partner Suite...' : 'Unlock Co-Branded Fleet QR Suite'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'grid', gap: '18px' }}>
                  <div
                    style={{
                      background: 'rgba(56, 189, 248, 0.15)',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      borderRadius: '14px',
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb' }}>
                      {`PARTNER FLEET CODE ACTIVE · ${tableCode}`}
                    </div>
                    <div style={{ fontSize: '17px', fontWeight: 900, margin: '4px 0 12px' }}>
                      {brandLine}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                      <Link
                        href={`/table-tent/${encodeURIComponent(tableCode)}?brand=${encodeURIComponent(companyName.trim() || 'Partner Events')}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          padding: '0 16px',
                          borderRadius: '10px',
                          background: '#38bdf8',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '14px',
                        }}
                      >
                        {'Print Co-Branded QR Table-Tents'}
                      </Link>

                      <Link
                        href="/start/charity-poker"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(0, 212, 255, 0.45)',
                          background: 'rgba(0, 212, 255, 0.14)',
                          color: '#38bdf8',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13.5px',
                        }}
                      >
                        Build Client Charity Page
                      </Link>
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
                        {`Saved Fleet Schedule Loaded (${hydratedBlindLevels.length} Blind Levels)`}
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
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8' }}>
                      Step 2: Save Service Metro For Client Event Referrals
                    </div>

                    {step2Error && (
                      <div style={{ color: '#fca5a5', fontSize: '13px', fontWeight: 700 }}>{step2Error}</div>
                    )}
                    {step2Saved && (
                      <div style={{ color: '#5cc8fb', fontSize: '13px', fontWeight: 800 }}>
                        Partner Service Area Saved!
                      </div>
                    )}

                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Owner Or Event Director Name"
                      aria-label="Owner Or Event Director Name"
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

                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Primary Metro City"
                        aria-label="Primary Metro City"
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
                        onChange={(e) => setStateCode(e.target.value.toUpperCase())}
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
                    </div>

                    <button
                      type="submit"
                      disabled={step2Loading}
                      style={{
                        minHeight: '46px',
                        borderRadius: '10px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                        color: '#070b14',
                        fontWeight: 900,
                        fontSize: '14.5px',
                        cursor: step2Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step2Loading ? 'Saving Partner Profile...' : 'Save Co-Brand & Metro Details'}
                    </button>
                  </form>

                  {/* 1-CLICK ROSTER IMPORTER */}
                  <form
                    onSubmit={handleImportRoster}
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#5cc8fb' }}>
                      1-Click Opted-In Bar League Or Client Roster Importer
                    </div>

                    {rosterError && (
                      <div style={{ color: '#fca5a5', fontSize: '12.5px', fontWeight: 700 }}>{rosterError}</div>
                    )}
                    {rosterResult && (
                      <div style={{ color: '#5cc8fb', fontSize: '12.5px', fontWeight: 800 }}>
                        {`Imported ${rosterResult.imported} Opted-In Contacts (${rosterResult.rejected} Skipped).`}
                      </div>
                    )}

                    <textarea
                      rows={3}
                      value={rosterText}
                      onChange={(e) => setRosterText(e.target.value)}
                      placeholder={'Taylor Brooks, Taylor@BarLeague.com, 555-222-3344'}
                      aria-label="Paste Opted-In League Roster"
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
                      <span>I Confirm Every Imported League Or Client Contact Explicitly Opted In</span>
                    </label>

                    <button
                      type="submit"
                      disabled={rosterImporting || !rosterText.trim() || !optedInConfirmed}
                      style={{
                        minHeight: '44px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: 'rgba(56, 189, 248, 0.16)',
                        color: '#5cc8fb',
                        fontWeight: 900,
                        fontSize: '13.5px',
                        cursor: rosterImporting ? 'wait' : 'pointer',
                      }}
                    >
                      {rosterImporting ? 'Importing Roster...' : 'Import Opted-In Roster'}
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
