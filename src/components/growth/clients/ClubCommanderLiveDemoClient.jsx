import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  DEMO_FORM_ID, callbackSavedText, setupCallSavedText, setupCallSlots,
} from '../../../lib/growth/commanderDemoRequest.mjs';
import { estimateMetroActivePlayerDemand } from '../../../lib/growth/structureSheetImporter.mjs';
import styles from '../../commander/CommanderDemo.module.css';

const PREVIEW_CHROME_COPY = Object.freeze({
  en: {
    pill: 'Preview With Sample Players And Times',
    demandBadge: 'Estimated Local Poker Reach Within 25 Miles',
    sandboxCta: 'Launch Full Interactive Sandbox (Club JAQK)',
    bookCallCta: 'Book 10-Min Setup Call',
    talkSpecialistCta: 'Talk To Setup Specialist Now',
    whaleEyebrow: 'Personalized Floor Walkthrough Preview',
    whaleTitle: 'Interactive 4-Screen Live Floor Walkthrough',
    whaleCta: 'Open Full Interactive Floor Walkthrough',
  },
  es: {
    pill: 'Vista Previa Con Jugadores Y Tiempos De Ejemplo',
    demandBadge: 'Alcance Local Estimado De Poker En 25 Millas',
    sandboxCta: 'Abrir Sala Interactiva Completa (Club JAQK)',
    bookCallCta: 'Agendar Llamada De Configuracion (10 Min)',
    talkSpecialistCta: 'Hablar Con Especialista De Sala Ahora',
    whaleEyebrow: 'Recorrido Personalizado De Operacion En Vivo',
    whaleTitle: 'Recorrido Interactivo De 4 Pantallas Para Tu Sala',
    whaleCta: 'Abrir Recorrido Interactivo De Sala',
  },
  pt: {
    pill: 'Previa Com Jogadores E Horarios De Exemplo',
    demandBadge: 'Alcance Local Estimado De Poker Em 25 Milhas',
    sandboxCta: 'Abrir Sala Interativa Completa (Club JAQK)',
    bookCallCta: 'Agendar Chamada De Configuracao (10 Min)',
    talkSpecialistCta: 'Falar Com Especialista De Sala Agora',
    whaleEyebrow: 'Demonstracao Personalizada De Operacao Ao Vivo',
    whaleTitle: 'Tour Interativo De 4 Telas Para Sua Sala',
    whaleCta: 'Abrir Tour Interativo Da Sala',
  },
});

const WHALE_WALKTHROUGH_REELS = Object.freeze([
  {
    id: 'waitlist',
    step: '01',
    title: 'Lobby 4K Waitlist & 2-Way SMS Hold',
    detail: 'Players Join Remotely Or At The Kiosk And Reply 1 Via SMS To Hold Their Called Seat.',
  },
  {
    id: 'clock',
    step: '02',
    title: 'Synchronized 4K Smart TV Blind Clocks',
    detail: 'Run Multi-Flight Tournaments, Color-Up Breaks, And Balanced Seat Moves On Any Room TV.',
  },
  {
    id: 'tablet',
    step: '03',
    title: 'Dealer Box & Time-Collection Tablets',
    detail: 'Track Active Seats, Member Time Balances, And Floor Assistance Requests At Every Table.',
  },
  {
    id: 'cage',
    step: '04',
    title: 'Cashier Cage & Shift Drop Audit',
    detail: 'Reconcile Buy-Ins, Payouts, And Shift Drawer Counts Under One Flat Monthly Plan ($1 First Month).',
  },
]);

