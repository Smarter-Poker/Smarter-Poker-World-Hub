import { useEffect, useRef, useState } from 'react';
import { trustErrorMessage } from '../../lib/home-games/trustMessages.mjs';
import { LISTING_AMENITIES, LISTING_STYLES } from '../../lib/home-games/listingOptions.mjs';

// The canonical keys live in listingOptions.mjs; these names are kept for
// existing importers.
export const listingAmenities = LISTING_AMENITIES;
export const listingStyles = LISTING_STYLES;

export function verifiedListing(data, changes) {
  if (!data || typeof data.revision!=='string' || !data.revision.trim() ||
    typeof data.listed!=='boolean' || typeof data.accepting!=='boolean' ||
    typeof data.private!=='boolean' || (data.private && data.listed) ||
    !Array.isArray(data.amenities) || !data.amenities.every(a=>typeof a==='string')) return false;
  if (!changes) return true;
  return data.revision!==changes.revision && data.listed===changes.listed &&
    data.accepting===changes.accepting && data.amenities.length===changes.amenities.length &&
    JSON.stringify([...data.amenities].sort())===JSON.stringify([...changes.amenities].sort());
}

export default function HomeListing({ groupId, ...props }) {
  return groupId ? <ListingEditor key={groupId} groupId={groupId} {...props} /> : null;
}

