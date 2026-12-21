import { useCallback, useEffect, useRef, useState } from 'react';
import { formats, runbackPendingPollMs, seriesTerms } from '../../../lib/trivia/pvpRunback.mjs';

const refusals = {
    match_not_found:'Match Unavailable.',
    invitation_expired:'This Invitation Has Expired.',
    invitation_pending:'Another Invitation Is Awaiting A Response.',
    invitation_closed:'This Invitation Has Closed.',
    opponent_unavailable:'This Pairing Is Currently Unavailable.',
    terms_mismatch:'The Entry Terms Changed. Review The Current Offer.',
    rules_quote_stale:'Entry Terms Changed. Refresh To Review Them.',
    pvp_joins_paused:'New Entries Are Paused.',
    insufficient_funds:'Insufficient Diamonds For This Match.',
    no_questions_available:'No Fresh Shared Question Set Is Available.',
    match_not_settled:'Wait For The Match To Settle.',
};

export default function PvpRunback({source, request, quote, refreshQuote, resume, busy, setBusy, eventCount, focus}) {
    const [info,setInfo]=useState(null);
    const [loaded,setLoaded]=useState(false);
    const [error,setError]=useState('');
    const [selection,setSelection]=useState('rematch');
    const write=useRef(false);
    const seq=useRef(0);
    const panel=useRef(null);
    const read=useCallback(async () => {
        if (write.current) return;
        const requestId=++seq.current;
        try {
            const data=await request('runback',{method:'GET',params:{sourceMatchId:source || undefined}});
            if (seq.current!==requestId) return;
            setInfo(data.runback);
            setLoaded(true);
            setError('');
            if (data.runback?.status==='paired') await resume(data.runback.matchId);
        } catch {
            if (seq.current===requestId) {
                setError('Cannot Confirm Match Status. Refresh Before Entering.');
                setLoaded(false);
            }
        }
    },[request,source,resume]);
    useEffect(()=>{
        void read();
        const onFocus=()=>void read();
        window.addEventListener('focus',onFocus);
        return ()=>{seq.current++; window.removeEventListener('focus',onFocus);};
    },[read,eventCount]);
    useEffect(()=>{if (focus) panel.current?.scrollIntoView({block:'center'});},[focus,loaded]);

    const pending=info?.status==='pending';
    useEffect(()=>{
        if (!pending || !loaded || !info?.expiresAt) return undefined;
        const expiry=Date.parse(info.expiresAt)-Date.now();
        // Recovery if the public invalidation is missed, and the read that
        // lets an opponent's answer land promptly whoever the opponent is
        // (ledger 193). Only the server decides whether a wager exists or an
        // invitation has expired.
        const timer=window.setTimeout(read,runbackPendingPollMs(expiry));
        return ()=>window.clearTimeout(timer);
    },[pending,loaded,info,read]);
    const terms=seriesTerms(info,source,quote,selection);
    const mode=pending ? info.format : (info?.nextFormat || selection);
    const tier=quote?.stakes?.find(row=>row.stake===info?.stake);
    const act=async body=>{
        if (!body || busy || write.current || !loaded) return;
        write.current=true;
        ++seq.current;
        setBusy('runback');
        setError('');
        try {
            const {runback}=await request('runback',{body});
            if (!runback) throw new Error('missing_runback');
            setInfo(runback);
            if (runback.status==='paired') await resume(runback.matchId);
        } catch (err) {
            // The original source match is also the durable idempotency key.
            // An uncertain write must be resolved by a read, never another POST.
            setLoaded(false);
            setError(refusals[err?.payload?.error] || 'Entry Outcome Unconfirmed. Check Match Status Before Trying Again.');
            if (err?.payload?.error==='rules_quote_stale') void refreshQuote();
        } finally {
            write.current=false;
            setBusy(null);
        }
    };
    const refresh=<button type="button" className="pvp-control" onClick={()=>{void refreshQuote();void read();}} disabled={busy}>Check Match Status</button>;
    if (!source && !info && !error) return null;
    return <section className="pvp-panel" data-pvp-runback={info?.status || 'loading'} ref={panel}>
        <h3 className="trivia-pvp-section-title">{pending ? 'Match Invitation' : 'Same Opponent'}</h3>
        {error && <p role="alert">{error}</p>}
        {!loaded && !error && <p role="status">Checking Match Status...</p>}
        {loaded && !info && <p>Match Unavailable.</p>}
        {loaded && info && <>
            <strong data-preserve-case="true">{info.opponentName}</strong>
            {info.bestOf>1 && <p>{formats[info.format]} · Game {info.gameNumber} · {info.myWins} - {info.opponentWins}</p>}
            {pending && <p role="status">{info.myConfirmed?'Awaiting Acceptance':'Invitation Received'} · {formats[mode]}{info.expiresAt && ' · Expires '+new Date(info.expiresAt).toLocaleTimeString()}</p>}
            {info.status==='paired' && <p role="status">Paired. Restoring Match...</p>}
            {info.status==='complete' && !info.nextFormat && <p>{formats[info.format]} Complete</p>}
            {info.status==='expired' && <p>Invitation Expired</p>}
            {info.status==='cancelled' && <p>Invitation Cancelled</p>}
            {info.canConfirm && !(pending && info.myConfirmed) && <>
                {!pending && !info.nextFormat && <div role="group" aria-label="Match Format">
                    {Object.entries(formats).map(([id,text])=><button className="pvp-control" type="button" key={id}
                        data-format={id} aria-pressed={mode===id} disabled={busy} onClick={()=>setSelection(id)}>{text}</button>)}
                </div>}
                <p>{mode==='sudden_death'?'Win By Answering Correctly When Your Opponent Misses. A Tie After 20 Questions Returns Both Stakes.':
                    mode==='rematch'?'Play A Fresh Match Against This Opponent.':'Confirm And Pay For Each Game Separately. A Majority Ends The Series Early. Ties Count As Games And Return Both Stakes. No Series Bonus.'}</p>
                {tier && <p>Stake {tier.stake} · Pot {tier.pot} · Rake {tier.rake} · Winner Receives {tier.possibleReturn} Diamonds</p>}
                {terms ? <button className="pvp-control" type="button" data-pvp-confirm-game="true" disabled={busy}
                    onClick={()=>void act(terms)}>Confirm {formats[mode]} For {terms.stake} Diamonds</button> :
                    <p>Check Your Balance And Current Terms Before Joining.</p>}
            </>}
            {!info.canConfirm && info.status==='available' && <p>This Pairing Is Currently Unavailable.</p>}
            {pending && info.canCancel && <button type="button" className="pvp-control" disabled={busy}
                onClick={()=>void act({action:'cancel',sourceMatchId:info.sourceMatchId})}>Cancel Invitation</button>}
        </>}
        {refresh}
    </section>;
}
