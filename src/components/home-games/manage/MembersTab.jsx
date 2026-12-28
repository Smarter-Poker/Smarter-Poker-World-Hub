import { useEffect, useState } from 'react';
import { Check, MessageSquare, UserMinus, Users, X } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import { busEmit } from '../../../engine/EventBus';
import { getAccessToken } from '../../../lib/authUtils';
import { supabase } from '../../../lib/supabase';
import HomeCommunity from '../HomeCommunity';
import MembershipCheck from '../MembershipCheck';
import HomeRoster from '../HomeRoster';
import { FlagUnderage } from '../HostTools';
import ReputationChip from '../ReputationChip';
import { startDirectMessage } from './requests';

function MemberRow({ member, isHost, isOwnerViewing, reliability, onApprove, onRemove, onToggleCoHost, onMessage, flagGroupId }) {
  const isPending = member.status === 'pending';
  const isCoHost = !isHost && member.role === 'admin';
  const [approving, setApproving] = useState(false);
  const [roleBusy, setRoleBusy] = useState(false);
  const memberName = member.profiles?.display_name || 'Member';

  const [reliabilityByUser, setReliabilityByUser] = useState({});
  const [visibleCount, setVisibleCount] = useState(50);

  useEffect(() => {
    if (!isGroupStaff || !id) return undefined;
    let active = true;
    supabase.rpc('hg_member_reliability', { p_group: id }).then(({ data, error }) => {
      if (!active || error || !data?.ok || !Array.isArray(data.members)) return;
      const map = {};
      for (const row of data.members) if (row?.user_id) map[row.user_id] = row;
      setReliabilityByUser(map);
    }).catch(() => {});
    return () => { active = false; };
  }, [id, isGroupStaff]);

  return (
    <div className="hg-member flex flex-wrap items-center gap-2 p-3 border-b border-[#445E77] last:border-b-0">
      <div className="w-10 h-10 shrink-0 rounded-full bg-[#22D3EE]/10 flex items-center justify-center overflow-hidden">
        {/* 2026-07-25 audit fix: avatar_url lives on the nested profiles row. */}
        {member.profiles?.avatar_url ? (
          <img src={member.profiles.avatar_url} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" style={{borderRadius:'50%'}} />
        ) : (
          <Users className="w-5 h-5 text-[#22D3EE]" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        {/* 2026-07-25 audit fix: members API returns nested profiles:user_id
            (display_name, avatar_url) and joined_at - flat fields were undefined. */}
        <p className="font-medium text-white">{member.profiles?.display_name || 'Member'}</p>
        <p className="text-sm text-[#9FB3C8]">
          {isPending ? 'Pending Approval' : `Joined ${new Date(member.joined_at || member.created_at).toLocaleDateString()}`}
        </p>
        {!isPending && member.status === 'approved' && typeof member.id === 'string' && /^[a-f0-9-]{36}$/i.test(member.id) &&
          <p className="text-xs text-[#9FB3C8]">Roster Reference · {member.id.slice(-8).toUpperCase()}</p>}
        {!isPending && reliability && reliability.confirmed > 0 && (
          <p className="text-xs text-[#86DAFF]">
            Host Reliability · {reliability.attended}/{reliability.confirmed} Attended ({reliability.reliability_pct}%){reliability.no_shows > 0 ? ` · ${reliability.no_shows} No-Show` : ''}
          </p>
        )}
        {isPending && member.user_id && <ReputationChip userId={member.user_id} />}
        {!isPending && !isHost && flagGroupId && member.user_id && <FlagUnderage groupId={flagGroupId} userId={member.user_id} name={member.profiles?.display_name} />}
      </div>

      {isHost && (
        <span className="px-2 py-1 bg-[#22D3EE]/10 text-[#22D3EE] text-xs font-medium rounded mr-2">
          Host
        </span>
      )}
      {isCoHost && (
        <span className="px-2 py-1 bg-[#86DAFF]/15 text-[#86DAFF] text-xs font-medium rounded mr-2">
          Backup Host
        </span>
      )}

      <div className="hg-member-actions flex flex-wrap gap-2">
      {!isPending && !isHost && isOwnerViewing && member.user_id && !member.is_roster_only && onToggleCoHost && (
        <button
          type="button"
          disabled={roleBusy}
          onClick={async () => {
            setRoleBusy(true);
            try { await onToggleCoHost(member, !isCoHost); } finally { setRoleBusy(false); }
          }}
          className="px-3 min-h-[44px] bg-[#132240] rounded-lg text-xs font-semibold text-[#86DAFF] hover:bg-[#1E3A5F] transition-colors"
        >
          {isCoHost ? 'Remove Co-Host Access' : 'Make Co-Host'}
        </button>
      )}
      {onMessage && (
        <button
          type="button"
          onClick={() => onMessage(member.user_id)}
          aria-label={`Message ${memberName}`}
          className="p-2 bg-[#132240] rounded-lg text-[#22D3EE] hover:bg-[#1E3A5F] transition-colors"
          title="Message Player"
        >
          <MessageSquare className="w-4 h-4" />
        </button>
      )}

      {isPending && (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={approving}
            aria-busy={approving}
            onClick={async () => {
              setApproving(true);
              try { await onApprove(member); } finally { setApproving(false); }
            }}
            aria-label={`Approve ${memberName}`}
            className="p-2 bg-[#0C55C0] text-white rounded-lg hover:bg-[#1981EC] transition-colors"
          >
            <Check className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onRemove?.(member)}
            disabled={approving}
            aria-label={`Decline ${memberName}`}
            className="p-2 bg-[#EF4444] text-white rounded-lg hover:bg-[#DC2626] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!isPending && !isHost && (
        <button
          type="button"
          onClick={() => onRemove?.(member)}
          aria-label={`Remove ${memberName}`}
          className="p-2 text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg transition-colors"
        >
          <UserMinus className="w-4 h-4" />
        </button>
      )}
      </div>
    </div>
  );
}

export default function MembersTab({
  id, group, pendingMembers, approvedMembers, currentUserId, isGroupStaff, router, fetchData, requestAction,
}) {
  const isOwnerViewing = Boolean(currentUserId && group?.owner_id && currentUserId === group.owner_id);
  const handleStartDm = (userId) => startDirectMessage(id, userId, router);

  async function handleToggleCoHost(member, promote) {
    if (!isOwnerViewing || !member?.user_id) return;
    try {
      const action = promote ? 'promote_admin' : 'demote_member';
      const { data, error } = await supabase.rpc('hg_night', {
        p_group: id,
        p_action: action,
        p_data: { id: member.user_id },
      });
      if (error || !data?.success) {
        throw new Error(promote ? 'Could Not Grant Co-Host Access.' : 'Could Not Remove Co-Host Access.');
      }
      busEmit.dataMutated('home-games');
      toast.success(promote ? 'Co-Host Access Granted' : 'Co-Host Access Removed');
      await fetchData();
    } catch (err) {
      toast.error(err?.message || 'Could Not Update Co-Host Role.');
    }
  }

  async function handleApproveMember(member) {
    try {
        const token = getAccessToken();
      // 2026-07-25 audit fix: members API only allows PUT (was PATCH → 405)
      // and updateMembership expects {member_id, action} - not {status}.
      // Also check res.ok so a rejected approval is surfaced instead of silent.
      const res = await fetch(`/api/commander/home-games/groups/${id}/members`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ member_id: member.id, action: 'approve' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || data.success === false || data.member?.id !== member.id || data.member.status !== 'approved') {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Approve Member (${res.status})`;
        throw new Error(msg);
      }
      busEmit.dataMutated('home-games');
      await fetchData();
    } catch (error) {
      console.warn('Approve failed:', error);
      toast.error(error.message || 'Approve Failed');
    }
  }

  async function handleRemoveMember(member) {
    // bug-hunt-zero/B-MGR-6: same silent-failure pattern. DELETE goes
    // through, server says no (403 - not the host, 404 - already gone,
    // 409 - protected member), but fetchData() reloads the list with
    // the member still in it and no error toast. Host re-clicks Remove
    // forever and wonders why it doesn't work.
    try {
        const token = getAccessToken();
      // 2026-07-25 audit fix: leaveOrRemove reads member_id from the request
      // BODY, not the query string - the query-param form removed the caller
      // (self-leave path) instead of the targeted member.
      const res = await fetch(`/api/commander/home-games/groups/${id}/members`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ member_id: member.id })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true || data.error) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Remove Member (${res.status})`;
        throw new Error(msg);
      }
      busEmit.dataMutated('home-games');
      fetchData();
    } catch (error) {
      console.warn('Remove failed:', error);
      toast.error(error.message || 'Remove Failed');
    }
  }

  const [reliabilityByUser, setReliabilityByUser] = useState({});
  const [visibleCount, setVisibleCount] = useState(50);

  useEffect(() => {
    if (!isGroupStaff || !id) return undefined;
    let active = true;
    supabase.rpc('hg_member_reliability', { p_group: id }).then(({ data, error }) => {
      if (!active || error || !data?.ok || !Array.isArray(data.members)) return;
      const map = {};
      for (const row of data.members) if (row?.user_id) map[row.user_id] = row;
      setReliabilityByUser(map);
    }).catch(() => {});
    return () => { active = false; };
  }, [id, isGroupStaff]);

  return (
    <div className="space-y-4">
      {isGroupStaff && <MembershipCheck key={id+currentUserId} groupId={id} members={approvedMembers}/>}
      {isGroupStaff && <HomeRoster key={id+currentUserId} groupId={id}/> }
      <HomeCommunity groupId={id} userId={currentUserId} manage />
      {pendingMembers.length > 0 && (
        <div className="cmd-panel">
          <div className="p-4 border-b border-[#445E77]">
            <h3 className="font-semibold text-white">
              Pending Requests ({pendingMembers.length})
            </h3>
          </div>
          {pendingMembers.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isHost={false}
              onApprove={handleApproveMember}
              onRemove={(member) => requestAction({
                eyebrow: 'Roster Control',
                title: `Remove ${member.profiles?.display_name || 'This Member'}?`,
                message: 'This Player Will Lose Access To The Group Until They Join Again.',
                confirmLabel: 'Remove Member',
                destructive: true,
                action: () => handleRemoveMember(member),
              })}
              onMessage={handleStartDm}
            />
          ))}
        </div>
      )}

      <div className="cmd-panel">
        <div className="p-4 border-b border-[#445E77]">
          <h3 className="font-semibold text-white">
            Members ({approvedMembers.length})
          </h3>
        </div>
        {approvedMembers.slice(0, visibleCount).map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            // 2026-07-25 audit fix: commander_home_groups rows have
            // owner_id, not host_id - host badge never rendered.
            isHost={member.user_id === group?.owner_id}
            isOwnerViewing={isOwnerViewing}
            reliability={isGroupStaff ? reliabilityByUser[member.user_id] : undefined}
            onToggleCoHost={(m, promote) => requestAction({
              eyebrow: 'Co-Host Access',
              title: promote ? `Make ${m.profiles?.display_name || 'This Member'} A Co-Host?` : `Remove Co-Host Access For ${m.profiles?.display_name || 'This Member'}?`,
              message: promote
                ? 'Co-Hosts Can Manage Games, Tables, Check-Ins And Announcements. Only The Owner Can Change Group Visibility Or Delete The Group.'
                : 'This Player Will Remain An Approved Member Without Floor Or Management Controls.',
              confirmLabel: promote ? 'Make Co-Host' : 'Remove Co-Host Access',
              destructive: !promote,
              action: () => handleToggleCoHost(m, promote),
            })}
            onRemove={(member) => requestAction({
              eyebrow: 'Roster Control',
              title: `Remove ${member.profiles?.display_name || 'This Member'}?`,
              message: 'This Player Will Lose Access To The Group Until They Join Again.',
              confirmLabel: 'Remove Member',
              destructive: true,
              action: () => handleRemoveMember(member),
            })}
            onMessage={member.user_id !== group?.owner_id ? handleStartDm : undefined}
            flagGroupId={isGroupStaff ? id : undefined}
          />
        ))}
        {approvedMembers.length > visibleCount && (
          <div className="p-3 border-t border-[#445E77]">
            <button type="button" onClick={() => setVisibleCount((n) => n + 50)} className="cmd-btn cmd-btn-secondary w-full min-h-[44px]">
              Show More Members ({approvedMembers.length - visibleCount} Remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
