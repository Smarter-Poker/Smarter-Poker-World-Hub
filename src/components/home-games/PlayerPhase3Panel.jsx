/**
 * PlayerPhase3Panel — Dynamically loaded (ssr: false) on public Home Game profiles & lineups.
 * Provides: EN/ES/PT switcher, Dual-Timezone Guard, Waitlist Auto-Offer Countdown & Claim,
 * Potluck Claim Checklist, Safe Check-In Ping, Bankroll & JARVIS Hand Review Handoffs,
 * One-Tap Member Self-Exit, and $0 Rake Social Compliance Badge.
 */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  formatDualTimezone,
  getWaitlistOfferState,
  tHomeGame,
} from '../../lib/home-games/phase3Supercharge.mjs';

export default function PlayerPhase3Panel({ groupId, nextGame, groupName, areaLabel, roomTimezone, currentUserId, isMember = false }) {
  const [locale, setLocale] = useState('en');
  const [potluck, setPotluck] = useState([]);
  const [offers, setOffers] = useState([]);
  const [feedback, setFeedback] = useState('');
  const [leaving, setLeaving] = useState(false);

  const viewerTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || roomTimezone || 'America/Chicago';
    } catch {
      return roomTimezone || 'America/Chicago';
    }
  }, [roomTimezone]);

  const dualTz = useMemo(() => {
    if (!nextGame?.scheduled_date) return null;
    const iso = `${nextGame.scheduled_date}T${String(nextGame.start_time || '19:00').slice(0, 5)}:00`;
    return formatDualTimezone(iso, roomTimezone, viewerTz);
  }, [nextGame?.scheduled_date, nextGame?.start_time, roomTimezone, viewerTz]);

  useEffect(() => {
    if (!currentUserId || !nextGame?.id) return undefined;
    let active = true;
    supabase.rpc('hg_potluck_manage', { p_game: nextGame.id, p_action: 'list', p_data: {} }).then(({ data, error }) => {
      if (active && !error && data?.ok) setPotluck(data.items || []);
    }, () => {});
    supabase.rpc('hg_waitlist_offer', { p_game: nextGame.id, p_action: 'read', p_data: {} }).then(({ data, error }) => {
      if (active && !error && data?.ok) setOffers(data.offers || []);
    }, () => {});
    return () => { active = false; };
  }, [currentUserId, nextGame?.id]);

  const pendingOffer = offers.find((o) => o.status === 'pending' && o.user_id === currentUserId);
  const offerState = pendingOffer ? getWaitlistOfferState(pendingOffer.expires_at) : null;

  const handleClaimPotluck = async (itemId) => {
    if (!nextGame?.id) return;
    const { data, error } = await supabase.rpc('hg_potluck_manage', {
      p_game: nextGame.id,
      p_action: 'claim',
      p_data: { item_id: itemId, player_name: 'Member' },
    });
    if (!error && data?.ok) {
      setPotluck(data.items || []);
      setFeedback('Claimed Supply Item');
    }
  };

  const handleClaimOffer = async () => {
    if (!nextGame?.id || !pendingOffer) return;
    const { data, error } = await supabase.rpc('hg_waitlist_offer', {
      p_game: nextGame.id,
      p_action: 'claim',
      p_data: { offer_id: pendingOffer.id },
    });
    if (!error && data?.ok) {
      setOffers(data.offers || []);
      setFeedback('Promoted Seat Confirmed!');
    }
  };

  const handleSafetyPing = async () => {
    const msg = `Safe Check-In Ping: Playing A Friendly Poker Home Game In ${areaLabel || 'General Area'} (${groupName || 'Home Game'}). No Exact Address Shared Publicly.`;
    try {
      await navigator.clipboard.writeText(msg);
      setFeedback('Copied Safe Check-In Ping To Clipboard');
    } catch {
      setFeedback(msg);
    }
  };

  const handleSelfExit = async () => {
    if (!groupId || leaving) return;
    setLeaving(true);
    const { data, error } = await supabase.rpc('hg_member_self_exit', { p_group: groupId });
    setLeaving(false);
    if (!error && data?.ok) {
      setFeedback('Left Group And Cleared Future RSVPs & Private Roster Data');
    } else {
      setFeedback(error?.message || 'Unable To Leave Group');
    }
  };

  return (
    <section
      data-testid="home-game-player-phase3"
      style={{
        marginTop: 14,
        padding: 14,
        borderRadius: 12,
        background: '#081426',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        color: '#e2e8f0',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#7dd3fc' }}>
          {tHomeGame(locale, 'socialBadge')}
        </span>
        <div role="group" aria-label="Language" style={{ display: 'flex', gap: 4 }}>
          {['en', 'es', 'pt'].map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLocale(code)}
              style={{
                minHeight: 30,
                padding: '0 8px',
                borderRadius: 6,
                border: '1px solid rgba(56,189,248,0.4)',
                background: locale === code ? '#0284c7' : '#0c1d36',
                color: '#fff',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {dualTz?.differs && (
        <div style={{ padding: 8, marginBottom: 10, borderRadius: 8, background: '#0c1d36', fontSize: 12.5, color: '#93c5fd' }}>
          Room Time: <strong>{dualTz.roomLabel}</strong> · Your Device Time: <strong>{dualTz.viewerLabel}</strong>
        </div>
      )}

      {pendingOffer && offerState?.active && (
        <div style={{ padding: 10, marginBottom: 10, borderRadius: 8, background: 'rgba(2,132,199,0.2)', border: '1px solid #38bdf8' }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>Seat Opened For You — {offerState.label}</div>
          <button
            type="button"
            onClick={handleClaimOffer}
            style={{ marginTop: 6, minHeight: 38, padding: '0 14px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}
          >
            {tHomeGame(locale, 'claimOffer')}
          </button>
        </div>
      )}

      {potluck.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>{tHomeGame(locale, 'potluckTitle')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {potluck.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={Boolean(item.claimed_by)}
                onClick={() => handleClaimPotluck(item.id)}
                style={{
                  minHeight: 36,
                  padding: '0 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(56,189,248,0.35)',
                  background: item.claimed_by ? '#0f2744' : '#075985',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: item.claimed_by ? 'default' : 'pointer',
                }}
              >
                {item.label}: {item.claimed_name || 'Tap To Claim'}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          onClick={handleSafetyPing}
          style={{ minHeight: 38, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#e2e8f0', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
        >
          {tHomeGame(locale, 'safetyPing')}
        </button>
        <a
          href="/hub/bankroll-manager?source=home_game_session"
          style={{ display: 'inline-flex', alignItems: 'center', minHeight: 38, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, fontSize: 12.5, textDecoration: 'none' }}
        >
          Log Session In Bankroll Tracker
        </a>
        <a
          href="/hub/training?source=home_game_hand_review"
          style={{ display: 'inline-flex', alignItems: 'center', minHeight: 38, padding: '0 12px', borderRadius: 8, background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, fontSize: 12.5, textDecoration: 'none' }}
        >
          Review Tonight&apos;s Hand In JARVIS
        </a>
        {isMember && currentUserId && (
          <button
            type="button"
            disabled={leaving}
            onClick={handleSelfExit}
            style={{ minHeight: 38, padding: '0 12px', borderRadius: 8, background: 'transparent', color: '#fca5a5', border: '1px solid rgba(248,113,113,0.4)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
          >
            {tHomeGame(locale, 'leaveGroup')}
          </button>
        )}
      </div>

      {feedback && <div role="status" style={{ marginTop: 8, fontSize: 12.5, color: '#7dd3fc', fontWeight: 700 }}>{feedback}</div>}
    </section>
  );
}
