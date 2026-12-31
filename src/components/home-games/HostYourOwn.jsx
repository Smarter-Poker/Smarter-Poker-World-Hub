/**
 * HostYourOwn - shown to a regular of other people's games who hosts nothing.
 *
 * hg_host_invite answers only for a player checked in to three or more finished
 * games, and never after they put the card away. The link opens the setup
 * wizard with what they usually play; it carries nothing about those hosts.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { hostOwnHref } from '../../lib/home-games/localInterest.mjs';
import styles from './HomeGameLineup.module.css';

export default function HostYourOwn() {
  const [invite, setInvite] = useState(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let live = true;
    supabase.rpc('hg_host_invite', { p_dismiss: false }).then(({ data, error }) => {
      if (live && !error && data?.ok === true && Number.isInteger(data.invite?.games)) setInvite(data.invite);
    }, () => {});
    return () => { live = false; };
  }, []);
  // The notification links to this card, which is not on the page until it answers.
  useEffect(() => {
    if (invite && window.location.hash === '#host-your-own') document.getElementById('host-your-own')?.scrollIntoView({ block: 'center' });
  }, [invite]);
  if (!invite) return null;
  async function dismiss() {
    if (pending.current) return;
    pending.current = true;
    setFailed(false);
    try {
      const { data, error } = await supabase.rpc('hg_host_invite', { p_dismiss: true });
      if (error || data?.ok !== true || data.invite) throw new Error('Dismiss Unconfirmed');
      setInvite(null);
    } catch { setFailed(true); }
    finally { pending.current = false; }
  }
  return <article id="host-your-own" aria-label="Host Your Own Game">
    <strong>Host Your Own Game</strong>
    <p>You Have Played {invite.games} Home Games. Start Yours With Your Usual Game Already Filled In. You Choose The Name, The Place And The Players.</p>
    <div className={styles.groups}>
      <a href={hostOwnHref(invite)}>Set Up My Game</a>
      <button type="button" onClick={dismiss}>No Thanks</button>
    </div>
    {failed && <p role="alert">Could Not Save That. Try Again.</p>}
  </article>;
}
