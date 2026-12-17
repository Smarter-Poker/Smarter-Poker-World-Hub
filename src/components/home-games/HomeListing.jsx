import { useEffect, useRef, useState } from 'react';

export const listingAmenities = {
  parking: 'Parking', food: 'Food', drinks: 'Drinks', accessible: 'Wheelchair Access',
  smoke_free: 'Smoke Free', dealer: 'Dealer Provided', beginners: 'Beginner Friendly',
};

export default function HomeListing({ groupId }) {
  return groupId ? <ListingEditor key={groupId} groupId={groupId} /> : null;
}

function ListingEditor({ groupId }) {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const operation = useRef(null);
  async function run(changes) {
    if (operation.current) return;
    const token = {};
    operation.current = token;
    setStatus('');
    setBusy(true);
    try {
      const { supabase } = await import('../../lib/supabase');
      const { data, error } = await supabase.rpc('hg_listing', { p_group_id: groupId, p_changes: changes });
      if (token !== operation.current) return;
      if (error?.message?.includes('OWNER_REQUIRED')) {
        setBlocked(true);
        return;
      }
      if (error || !data?.revision) throw new Error('Unable to confirm listing');
      setSaved(data);
      setForm(data);
      if (changes) setStatus('Listing Preferences Saved.');
    } catch {
      if (token === operation.current) {
        setSaved(null);
        setForm(null);
        setStatus(changes ? 'Changes Not Confirmed. Reload The Current Listing Before Editing Again.' : 'Could Not Load Listing.');
      }
    } finally {
      if (token === operation.current) { operation.current = null; setBusy(false); }
    }
  }
  useEffect(() => {
    void run(null);
    return () => { operation.current = null; };
  }, [groupId]);
  if (blocked) return null;
  const field = 'min-h-11 flex items-center gap-3';
  const action = 'sd-button sd-primary disabled:opacity-60';
  return <section className="smarterdesign sd-panel my-4 space-y-2">
    <h3 className="font-bold">Poker Near Me Listing</h3>
    {saved && <p className="text-sky-100">{saved.private ? 'Private Group' : !saved.listed ? 'Discovery Paused' :
      saved.fresh ? 'Listed In Poker Near Me' : 'Hidden After Inactivity'} · {saved.verified ? 'Verified Page' : 'Unverified Page'}</p>}
    {saved?.confirmedAt && <p>Last Confirmed {new Date(saved.confirmedAt).toLocaleString()}</p>}
    {saved && !saved.fresh && <p>Post A Group Update To Restore Recent Activity.</p>}
    {form && <fieldset disabled={busy}>
      <label className={field}><input type="checkbox" checked={form.listed} disabled={form.private}
        onChange={e => setForm({ ...form, listed: e.target.checked })} /> List Publicly In Poker Near Me</label>
      <p>{form.private ? 'Private Groups Stay Off The Public Directory.' : 'Pausing Also Unlists Your Social Page. Approved Members Keep Access.'}</p>
      <label className={field}><input type="checkbox" checked={form.accepting}
        onChange={e => setForm({ ...form, accepting: e.target.checked })} /> Advertise That New Players Are Welcome</label>
      <p>Membership And Approval Rules Stay The Same. Confirm Availability Every Seven Days.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2">
        {Object.entries(listingAmenities).map(([key, title]) => <label className={field} key={key}>
          <input type="checkbox" checked={form.amenities.includes(key)} onChange={e => setForm({ ...form,
            amenities: e.target.checked ? [...form.amenities, key] : form.amenities.filter(a => a !== key) })} />
          {title}
        </label>)}
      </div>
      <button type="button" className={action} onClick={() => {
        if (saved.listed !== form.listed && !window.confirm(form.listed
          ? 'Publish Your Social Page And Show This Group In Poker Near Me?'
          : 'Pause Public Discovery And Unlist The Social Page?')) return;
        void run({ listed: form.listed, accepting: form.accepting, amenities: form.amenities, revision: form.revision });
      }}>Save And Confirm Listing</button>
    </fieldset>}
    {!busy && !form && <button type="button" className={action} onClick={() => run(null)}>Reload Listing</button>}
    <p role="status">{busy ? 'Checking Listing' : status}</p>
  </section>;
}
