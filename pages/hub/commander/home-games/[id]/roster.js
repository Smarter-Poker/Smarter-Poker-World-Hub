import layout from '../../../../../src/components/home-games/HomeGameManagement.module.css';
import HomeAnnouncement from '../../../../../src/components/home-games/HomeAnnouncement';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import { ArrowLeft, Users, Shield, ShieldAlert, BadgeInfo, MessageSquare, Megaphone, Loader2, UserX } from 'lucide-react';
import { useRequireAuth, getAccessToken } from '../../../../../src/lib/authUtils';
import { toast } from '../../../../../src/stores/toastStore';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import CasinoActionDialog from '../../../../../src/components/poker-near-me/CasinoActionDialog';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeMemberId(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return UUID_PATTERN.test(normalized) ? normalized : null;
}

function normalizeRosterMember(row) {
  const memberId = normalizeMemberId(row?.member_id || row?.id);
  const role = String(row?.role || row?.member_role || '').toLowerCase();
  const relationship = String(row?.relationship || '').toLowerCase();
  const canRemove = row?.can_remove === true
    && Boolean(memberId)
    && !['follower', 'owner', 'host'].includes(relationship)
    && !['owner', 'host'].includes(role);

  return {
    ...row,
    member_id: memberId,
    role: row?.role || row?.member_role || (relationship === 'follower' ? 'follower' : 'member'),
    status: row?.status || row?.member_status || (relationship === 'follower' ? 'following' : null),
    can_remove: canRemove,
  };
}

