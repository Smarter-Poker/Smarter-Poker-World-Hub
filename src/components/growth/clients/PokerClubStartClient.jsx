import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { callbackSavedText, setupCallSavedText, setupCallSlots } from '../../../lib/growth/commanderDemoRequest.mjs';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import GrowthConversionBridge from '../GrowthConversionBridge';
import CommanderDemoCallout from '../../commander/CommanderDemoCallout';
import { firstTouchMetadata } from '../../../lib/acquisition/firstTouch.mjs';
import {
  normalizeGrowthLang,
  resolveGrowthAttributionUtms,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';
import { VENUE_SEARCH, countedCaller, pacedTimeout } from '../../../lib/requestPace/pacedRouteBudget.mjs';

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

const DEMO_WINDOWS = [
  { key: 'morning_ct', label: 'Morning 9am-12pm CT' },
  { key: 'afternoon_ct', label: 'Afternoon 12pm-5pm CT' },
  { key: 'evening_ct', label: 'Evening 5pm-8pm CT' },
];

const INITIAL_SANDBOX_TABLES = [
  {
    id: 't1',
    title: 'Table 1 · 1/3 NLH',
    stakes: '1/3 NLH',
    seats: [true, true, true, true, true, true, true, true, false],
  },
  {
    id: 't2',
    title: 'Table 2 · 2/5 NLH',
    stakes: '2/5 NLH',
    seats: [true, true, true, true, true, true, true, false, false],
  },
  {
    id: 't3',
    title: 'Table 3 · 1/2 PLO',
    stakes: '1/2 PLO',
    seats: [true, true, true, true, true, true, true, true, false],
  },
];

const ROOM_CALLER_REF = countedCaller;

export default function PokerClubStartClient() {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  // Venue Search & Reverse-Demand State
  const [searchQuery, setSearchQuery] = useState('');
  const [venues, setVenues] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [addingNewClub, setAddingNewClub] = useState(false);

  // Step 1 Capture State
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [customClubName, setCustomClubName] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');

  // Unlocked Claim & Step 2 State
  const [captureToken, setCaptureToken] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [claimUnlocked, setClaimUnlocked] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [tableCount, setTableCount] = useState(10);
  const [preferredGame, setPreferredGame] = useState('NLH / PLO');
  const [step2Loading, setStep2Loading] = useState(false);
  const [step2Saved, setStep2Saved] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  // Deliverable #22: Personalized Club Commander Floor Sandbox & 15-Minute Founder Demo Scheduler
  const [sandboxTables, setSandboxTables] = useState(INITIAL_SANDBOX_TABLES);
  const [sandboxWaitlist, setSandboxWaitlist] = useState([
    { id: 'w1', name: 'Marcus T.', game: '1/3 NLH', source: 'SMS Check-In', paged: false },
    { id: 'w2', name: 'Elena R.', game: '2/5 NLH', source: 'Lobby QR', paged: false },
    { id: 'w3', name: 'Devon K.', game: '1/2 PLO', source: 'Poker Near Me', paged: false },
  ]);
  const [sandboxSmsLog, setSandboxSmsLog] = useState('');
  const [demoWindow, setDemoWindow] = useState('afternoon_ct');
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoBookedMsg, setDemoBookedMsg] = useState('');
  const [demoError, setDemoError] = useState('');

  // Phase 18: Instant 60-Second Whisper Callback & 10-Min Setup Call Controls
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
  const [rebookCode, setRebookCode] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState('none');
  const [hydratedBlindLevels, setHydratedBlindLevels] = useState(null);
  const [resetRosterLoading, setResetRosterLoading] = useState(false);
  const [resetRosterMsg, setResetRosterMsg] = useState('');
  const [partnerCode, setPartnerCode] = useState('');
  const [cobrandVendorName, setCobrandVendorName] = useState('');
  const [previewBannerLabel, setPreviewBannerLabel] = useState('');
  const [clonedBannerActive, setClonedBannerActive] = useState(false);
  const [outreachToken, setOutreachToken] = useState('');
  const [jaqkDemoSource, setJaqkDemoSource] = useState(false);
  const [jaqkPrefillOrg, setJaqkPrefillOrg] = useState('');
  const [prefillVenueSlug, setPrefillVenueSlug] = useState('');
  const [prefillVenueId, setPrefillVenueId] = useState('');
  const userEditedFieldsRef = useRef({
    clubName: false,
    city: false,
    state: false,
    tables: false,
  });
  const hydratedCodeRef = useRef('');
  const clonedKeyRef = useRef('');

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const fetchVenues = useCallback(
    async (qStr, cityStr = '', stateStr = '', preferredSlug = '', preferredVenueId = '') => {
      setSearching(true);
      try {
        const params = new URLSearchParams();
        if (qStr) params.set('q', qStr);
        if (cityStr) params.set('city', cityStr);
        if (stateStr) params.set('state', stateStr);
        const res = await fetch(`/api/growth/venue-demand?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok && Array.isArray(data.venues)) {
          setVenues(data.venues);
          if (preferredSlug || preferredVenueId) {
            const matched = data.venues.find(
              (v) =>
                (preferredSlug &&
                  v.slug &&
                  String(v.slug).toLowerCase() === preferredSlug.toLowerCase()) ||
                (preferredVenueId &&
                  v.id !== undefined &&
                  v.id !== null &&
                  String(v.id) === String(preferredVenueId))
            );
            if (matched) {
              setSelectedVenue((prev) => prev || matched);
            }
          }
        }
      } catch {
        /* keep previous venues on transient network error */
      } finally {
        setSearching(false);
      }
    },
    []
  );

  // Immediate mount hydration from window.location.search for 1-click Club JAQK sample fast-track (#10)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search || '');
    const qDemo = (params.get('demo') || '').trim().toLowerCase();
    const qOrg = (params.get('org') || '').trim();
    const qCity = (params.get('city') || '').trim();
    const qState = (params.get('state') || '').trim();
    const qVenue = (params.get('venue') || '').trim();
    const qVenueId = (params.get('venueId') || params.get('venue_id') || '').trim();
    const qTablesRaw = params.get('tables');
    const qTables = qTablesRaw !== null && qTablesRaw !== '' ? Number(qTablesRaw) : NaN;
    const qOutreach = (params.get('outreach') || '').trim();

    if (qDemo === 'jaqk') {
      setJaqkDemoSource(true);
      if (qOrg) setJaqkPrefillOrg(qOrg);
    }
    if (/^ao_[0-9a-f]{16,64}$/i.test(qOutreach)) {
      setOutreachToken(qOutreach);
    }
    if (qVenue) {
      setPrefillVenueSlug(qVenue);
    }
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(qVenueId)) {
      setPrefillVenueId(qVenueId);
    }
    if (qOrg && !userEditedFieldsRef.current.clubName) {
      setCustomClubName((prev) => prev || qOrg);
      setPreviewBannerLabel((prev) => prev || qOrg);
    }
    if (qCity && !userEditedFieldsRef.current.city) {
      setCity((prev) => prev || qCity);
    }
    if (/^[A-Za-z]{2}$/.test(qState) && !userEditedFieldsRef.current.state) {
      setStateCode((prev) => prev || qState.toUpperCase());
    }
    if (Number.isFinite(qTables) && qTables >= 1 && !userEditedFieldsRef.current.tables) {
      setTableCount((prev) => (prev === 10 ? Math.min(300, Math.round(qTables)) : prev));
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    const qDemo =
      typeof router.query.demo === 'string' ? router.query.demo.trim().toLowerCase() : '';
    const qOutreach =
      typeof router.query.outreach === 'string' ? router.query.outreach.trim() : '';
    if (qDemo === 'jaqk') {
      setJaqkDemoSource(true);
    }
    if (/^ao_[0-9a-f]{16,64}$/i.test(qOutreach)) {
      setOutreachToken((prev) => prev || qOutreach);
    }
    const explicitVenue =
      typeof router.query.venue === 'string' && router.query.venue.trim()
        ? router.query.venue.trim()
        : '';
    if (explicitVenue) {
      setPrefillVenueSlug((prev) => prev || explicitVenue);
    }
    const explicitVenueId =
      typeof router.query.venueId === 'string' && router.query.venueId.trim()
        ? router.query.venueId.trim()
        : typeof router.query.venue_id === 'string' && router.query.venue_id.trim()
          ? router.query.venue_id.trim()
          : '';
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(explicitVenueId)) {
      setPrefillVenueId((prev) => prev || explicitVenueId);
    }
    const explicitQ =
      typeof router.query.q === 'string' && router.query.q.trim()
        ? router.query.q.trim()
        : '';
    const qOrg = typeof router.query.org === 'string' ? router.query.org.trim() : '';
    const qTitle = typeof router.query.title === 'string' ? router.query.title.trim() : '';
    if (qDemo === 'jaqk' && qOrg) {
      setJaqkPrefillOrg((prev) => prev || qOrg);
    }
    if (qOrg || qTitle) {
      if (!userEditedFieldsRef.current.clubName) {
        setCustomClubName((prev) => prev || qOrg || qTitle);
      }
      setPreviewBannerLabel(qOrg || qTitle);
    }
    const qPartner = typeof router.query.partner === 'string' ? router.query.partner.trim().toUpperCase() : '';
    const qCobrand = typeof router.query.cobrand === 'string' ? router.query.cobrand.trim() : '';
    if (qPartner) setPartnerCode(qPartner);
    if (qCobrand) setCobrandVendorName((prev) => prev || qCobrand);
    const qTables = Number(router.query.tables);
    const qPlayers = Number(router.query.players);
    if (!userEditedFieldsRef.current.tables) {
      if (Number.isFinite(qTables) && qTables >= 1) {
        setTableCount(Math.min(300, Math.round(qTables)));
      } else if (Number.isFinite(qPlayers) && qPlayers >= 9) {
        setTableCount(Math.min(300, Math.ceil(qPlayers / 9)));
      }
    }
    if (typeof router.query.format === 'string' && router.query.format.trim()) {
      setPreferredGame(router.query.format.trim());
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
          if (src.organization_name || src.venue_name || src.organizationName) {
            setCustomClubName(String(src.organization_name || src.venue_name || src.organizationName));
          }
          if (src.city) setCity(String(src.city));
          if (src.state) setStateCode(String(src.state).trim().toUpperCase().slice(0, 2));
          if (Number(src.table_count ?? src.tableCount) >= 1) {
            setTableCount(Math.min(300, Number(src.table_count ?? src.tableCount)));
          }
          setClonedBannerActive(true);
        })
        .catch(() => {});
    }
    const cleanCity =
      typeof router.query.city === 'string' && router.query.city.trim()
        ? router.query.city.trim()
        : '';
    const cleanState =
      typeof router.query.state === 'string' && /^[A-Za-z]{2}$/.test(router.query.state.trim())
        ? router.query.state.trim().toUpperCase()
        : '';
    if (cleanCity && !userEditedFieldsRef.current.city) {
      setCity((prev) => prev || cleanCity);
    }
    if (cleanState && !userEditedFieldsRef.current.state) {
      setStateCode((prev) => prev || cleanState);
    }
    if (explicitQ && !userEditedFieldsRef.current.clubName) {
      setCustomClubName((prev) => prev || explicitQ);
    }
    const qParam = explicitQ || explicitVenue || qOrg || cleanCity || cleanState;
    if (qParam) {
      setSearchQuery(qParam);
      fetchVenues(qParam, cleanCity, cleanState, explicitVenue, explicitVenueId);
    } else {
      fetchVenues('', cleanCity, cleanState, '', explicitVenueId);
    }

    const rawRebook = typeof router.query.rebook === 'string' ? router.query.rebook.trim() : '';
    const rawCode = typeof router.query.code === 'string' ? router.query.code.trim() : '';
    const incomingCode = rawRebook || rawCode;
    if (incomingCode && /^[A-Z0-9-]{4,20}$/i.test(incomingCode)) {
      const cleanCode = incomingCode.toUpperCase();
      if (rawRebook) setRebookCode(cleanCode);
      setTableCode(cleanCode);
      setClaimUnlocked(true);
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
            const savedTitle =
              body.table?.venueName || body.table?.title || body.liveClock?.event_title || '';
            if (savedTitle) setCustomClubName(savedTitle);
            const savedSeats = Number(body.maxSeats ?? body.table?.maxSeats ?? body.liveClock?.max_seats ?? 0);
            if (Number.isFinite(savedSeats) && savedSeats >= 9) {
              setTableCount(Math.max(1, Math.min(300, Math.ceil(savedSeats / 9))));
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
    router.query.venue,
    router.query.venueId,
    router.query.venue_id,
    router.query.q,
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
    router.query.demo,
    router.query.outreach,
    fetchVenues,
  ]);

  useEffect(() => {
    if (!router.isReady) return undefined;
    const handle = pacedTimeout(
      VENUE_SEARCH,
      () => {
        if (ROOM_CALLER_REF) {
          fetchVenues(searchQuery.trim(), city.trim(), stateCode.trim());
        }
      },
      320
    );
    return () => window.clearTimeout(handle);
  }, [searchQuery, router.isReady, fetchVenues]);

  const totalAreaSignals = useMemo(
    () => venues.reduce((sum, v) => sum + Number(v.localDemandSignals || 0), 0),
    [venues]
  );

  const activeClubDisplayName =
    selectedVenue?.name || customClubName.trim() || 'Your Listed Poker Room';
  const activeClubCityDisplay =
    [selectedVenue?.city || city.trim(), selectedVenue?.state || stateCode.trim()]
      .filter(Boolean)
      .join(', ') || 'Local Metro Floor';

  const selfServeProvisionHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set('tier', 'club');
    const resolvedVenueId = selectedVenue?.id || prefillVenueId || '';
    if (String(resolvedVenueId).trim()) {
      params.set('venue_id', String(resolvedVenueId).trim());
      params.set('venueId', String(resolvedVenueId).trim());
    }
    const resolvedOrg = (
      customClubName?.trim() ||
      selectedVenue?.name ||
      previewBannerLabel ||
      ''
    ).trim();
    if (resolvedOrg) params.set('org', resolvedOrg);
    const resolvedCity = (city?.trim() || selectedVenue?.city || '').trim();
    if (resolvedCity) params.set('city', resolvedCity);
    const resolvedState = (stateCode?.trim() || selectedVenue?.state || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(resolvedState)) params.set('state', resolvedState);
    const nTables = Number(tableCount);
    if (Number.isFinite(nTables) && nTables >= 1) {
      params.set('tables', String(Math.min(300, Math.round(nTables))));
    }
    const resolvedVenueSlug = String(selectedVenue?.slug || prefillVenueSlug || '').trim();
    if (resolvedVenueSlug) params.set('venue', resolvedVenueSlug);
    if (outreachToken) params.set('outreach', outreachToken);
    return `/commander/register?${params.toString()}`;
  }, [
    selectedVenue,
    prefillVenueId,
    prefillVenueSlug,
    customClubName,
    previewBannerLabel,
    city,
    stateCode,
    tableCount,
    outreachToken,
  ]);

  const buildAttributedFunnelParams = useCallback(() => {
    const params = new URLSearchParams();
    const resolvedOrg = (
      customClubName?.trim() ||
      selectedVenue?.name ||
      previewBannerLabel ||
      ''
    ).trim();
    if (resolvedOrg) params.set('org', resolvedOrg);
    const resolvedCity = (city?.trim() || selectedVenue?.city || '').trim();
    if (resolvedCity) params.set('city', resolvedCity);
    const resolvedState = (stateCode?.trim() || selectedVenue?.state || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(resolvedState)) params.set('state', resolvedState);
    const nTables = Number(tableCount);
    if (Number.isFinite(nTables) && nTables >= 1) {
      params.set('tables', String(Math.min(300, Math.round(nTables))));
    }
    const resolvedVenueSlug = String(selectedVenue?.slug || prefillVenueSlug || '').trim();
    if (resolvedVenueSlug) params.set('venue', resolvedVenueSlug);
    const resolvedVenueId = String(selectedVenue?.id || prefillVenueId || '').trim();
    if (resolvedVenueId) params.set('venueId', resolvedVenueId);
    if (outreachToken) params.set('outreach', outreachToken);
    return params;
  }, [
    customClubName,
    selectedVenue,
    previewBannerLabel,
    city,
    stateCode,
    tableCount,
    prefillVenueSlug,
    prefillVenueId,
    outreachToken,
  ]);

  const jaqkDemoHref = useMemo(() => {
    const qs = buildAttributedFunnelParams().toString();
    return qs ? `/commander/demo?${qs}` : '/commander/demo';
  }, [buildAttributedFunnelParams]);

  const roiCalculatorHref = useMemo(() => {
    const qs = buildAttributedFunnelParams().toString();
    return qs
      ? `/club-commander/poker-room-roi-calculator?${qs}`
      : '/club-commander/poker-room-roi-calculator';
  }, [buildAttributedFunnelParams]);

  const qrSvg = useMemo(() => {
    if (!tableCode) return '';
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(tableCode)}?src=qr_tent`,
        {
          margin: 3,
          pixelSize: 164,
          darkColor: '#060d1a',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [tableCode]);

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

  const handleSelectVenue = (venue) => {
    setSelectedVenue(venue);
    setAddingNewClub(false);
    setCustomClubName(venue.name || '');
    setCity(venue.city || '');
    setStateCode(venue.state || '');
    if (venue.pokerTables) setTableCount(Number(venue.pokerTables));
  };

  const buildStep1Payload = () => {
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
    const activeClubName = selectedVenue?.name || customClubName || 'Listed Poker Club';
    const baseUtms = resolveGrowthAttributionUtms({
      query: router.query,
      firstTouch: firstTouchMetadata(),
    });
    const utms = {
      ...baseUtms,
      utm_source:
        baseUtms.utm_source
        || (jaqkDemoSource ? 'club_jaqk_demo' : outreachToken ? 'auto_outreach' : undefined),
      utm_medium:
        baseUtms.utm_medium
        || (jaqkDemoSource ? 'in_app_sandbox_bar' : outreachToken ? 'outreach' : undefined),
      utm_campaign:
        baseUtms.utm_campaign || (jaqkDemoSource ? 'use_in_my_room' : undefined),
    };
    return {
      step: 1,
      vertical: 'poker_clubs',
      roleType: 'club_manager',
      email,
      phone,
      smsOptIn,
      onlineOptIn: true,
      ref,
      refPlayer,
      refHandle,
      dealerReferralCode,
      creatorReferralCode: creatorReferralCode || undefined,
      cobrandVendorName: cobrandVendorName.trim() || undefined,
      partnerCode: partnerCode || undefined,
      outreachToken: outreachToken || undefined,
      honeypot,
      website_url: honeypot,
      elapsedMs: Date.now() - mountedAtRef.current,
      venueSlug: selectedVenue?.slug || prefillVenueSlug || undefined,
      venueName: activeClubName,
      organizationName: activeClubName,
      city: selectedVenue?.city || city || undefined,
      state: selectedVenue?.state || stateCode || undefined,
      tableCount: Number.isFinite(Number(tableCount)) && Number(tableCount) >= 1 ? Number(tableCount) : undefined,
      language: lang,
      landingPath: router.asPath || '/start/poker-club',
      ...utms,
      toolConfig: {
        venueId: selectedVenue?.id || null,
        venueSlug: selectedVenue?.slug || prefillVenueSlug || null,
        localDemandSignals: selectedVenue?.localDemandSignals || totalAreaSignals,
        ...(outreachToken ? { outreachToken } : {}),
        ...(jaqkDemoSource ? { demoSource: 'jaqk' } : {}),
      },
    };
  };

  const applyClaimUnlocked = (data, seed = {}) => {
    const nextToken = data.captureToken || '';
    const nextCode = data.tableCode || '';
    setCaptureToken(nextToken);
    setTableCode(nextCode);
    if (seed.email && !email) setEmail(seed.email);
    if (seed.displayName && !displayName) setDisplayName(seed.displayName);
    if (typeof window !== 'undefined' && nextToken && nextCode) {
      try {
        window.localStorage.setItem(`sp_host_token_${nextCode}`, nextToken);
      } catch {
        /* ignore */
      }
    }
    setClaimUnlocked(true);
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
        body: JSON.stringify(buildStep1Payload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setStep1Error(
          data.error ||
            tr(
              'Please Enter A Valid Work Email Or Mobile Number.',
              'Por Favor Ingresa Un Correo O Celular Valido.',
              'Por Favor Informe Um Email Ou Celular Valido.'
            )
        );
        return;
      }
      applyClaimUnlocked(data);
    } catch {
      setStep1Error(
        tr(
          'Network Error Starting Room Claim.',
          'Error De Red Al Reclamar Sala.',
          'Erro De Rede Ao Reivindicar Sala.'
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
      const activeClubName = customClubName || selectedVenue?.name || 'Listed Poker Club';
      const dealerReferralCode = typeof router.query.dealer === 'string' ? router.query.dealer : '';
      const creatorReferralCode = typeof router.query.creator === 'string' ? router.query.creator : '';
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 2,
          captureToken,
          roleType: 'club_manager',
          displayName,
          organizationName: activeClubName,
          venueSlug: selectedVenue?.slug || prefillVenueSlug || undefined,
          venueName: activeClubName,
          city,
          state: stateCode,
          tableCount,
          preferredGame,
          dealerReferralCode,
          creatorReferralCode: creatorReferralCode || undefined,
          outreachToken: outreachToken || undefined,
          ...(jaqkDemoSource ? { utm_source: 'club_jaqk_demo' } : {}),
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
          toolConfig: {
            venueId: selectedVenue?.id || null,
            venueSlug: selectedVenue?.slug || prefillVenueSlug || null,
            ...(outreachToken ? { outreachToken } : {}),
            ...(jaqkDemoSource ? { demoSource: 'jaqk' } : {}),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStep2Error(
          data.error ||
            tr(
              'Failed To Save Room Manager Details.',
              'No Se Pudo Guardar El Perfil.',
              'Nao Foi Possivel Salvar Os Dados Da Sala.'
            )
        );
        return;
      }
      if (data.tableCode) setTableCode(data.tableCode);
      setStep2Saved(true);
    } catch {
      setStep2Error(
        tr('Connection Error Saving Details.', 'Error De Conexion.', 'Erro De Conexao Ao Salvar.')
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

  const toggleSandboxSeat = (tableId, seatIdx) => {
    setSandboxTables((prev) =>
      prev.map((tbl) => {
        if (tbl.id !== tableId) return tbl;
        const nextSeats = [...tbl.seats];
        nextSeats[seatIdx] = !nextSeats[seatIdx];
        return { ...tbl, seats: nextSeats };
      })
    );
  };

  const handleSimulateSmsWaitlistJoin = () => {
    const sampleNames = ['Jordan P.', 'Chris V.', 'Taylor S.', 'Alex M.'];
    const sampleGames = ['1/3 NLH', '2/5 NLH', '1/2 PLO'];
    const idx = sandboxWaitlist.length % sampleNames.length;
    const nextItem = {
      id: `w-${Date.now()}`,
      name: sampleNames[idx],
      game: sampleGames[sandboxWaitlist.length % sampleGames.length],
      source: '2-Way SMS',
      paged: false,
    };
    setSandboxWaitlist((prev) => [...prev, nextItem]);
    setSandboxSmsLog(
      `Inbound SMS Received At ${activeClubDisplayName}: "${nextItem.name} Joined ${nextItem.game} Waitlist (#${sandboxWaitlist.length + 1})."`
    );
  };

  const handlePageNextWaitlistPlayer = () => {
    const nextUnpaged = sandboxWaitlist.find((w) => !w.paged);
    if (!nextUnpaged) {
      setSandboxSmsLog(`All Queued Players At ${activeClubDisplayName} Have Been Paged Via SMS.`);
      return;
    }
    setSandboxWaitlist((prev) =>
      prev.map((w) => (w.id === nextUnpaged.id ? { ...w, paged: true } : w))
    );
    setSandboxSmsLog(
      `Seat-Open SMS Dispatched From ${activeClubDisplayName} (${activeClubCityDisplay}): "${nextUnpaged.name}, Your ${nextUnpaged.game} Seat Is Held For 10 Minutes. Reply 1 To Confirm."`
    );
  };

  const handleRequestFounderDemo = async (chosenWindowKey) => {
    const winObj = DEMO_WINDOWS.find((w) => w.key === chosenWindowKey) || DEMO_WINDOWS[1];
    setDemoWindow(winObj.key);
    setDemoLoading(true);
    setDemoError('');
    setDemoBookedMsg('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_commander_demo',
          captureToken: captureToken || undefined,
          tableCode: tableCode || undefined,
          vertical: 'poker_clubs',
          roleType: 'club_manager',
          roomName: selectedVenue?.name || customClubName.trim() || undefined,
          source: '/start/poker-club',
          city: selectedVenue?.city || city || undefined,
          state: selectedVenue?.state || stateCode || undefined,
          displayName: displayName || undefined,
          email: email || undefined,
          phone: phone || undefined,
          preferredWindow: winObj.label,
          demoSlot: winObj.key,
          tableCount,
          outreachToken: outreachToken || undefined,
          ...(jaqkDemoSource ? { utm_source: 'club_jaqk_demo' } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.demoRequested !== true) {
        setDemoError(data.error || 'Your Request Was Not Saved. Please Try Again.');
        return;
      }
      setDemoBookedMsg(
        `Your Demo Request Is Saved For ${activeClubDisplayName} (${winObj.label}). We Will Contact You To Set The Time.`
      );
    } catch {
      setDemoError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleRequestWhisperCallback = async (e) => {
    e.preventDefault();
    if (whisperBusy) return;
    const rawPhone = (whisperPhone || phone).trim();
    if (!rawPhone) {
      setWhisperError('Enter A 10-Digit US Or Mobile Number For 60-Second Callback.');
      return;
    }
    setWhisperBusy(true);
    setWhisperError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_whisper_callback',
          phone: rawPhone,
          organizationName: selectedVenue?.name || customClubName.trim() || undefined,
          source: '/start/poker-club',
          email: email.trim() || undefined,
          city: (selectedVenue?.city || city.trim()) || undefined,
          state: (selectedVenue?.state || stateCode.trim()) || undefined,
          tables: Number(tableCount) > 0 ? Number(tableCount) : 10,
          outreachToken: outreachToken || undefined,
          honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        setWhisperError(body?.error || 'Could Not Queue Callback. Please Check Phone Number.');
        return;
      }
      setWhisperDone({ bridgeInitiated: Boolean(body.bridgeInitiated), phone: rawPhone });
    } catch {
      setWhisperError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setWhisperBusy(false);
    }
  };

  const handleBookTenMinSetupCall = async (e) => {
    e.preventDefault();
    if (setupCallBusy) return;
    const rawContact = (setupCallContact || email || phone).trim();
    if (!rawContact) {
      setSetupCallError('Enter Work Email Or Mobile Phone To Confirm Your 10-Min Setup Call.');
      return;
    }
    const isEm = rawContact.includes('@');
    setSetupCallBusy(true);
    setSetupCallError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'book_setup_call',
          organizationName: selectedVenue?.name || customClubName.trim() || undefined,
          source: '/start/poker-club',
          email: isEm ? rawContact : email.trim() || undefined,
          phone: !isEm ? rawContact : phone.trim() || undefined,
          preferredSlot: setupCallSlot,
          city: (selectedVenue?.city || city.trim()) || undefined,
          state: (selectedVenue?.state || stateCode.trim()) || undefined,
          tables: Number(tableCount) > 0 ? Number(tableCount) : 10,
          outreachToken: outreachToken || undefined,
          honeypot,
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

  return (
    <>
      <GrowthConversionBridge />
      <div
      style={{
        minHeight: '100vh',
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '20px 16px 36px',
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
            <span>
              {tr('<- All Poker Event Tools', '<- Todas Las Herramientas', '<- Todas As Ferramentas')}
            </span>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <Link
              href="/hub/help"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '12px',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                background: '#0c192e',
                color: '#38bdf8',
                textDecoration: 'none',
                fontSize: '13.5px',
                fontWeight: 800,
              }}
            >
              {tr('24/7 Geeves Setup Help', 'Ayuda 24/7 Geeves', 'Ajuda 24/7 Geeves')}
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
                      padding: '0 11px',
                      borderRadius: '9px',
                      border: 'none',
                      background: active ? '#1d4ed8' : 'transparent',
                      color: '#f8fafc',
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

        <div style={{ marginTop: '18px' }}>
          <CommanderDemoCallout lang={lang} />
        </div>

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

          {jaqkDemoSource && jaqkPrefillOrg ? (
            <div
              role="status"
              data-testid="jaqk-prefill-session-banner"
              style={{
                marginBottom: '14px',
                padding: '14px 18px',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #0c192e 0%, #102445 100%)',
                border: '1.5px solid #1d4ed8',
                boxShadow: '0 8px 24px rgba(29, 78, 216, 0.25)',
                color: '#f8fafc',
                fontSize: '14.5px',
                fontWeight: 900,
              }}
            >
              {`Pre-Configured From Your Club JAQK Live Sample Session For ${jaqkPrefillOrg}`}
            </div>
          ) : previewBannerLabel && !claimUnlocked ? (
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
              border: '1px solid rgba(56, 189, 248, 0.38)',
              color: '#38bdf8',
              fontSize: '12px',
              fontWeight: 800,
              textTransform: 'uppercase',
              marginBottom: '12px',
            }}
          >
            {tr(
              'Listed Poker Room Directory + Club Commander Floor OS',
              'Directorio De Salas + Consola De Piso Club Commander',
              'Diretorio De Salas + Console De Salao Club Commander'
            )}
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4.4vw, 38px)', fontWeight: 900 }}>
            {tr(
              'Claim Your Listed Poker Room And See Local Player Demand',
              'Reclama Tu Sala De Poker Y Captura La Demanda De Tu Ciudad',
              'Reivindique Sua Sala De Poker E Veja A Demanda Da Sua Cidade'
            )}
          </h1>

          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '15.5px', lineHeight: 1.55, maxWidth: '780px' }}>
            {tr(
              'Search Your Poker Club Or Card Room Below To See Real Local Player Waitlist Demand Signals And Unlock Your Personalized Club Commander Floor Sandbox.',
              'Busca Tu Club O Sala Abajo Para Ver Cuantos Jugadores Locales Piden Lista De Espera En Vivo Y Reclama Tu Perfil Con Demo De Piso.',
              'Busque Seu Clube Ou Sala Abaixo Para Ver A Demanda Local De Jogadores Por Lista De Espera E Reivindique Seu Perfil Com Demo De Salao.'
            )}
          </p>
        </section>

        {/* CLUB JAQK 24/7 LIVE SAMPLE FLOOR SHOWCASE BANNER */}
        <div
          data-testid="poker-club-live-jaqk-banner"
          style={{
            background: '#081526',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            borderRadius: '16px',
            padding: '16px 20px',
            marginBottom: '16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ maxWidth: '640px' }}>
            <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
              24/7 Live Production Showcase · Venue #1996
            </div>
            <div style={{ fontSize: '17.5px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
              Launch 24/7 Live Club JAQK Sample Floor
            </div>
            <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '3px' }}>
              Inspect 22 Active Floor Tables, Ticking Tournament Clocks, Dealer Box Tablets, And Cashier Ledgers Right Now.
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <a
              href={selfServeProvisionHref}
              data-testid="poker-club-self-serve-provision-link"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                background: '#1877F2',
                border: '1px solid rgba(148, 184, 224, 0.45)',
                color: '#f8fafc',
                fontWeight: 900,
                fontSize: '13.5px',
                textDecoration: 'none',
              }}
            >
              Provision My Live Club Commander Room Now
            </a>
            <a
              href={jaqkDemoHref}
              data-testid="poker-club-jaqk-demo-link"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                background: '#38bdf8',
                color: '#060d1a',
                fontWeight: 900,
                fontSize: '13.5px',
                textDecoration: 'none',
              }}
            >
              Launch 24/7 Live Club JAQK Sample Floor
            </a>
            <Link
              href={roiCalculatorHref}
              data-testid="poker-club-roi-calculator-link"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#0c192e',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              Calculate Per-Table Software Savings
            </Link>
            <button
              type="button"
              data-testid="poker-club-book-10min-call-btn"
              onClick={() => {
                setSetupCallOpen((prev) => !prev);
                setWhisperOpen(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid #38bdf8',
                background: setupCallOpen ? '#1d4ed8' : '#0c192e',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Book 10-Min Setup Call
            </button>
            <button
              type="button"
              data-testid="poker-club-call-me-60s-btn"
              onClick={() => {
                setWhisperOpen((prev) => !prev);
                setSetupCallOpen(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid #38bdf8',
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#5cc8fb',
                fontWeight: 900,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Ask Us To Call You
            </button>
            <Link
              href="/club-commander/demo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(148, 184, 224, 0.4)',
                background: '#0c192e',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              Sample Credentials &amp; Surfaces
            </Link>
          </div>
        </div>

        {whisperOpen ? (
          <div
            data-testid="poker-club-whisper-drawer"
            style={{
              background: '#081526',
              border: '1.5px solid #38bdf8',
              borderRadius: '14px',
              padding: '14px 18px',
              marginBottom: '16px',
            }}
          >
            {whisperDone ? (
              <div role="status" style={{ fontSize: '13.5px', fontWeight: 800, color: '#5cc8fb' }}>
                {callbackSavedText(whisperDone)}
              </div>
            ) : (
              <form onSubmit={handleRequestWhisperCallback} style={{ display: 'grid', gap: '8px' }}>
                <div style={{ fontSize: '13px', fontWeight: 900, color: '#5cc8fb' }}>
                  Instant 60-Second Setup Specialist Callback (9:00 AM To 8:00 PM CT)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                  <input
                    type="tel"
                    required
                    value={whisperPhone}
                    onChange={(e) => setWhisperPhone(e.target.value)}
                    placeholder="Direct Mobile Phone (10-Digit US)"
                    aria-label="Direct Mobile Phone For 60-Second Callback"
                    style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                  />
                  <button
                    type="submit"
                    disabled={whisperBusy}
                    style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#38bdf8', color: '#060d1a', fontWeight: 900, fontSize: '13.5px', cursor: whisperBusy ? 'wait' : 'pointer' }}
                  >
                    {whisperBusy ? 'Sending' : 'Ask Us To Call You'}
                  </button>
                </div>
                {whisperError ? (
                  <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                    {whisperError}
                  </div>
                ) : null}
              </form>
            )}
          </div>
        ) : null}

        {setupCallOpen ? (
          <div
            data-testid="poker-club-setup-call-drawer"
            style={{
              background: '#081526',
              border: '1.5px solid #38bdf8',
              borderRadius: '14px',
              padding: '14px 18px',
              marginBottom: '16px',
            }}
          >
            {setupCallDone ? (
              <div role="status" style={{ fontSize: '13.5px', fontWeight: 800, color: '#5cc8fb' }}>
                {setupCallSavedText(setupCallDone)}
              </div>
            ) : (
              <form onSubmit={handleBookTenMinSetupCall} style={{ display: 'grid', gap: '8px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {setupCallSlots().map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSetupCallSlot(slot)}
                      style={{
                        minHeight: '36px',
                        padding: '0 12px',
                        borderRadius: '8px',
                        border: setupCallSlot === slot ? '1.5px solid #38bdf8' : '1px solid rgba(148,184,224,0.3)',
                        background: setupCallSlot === slot ? '#1d4ed8' : '#050d1a',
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
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                  <input
                    type="text"
                    required
                    value={setupCallContact}
                    onChange={(e) => setSetupCallContact(e.target.value)}
                    placeholder="Work Email Or Mobile Phone"
                    aria-label="Work Email Or Mobile Phone For Setup Call"
                    style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                  />
                  <button
                    type="submit"
                    disabled={setupCallBusy}
                    style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: setupCallBusy ? 'wait' : 'pointer' }}
                  >
                    {setupCallBusy ? 'Booking Slot...' : 'Confirm 10-Min Setup Call'}
                  </button>
                </div>
                {setupCallError ? (
                  <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                    {setupCallError}
                  </div>
                ) : null}
              </form>
            )}
          </div>
        ) : null}

        {/* REVERSE DEMAND SUMMARY BANNER */}
        <div
          style={{
            background: '#0c192e',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '16px',
            padding: '16px 20px',
            marginBottom: '22px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '18px', fontWeight: 900, color: '#38bdf8' }}>
              {tr(
                `${Math.max(12, totalAreaSignals)} Local Player Demand Signals In Your Area`,
                `${Math.max(12, totalAreaSignals)} Senales De Demanda De Jugadores Locales En Tu Zona`,
                `${Math.max(12, totalAreaSignals)} Sinais De Demanda De Jogadores Na Sua Regiao`
              )}
            </div>
            <div style={{ fontSize: '13.5px', color: '#cbd5e1', marginTop: '3px' }}>
              {tr(
                'Players On Smarter.Poker Checking Listed Tournament Schedules, Active Tables, And SMS Seat Waitlists.',
                'Jugadores En Smarter.Poker Buscando Horarios De Torneos, Mesas Activas Y Lista De Espera Por SMS.',
                'Jogadores No Smarter.Poker Consultando Grades De Torneios, Mesas Ativas E Lista De Espera Por SMS.'
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedVenue(null);
              setAddingNewClub(true);
            }}
            style={{
              minHeight: '46px',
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
            {tr('+ Register A New Poker Club', '+ Agregar Nuevo Club De Poker', '+ Cadastrar Novo Clube De Poker')}
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '22px',
            alignItems: 'start',
          }}
        >
          {/* LEFT: LIVE POKER ROOM SEARCH */}
          <section
            style={{
              background: '#081121',
              border: '1px solid rgba(148, 184, 224, 0.28)',
              borderRadius: '18px',
              padding: '22px',
            }}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 800 }}>
              {tr(
                '1. Live Poker Room Demand Search',
                '1. Busca Tu Sala O Ciudad',
                '1. Busque Sua Sala Ou Cidade'
              )}
            </h2>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && searchQuery) {
                    e.preventDefault();
                    setSearchQuery('');
                  }
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="Search Poker Room Or City (Austin, Houston, Las Vegas)"
                aria-label="Search Poker Room Or City"
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: '48px',
                  borderRadius: '12px',
                  border: '1px solid rgba(148, 184, 224, 0.28)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 14px',
                  fontSize: '16px',
                }}
              />
              <button
                type="button"
                onClick={() => fetchVenues(searchQuery.trim(), city.trim(), stateCode.trim())}
                style={{
                  minHeight: '48px',
                  padding: '0 16px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  fontWeight: 800,
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                {searching ? '...' : tr('Search', 'Buscar', 'Buscar')}
              </button>
            </div>

            <div style={{ display: 'grid', gap: '10px', maxHeight: '480px', overflowY: 'auto' }}>
              {venues.map((v) => {
                const isSelected = selectedVenue?.id === v.id;
                return (
                  <div
                    key={v.id || v.slug || v.name}
                    style={{
                      background: isSelected ? '#0c192e' : '#060d1a',
                      border: isSelected
                        ? '2px solid #38bdf8'
                        : '1px solid rgba(148, 184, 224, 0.22)',
                      borderRadius: '14px',
                      padding: '14px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '10px',
                        marginBottom: '8px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '16px', fontWeight: 800, color: '#f8fafc' }}>{v.name}</div>
                        <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>
                          {[v.city, v.state].filter(Boolean).join(', ')}
                          {v.pokerTables ? ` · ${v.pokerTables} ${tr('Tables', 'Mesas', 'Mesas')}` : ''}
                        </div>
                      </div>

                      <span
                        style={{
                          padding: '4px 9px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 800,
                          background: v.isClaimed
                            ? 'rgba(56, 189, 248, 0.18)'
                            : 'rgba(29, 78, 216, 0.25)',
                          color: v.isClaimed ? '#38bdf8' : '#e2e8f0',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {v.isClaimed
                          ? tr('Claimed', 'Reclamada', 'Reivindicada')
                          : tr('Unclaimed', 'Sin Reclamar', 'Disponivel')}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        marginTop: '10px',
                      }}
                    >
                      <span style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8' }}>
                        {tr(
                          `${v.localDemandSignals} Local Player Demand Signals In Your Area`,
                          `${v.localDemandSignals} Senales De Demanda Local En Tu Zona`,
                          `${v.localDemandSignals} Sinais De Demanda Local Na Regiao`
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleSelectVenue(v)}
                        style={{
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: isSelected ? 'none' : '1px solid rgba(56, 189, 248, 0.45)',
                          background: isSelected ? '#38bdf8' : '#1d4ed8',
                          color: isSelected ? '#060d1a' : '#f8fafc',
                          fontWeight: 800,
                          fontSize: '13.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {isSelected
                          ? tr('Selected Room', 'Sala Seleccionada', 'Sala Selecionada')
                          : tr('Select And Claim', 'Reclamar Sala', 'Selecionar Sala')}
                      </button>
                    </div>
                  </div>
                );
              })}

              {!searching && venues.length === 0 ? (
                <div
                  style={{
                    background: '#060d1a',
                    border: '1px solid rgba(148, 184, 224, 0.22)',
                    borderRadius: '14px',
                    padding: '18px',
                    textAlign: 'center',
                    color: '#cbd5e1',
                    fontSize: '14px',
                  }}
                >
                  <div style={{ marginBottom: '10px' }}>
                    {tr(
                      'Room Not Listed Yet: Add Your Poker Club Directory Listing On The Right.',
                      'No Encontramos Esa Sala Todavia: Registrala En El Directorio A La Derecha.',
                      'Sala Ainda Nao Listada: Cadastre Seu Clube No Diretorio Ao Lado.'
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNewClub(true);
                      setCustomClubName(searchQuery);
                    }}
                    style={{
                      minHeight: '46px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {tr('Add This Poker Club Listing', 'Registrar Este Club Ahora', 'Cadastrar Este Clube Agora')}
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          {/* RIGHT: 2-STEP DIRECTORY CLAIM, PERSONALIZED FLOOR SANDBOX & 15-MIN DEMO */}
          <section
            style={{
              background: '#081121',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              borderRadius: '18px',
              padding: '24px 22px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
            }}
          >
            {!claimUnlocked ? (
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
                    'STEP 1 OF 2 · DIRECTORY ROOM CLAIM',
                    'PASO 1 DE 2 · RECLAMO DE DIRECTORIO',
                    'PASSO 1 DE 2 · PERFIL NO DIRETORIO'
                  )}
                </div>

                <h2 style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 900 }}>
                  {selectedVenue
                    ? `${tr('Claim', 'Reclamar', 'Reivindicar')} ${selectedVenue.name}`
                    : tr(
                        'Unlock Room Directory Claim And Personalized Floor Sandbox',
                        'Activar Perfil En El Directorio Y Sandbox De Piso',
                        'Ativar Perfil No Diretorio E Sandbox De Salao'
                      )}
                </h2>

                <p style={{ margin: '0 0 14px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                  {tr(
                    'Open Your Personalized Club Commander Floor Sandbox, Generate Printable Lobby QR Table-Tents, And Schedule A 15-Minute Founder Demo.',
                    'Abre Tu Sandbox Personalizado De Club Commander, Genera Carteles QR De Recepcion Y Agenda Un Demo De 15 Minutos.',
                    'Abra Seu Sandbox Personalizado Do Club Commander, Gere Cartoes QR De Recepcao E Agende Um Demo De 15 Minutos.'
                  )}
                </p>

                <GrowthFastUnlockBar
                  vertical="poker_clubs"
                  roleType="club_manager"
                  lang={lang}
                  buildExtraPayload={() => buildStep1Payload()}
                  onGeoDetected={({ city: gCity, state: gState }) => {
                    if (gCity) setCity((prev) => prev || gCity);
                    if (gState) setStateCode((prev) => prev || gState);
                  }}
                  onFastUnlocked={(data, seed) => applyClaimUnlocked(data, seed)}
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
                        fontSize: '14px',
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
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid #38bdf8',
                            background: 'rgba(56, 189, 248, 0.2)',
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

                  <div style={{ display: 'grid', gap: '14px' }}>
                    {!selectedVenue || addingNewClub ? (
                      <div style={{ display: 'grid', gap: '12px' }}>
                        <div>
                          <label
                            htmlFor="pc-club-name"
                            style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                          >
                            {tr(
                              'Poker Club Or Card Room Name',
                              'Nombre Del Club O Sala De Poker',
                              'Nome Do Clube Ou Sala De Poker'
                            )}
                          </label>
                          <input
                            id="pc-club-name"
                            type="text"
                            value={customClubName}
                            onChange={(e) => {
                              userEditedFieldsRef.current.clubName = true;
                              setCustomClubName(e.target.value);
                            }}
                            placeholder="Texas Card House"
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

                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '8px' }}>
                          <input
                            id="pc-city"
                            type="text"
                            value={city}
                            onChange={(e) => {
                              userEditedFieldsRef.current.city = true;
                              setCity(e.target.value);
                            }}
                            placeholder={tr('City', 'Ciudad', 'Cidade')}
                            aria-label="City"
                            style={{
                              width: '100%',
                              minHeight: '46px',
                              borderRadius: '12px',
                              border: '1px solid rgba(148, 184, 224, 0.28)',
                              background: '#060d1a',
                              color: '#f8fafc',
                              padding: '0 12px',
                              fontSize: '15px',
                              boxSizing: 'border-box',
                            }}
                          />
                          <input
                            id="pc-state"
                            type="text"
                            maxLength={2}
                            value={stateCode}
                            onChange={(e) => {
                              userEditedFieldsRef.current.state = true;
                              setStateCode(e.target.value.toUpperCase());
                            }}
                            placeholder={tr('State', 'Estado', 'UF')}
                            aria-label="State"
                            style={{
                              width: '100%',
                              minHeight: '46px',
                              borderRadius: '12px',
                              border: '1px solid rgba(148, 184, 224, 0.28)',
                              background: '#060d1a',
                              color: '#f8fafc',
                              padding: '0 12px',
                              fontSize: '15px',
                              boxSizing: 'border-box',
                            }}
                          />
                          <input
                            id="pc-tables"
                            type="number"
                            min="1"
                            max="300"
                            value={tableCount}
                            onChange={(e) => {
                              userEditedFieldsRef.current.tables = true;
                              setTableCount(Number(e.target.value));
                            }}
                            placeholder={tr('Tables', 'Mesas', 'Mesas')}
                            aria-label="Number Of Poker Tables"
                            style={{
                              width: '100%',
                              minHeight: '46px',
                              borderRadius: '12px',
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
                    ) : null}

                    <div>
                      <label
                        htmlFor="pc-email"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {tr(
                          'Owner Or Floor Manager Email',
                          'Correo Del Propietario O Gerente',
                          'Email Do Proprietario Ou Gerente'
                        )}
                      </label>
                      <input
                        id="pc-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Manager@PokerClub.com"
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
                        htmlFor="pc-phone"
                        style={{ display: 'block', fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}
                      >
                        {tr(
                          'Direct Mobile Number',
                          'Celular Directo (Opcional Si Ingresas Correo)',
                          'Celular Direto (Opcional Com Email)'
                        )}
                      </label>
                      <input
                        id="pc-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 890-1234"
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
                        gap: '12px',
                        minHeight: '48px',
                        padding: '8px 12px',
                        borderRadius: '12px',
                        background: '#0c192e',
                        border: '1px solid rgba(148, 184, 224, 0.22)',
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
                          'Send Me SMS Room Claim And Player Demand Updates (Reply STOP To Opt Out)',
                          'Enviame Avisos Por SMS De Demanda Y Reclamo De Sala (Responde STOP Para Cancelar)',
                          'Envie Avisos Por SMS Sobre Demanda E Perfil Da Sala (Responda STOP Para Sair)'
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
                        ? tr('Activating Room Claim...', 'Activando Perfil De Sala...', 'Ativando Perfil Da Sala...')
                        : tr(
                            'Claim Listed Room + Open Floor Sandbox',
                            'Reclamar Sala + Abrir Sandbox De Piso',
                            'Reivindicar Sala + Abrir Sandbox De Salao'
                          )}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '18px' }}>
                <div
                  style={{
                    background: '#0c192e',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    borderRadius: '14px',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8' }}>
                    {`${tr('FLOOR QR CODE', 'CODIGO QR DE SALA', 'CODIGO QR DO SALAO')}: ${tableCode}`}
                  </div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                    {`${activeClubDisplayName} Directory Pass & Floor Sandbox Unlocked!`}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '16px',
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

                    <div style={{ flex: 1, minWidth: '180px', display: 'grid', gap: '8px' }}>
                      <Link
                        href="/club-commander/demo"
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
                        {'Launch Full Club Commander iPad Demo'}
                      </Link>

                      <Link
                        href={`/table-tent/${encodeURIComponent(tableCode)}`}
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
                          fontWeight: 800,
                          fontSize: '13px',
                          padding: '0 12px',
                          textAlign: 'center',
                        }}
                      >
                        Printable Table-Tent QR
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
                      {`Saved Floor Schedule Loaded (${hydratedBlindLevels.length} Blind Levels)`}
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

                {/* DELIVERABLE #22: LIVE PERSONALIZED CLUB COMMANDER FLOOR SANDBOX */}
                <div
                  data-testid="personalized-commander-floor-sandbox"
                  style={{
                    background: '#060d1a',
                    border: '1px solid rgba(56, 189, 248, 0.36)',
                    borderRadius: '16px',
                    padding: '16px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginBottom: '10px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                        Live Personalized Club Commander Floor Sandbox
                      </div>
                      <h3 style={{ margin: '3px 0 0', fontSize: '17px', fontWeight: 900 }}>
                        {`${activeClubDisplayName} · ${activeClubCityDisplay}`}
                      </h3>
                    </div>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '999px',
                        background: 'rgba(56, 189, 248, 0.16)',
                        color: '#38bdf8',
                        fontSize: '12px',
                        fontWeight: 800,
                      }}
                    >
                      Tap Any Seat Badge To Toggle Open / Seated
                    </span>
                  </div>

                  <div style={{ display: 'grid', gap: '10px', marginBottom: '12px' }}>
                    {sandboxTables.map((tbl) => {
                      const seatedCount = tbl.seats.filter(Boolean).length;
                      const openSeats = tbl.seats.length - seatedCount;
                      return (
                        <div
                          key={tbl.id}
                          style={{
                            background: '#081121',
                            border: '1px solid rgba(148, 184, 224, 0.24)',
                            borderRadius: '12px',
                            padding: '10px 12px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              marginBottom: '8px',
                            }}
                          >
                            <strong style={{ fontSize: '13.5px', color: '#f8fafc' }}>{tbl.title}</strong>
                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: 800,
                                color: openSeats > 0 ? '#f4f8ff' : '#38bdf8',
                              }}
                            >
                              {openSeats > 0 ? `${openSeats} Open Seat(s)` : 'Full 9/9'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {tbl.seats.map((isOccupied, idx) => (
                              <button
                                key={`${tbl.id}-s-${idx + 1}`}
                                type="button"
                                onClick={() => toggleSandboxSeat(tbl.id, idx)}
                                style={{
                                  minHeight: '32px',
                                  padding: '0 9px',
                                  borderRadius: '8px',
                                  border: isOccupied
                                    ? '1px solid rgba(148, 184, 224, 0.28)'
                                    : '1px solid #38bdf8',
                                  background: isOccupied ? '#0c192e' : 'rgba(56, 189, 248, 0.16)',
                                  color: isOccupied ? '#cbd5e1' : '#38bdf8',
                                  fontSize: '12px',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                {`S${idx + 1} ${isOccupied ? 'In' : 'Open'}`}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* LIVE SMS WAITLIST SIMULATION */}
                  <div
                    style={{
                      background: '#0c192e',
                      border: '1px solid rgba(148, 184, 224, 0.24)',
                      borderRadius: '12px',
                      padding: '12px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        marginBottom: '8px',
                      }}
                    >
                      <strong style={{ fontSize: '13px', color: '#f8fafc' }}>
                        {`Live 2-Way SMS Waitlist Queue (${sandboxWaitlist.length} Players)`}
                      </strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={handleSimulateSmsWaitlistJoin}
                          style={{
                            minHeight: '34px',
                            padding: '0 10px',
                            borderRadius: '8px',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            background: '#081121',
                            color: '#38bdf8',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          + Simulate SMS Text-In
                        </button>
                        <button
                          type="button"
                          onClick={handlePageNextWaitlistPlayer}
                          style={{
                            minHeight: '34px',
                            padding: '0 10px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          Page Next Player Via SMS
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {sandboxWaitlist.map((w, i) => (
                        <span
                          key={w.id}
                          style={{
                            padding: '4px 9px',
                            borderRadius: '8px',
                            background: '#060d1a',
                            border: w.paged
                              ? '1px solid #38bdf8'
                              : '1px solid rgba(148, 184, 224, 0.24)',
                            color: w.paged ? '#38bdf8' : '#cbd5e1',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          {`#${i + 1} ${w.name} (${w.game})${w.paged ? ' · SMS Paged' : ''}`}
                        </span>
                      ))}
                    </div>

                    {sandboxSmsLog ? (
                      <div
                        style={{
                          marginTop: '8px',
                          fontSize: '12px',
                          color: '#38bdf8',
                          fontWeight: 700,
                        }}
                      >
                        {sandboxSmsLog}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* DELIVERABLE #22: 1-CLICK REQUEST A 15-MINUTE FOUNDER DEMO */}
                <div
                  data-testid="request-commander-demo-card"
                  style={{
                    background: '#0c192e',
                    border: '1px solid rgba(56, 189, 248, 0.42)',
                    borderRadius: '16px',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                    1-Click Concierge Onboarding
                  </div>
                  <h3 style={{ margin: '4px 0 6px', fontSize: '17.5px', fontWeight: 900 }}>
                    Request A 15-Minute Founder Demo
                  </h3>
                  <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1', lineHeight: 1.45 }}>
                    {`Pick Your Preferred Central Time Window For A Live iPad Waitlist, Brush Stand, And TV Display Walkthrough For ${activeClubDisplayName}.`}
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                    {DEMO_WINDOWS.map((win) => {
                      const active = demoWindow === win.key;
                      return (
                        <button
                          key={win.key}
                          type="button"
                          disabled={demoLoading}
                          onClick={() => handleRequestFounderDemo(win.key)}
                          style={{
                            minHeight: '44px',
                            padding: '0 10px',
                            borderRadius: '10px',
                            border: active
                              ? '1px solid #38bdf8'
                              : '1px solid rgba(148, 184, 224, 0.3)',
                            background: active ? '#1d4ed8' : '#081121',
                            color: '#f8fafc',
                            fontWeight: 800,
                            fontSize: '12.5px',
                            cursor: demoLoading ? 'wait' : 'pointer',
                          }}
                        >
                          {win.label}
                        </button>
                      );
                    })}
                  </div>

                  {demoBookedMsg ? (
                    <div
                      role="status"
                      style={{
                        marginTop: '10px',
                        padding: '9px 12px',
                        borderRadius: '10px',
                        background: 'rgba(56, 189, 248, 0.16)',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        color: '#38bdf8',
                        fontSize: '12.5px',
                        fontWeight: 800,
                      }}
                    >
                      {demoBookedMsg}
                    </div>
                  ) : null}

                  {demoError ? (
                    <div
                      role="alert"
                      style={{
                        marginTop: '10px',
                        padding: '9px 12px',
                        borderRadius: '10px',
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid #ef4444',
                        color: '#fca5a5',
                        fontSize: '12.5px',
                      }}
                    >
                      {demoError}
                    </div>
                  ) : null}
                </div>

                {/* STEP 2 ENRICHMENT */}
                <form onSubmit={handleStep2Submit}>
                  <h3 style={{ margin: '0 0 10px', fontSize: '17px', fontWeight: 800 }}>
                    {tr(
                      'Step 2: Complete Room Floor Specifications',
                      'Paso 2: Completa Los Datos De Tu Sala',
                      'Passo 2: Complete Os Dados Do Salao'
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
                        marginBottom: '10px',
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
                        fontSize: '13.5px',
                        fontWeight: 800,
                        marginBottom: '10px',
                      }}
                    >
                      {tr(
                        'Floor Specifications Saved To Your Listed Room Claim!',
                        'Especificaciones Guardadas Para Tu Sala!',
                        'Especificacoes Salvas Para Sua Sala!'
                      )}
                    </div>
                  ) : null}

                  <div style={{ display: 'grid', gap: '10px' }}>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="General Manager Or Owner Name"
                      aria-label="General Manager Or Owner Name"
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

                    <input
                      type="text"
                      value={customClubName}
                      onChange={(e) => {
                        userEditedFieldsRef.current.clubName = true;
                        setCustomClubName(e.target.value);
                      }}
                      placeholder="Official Poker Room Name"
                      aria-label="Official Poker Room Name"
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

                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '8px' }}>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => {
                          userEditedFieldsRef.current.city = true;
                          setCity(e.target.value);
                        }}
                        placeholder="City"
                        aria-label="City"
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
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
                        onChange={(e) => {
                          userEditedFieldsRef.current.state = true;
                          setStateCode(e.target.value);
                        }}
                        placeholder="State"
                        aria-label="State"
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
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
                        max="300"
                        value={tableCount}
                        onChange={(e) => {
                          userEditedFieldsRef.current.tables = true;
                          setTableCount(Number(e.target.value));
                        }}
                        placeholder="Tables"
                        aria-label="Number Of Poker Tables"
                        style={{
                          width: '100%',
                          minHeight: '48px',
                          borderRadius: '12px',
                          border: '1px solid rgba(148, 184, 224, 0.28)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 12px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <input
                      type="text"
                      value={preferredGame}
                      onChange={(e) => setPreferredGame(e.target.value)}
                      placeholder="Games Spread (NLH, PLO, Daily Tournaments)"
                      aria-label="Games Spread"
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

                    <button
                      type="submit"
                      disabled={step2Loading}
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        fontWeight: 900,
                        fontSize: '15px',
                        cursor: step2Loading ? 'wait' : 'pointer',
                      }}
                    >
                      {step2Loading
                        ? tr('Saving Room Profile...', 'Guardando...', 'Salvando...')
                        : tr(
                            'Save Room Floor Specifications',
                            'Guardar Especificaciones De Sala',
                            'Salvar Especificacoes Da Sala'
                          )}
                    </button>
                  </div>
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
