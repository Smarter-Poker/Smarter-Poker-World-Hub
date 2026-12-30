import { useRef, useState } from 'react';
import { tabChunk } from './tabChunk';

const HouseRulesEditor = tabChunk(() => import('../HouseRulesPanel'));
import { AlertCircle, Megaphone, Users } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import { busEmit } from '../../../engine/EventBus';
import { getAccessToken } from '../../../lib/authUtils';
import { safeCopyToClipboard } from '../../../lib/clipboard';
import PublicCode from '../PublicListingCode';
import HomeListing from '../HomeListing';
import { ExportEverything, ExportRoster, TransferGroup } from '../HostTools';
import { PaymentWordingWarning } from '../PaymentSafetyNotice';
import { scheduleEmbedCode } from '../../../lib/home-games/scheduleEmbed.mjs';
import { houseRulesPatch, houseRulesSaved, roomClock, changesAutomaticSchedule, calendarView, calendarPatch, resolveConflict, settingEffects, changesFor, confirmedGroup, discoveryState, fields, rebaseDraft, settingsError } from '../../../lib/home-games/hostSettings.mjs';
import { scheduleTimeZoneForVenue, venueTimeZone } from '../../../lib/poker-near-me/pnmToday.mjs';
import SettingsOverview, { AutomaticScheduling, ConflictReview, useRoomRecovery } from './SettingsOverview';
import styles from './SettingsOverview.module.css';
async function copyRoomValue(value, setCopied, fallback) {
  if (!value) return;
  if (!await safeCopyToClipboard(value)) return toast.error(fallback);
  setCopied(true);
  setTimeout(() => setCopied(false), 2000);
}
export default function SettingsTab({
  id, schedule, group: incoming, history, draft, setDraft, listingDraft, setListingDraft, events, canEdit, stale, socialPageId,
  currentUserId, onGroupSaved, members, isGroupOwner, pageSlug, router, fetchData, requestAction,
  deletingGroupRef, deleteError, setDeleteError, setActiveTab, setBroadcastOpen, onSetActive,
}) {
  const current=calendarView(incoming);
  const [copySuccess, setCopySuccess] = useState(false);
  const [pageUrlCopied, setPageUrlCopied] = useState(false);
  const [embedCopied, setEmbedCopied] = useState(false);
  async function handleDeleteGroup() {
    if (!ownerActions || deletingGroupRef.current) return;
    deletingGroupRef.current = true;
    setDeleteError(null);
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/home-games/groups/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || `Couldn't Delete Group (${res.status})`;
        throw new Error(msg);
      }
      if (data.success !== true) throw new Error(data.error?.message || 'Failed To Delete Group');
      busEmit.dataMutated('home-games');
      router.push('/hub/commander/home-games');
    } catch (error) {
      console.warn('Delete group failed:', error);
      setDeleteError(error && error.message ? error.message : 'Failed To Delete Group');
    } finally {
      deletingGroupRef.current = false;
    }
  }
  const [notice, setNotice] = useState('');
  const [previewBlocked,blockSharing] = useState(true);
  const [listing, setListing] = useState(null);
  const [listingBusy, setListingBusy] = useState(!!listingDraft);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const base = draft?.base || current;
  const group = { ...current, ...draft?.values };
  const changes = changesFor(base, draft?.values || {});
  const changed = Object.keys(changes);
  const clock = roomClock(group, venueTimeZone);
  const [confirmedDraft, confirmDraft] = useState(null);
  const reviewClock = clock.mismatch && changesAutomaticSchedule(group,changes);
  const clockPending = reviewClock && confirmedDraft !== draft;
  const conflict = current.updated_at !== base.updated_at;
  const status = discoveryState(current, listingBusy ? null : listing, pageSlug);
  const editable = canEdit && !stale && !saving && !listingBusy;
  const ownerActions=!!currentUserId && current.id===id && isGroupOwner && editable && !draft && current.owner_id===currentUserId;
  const conflicts=(draft?.conflicts||[]).filter(k=>changed.includes(k));
  const {recover,reviewUndo,forget,saveCopy,rememberUndo,copiedFields,recovered,prior} =
    useRoomRecovery({current,currentUserId,canEdit,isGroupOwner,draft,base,setNotice});
  function decide(k,keep) {
    if (!editable || conflict || lock.current) return;
    setDraft(resolveConflict(draft,k,keep));
    setNotice('');
  }
  function edit(key, value) {
    if (!editable || lock.current) return;
    setNotice('');
    const values = { ...draft?.values, [key]: value };
    const dirty = Object.keys(values).some(k => k==='typical_time' ?
      Object.hasOwn(changesFor(base,values),k) : String(values[k] ?? '') !== String(base[k] ?? ''));
    if ((!draft && recovered) || !dirty) forget();
    const pending=conflicts.filter(k=>k!==key || Object.hasOwn(changesFor(base,values),k));
    setDraft(dirty ? {id, user:currentUserId, base, values, conflicts:pending} : null);
  }
  function restore(values) {
    if (!editable || draft || lock.current || !values) return;
    setDraft({id, user:currentUserId, base:current, values});
    setNotice('Previous Values Staged. Review Before Saving.');
    if (typeof document !== 'undefined') document.getElementById('hg-review')?.focus();
  }
  function review() {
    if (!editable || lock.current || !draft) return;
    forget();
    const next = rebaseDraft(base, draft.values, current);
    const unresolved=[...new Set([...conflicts,...next.conflicts])].filter(k=>Object.hasOwn(next.draft,k));
    setDraft(Object.keys(next.draft).length ? {id,user:currentUserId,base:current,values:next.draft,conflicts:unresolved} : null);
    setNotice(next.conflicts.length ? 'Check Overlapping Changes Before Saving. ' + next.conflicts.map(k=>fields[k]).join(', ') : 'Current Settings Loaded. Review Remaining Edits.');
  }
  const patchGroup = (token, body) => fetch(`/api/commander/home-games/groups/${id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  async function handleUpdateSettings() {
    if (!editable || lock.current || conflict || conflicts.length || !changed.length) return;
    if (current.id!==id || draft?.id!==id || !currentUserId || draft.user!==currentUserId) {
      setNotice('Refresh To Verify Your Group And Account.');
      return;
    }
    if ((!isGroupOwner || current.owner_id!==currentUserId) && changed.some(k=>['calendar_skip','calendar_anchor','auto_generate_games','auto_generate_weeks_ahead'].includes(k))) {
      setNotice('Only The Owner Can Change The Automatic Calendar Here.');
      return;
    }
    const problem = settingsError(base, changes);
    if (problem) { setNotice(problem); return; }
    if (clockPending) { setNotice('Confirm The Room Time Zone Before Scheduling.'); return; }
    lock.current = true;
    setSaving(true);
    setNotice('');
    try {
      const token = getAccessToken();
      if (!token) { setNotice('Sign In Again To Save Your Changes.'); return; }
      const res = await patchGroup(token, { ...calendarPatch(base,changes), expected_updated_at: base.updated_at });
      const data = await res.json();
      if (token!==getAccessToken()) {
        setNotice('Session Changed. Refresh Before Reviewing The Save.');
        void fetchData();
        return;
      }
      if (!res.ok || !confirmedGroup(data, id, changes) || data.group.updated_at===base.updated_at) {
        if (res.status === 409 || res.status === 401 || res.status === 403 || res.ok) void fetchData();
        setNotice(res.status === 409 ? 'Settings Changed Elsewhere. Review The Latest Version.' :
          data?.error?.message || (typeof data?.error === 'string' ? data.error : 'Save Unconfirmed. Refresh And Review Your Edits.'));
        return;
      }
      rememberUndo(data.group,changes);
      forget(); setDraft(prev => prev === draft ? null : prev);
      if (changes.visibility) setListing(null);
      onGroupSaved(data.group);
      setNotice('Settings Saved.');
      toast.success('Settings Updated');
    } catch {
      setNotice('Save Unconfirmed. Check The Latest Version Before Trying Again.');
      void fetchData();
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function saveHouseRules(rules) {
    const patch=houseRulesPatch(current,rules), token=getAccessToken();
    if (!editable || draft || !patch || !token || lock.current) return false;
    lock.current=true;
    try {
      const res=await patchGroup(token,patch), data=await res.json();
      if (!res.ok || token!==getAccessToken() || !houseRulesSaved(data,current,rules)) throw new Error('Unconfirmed');
      onGroupSaved(data.group);
      return true;
    } catch { void fetchData(); return false; } finally { lock.current=false; }
  }
  return (
    <div className={styles.editor + ' space-y-4'}>
      {recovered && !draft && editable && <div className={styles.save}>
        <p>Unsaved Defaults · {Object.keys(recovered).map(k=>fields[k]).join(', ')}</p>
        <button type="button" onClick={()=>{const saved=recover();if(saved){forget();restore(saved);}else setNotice('Device Copy Changed Or Expired. Review The Latest Copy.');}}>Review Unsaved Defaults</button>
        <button type="button" onClick={forget}>Dismiss</button>
      </div>}
      {prior && !draft && editable && <div className={styles.save}>
        <p>Your Last Save In This Tab · {Object.keys(prior).map(k=>fields[k]).join(', ')}</p>
        <button type="button" onClick={()=>restore(reviewUndo())}>Review My Previous Defaults</button>
      </div>}
      <SettingsOverview {...{group, events, members, ownerActions, currentUserId, setActiveTab, status, socialPageId, draft, history, isGroupOwner, schedule, pageSlug, stale, editable, restore, listingBusy, blockSharing, previewBlocked}} />
      {!canEdit && <p>Only Owners And Administrators Can Edit Group Details.</p>}
      {isGroupOwner && <div tabIndex={-1} id="hg-listing"><HomeListing groupId={id} key={id+current.visibility} onState={setListing} onDirty={setListingBusy}
        recovered={listingDraft?.values} remember={values=>setListingDraft(values ? {id, user:currentUserId, values} : null)}
        onSaved={() => { void fetchData(); }} locked={!!draft || stale || saving}/></div>}
      {canEdit && !stale && <ExportRoster groupId={id} groupName={current.name} />}
      {ownerActions && <div id="transfer-group"><TransferGroup groupId={id} members={members} ownerId={group?.owner_id} onDone={() => fetchData()} /></div>}
      <button type="button" className="cmd-btn" onClick={()=>setActiveTab('planner')}>{isGroupOwner ? 'Private Invitations, Arrival And House Rules' : 'Game Planner And House Rules'}</button>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button onClick={() => router.push(`/hub/commander/home-games/${id}/roster`)} className="cmd-panel p-4 flex flex-col items-center gap-2 hover:bg-[#1A2E4A] transition-colors text-center">
          <Users className="w-6 h-6 text-[#22D3EE]" /><span className="text-sm font-semibold text-white">Database Of Players</span>
          <span className="text-xs text-[#9FB3C8]">View And Manage Full Roster</span>
        </button>
        <button onClick={() => setBroadcastOpen(true)} className="cmd-panel p-4 flex flex-col items-center gap-2 hover:bg-[#1A2E4A] transition-colors text-center">
          <Megaphone className="w-6 h-6 text-[#22D3EE]" /><span className="text-sm font-semibold text-white">Broadcast</span>
          <span className="text-xs text-[#9FB3C8]">Message All Players</span>
        </button>
      </div>
      {listingBusy && <p role="status">Finish Listing Changes Before Editing Group Details.</p>}
      <form onSubmit={event => { event.preventDefault(); void handleUpdateSettings(); }}>
      <fieldset disabled={!editable} className="space-y-4">
      <div className="cmd-panel p-6">
        <h3 className="font-semibold text-white mb-4">Group Settings</h3>
        <div className="space-y-4">
          <div>
            <label htmlFor="hg-setting-name" className="block text-sm font-medium text-white mb-2">Group Name</label>
            <input id="hg-setting-name" type="text" value={group?.name || ''} required maxLength={100} onChange={(e) => edit('name',e.target.value)} className="w-full h-10 px-3 cmd-input" />
          </div>
          <div>
            <label htmlFor="hg-setting-description" className="block text-sm font-medium text-white mb-2">Description</label>
            <textarea id="hg-setting-description" value={group?.description || ''} maxLength={2000} onChange={(e) => edit('description',e.target.value)} rows={3} className="w-full px-3 py-2 cmd-input resize-none" />
            <PaymentWordingWarning texts={[group?.name, group?.description]} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="hg-setting-stakes" className="block text-sm font-medium text-white mb-2">Default Stakes</label>
              <input id="hg-setting-stakes" type="text" value={group?.stakes || ''} maxLength={40} onChange={(e) => edit('stakes',e.target.value)} placeholder="$1/$2" className="w-full h-10 px-3 cmd-input" />
            </div>
            <div>
              <label htmlFor="hg-setting-capacity" className="block text-sm font-medium text-white mb-2">Max Players</label>
              <select id="hg-setting-capacity" value={group?.max_players || 9} onChange={(e) => edit('max_players',parseInt(e.target.value))} className="w-full h-10 px-3 cmd-input">
                {Array.from({length:99},(_,i)=>i+2).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>
        </div>
      </div>
      <div className="cmd-panel space-y-3">
        <h3 className="font-semibold">Game Defaults</h3>
        <label className="block">Game Format
          <input className="cmd-input w-full" list="hg-formats" maxLength={40} value={group.default_game_type ?? ''} onChange={e=>edit('default_game_type',e.target.value)}/>
          <datalist id="hg-formats">{['NLH','PLO','PLO5','PLO6','PLO8','Big O','HORSE','Stud','Short Deck','Mixed'].map(x=><option key={x} value={x}/>)}</datalist>
        </label>
        <label className="block">Home Game Time Zone
          <input id="hg-setting-zone" className="cmd-input w-full" list="hg-timezones" value={group.timezone ?? ''} placeholder={scheduleTimeZoneForVenue(group)} required={group.auto_generate_games === true} onChange={e=>edit('timezone',e.target.value)}/>
          <datalist id="hg-timezones">{(Intl.supportedValuesOf?.('timeZone') || []).map(x=><option key={x} value={x}/>)}</datalist>
        </label>
        {clock.suggested && !clock.ready && <div className="space-y-2">
          <p role="status" className="text-sm text-[#86DAFF]">
            The Usual Time Zone For {group.state} Is {clock.suggested}. Verify Your Room Clock Before Scheduling.
          </p>
          <button type="button" id="hg-use-area-zone" className="cmd-btn cmd-btn-secondary min-h-11"
            onClick={()=>edit('timezone',clock.suggested)}>Use {clock.suggested}</button>
          <p className="text-xs">Review Existing Dates Separately. This Changes The Room Default.</p>
        </div>}
        {['typical_buyin_min','typical_buyin_max'].map(k=><label key={k} className="block">{fields[k]}
          <input className="cmd-input w-full" type="number" min="0" max="1000000" value={group[k] ?? ''} onChange={e=>edit(k,e.target.value)}/>
        </label>)}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <label className="block">City
            <input id="hg-setting-city" className="cmd-input w-full" type="text" maxLength={80} value={group?.city ?? ''} onChange={e=>edit('city',e.target.value)}/>
          </label>
          <label className="block">State
            <input id="hg-setting-state" className="cmd-input w-full" type="text" maxLength={40} value={group?.state ?? ''} onChange={e=>edit('state',e.target.value)}/>
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block">Schedule Cadence
            <select id="hg-setting-frequency" className="cmd-input w-full" value={group?.frequency || ''} onChange={e=>edit('frequency',e.target.value)}>
              <option value="" disabled>Choose A Cadence</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every Two Weeks</option>
              <option value="monthly">Monthly</option>
              <option value="irregular">Irregular</option>
            </select>
          </label>
          <label className="block">Game Days
            <input id="hg-setting-days" className="cmd-input w-full" type="text" maxLength={60} placeholder="Friday,Saturday" value={group?.typical_day ?? ''} onChange={e=>edit('typical_day',e.target.value)}/>
          </label>
          <label className="block">Start Time
            <input id="hg-setting-time" className="cmd-input w-full" type="time" value={/^([01]\d|2[0-3]):[0-5]\d/.test(group?.typical_time || '') ? group.typical_time.slice(0,5) : ''} onChange={e=>edit('typical_time',e.target.value)}/>
          </label>
        </div>
        {isGroupOwner && current.owner_id===currentUserId && <AutomaticScheduling key={group.id} group={group} edit={edit}/>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">Group Logo URL
            <input id="hg-setting-logo" className="cmd-input w-full" type="url" maxLength={1024} placeholder="https://..." value={group?.profile_photo_url ?? ''} onChange={e=>edit('profile_photo_url',e.target.value)}/>
          </label>
          <label className="block">Cover Banner URL
            <input id="hg-setting-cover" className="cmd-input w-full" type="url" maxLength={1024} placeholder="https://..." value={group?.cover_photo_url ?? ''} onChange={e=>edit('cover_photo_url',e.target.value)}/>
          </label>
        </div>
        <p>Use The Game’s Local Time Zone. Check Existing Game Times After Changing This Setting.</p>
      </div>
      <div className="cmd-panel p-6">
        <h3 className="font-semibold text-white mb-1">Contact Info</h3>
        <p className="text-sm text-[#9FB3C8] mb-4">Optional Public Contact Details. Keep Your Home Address And Entry Instructions Out Of These Fields And The Description.</p>
        <div className="space-y-4">
          <div>
            <label htmlFor="hg-setting-phone" className="block text-sm font-medium text-white mb-2">Phone Number</label>
            <input id="hg-setting-phone" type="tel" value={group?.contact_phone || ''} onChange={(e) => edit('contact_phone',e.target.value)} placeholder="(555) 000-0000" maxLength={30} className="w-full h-10 px-3 cmd-input" />
            <p className="text-xs text-[#8FA6BE] mt-1">Use A Public Contact Number Only.</p>
          </div>
          <div>
            <label htmlFor="hg-setting-website" className="block text-sm font-medium text-white mb-2">Website / Social Link</label>
            <input id="hg-setting-website" type="url" value={group?.website_url || ''} onChange={(e) => edit('website_url',e.target.value)} placeholder="https://yoursite.com" maxLength={255} className="w-full h-10 px-3 cmd-input" />
            <p className="text-xs text-[#8FA6BE] mt-1">Link To Your Facebook Group, Website, Or Any Other URL.</p>
          </div>
        </div>
      </div>
      <div className="cmd-panel p-6">
        <h3 className="font-semibold text-white mb-4">Privacy</h3>
        <div className="space-y-3">
          <label className="flex items-center justify-between p-3 bg-[#0D192E] rounded-lg cursor-pointer">
            <div><p className="font-medium text-white">Require Approval</p><p className="text-sm text-[#9FB3C8]">New Members Must Be Approved Before Joining</p></div>
            <input type="checkbox" id="hg-setting-approval" checked={group?.requires_approval ?? true} onChange={(e) => edit('requires_approval',e.target.checked)} className="w-5 h-5 text-[#22D3EE] border-[#445E77] rounded focus:ring-[#22D3EE]" />
          </label>
          <div>
            <label htmlFor="hg-setting-visibility" className="block text-sm font-medium text-white mb-2">Visibility</label>
            <select id="hg-setting-visibility" value={group?.visibility || 'private'} disabled={!isGroupOwner} onChange={(e) => edit('visibility',e.target.value)} className="w-full h-10 px-3 cmd-input">
              <option value="private">Private - Invite Only</option>
              <option value="public">Public - Anyone Can Find</option>
            </select>
            <p className="text-xs text-[#8FA6BE] mt-1">{isGroupOwner ? 'Private Groups Require An Invitation. Public Groups Can Appear In Poker Near Me.' : 'Only The Group Owner Can Change Group Visibility.'}</p>
          </div>
        </div>
      </div>
      </fieldset>
      <div id="hg-review" tabIndex={-1} className={styles.save}>
        <p role="status">{saving ? 'Saving…' : conflict ? 'Another Update Arrived. Review Your Edits.' : notice || (draft ? 'Unsaved Changes' : 'No Pending Edits')}</p>
        {draft && <button type="button" disabled={saving} onClick={()=>{forget();setDraft(null);setNotice('');}}>Discard Edits</button>}
        {conflict && <button type="button" disabled={!editable} onClick={review}>Review Latest</button>}
        <button type="button" disabled={saving} onClick={()=>void fetchData()}>Refresh</button>
        {reviewClock && <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" id="hg-confirm-room-clock" checked={!clockPending} disabled={!editable || conflict}
            onChange={e=>{ confirmDraft(e.target.checked ? draft : null); setNotice(''); }}/>
          <span>Use {group.timezone} For Automatic Games In {group.state}</span>
        </label>}
        <button type="submit" disabled={!editable || clockPending || conflict || !!conflicts.length || !changed.length}>Save Settings</button>
        {draft && <div className="w-full">
          {!conflict && editable && <ConflictReview {...{conflicts,current,changes,decide}}/>}
          {!conflict && !conflicts.length && editable && copiedFields.length>0 && <div>
            <p>Optional Device Copy Includes Only · {copiedFields.map(k=>fields[k]).join(', ')}</p>
            <p>Use Only A Personal Device. Saving A Copy Replaces Your Earlier Device Copy.</p>
            <button type="button" onClick={saveCopy}>Save Defaults On This Device For One Hour</button>
          </div>}
          {changed.filter(k=>!conflicts.includes(k) || conflict).map(k=><p key={k}>{fields[k]} · {String(current[k] ?? 'unset')} → {String(changes[k] ?? 'clear')}</p>)}
          <p>Affects {settingEffects(changed).join(' · ')}</p>
          {changes.visibility && <p>Existing Members Keep Access. The Address Stays Private.</p>}
        </div>}
      </div>
      </form>
      {ownerActions && <div id="invite-players" className="cmd-panel p-6">
        <a className="cmd-btn cmd-btn-primary" href="?tab=planner" onClick={e=>{e.preventDefault();setActiveTab('planner');}}>Invite A Friend With A One-Time Link</a>
        {group.invite_code && <><h3 className="font-semibold text-white mb-4">Invite Code</h3>
        <div className="flex flex-wrap items-center gap-3">
          <code className="flex-1 px-4 py-3 bg-[#0D192E] rounded-lg font-mono text-lg tracking-wider text-center">
            {group?.invite_code || 'N/A'}
          </code>
          <button
            onClick={()=>copyRoomValue(group.invite_code,setCopySuccess,'Could Not Copy. Select The Code To Copy It.')}
            className="cmd-btn cmd-btn-primary px-4 py-3"
          >
            {copySuccess ? 'Copied!' : 'Copy'}
          </button>
        </div>
        {copySuccess && (
          <p className="text-sm text-[#86DAFF] mt-2 font-medium">Invite Code Copied To Clipboard</p>
        )}
        <p className="text-sm text-[#9FB3C8] mt-2">Share This Code With Players You Want To Invite</p></>}
      </div>}
      {status === 'Listed' && pageSlug && !draft && !stale && !previewBlocked && (
        <div className="cmd-panel p-6">
          <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
            <div>
              <h3 className="font-semibold text-white mb-1">Your Public Page</h3>
              <p className="text-sm text-[#9FB3C8]">
                Players Can View Your Public Listing. Sign-In And Group Rules Apply To Requests And Follows.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold bg-[#86DAFF]/15 text-[#86DAFF] border border-[#86DAFF]/30 whitespace-nowrap">
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#86DAFF', display: 'inline-block' }} />
              LIVE
            </span>
          </div>
          <div className="flex flex-col gap-4 items-stretch">
            <div className="flex-1 min-w-0 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <code className="flex-1 px-4 py-3 bg-[#0D192E] rounded-lg font-mono text-sm text-[#E2E8F0] overflow-hidden text-ellipsis whitespace-nowrap" title={`https://smarter.poker/hub/home-games/${pageSlug}`}>
                  Smarter.Poker/Hub/Home-Games/{pageSlug}
                </code>
                <button
                  onClick={()=>copyRoomValue(`https://smarter.poker/hub/home-games/${pageSlug}`,setPageUrlCopied,
                    'Could Not Copy. Select The Link To Copy It.')}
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
                <a className="cmd-btn cmd-btn-secondary px-4 py-2" target="_blank" rel="noopener noreferrer"
                  href={`/club-commander/home-game-qr-poster?group=${encodeURIComponent(pageSlug)}`}>Create QR Poster</a>
                {scheduleEmbedCode(pageSlug) && <button type="button" className="cmd-btn cmd-btn-secondary px-4 py-2"
                  onClick={()=>copyRoomValue(scheduleEmbedCode(pageSlug),setEmbedCopied,'Could Not Copy The Website Schedule Code.')}>
                  {embedCopied ? 'Copied!' : 'Copy Website Schedule Code'}</button>}
                {['Share On X','WhatsApp'].map((label,i)=><button key={label} type="button"
                  onClick={() => {
                    const txt = encodeURIComponent(`View Our Home Game: https://smarter.poker/hub/home-games/${pageSlug}`);
                    window.open((i ? 'https://wa.me/?text=' : 'https://twitter.com/intent/tweet?text=')+txt, '_blank', 'noopener');
                  }} className="cmd-btn cmd-btn-secondary px-4 py-2 inline-flex items-center gap-2">{label}</button>)}
              </div>
              <p className="text-xs text-[#9FB3C8] leading-relaxed">
                Share Only The Public Listing. Send Arrival Details Privately. Paste The Website Schedule Code Into Your Own Site To Show Your Upcoming Games. It Stops Showing Them When You Pause Or Hide The Listing.
              </p>
            </div>
            <PublicCode promotionGroupId={group.id} url={`https://smarter.poker/hub/home-games/${pageSlug}`} />
          </div>
        </div>
      )}
      {editable && current && (
        <div className="cmd-panel p-6">
          {draft && <p className="text-sm">Save Or Discard Your Other Edits Before Changing House Rules.</p>}
          <HouseRulesEditor disabled={saving || !!draft} value={current.settings?.house_rules} onSave={saveHouseRules} />
        </div>
      )}
      {ownerActions && (
      <div className="cmd-panel border border-[#EF4444]/30 p-6">
        <h3 className="font-semibold text-[#EF4444] mb-4">Danger Zone</h3>
        {onSetActive && (
          <div className="mb-5 pb-5 border-b border-[#445E77]">
            <p className="text-sm text-[#9FB3C8] mb-3">{current?.is_active === false ? 'This Group Is Archived And Hidden From Players. Reactivate It To Resume Hosting Games.' : 'Archiving Cancels Open Upcoming Games And Hides The Group While Preserving Past History And Members.'}</p>
            <button type="button" onClick={() => requestAction({
                eyebrow: 'Group Lifecycle', title: current?.is_active === false ? 'Reactivate This Group?' : 'Archive This Group?',
                message: current?.is_active === false ? 'Approved Members Will See The Group Again. Schedule A New Game When You Are Ready.' : 'All Open Scheduled Games Will Be Cancelled And Members Notified. Historical Records Stay Saved For Reactivation.',
                confirmLabel: current?.is_active === false ? 'Reactivate Group' : 'Archive Group',
                destructive: current?.is_active !== false, action: () => onSetActive(current?.is_active === false),
              })} className="px-4 min-h-[44px] bg-[#132240] text-[#86DAFF] border border-[#86DAFF]/40 font-medium rounded-lg hover:bg-[#1E3A5F]">
              {current?.is_active === false ? 'Reactivate Group' : 'Archive Group'}
            </button>
          </div>
        )}
        <p className="text-sm text-[#9FB3C8] mb-4">Once You Delete A Group, There Is No Going Back. All Scheduled Games And Member Data Will Be Permanently Removed.</p>
        <div className="mb-4"><ExportEverything groupId={id} groupName={current.name} /></div>
        <button onClick={() => requestAction({
            eyebrow: 'Danger Zone', title: 'Delete This Group?',
            message: 'All Scheduled Games And Member Data Will Be Permanently Removed. This Action Cannot Be Undone.',
            confirmLabel: 'Delete Group', destructive: true, action: handleDeleteGroup,
          })} className="px-4 py-2 bg-[#EF4444] text-white font-medium rounded-lg hover:bg-[#DC2626]">
          Delete Group
        </button>
        {deleteError && <div className="mt-3 flex items-center gap-2 text-sm text-[#EF4444]"><AlertCircle className="w-4 h-4 flex-shrink-0" /><span>{deleteError}</span></div>}
      </div>)}
    </div>
  );
}