export default function HomeGameRosterPage() {
  const router = useRouter();
  const { id } = router.query;
  const { checking } = useRequireAuth(`/hub/commander/home-games/${id}/roster`);
  
  const [group, setGroup] = useState(null);
  const [roster, setRoster] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAnnounce, setShowAnnounce] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removing, setRemoving] = useState(false);

  const fetchRoster = useCallback(async () => {
    if (!id) return;
    try {
      const token = getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };

      // Load group to ensure admin/host check
      const groupRes = await fetch(`/api/commander/home-games/groups/${id}`, { headers });
      const groupData = await groupRes.json();
      const g = groupData.group || groupData.data?.group;
      
      setGroup(g);

      // Note: host_id check below is best-effort client-side - the roster API
      // enforces admin/host ownership server-side and returns 403 if not authorized.

      const res = await fetch(`/api/commander/home-games/groups/${id}/roster`, { headers });
      if (!res.ok) throw new Error('Not Authorized');
      
      const data = await res.json();
      if (data.success) {
        // Sort roster
        const roleWeight = { owner: 4, host: 4, admin: 3, core: 2, member: 1, follower: 0 };
        const sorted = (data.roster || []).map(normalizeRosterMember).sort((a, b) => {
          if (a.status !== 'banned' && b.status === 'banned') return -1;
          if (a.status === 'banned' && b.status !== 'banned') return 1;
          
          const wA = roleWeight[a.role?.toLowerCase() || ''] ?? 0;
          const wB = roleWeight[b.role?.toLowerCase() || ''] ?? 0;
          if (wA !== wB) return wB - wA;
          
          return (a.display_name || '').localeCompare(b.display_name || '');
        });
        setRoster(sorted);
      }
    } catch (err) {
      toast.error('Failed To Load Roster Or Access Denied');
      router.push(`/hub/commander/home-games/${id}`);
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    if (router.isReady && !checking) {
      // BUG FIX #21: Removed window.supabaseUser bail - this caused the page
      // to silently get stuck in a loading state if supabaseUser wasn't hydrated
      // before router.isReady fired. All actual auth is enforced server-side
      // (the roster API returns 403 if caller isn't admin/host). Safe to proceed.
      fetchRoster();
    }
  }, [router.isReady, checking, fetchRoster]);

  async function handleStartDm(targetUserId) {
    if (!targetUserId) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/commander/home-games/groups/${id}/dm-player`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          // bug-hunt-zero/B-ROSTER-2: parity with handleStartDm in [id].js
          // and manage.js. Network retry that creates a second DM session
          // is wasteful even if not destructive.
          'X-Idempotency-Key': (typeof crypto !== 'undefined' && crypto.randomUUID)
            ? crypto.randomUUID()
            : 'idem_' + Math.random().toString(36).slice(2) + Date.now().toString(36),
        },
        body: JSON.stringify({ target_user_id: targetUserId })
      });
      const data = await res.json();
      if (data.success && data.dm_url) {
        router.push(data.dm_url);
      } else {
        toast.error(data.error?.message || data.error || 'Failed To Start Message');
      }
    } catch (err) {
      toast.error('Failed To Start Message');
    }
  }

  async function handleRemove(memberId) {
    const normalizedMemberId = normalizeMemberId(memberId);
    if (!normalizedMemberId) {
      toast.error('This Roster Entry Cannot Be Removed Until Its Membership ID Is Available.');
      return;
    }
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/groups/${id}/members`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ member_id: normalizedMemberId })
      });
      if (res.ok) {
        toast.success('Player Removed');
        fetchRoster();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error?.message || data?.error || 'Failed To Remove Player');
      }
    } catch (err) {
      toast.error('Failed To Remove Player');
    }
  }

  function requestRemove(memberId, displayName) {
    const normalizedMemberId = normalizeMemberId(memberId);
    if (!normalizedMemberId) {
      toast.error('This Roster Entry Cannot Be Removed Until Its Membership ID Is Available.');
      return;
    }
    setRemoveTarget({
      id: normalizedMemberId,
      name: displayName || 'This Player',
    });
  }

  if (loading || checking) {
    return (
      <div className="cmd-page flex items-center justify-center p-8" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <main className="text-center">
          <h1 className="text-xl font-semibold text-white mb-2">Loading Roster</h1>
          <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE] mx-auto" aria-hidden="true" />
        </main>
      </div>
    );
  }

  return (
    <CommanderPageShell>
    <>
      <SEOHead title="Roster | Commander" noindex={true} />
      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.push(`/hub/commander/home-games/${id}/manage`)}>
            <ArrowLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar hg-group-header sticky top-0 z-40">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="font-bold text-white">Database Of Players</h1>
                <p className="text-sm text-[#9FB3C8]">{group?.name}</p>
              </div>
            </div>
            <button
              aria-label="Announce"
              onClick={() => setShowAnnounce(true)}
              className="cmd-btn cmd-btn-primary px-4 py-2 flex items-center gap-2"
            >
              <Megaphone className="w-4 h-4" />
              <span>Announce</span>
            </button>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 py-6">
          <div className={`cmd-panel ${layout.roster}`}>
            <table role="table" aria-label="Group Roster" className="w-full text-left border-collapse">
              <thead role="rowgroup">
                <tr role="row" className="border-b border-[#445E77] text-sm text-[#9FB3C8]">
                  <th role="columnheader" className="p-4 font-medium">Player</th>
                  <th role="columnheader" className="p-4 font-medium">Badge</th>
                  <th role="columnheader" className="p-4 font-medium">Status</th>
                  <th role="columnheader" className="p-4 font-medium">Last Attended</th>
                  <th role="columnheader" className="p-4 font-medium text-center">Notifications</th>
                  <th role="columnheader" className="p-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-[#445E77]">
                {roster.map(p => (
                  <tr role="row" key={p.user_id || p.member_id} className={`hover:bg-[#132240]/50 transition-colors ${p.status === 'banned' ? 'opacity-50' : ''}`}>
                    <td role="cell" data-label="Player" className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#1A2C4D] flex items-center justify-center overflow-hidden shrink-0">
                          {p.avatar_url ? (
                            <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <Users className="w-5 h-5 text-[#9FB3C8]" />
                          )}
                        </div>
                        <span className="font-medium text-white min-w-0">{p.display_name || 'Member'}</span>
                      </div>
                    </td>
                    <td role="cell" data-label="Badge" className="p-4">
                      {['owner', 'host'].includes(p.role?.toLowerCase()) && <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded bg-[#22D3EE]/10 text-[#22D3EE]"><Shield className="w-3 h-3" /> Host</span>}
                      {p.role?.toLowerCase() === 'admin' && <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded bg-[#22D3EE]/10 text-[#22D3EE]"><ShieldAlert className="w-3 h-3" /> Admin</span>}
                      {p.role?.toLowerCase() === 'core' && <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded bg-[#5AA9FF]/10 text-[#5AA9FF]">Core</span>}
                      {['member', 'follower'].includes(p.role?.toLowerCase()) && <span className="text-sm text-[#9FB3C8] capitalize">{p.role}</span>}
                    </td>
                    <td role="cell" data-label="Status" className="p-4 capitalize">
                      {p.status === 'banned' ? <span className="text-[#EF4444] font-medium border border-[#EF4444]/30 px-2 py-1 rounded">Banned</span> : <span className="text-[#86DAFF]">{p.status}</span>}
                    </td>
                    <td role="cell" data-label="Last Attended" className="p-4 text-sm text-[#BAC5D6]">
                      {p.last_attended_date ? new Date(p.last_attended_date).toLocaleDateString() : 'Never'}
                    </td>
                    <td role="cell" data-label="Notifications" className="p-4 text-center">
                      <span className={`text-xs px-2 py-1 rounded ${p.notifications_enabled !== false ? 'bg-[#86DAFF]/10 text-[#86DAFF]' : 'bg-[#EF4444]/10 text-[#EF4444]'}`}>
                        {p.notifications_enabled !== false ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td role="cell" data-label="Actions" className="p-4">
                      <div className="flex justify-end gap-2">
                        {p.user_id && (
                          <button onClick={() => handleStartDm(p.user_id)} className="p-2 bg-[#1A2C4D] rounded text-[#22D3EE] hover:bg-[#2A416F] transition-colors" title="Message" aria-label={`Message ${p.display_name || 'Member'}`}>
                            <MessageSquare className="w-4 h-4" />
                          </button>
                        )}
                        {p.can_remove && p.member_id && (
                          <button onClick={() => requestRemove(p.member_id, p.display_name)} className="p-2 bg-[#1A2C4D] rounded text-[#EF4444] hover:bg-[#EF4444]/20 transition-colors" title="Remove" aria-label={`Remove ${p.display_name || 'Member'}`}>
                            <UserX className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {roster.length === 0 && (
                  <tr role="row">
                    <td role="cell" colSpan={6} className="p-8 text-center text-[#9FB3C8]">No Players In Roster</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>

      {showAnnounce && <HomeAnnouncement key={id} groupId={id} onClose={() => setShowAnnounce(false)} />}
      <CasinoActionDialog
        open={!!removeTarget}
        eyebrow="Roster Control"
        title={`Remove ${removeTarget?.name || 'This Player'}?`}
        message="This Player Will Lose Group Access Until They Join Again."
        confirmLabel="Remove Player"
        destructive
        busy={removing}
        onClose={() => { if (!removing) setRemoveTarget(null); }}
        onConfirm={async () => {
          if (!removeTarget?.id || removing) return;
          setRemoving(true);
          try {
            await handleRemove(removeTarget.id);
            setRemoveTarget(null);
          } finally {
            setRemoving(false);
          }
        }}
      />
    </>
    </CommanderPageShell>
  );
}

export async function getServerSideProps() {
  return { props: {} };
}

HomeGameRosterPage.getLayout = commanderPageLayout;
