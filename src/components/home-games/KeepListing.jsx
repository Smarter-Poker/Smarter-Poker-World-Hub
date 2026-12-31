/**
 * KeepListing - "Is Your Game Still Running?" answered with one tap.
 *
 * hg_keep_listing reads or answers for the owner and co-hosts. In a host's own
 * pages it asks where the listing stands and stays silent unless there is
 * something to answer; `inline` (a notification row) shows the button at once.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

const button = { minHeight: 44, padding: '10px 16px', borderRadius: 10, border: '1px solid #8099b6', background: 'linear-gradient(#1a73de,#103b93)',
  color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' };

async function ask(group, keep) {
  const { data, error } = await supabase.rpc('hg_keep_listing', { p_group: group, p_keep: keep });
  if (error || data?.ok !== true || data.group !== group || (keep && data.kept !== true)) throw new Error('Listing Unconfirmed');
  return data;
}

export default function KeepListing({ groupId, inline = false, onKept }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const pending = useRef(false);
  useEffect(() => {
    if (inline || !groupId) return undefined;
    let live = true;
    // A read that fails shows nothing: it is not news that the listing is in trouble.
    ask(groupId, false).then(data => { if (live) setState(data); }, () => {});
    return () => { live = false; };
  }, [groupId, inline]);

  if (!groupId) return null;
  if (note === 'kept') return <p role="status" style={{ fontWeight: 700 }}>Your Game Stays Listed. Thank You.</p>;
  if (!inline && !state?.asked && !state?.hidden) return null;

  async function keep(event) {
    event.stopPropagation();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNote('');
    try { await ask(groupId, true); setNote('kept'); onKept?.(); }
    catch { setNote('failed'); }
    finally { pending.current = false; setBusy(false); }
  }
  const until = state?.hides_at ? new Date(state.hides_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : '';
  const action = <button type="button" style={button} disabled={busy} onClick={keep}>
    {busy ? 'Saving...' : state?.hidden ? 'List It Again' : 'Yes, Keep It Listed'}</button>;
  const failed = note === 'failed' && <p role="alert">Could Not Confirm. Try Again.</p>;
  if (inline) return <div style={{ marginTop: 10 }}>{action}{failed}</div>;
  return <section className="cmd-panel p-4 mb-4" aria-label="Public Listing">
    <h2 className="font-bold text-white">{state.hidden ? 'Your Game Is Off Public Search' : 'Is Your Game Still Running?'}</h2>
    <p className="text-[#DCEBFA] my-2">{state.hidden
      ? 'It Was Quiet For Two Months And The Question Went Unanswered. Your Group, Members And History Are Unchanged.'
      : 'It Has Been Quiet For Two Months. Tell Us It Is Still On' + (until ? ' Before ' + until : '') + ' Or It Comes Off Public Search. Nothing Is Deleted.'}</p>
    {action}{failed}
  </section>;
}