export function resolveLocalizedPreviewCopy(langCode, preview) {
  const norm = langCode === 'es' ? 'es' : langCode === 'pt' ? 'pt' : 'en';
  const dict = PREVIEW_CHROME_COPY[norm];
  const room = preview?.name || 'Your Poker Room';
  const locStr =
    preview?.city || preview?.state
      ? ` (${[preview.city, preview.state].filter(Boolean).join(', ')})`
      : '';
  const demand =
    preview?.localDemand ||
    estimateMetroActivePlayerDemand({
      city: preview?.city || '',
      state: preview?.state || '',
      tableCount: preview?.pokerTables || 12,
    });

  if (norm === 'es') {
    return {
      lang: 'es',
      pill: dict.pill,
      heading: `Espejo De Sala En Vivo Para ${room}${locStr}`,
      subline: `Explora Como ${room} ${
        preview?.tablesKnown ? `Operaria ${preview.pokerTables} Mesas` : 'Operaria'
      } Con Lista De Espera SMS Bidireccional, Relojes De Torneo 4K Para Smart TV Y Tarifa Plana Sin Costo Por Mesa ($1 Primer Mes, Luego Club $299/Mes O Caridad $199/Mes).`,
      demandBadge: dict.demandBadge,
      demandText: `${demand.activePlayers25Mi.toLocaleString()} Jugadores Activos Y ${demand.monthlyRoomSearches25Mi.toLocaleString()} Busquedas Mensuales De Salas Dentro De 25 Millas De ${demand.cityLabel}.`,
      primaryCta: `Configurar ${room} Ahora`,
      sandboxCta: dict.sandboxCta,
      bookCallCta: dict.bookCallCta,
      talkSpecialistCta: dict.talkSpecialistCta,
      whaleEyebrow: dict.whaleEyebrow,
      whaleTitle: `${dict.whaleTitle}: ${room}`,
      whaleCta: dict.whaleCta,
    };
  }

  if (norm === 'pt') {
    return {
      lang: 'pt',
      pill: dict.pill,
      heading: `Espelho Ao Vivo Da Sala Para ${room}${locStr}`,
      subline: `Veja Como ${room} ${
        preview?.tablesKnown ? `Operaria ${preview.pokerTables} Mesas` : 'Operaria'
      } Com Lista De Espera SMS Bidirecional, Relogios De Torneio 4K Em Smart TV E Mensalidade Fixa Sem Taxa Por Mesa ($1 No Primeiro Mes, Depois Club $299/Mes Ou Caridade $199/Mes).`,
      demandBadge: dict.demandBadge,
      demandText: `${demand.activePlayers25Mi.toLocaleString()} Jogadores Ativos E ${demand.monthlyRoomSearches25Mi.toLocaleString()} Buscas Mensais De Salas Em Um Raio De 25 Milhas De ${demand.cityLabel}.`,
      primaryCta: `Configurar ${room} Agora`,
      sandboxCta: dict.sandboxCta,
      bookCallCta: dict.bookCallCta,
      talkSpecialistCta: dict.talkSpecialistCta,
      whaleEyebrow: dict.whaleEyebrow,
      whaleTitle: `${dict.whaleTitle}: ${room}`,
      whaleCta: dict.whaleCta,
    };
  }

  return {
    lang: 'en',
    pill: dict.pill,
    heading: `Live Floor Mirror For ${room}${locStr}`,
    subline: `Preview How ${room} ${
      preview?.tablesKnown ? `Would Run ${preview.pokerTables} Tables` : 'Would Run'
    } With 2-Way SMS Waitlist Paging, Overhead 4K Smart TV Tournament Clocks, And Zero Per-Table Licensing Fees ($1 First Month, Then Club $299/Mo Or Charity $199/Mo).`,
    demandBadge: dict.demandBadge,
    demandText: demand.demandHeadline,
    primaryCta: null,
    sandboxCta: dict.sandboxCta,
    bookCallCta: dict.bookCallCta,
    talkSpecialistCta: dict.talkSpecialistCta,
    whaleEyebrow: dict.whaleEyebrow,
    whaleTitle: `${dict.whaleTitle}: ${room}`,
    whaleCta: dict.whaleCta,
  };
}

const LIVE_DEMO_SURFACES = [
  {
    key: 'dashboard',
    badge: 'Full Operator Console',
    title: 'Main Floor & Brush Command Center',
    desc: 'Open The Full 22-Table Floor Overview, Active Games, And Staff Navigation.',
    href: 'https://smarter.poker/commander/demo',
    cta: 'Launch Full Dashboard',
  },
  {
    key: 'tables',
    badge: '22 Live Tables',
    title: 'Interactive Floor Map & Table Seating',
    desc: 'Inspect Active 1/3 NLH, 2/5 NLH, And PLO Tables With Live Seat Occupancy.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/tables',
    cta: 'Open Live Floor Tables',
  },
  {
    key: 'tournaments',
    badge: 'Ticking Blind Clock',
    title: 'Tournament Director & Payout Engine',
    desc: 'Control Live Blind Levels, Entrants, Rebuys, Add-Ons, And Balanced Table Moves.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/tournaments',
    cta: 'Open Live Tournaments',
  },
  {
    key: 'waitlist_tv',
    badge: '4K Smart TV Display',
    title: 'Lobby Waitlist & Paging TV Board',
    desc: 'Preview The High-Contrast 16:9 Lobby Waitlist Screen For Overhead Room TVs.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/displays/waitlist',
    cta: 'Open Waitlist TV Board',
  },
  {
    key: 'table_tablets',
    badge: 'Dealer Box Tablet',
    title: 'Table-Side Dealer & Time-Collection Tablet',
    desc: 'Test Seat Check-Ins, Time-Rake Timers, And Floor Call Buttons At The Felt.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/table-tablets',
    cta: 'Open Dealer Table Tablet',
  },
  {
    key: 'cashier',
    badge: 'Cage & Chip Vault',
    title: 'Cashier Cage, Buy-Ins & Drop Reconciliation',
    desc: 'Walk Through Player Buy-In Receipts, Chip Inventory, And Shift Audits.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/cashier',
    cta: 'Open Cashier Cage',
  },
  {
    key: 'kiosk',
    badge: 'Lobby Walk-In Kiosk',
    title: 'Self-Service Player Check-In Kiosk',
    desc: 'Experience How Walk-In Guests Join Cash Lists And Print Tournament Seat Tickets.',
    href: 'https://smarter.poker/commander/demo?surface=/commander/kiosk',
    cta: 'Open Walk-In Kiosk',
  },
];

