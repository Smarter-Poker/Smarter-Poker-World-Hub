/**
 * "Your Check-In Code" card for the player tournament pages (2026-12-14,
 * Club Commander Phase 6: pre-registration QR + player alerts).
 *
 * Shows the player's check-in QR for one tournament and a "Remind Me Before
 * It Starts" switch. Both come from Commander through the hub proxy
 * (pages/api/commander/tournaments/[[...path]].js):
 *   GET /api/commander/tournaments/:id/my-checkin
 *     -> { success, data: { entry_id, status, paid, code, alerts: { on, channels: { push, sms, email } } } }
 *   PUT /api/commander/tournaments/:id/my-checkin  { alerts: true|false }  -> same shape
 *
 * The card never blocks the register / unregister flow: a player with no live
 * entry (404) or no session (401) sees nothing, and any other failure is a
 * small line with a Try Again button. `refreshKey` (the entry id) makes the
 * card reload after the player registers or cancels.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { QrCode, Bell, Loader2 } from 'lucide-react';
import { getFreshAccessToken } from '../../../lib/authUtils';

const CHANNEL_LABELS = [['push', 'App'], ['sms', 'Text'], ['email', 'Email']];

export function describeChannels(channels) {
  const names = CHANNEL_LABELS.filter(([key]) => channels?.[key]).map(([, label]) => label);
  if (names.length === 0) return null;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} And ${names[names.length - 1]}`;
}

export default function TournamentCheckInCard({ tournamentId, refreshKey, className = '', t = null }) {
  // Navigation and a replacement registration must discard the old entry's
  // QR immediately, before any new request or effect can finish.
  return (
    <TournamentCheckInCardState
      key={JSON.stringify([tournamentId, refreshKey])}
      tournamentId={tournamentId}
      className={className}
      t={t}
    />
  );
}

function TournamentCheckInCardState({ tournamentId, className, t = null }) {
  const tr = (key, fallback) =>
    typeof t === 'function' && t(key) && t(key) !== key ? t(key) : fallback;
  // state: 'loading' | 'ready' | 'hidden' | 'error'
  const [state, setState] = useState('loading');
  const [checkin, setCheckin] = useState(null);
  const [qrUrl, setQrUrl] = useState(null);
  const [qrError, setQrError] = useState(false);
  const [qrAttempt, setQrAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const loadController = useRef(null);
  const saveController = useRef(null);

  const load = useCallback(async () => {
    loadController.current?.abort();
    saveController.current?.abort();
    saveController.current = null;
    const controller = new AbortController();
    loadController.current = controller;
    setState('loading');
    setCheckin(null);
    setQrUrl(null);
    setSaving(false);
    setSaveError(null);
    if (!tournamentId) { setState('hidden'); return; }
    try {
      const token = await getFreshAccessToken();
      if (controller.signal.aborted) return;
      if (!token) { setState('hidden'); return; }
      const res = await fetch(`/api/commander/tournaments/${encodeURIComponent(tournamentId)}/my-checkin`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.status === 404 || res.status === 401 || res.status === 403) { setState('hidden'); return; }
      const json = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!res.ok || !json?.success || !json.data?.code) { setState('error'); return; }
      setCheckin(json.data);
      setState('ready');
    } catch (_err) {
      if (!controller.signal.aborted) setState('error');
    }
  }, [tournamentId]);

  useEffect(() => {
    load();
    return () => {
      loadController.current?.abort();
      saveController.current?.abort();
    };
  }, [load]);

  // Render the opaque code as a real QR image (same qrcode package as the
  // player card). Dark on light so the cage scanner reads it reliably.
  const code = checkin?.code || null;
  useEffect(() => {
    setQrUrl(null);
    setQrError(false);
    if (!code) return;
    let cancelled = false;
    import('qrcode')
      .then((QRCode) => (QRCode.default || QRCode).toDataURL(code, { width: 220, margin: 1, errorCorrectionLevel: 'M' }))
      .then((url) => { if (!cancelled) setQrUrl(url); })
      .catch((err) => {
        console.warn('[checkin-card] QR render failed:', err?.message || err);
        if (!cancelled) setQrError(true);
      });
    return () => { cancelled = true; };
  }, [code, qrAttempt]);

  async function toggleAlerts() {
    // A ref closes the same-tick double-tap gap before React disables the
    // switch. Each request also owns its cancellation signal.
    if (!checkin || saveController.current) return;
    const controller = new AbortController();
    saveController.current = controller;
    const next = !checkin.alerts?.on;
    setSaving(true);
    setSaveError(null);
    try {
      const token = await getFreshAccessToken();
      if (controller.signal.aborted) return;
      if (!token) throw new Error('signed out');
      const res = await fetch(`/api/commander/tournaments/${encodeURIComponent(tournamentId)}/my-checkin`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ alerts: next }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!res.ok || !json?.success || !json.data?.code) throw new Error(`Request failed (${res.status})`);
      setCheckin(json.data);
    } catch (_err) {
      if (!controller.signal.aborted) setSaveError('Could Not Save Your Reminder Setting. Please Try Again.');
    } finally {
      if (saveController.current === controller && !controller.signal.aborted) {
        saveController.current = null;
        setSaving(false);
      }
    }
  }

  if (state === 'hidden') return null;

  if (state === 'loading') {
    return (
      <div className={className}>
        <div className="flex items-center justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" aria-label="Loading Your Check-In Code" />
        </div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className={className}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-[#BDD0E2]">
            {tr('checkin_card_load_error', 'Your Check-In Code Could Not Load Right Now')}
          </p>
          <button type="button" onClick={load} className="cmd-btn cmd-btn-secondary px-3 min-h-11 text-xs shrink-0">
            {tr('checkin_card_try_again', 'Try Again')}
          </button>
        </div>
      </div>
    );
  }

  const alertsOn = Boolean(checkin?.alerts?.on);
  const channelText = describeChannels(checkin?.alerts?.channels);

  return (
    <div className={className}>
      <h3 className="font-semibold text-white mb-1 flex items-center gap-2">
        <QrCode className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
        {tr('checkin_card_title', 'Your Check-In Code')}
      </h3>
      <p className="text-sm text-[#BDD0E2] mb-4">
        {checkin?.paid
          ? tr('checkin_card_paid_sub', 'Show This At The Cage If Asked')
          : tr('checkin_card_unpaid_sub', 'Show This At The Cage To Pay Your Buy-In And Get Seated')}
      </p>
      <div className="flex justify-center mb-4">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt="Your Check-In QR Code"
            width={220}
            height={220}
            className="rounded-lg bg-white p-2"
          />
        ) : qrError ? (
          <div role="alert" className="w-[220px] min-h-[220px] rounded-lg bg-[#0D192E] flex flex-col items-center justify-center gap-3 p-4 text-center">
            <p className="text-sm text-[#BDD0E2]">
              {tr('checkin_card_qr_error', 'Your Check-In QR Code Could Not Load')}
            </p>
            <button type="button" onClick={() => setQrAttempt((attempt) => attempt + 1)} className="cmd-btn cmd-btn-secondary px-3 min-h-11 text-xs">
              {tr('checkin_card_try_again', 'Try Again')}
            </button>
          </div>
        ) : (
          <div className="w-[220px] h-[220px] rounded-lg bg-[#0D192E] flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-[#445E77]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
            <span id={`checkin-remind-${tournamentId}`} className="text-sm font-medium text-white">
              {tr('checkin_card_remind_label', 'Remind Me Before It Starts')}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={alertsOn}
            aria-labelledby={`checkin-remind-${tournamentId}`}
            onClick={toggleAlerts}
            disabled={saving}
            className="min-h-[44px] min-w-[48px] shrink-0 inline-flex items-center justify-center rounded-xl disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${alertsOn ? 'bg-[#0C55C0]' : 'bg-[#445E77]'}`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${alertsOn ? 'translate-x-6' : 'translate-x-1'}`}
              />
            </span>
          </button>
        </div>
        <p className="text-xs text-[#93A9C0] mt-2">
          {!alertsOn
            ? tr('checkin_card_reminders_off', 'Reminders Are Off For This Tournament')
            : channelText
              ? `We Will Notify You By ${channelText}`
              : 'Reminders Are On, But No Way To Reach You Is Set Up Yet'}
        </p>
        {saveError && <p className="text-xs text-[#EF4444] mt-2">{saveError}</p>}
      </div>
    </div>
  );
}
