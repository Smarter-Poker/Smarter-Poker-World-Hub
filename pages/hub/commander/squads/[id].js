/**
 * Squad Detail Page
 * View and manage a specific squad
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import { extractSquadFromPayload } from '../../../../src/lib/commander/squadHelpers.mjs';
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
  Share2
} from 'lucide-react';

function MemberCard({ member, onRemove, canRemove }) {
  const statusColors = {
    confirmed: 'bg-[#10B981]/10 text-[#10B981]',
    pending: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    declined: 'bg-[#EF4444]/10 text-[#EF4444]'
  };

  return (
    <div className="flex items-center justify-between p-3 bg-[#132240] rounded-lg border border-[#445E77]">
      <div className="flex items-center gap-3">
        {member.profiles?.avatar_url ? (
          <img src={member.profiles.avatar_url} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" style={{ borderRadius: '50%' }} />
        ) : (
          <div className="w-10 h-10 rounded-full bg-[#22D3EE]/10 flex items-center justify-center">
            <Users className="w-5 h-5 text-[#22D3EE]" />
          </div>
        )}
        <div>
          <p className="font-medium text-white">
            {member.profiles?.display_name || 'Player'}
            {member.is_leader && (
              <span className="ml-2 text-xs text-[#22D3EE] font-normal">(Leader)</span>
            )}
          </p>
          <span className={`text-xs px-2 py-0.5 rounded ${statusColors[member.status] || statusColors.pending}`}>
            {member.status || 'pending'}
          </span>
        </div>
      </div>
      {canRemove && !member.is_leader && (
        <button
          type="button"
          onClick={() => onRemove(member.player_id)}
          className="p-2 text-[#9FB3C8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export default function SquadDetailPage() {
  const router = useRouter();
  const rawId = Array.isArray(router.query.id) ? router.query.id[0] : router.query.id;
  const squadId = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : '';

  const [loading, setLoading] = useState(true);
  const [squad, setSquad] = useState(null);
  const [userId, setUserId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  const authRedirectPath = squadId
    ? `/hub/commander/squads/${encodeURIComponent(squadId)}`
    : '/hub/commander/squads';
  const { user: authUser, checking: authChecking } = useRequireAuth(authRedirectPath);
  useTrainingBus('squad-detail');

  const resolveBearerToken = useCallback(async () => {
    const fresh = await getFreshAccessToken().catch(() => null);
    return fresh || getAccessToken() || null;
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

      const normalized = extractSquadFromPayload(data);
      if (res.ok && data?.success && normalized) {
        setSquad(normalized);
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
    if (!squad) return;
    const shareUrl = squad.invite_code
      ? `${window.location.origin}/hub/commander/squads/join/${encodeURIComponent(squad.invite_code)}`
      : `${window.location.origin}/hub/commander/squads/${encodeURIComponent(squadId)}`;
    const shareData = {
      title: squad.name || 'Join My Squad',
      text: `Join my poker squad for ${squad.stakes} ${squad.game_type?.toUpperCase()}${squad.poker_venues?.name ? ` at ${squad.poker_venues.name}` : ''}!`,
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
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Failed To Join Waitlist';
        setError(msg);
        setTimeout(() => setError(null), 4000);
      }
    } catch (err) {
      console.warn('Join waitlist failed:', err);
      setError('Failed To Join Waitlist');
      setTimeout(() => setError(null), 4000);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRemoveMember(memberId) {
    if (!memberId || !squadId || !confirm('Remove this member from the squad?')) return;

    setActionLoading(true);
    setError(null);
    try {
      const token = await resolveBearerToken();
      const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}/members/${encodeURIComponent(String(memberId))}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        busEmit.dataMutated('squads');
        fetchSquad();
      } else {
        setError(data?.error?.message || 'Failed To Remove Member');
        setTimeout(() => setError(null), 4000);
      }
    } catch (err) {
      console.warn('Remove member failed:', err);
      setError('Failed To Remove Member');
      setTimeout(() => setError(null), 4000);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleDisbandSquad() {
    if (!squadId || !confirm('Are you sure you want to disband this squad? This cannot be undone.')) return;

    setActionLoading(true);
    setError(null);
    try {
      const token = await resolveBearerToken();
      const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ player_id: userId }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        busEmit.dataMutated('squads');
        router.push('/hub/commander/squads');
      } else {
        setError(data?.error?.message || 'Failed To Disband Squad');
        setTimeout(() => setError(null), 4000);
      }
    } catch (err) {
      console.warn('Disband failed:', err);
      setError('Failed To Disband Squad');
      setTimeout(() => setError(null), 4000);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleLeaveSquad() {
    if (!squadId || !confirm('Leave this squad?')) return;

    setActionLoading(true);
    setError(null);
    try {
      const token = await resolveBearerToken();
      const res = await fetch(`/api/commander/squads/${encodeURIComponent(squadId)}/leave`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        busEmit.dataMutated('squads');
        router.push('/hub/commander/squads');
      } else {
        setError(data?.error?.message || 'Failed To Leave Squad');
        setTimeout(() => setError(null), 4000);
      }
    } catch (err) {
      console.warn('Leave failed:', err);
      setError('Failed To Leave Squad');
      setTimeout(() => setError(null), 4000);
    } finally {
      setActionLoading(false);
    }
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
              <h1 className="text-lg font-bold text-white">Squad Details</h1>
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

  const members = squad?.commander_waitlist_group_members || [];
  const confirmedCount = members.filter((m) => m.status === 'confirmed').length;
  const isLeader = Boolean(userId && String(squad?.leader_id) === String(userId));
  const isMember = Boolean(userId && members.some((m) => String(m.player_id) === String(userId)));
  const groupStatus = squad?.group_status || 'forming';
  const isManageable = groupStatus === 'forming' || groupStatus === 'waiting';
  const canJoinWaitlist = groupStatus === 'forming' && confirmedCount >= 2;

  const statusColors = {
    forming: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    waiting: 'bg-[#22D3EE]/10 text-[#22D3EE]',
    called: 'bg-[#10B981]/10 text-[#10B981]',
    seated: 'bg-[#10B981]/10 text-[#10B981]',
    expired: 'bg-[#445E77]/10 text-[#8FA6BE]'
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
          <button type="button" className="cmd-back-link"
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
                  <h1 className="text-xl font-bold text-white">{squad?.name || 'Squad'}</h1>
                  <span className={`text-xs px-2 py-0.5 rounded capitalize ${statusColors[groupStatus] || statusColors.forming}`}>
                    {groupStatus}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Share Squad"
                onClick={handleShare}
                className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
              >
                <Share2 className="w-5 h-5 text-[#9FB3C8]" />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          {/* Game Info */}
          <div className="cmd-panel p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-2xl font-bold text-white">
                  {squad?.stakes} {squad?.game_type?.toUpperCase()}
                </p>
                <p className="text-[#9FB3C8] flex items-center gap-1 mt-1">
                  <MapPin className="w-4 h-4" />
                  {squad?.poker_venues?.name || squad?.venue_name || 'Poker Room'}
                </p>
              </div>
              {squad?.position && groupStatus === 'waiting' && (
                <div className="text-right">
                  <p className="text-2xl font-bold text-[#22D3EE]">#{squad.position}</p>
                  <p className="text-sm text-[#9FB3C8]">In Line</p>
                </div>
              )}
            </div>

            {squad?.estimated_wait && groupStatus === 'waiting' && (
              <div className="flex items-center gap-2 mt-3 text-sm text-[#9FB3C8]">
                <Clock className="w-4 h-4" />
                Estimated Wait: ~{squad.estimated_wait} Min
              </div>
            )}
          </div>

          {/* Invite Code */}
          {squad?.invite_code && isManageable && (
            <div className="bg-[#22D3EE]/5 rounded-xl p-4">
              <p className="text-sm text-[#9FB3C8] mb-2">Share This Code With Friends</p>
              <div className="flex items-center gap-3">
                <div className="flex-1 bg-[#0D192E] rounded-lg px-4 py-3 font-mono text-xl text-center text-white border border-[#445E77]">
                  {squad.invite_code}
                </div>
                <button
                  type="button"
                  aria-label="Copy Invite Code"
                  onClick={handleCopyCode}
                  className="cmd-btn cmd-btn-primary p-3"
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
              {members.map(member => (
                <MemberCard
                  key={member.id || member.player_id}
                  member={member}
                  canRemove={isLeader && isManageable}
                  onRemove={handleRemoveMember}
                />
              ))}
            </div>

            {isLeader && isManageable && (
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
            {isLeader && groupStatus === 'forming' && canJoinWaitlist && (
              <button
                type="button"
                onClick={handleJoinWaitlist}
                disabled={actionLoading}
                className="w-full h-14 bg-[#10B981] text-white text-lg font-semibold rounded-xl hover:bg-[#059669] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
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

            {isLeader && groupStatus === 'forming' && !canJoinWaitlist && (
              <div className="bg-[#22D3EE]/10 rounded-xl p-4 text-center">
                <p className="text-[#22D3EE] font-medium">
                  Waiting For {Math.max(1, members.length - confirmedCount)} Member(S) To Confirm
                </p>
                <p className="text-sm text-[#9FB3C8] mt-1">
                  Need At Least 2 Confirmed Members To Join Waitlist
                </p>
              </div>
            )}

            {isMember && !isLeader && isManageable && (
              <button
                type="button"
                onClick={handleLeaveSquad}
                disabled={actionLoading}
                className="cmd-btn cmd-btn-secondary w-full h-12"
              >
                Leave Squad
              </button>
            )}

            {isLeader && isManageable && (
              <button
                type="button"
                onClick={handleDisbandSquad}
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
                  <span className={squad.prefer_same_table !== false ? 'text-[#10B981]' : 'text-[#9FB3C8]'}>
                    {squad.prefer_same_table !== false ? 'Yes' : 'No'}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Accept Split Seating</span>
                  <span className={squad.accept_split ? 'text-[#10B981]' : 'text-[#9FB3C8]'}>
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
      </div>
    </>
    </CommanderPageShell>
  );
}

SquadDetailPage.getLayout = commanderPageLayout;
