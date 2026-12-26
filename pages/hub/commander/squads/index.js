/**
 * Player Squads (Group Waitlist) Page
 * Create and manage group waitlist entries
 * Dark industrial sci-fi gaming theme
 */
import { useState, useEffect, useMemo } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { Users, Plus, Clock, UserPlus, Check, X } from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { supabase } from '../../../../src/lib/supabase';
import { useRequireAuth, getAccessToken } from '../../../../src/lib/authUtils';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import { normalizeSquadRecord } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

function isConfirmedMember(member) {
  return ['confirmed', 'joined', 'accepted'].includes(String(member?.status || member?.member_status || '').toLowerCase());
}

function normalizeSquadWithMembers(raw, viewerId = null) {
  if (!raw || typeof raw !== 'object') return null;
  const rawMembers = Array.isArray(raw.members)
    ? raw.members
    : (Array.isArray(raw.commander_waitlist_group_members) ? raw.commander_waitlist_group_members : []);
  return normalizeSquadRecord({ ...raw, members: rawMembers }, viewerId);
}

function SquadCard({ squad, onView }) {
  const statusColors = {
    forming: 'cmd-badge cmd-badge-warning',
    submitted: 'cmd-badge cmd-badge-primary',
    waiting: 'cmd-badge cmd-badge-primary',
    called: 'cmd-badge cmd-badge-live',
    seated: 'cmd-badge cmd-badge-live',
    expired: 'cmd-badge cmd-badge-chrome',
    cancelled: 'cmd-badge cmd-badge-chrome',
  };

  const memberCount = squad.members?.length || squad.member_count || 0;
  const confirmedCount = squad.members?.length
    ? squad.members.filter(isConfirmedMember).length
    : memberCount;
  const pendingCount = Math.max(0, memberCount - confirmedCount);

  return (
    <button
      type="button"
      onClick={() => onView(squad.id)}
      className="w-full cmd-panel text-left hover:border-[#22D3EE] transition-colors"
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="font-bold text-white">{squad.name || 'Squad'}</h3>
          <p className="text-sm text-[#9FB3C8]">{squad.venue_name || 'Poker Room'}</p>
        </div>
        <span className={statusColors[squad.status] || statusColors.forming}>
          {squad.status}
        </span>
      </div>

      <div className="flex items-center gap-4 text-sm text-[#9FB3C8] mb-3">
        <span className="font-medium text-white">{squad.stakes} {squad.game_type?.toUpperCase()}</span>
        <span className="flex items-center gap-1">
          <Users className="w-4 h-4" />
          {confirmedCount}/{memberCount}
        </span>
      </div>

      {(squad.status === 'waiting' || squad.status === 'submitted') && squad.position && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-[#9FB3C8]">Position #{squad.position}</span>
          <span className="flex items-center gap-1 text-[#22D3EE]">
            <Clock className="w-4 h-4" />
            Est. {squad.estimated_wait || '--'} Min
          </span>
        </div>
      )}

      {squad.status === 'forming' && (
        <div className="text-sm text-[#22D3EE]">
          {pendingCount > 0
            ? `Waiting For ${pendingCount} Member(s) To Confirm`
            : 'Ready To Submit To Waitlist'}
        </div>
      )}
    </button>
  );
}

function EmptyState({ onCreateSquad }) {
  return (
    <div className="cmd-panel p-8 text-center">
      <div className="cmd-icon-box cmd-icon-box-glow mx-auto mb-4">
        <Users className="w-8 h-8" />
      </div>
      <h3 className="font-bold text-white mb-2">No Active Squads</h3>
      <p className="text-[#9FB3C8] mb-6">
        Create A Squad To Join A Waitlist With Friends And Get Seated Together.
      </p>
      <button
        type="button"
        onClick={onCreateSquad}
        className="cmd-btn cmd-btn-primary"
      >
        <Plus className="w-5 h-5" />
        Create Squad
      </button>
    </div>
  );
}

