/**
 * PlayerPhase3Panel - Dynamically loaded (ssr: false) on public Home Game profiles & lineups.
 * Provides: EN/ES/PT switcher, Dual-Timezone Guard, Waitlist Auto-Offer Countdown & Claim,
 * Potluck Claim Checklist, Safe Check-In Ping, Bankroll & JARVIS Hand Review Handoffs,
 * One-Tap Member Self-Exit, and $0 Rake Social Compliance Badge.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { gameStart } from '../../lib/home-games/playerSchedule.mjs';
import { supabase } from '../../lib/supabase';
import {
  formatDualTimezone,
  getWaitlistOfferState,
  sanitizePublicHomeGameText,
  tHomeGame,
} from '../../lib/home-games/phase3Supercharge.mjs';
import {
  WAITLIST_MODES,
  consumePendingHomeIntent,
  createActionIdempotencyKey,
  savePendingHomeIntent,
  subscribeHomeGameLive,
  tPhase5,
} from '../../lib/home-games/phase5Upgrades.mjs';

export default function PlayerPhase3Panel({ groupId, nextGame, groupName, areaLabel, roomTimezone, currentUserId, isMember = false }) {
  const [locale, setLocale] = useState('en');
  const [potluck, setPotluck] = useState([]);
  const [offers, setOffers] = useState([]);
  const [responding, setResponding] = useState(false);
  const [now, setNow] = useState(Date.now);
  const request = useRef(null);
  const [trophies, setTrophies] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [reqOpen, setReqOpen] = useState(false);
  const [reqGameType, setReqGameType] = useState('NLH');
  const [reqStakes, setReqStakes] = useState('$1/$2');
  const [reqDay, setReqDay] = useState('Friday');
  const [reqNotes, setReqNotes] = useState('');
  const [feedback, setFeedback] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [policy, setPolicy] = useState(null);
  const [guests, setGuests] = useState([]);
  const [guestName, setGuestName] = useState('');
  const [rateLimited, setRateLimited] = useState(false);

  const viewerTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || roomTimezone || 'America/Chicago';
    } catch {
      return roomTimezone || 'America/Chicago';
    }
  }, [roomTimezone]);

  const dualTz = useMemo(() => {
    const start = gameStart(nextGame, roomTimezone);
    if (start === null) return null;
    return formatDualTimezone(start, nextGame.timezone || roomTimezone, viewerTz);
  }, [nextGame, roomTimezone, viewerTz]);

  useEffect(() => {
    setOffers([]);
    setResponding(false);
    setFeedback('');
    if (!currentUserId) return undefined;
    let active = true;
    const loadAll = () => {
      supabase.rpc('hg_player_trophies', { p_user: currentUserId }).then(({ data, error }) => {
        if (active && !error && data?.ok) setTrophies(data.trophies || []);
      }, () => {});
      supabase.rpc('hg_local_game_requests', { p_action: 'list', p_data: {} }).then(({ data, error }) => {
        if (active && !error && data?.ok) setMyRequests((data.requests || []).filter((r) => r.mine));
      }, () => {});
      if (groupId) {
        supabase.rpc('hg_group_policy', { p_group: groupId, p_action: 'read', p_data: {} }).then(({ data, error }) => {
          if (active && !error && data?.group_id) setPolicy(data);
        }, () => {});
      }
      if (nextGame?.id) {
        supabase.rpc('hg_potluck_manage', { p_game: nextGame.id, p_action: 'list', p_data: {} }).then(({ data, error }) => {
          if (active && !error && data?.ok) setPotluck(data.items || []);
        }, () => {});
        supabase.rpc('hg_waitlist_offer', { p_game: nextGame.id, p_action: 'read', p_data: {} }).then(({ data, error }) => {
          if (active && !error && data?.ok) {
            setNow(Date.now());
            setOffers(data.offers || []);
          }
        }, () => {});
        supabase.rpc('hg_guest_sponsor_manage', { p_game: nextGame.id, p_action: 'list', p_data: {} }).then(({ data, error }) => {
          if (active && !error && data?.guests) setGuests(data.guests || []);
        }, () => {});
      }
    };
    loadAll();
    const restored = consumePendingHomeIntent();
    if (active && restored && (restored.seatEvent === nextGame?.id || restored.slug === groupId)) {
      setFeedback('Welcome Back. Your Selected Seat Action Is Ready.');
    }
    const unsub = nextGame?.id ? subscribeHomeGameLive(supabase, nextGame.id, () => { if (active) loadAll(); }) : () => {};
    return () => {
      active = false;
      request.current = null;
      unsub();
    };
  }, [currentUserId, groupId, nextGame?.id]);

  const handleAckRules = async () => {
    if (!groupId) return;
    setRateLimited(false);
    const idempotency_key = createActionIdempotencyKey('ack_rules', groupId, currentUserId);
    const { data, error } = await supabase.rpc('hg_group_policy', { p_group: groupId, p_action: 'acknowledge_rules', p_data: { idempotency_key } });
    if (error?.status === 429) { setRateLimited(true); return; }
    if (!error && data?.group_id) {
      setPolicy(data);
      setFeedback(tPhase5('Rules Acknowledged', locale));
    }
  };

  const handleAddGuest = async () => {
    if (!nextGame?.id || !guestName.trim()) return;
    setRateLimited(false);
    const idempotency_key = createActionIdempotencyKey('add_guest', nextGame.id, currentUserId);
    const { data, error } = await supabase.rpc('hg_guest_sponsor_manage', {
      p_game: nextGame.id,
      p_action: 'add',
      p_data: { guest_name: sanitizePublicHomeGameText(guestName.trim()), idempotency_key },
    });
    if (error?.status === 429) { setRateLimited(true); return; }
    if (!error && data?.guests) {
      setGuests(data.guests);
      setGuestName('');
      setFeedback('Registered +1 Guest Under Your Sponsorship');
    }
  };

  const handleCancelGuest = async (id) => {
    if (!nextGame?.id) return;
    const { data, error } = await supabase.rpc('hg_guest_sponsor_manage', {
      p_game: nextGame.id,
      p_action: 'cancel',
      p_data: { id },
    });
    if (!error && data?.guests) {
      setGuests(data.guests);
      setFeedback('Cancelled Sponsored +1 Guest');
    }
  };

  const pendingOffer = offers.find((o) => o.status === 'pending' && o.user_id === currentUserId);
  const offerState = pendingOffer ? getWaitlistOfferState(pendingOffer.expires_at, now) : null;
  useEffect(() => {
    if (!offerState?.active) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNow(Date.now());
    }, 1000);
    const onVisibilityTick = () => {
      if (typeof document !== 'undefined' && !document.hidden && document.visibilityState !== 'hidden') {
        setNow(Date.now());
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityTick);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityTick);
      }
    };
  }, [offerState?.active]);

  const handleClaimPotluck = async (item) => {
    if (!nextGame?.id) return;
    const isMine = item.claimed_by && item.claimed_by === currentUserId;
    const { data, error } = await supabase.rpc('hg_potluck_manage', {
      p_game: nextGame.id,
      p_action: isMine ? 'unclaim' : 'claim',
      p_data: isMine ? { item_id: item.id } : { item_id: item.id, player_name: 'Member' },
    });
    if (!error && data?.ok) {
      setPotluck(data.items || []);
      setFeedback(isMine ? 'Released Supply Item' : 'Claimed Supply Item');
    }
  };

  const handleRespondOffer = async (action) => {
    if (!nextGame?.id || !pendingOffer || request.current) return;
    const token = {};
    request.current = token;
    setResponding(true);
    setFeedback('');
    try {
      const { data, error } = await supabase.rpc('hg_waitlist_offer', {
        p_game: nextGame.id,
        p_action: action,
        p_data: { offer_id: pendingOffer.id, idempotency_key: createActionIdempotencyKey(`offer_${action}`, nextGame.id, currentUserId) },
      });
      if (request.current !== token) return;
      if (data?.expired || ['OFFER_UNAVAILABLE', 'RSVPS_CLOSED', 'GAME_UNAVAILABLE'].includes(error?.message)) {
        setOffers([]);
        setFeedback('This Seat Offer Is No Longer Available. Check The Lineup.');
      } else if (error || !data?.ok) {
        setFeedback('Could Not Verify Your Response. Check The Lineup Before Retrying.');
      } else {
        setOffers(data.offers || []);
        setFeedback(action === 'decline' ? 'Seat Offer Declined.'
          : data.ready ? 'Ready To Play. Waiting For Host Admission.' : 'Seat Confirmed.');
      }
    } catch {
      if (request.current === token) setFeedback('Connection Lost. Check The Lineup Before Retrying.');
    } finally {
      if (request.current === token) {
        request.current = null;
        setResponding(false);
      }
    }
  };

  const handleCreateLocalRequest = async () => {
    const parts = String(areaLabel || '').split(',').map((s) => s.trim());
    const city = parts[0] || 'Local Area';
    const state = parts[1] || 'US';
    const { data, error } = await supabase.rpc('hg_local_game_requests', {
      p_action: 'create',
      p_data: { city, state, game_type: reqGameType, stakes: reqStakes, preferred_day: reqDay, notes: sanitizePublicHomeGameText(reqNotes) },
    });
    if (!error && data?.ok) {
      setReqNotes('');
      setReqOpen(false);
      setFeedback('Posted Local Game Request (Server PII Sanitized)');
      supabase.rpc('hg_local_game_requests', { p_action: 'list', p_data: {} }).then(({ data: listData, error: listErr }) => {
        if (!listErr && listData?.ok) setMyRequests((listData.requests || []).filter((r) => r.mine));
      }, () => {});
    }
  };

  const handleCloseLocalRequest = async (requestId) => {
    const { data, error } = await supabase.rpc('hg_local_game_requests', {
      p_action: 'close',
      p_data: { request_id: requestId },
    });
    if (!error && data?.ok) {
      setMyRequests((prev) => prev.filter((r) => r.id !== requestId));
      setFeedback('Closed Local Game Request');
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

      {pendingOffer && !offerState?.active && <div role="status">Seat Offer Expired.</div>}
      {pendingOffer && offerState?.active && (
        <div style={{ padding: 10, marginBottom: 10, borderRadius: 8, background: 'rgba(2,132,199,0.2)', border: '1px solid #38bdf8' }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>Seat Opened For You - {offerState.label}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={responding}
              onClick={() => handleRespondOffer('claim')}
              style={{ minHeight: 38, padding: '0 14px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}
            >
              {tHomeGame(locale, 'claimOffer')}
            </button>
            <button
              type="button"
              disabled={responding}
              onClick={() => handleRespondOffer('decline')}
              style={{ minHeight: 38, padding: '0 12px', borderRadius: 8, background: 'transparent', color: '#cbd5e1', border: '1px solid rgba(148,163,184,0.45)', fontWeight: 700, cursor: 'pointer' }}
            >
              Pass Seat
            </button>
          </div>
        </div>
      )}

      {trophies.length > 0 && (
        <div style={{ marginBottom: 10, padding: 8, borderRadius: 8, background: '#0c1d36', fontSize: 12 }}>
          <strong style={{ color: '#7dd3fc' }}>Your Home Games Trophy Shelf:</strong>{' '}
          {trophies.slice(0, 5).map((t) => t.title).join(' · ')}
        </div>
      )}

      {potluck.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>{tHomeGame(locale, 'potluckTitle')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {potluck.map((item) => {
              const isMine = item.claimed_by && item.claimed_by === currentUserId;
              const disabled = Boolean(item.claimed_by) && !isMine;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleClaimPotluck(item)}
                  style={{
                    minHeight: 36,
                    padding: '0 10px',
                    borderRadius: 8,
                    border: '1px solid rgba(56,189,248,0.35)',
                    background: isMine ? '#0284c7' : item.claimed_by ? '#0f2744' : '#075985',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: disabled ? 'default' : 'pointer',
                  }}
                >
                  {item.label}: {isMine ? 'You (Tap To Unclaim)' : item.claimed_name || 'Tap To Claim'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {currentUserId && (
        <div style={{ marginBottom: 10 }}>
          <button
            type="button"
            onClick={() => setReqOpen((v) => !v)}
            style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, background: '#0c1d36', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.35)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
          >
            {reqOpen ? 'Hide Local Game Request' : 'Post Local Game Request'}
          </button>
          {reqOpen && (
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <input type="text" value={reqGameType} onChange={(e) => setReqGameType(e.target.value)} placeholder="Game Type" style={{ width: 90, minHeight: 36, padding: '0 8px', borderRadius: 6, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }} />
              <input type="text" value={reqStakes} onChange={(e) => setReqStakes(e.target.value)} placeholder="Stakes" style={{ width: 90, minHeight: 36, padding: '0 8px', borderRadius: 6, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }} />
              <input type="text" value={reqDay} onChange={(e) => setReqDay(e.target.value)} placeholder="Preferred Day" style={{ width: 110, minHeight: 36, padding: '0 8px', borderRadius: 6, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }} />
              <input type="text" value={reqNotes} onChange={(e) => setReqNotes(e.target.value)} placeholder="General Area Notes Only" style={{ flex: '1 1 160px', minHeight: 36, padding: '0 8px', borderRadius: 6, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }} />
              <button type="button" onClick={handleCreateLocalRequest} style={{ minHeight: 36, padding: '0 12px', borderRadius: 6, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
                Post Request
              </button>
            </div>
          )}
          {myRequests.length > 0 && (
            <div style={{ marginTop: 6, fontSize: 12, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {myRequests.slice(0, 3).map((r) => (
                <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 6, background: '#0c1d36' }}>
                  {r.game_type} ({r.stakes}) {r.preferred_day}
                  <button type="button" onClick={() => handleCloseLocalRequest(r.id)} style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer', fontWeight: 700 }}>
                    Close
                  </button>
                </span>
              ))}
            </div>
          )}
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
          Review Tonight&apos;S Hand In JARVIS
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

      {policy && (
        <div style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: '#0c1d36', border: '1px solid rgba(56,189,248,0.28)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 4 }}>
            {tPhase5('Club Policies & House Rules', locale)} (V{policy.rules_version || 1})
          </div>
          <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 6 }}>
            Waitlist Rule: {(WAITLIST_MODES.find((m) => m.id === policy.waitlist_priority_mode) || WAITLIST_MODES[0]).label} | No-Show Grace: {policy.noshow_grace_minutes || 20} Min
          </div>
          {policy.rules_summary && (
            <div style={{ fontSize: 12, color: '#e2e8f0', marginBottom: 6 }}>{policy.rules_summary}</div>
          )}
          {policy.acknowledged ? (
            <span style={{ fontSize: 12, color: '#7dd3fc', fontWeight: 700 }}>{tPhase5('Rules Acknowledged', locale)}</span>
          ) : (
            <button type="button" onClick={handleAckRules} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              {tPhase5('Acknowledge House Rules', locale)}
            </button>
          )}
        </div>
      )}

      {currentUserId && nextGame?.id && isMember && (
        <div style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: '#0c1d36', border: '1px solid rgba(56,189,248,0.25)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#93c5fd', marginBottom: 6 }}>
            {tPhase5('Sponsor A +1 Guest', locale)}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Guest First Name Or Nickname"
              style={{ flex: '1 1 160px', minHeight: 40, padding: '0 10px', borderRadius: 8, background: '#050d1a', color: '#fff', border: '1px solid rgba(148,163,184,0.35)' }}
            />
            <button type="button" onClick={handleAddGuest} style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
              Add +1 Guest
            </button>
          </div>
          {guests.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 12 }}>
              {guests.map((g) => (
                <span key={g.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 6, background: '#071426' }}>
                  {g.guest_name} ({g.status})
                  {g.sponsor_user_id === currentUserId && (
                    <button type="button" onClick={() => handleCancelGuest(g.id)} style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer', fontWeight: 700 }}>
                      Remove
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {!currentUserId && nextGame?.id && (
        <div style={{ marginBottom: 10 }}>
          <a
            href="/auth/login"
            onClick={() => savePendingHomeIntent({ slug: groupId || '', seatEvent: nextGame.id, action: 'claim' })}
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 12px', borderRadius: 8, background: '#0284c7', color: '#fff', fontWeight: 700, fontSize: 12.5, textDecoration: 'none' }}
          >
            Sign In To Claim This Seat
          </a>
        </div>
      )}

      {rateLimited && (
        <div role="alert" style={{ marginBottom: 8, fontSize: 12, color: '#fca5a5', fontWeight: 700 }}>
          {tPhase5('Too Many Requests. Wait A Moment And Retry.', locale)}
        </div>
      )}

      {feedback && <div role="status" aria-live="polite" style={{ marginTop: 8, fontSize: 12.5, color: '#7dd3fc', fontWeight: 700 }}>{feedback}</div>}
    </section>
  );
}
