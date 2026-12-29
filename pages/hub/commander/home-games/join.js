/**
 * /hub/commander/home-games/join - redeem a home-game invite code.
 *
 * WHY THIS FILE EXISTS (audit 2026-08-12, finding C-9)
 * Four separate places already linked here and the page did not exist:
 *
 *   pages/home-game/[code].js:330                 router.push('.../join?code=' + code)
 *   pages/api/public/home-game/[code].js:106,195  join_request: '.../join?code=' + code
 *   pages/api/public/home-games/[slug].js:145     join_request: '.../join?slug=' + slug
 *
 * Next.js resolved /hub/commander/home-games/join against the sibling
 * dynamic route [id].js with id="join", which then tried to load a group
 * whose id is the literal string "join" and rendered "Group Not Found".
 *
 * That is the primary conversion path for the whole feature: a player finds
 * a game, taps join, and lands on a dead end. Every share link, every public
 * API response advertising `join_request`, and the invite-code entry flow
 * funnel through this URL.
 *
 * It accepts either ?code= (invite code) or ?slug= (public page slug) and
 * posts to the same endpoint the working in-page join button uses, so there
 * is exactly one join implementation.
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { Loader2 } from 'lucide-react';
import {supabase} from '../../../../src/lib/supabase';
import SEOHead from '../../../../src/components/seo/SEOHead';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { homeGameJoinOutcome, createHomeGameJoinOperation } from '../../../../src/lib/home-games/joinOutcome.mjs';
import AgeConfirmation from '../../../../src/components/home-games/AgeConfirmation';
import { ensurePlayerAge } from '../../../../src/lib/home-games/terms.mjs';
import { trustErrorMessage } from '../../../../src/lib/home-games/trustMessages.mjs';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

export default function JoinHomeGame() {
  const router = useRouter();
  const localeApi = usePlayerLocale({});
  const tx = (key, fallback, vars = null) =>
    typeof localeApi?.t === 'function' ? localeApi.t(key, vars) : fallback;
  const [pass,setPass]=useState('');
  const [requestCode,setRequestCode]=useState('');
  const [joinedGroup,setJoinedGroup]=useState('');
  // The router can restore its original fragment during hydration. Capture
  // the invitation before the auth redirect, then clean the hydrated route too.
  useEffect(()=>{
    if(new URLSearchParams(location.search).get('pass')!=='1') return;
    const invitation=new URLSearchParams(location.hash.slice(1)).get('pass');
    const valid=invitation && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(invitation);
    if(invitation!==null){
      setPass(valid?invitation:'');
      try {
        if(valid) sessionStorage.setItem('hg-entry-key',invitation);
        else sessionStorage.removeItem('hg-entry-key');
      } catch { /* Keep the in-memory invitation for signed-in browsers. */ }
    } else {
      try { const stored=sessionStorage.getItem('hg-entry-key'); if(stored) setPass(stored); }
      catch { /* Storage is optional. */ }
    }
    if(invitation===null && !router.asPath.includes('#pass=')) return;
    const clean=location.pathname+location.search;
    const scrub=()=>{
      const current=history.state;
      history.replaceState(current ? {...current,as:clean,url:clean} : current,'',clean);
    };
    scrub();
    if(router.isReady && router.asPath.includes('#pass=')){
      router.replace(clean,undefined,{shallow:true,scroll:false}).catch(()=>{
        if(location.pathname+location.search===clean) scrub();
      });
    }
  },[router.isReady,router.asPath]);
  // Preserve the full query so the user returns here after signing in.
  const { checking: authChecking } = useRequireAuth(
    typeof window !== 'undefined'
      ? `/hub/commander/home-games/join${window.location.search || ''}`
      : '/hub/commander/home-games/join'
  );

  const [state, setState] = useState('idle'); // idle | age | joining | pending | joined | error
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [slug, setSlug] = useState(null);
  const submittingRef = useRef(false);
  const joinOperation = useRef(null);
  if (!joinOperation.current) {
    joinOperation.current = createHomeGameJoinOperation(() =>
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `hg_join_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
    );
  }

  const rawCode = typeof router.query.code === 'string' ? router.query.code.trim() : '';
  const rawSlug = typeof router.query.slug === 'string' ? router.query.slug.trim() : '';

  // confirmedAge is true only from the age step's button (click handlers pass an event).
  const doJoin = useCallback(async (confirmedAge) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
    const token = await resolveToken();
    if (!token) return; // useRequireAuth handles the redirect

    // The database refuses a join request without the player age
    // confirmation (AGE_CONFIRMATION_REQUIRED), so ask for it first.
    try {
      await ensurePlayerAge(supabase, confirmedAge === true);
    } catch (ageError) {
      setState('age');
      setMessage(confirmedAge === true ? (trustErrorMessage(ageError) || 'Your Confirmation Could Not Be Saved. Try Again.') : '');
      return;
    }

    if(router.query.pass==='1'){
      if(!pass){setState('error');setMessage('Open The Original Invitation In This Browser.');return;}
      setState('joining');
      try {
        const {data,error}=await supabase.rpc('hg_plan_join',{p_key:pass});
        if(error&&trustErrorMessage(error)){setState('error');setMessage(trustErrorMessage(error));return;}
        if(error||!data?.group)throw new Error();
        setJoinedGroup(data.group);
        setState(data.status==='pending'?'pending':'joined');
        setMessage(data.status==='pending'?'Waiting For Host Approval.':'Your Membership Is Active.');
        try {sessionStorage.removeItem('hg-entry-key');}catch { /* Used links cannot be replayed. */ }
      } catch { setState('unknown');setMessage('Invitation Unconfirmed. It May Have Expired Or Already Been Used.'); }
      return;
    }
    // A slug is not an invite code. Resolve it to the group's code first via
    // the public endpoint, which already returns one for joinable groups.
    let codeToUse = rawCode;
    if (!codeToUse && rawSlug) {
      try {
        const r = await fetch(`/api/public/home-games/${encodeURIComponent(rawSlug)}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error('Home Game Lookup Unavailable');
        const g = j?.data?.group || j?.group || null;
        // club_code only. invite_code was removed from the public payload
        // (it is the membership credential; club_code is the share code) and
        // join_home_group redeems either one - verified in the live function:
        //   p_invite_code = v_group.invite_code OR p_invite_code = v_group.club_code
        codeToUse = g?.club_code || '';
        if (g?.slug || rawSlug) setSlug(g?.slug || rawSlug);
      } catch (err) {
        console.warn('[join] slug resolution failed:', err);
        codeToUse = '';
      }
    }

    if (!codeToUse) {
      setState('error');
      setMessage('That Invite Link Is Missing A Code. Ask The Host To Re-Send It.');
      return;
    }

    setState('joining');
    try {
      const attempt = await joinOperation.current.run(codeToUse, async (idempotencyKey) => {
      const res = await fetch(`/api/commander-home-join/${encodeURIComponent(codeToUse)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Idempotency-Key': idempotencyKey },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const denied = homeGameJoinOutcome({ success: false, error: data?.error || 'Failed To Join Group' });
        setState(denied.state);
        setMessage(denied.message);
        return denied;
      }

      const outcome = homeGameJoinOutcome(data);
      setState(outcome.state);
      setMessage(outcome.message);
      if(['pending','joined'].includes(outcome.state) && data?.group?.id) setJoinedGroup(data.group.id);
      if (data?.group?.slug) setSlug(data.group.slug);
      return outcome;
      });
      if (!attempt) return;
    } catch (err) {
      setState('unknown');
      setMessage('Your Request Could Not Be Confirmed. Review Your Home Games Before Retrying.');
    }
    } finally {
      submittingRef.current = false;
    }
  }, [rawCode, rawSlug, pass, router.query.pass]);

  useEffect(() => {
    if (!router.isReady || authChecking) return;
    if(router.query.pass==='1'){setState('consent');return;}
    if (!rawCode && !rawSlug) {
      setState('error');
      setMessage('This Link Is Missing An Invite Code.');
      return;
    }
    doJoin();
  }, [router.isReady, authChecking, rawCode, rawSlug, doJoin,router.query.pass]);

  useEffect(()=>{
    let current=true;
    setRequestCode('');
    if(state==='pending'&&joinedGroup){
      supabase.rpc('hg_game_desk',{p_group:joinedGroup,p_action:'referral_code'}).then(({data,error})=>{
        if(current&&!error&&data?.code)setRequestCode(data.code);
      },()=>{if(current)setRequestCode('');});
    }
    return ()=>{current=false;};
  },[state,joinedGroup]);

  // A new member goes to the game itself: back to the board they came from, or
  // to the room. Without the room's id "Go To The Game" opened the directory.
  const board = router.query.fromBoard==='1' && rawCode ? '/home-game/'+encodeURIComponent(rawCode) : '';
  const goToGroup = () =>
    router.push(state==='joined' && board ? board : joinedGroup ? (state==='joined'?'/hub/commander/home-games/'+encodeURIComponent(joinedGroup):'/hub/commander/home-games') :
      board ? board : slug ? `/hub/home-games/${slug}` : '/hub/home-games');

  return (
    <CommanderPageShell>
      <SEOHead title="Join Home Game" description="Smarter.Poker" noindex={true} />
      <div className="cmd-page flex items-center justify-center px-4" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        <main className="cmd-panel hg-join max-w-md w-full text-center p-5">
          <div className="flex justify-end mb-3">
            <PlayerLocaleSwitcher />
          </div>
          {(authChecking || state === 'idle' || state === 'joining') && (
            <>
              <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_join_joining_title', 'Joining The Game')}</h1>
              <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE] mx-auto mb-4" aria-hidden="true" />
              <p className="text-sm text-[#9FB3C8]" role="status" aria-live="polite">{tx('hg_join_redeeming', 'Redeeming Your Invite Code...')}</p>
            </>
          )}

          {state==='age' && <>
            <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_join_confirm_age_title', 'Confirm Your Age')}</h1>
            <p className="text-sm text-[#9FB3C8] mb-4">Home Games Are For Adults Only. Confirm Once To Request A Seat.</p>
            <div className="mb-4"><AgeConfirmation checked={ageConfirmed} onChange={setAgeConfirmed} /></div>
            {message && <p className="text-sm text-[#F87171] mb-4" role="alert">{message}</p>}
            <button type="button" className="cmd-btn cmd-btn-primary px-4 h-11" disabled={!ageConfirmed} onClick={() => doJoin(true)}>{tx('hg_join_confirm_continue', 'Confirm And Continue')}</button>
          </>}
          {state==='consent' && <>
            <h1>One-Time Home Game Invitation</h1>
            <p>Redeem This Link To Request Membership. The Host’s Approval Rules Still Apply.</p>
            <button type="button" className="cmd-btn cmd-btn-primary" onClick={doJoin}>Redeem Invitation</button>
          </>}
          {state === 'pending' && (
            <>
              <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_join_request_sent', 'Request Sent')}</h1>
              {requestCode&&<details><summary>Ask A Member For A Referral</summary>
                <p>Share This Code Privately With A Member You Know. They Can Recommend You Under Game Night Tools. Host Approval Still Applies.</p>
                <input className="cmd-input w-full" readOnly aria-label="Request Code" value={requestCode} onFocus={e=>e.currentTarget.select()}/>
              </details>}
              <p className="text-sm text-[#9FB3C8] mb-6">{message}</p>
              <button type="button" onClick={goToGroup} className="cmd-btn cmd-btn-primary px-4 h-11">
                {tx('hg_join_view_game', 'View The Game')}
              </button>
            </>
          )}

          {state === 'joined' && (
            <>
              <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_join_you_are_in', 'You Are In')}</h1>
              <p className="text-sm text-[#9FB3C8] mb-6">{message}</p>
              <button type="button" onClick={goToGroup} className="cmd-btn cmd-btn-primary px-4 h-11">
                {tx('hg_join_go_to_game', 'Go To The Game')}
              </button>
            </>
          )}

          {state === 'error' && (
            <>
              <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_join_could_not_join', 'Could Not Join')}</h1>
              <p className="text-sm text-[#9FB3C8] mb-6">{message}</p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button type="button" onClick={() => doJoin()} className="cmd-btn cmd-btn-secondary px-4 h-11">
                  {tx('hg_join_try_again', 'Try Again')}
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/hub/home-games')}
                  className="cmd-btn cmd-btn-primary px-4 h-11"
                >
                  {tx('hg_join_browse_games', 'Browse Home Games')}
                </button>
              </div>
            </>
          )}
          {state === 'unknown' && (
            <>
              <h1 className="text-xl font-semibold text-white mb-2">{tx('hg_join_not_confirmed', 'Membership Not Confirmed')}</h1>
              <p className="text-sm text-[#9FB3C8] mb-6" role="status">{message}</p>
              <button type="button" onClick={() => router.push('/hub/commander/home-games')} className="cmd-btn cmd-btn-primary px-4 h-11">
                {tx('hg_join_review_my_games', 'Review My Home Games')}
              </button>
            </>
          )}
        </main>
      </div>
    </CommanderPageShell>
  );
}

JoinHomeGame.getLayout = commanderPageLayout;