export default function SquadsPage() {
  const router = useRouter();
  const [actionError, setActionError] = useState(null);

  const { user, checking: authChecking } = useRequireAuth('/hub/commander/squads');
  useTrainingBus('squads');

  const { data: swrData, isLoading: loading, mutate: refreshSquads } = useSWR(
    authChecking ? null : '/api/commander/squads/my',
    async (url) => {
      const token = getAccessToken();
      if (!token) return null;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const d = await res.json().catch(() => ({}));
      return d.success ? d.data : { squads: [], invitations: [] };
    }
  );

  const squads = useMemo(
    () => (swrData?.squads || []).map((s) => normalizeSquadWithMembers(s, user?.id)).filter(Boolean),
    [swrData?.squads, user?.id]
  );

  const invitations = useMemo(
    () => (swrData?.invitations || []).map((inv) => {
      const norm = normalizeSquadWithMembers(inv, user?.id);
      if (!norm) return null;
      return {
        ...norm,
        leader_name: inv.leader_name || inv.leader?.display_name || inv.profiles?.display_name || 'Squad Leader',
      };
    }).filter(Boolean),
    [swrData?.invitations, user?.id]
  );

  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`squads-list:${user?.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist_group_members', filter: `player_id=eq.${user.id}` }, () => {
        refreshSquads();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commander_waitlist_groups' }, () => {
        refreshSquads();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, refreshSquads]);

  async function handleInvitation(invitationId, accept) {
    setActionError(null);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/squads/${encodeURIComponent(invitationId)}/${accept ? 'join' : 'decline'}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Could Not Update Invitation';
        setActionError(msg);
        setTimeout(() => setActionError(null), 4000);
        return;
      }
      busEmit.dataMutated('squads');
      refreshSquads();
    } catch (err) {
      console.warn('Invitation action failed:', err);
      setActionError('Could Not Update Invitation. Please Try Again.');
      setTimeout(() => setActionError(null), 4000);
    }
  }

  function handleViewSquad(squadId) {
    router.push(`/hub/commander/squads/${squadId}`);
  }

  function handleCreateSquad() {
    router.push('/hub/commander/squads/create');
  }

  const activeSquads = squads.filter(s => !['seated', 'expired', 'cancelled'].includes(s.status));
  const pastSquads = squads.filter(s => ['seated', 'expired', 'cancelled'].includes(s.status));

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Squads"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page">
        {actionError && (
          <div role="alert" className="fixed top-0 left-0 right-0 z-50 py-3 px-4 text-center text-white font-medium bg-[#EF4444]">
            {actionError}
          </div>
        )}

        {/* Header */}
        <header className="cmd-header-full">
          <div className="max-w-lg mx-auto px-4 py-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-extrabold text-white tracking-wider cmd-text-glow">Squads</h1>
              </div>
              <button
                type="button"
                onClick={handleCreateSquad}
                aria-label="Create Squad"
                className="cmd-icon-box cmd-icon-box-glow"
              >
                <Plus className="w-6 h-6" />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 space-y-6">
          {(loading) ? (<div style={{ padding: 24 }}><SkeletonLoader variant="card" count={3} /></div>) : (
            <>
              {/* Invitations */}
              {invitations.length > 0 && (
                <section>
                  <h2 className="font-bold text-white uppercase tracking-wide text-sm mb-3 flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-[#22D3EE]" />
                    Squad Invitations
                  </h2>
                  <div className="space-y-3">
                    {invitations.map(invitation => (
                      <div
                        key={invitation.id}
                        className="cmd-panel"
                        style={{ borderColor: 'rgba(34, 211, 238, 0.5)', boxShadow: '0 0 15px rgba(34, 211, 238, 0.2), 0 8px 32px rgba(0, 0, 0, 0.5)' }}
                      >
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <h3 className="font-medium text-white">{invitation.name}</h3>
                            <p className="text-sm text-[#9FB3C8]">{invitation.venue_name || 'Poker Room'}</p>
                          </div>
                          <span className="text-sm text-[#9FB3C8]">
                            {invitation.member_count} Members
                          </span>
                        </div>
                        <p className="text-sm text-[#9FB3C8] mb-3">
                          {invitation.leader_name} Invited You To Join For {invitation.stakes} {invitation.game_type?.toUpperCase()}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleInvitation(invitation.id, true)}
                            className="flex-1 cmd-btn cmd-btn-success"
                          >
                            <Check className="w-4 h-4" />
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInvitation(invitation.id, false)}
                            className="flex-1 cmd-btn cmd-btn-secondary"
                          >
                            <X className="w-4 h-4" />
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Active Squads */}
              {activeSquads.length > 0 ? (
                <section>
                  <h2 className="font-bold text-white uppercase tracking-wide text-sm mb-3">Active Squads</h2>
                  <div className="space-y-3">
                    {activeSquads.map(squad => (
                      <SquadCard
                        key={squad.id}
                        squad={squad}
                        onView={handleViewSquad}
                      />
                    ))}
                  </div>
                </section>
              ) : invitations.length === 0 ? (
                <EmptyState onCreateSquad={handleCreateSquad} />
              ) : null}

              {/* How It Works */}
              <section className="cmd-inset rounded-xl p-4">
                <h3 className="font-bold text-white uppercase tracking-wide text-sm mb-3">How Squads Work</h3>
                <ul className="space-y-2 text-sm text-[#9FB3C8]">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 bg-[#132240] border border-[#22D3EE] text-[#22D3EE] rounded-full flex items-center justify-center text-xs flex-shrink-0">1</span>
                    Create A Squad And Invite Friends
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 bg-[#132240] border border-[#22D3EE] text-[#22D3EE] rounded-full flex items-center justify-center text-xs flex-shrink-0">2</span>
                    Once Everyone Confirms, Join The Waitlist Together
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 bg-[#132240] border border-[#22D3EE] text-[#22D3EE] rounded-full flex items-center justify-center text-xs flex-shrink-0">3</span>
                    Get Seated At The Same Table When Available
                  </li>
                </ul>
              </section>

              {/* Past Squads */}
              {pastSquads.length > 0 && (
                <section>
                  <h2 className="font-bold text-white uppercase tracking-wide text-sm mb-3">Past Squads</h2>
                  <div className="space-y-3">
                    {pastSquads.map(squad => (
                      <SquadCard
                        key={squad.id}
                        squad={squad}
                        onView={handleViewSquad}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

SquadsPage.getLayout = commanderPageLayout;
