/**
 * Player Check-In Page
 * Players scan QR or enter code to check in at venue
 * UI: Dark industrial sci-fi gaming theme
 */
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { supabase } from '../../../../src/lib/supabase';
import { getAuthUser, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { publicPromotionsUrl, publicVenueGamesUrl, normalizePublicPromotion, normalizePublicGame } from '../../../../src/lib/commanderPublicReads';
import {
  saveOfflineMemberPass,
  loadOfflineMemberPass,
} from '../../../../src/lib/commander/offlineMemberPassCache';
import { ScannableQrSvg } from '../../../../src/components/commander/player/TournamentExpressAndMysteryBounty.jsx';
import {
  CheckCircle,
  MapPin,
  Users,
  Gift,
  Loader2,
  AlertCircle,
  WifiOff,
  Sun,
} from 'lucide-react';

export default function PlayerCheckInPage() {
  const router = useRouter();
  const { venueId } = router.query;
  const { t } = usePlayerLocale();

  const [venue, setVenue] = useState(null);
  const [games, setGames] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const [checkedInAt, setCheckedInAt] = useState('');
  const [error, setError] = useState(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [cachedOfflinePass, setCachedOfflinePass] = useState(null);
  const [maxScanContrast, setMaxScanContrast] = useState(false);
  const [venueFetchFailed, setVenueFetchFailed] = useState(false);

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

  // Load & refresh per-user cached member QR pass for Zero-Signal Casino Floor Mode (P4-27)
  useEffect(() => {
    const authUser = typeof getAuthUser === 'function' ? getAuthUser() : null;
    const userId = authUser?.id ? String(authUser.id) : '';
    if (!userId) {
      setCachedOfflinePass(null);
      return undefined;
    }
    setCachedOfflinePass(loadOfflineMemberPass(userId, { venueId: venueId || null }));

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return undefined;
    }

    let active = true;
    (async () => {
      try {
        let token = null;
        try {
          token = await getFreshAccessToken();
        } catch {
          token = typeof getAccessToken === 'function' ? getAccessToken() : null;
        }
        if (!token || !active) return;
        const res = await fetch('/api/user/commander-cards', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const json = await res.json().catch(() => ({}));
        const memberships = Array.isArray(json?.data?.memberships) ? json.data.memberships : [];
        if (memberships.length > 0) {
          saveOfflineMemberPass(userId, { memberships });
          if (active) {
            setCachedOfflinePass(loadOfflineMemberPass(userId, { venueId: venueId || null }));
          }
        }
      } catch {
        /* keep existing cached pass if offline */
      }
    })();
    return () => {
      active = false;
    };
  }, [venueId]);

  useEffect(() => {
    if (!router.isReady) return;

    if (venueId) {
      fetchVenueData();
    }
  }, [router.isReady, venueId]);
  // Realtime listener - live updates for check-in/[venueId].js
  useEffect(() => {
    if (!venueId) return;
    const ch = supabase
      .channel(`checkin:${venueId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_games', filter: `venue_id=eq.${venueId}` }, () => { fetchVenueData(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_checkins', filter: `venue_id=eq.${venueId}` }, () => { fetchVenueData(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [venueId]);

  async function fetchVenueData(signal) {
    try {
      const [venueRes, gamesRes, promosRes] = await Promise.all([
        fetch(`/api/commander/venues/${venueId}`).catch(() => ({ ok: false })),
        // 2026-10-19: public routes. games/venue and the promotions listing
        // are staff-only and answered 401 to every player, which failed the
        // whole page with "Unable to load venue information".
        fetch(publicVenueGamesUrl(venueId)).catch(() => ({ ok: false })),
        fetch(publicPromotionsUrl(venueId)).catch(() => ({ ok: false }))
      ]);

      if (!venueRes.ok) throw new Error(`Request failed (${venueRes.status})`);
      const venueData = await venueRes.json();
      if (!gamesRes.ok) throw new Error(`Request failed (${gamesRes.status})`);
      const gamesData = await gamesRes.json();
      if (!promosRes.ok) throw new Error(`Request failed (${promosRes.status})`);
      const promosData = await promosRes.json();

      if (venueData.success || venueData.venue) {
        setVenue(venueData.venue || venueData.data?.venue);
      }
      if (gamesData.success) {
        setGames((gamesData.data?.games || []).map(normalizePublicGame).filter(Boolean));
      }
      if (promosData.success) {
        setPromotions((promosData.data?.promotions || []).map(normalizePublicPromotion).filter(Boolean));
      }
    } catch (err) {
      console.warn('Fetch failed:', err);
      setVenueFetchFailed(true);
      setError('Unable To Load Venue Information');
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckIn(signal) {
    const token = await getFreshAccessToken();
    if (!token) {
      router.push(`/auth/login?redirect=/hub/commander/check-in/${venueId}`);
      return;
    }

    setCheckingIn(true);
    setError(null);

    try {
      const res = await fetch('/api/commander/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          venue_id: venueId,
          check_in_type: 'self_service'
        })
      });

      // 2026-07-25 audit fix: Bearer header + {venue_id, check_in_type} were
      // already correct here; the remaining bug was that a 4xx/5xx response
      // surfaced as a generic "Connection error" instead of the server message.
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setCheckedInAt(new Date().toLocaleTimeString());
        setCheckedIn(true);
      } else {
        const msg = data.error?.message || (typeof data.error === 'string' ? data.error : '') || `Check-in failed (${res.status}). Please see staff.`;
        setError(msg);
      }
    } catch (err) {
      console.warn('Check-in failed:', err);
      setError('Connection Error. Please Try Again.');
    } finally {
      setCheckingIn(false);
    }
  }

  function handleJoinWaitlist() {
    router.push(`/hub/commander/waitlist/${venueId}`);
  }

  const pageHead = (
    <SEOHead
      title={venue?.name ? `Check In - ${venue.name}` : 'Check In - Poker Venue'}
      description="Check In At Your Club Commander Poker Room."
      noindex={true}
    />
  );

  const showOfflinePassCard = Boolean(
    cachedOfflinePass?.qr_code && (isOffline || venueFetchFailed || Boolean(error))
  );

  const offlineMemberPassPanel = showOfflinePassCard ? (
    <section
      data-testid="checkin-offline-member-pass-card"
      className="rounded-2xl bg-[#0A1829] border-2 border-[#0C55C0] p-5 text-center space-y-3 shadow-2xl"
    >
      <div
        data-testid="offline-casino-floor-badge"
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#040D18] border border-[#0C55C0] text-[#F2F7FF] text-xs font-extrabold"
      >
        <WifiOff className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
        <span>Offline Casino Floor Mode - Cached Member Pass</span>
      </div>

      <div>
        <p className="text-lg font-extrabold text-[#F2F7FF]">{cachedOfflinePass.player_name}</p>
        <p className="text-xs font-semibold text-[#BDD0E2]">
          {[
            cachedOfflinePass.venue_name,
            cachedOfflinePass.member_number ? `#${cachedOfflinePass.member_number}` : null,
          ]
            .filter(Boolean)
            .join(' • ')}
        </p>
      </div>

      <div className="flex justify-center">
        <ScannableQrSvg
          value={cachedOfflinePass.qr_code}
          pixelSize={192}
          maxContrast={maxScanContrast}
          ariaLabel="Offline Check-In Member QR Code"
        />
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          data-testid="max-scan-contrast-toggle"
          aria-pressed={maxScanContrast}
          onClick={() => setMaxScanContrast((prev) => !prev)}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#132A42] hover:bg-[#0C55C0] border border-[#1E3A5F] text-xs font-extrabold text-[#F2F7FF] inline-flex items-center gap-2 transition-colors"
        >
          <Sun className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
          <span>Max Scan Contrast</span>
        </button>
      </div>

      <p className="text-xs text-[#9FB3C8]">
        Present This High-Contrast Cached Pass At The Front Desk Or Kiosk Scanner To Check In With Zero Signal.
      </p>
    </section>
  ) : null;

  if (loading && !showOfflinePassCard) {
    return (
      <>
        {pageHead}
        <div className="cmd-page flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#3B82F6]" />
        </div>
      </>
    );
  }

  if (!venue) {
    return (
      <>
        {pageHead}
        <div className="cmd-page">
          <header className="cmd-header-full p-6">
            <div className="max-w-lg mx-auto text-center">
              <div className="cmd-icon-box cmd-icon-box-glow mx-auto mb-3">
                <MapPin className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-extrabold text-white tracking-wider">{t('checkin_title')}</h1>
            </div>
          </header>
          <main className="max-w-lg mx-auto px-4 py-8 space-y-6 text-center">
            {offlineMemberPassPanel || (
              <>
                <AlertCircle className="w-12 h-12 text-[#EF4444] mx-auto mb-3" />
                <p className="text-white font-medium">Venue Not Found</p>
                <p className="text-sm text-[#9FB3C8] mt-1">Please Check The QR Code And Try Again</p>
              </>
            )}
          </main>
        </div>
      </>
    );
  }

  if (checkedIn) {
    return (
      <>
        {pageHead}

        <div className="cmd-page">
          <header className="cmd-header-full p-6">
            <div className="max-w-lg mx-auto text-center">
              <div className="cmd-icon-box cmd-icon-box-glow mx-auto mb-3">
                <CheckCircle className="w-6 h-6 text-[#9EE3FF]" />
              </div>
              <h1 className="text-xl font-extrabold text-white tracking-wider">{venue.name}</h1>
            </div>
          </header>
          <main className="max-w-lg mx-auto px-4 py-8 text-center text-white">
            <div className="cmd-icon-box cmd-icon-box-glow mx-auto mb-6" style={{ width: 80, height: 80, borderColor: '#9EE3FF', boxShadow: '0 0 20px rgba(158, 227, 255, 0.4), 0 0 40px rgba(158, 227, 255, 0.15), inset 0 0 15px rgba(158, 227, 255, 0.1), inset 0 2px 6px rgba(0,0,0,0.4)' }}>
              <CheckCircle className="w-10 h-10 text-[#9EE3FF]" />
            </div>
            <h2 className="text-3xl font-extrabold tracking-wider mb-2" style={{ textShadow: '0 0 15px rgba(158, 227, 255, 0.5), 0 0 30px rgba(158, 227, 255, 0.2)' }}>You're Checked In!</h2>
            <p className="text-[#9FB3C8] mb-6">Welcome To {venue.name}</p>

            <div className="cmd-panel mb-6" style={{ borderColor: '#9EE3FF', boxShadow: '0 0 20px rgba(158, 227, 255, 0.15), 0 8px 32px rgba(0,0,0,0.5), inset 0 1px 0 rgba(158, 227, 255, 0.15), inset 0 -2px 0 rgba(0,0,0,0.3)' }}>
              <p className="text-sm text-[#9FB3C8] mb-1">Your Session Has Started</p>
              <p className="text-lg font-semibold text-[#9EE3FF]" style={{ textShadow: '0 0 10px rgba(158, 227, 255, 0.4)' }}>{checkedInAt}</p>
            </div>

            <button
              onClick={handleJoinWaitlist}
              className="cmd-btn cmd-btn-success w-full max-w-xs mx-auto"
            >
              Join A Game Waitlist
            </button>
          </main>
        </div>
      </>
    );
  }

  const activeGames = games.filter(g => g.status === 'running');
  const activePromos = promotions.filter(p => p.is_active);

  return (
    <CommanderPageShell>
    <>
      {pageHead}

      <div className="cmd-page">
        {/* Header */}
        <header className="cmd-header-full p-6">
          <div className="max-w-lg mx-auto text-center">
            <div className="cmd-icon-box cmd-icon-box-glow mx-auto mb-3">
              <MapPin className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-extrabold text-white tracking-wider">{venue.name}</h1>
            {venue.city && (
              <p className="text-[#9FB3C8] mt-1">{venue.city}, {venue.state}</p>
            )}
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {offlineMemberPassPanel}

          {error && (
            <div className="p-4 bg-[#EF4444]/10 border-2 border-[#EF4444] rounded-xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#EF4444] flex-shrink-0 mt-0.5" />
              <p className="text-sm text-[#EF4444]">{error}</p>
            </div>
          )}

          {/* Check-in Button */}
          <div className="cmd-panel text-center">
            <h2 className="font-bold text-white uppercase tracking-wide text-sm mb-2">{t('checkin_title')}</h2>
            <p className="text-sm text-[#9FB3C8] mb-4">
              Check In To Start Tracking Your Session And Earn Rewards
            </p>
            <button
              onClick={handleCheckIn}
              disabled={checkingIn}
              className="cmd-btn cmd-btn-primary w-full disabled:opacity-50"
            >
              {checkingIn ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <>
                  <CheckCircle className="w-6 h-6" />
                  {t('kiosk_check_in')}
                </>
              )}
            </button>
          </div>

          {/* Live Games */}
          {activeGames.length > 0 && (
            <div className="cmd-panel overflow-hidden !p-0">
              <div className="p-4 border-b border-[#445E77]">
                <h3 className="font-bold text-white uppercase tracking-wide text-sm flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#3B82F6]" />
                  Live Games ({activeGames.length})
                </h3>
              </div>
              <div className="divide-y divide-[#445E77]">
                {activeGames.slice(0, 5).map((game) => (
                  <div key={game.id} className="p-4 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-white">
                        {game.stakes} {game.game_type?.toUpperCase()}
                      </p>
                      <p className="text-sm text-[#9FB3C8]">
                        Table {game.table_number}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-white">
                        {game.player_count || 0}/{game.max_players}
                      </p>
                      <p className="text-sm text-[#9FB3C8]">Players</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="p-4 bg-[#0F1C32]">
                <button
                  onClick={handleJoinWaitlist}
                  className="cmd-btn cmd-btn-secondary w-full"
                >
                  View Waitlist
                </button>
              </div>
            </div>
          )}

          {/* Active Promotions */}
          {activePromos.length > 0 && (
            <div className="cmd-panel overflow-hidden !p-0">
              <div className="p-4 border-b border-[#445E77]">
                <h3 className="font-bold text-white uppercase tracking-wide text-sm flex items-center gap-2">
                  <Gift className="w-5 h-5 text-[#3B82F6]" />
                  Active Promotions
                </h3>
              </div>
              <div className="divide-y divide-[#445E77]">
                {activePromos.slice(0, 3).map((promo) => (
                  <div key={promo.id} className="p-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium text-white">{promo.name}</p>
                        <p className="text-sm text-[#9FB3C8]">{promo.frequency}</p>
                      </div>
                      <span className="text-lg font-bold text-[#9EE3FF]" style={{ textShadow: '0 0 10px rgba(158, 227, 255, 0.4)' }}>
                        ${promo.prize_amount}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Info */}
          <div className="text-center text-sm text-[#9FB3C8]">
            <p>By Checking In, You Agree To The Venue's Terms And Conditions.</p>
            <p className="mt-1">Need Help? Ask Any Staff Member.</p>
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerCheckInPage.getLayout = commanderPageLayout;
