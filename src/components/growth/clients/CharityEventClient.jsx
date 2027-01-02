import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import {
  buildCharityEventJsonLd,
  buildGroupChatInviteLinks,
  buildPoweredByOrganizerUrl,
  normalizeGrowthLang,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import { formatStatedDollars, statedDollars } from '../../../lib/growth/publicCharityListings.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/i;

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

export default function PublicCharityEventPage({ initialEvent = null, initialSlug = '' }) {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  const [loading, setLoading] = useState(!initialEvent);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [eventData, setEventData] = useState(initialEvent);

  // Registration & Table Sponsor Pledge Form State
  const [pledgeType, setPledgeType] = useState('player_rsvp');
  const [selectedTableNumber, setSelectedTableNumber] = useState(1);
  const [displayName, setDisplayName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [onlineOptIn, setOnlineOptIn] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);
  const [discordCopied, setDiscordCopied] = useState(false);
  const [showSponsorReport, setShowSponsorReport] = useState(false);
  const [accountingExportOpen, setAccountingExportOpen] = useState(false);
  const [accountingHostPin, setAccountingHostPin] = useState('');
  const [accountingExporting, setAccountingExporting] = useState(false);
  const [accountingExportMsg, setAccountingExportMsg] = useState('');
  const [accountingExportErr, setAccountingExportErr] = useState('');
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimOrgName, setClaimOrgName] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimErr, setClaimErr] = useState('');
  const [claimResult, setClaimResult] = useState(null);
  const [preRsvpPlayerName, setPreRsvpPlayerName] = useState('');
  const [preRsvpEmail, setPreRsvpEmail] = useState('');
  const [preRsvpBusy, setPreRsvpBusy] = useState(false);
  const [preRsvpError, setPreRsvpError] = useState('');
  const [preRsvpResult, setPreRsvpResult] = useState(null);
  const [guestSponsorName, setGuestSponsorName] = useState('');
  const [guestSponsorBrand, setGuestSponsorBrand] = useState('');
  const [guestSponsorContact, setGuestSponsorContact] = useState('');
  const [guestSponsorItem, setGuestSponsorItem] = useState('');
  const [guestSponsorDollars, setGuestSponsorDollars] = useState('250');
  const [guestSponsorBusy, setGuestSponsorBusy] = useState(false);
  const [guestSponsorErr, setGuestSponsorErr] = useState('');
  const [guestSponsorDone, setGuestSponsorDone] = useState(false);
  const [promoKitOpen, setPromoKitOpen] = useState(true);
  const [rsvpLinkCopied, setRsvpLinkCopied] = useState(false);
  const [liveClockMetrics, setLiveClockMetrics] = useState({
    qrScansTotal: 0,
    qrScansBySurface: {},
    seatsTaken: 0,
    totalEntrants: 0,
    rebuyCount: 0,
    sponsorBanners: [],
  });

  const slug = (
    typeof router.query.slug === 'string' && router.query.slug.trim()
      ? router.query.slug
      : initialSlug
  )
    .trim()
    .toLowerCase();
  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const loadCharityEvent = useCallback(async (eventSlug) => {
    if (!eventSlug) return;
    setLoading(true);
    setNotFound(false);
    setLoadError('');
    try {
      const res = await fetch(`/api/growth/charity-event?slug=${encodeURIComponent(eventSlug)}`);
      const body = await res.json().catch(() => ({}));
      if (res.status === 404 || res.status === 400) {
        setNotFound(true);
        setEventData(null);
        return;
      }
      if (!res.ok || !body.ok || !body.event) {
        setLoadError(body.error || 'Unable To Load Charity Event Right Now.');
        return;
      }
      setEventData(body.event);
    } catch {
      setLoadError('Network Error Loading Charity Event.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    if (slug) {
      if (initialEvent && initialEvent.slug === slug) {
        setLoading(false);
      } else {
        loadCharityEvent(slug);
      }
    } else {
      setLoading(false);
      setNotFound(true);
    }
  }, [router.isReady, router.query.lang, slug, initialEvent, loadCharityEvent]);

  const selectLanguage = (nextCode) => {
    const norm = normalizeGrowthLang(nextCode);
    setLang(norm);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (norm === 'es' || norm === 'pt') nextQuery.lang = norm;
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  // Compute total tables & sponsored vs unsponsored showcase slots
  const totalTables = useMemo(() => {
    const expected = Number(eventData?.expected_players || 54);
    return Math.max(1, Math.min(60, Math.ceil(expected / 9)));
  }, [eventData?.expected_players]);

  const sponsorByTable = useMemo(() => {
    const map = new Map();
    const rawSlots = Array.isArray(eventData?.sponsor_slots)
      ? eventData.sponsor_slots
      : Array.isArray(eventData?.sponsorSlots)
        ? eventData.sponsorSlots
        : [];
    rawSlots.forEach((slot, idx) => {
      if (!slot || typeof slot !== 'object') return;
      const tNum = Number(slot.tableNumber || slot.table_number || idx + 1);
      const biz =
        slot.businessName ||
        slot.companyName ||
        slot.company_name ||
        slot.sponsorName ||
        slot.displayName ||
        'Community Sponsor';
      if (!map.has(tNum)) {
        map.set(tNum, String(biz));
      }
    });
    return map;
  }, [eventData?.sponsor_slots, eventData?.sponsorSlots]);

  const firstUnsponsoredTable = useMemo(() => {
    for (let t = 1; t <= totalTables; t += 1) {
      if (!sponsorByTable.has(t)) return t;
    }
    return totalTables + 1;
  }, [totalTables, sponsorByTable]);

  useEffect(() => {
    setSelectedTableNumber(firstUnsponsoredTable);
  }, [firstUnsponsoredTable]);

  useEffect(() => {
    const code = eventData?.table_code;
    if (!code) return undefined;
    let cancelled = false;
    fetch(`/api/growth/clock-sync?code=${encodeURIComponent(code)}`)
      .then((r) => r.json().catch(() => ({})))
      .then((body) => {
        if (cancelled || !body?.ok) return;
        const clk = body.clock || {};
        const meta = clk.metadata || {};
        const bySurf =
          (body.qrScansBySurface && typeof body.qrScansBySurface === 'object' ? body.qrScansBySurface : null) ||
          (meta.qr_scans_by_surface && typeof meta.qr_scans_by_surface === 'object' ? meta.qr_scans_by_surface : {});
        const sumSurf = Object.values(bySurf).reduce((a, v) => a + (Number(v) || 0), 0);
        setLiveClockMetrics({
          qrScansTotal: Math.max(Number(body.qrScansTotal ?? meta.qr_scans_total ?? 0), sumSurf),
          qrScansBySurface: bySurf,
          seatsTaken: Number(body.seatsTaken || 0),
          totalEntrants: Number(clk.total_entrants || 0),
          rebuyCount: Number(body.rebuyCount ?? clk.rebuy_count ?? meta.rebuy_count ?? 0),
          sponsorBanners: Array.isArray(clk.sponsor_banners) ? clk.sponsor_banners : [],
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [eventData?.table_code]);

  const qrSvg = useMemo(() => {
    const code = eventData?.table_code;
    if (!code) return '';
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(code)}?src=qr_tent`,
        {
          margin: 3,
          pixelSize: 168,
          darkColor: '#070b14',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [eventData?.table_code]);

  const inviteLinks = useMemo(() => {
    const base = buildGroupChatInviteLinks({
      tableCode: eventData?.table_code || 'CH-EVENT',
      title: eventData?.event_title || 'Charity Poker Fundraiser',
      seatsTaken: Number(eventData?.rsvp_player_count || 0),
      maxSeats: Number(eventData?.expected_players || 54),
    });
    const publicUrl = `https://smarter.poker/charity/${encodeURIComponent(eventData?.slug || slug || 'event')}`;
    const msg = `${eventData?.event_title || 'Charity Poker Night'} Benefiting ${eventData?.organization_name || 'Our Cause'} · Reserve A Player Seat Or Sponsor A Poker Table: ${publicUrl}`;
    return {
      ...base,
      publicUrl,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(msg)}`,
      smsShareUrl: `sms:?&body=${encodeURIComponent(msg)}`,
      telegramUrl: `https://t.me/share/url?url=${encodeURIComponent(publicUrl)}&text=${encodeURIComponent(msg)}`,
      discordCopyText: `**${eventData?.event_title || 'Charity Poker Fundraiser'}** (${eventData?.organization_name || 'Nonprofit'})\nRSVP Or Sponsor A Table: ${publicUrl}`,
    };
  }, [eventData, slug]);

  const handleCopyDiscord = async () => {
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

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!slug) return;
    setSubmitting(true);
    setSubmitError('');
    setEmailSuggestion('');
    const isSponsor = pledgeType === 'table_sponsor';
    try {
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isSponsor ? 'pledge_sponsor' : 'player_rsvp',
          slug,
          pledgeType,
          tableNumber: isSponsor ? selectedTableNumber : undefined,
          displayName,
          companyName: isSponsor ? companyName : undefined,
          businessName: isSponsor ? companyName : undefined,
          email,
          phone,
          smsOptIn,
          onlineOptIn,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.suggestion) setEmailSuggestion(data.suggestion);
        setSubmitError(
          data.error ||
            tr(
              'Please Check Your Email Address Or Mobile Number.',
              'Por Favor Verifica Tu Correo O Celular.',
              'Por Favor Verifique Seu Email Ou Celular.'
            )
        );
        return;
      }
      setSubmittedResult(data);
      setEventData((prev) => {
        if (!prev) return prev;
        const prevSlots = Array.isArray(prev.sponsor_slots) ? prev.sponsor_slots : [];
        const nextSlots = Array.isArray(data.sponsorSlots)
          ? data.sponsorSlots
          : isSponsor && companyName.trim()
            ? [
                ...prevSlots,
                {
                  tableNumber: selectedTableNumber,
                  businessName: companyName.trim(),
                  displayName: displayName.trim(),
                },
              ]
            : prevSlots;
        return {
          ...prev,
          sponsor_slots: nextSlots,
          rsvp_player_count:
            typeof data.rsvpPlayerCount === 'number' ? data.rsvpPlayerCount : prev.rsvp_player_count,
          sponsor_pledge_count:
            typeof data.sponsorPledgeCount === 'number'
              ? data.sponsorPledgeCount
              : prev.sponsor_pledge_count,
        };
      });
    } catch {
      setSubmitError('Network Error Submitting Registration.');
    } finally {
      setSubmitting(false);
    }
  };

  // Keep `<title>` <= 55 chars total
  const pageTitle = useMemo(() => {
    if (eventData?.event_title) {
      const trimmed = String(eventData.event_title).replace(/&/g, 'And').trim().slice(0, 36);
      return `${trimmed} | Smarter.Poker`;
    }
    return 'Charity Poker RSVP And Sponsors | Smarter.Poker';
  }, [eventData?.event_title]);

  const activeSlug = eventData?.slug || slug || 'charity-poker';
  const ogTitleParam = eventData?.event_title || 'Charity Poker Fundraiser';
  const ogOrgParam = eventData?.organization_name || '501(c)(3) Nonprofit';
  const ogImageUrl = `https://smarter.poker/api/og/charity-event?slug=${encodeURIComponent(activeSlug)}&title=${encodeURIComponent(ogTitleParam)}&org=${encodeURIComponent(ogOrgParam)}`;
  const calendarIcsHref = `/api/calendar/charity-event.ics?slug=${encodeURIComponent(activeSlug)}`;
  const metaDescription = eventData?.organization_name
    ? `Reserve Your Donor Player Seat Or Sponsor An Official Poker Table For ${eventData.event_title || 'This Charity Poker Night'} Benefiting ${eventData.organization_name} On Smarter.Poker.`
    : 'Reserve Your Donor Player Seat, Add Event Reminders To Your Calendar, Or Sponsor An Official Poker Table To Support This Charity Fundraiser On Smarter.Poker.';
  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'charity_event_page',
        vertical: 'charities',
        code: eventData?.table_code || activeSlug,
      }),
    [eventData?.table_code, activeSlug]
  );

  const eventJsonLd = useMemo(
    () => (eventData ? buildCharityEventJsonLd(eventData) : null),
    [eventData]
  );

  const blindLevels = Array.isArray(eventData?.blind_structure) ? eventData.blind_structure : [];
  const warmupHref =
    submittedResult?.onlineWarmupUrl ||
    (eventData?.table_code
      ? `/start/play-online?ref=lf_charity_${encodeURIComponent(eventData.table_code)}`
      : '/start/play-online');

  const unsponsoredCount = Math.max(0, totalTables - sponsorByTable.size);

  const sponsorPriceLabel = formatStatedDollars(eventData?.table_sponsor_dollars);
  const sponsorPriceSuffix = sponsorPriceLabel ? ` (${sponsorPriceLabel})` : '';

  // Progress is measured against what the organizer stated. Without all three figures there is none.
  const fundraisingProgress = useMemo(() => {
    const buyinUsd = statedDollars(eventData?.suggested_buyin_dollars);
    const sponsorTierUsd = statedDollars(eventData?.table_sponsor_dollars);
    const targetGoal = statedDollars(eventData?.target_raise_dollars);
    if (!buyinUsd || !sponsorTierUsd || !targetGoal) return null;
    const retainRatio =
      eventData?.prize_mode === 'prize_in_kind'
        ? 1
        : Math.max(0.2, Math.min(1, Number(eventData?.charity_retain_pct || 60) / 100));
    const netPerPlayerEstimate = Math.round(buyinUsd * retainRatio);
    const confirmedRsvps = Math.max(
      Number(eventData?.rsvp_player_count ?? eventData?.rsvp_count ?? 0),
      Number(liveClockMetrics.seatsTaken || 0)
    );
    const sponsorCount = Math.max(
      Number(eventData?.sponsor_pledge_count || 0),
      sponsorByTable.size
    );
    const estimatedRaised =
      confirmedRsvps * netPerPlayerEstimate + sponsorCount * sponsorTierUsd;
    const pct = Math.min(100, Math.max(0, Math.round((estimatedRaised / targetGoal) * 100)));
    return {
      netPerPlayerEstimate,
      confirmedRsvps,
      sponsorCount,
      sponsorTierUsd,
      estimatedRaised,
      targetGoal,
      pct,
    };
  }, [eventData, liveClockMetrics.seatsTaken, sponsorByTable.size]);

  const handleExportSponsorsCsv = async (e) => {
    if (e) e.preventDefault();
    if (!activeSlug) return;
    setAccountingExporting(true);
    setAccountingExportErr('');
    setAccountingExportMsg('');
    try {
      let savedTok = '';
      if (typeof window !== 'undefined' && eventData?.table_code) {
        try {
          savedTok = window.localStorage.getItem(`sp_host_token_${eventData.table_code}`) || '';
        } catch {
          /* ignore */
        }
      }
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'export_sponsors_csv',
          slug: activeSlug,
          code: eventData?.table_code || undefined,
          captureToken: savedTok || undefined,
          hostPin: accountingHostPin.trim() || undefined,
        }),
      });
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setAccountingExportErr(
          errJson?.error || 'Valid Host PIN Or Organizer Session Token Required To Export Accounting CSV.'
        );
        return;
      }
      let csvText = '';
      if (contentType.includes('text/csv')) {
        csvText = await res.text();
      } else {
        const body = await res.json().catch(() => ({}));
        if (!body?.ok && !body?.csv) {
          setAccountingExportErr(body?.error || 'Could Not Export Sponsor & Pledge CSV.');
          return;
        }
        csvText = String(body.csv || '');
      }
      if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', `charity-sponsors-${activeSlug}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      setAccountingExportMsg(`Downloaded charity-sponsors-${activeSlug}.csv`);
    } catch {
      setAccountingExportErr('Network Error Exporting 501(c)(3) Sponsor & Pledge CSV.');
    } finally {
      setAccountingExporting(false);
    }
  };

  const handleClaimUnclaimedListing = async (e) => {
    e.preventDefault();
    if (!activeSlug || claimBusy) return;
    if (!claimEmail.trim() && !claimPhone.trim()) {
      setClaimErr('Enter Your Organizer Work Email Or Mobile Number To Claim Controls.');
      return;
    }
    setClaimBusy(true);
    setClaimErr('');
    try {
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claim_unclaimed_listing',
          slug: activeSlug,
          code: eventData?.table_code || undefined,
          tableCode: eventData?.table_code || undefined,
          displayName: claimOrgName.trim() || undefined,
          organizationName: eventData?.organization_name || claimOrgName.trim() || undefined,
          email: claimEmail.trim(),
          phone: claimPhone.trim(),
          smsOptIn: true,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setClaimErr(body?.error || 'Could Not Claim Listing. Verify Your Email Or Phone.');
        return;
      }
      const resolvedCode = body.tableCode || eventData?.table_code || 'CH-EVENT';
      if (typeof window !== 'undefined' && body.captureToken && resolvedCode) {
        try {
          window.localStorage.setItem(`sp_host_token_${resolvedCode}`, body.captureToken);
        } catch {
          /* ignore */
        }
      }
      setClaimResult({ tableCode: resolvedCode });
      setEventData((prev) => (prev ? { ...prev, listing_origin: 'organizer_claimed' } : prev));
    } catch {
      setClaimErr('Network Error Claiming Event Controls.');
    } finally {
      setClaimBusy(false);
    }
  };

  const handlePlayerPreRsvp = async (e) => {
    e.preventDefault();
    if (!activeSlug || preRsvpBusy) return;
    const cleanEmail = preRsvpEmail.trim();
    const cleanPlayerName = preRsvpPlayerName.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setPreRsvpError('Enter A Valid Email Address For Seat Alerts.');
      return;
    }
    setPreRsvpBusy(true);
    setPreRsvpError('');
    try {
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'express_charity_player_pre_rsvp',
          slug: activeSlug,
          email: cleanEmail,
          playerName: cleanPlayerName || 'Charity Poker Player',
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        setPreRsvpError(body?.error || 'Could Not Record Pre-RSVP Seat Alert. Verify Your Email.');
        return;
      }
      const fallbackNextCount =
        Math.max(
          0,
          Number(
            eventData?.pre_rsvp_count ??
              eventData?.preRsvpCount ??
              eventData?.rsvp_player_count ??
              0
          ) || 0
        ) + 1;
      const resolvedCount = Number(
        body?.preRsvpCount ??
          body?.playerPreRsvpCount ??
          body?.rsvpPlayerCount ??
          body?.pre_rsvp_count ??
          fallbackNextCount
      );
      const nextCount = Number.isFinite(resolvedCount) ? Math.max(1, resolvedCount) : fallbackNextCount;
      setPreRsvpResult({
        preRsvpCount: nextCount,
        email: cleanEmail,
        playerName: cleanPlayerName || 'Charity Poker Player',
      });
      setEventData((prev) =>
        prev
          ? {
              ...prev,
              pre_rsvp_count: nextCount,
              rsvp_player_count:
                typeof body?.rsvpPlayerCount === 'number'
                  ? body.rsvpPlayerCount
                  : Math.max(Number(prev.rsvp_player_count || 0), nextCount),
            }
          : prev
      );
    } catch {
      setPreRsvpError('Network Error Recording Pre-RSVP Seat Alert.');
    } finally {
      setPreRsvpBusy(false);
    }
  };

  const handleGuestSponsorPledge = async (e) => {
    e.preventDefault();
    if (!activeSlug || guestSponsorBusy) return;
    const contactRaw = guestSponsorContact.trim();
    if (!guestSponsorBrand.trim() || !contactRaw) {
      setGuestSponsorErr('Enter Your Business Or Donor Name And Email Or Mobile Contact.');
      return;
    }
    setGuestSponsorBusy(true);
    setGuestSponsorErr('');
    const isEm = contactRaw.includes('@');
    try {
      const res = await fetch('/api/growth/charity-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_guest_sponsor_pledge',
          slug: activeSlug,
          code: eventData?.table_code || undefined,
          tableCode: eventData?.table_code || undefined,
          displayName: guestSponsorName.trim() || guestSponsorBrand.trim(),
          companyName: guestSponsorBrand.trim(),
          businessName: guestSponsorBrand.trim(),
          prizeDescription: guestSponsorItem.trim() || 'Official Table Sponsorship / Prize Pledge',
          pledgeDollars: Math.max(0, Number(guestSponsorDollars) || 250),
          email: isEm ? contactRaw : '',
          phone: isEm ? '' : contactRaw,
          smsOptIn: !isEm,
          honeypot,
          website_url: honeypot,
          elapsedMs: Date.now() - mountedAtRef.current,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setGuestSponsorErr(body?.error || 'Could Not Submit Sponsor Or Prize Pledge.');
        return;
      }
      setGuestSponsorDone(true);
    } catch {
      setGuestSponsorErr('Network Error Submitting Guest Sponsor Pledge.');
    } finally {
      setGuestSponsorBusy(false);
    }
  };

  const yearRoundWarmupClubUrl =
    eventData?.online_warmup_club_url ||
    `https://smarter.poker/hub/club-arena/?warmup=1&auto=1&table=${encodeURIComponent(
      eventData?.table_code || 'CH-EVENT'
    )}&title=${encodeURIComponent(eventData?.event_title || 'Charity Poker Warmup Club')}`;

  return (
    <>
      <style>{`
        @media print {
          body { background: #ffffff !important; color: #060d1a !important; }
          .ce-no-print { display: none !important; }
          .ce-sponsor-print-report {
            display: block !important;
            background: #ffffff !important;
            color: #060d1a !important;
            border: 2px solid #060d1a !important;
            box-shadow: none !important;
            margin: 0 !important;
          }
        }
      `}</style>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(56, 189, 248, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(56, 189, 248, 0.12), transparent 42%), #060d1a',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
          boxSizing: 'border-box',
          maxWidth: '100%',
          overflowX: 'hidden',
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
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Link
              href="/start/charity-poker"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '48px',
                color: '#5cc8fb',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '14.5px',
              }}
            >
              <span>Smarter.Poker Charity Event Suite</span>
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

          {loading ? (
            <section
              style={{
                marginTop: '32px',
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '44px 24px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#5cc8fb' }}>
                {tr(
                  'Loading Charity Fundraiser Details...',
                  'Cargando Pagina Del Torneo Benefico...',
                  'Carregando Torneio Beneficente...'
                )}
              </div>
            </section>
          ) : notFound ? (
            <section
              style={{
                marginTop: '32px',
                background: '#111827',
                border: '1px solid rgba(0, 212, 255, 0.35)',
                borderRadius: '18px',
                padding: '40px 24px',
                textAlign: 'center',
                maxWidth: '640px',
                marginLeft: 'auto',
                marginRight: 'auto',
              }}
            >
              <h1 style={{ margin: '0 0 10px', fontSize: '26px', fontWeight: 900 }}>
                Charity Poker Event Not Found
              </h1>
              <p style={{ margin: '0 0 22px', color: '#cbd5e1', fontSize: '15px', lineHeight: 1.55 }}>
                Please Double-Check The Event Link With Your Organizer, Or Launch A Charity Poker Fundraiser Page In Seconds.
              </p>
              <Link
                href="/start/charity-poker"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '48px',
                  padding: '0 22px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                  color: '#070b14',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '15px',
                }}
              >
                Plan A Charity Poker Event
              </Link>
            </section>
          ) : loadError ? (
            <section
              role="alert"
              style={{
                marginTop: '32px',
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid #ef4444',
                borderRadius: '16px',
                padding: '24px',
                color: '#fca5a5',
                textAlign: 'center',
              }}
            >
              {loadError}
            </section>
          ) : (
            <>
              {/* EVENT HERO HEADER + 1-CLICK ADD TO CALENDAR + GROUP-CHAT SHARE BAR */}
              <section style={{ padding: '26px 0 20px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                  <span
                    style={{
                      padding: '5px 12px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.15)',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      color: '#5cc8fb',
                      fontSize: '12px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                    }}
                  >
                    {eventData.organization_name}
                  </span>

                  {eventData.prize_mode === 'prize_in_kind' && (
                    <span
                      style={{
                        padding: '5px 12px',
                        borderRadius: '999px',
                        background: 'rgba(0, 212, 255, 0.14)',
                        border: '1px solid rgba(0, 212, 255, 0.4)',
                        color: '#38bdf8',
                        fontSize: '12px',
                        fontWeight: 800,
                      }}
                    >
                      Donated Non-Cash Prizes & Table Sponsors
                    </span>
                  )}

                  {eventData.cobrand_vendor_name && (
                    <span
                      style={{
                        padding: '5px 12px',
                        borderRadius: '999px',
                        background: 'rgba(0, 212, 255, 0.14)',
                        border: '1px solid rgba(0, 212, 255, 0.4)',
                        color: '#38bdf8',
                        fontSize: '12px',
                        fontWeight: 800,
                      }}
                    >
                      {`Presented With ${eventData.cobrand_vendor_name}`}
                    </span>
                  )}

                  {eventData.listing_origin === 'public_unclaimed' && (
                    <span
                      data-testid="unclaimed-public-event-badge"
                      style={{
                        padding: '5px 12px',
                        borderRadius: '999px',
                        background: 'rgba(56, 189, 248, 0.18)',
                        border: '1.5px solid #38bdf8',
                        color: '#f8fafc',
                        fontSize: '12px',
                        fontWeight: 900,
                      }}
                    >
                      Unclaimed Public Event Listing
                    </span>
                  )}
                </div>

                {eventData.listing_origin === 'public_unclaimed' && (
                  <div
                    data-testid="claim-unclaimed-charity-banner"
                    style={{
                      marginBottom: '16px',
                      background: '#0c192e',
                      border: '1.5px solid #38bdf8',
                      borderRadius: '16px',
                      padding: '16px 18px',
                      display: 'grid',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                          Unclaimed Public Event Listing
                        </div>
                        <div style={{ fontSize: '16.5px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                          Are You The Event Organizer? Claim Live TV Clock &amp; RSVP Controls
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setClaimModalOpen((v) => !v)}
                        style={{
                          minHeight: '44px',
                          padding: '0 16px',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#38bdf8',
                          color: '#060d1a',
                          fontWeight: 900,
                          fontSize: '13.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {claimModalOpen ? 'Close Organizer Claim' : 'Are You The Event Organizer? Claim Live TV Clock & RSVP Controls'}
                      </button>
                    </div>

                    {claimModalOpen && (
                      <form
                        onSubmit={handleClaimUnclaimedListing}
                        role="dialog"
                        aria-label="Claim Live TV Clock And RSVP Controls"
                        style={{
                          background: '#070b14',
                          border: '1px solid rgba(56, 189, 248, 0.38)',
                          borderRadius: '12px',
                          padding: '14px',
                          display: 'grid',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                          <input
                            type="text"
                            value={claimOrgName}
                            onChange={(e) => setClaimOrgName(e.target.value)}
                            placeholder="Organizer Full Name"
                            aria-label="Organizer Full Name"
                            style={{ minHeight: '44px', borderRadius: '9px', border: '1px solid rgba(148,184,224,0.3)', background: '#111827', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                          />
                          <input
                            type="email"
                            value={claimEmail}
                            onChange={(e) => setClaimEmail(e.target.value)}
                            placeholder="Official Work Or Nonprofit Email"
                            aria-label="Official Work Or Nonprofit Email"
                            style={{ minHeight: '44px', borderRadius: '9px', border: '1px solid rgba(148,184,224,0.3)', background: '#111827', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                          />
                          <input
                            type="tel"
                            value={claimPhone}
                            onChange={(e) => setClaimPhone(e.target.value)}
                            placeholder="Mobile Number For Host PIN"
                            aria-label="Mobile Number For Host PIN"
                            style={{ minHeight: '44px', borderRadius: '9px', border: '1px solid rgba(148,184,224,0.3)', background: '#111827', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                          />
                          <button
                            type="submit"
                            disabled={claimBusy}
                            style={{ minHeight: '44px', borderRadius: '9px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: claimBusy ? 'wait' : 'pointer' }}
                          >
                            {claimBusy ? 'Activating Host Controls...' : 'Unlock Host TV Clock & RSVPs'}
                          </button>
                        </div>
                        {claimErr ? <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>{claimErr}</div> : null}
                      </form>
                    )}
                  </div>
                )}

                {(eventData.listing_origin === 'public_unclaimed' || eventData.isUnclaimed === true) && (
                  <section
                    data-testid="charity-unclaimed-pre-rsvp-card"
                    aria-label="Pre-RSVP And Get Seat Alerts"
                    style={{
                      marginBottom: '18px',
                      background: '#081121',
                      border: '1.5px solid rgba(56, 189, 248, 0.5)',
                      borderRadius: '16px',
                      padding: '18px',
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
                        <div
                          style={{
                            fontSize: '12px',
                            fontWeight: 900,
                            color: '#5cc8fb',
                            textTransform: 'uppercase',
                          }}
                        >
                          Player Demand &amp; Instant Seat Alert Queue
                        </div>
                        <h2 style={{ margin: '4px 0 0', fontSize: '19px', fontWeight: 900, color: '#f8fafc' }}>
                          Pre-RSVP &amp; Get Seat Alerts
                        </h2>
                        <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '4px' }}>
                          Get Notified Immediately When The Nonprofit Organizer Opens Official Table Check-In And Seat Assignments.
                        </div>
                      </div>

                      <div
                        style={{
                          padding: '6px 14px',
                          borderRadius: '999px',
                          background: 'rgba(56, 189, 248, 0.16)',
                          border: '1px solid #38bdf8',
                          color: '#38bdf8',
                          fontSize: '12.5px',
                          fontWeight: 900,
                        }}
                      >
                        {`${
                          preRsvpResult?.preRsvpCount ??
                          Math.max(
                            0,
                            Number(
                              eventData.pre_rsvp_count ??
                                eventData.preRsvpCount ??
                                eventData.rsvp_player_count ??
                                0
                            ) || 0
                          )
                        } Player Pre-RSVPs Waiting`}
                      </div>
                    </div>

                    {preRsvpResult ? (
                      <div
                        role="status"
                        style={{
                          padding: '12px 14px',
                          borderRadius: '12px',
                          background: 'rgba(56, 189, 248, 0.16)',
                          border: '1px solid #38bdf8',
                          color: '#5cc8fb',
                          fontSize: '13.5px',
                          fontWeight: 800,
                        }}
                      >
                        {`Seat Alert Confirmed For ${preRsvpResult.playerName} (${preRsvpResult.email}) - ${preRsvpResult.preRsvpCount} Total Player Pre-RSVPs Recorded.`}
                      </div>
                    ) : (
                      <form
                        onSubmit={handlePlayerPreRsvp}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                          gap: '10px',
                          alignItems: 'center',
                        }}
                      >
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={preRsvpPlayerName}
                          onChange={(e) => setPreRsvpPlayerName(e.target.value.slice(0, 80))}
                          placeholder="Your Full Name"
                          aria-label="Player Full Name"
                          style={{
                            minHeight: '46px',
                            borderRadius: '10px',
                            border: '1px solid rgba(148, 184, 224, 0.32)',
                            background: '#060d1a',
                            color: '#f8fafc',
                            padding: '0 12px',
                            fontSize: '15px',
                            boxSizing: 'border-box',
                          }}
                        />
                        <input
                          type="email"
                          required
                          maxLength={160}
                          value={preRsvpEmail}
                          onChange={(e) => {
                            setPreRsvpEmail(e.target.value.slice(0, 160));
                            if (preRsvpError) setPreRsvpError('');
                          }}
                          placeholder="player@example.com"
                          aria-label="Player Email For Seat Alerts"
                          style={{
                            minHeight: '46px',
                            borderRadius: '10px',
                            border: '1px solid rgba(148, 184, 224, 0.32)',
                            background: '#060d1a',
                            color: '#f8fafc',
                            padding: '0 12px',
                            fontSize: '15px',
                            boxSizing: 'border-box',
                          }}
                        />
                        <button
                          type="submit"
                          disabled={preRsvpBusy}
                          data-testid="charity-pre-rsvp-submit-btn"
                          style={{
                            minHeight: '46px',
                            padding: '0 18px',
                            borderRadius: '10px',
                            border: 'none',
                            background: '#38bdf8',
                            color: '#060d1a',
                            fontWeight: 900,
                            fontSize: '14px',
                            cursor: preRsvpBusy ? 'wait' : 'pointer',
                          }}
                        >
                          {preRsvpBusy ? 'Saving Spot Alert...' : 'Reserve My Spot Alert'}
                        </button>
                      </form>
                    )}

                    {preRsvpError ? (
                      <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                        {preRsvpError}
                      </div>
                    ) : null}
                  </section>
                )}

                {claimResult && (
                  <div
                    role="status"
                    style={{
                      marginBottom: '16px',
                      padding: '14px 16px',
                      borderRadius: '14px',
                      background: 'rgba(56, 189, 248, 0.16)',
                      border: '1.5px solid #38bdf8',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 900, color: '#f8fafc' }}>
                      {`Organizer Controls Claimed! Live Table Code: ${claimResult.tableCode}`}
                    </span>
                    <Link
                      href={`/tv/${encodeURIComponent(claimResult.tableCode)}`}
                      style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 16px', borderRadius: '10px', background: '#38bdf8', color: '#060d1a', fontWeight: 900, fontSize: '13.5px', textDecoration: 'none' }}
                    >
                      Open 4K TV Tournament Clock
                    </Link>
                  </div>
                )}

                <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(28px, 4.8vw, 42px)', fontWeight: 900 }}>
                  {eventData.event_title}
                </h1>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '16px',
                    fontSize: '15px',
                    color: '#cbd5e1',
                    marginBottom: '16px',
                  }}
                >
                  {eventData.event_date && (
                    <span>
                      <strong>Date:</strong> {eventData.event_date}
                    </span>
                  )}
                  {(eventData.city || eventData.state) && (
                    <span>
                      <strong>Location:</strong> {[eventData.city, eventData.state].filter(Boolean).join(', ')}
                    </span>
                  )}
                  {eventData.duration_hours && (
                    <span>
                      <strong>Format:</strong> {`${eventData.duration_hours}h Structured Charity Tournament`}
                    </span>
                  )}
                </div>

                {/* 1-CLICK ADD TO CALENDAR (.ICS) + GROUP-CHAT SHARE BAR */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                    alignItems: 'center',
                    background: '#111827',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '14px',
                    padding: '12px 14px',
                  }}
                >
                  <a
                    href={calendarIcsHref}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '42px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                      color: '#070b14',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '13.5px',
                    }}
                  >
                    {'1-Click Add To Calendar (.ics)'}
                  </a>

                  <a
                    href={inviteLinks.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'rgba(56, 189, 248, 0.12)',
                      color: '#5cc8fb',
                      textDecoration: 'none',
                      fontWeight: 800,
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
                      justifyContent: 'center',
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(0, 212, 255, 0.45)',
                      background: 'rgba(0, 212, 255, 0.12)',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '13px',
                    }}
                  >
                    {'iMessage / SMS'}
                  </a>

                  <a
                    href={inviteLinks.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#070b14',
                      color: '#e2e8f0',
                      textDecoration: 'none',
                      fontWeight: 700,
                      fontSize: '13px',
                    }}
                  >
                    Telegram
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyDiscord}
                    style={{
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {discordCopied ? 'Discord Card Copied!' : 'Copy Discord Card'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSponsorReport((v) => !v)}
                    style={{
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: showSponsorReport ? '#1d4ed8' : '#081121',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {showSponsorReport ? 'Hide Sponsor Report' : 'Print Sponsor Impact Report'}
                  </button>

                  <a
                    href={`/api/og/event-flyer?code=${encodeURIComponent(eventData.table_code || 'CH-EVENT')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="download-charity-event-flyer-link"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '13px',
                    }}
                  >
                    Download Printable Event Flyer &amp; Story QR Card
                  </a>

                  <button
                    type="button"
                    onClick={() => setAccountingExportOpen((v) => !v)}
                    style={{
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: accountingExportOpen ? '#1d4ed8' : '#081121',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {accountingExportOpen ? 'Hide Accounting CSV' : 'Organizer Accounting Export (Host PIN)'}
                  </button>
                </div>

                {accountingExportOpen ? (
                  <form
                    onSubmit={handleExportSponsorsCsv}
                    data-testid="charity-organizer-csv-export"
                    className="ce-no-print"
                    style={{
                      marginTop: '12px',
                      background: '#081121',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      borderRadius: '14px',
                      padding: '14px 16px',
                      display: 'grid',
                      gap: '10px',
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 900, color: '#38bdf8' }}>
                      {'Organizer Accounting Export (Host PIN) - 501(c)(3) Sponsor & Pledge CSV'}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                      <input
                        type="password"
                        autoComplete="off"
                        value={accountingHostPin}
                        onChange={(e) => setAccountingHostPin(e.target.value)}
                        placeholder="Enter Organizer Host PIN"
                        aria-label="Organizer Host PIN"
                        style={{
                          minHeight: '44px',
                          flex: '1 1 200px',
                          minWidth: 0,
                          maxWidth: '100%',
                          borderRadius: '10px',
                          border: '1px solid rgba(148, 184, 224, 0.32)',
                          background: '#060d1a',
                          color: '#f8fafc',
                          padding: '0 12px',
                          fontSize: '16px',
                          boxSizing: 'border-box',
                        }}
                      />
                      <button
                        type="submit"
                        disabled={accountingExporting}
                        style={{
                          minHeight: '44px',
                          padding: '0 18px',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#38bdf8',
                          color: '#060d1a',
                          fontWeight: 900,
                          fontSize: '13.5px',
                          cursor: accountingExporting ? 'wait' : 'pointer',
                        }}
                      >
                        {accountingExporting
                          ? 'Exporting CSV...'
                          : 'Export 501(c)(3) Sponsor & Pledge CSV'}
                      </button>
                    </div>
                    {accountingExportErr ? (
                      <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                        {accountingExportErr}
                      </div>
                    ) : null}
                    {accountingExportMsg ? (
                      <div role="status" style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                        {accountingExportMsg}
                      </div>
                    ) : null}
                  </form>
                ) : null}
              </section>

              {/* PRINTABLE 1-PAGE POST-EVENT SPONSOR IMPACT & QR IMPRESSIONS REPORT */}
              {showSponsorReport ? (
                <section
                  aria-label="Printable Charity Sponsor Impact Report"
                  className="ce-sponsor-print-report"
                  style={{
                    background: '#081121',
                    border: '2px solid #38bdf8',
                    borderRadius: '18px',
                    padding: '22px',
                    marginBottom: '22px',
                    display: 'grid',
                    gap: '16px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '12px',
                      borderBottom: '1px solid rgba(148, 184, 224, 0.28)',
                      paddingBottom: '14px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                        Verified Post-Event Sponsor Impact &amp; QR Impressions Report
                      </div>
                      <h2 style={{ margin: '4px 0 2px', fontSize: '21px', fontWeight: 900 }}>
                        {`${eventData.event_title} - ${eventData.organization_name}`}
                      </h2>
                      <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                        {`Table Code: ${eventData.table_code || 'CH-EVENT'} · ${[eventData.city, eventData.state].filter(Boolean).join(', ') || 'Official Charity Gala'}`}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="ce-no-print"
                      onClick={() => {
                        if (typeof window !== 'undefined' && typeof window.print === 'function') {
                          window.print();
                        }
                      }}
                      style={{
                        minHeight: '46px',
                        padding: '0 20px',
                        borderRadius: '12px',
                        border: 'none',
                        background: '#38bdf8',
                        color: '#060d1a',
                        fontWeight: 900,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      Print 1-Page Sponsor Report / Save PDF
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
                      gap: '12px',
                    }}
                  >
                    <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.26)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                        Verified QR Scans
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                        {liveClockMetrics.qrScansTotal}
                      </div>
                    </div>

                    <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.26)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                        Confirmed Seats &amp; RSVPs
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                        {Math.max(Number(eventData.rsvp_player_count || 0), liveClockMetrics.seatsTaken)}
                      </div>
                    </div>

                    <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.26)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
                        Entrants &amp; Rebuys
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                        {`${Math.max(Number(eventData.expected_players || 0), liveClockMetrics.totalEntrants)} + ${liveClockMetrics.rebuyCount} Rebuys`}
                      </div>
                    </div>

                    <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.26)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                        Sponsored Tables
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                        {`${Math.max(Number(eventData.sponsor_pledge_count || 0), sponsorByTable.size)} / ${totalTables}`}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                      gap: '14px',
                    }}
                  >
                    <div style={{ background: '#060d1a', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#38bdf8', marginBottom: '8px' }}>
                        QR Impressions By Surface
                      </div>
                      <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>4K Projector &amp; TV Bug</span>
                          <strong>{Number(liveClockMetrics.qrScansBySurface?.tv_bug || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Printed Sponsor Table-Tents</span>
                          <strong>{Number(liveClockMetrics.qrScansBySurface?.qr_tent || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Livestream OBS Overlay</span>
                          <strong>{Number(liveClockMetrics.qrScansBySurface?.obs_overlay || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Brag Cards</span>
                          <strong>{Number(liveClockMetrics.qrScansBySurface?.brag_card || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Direct Donor Page &amp; Group Shares</span>
                          <strong>{Number(liveClockMetrics.qrScansBySurface?.direct || 0)}</strong>
                        </div>
                      </div>
                    </div>

                    <div style={{ background: '#060d1a', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                      <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#38bdf8', marginBottom: '8px' }}>
                        Official Table-Sponsor Roster
                      </div>
                      {sponsorByTable.size === 0 ? (
                        <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                          Table Sponsorship Slots Open For Brand Placement Across All {totalTables} Tables.
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
                          {[...sponsorByTable.entries()].map(([tNum, bizName]) => (
                            <div key={tNum} style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>{`Table #${tNum}`}</span>
                              <strong>{bizName}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              ) : null}

              {/* LIVE FUNDRAISING PROGRESS THERMOMETER */}
              {fundraisingProgress ? (
              <section
                aria-label="Live Fundraising Progress Thermometer"
                data-testid="charity-fundraising-thermometer"
                style={{
                  background: '#081121',
                  border: '1.5px solid rgba(56, 189, 248, 0.42)',
                  borderRadius: '18px',
                  padding: '20px 22px',
                  marginBottom: '22px',
                  display: 'grid',
                  gap: '12px',
                  minWidth: 0,
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                      Live Fundraising Progress Thermometer
                    </div>
                    <div style={{ fontSize: 'clamp(22px, 3.2vw, 30px)', fontWeight: 900, color: '#f8fafc', marginTop: '3px' }}>
                      {`$${fundraisingProgress.estimatedRaised.toLocaleString()} Estimated Raised Of $${fundraisingProgress.targetGoal.toLocaleString()} Goal`}
                    </div>
                  </div>

                  <span
                    style={{
                      padding: '5px 14px',
                      borderRadius: '999px',
                      background: '#1d4ed8',
                      border: '1px solid #38bdf8',
                      color: '#f8fafc',
                      fontSize: '14px',
                      fontWeight: 900,
                    }}
                  >
                    {`${fundraisingProgress.pct}% Of Goal`}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label="Fundraising Goal Completion Percentage"
                  aria-valuenow={fundraisingProgress.pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    width: '100%',
                    height: '20px',
                    borderRadius: '999px',
                    background: '#060d1a',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(fundraisingProgress.pct > 0 ? 4 : 0, fundraisingProgress.pct)}%`,
                      height: '100%',
                      borderRadius: '999px',
                      background: 'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 100%)',
                      transition: 'width 0.35s ease',
                    }}
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: '10px',
                    fontSize: '13px',
                    color: '#cbd5e1',
                    fontWeight: 700,
                  }}
                >
                  <span>
                    {`${fundraisingProgress.confirmedRsvps} Donor RSVPs (~$${fundraisingProgress.netPerPlayerEstimate.toLocaleString()} Net / Player)`}
                  </span>
                  <span style={{ color: '#38bdf8', fontWeight: 800 }}>
                    {`${fundraisingProgress.sponsorCount} / ${totalTables} Sponsor Tables Pledged ($${(
                      fundraisingProgress.sponsorCount * fundraisingProgress.sponsorTierUsd
                    ).toLocaleString()})`}
                  </span>
                </div>
              </section>
              ) : null}

              {/* LIVE RSVP & SPONSOR COUNTERS */}
              <section
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '14px',
                  marginBottom: '22px',
                }}
              >
                <div
                  style={{
                    background: 'rgba(56, 189, 248, 0.12)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                    Confirmed Player Seat RSVPs
                  </div>
                  <div style={{ fontSize: '30px', fontWeight: 900, marginTop: '4px' }}>
                    {Number(eventData.rsvp_player_count || 0)}
                  </div>
                </div>

                <div
                  style={{
                    background: 'rgba(0, 212, 255, 0.12)',
                    border: '1px solid rgba(0, 212, 255, 0.35)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                    Sponsored Tables ({unsponsoredCount} Remaining)
                  </div>
                  <div style={{ fontSize: '30px', fontWeight: 900, marginTop: '4px' }}>
                    {`${Math.max(Number(eventData.sponsor_pledge_count || 0), sponsorByTable.size)} / ${totalTables}`}
                  </div>
                </div>

                {statedDollars(eventData.suggested_buyin_dollars) ? (
                <div
                  style={{
                    background: '#111827',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Suggested Player Donation
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 900, marginTop: '4px' }}>
                    {formatStatedDollars(eventData.suggested_buyin_dollars)}
                  </div>
                </div>
                ) : null}

                {statedDollars(eventData.table_sponsor_dollars) ? (
                <div
                  style={{
                    background: '#111827',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Official Table Sponsorship
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                    {formatStatedDollars(eventData.table_sponsor_dollars)}
                  </div>
                </div>
                ) : null}
              </section>

              {/* LIVE TABLE-SPONSOR SHOWCASE GRID */}
              <section
                style={{
                  background: '#111827',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  borderRadius: '18px',
                  padding: '20px',
                  marginBottom: '24px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    marginBottom: '14px',
                  }}
                >
                  <div>
                    <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 900 }}>
                      Live Table-Sponsor Floor Showcase
                    </h2>
                    <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '2px' }}>
                      {`${sponsorByTable.size} Sponsored · ${unsponsoredCount} Unsponsored Poker Tables Available For Brand Recognition`}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPledgeType('table_sponsor');
                      setSelectedTableNumber(firstUnsponsoredTable);
                      setSubmittedResult(null);
                    }}
                    style={{
                      minHeight: '42px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#00d4ff',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {`Sponsor Table #${firstUnsponsoredTable}${sponsorPriceSuffix}`}
                  </button>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {Array.from({ length: totalTables }, (_, idx) => idx + 1).map((tNum) => {
                    const sponsorBiz = sponsorByTable.get(tNum);
                    if (sponsorBiz) {
                      return (
                        <div
                          key={tNum}
                          style={{
                            background: 'rgba(56, 189, 248, 0.14)',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            borderRadius: '12px',
                            padding: '12px 14px',
                          }}
                        >
                          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                            OFFICIAL TABLE SPONSOR
                          </div>
                          <div style={{ fontSize: '14px', fontWeight: 900, color: '#ffffff', marginTop: '3px' }}>
                            {`Table #${tNum} Sponsored By ${sponsorBiz}`}
                          </div>
                        </div>
                      );
                    }
                    return (
                      <button
                        key={tNum}
                        type="button"
                        onClick={() => {
                          setPledgeType('table_sponsor');
                          setSelectedTableNumber(tNum);
                          setSubmittedResult(null);
                        }}
                        style={{
                          background: '#070b14',
                          border:
                            pledgeType === 'table_sponsor' && selectedTableNumber === tNum
                              ? '2px solid #00d4ff'
                              : '1px dashed rgba(56, 189, 248, 0.4)',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          textAlign: 'left',
                          cursor: 'pointer',
                          color: '#f8fafc',
                        }}
                      >
                        <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                          AVAILABLE TO SPONSOR
                        </div>
                        <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#cbd5e1', marginTop: '3px' }}>
                          {`Claim Table #${tNum}${sponsorPriceSuffix}`}
                        </div>
                      </button>
                    );
                  })}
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
                {/* LEFT: DUAL TAB REGISTRATION ("PLAYER SEAT RSVP" vs "SPONSOR A POKER TABLE") */}
                <section
                  style={{
                    background: '#111827',
                    border:
                      pledgeType === 'table_sponsor'
                        ? '2px solid rgba(0, 212, 255, 0.5)'
                        : '2px solid rgba(244, 248, 255, 0.5)',
                    borderRadius: '20px',
                    padding: '24px 22px',
                    boxShadow: '0 22px 50px rgba(0, 0, 0, 0.5)',
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '20px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPledgeType('player_rsvp');
                        setSubmittedResult(null);
                      }}
                      style={{
                        minHeight: '48px',
                        borderRadius: '12px',
                        border:
                          pledgeType === 'player_rsvp'
                            ? '2px solid #38bdf8'
                            : '1px solid rgba(255, 255, 255, 0.16)',
                        background: pledgeType === 'player_rsvp' ? 'rgba(56, 189, 248, 0.2)' : '#070b14',
                        color: pledgeType === 'player_rsvp' ? '#5cc8fb' : '#cbd5e1',
                        fontWeight: 900,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      Player Seat RSVP
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPledgeType('table_sponsor');
                        setSubmittedResult(null);
                      }}
                      style={{
                        minHeight: '48px',
                        borderRadius: '12px',
                        border:
                          pledgeType === 'table_sponsor'
                            ? '2px solid #00d4ff'
                            : '1px solid rgba(255, 255, 255, 0.16)',
                        background: pledgeType === 'table_sponsor' ? 'rgba(0, 212, 255, 0.2)' : '#070b14',
                        color: pledgeType === 'table_sponsor' ? '#38bdf8' : '#cbd5e1',
                        fontWeight: 900,
                        fontSize: '14px',
                        cursor: 'pointer',
                      }}
                    >
                      Sponsor A Poker Table
                    </button>
                  </div>

                  {submittedResult ? (
                    <div
                      style={{
                        background: 'rgba(56, 189, 248, 0.14)',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        borderRadius: '16px',
                        padding: '20px',
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                        {submittedResult.pledgeType === 'table_sponsor'
                          ? 'TABLE SPONSORSHIP PLEDGE RECORDED!'
                          : 'PLAYER SEAT RSVP CONFIRMED!'}
                      </div>
                      <h3 style={{ margin: '8px 0 10px', fontSize: '20px', fontWeight: 900 }}>
                        {`Thank You For Supporting ${eventData.organization_name}!`}
                      </h3>
                      <p style={{ margin: '0 0 16px', fontSize: '14px', color: '#cbd5e1', lineHeight: 1.5 }}>
                        Your Registration Is Recorded With The Event Organizer. Download The Calendar Invite Above Or Warm Up Online Below.
                      </p>

                      <Link
                        href={`/auth/signup?table=${encodeURIComponent(eventData.table_code || 'CH-EVENT')}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          borderRadius: '12px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#1d4ed8',
                          color: '#f8fafc',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '14px',
                          padding: '0 16px',
                          textAlign: 'center',
                          marginBottom: '10px',
                        }}
                      >
                        Create Free Player Account
                      </Link>

                      {eventData.online_warmup_enabled &&
                        (isClubArenaHref(warmupHref) ? (
                          <a
                            href={warmupHref}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '48px',
                              borderRadius: '12px',
                              background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                              color: '#070b14',
                              textDecoration: 'none',
                              fontWeight: 900,
                              fontSize: '14.5px',
                              padding: '0 16px',
                              textAlign: 'center',
                            }}
                          >
                            Join Online Donor Warm-Up Practice Suite
                          </a>
                        ) : (
                          <Link
                            href={warmupHref}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '48px',
                              borderRadius: '12px',
                              background: 'linear-gradient(135deg, #00d4ff, #38bdf8)',
                              color: '#070b14',
                              textDecoration: 'none',
                              fontWeight: 900,
                              fontSize: '14.5px',
                              padding: '0 16px',
                              textAlign: 'center',
                            }}
                          >
                            Join Online Donor Warm-Up Practice Suite
                          </Link>
                        ))}
                    </div>
                  ) : (
                    <form onSubmit={handleRegister}>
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

                      <h2 style={{ margin: '0 0 8px', fontSize: '21px', fontWeight: 900 }}>
                        {pledgeType === 'table_sponsor'
                          ? `Sponsor Table #${selectedTableNumber}${sponsorPriceSuffix}`
                          : 'Reserve Your Charity Tournament Player Seat'}
                      </h2>

                      <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                        {pledgeType === 'table_sponsor'
                          ? 'Your Business Name Appears Live In The Floor Showcase Above And On Your Printed Table-Tent QR Card.'
                          : 'Confirm Your Seat RSVP So The Organizer Can Assign Tables, Chips, And Dealers Accurately.'}
                      </p>

                      {submitError && (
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
                          <div>{submitError}</div>
                          {emailSuggestion && (
                            <button
                              type="button"
                              onClick={() => {
                                setEmail(emailSuggestion);
                                setEmailSuggestion('');
                                setSubmitError('');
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

                      <div style={{ display: 'grid', gap: '12px' }}>
                        <div>
                          <label htmlFor="ce-name" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}>
                            Your Full Name
                          </label>
                          <input
                            id="ce-name"
                            type="text"
                            required
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Jordan Taylor"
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

                        {pledgeType === 'table_sponsor' && (
                          <div>
                            <label htmlFor="ce-company" style={{ display: 'block', fontSize: '13px', fontWeight: 800, color: '#38bdf8', marginBottom: '5px' }}>
                              Sponsor Company Or Brand Name
                            </label>
                            <input
                              id="ce-company"
                              type="text"
                              required
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              placeholder="Taylor Capital Advisors"
                              style={{
                                width: '100%',
                                minHeight: '48px',
                                borderRadius: '12px',
                                border: '1px solid rgba(56, 189, 248, 0.45)',
                                background: '#070b14',
                                color: '#ffffff',
                                padding: '0 14px',
                                fontSize: '16px',
                                boxSizing: 'border-box',
                              }}
                            />
                          </div>
                        )}

                        <div>
                          <label htmlFor="ce-email" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}>
                            Email Address
                          </label>
                          <input
                            id="ce-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Donor@Example.com"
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
                          <label htmlFor="ce-phone" style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}>
                            Mobile Number (For Table Assignment Alerts)
                          </label>
                          <input
                            id="ce-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="(555) 678-9012"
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
                            fontSize: '12.5px',
                            color: '#cbd5e1',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={smsOptIn}
                            onChange={(e) => setSmsOptIn(e.target.checked)}
                            style={{ width: '20px', height: '20px', accentColor: '#38bdf8', flexShrink: 0 }}
                          />
                          <span>Send Me SMS Event Reminders And Table Updates (Reply STOP To Opt Out)</span>
                        </label>

                        <button
                          type="submit"
                          disabled={submitting}
                          style={{
                            width: '100%',
                            minHeight: '52px',
                            borderRadius: '14px',
                            border: 'none',
                            background:
                              pledgeType === 'table_sponsor'
                                ? 'linear-gradient(135deg, #00d4ff, #38bdf8)'
                                : 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                            color: '#070b14',
                            fontWeight: 900,
                            fontSize: '16px',
                            cursor: submitting ? 'wait' : 'pointer',
                          }}
                        >
                          {submitting
                            ? 'Recording Registration...'
                            : pledgeType === 'table_sponsor'
                              ? `Pledge Table #${selectedTableNumber} Sponsorship`
                              : 'Confirm My Player Seat RSVP'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                {/* RIGHT: QR CHECK-IN, ONLINE WARMUP SATELLITE, GUEST SPONSOR INTAKE, AND BLIND STRUCTURE */}
                <div style={{ display: 'grid', gap: '18px' }}>
                  {/* PHASE 18: FREE CO-BRANDED CHARITY EVENT PROMO KIT */}
                  <section
                    aria-label="Free Charity Event Promo Kit"
                    data-testid="charity-event-promo-kit"
                    className="ce-no-print"
                    style={{
                      background: '#081526',
                      border: '1.5px solid rgba(56, 189, 248, 0.5)',
                      borderRadius: '18px',
                      padding: '20px',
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
                        <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                          Organizer Marketing &amp; Donor Promotion Suite
                        </div>
                        <h3 style={{ margin: '4px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
                          Free Charity Event Promo Kit
                        </h3>
                      </div>

                      <button
                        type="button"
                        aria-expanded={promoKitOpen}
                        data-testid="charity-promo-kit-toggle"
                        onClick={() => setPromoKitOpen((prev) => !prev)}
                        style={{
                          minHeight: '40px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#0c213b',
                          color: '#38bdf8',
                          fontWeight: 800,
                          fontSize: '12.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {promoKitOpen ? 'Hide Promo Kit' : 'Open Promo Kit'}
                      </button>
                    </div>

                    {promoKitOpen ? (
                      <div style={{ display: 'grid', gap: '8px' }}>
                        <a
                          href={`/api/og/event-flyer?code=${encodeURIComponent(eventData?.table_code || 'CH-EVENT')}&format=story`}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="charity-promo-story-flyer"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            background: '#060d1a',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13.5px',
                          }}
                        >
                          <span>Download 9:16 Story Flyer PNG</span>
                          <span style={{ color: '#38bdf8', fontSize: '12px' }}>1080x1920 PNG</span>
                        </a>

                        <a
                          href={`/api/og/event-flyer?code=${encodeURIComponent(eventData?.table_code || 'CH-EVENT')}&format=poster`}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="charity-promo-qr-poster"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            background: '#060d1a',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13.5px',
                          }}
                        >
                          <span>Printable QR Sign-Up Poster</span>
                          <span style={{ color: '#5cc8fb', fontSize: '12px' }}>High-Res QR</span>
                        </a>

                        <Link
                          href={
                            eventData?.table_code
                              ? `/table-tent/${encodeURIComponent(eventData.table_code)}`
                              : '/tools/home-game-kit'
                          }
                          data-testid="charity-promo-table-tent-link"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            background: '#060d1a',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            color: '#5cc8fb',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13.5px',
                          }}
                        >
                          <span>Printable Table-Tent Sheet</span>
                          <span style={{ color: '#cbd5e1', fontSize: '12px' }}>Single Or 4-Up</span>
                        </Link>

                        <button
                          type="button"
                          data-testid="charity-promo-copy-rsvp-btn"
                          onClick={async () => {
                            try {
                              if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                                await navigator.clipboard.writeText(inviteLinks.publicUrl);
                              }
                              setRsvpLinkCopied(true);
                              if (typeof window !== 'undefined') {
                                window.setTimeout(() => setRsvpLinkCopied(false), 2600);
                              }
                            } catch {
                              /* ignore */
                            }
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: rsvpLinkCopied ? '#38bdf8' : '#1d4ed8',
                            color: rsvpLinkCopied ? '#060d1a' : '#f8fafc',
                            fontWeight: 900,
                            fontSize: '13.5px',
                            cursor: 'pointer',
                          }}
                        >
                          <span>
                            {rsvpLinkCopied
                              ? 'Copied Player RSVP Funnel Link!'
                              : 'Copy Player RSVP Funnel Link'}
                          </span>
                          <span style={{ fontSize: '12px' }}>1-Click Share</span>
                        </button>

                        <a
                          href={`/hub/club-arena/?warmup=1&table=${encodeURIComponent(eventData?.table_code || 'CH-EVENT')}`}
                          data-testid="charity-promo-club-arena-warmup-link"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '46px',
                            padding: '0 16px',
                            borderRadius: '10px',
                            background: '#38bdf8',
                            color: '#060d1a',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '13.5px',
                          }}
                        >
                          Launch Club Arena Online Warmup Table
                        </a>
                      </div>
                    ) : null}
                  </section>

                  {/* YEAR-ROUND ONLINE WARMUP CLUB CARD (#12) */}
                  <section
                    data-testid="charity-year-round-warmup-card"
                    style={{
                      background: '#0c192e',
                      border: '1.5px solid rgba(56, 189, 248, 0.45)',
                      borderRadius: '18px',
                      padding: '20px',
                      display: 'grid',
                      gap: '10px',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                      Year-Round Supporter Poker Community
                    </div>
                    <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
                      Join Official Year-Round Online Warmup Club In Club Arena
                    </h3>
                    <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                      Practice Live Tournament Blinds Against Fellow Donors And AI Horses Before Event Night And Stay Connected All Year.
                    </p>
                    <a
                      href={yearRoundWarmupClubUrl}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '46px',
                        padding: '0 18px',
                        borderRadius: '12px',
                        background: '#38bdf8',
                        color: '#060d1a',
                        textDecoration: 'none',
                        fontWeight: 900,
                        fontSize: '14px',
                      }}
                    >
                      Join Official Year-Round Online Warmup Club In Club Arena
                    </a>
                  </section>

                  {/* GUEST-TO-SPONSOR SELF-INTAKE FORM (#11) */}
                  <section
                    data-testid="charity-guest-sponsor-intake-card"
                    style={{
                      background: '#111827',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      borderRadius: '18px',
                      padding: '20px',
                      display: 'grid',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                        Instant TV Ticker &amp; Table Tent Recognition
                      </div>
                      <h3 style={{ margin: '4px 0 4px', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
                        Sponsor A Table Or Donate A Prize
                      </h3>
                      <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1', lineHeight: 1.45 }}>
                        Submit A Local Business Table Sponsorship Or Raffle Prize-In-Kind For 1-Tap Host Approval Onto The 4K Event TV Ticker.
                      </p>
                    </div>

                    {guestSponsorDone ? (
                      <div
                        role="status"
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          background: 'rgba(56, 189, 248, 0.16)',
                          border: '1px solid #38bdf8',
                          fontSize: '13.5px',
                          fontWeight: 800,
                          color: '#5cc8fb',
                        }}
                      >
                        Sponsor &amp; Prize Pledge Submitted To The Event Director Queue For Live TV Ticker Approval!
                      </div>
                    ) : (
                      <form onSubmit={handleGuestSponsorPledge} style={{ display: 'grid', gap: '10px' }}>
                        <input
                          type="text"
                          required
                          value={guestSponsorBrand}
                          onChange={(e) => setGuestSponsorBrand(e.target.value)}
                          placeholder="Company, Brand, Or Donor Name"
                          aria-label="Company, Brand, Or Donor Name"
                          style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <input
                            type="text"
                            value={guestSponsorName}
                            onChange={(e) => setGuestSponsorName(e.target.value)}
                            placeholder="Contact Person"
                            aria-label="Sponsor Contact Person"
                            style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                          />
                          <input
                            type="number"
                            min="0"
                            value={guestSponsorDollars}
                            onChange={(e) => setGuestSponsorDollars(e.target.value)}
                            placeholder="Value ($)"
                            aria-label="Sponsorship Or Prize Value Dollars"
                            style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                          />
                        </div>
                        <input
                          type="text"
                          value={guestSponsorItem}
                          onChange={(e) => setGuestSponsorItem(e.target.value)}
                          placeholder="Table Sponsorship Or Donated Prize Details"
                          aria-label="Table Sponsorship Or Donated Prize Details"
                          style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                        />
                        <input
                          type="text"
                          required
                          value={guestSponsorContact}
                          onChange={(e) => setGuestSponsorContact(e.target.value)}
                          placeholder="Work Email Or Mobile Phone"
                          aria-label="Sponsor Work Email Or Mobile Phone"
                          style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                        />
                        {guestSponsorErr ? (
                          <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                            {guestSponsorErr}
                          </div>
                        ) : null}
                        <button
                          type="submit"
                          disabled={guestSponsorBusy}
                          style={{
                            minHeight: '46px',
                            borderRadius: '11px',
                            border: 'none',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            fontWeight: 900,
                            fontSize: '13.5px',
                            cursor: guestSponsorBusy ? 'wait' : 'pointer',
                          }}
                        >
                          {guestSponsorBusy ? 'Submitting Sponsor Pledge...' : 'Submit Table Sponsor Or Prize Pledge'}
                        </button>
                      </form>
                    )}
                  </section>
                  {eventData.online_warmup_enabled && (
                    <section
                      style={{
                        background: 'rgba(0, 212, 255, 0.1)',
                        border: '1px solid rgba(0, 212, 255, 0.35)',
                        borderRadius: '18px',
                        padding: '20px',
                      }}
                    >
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                        NO-COST ONLINE DONOR WARM-UP SUITE
                      </div>
                      <h3 style={{ margin: '6px 0 8px', fontSize: '18px', fontWeight: 900 }}>
                        Warm Up Online Before Event Night With Fellow Supporters
                      </h3>
                      <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.5 }}>
                        Brushing Up On Texas Holdem Before Fundraiser Night? Try The 3-Hand EV Quiz And Play-Credit Practice Tables.
                      </p>
                      {isClubArenaHref(warmupHref) ? (
                        <a
                          href={warmupHref}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '46px',
                            padding: '0 18px',
                            borderRadius: '12px',
                            background: '#00d4ff',
                            color: '#070b14',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14px',
                          }}
                        >
                          Open Online Warm-Up Suite
                        </a>
                      ) : (
                        <Link
                          href={warmupHref}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '46px',
                            padding: '0 18px',
                            borderRadius: '12px',
                            background: '#00d4ff',
                            color: '#070b14',
                            textDecoration: 'none',
                            fontWeight: 900,
                            fontSize: '14px',
                          }}
                        >
                          Open Online Warm-Up Suite
                        </Link>
                      )}
                    </section>
                  )}

                  <section
                    style={{
                      background: '#111827',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '18px',
                      padding: '20px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '16px',
                    }}
                  >
                    {qrSvg && (
                      <div
                        style={{ background: '#ffffff', padding: '8px', borderRadius: '12px', lineHeight: 0 }}
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: '180px' }}>
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb' }}>
                        {`TABLE CODE: ${eventData.table_code}`}
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, margin: '4px 0 6px' }}>
                        Event Night Pocket Clock & QR Check-In
                      </div>
                      <div style={{ fontSize: '13px', color: '#cbd5e1', marginBottom: '12px', lineHeight: 1.45 }}>
                        Scan On Event Night For Live Synchronized Pocket Blind Levels And Seat Updates.
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        <Link
                          href={`/table-tent/${encodeURIComponent(eventData.table_code)}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '46px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: 'rgba(56, 189, 248, 0.12)',
                            color: '#5cc8fb',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13.5px',
                          }}
                        >
                          Printable Table-Tent Poster
                        </Link>

                        <Link
                          href={`/auth/signup?table=${encodeURIComponent(eventData.table_code)}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '46px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            background: '#1d4ed8',
                            color: '#f8fafc',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: '13.5px',
                          }}
                        >
                          Claim Donor Player Stats
                        </Link>
                      </div>
                    </div>
                  </section>

                  {blindLevels.length > 0 && (
                    <section
                      style={{
                        background: '#111827',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '18px',
                        padding: '20px',
                      }}
                    >
                      <h3 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800 }}>
                        Official Fundraiser Blind Schedule
                      </h3>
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
                            <tr
                              style={{
                                borderBottom: '1px solid rgba(255,255,255,0.1)',
                                color: '#94a3b8',
                                textAlign: 'left',
                              }}
                            >
                              <th style={{ padding: '8px 12px' }}>Lvl</th>
                              <th style={{ padding: '8px 12px' }}>SB / BB</th>
                              <th style={{ padding: '8px 12px' }}>Ante</th>
                              <th style={{ padding: '8px 12px' }}>Min</th>
                            </tr>
                          </thead>
                          <tbody>
                            {blindLevels.map((lvl) => (
                              <tr key={lvl.level} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                <td style={{ padding: '7px 12px', fontWeight: 800, color: '#5cc8fb' }}>{lvl.level}</td>
                                <td style={{ padding: '7px 12px', fontWeight: 700 }}>
                                  {`${Number(lvl.smallBlind || 0).toLocaleString()} / ${Number(lvl.bigBlind || 0).toLocaleString()}`}
                                </td>
                                <td style={{ padding: '7px 12px', color: '#cbd5e1' }}>
                                  {lvl.ante ? Number(lvl.ante).toLocaleString() : '-'}
                                </td>
                                <td style={{ padding: '7px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </>
          )}

          <footer
            style={{
              marginTop: '36px',
              paddingTop: '18px',
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              textAlign: 'center',
            }}
          >
            <a
              href={poweredByHref}
              style={{
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13.5px',
                textDecoration: 'none',
              }}
            >
              Powered By Smarter.Poker - Run Your Own No-Cost Charity Poker Night
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
