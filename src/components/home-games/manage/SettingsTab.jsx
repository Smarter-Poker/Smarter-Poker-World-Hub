import { useState } from 'react';
import { AlertCircle, Megaphone, Users } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import { busEmit } from '../../../engine/EventBus';
import { getAccessToken } from '../../../lib/authUtils';
import { safeCopyToClipboard } from '../../../lib/clipboard';
import HomeListing from '../HomeListing';
import { ExportRoster, TransferGroup } from '../HostTools';

// The text fields write to the page's group state as the host types, so what
// they typed is still there after a switch to another tab and back.
export default function SettingsTab({
  id, group, setGroup, savedGroup, members, isGroupOwner, pageSlug, router, fetchData, requestAction,
  deletingGroupRef, deleteError, setDeleteError, setActiveTab, setBroadcastOpen,
}) {
  const [copySuccess, setCopySuccess] = useState(false);
  const [pageUrlCopied, setPageUrlCopied] = useState(false);

  async function handleDeleteGroup() {
    // bug-hunt-zero/B-MGR-7: in-flight guard. The confirm dialog → fetch
    // window is long enough that a frustrated user might double-tap OK.
    // Without this, two parallel DELETE requests fire - the second 404s
    // and the user sees an "already deleted" error that came from their
    // own first request.
    if (deletingGroupRef.current) return;
    deletingGroupRef.current = true;

    setDeleteError(null);
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/groups/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });

      // Parse the response body once and check both error paths
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Delete Group (${res.status})`;
        throw new Error(msg);
      }
      if (data.success) {
        busEmit.dataMutated('home-games');
        router.push('/hub/commander/home-games');
      } else {
        setDeleteError(data.error?.message || 'Failed To Delete Group');
      }
    } catch (error) {
      console.warn('Delete group failed:', error);
      setDeleteError(error && error.message ? error.message : 'Failed To Delete Group');
    } finally {
      deletingGroupRef.current = false;
    }
  }

  async function handleUpdateSettings(newSettings) {
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/groups/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(newSettings)
      });

      const data = await res.json();
      if (!res.ok || data.error || !data.success || data.group?.id !== id) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Update Settings (${res.status})`;
        throw new Error(msg);
      }
      const stored = Object.fromEntries(Object.keys(newSettings).filter(key => Object.hasOwn(data.group, key)).map(key => [key, data.group[key]]));
      if (savedGroup.current?.id === id) savedGroup.current = { ...savedGroup.current, ...stored };
      // Blur saves one field. A delayed response must not overwrite a draft
      // in a different input, or newer typing in the same one.
      setGroup(prev => {
        if (prev?.id !== id) return prev;
        const next = { ...prev };
        for (const key of Object.keys(stored)) {
          if (prev[key] === group[key]) next[key] = stored[key];
        }
        return next;
      });
      toast.success('Settings Updated');
    } catch (error) {
      console.warn('Update settings failed:', error);
      toast.error(error && error.message ? error.message : 'Failed To Update Settings');
    }
  }

  return (
    <div className="space-y-4">

      {isGroupOwner && <HomeListing groupId={id} key={id}/>}
      <ExportRoster groupId={id} groupName={group?.name} />
      {isGroupOwner && <TransferGroup groupId={id} members={members} ownerId={group?.owner_id} onDone={() => fetchData()} />}
      <button type="button" className="cmd-btn" onClick={()=>setActiveTab('planner')}>Private Invitations, Arrival And House Rules</button>
      {/* Roster + Announce Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          onClick={() => router.push(`/hub/commander/home-games/${id}/roster`)}
          className="cmd-panel p-4 flex flex-col items-center gap-2 hover:bg-[#1A2E4A] transition-colors text-center"
        >
          <Users className="w-6 h-6 text-[#22D3EE]" />
          <span className="text-sm font-semibold text-white">Database Of Players</span>
          <span className="text-xs text-[#9FB3C8]">View And Manage Full Roster</span>
        </button>
        <button
          onClick={() => setBroadcastOpen(true)}
          className="cmd-panel p-4 flex flex-col items-center gap-2 hover:bg-[#1A2E4A] transition-colors text-center"
        >
          <Megaphone className="w-6 h-6 text-[#22D3EE]" />
          <span className="text-sm font-semibold text-white">Broadcast</span>
          <span className="text-xs text-[#9FB3C8]">Message All Players</span>
        </button>
      </div>

      {/* Basic Settings */}
      <div className="cmd-panel p-6">
        <h3 className="font-semibold text-white mb-4">Group Settings</h3>

        <div className="space-y-4">
          <div>
            <label htmlFor="hg-setting-name" className="block text-sm font-medium text-white mb-2">Group Name</label>
            <input id="hg-setting-name"
              type="text"
              value={group?.name || ''}
              onChange={(e) => setGroup(prev => ({ ...prev, name: e.target.value }))}
              onBlur={(e) => handleUpdateSettings({ name: e.target.value })}
              className="w-full h-10 px-3 cmd-input"
            />
          </div>

          <div>
            <label htmlFor="hg-setting-description" className="block text-sm font-medium text-white mb-2">Description</label>
            <textarea id="hg-setting-description"
              value={group?.description || ''}
              onChange={(e) => setGroup(prev => ({ ...prev, description: e.target.value }))}
              onBlur={(e) => handleUpdateSettings({ description: e.target.value })}
              rows={3}
              className="w-full px-3 py-2 cmd-input resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="hg-setting-stakes" className="block text-sm font-medium text-white mb-2">Default Stakes</label>
              <input id="hg-setting-stakes"
                type="text"
                value={group?.stakes || ''}
                onChange={(e) => setGroup(prev => ({ ...prev, stakes: e.target.value }))}
                onBlur={(e) => handleUpdateSettings({ stakes: e.target.value })}
                placeholder="$1/$2"
                className="w-full h-10 px-3 cmd-input"
              />
            </div>
            <div>
              <label htmlFor="hg-setting-capacity" className="block text-sm font-medium text-white mb-2">Max Players</label>
              <select id="hg-setting-capacity"
                value={group?.max_players || 9}
                onChange={(e) => handleUpdateSettings({ max_players: parseInt(e.target.value) })}
                className="w-full h-10 px-3 cmd-input"
              >
                {[6, 7, 8, 9, 10].map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Contact Info - optional public contact details */}
      <div className="cmd-panel p-6">
        <h3 className="font-semibold text-white mb-1">Contact Info</h3>
        <p className="text-sm text-[#9FB3C8] mb-4">
          These Are Shown Publicly On Your Home Game Card And Details Page So Players Can Reach You Directly.
        </p>

        <div className="space-y-4">
          <div>
            <label htmlFor="hg-setting-phone" className="block text-sm font-medium text-white mb-2">Phone Number</label>
            <input id="hg-setting-phone"
              type="tel"
              value={group?.contact_phone || ''}
              onChange={(e) => setGroup(prev => ({ ...prev, contact_phone: e.target.value }))}
              onBlur={(e) => handleUpdateSettings({ contact_phone: e.target.value.trim() || null })}
              placeholder="(555) 000-0000"
              maxLength={30}
              className="w-full h-10 px-3 cmd-input"
            />
            <p className="text-xs text-[#8FA6BE] mt-1">Appears As A Clickable Tel: Link On Mobile.</p>
          </div>

          <div>
            <label htmlFor="hg-setting-website" className="block text-sm font-medium text-white mb-2">Website / Social Link</label>
            <input id="hg-setting-website"
              type="url"
              value={group?.website_url || ''}
              onChange={(e) => setGroup(prev => ({ ...prev, website_url: e.target.value }))}
              onBlur={(e) => handleUpdateSettings({ website_url: e.target.value.trim() || null })}
              placeholder="https://yoursite.com"
              maxLength={255}
              className="w-full h-10 px-3 cmd-input"
            />
            <p className="text-xs text-[#8FA6BE] mt-1">Link To Your Facebook Group, Website, Or Any Other URL.</p>
          </div>
        </div>
      </div>

      {/* Privacy Settings */}

      <div className="cmd-panel p-6">
        <h3 className="font-semibold text-white mb-4">Privacy</h3>

        <div className="space-y-3">
          <label className="flex items-center justify-between p-3 bg-[#0D192E] rounded-lg cursor-pointer">
            <div>
              <p className="font-medium text-white">Require Approval</p>
              <p className="text-sm text-[#9FB3C8]">New Members Must Be Approved Before Joining</p>
            </div>
            <input
              type="checkbox"
              checked={group?.requires_approval ?? true}
              onChange={(e) => handleUpdateSettings({ requires_approval: e.target.checked })}
              className="w-5 h-5 text-[#22D3EE] border-[#445E77] rounded focus:ring-[#22D3EE]"
            />
          </label>

          <div>
            <label htmlFor="hg-setting-visibility" className="block text-sm font-medium text-white mb-2">Visibility</label>
            <select id="hg-setting-visibility"
              value={group?.visibility || 'private'}
              onChange={(e) => handleUpdateSettings({ visibility: e.target.value })}
              className="w-full h-10 px-3 cmd-input"
            >
              <option value="private">Private - Invite Only</option>
              <option value="public">Public - Anyone Can Find</option>
            </select>
            <p className="text-xs text-[#8FA6BE] mt-1">
              Private Groups Require An Invitation. Public Groups Can Appear In Poker Near Me.
            </p>
          </div>
        </div>
      </div>

      {/* Invite Code */}
      <div id="invite-players" className="cmd-panel p-6">
        <a className="cmd-btn cmd-btn-primary" href="?tab=planner">Invite A Friend With A One-Time Link</a>
        <h3 className="font-semibold text-white mb-4">Invite Code</h3>
        <div className="flex items-center gap-3">
          <code className="flex-1 px-4 py-3 bg-[#0D192E] rounded-lg font-mono text-lg tracking-wider text-center">
            {group?.invite_code || 'N/A'}
          </code>
          <button
            onClick={async () => {
              // bug-hunt-zero/B-MGR-9: was lying to the user on copy
              // failure. Uses safeCopyToClipboard so the "Copied!"
              // state only fires after we know the write succeeded.
              const code = group?.invite_code;
              if (!code) return;
              const ok = await safeCopyToClipboard(code);
              if (ok) {
                setCopySuccess(true);
                setTimeout(() => setCopySuccess(false), 2000);
              } else {
                toast.error(`Couldn't Copy. Code: ${code}`);
              }
            }}
            className="cmd-btn cmd-btn-primary px-4 py-3"
          >
            {copySuccess ? 'Copied!' : 'Copy'}
          </button>
        </div>
        {copySuccess && (
          <p className="text-sm text-[#86DAFF] mt-2 font-medium">Invite Code Copied To Clipboard</p>
        )}
        <p className="text-sm text-[#9FB3C8] mt-2">Share This Code With Players You Want To Invite</p>
      </div>

      {/* Public Page - shown only for public groups that have a social page */}
      {pageSlug && (
        <div className="cmd-panel p-6">
          <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
            <div>
              <h3 className="font-semibold text-white mb-1">Your Public Page</h3>
              <p className="text-sm text-[#9FB3C8]">
                Share This URL Anywhere - Players Can View Your Game, RSVP, And Follow For Updates Without An Account.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold bg-[#86DAFF]/15 text-[#86DAFF] border border-[#86DAFF]/30 whitespace-nowrap">
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#86DAFF', display: 'inline-block' }} />
              LIVE
            </span>
          </div>
          <div className="flex flex-col md:flex-row gap-4 items-stretch">
            <div className="flex-1 min-w-0 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <code className="flex-1 px-4 py-3 bg-[#0D192E] rounded-lg font-mono text-sm text-[#E2E8F0] overflow-hidden text-ellipsis whitespace-nowrap" title={`https://smarter.poker/hub/home-games/${pageSlug}`}>
                  Smarter.Poker/Hub/Home-Games/{pageSlug}
                </code>
                <button
                  onClick={async () => {
                    // bug-hunt-zero/B-MGR-10: same fix for the public page URL.
                    const url = `https://smarter.poker/hub/home-games/${pageSlug}`;
                    const ok = await safeCopyToClipboard(url);
                    if (ok) {
                      setPageUrlCopied(true);
                      setTimeout(() => setPageUrlCopied(false), 2000);
                    } else {
                      toast.error(`Couldn't Copy. URL: ${url}`);
                    }
                  }}
                  className="cmd-btn cmd-btn-primary px-4 py-3 whitespace-nowrap"
                >
                  {pageUrlCopied ? 'Copied!' : 'Copy URL'}
                </button>
              </div>
              <div className="flex gap-2 flex-wrap">
                <a
                  href={`https://smarter.poker/hub/home-games/${pageSlug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cmd-btn cmd-btn-secondary px-4 py-2 inline-flex items-center gap-2"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                  Open Live
                </a>
                <button
                  onClick={() => {
                    const txt = encodeURIComponent(`Join Us At ${group?.name || 'Our Poker Home Game'}: https://smarter.poker/hub/home-games/${pageSlug}`);
                    window.open(`https://twitter.com/intent/tweet?text=${txt}`, '_blank', 'noopener');
                  }}
                  className="cmd-btn cmd-btn-secondary px-4 py-2 inline-flex items-center gap-2"
                >
                  Share On X
                </button>
                <button
                  onClick={() => {
                    const txt = encodeURIComponent(`Join Us At ${group?.name || 'Our Poker Home Game'}: https://smarter.poker/hub/home-games/${pageSlug}`);
                    window.open(`https://wa.me/?text=${txt}`, '_blank', 'noopener');
                  }}
                  className="cmd-btn cmd-btn-secondary px-4 py-2 inline-flex items-center gap-2"
                >
                  WhatsApp
                </button>
              </div>
              <p className="text-xs text-[#9FB3C8] leading-relaxed">
                This Page Is Indexed By Search Engines And Carries Open Graph Metadata - It'll Render A Rich Preview Card When Shared On Social Media, IMessage, WhatsApp, And Slack.
              </p>
            </div>
            <div className="flex flex-col items-center gap-2 bg-white p-3 rounded-lg self-start">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=0&format=png&data=${encodeURIComponent(`https://smarter.poker/hub/home-games/${pageSlug}`)}`}
                alt="QR Code To Public Page"
                width={140}
                height={140}
                style={{ display: 'block' }}
              />
              <span className="text-[10px] font-bold text-[#0D192E] tracking-wide">SCAN TO JOIN</span>
            </div>
          </div>
        </div>
      )}

      {/* Danger Zone */}
      <div className="cmd-panel border border-[#EF4444]/30 p-6">
        <h3 className="font-semibold text-[#EF4444] mb-4">Danger Zone</h3>
        <p className="text-sm text-[#9FB3C8] mb-4">
          Once You Delete A Group, There Is No Going Back. All Scheduled Games And Member Data Will Be Permanently Removed.
        </p>
        <button
          onClick={() => requestAction({
            eyebrow: 'Danger Zone',
            title: 'Delete This Group?',
            message: 'All Scheduled Games And Member Data Will Be Permanently Removed. This Action Cannot Be Undone.',
            confirmLabel: 'Delete Group',
            destructive: true,
            action: handleDeleteGroup,
          })}
          className="px-4 py-2 bg-[#EF4444] text-white font-medium rounded-lg hover:bg-[#DC2626]"
        >
          Delete Group
        </button>
        {deleteError && (
          <div className="mt-3 flex items-center gap-2 text-sm text-[#EF4444]">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{deleteError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
