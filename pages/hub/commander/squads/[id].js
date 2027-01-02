/**
 * Squad Detail Page
 * View and manage a specific squad
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { extractSquadFromPayload } from '../../../../src/lib/commander/squadHelpers.mjs';
import { normalizeSquadRecord } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';
import {
  ChevronLeft,
  Users,
  MapPin,
  Clock,
  Copy,
  Check,
  X,
  Loader2,
  UserPlus,
  Play,
  Trash2,
  AlertCircle,
  AlertTriangle,
  Share2
} from 'lucide-react';

function isConfirmedMember(member) {
  return ['confirmed', 'joined', 'accepted', 'active'].includes(
    String(member?.status || member?.member_status || '').toLowerCase()
  );
}

function MemberCard({ member, leaderId, onRemove, canRemove }) {
  const statusColors = {
    confirmed: 'bg-[#F4F8FF]/10 text-[#F4F8FF]',
    joined: 'bg-[#F4F8FF]/10 text-[#F4F8FF]',
    accepted: 'bg-[#F4F8FF]/10 text-[#F4F8FF]',
    active: 'bg-[#F4F8FF]/10 text-[#F4F8FF]',
    pending: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    invited: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    declined: 'bg-[#EF4444]/10 text-[#EF4444]'
  };

  const memberIdentity = member.player_id || member.user_id || member.id;
  const memberIsLeader = Boolean(
    member.is_leader
    || (leaderId && memberIdentity && String(memberIdentity) === String(leaderId))
  );
  const avatarUrl = member.avatar_url || member.profiles?.avatar_url || null;
  const displayName = member.display_name || member.profiles?.display_name || 'Player';
  const statusKey = String(member.status || member.member_status || 'pending').toLowerCase();

  return (
    <div className="flex items-center justify-between p-3 bg-[#132240] rounded-lg border border-[#445E77]">
      <div className="flex items-center gap-3">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" style={{ borderRadius: '50%' }} />
        ) : (
          <div className="w-10 h-10 rounded-full bg-[#22D3EE]/10 flex items-center justify-center">
            <Users className="w-5 h-5 text-[#22D3EE]" />
          </div>
        )}
        <div>
          <p className="font-medium text-white">
            {displayName}
            {memberIsLeader && (
              <span className="ml-2 text-xs text-[#22D3EE] font-normal">(Leader)</span>
            )}
          </p>
          <span className={`text-xs px-2 py-0.5 rounded capitalize ${statusColors[statusKey] || statusColors.pending}`}>
            {statusKey}
          </span>
        </div>
      </div>
      {canRemove && !memberIsLeader && memberIdentity && (
        <button
          type="button"
          aria-label={`Remove ${displayName}`}
          onClick={() => onRemove(memberIdentity, displayName)}
          className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center text-[#9FB3C8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export default function SquadDetailPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const rawId = Array.isArray(router.query.id) ? router.query.id[0] : router.query.id;
  const squadId = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : '';

  const [loading, setLoading] = useState(true);
  const [rawSquad, setRawSquad] = useState(null);
  const [userId, setUserId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);

  const authRedirectPath = squadId
    ? `/hub/commander/squads/${encodeURIComponent(squadId)}`
    : '/hub/commander/squads';
  const { user: authUser, checking: authChecking } = useRequireAuth(authRedirectPath);
  useTrainingBus('squad-detail');

  const viewerId = authUser?.id || userId || null;

  const squad = useMemo(() => {
    if (!rawSquad) return null;
    const rawMembers = Array.isArray(rawSquad.members)
      ? rawSquad.members
      : (Array.isArray(rawSquad.commander_waitlist_group_members) ? rawSquad.commander_waitlist_group_members : []);
    return normalizeSquadRecord({ ...rawSquad, members: rawMembers }, viewerId);
  }, [rawSquad, viewerId]);

  const resolveBearerToken = useCallback(async () => {
    const fresh = await getFreshAccessToken().catch(() => null);
    return fresh || getAccessToken() || null;
  }, []);

  const showTransientError = useCallback((msg) => {
    setError(msg);
    setTimeout(() => setError(null), 4000);
  }, []);

  const fetchSquad = useCallback(async (maybeSignal) => {
    if (!squadId) return;
    const signal = (typeof AbortSignal !== 'undefined' && maybeSignal instanceof AbortSignal)
      ? maybeSignal
      : undefined;
    try {
      const token = await resolveBearerToken();
      const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}`, {
        ...(signal ? { signal } : {}),
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (signal?.aborted) return;

      const extracted = extractSquadFromPayload(data) || data?.data?.squad || data?.squad || null;
      if (res.ok && data?.success && extracted) {
        setRawSquad(extracted);
        setError(null);
      } else {
        setError(data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Squad Not Found');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.warn('Fetch squad failed:', err);
      setError('Failed To Load Squad');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [squadId, resolveBearerToken]);

  useEffect(() => {
    if (authUser?.id) setUserId(String(authUser.id));
    if (!router.isReady || !squadId || authChecking) return undefined;
    const controller = new AbortController();
    setLoading(true);
    fetchSquad(controller.signal);
    return () => controller.abort();
  }, [router.isReady, squadId, authChecking, authUser?.id, fetchSquad]);

  // Realtime listener - live updates for squads/[id].js
  useEffect(() => {
    if (!router.isReady || !squadId) return undefined;
    const ch = supabase
      .channel(`squad:${squadId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist_group_members', filter: `group_id=eq.${squadId}` }, () => { fetchSquad(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist_groups', filter: `id=eq.${squadId}` }, () => { fetchSquad(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [router.isReady, squadId, fetchSquad]);

  async function handleCopyCode() {
    if (!squad?.invite_code) return;
    try {
      await navigator.clipboard.writeText(squad.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  }

  async function handleShare() {
    if (!squad?.invite_code) {
      showTransientError('Invite Code Unavailable For This Squad');
      return;
    }

    const shareUrl = `${window.location.origin}/hub/commander/squads/join/${encodeURIComponent(squad.invite_code)}`;
    const venueLabel = squad.venue_name || squad.poker_venues?.name || 'Poker Room';
    const shareData = {
      title: squad.name || 'Join My Squad',
      text: `Join My Poker Squad For ${squad.stakes || ''} ${(squad.game_type || 'NLH').toUpperCase()} At ${venueLabel}!`,
      url: shareUrl,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.warn('Share failed:', err);
    }
  }

  async function handleJoinWaitlist() {
    if (!squad || !squadId) return;

    setActionLoading(true);
    setError(null);
    try {
      const token = await resolveBearerToken();
      const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        busEmit.dataMutated('squads');
        fetchSquad();
      } else {
        showTransientError(data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Failed To Join Waitlist');
      }
    } catch (err) {
      console.warn('Join waitlist failed:', err);
      showTransientError('Failed To Join Waitlist');
    } finally {
      setActionLoading(false);
    }
  }

  function requestRemoveMember(memberId, memberName = 'This Member') {
    if (!memberId || !squadId) return;
    setConfirmModal({
      title: 'Remove Squad Member',
      message: `Remove ${memberName} From The Squad?`,
      confirmLabel: 'Remove Member',
      onConfirm: async () => {
        setConfirmModal(null);
        setActionLoading(true);
        try {
          const token = await resolveBearerToken();
          const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}/members/${encodeURIComponent(String(memberId))}`, {
            method: 'DELETE',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            showTransientError(data?.error?.message || 'Failed To Remove Member');
            return;
          }
          busEmit.dataMutated('squads');
          fetchSquad();
        } catch (err) {
          console.warn('Remove member failed:', err);
          showTransientError('Failed To Remove Member');
        } finally {
          setActionLoading(false);
        }
      },
    });
  }

  function requestDisbandSquad() {
    if (!squadId) return;
    setConfirmModal({
      title: 'Disband Squad',
      message: 'Disband This Squad Permanently? This Action Cannot Be Undone.',
      confirmLabel: 'Disband Squad',
      onConfirm: async () => {
        setConfirmModal(null);
        setActionLoading(true);
        try {
          const token = await resolveBearerToken();
          const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ player_id: viewerId }),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            showTransientError(data?.error?.message || 'Failed To Disband Squad');
            return;
          }
          busEmit.dataMutated('squads');
          router.push('/hub/commander/squads');
        } catch (err) {
          console.warn('Disband failed:', err);
          showTransientError('Failed To Disband Squad');
        } finally {
          setActionLoading(false);
        }
      },
    });
  }

  async function handleRespondInvitation(decision) {
    if (!squadId || actionLoading) return;
    const isAccept = decision === 'accept';
    const endpoint = isAccept
      ? `/api/commander/squads/${encodeURIComponent(squadId)}/join`
      : `/api/commander/squads/${encodeURIComponent(squadId)}/decline`;

    setActionLoading(true);
    setError(null);
    try {
      const token = await resolveBearerToken();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        showTransientError(
          data?.error?.message
          || (typeof data?.error === 'string' ? data.error : '')
          || (isAccept ? 'Failed To Accept Squad Invitation' : 'Failed To Decline Squad Invitation')
        );
        return;
      }
      busEmit.dataMutated('squads');
      await fetchSquad();
    } catch (err) {
      console.warn('Respond squad invitation failed:', err);
      showTransientError(isAccept ? 'Failed To Accept Squad Invitation' : 'Failed To Decline Squad Invitation');
    } finally {
      setActionLoading(false);
    }
  }

  function requestLeaveSquad() {
    if (!squadId) return;
    setConfirmModal({
      title: 'Leave Squad',
      message: 'Leave This Squad And Release Your Spot?',
      confirmLabel: 'Leave Squad',
      onConfirm: async () => {
        setConfirmModal(null);
        setActionLoading(true);
        try {
          const token = await resolveBearerToken();
          const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}/leave`, {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            showTransientError(data?.error?.message || 'Failed To Leave Squad');
            return;
          }
          busEmit.dataMutated('squads');
          router.push('/hub/commander/squads');
        } catch (err) {
          console.warn('Leave failed:', err);
          showTransientError('Failed To Leave Squad');
        } finally {
          setActionLoading(false);
        }
      },
    });
  }

  const pageHead = (
    <SEOHead
      title="Squad Details"
      description="Smarter.Poker - The Future Of The Game."
      noindex={true}
    />
  );

  if (loading) {
    return (
      <>
        {pageHead}
        <div className="cmd-page flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
        </div>
      </>
    );
  }

  if (error && !squad) {
    return (
      <>
        {pageHead}
        <div className="cmd-page">
          <header className="cmd-header-bar">
            <div className="max-w-lg mx-auto px-4 py-3">
              <h1 className="text-lg font-bold text-white">{t('squad_detail_title')}</h1>
            </div>
          </header>
          <main className="max-w-lg mx-auto px-4 py-12 text-center">
            <AlertCircle className="w-12 h-12 text-[#EF4444] mx-auto mb-4" />
            <h2 className="text-xl font-bold text-white mb-2">Squad Not Found</h2>
            <p className="text-[#9FB3C8] mb-4">{error}</p>
            <button
              type="button"
              onClick={() => router.push('/hub/commander/squads')}
              className="cmd-btn cmd-btn-primary"
            >
              Back To Squads
            </button>
          </main>
        </div>
      </>
    );
  }

  const members = squad?.members || squad?.commander_waitlist_group_members || [];
  const confirmedCount = members.filter(isConfirmedMember).length;
  const squadStatus = squad?.status || squad?.group_status || 'forming';
  const leaderId = squad?.leader_id || squad?.created_by || null;
  const isLeader = Boolean(squad?.is_leader || (viewerId && leaderId && String(leaderId) === String(viewerId)));
  const viewerMember = members.find(
    (m) => viewerId && String(m.player_id || m.user_id || m.id) === String(viewerId)
  ) || null;
  const isMember = Boolean(viewerMember);
  const hasPendingInvitation = Boolean(
    viewerMember
    && !isLeader
    && (
      String(viewerMember.status || '').toLowerCase() === 'pending'
      || String(viewerMember.status || '').toLowerCase() === 'invited'
      || String(viewerMember.member_status || '').toLowerCase() === 'invited'
      || String(viewerMember.member_status || '').toLowerCase() === 'pending'
    )
  );
  const canJoinWaitlist = squadStatus === 'forming' && confirmedCount >= 2;
  const hasInviteCode = Boolean(squad?.invite_code);

  const statusColors = {
    forming: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    submitted: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    waiting: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    called: 'bg-[#F4F8FF]/10 text-[#F4F8FF]',
    seated: 'bg-[#F4F8FF]/10 text-[#F4F8FF]',
    expired: 'bg-[#445E77]/10 text-[#8FA6BE]',
    cancelled: 'bg-[#445E77]/10 text-[#8FA6BE]',
  };

  return (
    <CommanderPageShell>
    <>
      {pageHead}

      <div className="cmd-page">
        {/* Error Banner */}
        {error && (
          <div role="alert" className="fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center text-white font-medium bg-[#EF4444]">
            {error}
          </div>
        )}

        {/* Header */}
        <div className="cmd-back-row">
          <button
            type="button"
            className="cmd-back-link"
            onClick={() => router.push('/hub/commander/squads')}
          >
            <ChevronLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar sticky top-0 z-40">
          <div className="max-w-lg mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div>
                  <h1 className="text-xl font-bold text-white">{squad?.name || t('squad_detail_title')}</h1>
                  <span className={`text-xs px-2 py-0.5 rounded capitalize ${statusColors[squadStatus] || statusColors.forming}`}>
                    {squadStatus}
                  </span>
                </div>
              </div>
              {hasInviteCode && (
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share Squad Invite"
                  className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center hover:bg-[#132240] rounded-lg transition-colors"
                >
                  <Share2 className="w-5 h-5 text-[#9FB3C8]" />
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>

          {/* Game Info */}
          <div className="cmd-panel p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-2xl font-bold text-white">
                  {squad?.stakes} {squad?.game_type?.toUpperCase()}
                </p>
                <p className="text-[#9FB3C8] flex items-center gap-1 mt-1">
                  <MapPin className="w-4 h-4" />
                  {squad?.venue_name || squad?.poker_venues?.name || 'Poker Room'}
                </p>
              </div>
              {squad?.position && (squadStatus === 'waiting' || squadStatus === 'submitted') && (
                <div className="text-right">
                  <p className="text-2xl font-bold text-[#22D3EE]">#{squad.position}</p>
                  <p className="text-sm text-[#9FB3C8]">In Line</p>
                </div>
              )}
            </div>

            {squad?.estimated_wait && (squadStatus === 'waiting' || squadStatus === 'submitted') && (
              <div className="flex items-center gap-2 mt-3 text-sm text-[#9FB3C8]">
                <Clock className="w-4 h-4" />
                Estimated Wait: {squad.estimated_wait} Min
              </div>
            )}
          </div>

          {/* Invite Code */}
          {squadStatus === 'forming' && hasInviteCode && (
            <div className="bg-[#22D3EE]/5 rounded-xl p-4">
              <p className="text-sm text-[#9FB3C8] mb-2">Share This Code With Friends</p>
              <div className="flex items-center gap-3">
                <div className="flex-1 bg-[#0D192E] rounded-lg px-4 py-3 font-mono text-xl text-center text-white border border-[#445E77]">
                  {squad.invite_code}
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  aria-label="Copy Invite Code"
                  className="cmd-btn cmd-btn-primary min-h-[44px] min-w-[44px] p-3 flex items-center justify-center"
                >
                  {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
            </div>
          )}

          {/* Members */}
          <section>
            <h2 className="font-semibold text-white mb-3 flex items-center gap-2">
              <Users className="w-5 h-5 text-[#22D3EE]" />
              Members ({confirmedCount}/{members.length})
            </h2>
            <div className="space-y-2">
              {members.map((member, index) => (
                <MemberCard
                  key={member.id || member.player_id || member.user_id || index}
                  member={member}
                  leaderId={leaderId}
                  canRemove={isLeader && squadStatus === 'forming'}
                  onRemove={requestRemoveMember}
                />
              ))}
            </div>

            {isLeader && squadStatus === 'forming' && hasInviteCode && (
              <button
                type="button"
                onClick={handleShare}
                className="w-full mt-3 py-3 border-2 border-dashed border-[#445E77] text-[#9FB3C8] rounded-xl hover:border-[#22D3EE] hover:text-[#22D3EE] transition-colors flex items-center justify-center gap-2"
              >
                <UserPlus className="w-5 h-5" />
                Invite More Friends
              </button>
            )}
          </section>

          {/* Actions */}
          <div className="space-y-3">
            {/* Join Waitlist Button - for leader when confirmed threshold reached */}
            {isLeader && squadStatus === 'forming' && canJoinWaitlist && (
              <button
                type="button"
                onClick={handleJoinWaitlist}
                disabled={actionLoading}
                className="w-full h-14 bg-[#0369A1] text-white text-lg font-semibold rounded-xl hover:bg-[#075985] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {actionLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Play className="w-5 h-5" />
                    Join Waitlist Now
                  </>
                )}
              </button>
            )}

            {/* Waiting for confirmations message */}
            {isLeader && squadStatus === 'forming' && !canJoinWaitlist && (
              <div className="bg-[#22D3EE]/10 rounded-xl p-4 text-center">
                <p className="text-[#22D3EE] font-medium">
                  Waiting For {Math.max(1, members.length - confirmedCount)}{' '}
                  {Math.max(1, members.length - confirmedCount) === 1 ? 'Member' : 'Members'} To Confirm
                </p>
                <p className="text-sm text-[#9FB3C8] mt-1">
                  Need At Least 2 Confirmed Members To Join Waitlist
                </p>
              </div>
            )}

            {/* Invited / Pending Member Accept & Decline Controls */}
            {hasPendingInvitation && (
              <div
                data-testid="squad-pending-invitation-actions"
                className="cmd-panel p-4 space-y-3 border border-[#1054AE]"
              >
                <p className="text-sm font-semibold text-[#F2F7FF]">
                  You Have Been Invited To Join This Waitlist Squad
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="accept-squad-invitation-btn"
                    disabled={actionLoading}
                    onClick={() => handleRespondInvitation('accept')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0369A1] hover:bg-[#075985] text-[#F2F7FF] text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    {actionLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Accept Invitation</span>
                  </button>
                  <button
                    type="button"
                    data-testid="decline-squad-invitation-btn"
                    disabled={actionLoading}
                    onClick={() => handleRespondInvitation('decline')}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0D192E] hover:bg-[#EF4444]/15 border border-[#EF4444] text-[#EF4444] text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    <span>Decline</span>
                  </button>
                </div>
              </div>
            )}

            {/* Leave Squad Button - for confirmed non-leaders */}
            {isMember && !isLeader && !hasPendingInvitation && squadStatus === 'forming' && (
              <button
                type="button"
                onClick={requestLeaveSquad}
                disabled={actionLoading}
                className="cmd-btn cmd-btn-secondary w-full min-h-[44px] h-12"
              >
                Leave Squad
              </button>
            )}

            {/* Disband Squad Button - for leader only */}
            {isLeader && squadStatus === 'forming' && (
              <button
                type="button"
                onClick={requestDisbandSquad}
                disabled={actionLoading}
                className="w-full h-12 border border-[#EF4444] text-[#EF4444] font-medium rounded-xl hover:bg-[#EF4444]/5 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Disband Squad
              </button>
            )}
          </div>

          {/* Squad Settings Info */}
          {squad && (
            <section className="bg-[#0D192E] rounded-xl p-4">
              <h3 className="font-medium text-white mb-2">Squad Preferences</h3>
              <ul className="space-y-2 text-sm text-[#9FB3C8]">
                <li className="flex items-center justify-between">
                  <span>Prefer Same Table</span>
                  <span className={squad.prefer_same_table !== false ? 'text-[#F4F8FF]' : 'text-[#9FB3C8]'}>
                    {squad.prefer_same_table !== false ? 'Yes' : 'No'}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Accept Split Seating</span>
                  <span className={squad.accept_split ? 'text-[#F4F8FF]' : 'text-[#9FB3C8]'}>
                    {squad.accept_split ? 'Yes' : 'No'}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Max Squad Size</span>
                  <span>{squad.max_size || 6}</span>
                </li>
              </ul>
            </section>
          )}
        </main>

        {/* Non-Blocking Styled Confirmation Modal */}
        {confirmModal && (
          <div
            className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="squad-confirm-modal-title"
            onClick={() => !actionLoading && setConfirmModal(null)}
          >
            <div
              className="w-full max-w-md cmd-panel p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="w-11 h-11 bg-[#EF4444]/10 rounded-full flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
                </div>
                <h2 id="squad-confirm-modal-title" className="text-lg font-bold text-white">
                  {confirmModal.title}
                </h2>
              </div>
              <p className="text-sm text-[#BDD0E2] mb-6">
                {confirmModal.message}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setConfirmModal(null)}
                  className="cmd-btn cmd-btn-secondary flex-1 h-11 justify-center"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={confirmModal.onConfirm}
                  className="cmd-btn cmd-btn-danger flex-1 h-11 justify-center"
                >
                  {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : confirmModal.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
    </CommanderPageShell>
  );
}

SquadDetailPage.getLayout = commanderPageLayout;