const SAMPLE_CREDENTIALS = [
  { key: 'email', label: 'Sample Operator Email', value: 'demo@clubjaqk.com' },
  { key: 'password', label: 'Sample Operator Password', value: 'ClubJAQK247!' },
  { key: 'pin', label: 'Floor Manager PIN', value: '1234' },
];

export function appendOutreachToDemoHref(rawHref, rawToken) {
  const href = String(rawHref || '').trim();
  const tok = String(rawToken || '').trim();
  if (!href || !/^ao_[0-9a-f]{16,64}$/i.test(tok)) return href;
  try {
    const isRelative = href.startsWith('/') && !href.startsWith('//');
    const parsed = isRelative ? new URL(href, 'https://smarter.poker') : new URL(href);
    if (!parsed.searchParams.get('outreach')) {
      parsed.searchParams.set('outreach', tok);
    }
    return isRelative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.href;
  } catch {
    return href;
  }
}

export default function ClubCommanderLiveDemoClient({
  initialTelemetry = null,
  previewVenue = null,
  initialLang = 'en',
  initialOutreachToken = '',
  children = null,
}) {
  const [copiedKey, setCopiedKey] = useState('');
  const [roomName, setRoomName] = useState(previewVenue?.name || '');
  const [honeypot, setHoneypot] = useState('');
  const [outreachToken, setOutreachToken] = useState(
    initialOutreachToken || previewVenue?.outreachToken || ''
  );
  const [previewLang, setPreviewLang] = useState(
    previewVenue?.lang === 'es' || initialLang === 'es'
      ? 'es'
      : previewVenue?.lang === 'pt' || initialLang === 'pt'
        ? 'pt'
        : 'en'
  );
  const [activeWhaleStep, setActiveWhaleStep] = useState(0);

  // Instant Whisper Callback & 10-Min Setup Call Drawers
  const [whisperOpen, setWhisperOpen] = useState(false);
  const [whisperPhone, setWhisperPhone] = useState('');
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperError, setWhisperError] = useState('');
  const [whisperDone, setWhisperDone] = useState(null);

  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSlot, setBookingSlot] = useState('Tomorrow 10:00 AM CT');
  const [bookingContact, setBookingContact] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingDone, setBookingDone] = useState(null);

  useEffect(() => {
    // The server reads the outreach cookie itself; only the address is read here.
    const sp = new URLSearchParams(window.location.search || '');
    const qOutreach = (sp.get('outreach') || '').trim();
    if (/^ao_[0-9a-f]{16,64}$/i.test(qOutreach)) {
      setOutreachToken((prev) => prev || qOutreach);
    }
    const qLang = (sp.get('lang') || '').trim().toLowerCase();
    if (qLang === 'es' || qLang === 'pt' || qLang === 'en') {
      setPreviewLang(qLang);
    }
  }, []);

  const activePreview = previewVenue;
  const localizedPreview = useMemo(
    () => (activePreview ? resolveLocalizedPreviewCopy(previewLang, activePreview) : null),
    [previewLang, activePreview]
  );
  const activePreviewDemand = useMemo(
    () =>
      activePreview?.localDemand ||
      estimateMetroActivePlayerDemand({
        city: activePreview?.city || '',
        state: activePreview?.state || '',
        tableCount: activePreview?.pokerTables || 12,
      }),
    [activePreview]
  );
  // The preview's two call buttons open a form further down the page: bring it into view.
  const callBar = useRef(null);
  const showCallBar = () => callBar.current?.scrollIntoView({ block: 'center' });
  // The room they named, or nothing. A placeholder is never sent as a room name.
  const roomToSend = roomName.trim() || undefined;

  const setUpRoomHref = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('tier', 'club');
    if (roomToSend) sp.set('org', roomToSend);
    const c = activePreview?.city || '';
    const s = activePreview?.state || '';
    if (c) sp.set('city', c);
    if (/^[A-Z]{2}$/.test(s)) sp.set('state', s);
    if (activePreview?.tablesKnown) sp.set('tables', String(activePreview.pokerTables));
    if (activePreview?.venueId) {
      sp.set('venue_id', String(activePreview.venueId));
      sp.set('venueId', String(activePreview.venueId));
    }
    const tok = outreachToken || activePreview?.outreachToken || '';
    if (tok) sp.set('outreach', tok);
    return `/commander/register?${sp.toString()}`;
  }, [roomToSend, activePreview, outreachToken]);

  const interactiveSandboxHref = useMemo(() => {
    const sp = new URLSearchParams();
    if (roomToSend) sp.set('org', roomToSend);
    const c = activePreview?.city || '';
    const s = activePreview?.state || '';
    if (c) sp.set('city', c);
    if (/^[A-Z]{2}$/.test(s)) sp.set('state', s);
    if (activePreview?.tablesKnown) sp.set('tables', String(activePreview.pokerTables));
    if (activePreview?.venueId) sp.set('venueId', String(activePreview.venueId));
    const tok = outreachToken || activePreview?.outreachToken || '';
    if (tok) sp.set('outreach', tok);
    const qs = sp.toString();
    return qs ? `https://smarter.poker/commander/demo?${qs}` : 'https://smarter.poker/commander/demo';
  }, [roomToSend, activePreview, outreachToken]);

  const handleRequestWhisperCallback = async (e) => {
    e.preventDefault();
    const rawPhone = whisperPhone.trim();
    if (!rawPhone) {
      setWhisperError('Enter A 10-Digit US Or Mobile Number For Instant Setup Callback.');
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
          organizationName: roomToSend,
          source: '/club-commander/demo',
          city: activePreview?.city || undefined,
          state: activePreview?.state || undefined,
          tables: activePreview?.tablesKnown ? activePreview.pokerTables : undefined,
          outreachToken: outreachToken || activePreview?.outreachToken || undefined,
          honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setWhisperError(body?.error || 'Unable To Queue Callback Right Now. Check Phone Number.');
        return;
      }
      setWhisperDone({
        bridgeInitiated: Boolean(body.bridgeInitiated),
        phone: rawPhone,
      });
    } catch {
      setWhisperError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setWhisperBusy(false);
    }
  };

  const handleBookSetupCall = async (e) => {
    e.preventDefault();
    const rawContact = bookingContact.trim();
    if (!rawContact) {
      setBookingError('Enter Your Work Email Or Mobile Phone To Confirm Your 10-Min Setup Call.');
      return;
    }
    const isEmail = rawContact.includes('@');
    setBookingBusy(true);
    setBookingError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'book_setup_call',
          organizationName: roomToSend,
          source: '/club-commander/demo',
          email: isEmail ? rawContact : undefined,
          phone: !isEmail ? rawContact : undefined,
          preferredSlot: bookingSlot,
          city: activePreview?.city || undefined,
          state: activePreview?.state || undefined,
          tables: activePreview?.tablesKnown ? activePreview.pokerTables : undefined,
          outreachToken: outreachToken || activePreview?.outreachToken || undefined,
          honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setBookingError(body?.error || 'Unable To Book Setup Slot. Please Check Contact.');
        return;
      }
      setBookingDone({ preferredSlot: body.preferredSlot || bookingSlot, receiptSent: body.confirmationEmailSent === true });
    } catch {
      setBookingError('We Could Not Confirm Your Request Was Saved. Please Send It Again. Sending Twice Is Fine.');
    } finally {
      setBookingBusy(false);
    }
  };

  // Only what was read from the sample room this time. Nothing stands in for a failed read.
  const telemetry = initialTelemetry;

  const handleCopyValue = async (key, text) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedKey(key);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? '' : prev));
        }, 2400);
      }
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  return (
    <div style={{ display: 'grid', gap: '24px', marginBottom: '28px' }}>
      {/* PERSONALIZED ZERO-LOGIN LIVE FLOOR MIRROR (/preview/:slug) */}
      {activePreview ? (
        <section
          aria-label={`Live Floor Mirror For ${activePreview.name}`}
          data-testid="personalized-live-floor-mirror"
          style={{
            background: '#071426',
            border: '2px solid #38bdf8',
            borderRadius: '16px',
            padding: '24px',
            display: 'grid',
            gap: '18px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '5px 12px',
                    borderRadius: '999px',
                    background: 'rgba(56, 189, 248, 0.18)',
                    border: '1px solid #38bdf8',
                    color: '#5cc8fb',
                    fontSize: '12px',
                    fontWeight: 900,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  {localizedPreview ? localizedPreview.pill : 'Preview With Sample Players And Times'}
                </div>

                <div
                  role="group"
                  aria-label="Preview Language Selector"
                  data-testid="preview-lang-switcher"
                  style={{
                    display: 'inline-flex',
                    borderRadius: '999px',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: '#050d1a',
                    padding: '2px',
                    gap: '2px',
                  }}
                >
                  {[
                    { code: 'en', label: 'EN' },
                    { code: 'es', label: 'ES' },
                    { code: 'pt', label: 'PT' },
                  ].map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      data-testid={`preview-lang-btn-${opt.code}`}
                      aria-pressed={previewLang === opt.code}
                      onClick={() => setPreviewLang(opt.code)}
                      style={{
                        minHeight: '28px',
                        padding: '0 10px',
                        borderRadius: '999px',
                        border: 'none',
                        background: previewLang === opt.code ? '#38bdf8' : 'transparent',
                        color: previewLang === opt.code ? '#04101d' : '#cbd5e1',
                        fontSize: '11.5px',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <h2 style={{ margin: '0 0 8px', fontSize: 'clamp(23px, 3.6vw, 32px)', fontWeight: 900, color: '#f8fafc' }}>
                {previewLang === 'en'
                  ? `Live Floor Mirror For ${activePreview.name}${
                      activePreview.city || activePreview.state
                        ? ` (${[activePreview.city, activePreview.state].filter(Boolean).join(', ')})`
                        : ''
                    }`
                  : localizedPreview.heading}
              </h2>
              <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.55, color: '#cbd5e1', maxWidth: '860px' }}>
                {localizedPreview.subline}
              </p>
            </div>

            <div
              data-testid="preview-example-cost"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: '12px',
                padding: '12px 16px',
                flex: '1 1 260px',
                maxWidth: '420px',
              }}
            >
              <div style={{ fontSize: '15px', fontWeight: 900, color: '#f8fafc' }}>Example, Not Your Bill</div>
              <div style={{ fontSize: '14px', lineHeight: 1.5, color: '#cbd5e1', marginTop: '4px' }}>
                {`If You Now Pay $${activePreview.exampleBill.perTable} A Table Plus $${activePreview.exampleBill.base} A Month, ${activePreview.pokerTables} Tables Cost $${activePreview.exampleBill.monthly.toLocaleString()} A Month. The Club Plan Is $${activePreview.exampleBill.clubPlanMonthly}. That Would Be $${activePreview.annualSoftwareSavings.toLocaleString()} Less A Year.`}
              </div>
              <Link href="/club-commander/poker-room-roi-calculator" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: '#7dd3fc', fontWeight: 800, fontSize: '14px' }}>
                Use Your Own Numbers
              </Link>
            </div>
          </div>

          {/* HYPER-LOCAL 25-MILE ACTIVE PLAYER DEMAND CALLOUT */}
          <div
            data-testid="preview-hyperlocal-demand-callout"
            style={{
              background: '#050d1a',
              border: '1px solid rgba(56, 189, 248, 0.42)',
              borderRadius: '12px',
              padding: '12px 16px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                {localizedPreview.demandBadge}
              </div>
              <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc', marginTop: '3px' }}>
                {localizedPreview.demandText}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.16)', border: '1px solid #38bdf8', color: '#5cc8fb', fontSize: '12px', fontWeight: 900 }}>
                {`${activePreviewDemand.activePlayers25Mi.toLocaleString()} Local Players (25 Mi)`}
              </span>
              <span style={{ padding: '5px 10px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.14)', border: '1px solid #38bdf8', color: '#7dd3fc', fontSize: '12px', fontWeight: 900 }}>
                {`${activePreviewDemand.monthlyRoomSearches25Mi.toLocaleString()} Monthly Searches`}
              </span>
            </div>
          </div>

          {/* WHALE VIDEO / INTERACTIVE 4-SCREEN WALKTHROUGH PREVIEW CARD */}
          <div
            data-testid="whale-video-preview-card"
            style={{
              background: 'linear-gradient(135deg, #050d1a 0%, #0a1b31 100%)',
              border: '1px solid rgba(56, 189, 248, 0.42)',
              borderRadius: '14px',
              padding: '16px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  {localizedPreview.whaleEyebrow}
                </div>
                <div style={{ fontSize: '16px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                  {localizedPreview.whaleTitle}
                </div>
              </div>
              <a
                href={interactiveSandboxHref}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '38px',
                  padding: '0 14px',
                  borderRadius: '9px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid #38bdf8',
                  color: '#38bdf8',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                {localizedPreview.whaleCta}
              </a>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
              {WHALE_WALKTHROUGH_REELS.map((reel, idx) => {
                const selected = activeWhaleStep === idx;
                return (
                  <button
                    key={reel.id}
                    type="button"
                    onClick={() => setActiveWhaleStep(idx)}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: selected ? '1.5px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.24)',
                      background: selected ? 'rgba(56, 189, 248, 0.14)' : '#071324',
                      color: '#f8fafc',
                      cursor: 'pointer',
                      display: 'grid',
                      gap: '4px',
                    }}
                  >
                    <span style={{ fontSize: '11px', fontWeight: 900, color: selected ? '#f4f8ff' : '#38bdf8' }}>
                      {`SCREEN ${reel.step}`}
                    </span>
                    <strong style={{ fontSize: '13px', color: '#f8fafc' }}>{reel.title}</strong>
                    <span style={{ fontSize: '12px', color: '#cbd5e1', lineHeight: 1.4 }}>{reel.detail}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SIMULATED BRANDED WAITLIST BOARD + LOBBY TV CLOCK */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              gap: '16px',
            }}
          >
            <div
              data-testid="preview-simulated-waitlist-board"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '12px',
                padding: '16px',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '15px', color: '#f8fafc' }}>
                  {`${activePreview.name} Live Lobby Waitlist TV`}
                </strong>
                <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8' }}>
                  2-Way SMS Seat Hold Active
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {activePreview.games.map((gm) => (
                  <span
                    key={gm}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '8px',
                      background: '#0c213b',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {gm}
                  </span>
                ))}
              </div>
              <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
                {[
                  { player: 'J. Morales', game: '1/2 NLH', status: 'SMS Seat Held (08:42)' },
                  { player: 'C. Henderson', game: '2/5 NLH', status: 'Checked In Via QR' },
                  { player: 'R. Nguyen', game: '1/2/5 PLO', status: 'Next Seat Open' },
                ].map((entry) => (
                  <div
                    key={entry.player}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      background: '#081526',
                      border: '1px solid rgba(148, 184, 224, 0.2)',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontWeight: 800, color: '#f8fafc' }}>
                      {`${entry.player} · ${entry.game}`}
                    </span>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: '#5cc8fb' }}>
                      {entry.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div
              data-testid="preview-simulated-lobby-clock"
              style={{
                background: '#050d1a',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '12px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                textAlign: 'center',
                gap: '8px',
              }}
            >
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                {`${activePreview.name} · 4K Smart TV Tournament Clock`}
              </div>
              <div style={{ fontSize: '38px', fontWeight: 900, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                18:45
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#f8fafc' }}>
                Level 4 · Blinds 300 / 600 (600 BB Ante)
              </div>
              <div style={{ fontSize: '12.5px', color: '#94a3b8' }}>
                {`${activePreview.tablesKnown ? `${activePreview.pokerTables} Floor Tables · ` : ''}Runs In A Browser On Your Own TV`}
              </div>
            </div>
          </div>

          {/* 4 HIGH-CONVERTING 1-CLICK CTAS */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <a
              href={setUpRoomHref}
              data-testid="preview-activate-trial-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                padding: '0 20px',
                borderRadius: '11px',
                background: '#38bdf8',
                color: '#04101d',
                fontWeight: 900,
                fontSize: '14.5px',
                textDecoration: 'none',
              }}
            >
              {previewLang === 'en'
                ? `Set Up ${activePreview.name} Now`
                : localizedPreview.primaryCta}
            </a>

            <a
              href={interactiveSandboxHref}
              data-testid="preview-launch-jaqk-sandbox-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '48px',
                padding: '0 18px',
                borderRadius: '11px',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '14px',
                textDecoration: 'none',
              }}
            >
              {previewLang === 'en'
                ? 'Launch Full Interactive Sandbox (Club JAQK)'
                : localizedPreview.sandboxCta}
            </a>

            <button
              type="button"
              data-testid="preview-book-setup-call-btn"
              onClick={() => {
                setBookingOpen(true);
                setWhisperOpen(false);
                showCallBar();
              }}
              style={{
                minHeight: '48px',
                padding: '0 18px',
                borderRadius: '11px',
                border: '1px solid #38bdf8',
                background: '#0c213b',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              {previewLang === 'en' ? 'Book 10-Min Setup Call' : localizedPreview.bookCallCta}
            </button>

            <button
              type="button"
              data-testid="preview-talk-specialist-btn"
              onClick={() => {
                setWhisperOpen(true);
                setBookingOpen(false);
                showCallBar();
              }}
              style={{
                minHeight: '48px',
                padding: '0 18px',
                borderRadius: '11px',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                background: '#050d1a',
                color: '#5cc8fb',
                fontWeight: 800,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              {previewLang === 'en'
                ? 'Talk To Setup Specialist Now'
                : localizedPreview.talkSpecialistCta}
            </button>
          </div>
        </section>
      ) : null}

      {/* HERO BANNER: CLUB JAQK 24/7 LIVE RUNNING SAMPLE ROOM */}
      <header
        data-testid="club-jaqk-live-demo-hero"
        style={{
          background: '#081526',
          border: '1.5px solid rgba(56, 189, 248, 0.45)',
          borderRadius: '16px',
          padding: '24px',
          display: 'grid',
          gap: '18px',
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '5px 12px',
              borderRadius: '999px',
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: '#5cc8fb',
              fontSize: '12px',
              fontWeight: 900,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              marginBottom: '10px',
            }}
          >
            <span>Sample Room, Open 24/7</span>
          </div>

          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(26px, 4vw, 36px)', fontWeight: 900, color: '#f8fafc' }}>
            Club JAQK - 24/7 Live Running Club Commander Sample Room
          </h1>

          <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#cbd5e1', maxWidth: '880px' }}>
            Step Directly Onto A Live 22-Table Card Room Floor Without Installing Hardware. Inspect Ticking Tournament Clocks, Active Cash Waitlists, Dealer Box Tablets, Cashier Cage Ledgers, And Lobby Smart TV Displays In One Click.
          </p>
        </div>

        {/* PRIMARY 1-CLICK CTA */}
        <div className={styles.actions}>
          <a
            href={appendOutreachToDemoHref(
              'https://smarter.poker/commander/demo',
              outreachToken || activePreview?.outreachToken || ''
            )}
            data-testid="launch-club-jaqk-primary-cta"
            className={styles.primary}
          >
            Open The Sample Room
          </a>
          <a href={`#${DEMO_FORM_ID}`} data-testid="ask-for-a-demo-cta" className={styles.button}>
            Ask For A Demo
          </a>
        </div>

        {/* 4 LIVE REAL-TIME TELEMETRY COUNTERS */}
        {telemetry ? (
        <div
          data-testid="club-jaqk-telemetry-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
              Running Cash Games
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${telemetry.runningCashGames} Active`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              {telemetry.cashGameStakes.slice(0, 2).join(' · ')}
            </div>
          </div>

          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              Live Ticking Tournament Level
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {telemetry.tournamentLevelLabel}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              {`${telemetry.activeTournaments} Scheduled / Running Flight(s)`}
            </div>
          </div>

          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#7dd3fc', textTransform: 'uppercase' }}>
              Active Waitlist Players
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${telemetry.activeWaitlistPlayers} Queued`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              SMS Paging &amp; Lobby TV Synced
            </div>
          </div>

          <div
            style={{
              background: '#050d1a',
              border: '1px solid rgba(148, 184, 224, 0.3)',
              borderRadius: '12px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
              Floor
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: '#5cc8fb', marginTop: '4px' }}>
              {`${telemetry.floorTablesCount} Floor Tables`}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              Cash, Final Table &amp; High-Limit
            </div>
          </div>
        </div>
        ) : null}
      </header>

      {children}

      {/* CONCIERGE WHISPER CALLBACK & 10-MIN SETUP CALL BAR (ALWAYS AVAILABLE) */}
      <section
        aria-label="Instant Setup Specialist Callback And 10-Min Setup Call"
        ref={callBar}
        data-testid="demo-concierge-callback-bar"
        style={{
          background: '#081526',
          border: '1px solid rgba(56, 189, 248, 0.38)',
          borderRadius: '14px',
          padding: '16px 20px',
          display: 'grid',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
              Setup Help · We Call Between 9 AM And 9 PM Central
            </div>
            <div style={{ fontSize: '16px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
              Want A Guided Floor Setup For Your Waitlist TVs And Tournament Clocks?
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <button
              type="button"
              data-testid="demo-book-10min-call-btn"
              onClick={() => {
                setBookingOpen((prev) => !prev);
                setWhisperOpen(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid #38bdf8',
                background: bookingOpen ? '#1d4ed8' : '#0c213b',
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
              data-testid="demo-call-me-60s-btn"
              onClick={() => {
                setWhisperOpen((prev) => !prev);
                setBookingOpen(false);
              }}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: 'none',
                background: '#38bdf8',
                color: '#04101d',
                fontWeight: 900,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              Ask Us To Call You
            </button>
          </div>
        </div>

        {whisperOpen ? (
          whisperDone ? (
            <div
              role="status"
              data-testid="whisper-callback-confirmed"
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1px solid #38bdf8',
                color: '#5cc8fb',
                fontSize: '13.5px',
                fontWeight: 800,
              }}
            >
              {callbackSavedText(whisperDone)}
            </div>
          ) : (
            <form
              data-testid="whisper-callback-form"
              onSubmit={handleRequestWhisperCallback}
              style={{ display: 'grid', gap: '8px', paddingTop: '6px' }}
            >
              <input
                type="text" name="website_url" value={honeypot} onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '8px' }}>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Poker Room Or Club Name"
                  aria-label="Poker Room Or Club Name For Callback"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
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
                  style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#38bdf8', color: '#04101d', fontWeight: 900, fontSize: '13.5px', cursor: whisperBusy ? 'wait' : 'pointer' }}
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
          )
        ) : null}

        {bookingOpen ? (
          bookingDone ? (
            <div
              role="status"
              data-testid="setup-booking-confirmed"
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1px solid #38bdf8',
                color: '#5cc8fb',
                fontSize: '13.5px',
                fontWeight: 800,
              }}
            >
              {setupCallSavedText(bookingDone)}
            </div>
          ) : (
            <form
              data-testid="setup-booking-form"
              onSubmit={handleBookSetupCall}
              style={{ display: 'grid', gap: '8px', paddingTop: '6px' }}
            >
              <input
                type="text" name="website_url" value={honeypot} onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {setupCallSlots().map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setBookingSlot(slot)}
                    style={{
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: bookingSlot === slot ? '1.5px solid #38bdf8' : '1px solid rgba(148,184,224,0.28)',
                      background: bookingSlot === slot ? '#1d4ed8' : '#050d1a',
                      color: '#f8fafc',
                      fontSize: '12.5px',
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
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Poker Room Or Club Name"
                  aria-label="Poker Room Name For Setup Call"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <input
                  type="text"
                  required
                  value={bookingContact}
                  onChange={(e) => setBookingContact(e.target.value)}
                  placeholder="Work Email Or Mobile Phone"
                  aria-label="Work Email Or Mobile Phone For Setup Call"
                  style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <button
                  type="submit"
                  disabled={bookingBusy}
                  style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: bookingBusy ? 'wait' : 'pointer' }}
                >
                  {bookingBusy ? 'Sending' : 'Ask For This Time'}
                </button>
              </div>
              {bookingError ? (
                <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>
                  {bookingError}
                </div>
              ) : null}
            </form>
          )
        ) : null}
      </section>

      {/* DIRECT 1-CLICK SURFACE CARDS */}
      <section aria-label="1-Click Club JAQK Live Floor Surfaces">
        <h2 style={{ margin: '0 0 12px', fontSize: '21px', fontWeight: 900, color: '#f8fafc' }}>
          Jump Directly Into Any Live Club JAQK Operator Surface
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 275px), 1fr))',
            gap: '14px',
          }}
        >
          {LIVE_DEMO_SURFACES.map((surf) => (
            <article
              key={surf.key}
              style={{
                background: '#081526',
                border: '1px solid rgba(148, 184, 224, 0.28)',
                borderRadius: '14px',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '14px',
              }}
            >
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: '999px',
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    color: '#38bdf8',
                    fontSize: '11px',
                    fontWeight: 800,
                    marginBottom: '8px',
                  }}
                >
                  {surf.badge}
                </span>
                <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                  {surf.title}
                </h3>
                <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.5, color: '#cbd5e1' }}>
                  {surf.desc}
                </p>
              </div>

              <a
                href={appendOutreachToDemoHref(
                  surf.href,
                  outreachToken || activePreview?.outreachToken || ''
                )}
                data-testid={`jaqk-surface-link-${surf.key}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#0c213b',
                  color: '#f8fafc',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                }}
              >
                {surf.cta}
              </a>
            </article>
          ))}
        </div>
      </section>

      {/* VISIBLE SAMPLE LOGIN CARD FOR MANUAL /COMMANDER/LOGIN */}
      <section
        aria-label="Manual Club JAQK Operator Login Credentials"
        data-testid="club-jaqk-sample-login-card"
        style={{
          background: '#081526',
          border: '1px solid rgba(56, 189, 248, 0.4)',
          borderRadius: '16px',
          padding: '22px',
          display: 'grid',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
              Manual Tablet Or Desktop Sign-In Option
            </div>
            <h2 style={{ margin: '4px 0 4px', fontSize: '20px', fontWeight: 900, color: '#f8fafc' }}>
              Prefer Signing In Manually On A Floor Tablet Or Lobby Smart TV?
            </h2>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#cbd5e1' }}>
              Open The Operator Sign-In Screen On Any Device And Paste These Read-Safe Club JAQK Sample Credentials:
            </p>
          </div>

          <a
            href={appendOutreachToDemoHref(
              'https://commander.smarter.poker/commander/login?manual=1',
              outreachToken || activePreview?.outreachToken || ''
            )}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '44px',
              padding: '0 18px',
              borderRadius: '10px',
              background: '#1d4ed8',
              color: '#f8fafc',
              fontWeight: 800,
              fontSize: '13.5px',
              textDecoration: 'none',
            }}
          >
            Open Operator Login Screen
          </a>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))',
            gap: '12px',
          }}
        >
          {SAMPLE_CREDENTIALS.map((cred) => (
            <div
              key={cred.key}
              style={{
                background: '#050d1a',
                border: '1px solid rgba(148, 184, 224, 0.26)',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#94a3b8' }}>
                  {cred.label}
                </div>
                <code
                  style={{
                    display: 'block',
                    marginTop: '3px',
                    fontSize: '15px',
                    fontWeight: 900,
                    color: '#38bdf8',
                    wordBreak: 'break-all',
                  }}
                >
                  {cred.value}
                </code>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyValue(cred.key, cred.value)}
                style={{
                  minHeight: '44px',
                  padding: '0 14px',
                  borderRadius: '9px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: copiedKey === cred.key ? '#38bdf8' : '#0c213b',
                  color: copiedKey === cred.key ? '#04101d' : '#f8fafc',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {copiedKey === cred.key ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
