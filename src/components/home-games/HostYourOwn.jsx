/**
 * HostYourOwn - shown to a member who gave a sign of hosting: a setup they
 * started and did not finish, or being a regular of other people's games.
 *
 * hg_host_invite answers only for a player checked in to three or more finished
 * games, and never after they put the card away. The link opens the setup
 * wizard with what they usually play; it carries nothing about those hosts.
 *
 * hg_setup_draft_load answers only for the player's own saved setup. Discarding
 * the draft is what puts that card away, on every device.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { hostOwnHref } from '../../lib/home-games/localInterest.mjs';
import styles from './HomeGameLineup.module.css';

export default function HostYourOwn() {
  const [invite, setInvite] = useState(null);
  const [draft, setDraft] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sure, setSure] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let live = true;
    (async () => {
      const saved = await supabase.rpc('hg_setup_draft_load', {});
      if (!live) return;
      if (!saved.error && Number.isFinite(Date.parse(saved.data?.saved_at))) { setDraft(saved.data); return; }
      const { data, error } = await supabase.rpc('hg_host_invite', { p_dismiss: false });
      if (live && !error && data?.ok === true && Number.isInteger(data.invite?.games)) setInvite(data.invite);
    })().catch(() => {});
    return () => { live = false; };
  }, []);
  // The notification links to this card, which is not on the page until it answers.
  useEffect(() => {
    if ((invite || draft) && window.location.hash === '#host-your-own') document.getElementById('host-your-own')?.scrollIntoView({ block: 'center' });
  }, [invite, draft]);
  if (!invite && !draft) return null;
  async function dismiss() {
    if (pending.current) return;
    pending.current = true;
    setFailed(false);
    try {
      if (draft) {
        const { data, error } = await supabase.rpc('hg_setup_draft_clear', {});
        if (error || data?.cleared !== true) throw new Error('Discard Unconfirmed');
        setDraft(null);
      } else {
        const { data, error } = await supabase.rpc('hg_host_invite', { p_dismiss: true });
        if (error || data?.ok !== true || data.invite) throw new Error('Dismiss Unconfirmed');
        setInvite(null);
      }
    } catch { setFailed(true); }
    finally { pending.current = false; }
  }
  const problem = failed && <p role="alert">Could Not Save That. Try Again.</p>;
  if (draft) return <article id="host-your-own" aria-label="Finish Setting Up Your Game">
    <strong>Finish Setting Up Your Game</strong>
    <p>Your Setup Is Saved Where You Left Off. Nothing Is Listed Until You Finish.</p>
    <div className={styles.groups}>
      <a href="/hub/commander/home-games/create">Finish My Game</a>
      {sure ? <>
        <button type="button" onClick={dismiss}>Yes, Discard It</button>
        <button type="button" onClick={() => setSure(false)}>Keep It</button>
      </> : <button type="button" onClick={() => setSure(true)}>Discard Setup</button>}
    </div>
    {sure && <p role="status">Discard Your Saved Game Setup? This Cannot Be Undone.</p>}
    {problem}
  </article>;
  return <article id="host-your-own" aria-label="Host Your Own Game">
    <strong>Host Your Own Game</strong>
    <p>You Have Played {invite.games} Home Games. Start Yours With Your Usual Game Already Filled In. You Choose The Name, The Place And The Players.</p>
    <div className={styles.groups}>
      <a href={hostOwnHref(invite)}>Set Up My Game</a>
      <button type="button" onClick={dismiss}>No Thanks</button>
    </div>
    {problem}
  </article>;
}
