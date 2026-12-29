import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { isClubArenaHref } from '../../src/lib/clubArenaNav.mjs';
import { createClient } from '../../src/lib/supabaseServerClient';
import {
  buildCharityEventJsonLd,
  buildGroupChatInviteLinks,
  buildPoweredByOrganizerUrl,
  normalizeGrowthLang,
} from '../../src/lib/growth/pokerLeadEngine.mjs';
import { renderQrSvgString } from '../../src/lib/growth/qrSvg.mjs';

const SLUG_RE = /^[a-z0-9-]{3,80}$/;

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

export async function getServerSideProps({ params }) {
  const rawSlug = String(params?.slug || '').trim().toLowerCase();
  if (!SLUG_RE.test(rawSlug)) {
    return { notFound: true };
  }

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  if (supabaseUrl && hasServerKey) {
    try {
      const adm = createClient(supabaseUrl);
      const { data: ev, error: evErr } = await adm
        .from('growth_charity_events')
        .select(
          'slug, table_code, organization_name, event_title, city, state, event_date, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, online_warmup_enabled, prize_mode, sponsor_slots, blind_structure, rsvp_player_count, sponsor_pledge_count, is_public'
        )
        .eq('slug', rawSlug)
        .eq('is_public', true)
        .maybeSingle();

      if (!evErr && !ev) {
        return { notFound: true };
      }
      if (!evErr && ev) {
        return {
          props: {
            initialEvent: ev,
            initialSlug: rawSlug,
          },
        };
      }
    } catch {
      /* graceful fallback when server env is unavailable */
    }
  }

  return {
    props: {
      initialEvent: null,
      initialSlug: rawSlug,
    },
  };
}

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

  const qrSvg = useMemo(() => {
    const code = eventData?.table_code;
    if (!code) return '';
    try {
      return renderQrSvgString(`https://smarter.poker/table-scan/${encodeURIComponent(code)}`, {
        margin: 3,
        pixelSize: 168,
        darkColor: '#070b14',
        lightColor: '#ffffff',
      });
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
  const ogGoalParam = Number(eventData?.target_raise_dollars || 5000);
  const ogImageUrl = `https://smarter.poker/api/og/charity-event?slug=${encodeURIComponent(activeSlug)}&title=${encodeURIComponent(ogTitleParam)}&org=${encodeURIComponent(ogOrgParam)}&goal=${encodeURIComponent(String(ogGoalParam))}`;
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

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta
          name="description"
          content={metaDescription}
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:image" content={ogImageUrl} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content={ogImageUrl} />
        {eventJsonLd && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
          />
        )}
      </Head>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top left, rgba(16, 185, 129, 0.14), transparent 44%), radial-gradient(circle at top right, rgba(0, 212, 255, 0.12), transparent 42%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 16px 64px',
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
                color: '#34d399',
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
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#34d399' }}>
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
                  background: 'linear-gradient(135deg, #10b981, #34d399)',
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
                      background: 'rgba(16, 185, 129, 0.15)',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      color: '#34d399',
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
                </div>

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
                      background: 'linear-gradient(135deg, #10b981, #34d399)',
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
                      border: '1px solid rgba(16, 185, 129, 0.45)',
                      background: 'rgba(16, 185, 129, 0.12)',
                      color: '#34d399',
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
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#070b14',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {discordCopied ? 'Discord Card Copied!' : 'Copy Discord Card'}
                  </button>
                </div>
              </section>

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
                    background: 'rgba(16, 185, 129, 0.12)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: '16px',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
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
                    {`$${Number(eventData.suggested_buyin_dollars || 100).toLocaleString()}`}
                  </div>
                </div>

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
                    {`$${Number(eventData.table_sponsor_dollars || 250).toLocaleString()}`}
                  </div>
                </div>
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
                    {`Sponsor Table #${firstUnsponsoredTable} ($${Number(eventData.table_sponsor_dollars || 250).toLocaleString()})`}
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
                            background: 'rgba(16, 185, 129, 0.14)',
                            border: '1px solid rgba(16, 185, 129, 0.45)',
                            borderRadius: '12px',
                            padding: '12px 14px',
                          }}
                        >
                          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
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
                          {`Claim Table #${tNum} ($${Number(eventData.table_sponsor_dollars || 250).toLocaleString()})`}
                        </div>
                      </button>
                    );
                  })}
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
                {/* LEFT: DUAL TAB REGISTRATION ("PLAYER SEAT RSVP" vs "SPONSOR A POKER TABLE") */}
                <section
                  style={{
                    background: '#111827',
                    border:
                      pledgeType === 'table_sponsor'
                        ? '2px solid rgba(0, 212, 255, 0.5)'
                        : '2px solid rgba(16, 185, 129, 0.5)',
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
                            ? '2px solid #10b981'
                            : '1px solid rgba(255, 255, 255, 0.16)',
                        background: pledgeType === 'player_rsvp' ? 'rgba(16, 185, 129, 0.2)' : '#070b14',
                        color: pledgeType === 'player_rsvp' ? '#34d399' : '#cbd5e1',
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
                        background: 'rgba(16, 185, 129, 0.14)',
                        border: '1px solid rgba(16, 185, 129, 0.45)',
                        borderRadius: '16px',
                        padding: '20px',
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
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
                          ? `Sponsor Table #${selectedTableNumber} ($${Number(eventData.table_sponsor_dollars || 250).toLocaleString()})`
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
                                border: '1px solid #34d399',
                                background: 'rgba(16, 185, 129, 0.2)',
                                color: '#34d399',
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
                            style={{ width: '20px', height: '20px', accentColor: '#10b981', flexShrink: 0 }}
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
                                : 'linear-gradient(135deg, #10b981, #34d399)',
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

                {/* RIGHT: QR CHECK-IN, ONLINE WARMUP SATELLITE, AND BLIND STRUCTURE */}
                <div style={{ display: 'grid', gap: '18px' }}>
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
                      <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399' }}>
                        {`TABLE CODE: ${eventData.table_code}`}
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, margin: '4px 0 6px' }}>
                        Event Night Pocket Clock & QR Check-In
                      </div>
                      <div style={{ fontSize: '13px', color: '#cbd5e1', marginBottom: '12px', lineHeight: 1.45 }}>
                        Scan On Event Night For Live Synchronized Pocket Blind Levels And Seat Updates.
                      </div>
                      <Link
                        href={`/table-tent/${encodeURIComponent(eventData.table_code)}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid rgba(16, 185, 129, 0.45)',
                          background: 'rgba(16, 185, 129, 0.12)',
                          color: '#34d399',
                          textDecoration: 'none',
                          fontWeight: 800,
                          fontSize: '13.5px',
                        }}
                      >
                        Printable Table-Tent Poster
                      </Link>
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
                                <td style={{ padding: '7px 12px', fontWeight: 800, color: '#34d399' }}>{lvl.level}</td>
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
              Powered By Smarter.Poker - Run Your Own Free Charity Poker Night
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
