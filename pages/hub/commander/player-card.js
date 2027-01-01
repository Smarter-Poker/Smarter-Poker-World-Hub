/**
 * Digital Player Card
 * /hub/commander/player-card
 * Signed CMDPLR1 QR code for instant check-in (auto-refreshing every 4m),
 * multi-club membership switcher from `/api/user/commander-cards`,
 * quick actions, and live Commander stats/comps.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import {
  ArrowLeft,
  QrCode,
  CreditCard,
  Users,
  Clock,
  Gift,
  Star,
  Loader2,
  RefreshCw,
  Trophy,
  Crown,
  MapPin,
  AlertCircle,
  Wallet,
  Smartphone,
  CheckCircle,
  WifiOff,
  Sun,
} from 'lucide-react';
import { useRequireAuth, getAuthUser, getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import { isSignedPlayerCardQr } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import {
  saveOfflineMemberPass,
  loadOfflineMemberPass,
} from '../../../src/lib/commander/offlineMemberPassCache';
import { ScannableQrSvg } from '../../../src/components/commander/player/TournamentExpressAndMysteryBounty.jsx';

const QR_REFRESH_MS = 4 * 60 * 1000; // Refresh signed QR every 4 minutes while open

const TIER_COLORS = {
  standard: { bg: 'linear-gradient(135deg, #0A1829, #0C55C0)', text: '#F2F7FF' },
  bronze: { bg: 'linear-gradient(135deg, #132A42, #1054AE)', text: '#F2F7FF' },
  silver: { bg: 'linear-gradient(135deg, #334155, #9FB3C8)', text: '#F9FAFB' },
  gold: { bg: 'linear-gradient(135deg, #132A42, #2563EB)', text: '#F2F7FF' },
  vip: { bg: 'linear-gradient(135deg, #0C55C0, #1054AE)', text: '#F2F7FF' },
  platinum: { bg: 'linear-gradient(135deg, #1E3A5F, #3B82F6)', text: '#EBF5FF' },
  diamond: { bg: 'linear-gradient(135deg, #0C55C0, #2563EB)', text: '#F2F7FF' },
};

export default function PlayerCard() {
  const router = useRouter();
  const { locale, t } = usePlayerLocale();
  const [selectedVenueId, setSelectedVenueId] = useState('');
  const qrTimerRef = useRef(null);
  const [qrImageUrl, setQrImageUrl] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState(null);
  const [walletBusy, setWalletBusy] = useState(null);
  const [walletBanner, setWalletBanner] = useState(null);
  const [walletProbe, setWalletProbe] = useState(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [cachedOfflinePass, setCachedOfflinePass] = useState(null);
  const [maxScanContrast, setMaxScanContrast] = useState(false);
  const qrSeqRef = useRef(0);

  const { user: authHookUser, checking: authChecking } = useRequireAuth('/hub/commander/player-card');
  useTrainingBus('player-card');

  const currentUserId = authHookUser?.id
    || (typeof getAuthUser === 'function' ? getAuthUser()?.id : null)
    || null;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncOnline = () => setIsOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    syncOnline();
    if (typeof window.addEventListener !== 'function') return undefined;
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('online', syncOnline);
        window.removeEventListener('offline', syncOnline);
      }
    };
  }, []);

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fall back to cached token */
    }
    return getAccessToken();
  }, []);

  // SWR-backed profile + linked club cards + live Commander stats/comps/sessions fetch
  const { data: cardBundle, isLoading: loading } = useSWR(
    authChecking ? null : 'commander:player-card:bundle',
    async () => {
      const token = await resolveBearerToken();
      if (!token) return null;
      const headers = { Authorization: `Bearer ${token}` };

      const [userRes, cmdProfileRes, statsRes, compsRes, sessionsRes, cardsRes] = await Promise.all([
        fetch('/api/user/profile', { headers }).catch(() => ({ ok: false })),
        fetch('/api/commander/profile', { headers }).catch(() => ({ ok: false })),
        fetch('/api/commander/profile/stats', { headers }).catch(() => ({ ok: false })),
        fetch('/api/commander/comps/balances', { headers }).catch(() => ({ ok: false })),
        fetch('/api/commander/sessions?status=all&limit=5', { headers }).catch(() => ({ ok: false })),
        fetch('/api/user/commander-cards', { headers, cache: 'no-store' }).catch(() => ({ ok: false })),
      ]);

      const [userJson, cmdProfileJson, statsJson, compsJson, sessionsJson, cardsJson] = await Promise.all([
        userRes.ok ? userRes.json().catch(() => ({})) : {},
        cmdProfileRes.ok ? cmdProfileRes.json().catch(() => ({})) : {},
        statsRes.ok ? statsRes.json().catch(() => ({})) : {},
        compsRes.ok ? compsRes.json().catch(() => ({})) : {},
        sessionsRes.ok ? sessionsRes.json().catch(() => ({})) : {},
        cardsRes.ok ? cardsRes.json().catch(() => ({})) : {},
      ]);

      const userProfile = userJson?.success || userJson?.data ? (userJson.data || userJson) : null;
      const cmdProfile = cmdProfileJson?.success ? cmdProfileJson.data?.profile : null;
      const stats = statsJson?.success ? (statsJson.data?.stats || null) : null;
      const comps = compsJson?.success ? (compsJson.data || null) : null;
      const sessions = sessionsJson?.success
        ? (sessionsJson.data?.sessions || sessionsJson.sessions || [])
        : [];
      const memberships = Array.isArray(cardsJson?.data?.memberships)
        ? cardsJson.data.memberships
        : [];

      return {
        player: userProfile || cmdProfile || null,
        cmdProfile,
        stats,
        comps,
        sessions: Array.isArray(sessions) ? sessions : [],
        memberships,
      };
    }
  );

  const player = cardBundle?.player || null;
  const cmdProfile = cardBundle?.cmdProfile || null;
  const stats = cardBundle?.stats || null;
  const comps = cardBundle?.comps || null;
  const sessions = cardBundle?.sessions || [];
  const memberships = cardBundle?.memberships || [];

  useEffect(() => {
    if (memberships.length === 0) {
      setSelectedVenueId('');
      return;
    }
    const queryVenue = router.isReady && router.query?.venue_id
      ? String(router.query.venue_id)
      : '';
    if (queryVenue && memberships.some((m) => String(m.venue_id) === queryVenue)) {
      setSelectedVenueId((prev) => prev || queryVenue);
      return;
    }
    setSelectedVenueId((prev) => {
      if (prev && memberships.some((m) => String(m.venue_id) === String(prev))) {
        return prev;
      }
      const firstScannable = memberships.find((m) => m.qr_code && !m.restricted);
      return String((firstScannable || memberships[0]).venue_id);
    });
  }, [memberships, router.isReady, router.query?.venue_id]);

  const activeMembership = memberships.find((m) => String(m.venue_id) === String(selectedVenueId))
    || memberships[0]
    || null;

  const resolvedUserId = String(currentUserId || player?.id || cmdProfile?.id || '').trim();

  // Persist live member QR pass into per-user 30-day offline cache whenever live data loads (P4-27)
  useEffect(() => {
    if (!resolvedUserId) {
      setCachedOfflinePass(null);
      return;
    }
    if (memberships.length > 0) {
      const holder = activeMembership
        ? ([activeMembership.first_name, activeMembership.last_name].filter(Boolean).join(' ').trim()
          || player?.display_name
          || player?.full_name
          || 'Commander Member')
        : (player?.display_name || player?.full_name || 'Commander Member');
      saveOfflineMemberPass(resolvedUserId, {
        player_name: holder,
        member_number: activeMembership?.member_number || null,
        qr_code: activeMembership?.qr_code || null,
        venue_id: activeMembership?.venue_id || selectedVenueId || '',
        venue_name: activeMembership?.venue_name || 'Smarter.Poker Club Pass',
        membership_tier: activeMembership?.membership_tier || 'bronze',
        memberships,
      });
    }
    setCachedOfflinePass(
      loadOfflineMemberPass(resolvedUserId, { venueId: selectedVenueId || null })
    );
  }, [resolvedUserId, memberships, activeMembership, selectedVenueId, player?.display_name, player?.full_name]);

  const fetchSignedQr = useCallback(async () => {
    clearTimeout(qrTimerRef.current);
    const seq = ++qrSeqRef.current;
    setQrLoading(true);
    setQrError(null);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setQrImageUrl(null);
      setQrLoading(false);
      setQrError('Offline - Reconnect To Load Your Signed Check-In Code');
      return;
    }

    try {
      const token = await resolveBearerToken();
      if (!token) {
        if (seq !== qrSeqRef.current) return;
        setQrImageUrl(null);
        setQrError('Sign In Required To Load Check-In Code');
        return;
      }

      const res = await fetch('/api/commander/player-card/qr', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (seq !== qrSeqRef.current) return;

      const candidate = json?.data?.qr_token || json?.qr_token || json?.data?.token || '';
      if (!res.ok || !json?.success || !isSignedPlayerCardQr(candidate)) {
        throw new Error(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Load Signed Check-In Code'
        );
      }

      const QRCode = await import('qrcode');
      const dataUrl = await (QRCode.default || QRCode).toDataURL(candidate, { width: 360, margin: 4 });
      if (seq !== qrSeqRef.current) return;

      // A code minted near the edge of a five-minute window can expire
      // before the usual refresh. Measure against the server clock.
      const serverNow = Date.parse(res.headers.get('date'));
      const remaining = Date.parse(json.data?.expires_at) - serverNow;
      const delay = remaining > 0 ? Math.min(remaining, QR_REFRESH_MS) : QR_REFRESH_MS;
      qrTimerRef.current = setTimeout(() => {
        if (seq !== qrSeqRef.current) return;
        setQrImageUrl(null);
        if (!document.hidden) fetchSignedQr();
      }, delay);
      setQrImageUrl(dataUrl);
      setQrError(null);
    } catch (err) {
      if (seq !== qrSeqRef.current) return;
      console.warn('[player-card] Signed QR fetch failed:', err?.message || err);
      setQrImageUrl(null);
      setQrError('Could Not Load Check-In Code. Check Connection And Retry.');
    } finally {
      if (seq === qrSeqRef.current) setQrLoading(false);
    }
  }, [resolveBearerToken]);

  // Initial fetch + 4-minute rotation while visible (never fabricates client-side base64)
  useEffect(() => {
    if (authChecking) return undefined;
    fetchSignedQr();
    const onVisible = () => {
      if (!document.hidden) fetchSignedQr();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ++qrSeqRef.current;
      clearTimeout(qrTimerRef.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authChecking, fetchSignedQr]);

  // Derive most recent venue/table context for Rate Table so players never hit a queryless dead-end
  const recentSessionWithVenue = sessions.find((s) => s?.venue_id);
  const balanceVenueId = Array.isArray(comps?.balances)
    ? comps.balances.find((b) => b?.venue_id)?.venue_id
    : null;
  const favoriteVenueId = Array.isArray(cmdProfile?.favorite_venues)
    ? cmdProfile.favorite_venues.find((v) => v?.id)?.id
    : null;
  const recentVenueId = activeMembership?.venue_id || recentSessionWithVenue?.venue_id || balanceVenueId || favoriteVenueId || null;
  const recentTableNumber = recentSessionWithVenue?.table_number || null;

  useEffect(() => {
    if (authChecking) return undefined;
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    (async () => {
      try {
        const token = await resolveBearerToken();
        const params = new URLSearchParams({ probe: '1' });
        if (recentVenueId) params.set('venue_id', String(recentVenueId));
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(`/api/commander/public/member-pass-wallet?${params.toString()}`, {
          headers,
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (!active) return;
        if (!res.ok) {
          setWalletProbe({ liveUpdatesSupported: false, geofenceEnabled: false, radiusMeters: null });
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        const probe = json?.data?.probe || json?.probe || json?.data || json || {};
        const liveUpdatesSupported = Boolean(
          probe.live_updates_supported
          || probe.apns_live_push_configured
          || probe.apns_configured
          || probe.apns_auto_update
          || probe.passkit_push_enabled
          || probe.apple?.live_updates_supported
          || probe.google?.live_updates_supported
        );
        const geofenceEnabled = Boolean(
          probe.geofence_enabled
          || probe.geofence_configured
          || probe.lock_screen_geofence
          || probe.relevant_locations_configured
          || Number(probe.geofence_radius_meters) > 0
        );
        const radiusMeters = Number(probe.geofence_radius_meters ?? probe.radius_meters ?? 0) || null;
        setWalletProbe({ liveUpdatesSupported, geofenceEnabled, radiusMeters });
      } catch (err) {
        if (active && err?.name !== 'AbortError') {
          setWalletProbe({ liveUpdatesSupported: false, geofenceEnabled: false, radiusMeters: null });
        }
      }
    })();
    return () => {
      active = false;
      if (controller) controller.abort();
    };
  }, [authChecking, recentVenueId, resolveBearerToken]);

  const handleWalletPass = useCallback(async (provider) => {
    setWalletBusy(provider);
    setWalletBanner(null);
    try {
      const token = await resolveBearerToken();
      if (!token) {
        setWalletBanner({
          kind: 'error',
          text: 'Sign In Required To Add Your Member Pass To Mobile Wallet',
        });
        return;
      }

      const params = new URLSearchParams({ provider });
      if (recentVenueId) params.set('venue_id', String(recentVenueId));
      if (provider === 'google') params.set('format', 'json');
      const res = await fetch(`/api/commander/public/member-pass-wallet?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (provider === 'apple') {
        if (res.ok && (contentType.includes('application/vnd.apple.pkpass') || contentType.includes('application/octet-stream'))) {
          const rawBlob = await res.blob();
          const pkpassBlob = rawBlob.type === 'application/vnd.apple.pkpass'
            ? rawBlob
            : new Blob([rawBlob], { type: 'application/vnd.apple.pkpass' });
          const blobUrl = URL.createObjectURL(pkpassBlob);
          const anchor = document.createElement('a');
          anchor.href = blobUrl;
          anchor.download = 'smarter-poker-member-pass.pkpass';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
          setWalletBanner({
            kind: 'success',
            text: 'Apple Wallet Pass Downloaded - Open Pass To Add To Apple Wallet',
          });
          return;
        }

        const json = await res.json().catch(() => ({}));
        const b64 = json?.data?.pkpass_base64 || json?.pkpass_base64 || '';
        if (res.ok && typeof b64 === 'string' && b64.length > 0) {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const pkpassBlob = new Blob([bytes], { type: 'application/vnd.apple.pkpass' });
          const blobUrl = URL.createObjectURL(pkpassBlob);
          const anchor = document.createElement('a');
          anchor.href = blobUrl;
          anchor.download = 'smarter-poker-member-pass.pkpass';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
          setWalletBanner({
            kind: 'success',
            text: 'Apple Wallet Pass Downloaded - Open Pass To Add To Apple Wallet',
          });
          return;
        }

        const serverMessage =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || json?.data?.message
          || 'Apple Pass Type Certificate Not Provisioned For This Venue Yet - Use Your Signed QR Above';
        setWalletBanner({
          kind: res.status === 501 || res.status === 503 || res.status === 422 ? 'info' : 'error',
          text: serverMessage,
        });
        return;
      }

      if (provider === 'google') {
        const json = await res.json().catch(() => ({}));
        const saveUrl =
          json?.data?.save_url
          || json?.data?.wallet_url
          || json?.data?.url
          || json?.save_url
          || json?.wallet_url
          || json?.url
          || '';
        if (res.ok && typeof saveUrl === 'string' && saveUrl.startsWith('https://pay.google.com/gp/v/save/')) {
          if (typeof window !== 'undefined') {
            window.open(saveUrl, '_blank', 'noopener,noreferrer');
          }
          setWalletBanner({
            kind: 'success',
            text: 'Google Wallet Pass Ready - Complete Save In The Google Wallet Tab',
          });
          return;
        }

        const serverMessage =
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || json?.data?.message
          || 'Google Wallet Pass Credentials Not Provisioned For This Venue Yet - Use Your Signed QR Above';
        setWalletBanner({
          kind: res.status === 501 || res.status === 503 || res.status === 422 ? 'info' : 'error',
          text: serverMessage,
        });
      }
    } catch (err) {
      console.warn('[player-card] Wallet pass request failed:', err?.message || err);
      setWalletBanner({
        kind: 'error',
        text: 'Could Not Load Mobile Wallet Pass. Check Connection And Try Again.',
      });
    } finally {
      setWalletBusy(null);
    }
  }, [recentVenueId, resolveBearerToken]);

  const rateTableParams = new URLSearchParams();
  if (recentVenueId) rateTableParams.set('venue_id', String(recentVenueId));
  if (recentTableNumber) rateTableParams.set('table_number', String(recentTableNumber));
  if (recentSessionWithVenue?.game_type) rateTableParams.set('game_type', String(recentSessionWithVenue.game_type));
  if (recentSessionWithVenue?.stakes) rateTableParams.set('stakes', String(recentSessionWithVenue.stakes));

  const quickActions = [
    { label: 'Join Waitlist', icon: Users, href: '/hub/commander/venues', color: '#0C55C0' },
    { label: 'My Rewards', icon: Gift, href: '/hub/commander/rewards', color: '#3B82F6' },
    { label: 'Tournaments', icon: Trophy, href: '/hub/commander/tournaments', color: '#2563EB' },
    { label: 'Session History', icon: Clock, href: '/hub/commander/history', color: '#9EE3FF' },
    ...(recentVenueId
      ? [{ label: 'Rate Table', icon: Star, href: `/hub/commander/rate-table?${rateTableParams.toString()}`, color: '#EF4444' }]
      : []),
    { label: 'Request Service', icon: CreditCard, href: '/hub/commander/services', color: '#3B82F6' },
  ];

  const tierKey = String(
    activeMembership?.membership_tier || player?.tier || player?.membership_tier || cmdProfile?.membership_tier || 'bronze'
  ).toLowerCase();
  const tierStyle = TIER_COLORS[tierKey] || TIER_COLORS.bronze;

  const pageHead = (
    <SEOHead
      title="Player Card"
      description="Your Club Commander Digital Player Card And Check-In QR Code On Smarter.Poker."
      noindex={true}
    />
  );

  const totalSessionsVal = activeMembership?.total_visits ?? stats?.total_sessions ?? sessions.length ?? 0;
  const totalHoursVal = activeMembership?.total_hours_played != null
    ? `${activeMembership.total_hours_played}h`
    : (stats?.total_hours != null ? `${stats.total_hours}h` : '0h');
  const rawCompBalance = activeMembership?.comp_balance ?? comps?.balance ?? stats?.total_comps_earned ?? null;
  const compBalanceVal = rawCompBalance != null && Number.isFinite(Number(rawCompBalance))
    ? `$${Number(rawCompBalance).toFixed(2)}`
    : '$0.00';
  const achievementsList = cmdProfile?.achievements || [];
  const achievementsVal = stats?.achievements_count ?? achievementsList.length ?? 0;

  const showOfflineCachedPass = Boolean(
    cachedOfflinePass?.qr_code && (isOffline || (!qrImageUrl && Boolean(qrError)))
  );

  if (loading && !showOfflineCachedPass) {
    return (
      <>
        {pageHead}
        <div className="cmd-page min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
          <Loader2 size={32} color="#3B82F6" className="animate-spin" aria-hidden="true" />
        </div>
      </>
    );
  }

  const cardHolderName = activeMembership
    ? ([activeMembership.first_name, activeMembership.last_name].filter(Boolean).join(' ').trim()
      || player?.display_name
      || player?.full_name
      || cachedOfflinePass?.player_name
      || 'Player')
    : (player?.display_name || player?.full_name || cachedOfflinePass?.player_name || 'Player');

  const memberSinceDate = activeMembership?.created_at || player?.created_at || cmdProfile?.member_since;
  const memberNumberDisplay = activeMembership?.member_number
    || cachedOfflinePass?.member_number
    || ((player?.id || cmdProfile?.id) ? String(player?.id || cmdProfile?.id).slice(0, 8).toUpperCase() : '-');

  return (
    <CommanderPageShell>
    <>
      {pageHead}
      <div className="cmd-page min-h-screen">
        <div className="cmd-back-row">
          <button className="cmd-back-link" type="button" onClick={() => router.push('/hub/commander')} aria-label="Back To Live Poker">
            <ArrowLeft size={22} aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-full">
          <div className="flex items-center gap-3 px-4 py-4 sm:px-6 sm:py-5">
            <div className="cmd-icon-box w-11 h-11 flex items-center justify-center shrink-0">
              <QrCode size={22} aria-hidden="true" />
            </div>
            <h1>{t('hub_my_card')}</h1>
          </div>
        </header>

        <main style={{ padding: '0 16px 24px', maxWidth: 420, margin: '0 auto' }}>
          <div className="flex justify-end pt-3 mb-3">
            <PlayerLocaleSwitcher />
          </div>

          {/* Club Switcher when linked to multiple poker rooms */}
          {memberships.length > 1 && (
            <div className="cmd-panel p-3 mb-4">
              <label htmlFor="club-membership-switcher" className="block text-xs font-bold uppercase tracking-wide text-[#9FB3C8] mb-1.5">
                Active Club Card ({memberships.length} Linked Clubs)
              </label>
              <select
                id="club-membership-switcher"
                aria-label="Select Club Membership"
                value={selectedVenueId}
                onChange={(e) => setSelectedVenueId(e.target.value)}
                className="cmd-input w-full h-11 px-3 text-sm font-semibold"
              >
                {memberships.map((m) => (
                  <option key={m.member_id || m.venue_id} value={String(m.venue_id)}>
                    {m.venue_name}
                    {m.member_number ? ` • #${m.member_number}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Card */}
          <div style={{
            borderRadius: 20, overflow: 'hidden', marginBottom: 20,
            background: tierStyle.bg, color: tierStyle.text,
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)'
          }}>
            {/* Card Top */}
            <div style={{ padding: '24px 20px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <div>
                  <div style={{ fontSize: 11, opacity: 0.85, display: 'flex', alignItems: 'center', gap: 4 }}>
                    {activeMembership ? (
                      <>
                        <MapPin size={12} aria-hidden="true" />
                        <span>{activeMembership.venue_name}</span>
                      </>
                    ) : (
                      <span>Smarter.Poker</span>
                    )}
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
                    {cardHolderName}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Crown size={16} />
                  <span style={{ fontSize: 13, fontWeight: 700, textTransform: 'capitalize' }}>{tierKey}</span>
                </div>
              </div>

              {/* Member info */}
              <div style={{ display: 'flex', gap: 20, fontSize: 12, opacity: 0.85 }}>
                <div>
                  <div style={{ opacity: 0.8, fontSize: 11 }}>Member Since</div>
                  <div style={{ fontWeight: 600 }}>
                    {memberSinceDate
                      ? new Date(memberSinceDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                      : '-'}
                  </div>
                </div>
                <div>
                  <div style={{ opacity: 0.8, fontSize: 11 }}>
                    {activeMembership?.member_number ? 'Member #' : 'Member ID'}
                  </div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>
                    {memberNumberDisplay}
                  </div>
                </div>
              </div>
            </div>

              {/* Signed CMDPLR1 QR Code Or Offline Casino Floor Cached Member Pass (P4-27) */}
            <div style={{ background: 'white', margin: '0 16px 16px', borderRadius: 14, padding: maxScanContrast ? 20 : 16, textAlign: 'center' }}>
              {activeMembership?.restricted ? (
                <div style={{ padding: '18px 12px', color: '#991B1B' }}>
                  <AlertCircle size={28} style={{ margin: '0 auto 8px' }} aria-hidden="true" />
                  <div style={{ fontSize: 14, fontWeight: 700 }}>Card Inactive At {activeMembership.venue_name}</div>
                  <div style={{ fontSize: 12, marginTop: 4, color: '#4B5563' }}>
                    Please See The Poker Room Front Desk For Assistance.
                  </div>
                </div>
              ) : showOfflineCachedPass ? (
                <div data-testid="offline-cached-member-pass-view" className="space-y-3">
                  <div
                    data-testid="offline-casino-floor-badge"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0A1829] border border-[#0C55C0] text-[#F2F7FF] text-[11px] font-extrabold"
                  >
                    <WifiOff size={13} color="#3B82F6" aria-hidden="true" />
                    <span>Offline Casino Floor Mode - Cached Member Pass</span>
                  </div>

                  <div className="flex justify-center">
                    <ScannableQrSvg
                      value={cachedOfflinePass.qr_code}
                      pixelSize={184}
                      maxContrast={maxScanContrast}
                      ariaLabel="Cached Offline Member Pass QR Code"
                    />
                  </div>

                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      data-testid="max-scan-contrast-toggle"
                      aria-pressed={maxScanContrast}
                      onClick={() => setMaxScanContrast((prev) => !prev)}
                      className={`min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 border ${
                        maxScanContrast
                          ? 'bg-[#040D18] border-[#0C55C0] text-[#F2F7FF]'
                          : 'bg-[#132A42] border-[#1E3A5F] text-[#F2F7FF]'
                      }`}
                    >
                      <Sun size={13} aria-hidden="true" />
                      <span>Max Scan Contrast</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fetchSignedQr()}
                      disabled={qrLoading}
                      aria-label="Retry Live Sync"
                      className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-[#0C55C0] text-[#F2F7FF] text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw size={13} className={qrLoading ? 'animate-spin' : ''} aria-hidden="true" />
                      <span>Retry Live Sync</span>
                    </button>
                  </div>

                  <div style={{ fontSize: 11, color: '#0A1829', fontWeight: 700 }}>
                    {`${cachedOfflinePass.venue_name} - Ready For Kiosk And Front-Desk Scan`}
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'inline-block', padding: maxScanContrast ? 14 : 8, background: 'white', borderRadius: 8, border: maxScanContrast ? '3px solid #000000' : 'none' }}>
                    {qrImageUrl ? (
                      <div style={{ position: 'relative' }}>
                        <img
                          src={qrImageUrl}
                          alt="Player Check-In QR Code"
                          width={maxScanContrast ? 204 : 180}
                          height={maxScanContrast ? 204 : 180}
                          style={{ display: 'block' }}
                        />
                        <div className="flex items-center justify-center gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => fetchSignedQr()}
                            disabled={qrLoading}
                            aria-label="Refresh QR Code"
                            className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-full bg-[#0A1829] border border-[#445E77] flex items-center justify-center cursor-pointer"
                          >
                            <RefreshCw size={16} color="#3B82F6" className={qrLoading ? 'animate-spin' : ''} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            data-testid="max-scan-contrast-toggle"
                            aria-pressed={maxScanContrast}
                            onClick={() => setMaxScanContrast((prev) => !prev)}
                            className={`min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg border border-[#0C55C0] text-[#F2F7FF] text-xs font-bold inline-flex items-center justify-center cursor-pointer ${
                              maxScanContrast ? 'bg-[#040D18]' : 'bg-[#132A42]'
                            }`}
                          >
                            Max Scan Contrast
                          </button>
                        </div>
                      </div>
                    ) : qrError ? (
                      <div role="alert" style={{ width: 180, minHeight: 180, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 8 }}>
                        <AlertCircle size={28} color="#EF4444" aria-hidden="true" />
                        <p style={{ fontSize: 12, color: '#0A1829', fontWeight: 600, lineHeight: 1.35 }}>
                          {qrError}
                        </p>
                        <button
                          type="button"
                          onClick={() => fetchSignedQr()}
                          disabled={qrLoading}
                          className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-[#0C55C0] text-[#F2F7FF] text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                        >
                          Try Again
                        </button>
                      </div>
                    ) : (
                      <div style={{ width: 180, height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Loader2 size={24} color="#445E77" className="animate-spin" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div style={{ marginTop: 8, fontSize: 12, color: '#132A42' }}>
                    Scan At Kiosk Or Show To Staff • Code Refreshes Automatically
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Native Apple Wallet & Google Wallet Pass Actions */}
          <section className="mb-4" aria-labelledby="player-card-wallet-passes">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
              <h2 id="player-card-wallet-passes" className="text-[13px] font-bold text-[#BDD0E2]">Mobile Wallet Passes</h2>
              {walletProbe && !walletProbe.liveUpdatesSupported && !walletProbe.geofenceEnabled && (
                <span
                  data-testid="wallet-readiness-fallback-pill"
                  className="text-[11px] font-semibold text-[#9FB3C8]"
                >
                  Standard Signed QR Ready
                </span>
              )}
            </div>

            {walletProbe && (walletProbe.liveUpdatesSupported || walletProbe.geofenceEnabled) && (
              <div
                data-testid="wallet-live-readiness-bar"
                className="mb-2.5 flex flex-wrap gap-1.5"
              >
                {walletProbe.liveUpdatesSupported && (
                  <span
                    data-testid="wallet-live-updates-pill"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#9EE3FF]/15 border border-[#9EE3FF]/50 text-[#9EE3FF] text-[11px] font-bold"
                  >
                    <CheckCircle size={12} aria-hidden="true" />
                    <span>{locale === 'en' ? 'PassKit APNs Auto-Update Active' : t('wallet_live_push_ready')}</span>
                  </span>
                )}
                {walletProbe.geofenceEnabled && (
                  <span
                    data-testid="wallet-geofence-readiness-pill"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0C55C0]/20 border border-[#3B82F6]/60 text-[#BDD0E2] text-[11px] font-bold"
                  >
                    <MapPin size={12} aria-hidden="true" />
                    <span>
                      {walletProbe.radiusMeters
                        ? `${locale === 'en' ? 'Parking-Lot Lock-Screen Geofence' : t('wallet_geofence_ready')} (${walletProbe.radiusMeters}m)`
                        : (locale === 'en' ? 'Parking-Lot Lock-Screen Geofence' : t('wallet_geofence_ready'))}
                    </span>
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="apple-wallet-pass-btn"
                onClick={() => handleWalletPass('apple')}
                disabled={walletBusy !== null}
                className="cmd-btn cmd-btn-primary flex items-center justify-center gap-2 py-3 px-3 text-sm font-bold disabled:opacity-60"
              >
                {walletBusy === 'apple' ? (
                  <Loader2 size={18} className="animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Smartphone size={18} className="shrink-0" aria-hidden="true" />
                )}
                <span>{`${t('wallet_apple_add')} (.Pkpass)`}</span>
              </button>
              <button
                type="button"
                data-testid="google-wallet-pass-btn"
                onClick={() => handleWalletPass('google')}
                disabled={walletBusy !== null}
                className="cmd-btn cmd-btn-secondary flex items-center justify-center gap-2 py-3 px-3 text-sm font-bold disabled:opacity-60"
              >
                {walletBusy === 'google' ? (
                  <Loader2 size={18} className="animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Wallet size={18} color="#3B82F6" className="shrink-0" aria-hidden="true" />
                )}
                <span className="text-[#F2F7FF]">{t('wallet_google_save')}</span>
              </button>
            </div>

            {walletBanner && (
              <div
                role={walletBanner.kind === 'error' ? 'alert' : 'status'}
                data-testid="wallet-pass-status-banner"
                className="mt-2.5 rounded-xl p-3 flex items-start gap-2.5 text-xs font-semibold"
                style={{
                  background:
                    walletBanner.kind === 'success'
                      ? 'rgba(158, 227, 255, 0.12)'
                      : walletBanner.kind === 'info'
                        ? 'rgba(12, 85, 192, 0.18)'
                        : 'rgba(239, 68, 68, 0.12)',
                  border:
                    walletBanner.kind === 'success'
                      ? '1px solid rgba(158, 227, 255, 0.4)'
                      : walletBanner.kind === 'info'
                        ? '1px solid rgba(59, 130, 246, 0.45)'
                        : '1px solid rgba(239, 68, 68, 0.4)',
                  color:
                    walletBanner.kind === 'success'
                      ? '#9EE3FF'
                      : walletBanner.kind === 'info'
                        ? '#BDD0E2'
                        : '#EF4444',
                }}
              >
                {walletBanner.kind === 'success' ? (
                  <CheckCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{walletBanner.text}</span>
              </div>
            )}
          </section>

          {/* Quick Actions */}
          <section className="mb-4" aria-labelledby="player-card-actions">
            <h2 id="player-card-actions" className="text-[13px] font-bold text-[#BDD0E2] mb-2">Quick Actions</h2>
            <div className="grid grid-cols-3 gap-2">
              {quickActions.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => router.push(a.href)}
                  className="cmd-btn cmd-btn-secondary flex flex-col items-center justify-center py-3.5 px-2 text-center"
                >
                  <a.icon size={22} color={a.color} className="mx-auto mb-1.5" aria-hidden="true" />
                  <span className="text-[13px] text-[#F2F7FF] font-semibold leading-tight">{a.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Stats */}
          {(activeMembership || player || stats) && (
            <section className="cmd-panel p-4" aria-labelledby="player-card-stats">
              <h2 id="player-card-stats" className="text-[13px] font-bold text-[#BDD0E2] mb-2.5">
                {activeMembership ? `${activeMembership.venue_name} Stats` : 'My Stats'}
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                {[
                  { label: 'Total Sessions', val: totalSessionsVal },
                  { label: 'Hours Played', val: totalHoursVal },
                  { label: 'Comp Balance', val: compBalanceVal },
                  { label: memberships.length > 0 ? 'Linked Clubs' : 'Achievements', val: memberships.length > 0 ? memberships.length : achievementsVal },
                ].map((s) => (
                  <div key={s.label} className="cmd-inset p-2.5 rounded-lg text-center">
                    <div className="text-xl font-extrabold text-white">{s.val}</div>
                    <div className="text-xs text-[#BDD0E2] mt-0.5">{s.label}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerCard.getLayout = commanderPageLayout;
