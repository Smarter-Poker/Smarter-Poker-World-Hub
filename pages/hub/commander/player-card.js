/**
 * Digital Player Card
 * /hub/commander/player-card
 * Renders the player's authoritative Club Commander member QR code (`CMD-...`)
 * from `/api/user/commander-cards` (never client-fabricated base64 JSON),
 * with seamless club switching when linked to multiple poker rooms.
 */
import { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';

const TIER_COLORS = {
  standard: { bg: 'linear-gradient(135deg, #1E3A5F, #0EA5C6)', text: '#F2F7FF' },
  bronze: { bg: 'linear-gradient(135deg, #2A4560, #0EA5C6)', text: '#F2F7FF' },
  silver: { bg: 'linear-gradient(135deg, #4B5563, #9CA3AF)', text: '#F9FAFB' },
  gold: { bg: 'linear-gradient(135deg, #0E7490, #86DAFF)', text: '#F2F7FF' },
  vip: { bg: 'linear-gradient(135deg, #0C55C0, #38BDF8)', text: '#F2F7FF' },
  platinum: { bg: 'linear-gradient(135deg, #1E3A5F, #60A5FA)', text: '#EBF5FF' },
  diamond: { bg: 'linear-gradient(135deg, #0C55C0, #BFE9FF)', text: '#F2F7FF' },
};

export default function PlayerCard() {
  const router = useRouter();
  const [selectedVenueId, setSelectedVenueId] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState(null);
  const [qrRendering, setQrRendering] = useState(false);

  const { checking: authChecking } = useRequireAuth('/hub/commander/player-card');
  useTrainingBus('player-card');

  const {
    data: cardBundle,
    isLoading: loading,
    isValidating,
    mutate: refreshCards,
  } = useSWR(authChecking ? null : 'commander:player-card:bundle', async () => {
    const token = (await getFreshAccessToken().catch(() => null)) || getAccessToken();
    if (!token) return null;
    const headers = { Authorization: `Bearer ${token}` };
    const [profileRes, cardsRes] = await Promise.all([
      fetch('/api/user/profile', { headers }).catch(() => null),
      fetch('/api/user/commander-cards', { headers, cache: 'no-store' }).catch(() => null),
    ]);
    const profileJson = profileRes?.ok ? await profileRes.json().catch(() => null) : null;
    const cardsJson = cardsRes?.ok ? await cardsRes.json().catch(() => null) : null;

    const player = profileJson?.success || profileJson?.data
      ? (profileJson.data || profileJson)
      : null;
    const memberships = Array.isArray(cardsJson?.data?.memberships)
      ? cardsJson.data.memberships
      : [];

    return { player, memberships };
  });

  const player = cardBundle?.player || null;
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
  const authoritativeQrPayload = activeMembership?.qr_code || null;

  useEffect(() => {
    let cancelled = false;
    if (!authoritativeQrPayload) {
      setQrImageUrl(null);
      setQrRendering(false);
      return undefined;
    }
    setQrRendering(true);
    import('qrcode')
      .then((QRCode) => (QRCode.default || QRCode).toDataURL(authoritativeQrPayload, { width: 180, margin: 1 }))
      .then((url) => {
        if (!cancelled) {
          setQrImageUrl(url);
          setQrRendering(false);
        }
      })
      .catch((err) => {
        console.warn('[player-card] QR render failed:', err?.message || err);
        if (!cancelled) {
          setQrImageUrl(null);
          setQrRendering(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authoritativeQrPayload]);

  const quickActions = [
    { label: 'Join Waitlist', icon: Users, href: '/hub/commander/venues', color: '#1981EC' },
    { label: 'My Rewards', icon: Gift, href: '/hub/commander/rewards', color: '#22D3EE' },
    { label: 'Tournaments', icon: Trophy, href: '/hub/commander/tournaments', color: '#5AA9FF' },
    { label: 'Session History', icon: Clock, href: '/hub/commander/history', color: '#10B981' },
    { label: 'Rate Table', icon: Star, href: '/hub/commander/rate-table', color: '#EF4444' },
    { label: 'Request Service', icon: CreditCard, href: '/hub/commander/services', color: '#3B82F6' },
  ];

  const tierKey = String(
    activeMembership?.membership_tier || player?.tier || player?.membership_tier || 'bronze'
  ).toLowerCase();
  const tierStyle = TIER_COLORS[tierKey] || TIER_COLORS.bronze;

  const pageHead = (
    <SEOHead
      title="Player Card"
      description="Your Club Commander Digital Player Card And Check-In QR Code On Smarter.Poker."
      noindex={true}
    />
  );

  if (loading) {
    return (
      <>
        {pageHead}
        <div className="cmd-page min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
          <Loader2 size={32} color="#86DAFF" className="animate-spin" aria-hidden="true" />
        </div>
      </>
    );
  }

  const cardHolderName = activeMembership
    ? ([activeMembership.first_name, activeMembership.last_name].filter(Boolean).join(' ').trim()
      || player?.display_name
      || player?.full_name
      || 'Player')
    : (player?.display_name || player?.full_name || 'Player');

  const memberSinceDate = activeMembership?.created_at || player?.created_at;
  const memberNumberDisplay = activeMembership?.member_number
    || (player?.id ? String(player.id).slice(0, 8).toUpperCase() : '-');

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
            <h1>Digital Player Card</h1>
          </div>
        </header>

        <div style={{ padding: '0 16px 24px', maxWidth: 420, margin: '0 auto' }}>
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
                    {activeMembership?.member_number ? 'Member #' : 'Player ID'}
                  </div>
                  <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>
                    {memberNumberDisplay}
                  </div>
                </div>
              </div>
            </div>

            {/* QR Code */}
            <div style={{ background: 'white', margin: '0 16px 16px', borderRadius: 14, padding: 16, textAlign: 'center' }}>
              {authoritativeQrPayload ? (
                <>
                  <div style={{ display: 'inline-block', padding: 8, background: 'white', borderRadius: 8 }}>
                    {qrImageUrl && !qrRendering ? (
                      <div style={{ position: 'relative' }}>
                        <img
                          src={qrImageUrl}
                          alt={`Check-In QR Code For ${activeMembership?.venue_name || 'Club Commander'}`}
                          width={180}
                          height={180}
                          style={{ display: 'block' }}
                        />
                        <div style={{ position: 'absolute', bottom: -4, right: -4 }}>
                          <button
                            type="button"
                            onClick={() => refreshCards()}
                            disabled={isValidating}
                            aria-label="Refresh Club Card"
                            style={{
                              background: '#0A1829',
                              border: '1px solid #445E77',
                              borderRadius: '50%',
                              width: 32,
                              height: 32,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <RefreshCw size={14} color="#86DAFF" className={isValidating ? 'animate-spin' : ''} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ width: 180, height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Loader2 size={24} color="#445E77" className="animate-spin" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div style={{ marginTop: 8, fontSize: 12, color: '#2A4560', fontWeight: 600 }}>
                    Scan At Front Desk, Kiosk, Cage Or Table
                  </div>
                </>
              ) : activeMembership?.restricted ? (
                <div style={{ padding: '18px 12px', color: '#991B1B' }}>
                  <AlertCircle size={28} style={{ margin: '0 auto 8px' }} aria-hidden="true" />
                  <div style={{ fontSize: 14, fontWeight: 700 }}>Card Inactive At {activeMembership.venue_name}</div>
                  <div style={{ fontSize: 12, marginTop: 4, color: '#4B5563' }}>
                    Please See The Poker Room Front Desk For Assistance.
                  </div>
                </div>
              ) : (
                <div style={{ padding: '18px 12px', color: '#1E3A5F' }}>
                  <QrCode size={32} style={{ margin: '0 auto 8px', opacity: 0.7 }} aria-hidden="true" />
                  <div style={{ fontSize: 14, fontWeight: 700 }}>No Linked Club Card Yet</div>
                  <div style={{ fontSize: 12, marginTop: 4, color: '#4B5563' }}>
                    Enroll At Any Club Commander Front Desk Or Claim Your Club Invite Link To Activate Your Check-In QR Code.
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push('/hub/commander/venues')}
                    style={{
                      marginTop: 12,
                      padding: '8px 16px',
                      borderRadius: 8,
                      background: '#0C55C0',
                      color: '#FFFFFF',
                      fontSize: 12,
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    Browse Club Commander Rooms
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Quick Actions */}
          <section className="mb-4" aria-labelledby="player-card-actions">
            <h2 id="player-card-actions" className="text-[13px] font-bold text-[#BDD0E2] mb-2">Quick Actions</h2>
            <div className="grid grid-cols-3 gap-2">
              {quickActions.map(a => (
                <button key={a.label} type="button" onClick={() => router.push(a.href)}
                  className="cmd-btn cmd-btn-secondary flex flex-col items-center justify-center py-3.5 px-2 text-center">
                  <a.icon size={22} color={a.color} className="mx-auto mb-1.5" aria-hidden="true" />
                  <span className="text-[13px] text-[#F2F7FF] font-semibold leading-tight">{a.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Stats */}
          {(activeMembership || player) && (
            <section className="cmd-panel p-4" aria-labelledby="player-card-stats">
              <h2 id="player-card-stats" className="text-[13px] font-bold text-[#BDD0E2] mb-2.5">
                {activeMembership ? `${activeMembership.venue_name} Stats` : 'My Stats'}
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                {[
                  {
                    label: 'Total Visits',
                    val: activeMembership
                      ? activeMembership.total_visits
                      : (player?.total_sessions || player?.session_count || '-'),
                  },
                  {
                    label: 'Hours Played',
                    val: activeMembership
                      ? `${activeMembership.total_hours_played}h`
                      : (player?.total_hours || player?.play_hours || '-'),
                  },
                  {
                    label: 'Comp Balance',
                    val: activeMembership
                      ? `$${Number(activeMembership.comp_balance || 0).toFixed(2)}`
                      : (player?.comp_balance ? `$${player.comp_balance}` : '-'),
                  },
                  {
                    label: 'Linked Clubs',
                    val: memberships.length,
                  },
                ].map(s => (
                  <div key={s.label} className="cmd-inset p-2.5 rounded-lg text-center">
                    <div className="text-xl font-extrabold text-white">{s.val}</div>
                    <div className="text-xs text-[#BDD0E2] mt-0.5">{s.label}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerCard.getLayout = commanderPageLayout;