function ListingEditor({ groupId, onState, onSaved, locked, onDirty, recovered, remember }) {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [confirmPrompt, setConfirmPrompt] = useState('');
  const quickPause = useRef(false);
  const operation = useRef(null);
  const pending = useRef(recovered || null);
  const changed = !!(saved && form && (saved.listed !== form.listed || saved.accepting !== form.accepting ||
    JSON.stringify(saved.amenities) !== JSON.stringify(form.amenities)));
  useEffect(() => {
    if (changed) remember?.(form);
    else if (saved && !pending.current) remember?.(null);
    onDirty?.(saving || changed || !!pending.current);
  }, [changed, saving, onDirty, form, saved]);
  async function run(changes, emergency=false) {
    if (changes && locked) return;
    if (operation.current) return;
    const isWrite = Boolean(changes);
    const token = {};
    operation.current = token;
    quickPause.current = false;
    setStatus('');
    setConfirmPrompt('');
    onState?.(null);
    setBusy(true);
    if (isWrite) setSaving(true);
    try {
      const { supabase } = await import('../../lib/supabase');
      if(token!==operation.current) return;
      const { data, error } = emergency ?
        await supabase.rpc('hg_pause_home_discovery',{p_group:groupId,p_revision:changes.revision}) :
        await supabase.rpc('hg_listing', { p_group_id: groupId, p_changes: changes });
      if (token !== operation.current) return;
      if (error?.message?.includes('OWNER_REQUIRED')) {
        pending.current = null;
        remember?.(null);
        setBlocked(true);
        return;
      }
      if (emergency && error?.message==='ROOM_BUSY') {
        onState?.(saved);
        setStatus(trustErrorMessage(error));
        return;
      }
      if (error || !verifiedListing(data,changes) || (emergency && (data.pausedGroup!==groupId ||
          !Number.isSafeInteger(data.revoked) || !Number.isSafeInteger(data.closed)))) throw new Error('Unable To Confirm Listing');
      setSaved(data);
      onState?.(data);
      setForm(data);
      if (changes) { pending.current = null; remember?.(null); onSaved?.(); }
      else if (pending.current) setStatus('Latest Listing Loaded. Compare With The Unsaved Choices Before Retrying.');
      if (changes) setStatus(emergency ?
        'Discovery Paused · Registration Closed For '+data.closed+' Games · '+data.revoked+' Invitations Revoked. Review Each Setting Before Resuming.' :
        'Listing Preferences Saved.');
    } catch {
      if (token === operation.current) {
        if (changes && !emergency) { pending.current = changes; remember?.(changes); }
        setSaved(null);
        setForm(null);
        setStatus(emergency ? 'Pause Unconfirmed. Reload And Check Registration And Invitations Before Retrying.' :
          changes ? 'Changes Not Confirmed. Reload The Current Listing Before Editing Again.' : 'Could Not Load Listing.');
      }
    } finally {
      if (token === operation.current) {
        operation.current = null;
        setBusy(false);
        if (isWrite) setSaving(false);
      }
    }
  }
  useEffect(() => {
    void run(null);
    return () => { operation.current = null; };
  }, [groupId]);
  if (blocked) return null;
  const field = 'min-h-11 flex items-center gap-3';
  const action = 'sd-button sd-primary disabled:opacity-60';
  function toggle(key, enabled) {
    setForm(old => ({ ...old, accepting: ['invite', 'invite_only'].includes(key) && enabled ? false : old.accepting,
      amenities: enabled ? [...old.amenities.filter(k => !['invite', 'invite_only'].includes(key) || !['invite', 'invite_only'].includes(k)), key] : old.amenities.filter(a => a !== key) }));
  }
  return <section className="smarterdesign sd-panel my-4 space-y-2">
    <h3 className="font-bold">Poker Near Me Listing</h3>
    {saved && <p className="text-sky-100">{saved.private ? 'Private Group' : !saved.listed ? 'Discovery Paused' :
      saved.fresh ? 'Listed In Poker Near Me' : 'Hidden After Inactivity'} · {saved.verified ? 'Verified Page' : 'Unverified Page'}</p>}
    {saved?.confirmedAt && <p>Last Confirmed {new Date(saved.confirmedAt).toLocaleString()}</p>}
    {saved && !saved.fresh && <p>Post A Group Update To Restore Recent Activity.</p>}
    {locked && <p>Save Or Discard Group Changes Before Updating The Listing.</p>}
    {form && pending.current && <div>
      <button type="button" className={action} disabled={busy || locked} onClick={() => {
        const { listed, accepting, amenities } = pending.current;
        pending.current = null;
        const restored = { ...saved, listed: !saved.private && listed, accepting, amenities };
        setForm(restored);
        setStatus('Check These Choices And Confirm To Save.');
        onDirty?.(true);
      }}>Review Unsaved Choices</button>
      <button type="button" className="sd-button" onClick={() => { pending.current = null; setStatus(''); remember?.(null); onDirty?.(false); }}>Keep Latest Listing</button>
    </div>}
    {form && <fieldset disabled={busy || locked}>
      <fieldset disabled={!!confirmPrompt || !!pending.current}>
      <button type="button" className={action} disabled={changed} onClick={()=>{
        quickPause.current = 'emergency';
        setConfirmPrompt('Hide The Public Listing And Social Page, Stop Automatic Scheduling, Close Registration For Open Games And Revoke All Unused One-Time Invitations? Existing Seats And Members Stay. Reopen Each Setting Separately. Revoked Links Cannot Be Restored.');
      }}>Emergency Privacy Pause</button>
      {saved?.listed && <div className="sd-panel p-3 space-y-2">
        <button type="button" className={action} disabled={changed} onClick={()=>{
          quickPause.current = true;
          setForm({...saved,listed:false,accepting:false});
          setConfirmPrompt('Pause Poker Near Me And Social Discovery And Stop Advertising Openings? Existing Members, Games And Invitations Remain In Place.');
        }}>Pause Public Discovery</button>
        <p>A Discovery Pause Alone Leaves Invitations And Registration Unchanged.</p>
        {changed && <p>Save Or Discard Listing Changes First.</p>}
      </div>}
      <label className={field}><input type="checkbox" checked={form.listed} disabled={form.private}
        onChange={e => setForm(old => ({ ...old, listed: e.target.checked }))} /> List Publicly In Poker Near Me</label>
      <p>{form.private ? 'Private Groups Stay Off The Public Directory.' : 'Pausing Also Unlists Your Social Page. Approved Members Keep Access.'}</p>
      <label className={field}><input type="checkbox" checked={form.accepting}
        onChange={e => setForm(old => ({ ...old, accepting: e.target.checked,
          amenities: old.amenities.filter(k => !['invite', 'invite_only'].includes(k)) }))} /> Advertise That New Players Are Welcome</label>
      <label className={field}><input type="checkbox" checked={form.amenities.includes('invite')}
        onChange={e => toggle('invite', e.target.checked)} /> Ask Players To Wait For An Invitation</label>
      <label className={field}><input type="checkbox" checked={form.amenities.includes('invite_only')}
        onChange={e => toggle('invite_only', e.target.checked)} /> Label This Game Invitation Only</label>
      <p>These Labels Do Not Change Membership And Approval Rules. Confirm Availability Every Seven Days.</p>
      {[['Amenities', listingAmenities], ['Atmosphere And Games', listingStyles]].map(([title, options]) =>
      <div key={title} className="grid grid-cols-1 sm:grid-cols-2">
        <h4 className="font-semibold text-sky-200 col-span-full pt-3">{title}</h4>
        {Object.entries(options).map(([key, title]) => <label className={field} key={key}>
          <input type="checkbox" checked={form.amenities.includes(key)} onChange={e => toggle(key, e.target.checked)} />
          {title}
        </label>)}
      </div>)}
      <button type="button" className={action} onClick={() => {
        if (saved.listed !== form.listed) {
          setConfirmPrompt(form.listed
            ? 'Publish Your Social Page And Show This Group In Poker Near Me?'
            : 'Pause Public Discovery And Unlist The Social Page?');
          return;
        }
        void run({ listed: form.listed, accepting: form.accepting, amenities: form.amenities, revision: form.revision });
      }}>Save And Confirm Listing</button>
      {changed && <button type="button" className="sd-button" onClick={()=>setForm(saved)}>Discard Listing Edits</button>}
      </fieldset>
      {confirmPrompt && <div role="dialog" aria-modal="true" aria-label="Confirm Listing Change" className="rounded-xl border border-[#445E77] bg-[#0A1829] p-4 mt-3 space-y-3">
        <p className="text-sky-100">{confirmPrompt}</p>
        <div className="flex gap-2">
          <button type="button" className="sd-button" onClick={() => { if (quickPause.current) setForm(saved); quickPause.current=false; setConfirmPrompt(''); }}>Cancel</button>
          <button type="button" className={action} onClick={() => {
            setConfirmPrompt('');
            if (quickPause.current==='emergency') {
              void run({listed:false,accepting:false,amenities:saved.amenities,revision:saved.revision},true);
              return;
            }
            void run({ listed: form.listed, accepting: form.accepting, amenities: form.amenities, revision: form.revision });
          }}>Confirm Listing Change</button>
        </div>
      </div>}
    </fieldset>}
    {!busy && !form && <button type="button" className={action} onClick={() => run(null)}>Reload Listing</button>}
    <p role="status">{busy ? 'Checking Listing' : status}</p>
  </section>;
}
