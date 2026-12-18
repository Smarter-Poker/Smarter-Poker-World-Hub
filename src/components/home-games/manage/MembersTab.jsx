import { Check, MessageSquare, UserMinus, Users, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { busEmit } from '../../../engine/EventBus';
import { getAccessToken } from '../../../lib/authUtils';
import HomeCommunity from '../HomeCommunity';
import HomeRoster from '../HomeRoster';
import { FlagUnderage } from '../HostTools';
import ReputationChip from '../ReputationChip';
import { startDirectMessage } from './requests';

function MemberRow({ member, isHost, onApprove, onRemove, onMessage, flagGroupId }) {
  const isPending = member.status === 'pending';
  const memberName = member.profiles?.display_name || 'member';

  return (
    <div className="flex items-center gap-3 p-4 border-b border-[#445E77] last:border-b-0">
      <div className="w-10 h-10 rounded-full bg-[#22D3EE]/10 flex items-center justify-center overflow-hidden">
        {/* 2026-07-25 audit fix: avatar_url lives on the nested profiles row. */}
        {member.profiles?.avatar_url ? (
          <img src={member.profiles.avatar_url} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" style={{borderRadius:'50%'}} />
        ) : (
          <Users className="w-5 h-5 text-[#22D3EE]" />
        )}
      </div>

      <div className="flex-1">
        {/* 2026-07-25 audit fix: members API returns nested profiles:user_id
            (display_name, avatar_url) and joined_at - flat fields were undefined. */}
        <p className="font-medium text-white">{member.profiles?.display_name || 'Member'}</p>
        <p className="text-sm text-[#9FB3C8]">
          {isPending ? 'Pending Approval' : `Joined ${new Date(member.joined_at || member.created_at).toLocaleDateString()}`}
        </p>
        {isPending && member.user_id && <ReputationChip userId={member.user_id} />}
        {!isPending && !isHost && flagGroupId && member.user_id && <FlagUnderage groupId={flagGroupId} userId={member.user_id} name={member.profiles?.display_name} />}
      </div>

      {isHost && (
        <span className="px-2 py-1 bg-[#22D3EE]/10 text-[#22D3EE] text-xs font-medium rounded mr-2">
          Host
        </span>
      )}

      {onMessage && (
        <button
          type="button"
          onClick={() => onMessage(member.user_id)}
          aria-label={`Message ${memberName}`}
          className="p-2 mr-2 bg-[#132240] rounded-lg text-[#22D3EE] hover:bg-[#1E3A5F] transition-colors"
          title="Message Player"
        >
          <MessageSquare className="w-4 h-4" />
        </button>
      )}

      {isPending && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onApprove?.(member)}
            aria-label={`Approve ${memberName}`}
            className="p-2 bg-[#10B981] text-white rounded-lg hover:bg-[#059669] transition-colors"
          >
            <Check className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onRemove?.(member)}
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
  );
}

export default function MembersTab({
  id, group, pendingMembers, approvedMembers, currentUserId, isGroupStaff, router, fetchData, requestAction,
}) {
  const handleStartDm = (userId) => startDirectMessage(id, userId, router);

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
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't approve member (${res.status})`;
        throw new Error(msg);
      }
      busEmit.dataMutated('home-games');
      fetchData();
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
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't remove member (${res.status})`;
        throw new Error(msg);
      }
      busEmit.dataMutated('home-games');
      fetchData();
    } catch (error) {
      console.warn('Remove failed:', error);
      toast.error(error.message || 'Remove Failed');
    }
  }

  return (
    <div className="space-y-4">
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
                message: 'This player will lose access to the group until they join again.',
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
        {approvedMembers.map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            // 2026-07-25 audit fix: commander_home_groups rows have
            // owner_id, not host_id - host badge never rendered.
            isHost={member.user_id === group?.owner_id}
            onRemove={(member) => requestAction({
              eyebrow: 'Roster Control',
              title: `Remove ${member.profiles?.display_name || 'This Member'}?`,
              message: 'This player will lose access to the group until they join again.',
              confirmLabel: 'Remove Member',
              destructive: true,
              action: () => handleRemoveMember(member),
            })}
            onMessage={member.user_id !== group?.owner_id ? handleStartDm : undefined}
            flagGroupId={isGroupStaff ? id : undefined}
          />
        ))}
      </div>
    </div>
  );
}
