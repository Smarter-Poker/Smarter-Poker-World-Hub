import {useState,useEffect} from 'react';
import TriviaCardText from '../TriviaCardText';
import {getTrainingSpotForCategory} from '../../../lib/trivia/trainingSpotMap.mjs';
import {avatarSource, division, elapsed, scorePercent, summarizeSeries} from './pvpProgress.mjs';

export function Portrait({src,name}) {
    const [failed,setFailed]=useState('');
    const url=avatarSource(src);
    return <span className="pvp-portrait" aria-hidden="true">{url && url!==failed
        ? <img src={url} alt="" referrerPolicy="no-referrer" width="48" height="48" onError={()=>setFailed(url)} />
        : Array.from(name || '?')[0].toUpperCase()}</span>;
}

export function Scoreboard({match, result, name, self, stage, finalQuestion}) {
    const total=match?.questionCount || 20;
    const a=result ? result.myCorrect : match?.me?.answered || 0;
    const b=result ? result.opponentCorrect : match?.opponent?.answered || 0;
    const [gap,setGap]=useState(a-b);
    useEffect(()=>{if(a-b<gap)setGap(a-b);},[a,b,gap]);
    const caption=result ? 'Final Score' : finalQuestion ? 'Final Question' : gap<0 && a>=b ? 'Caught Up On Locks' : 'Answers Locked';
    function side(person, label, score, ms, opponent) {
        const percent=scorePercent(score,total);
        const valid=percent!==null;
        return <div className="pvp-seat">
            <Portrait src={person?.avatarUrl} name={label}/>
            <strong data-preserve-case="true" data-pvp-opponent-name={opponent ? stage : undefined}>{label}</strong>
            <b>{valid?score:'Pending'}<small> / {total}</small></b>
            {result ? <><span>{valid ? percent+'% Correct':'Awaiting Score'}</span><small>{elapsed(ms)}</small></>
                : <progress aria-label={label+' Locked'} max={total} value={score}/>}
        </div>;
    }
    return <section className="pvp-board" data-pvp-board={stage} aria-label={caption}>
        {side(match?.me,match?.me?.displayName || self,a,result?.myAnswerMs,false)}
        <div className="pvp-center"><strong>VS</strong><small>{caption}</small>{result && <small>Time To Last Answer</small>}</div>
        {side(match?.opponent,name,b,result?.opponentAnswerMs,true)}
    </section>;
}

export function Series({request,opponentKey,name}) {
    const [size,setSize]=useState(3);
    const [rows,setRows]=useState(null);
    const [summary,setSummary]=useState(null);
    const [retry,setRetry]=useState(0);
    useEffect(()=>{
        const ctrl=new AbortController();
        setRows(null);
        request('history',{method:'GET',params:{limit:20,offset:0,opponentKey},signal:ctrl.signal}).then(data=>{
            if(!ctrl.signal.aborted) {
                setSummary(data.summary);
                setRows(data.items.filter(i=>i.opponent?.opponentKey===opponentKey).reverse());
            }
        }).catch(()=>{if(!ctrl.signal.aborted)setRows(false);});
        return ()=>ctrl.abort();
    },[request,opponentKey,retry]);
    if(rows===false)return <button className="pvp-control" onClick={()=>setRetry(x=>x+1)}>Retry Series</button>;
    if(!rows)return <p role="status">Loading Series...</p>;
    const s=summarizeSeries(rows,size);
    return <details data-pvp-series-tracker="true" className="pvp-panel">
        <summary>Best Of {size} Vs <bdi data-preserve-case="true">{name}</bdi> · {s.wins} - {s.losses}</summary>
        {summary && <p>Lifetime · {summary.wins} Wins · {summary.losses} Losses · {summary.ties} Ties · {summary.netDiamonds} Net Diamonds</p>}
        {[3,5].map(n=><button className="pvp-control" key={n} aria-pressed={n===size} onClick={()=>setSize(n)}>Best Of {n}</button>)}
        <p>{s.closed ? (s.wins>s.losses?'Series Won':'Series Lost') : s.decider?'Sudden Death · Next Win Takes The Series':'First To '+((size+1)/2)+' Wins'} · {s.ties} Tied</p>
        <small>Tracked Across Your Latest 20 Meetings. Each Match Settles Separately. Ties Do Not Count Toward The Win Target. No Automatic Entry.</small>
    </details>;
}

export function Practice({items}) {
    const [index,setIndex]=useState(0);
    const [choice,setChoice]=useState(null);
    const missed=items.filter(i=>!i.wasCorrect && Array.isArray(i.options) && Number.isInteger(i.correctIndex) && i.options[i.correctIndex]!=null);
    const q=missed[index];
    if(!missed.length)return null;
    return <details className="pvp-panel" data-pvp-practice="true"><summary>Practice Missed Questions ({missed.length})</summary>
        {!q ? <button className="pvp-control" onClick={()=>setIndex(0)}>Practice Again</button> : <>
        <p>Question {index+1} Of {missed.length} · Practice Only</p>
        <TriviaCardText text={q.question} structured cardStyle="mini" />
        {q.options.map((opt,i)=><button key={i} className="pvp-control" disabled={choice!==null} aria-pressed={choice===i} onClick={()=>setChoice(i)}><TriviaCardText text={opt} cardStyle="mini"/></button>)}
        {choice!==null && <div role="status">
            <strong>{choice===q.correctIndex?'Correct':'Correct Answer'} · <TriviaCardText text={q.options[q.correctIndex]} cardStyle="mini"/></strong>
            {q.explanation && <p><TriviaCardText text={q.explanation} cardStyle="mini"/></p>}
            <button className="pvp-control" onClick={()=>{setChoice(null);setIndex(i=>i+1);}}>{index+1===missed.length?'Finish Practice':'Next Question'}</button>
        </div>}</>}
    </details>;
}

function Leaders({rows}) {
    return <ol>{rows.map((r,i)=><li key={i}><span>{r.rank ? '#'+r.rank+' ' : ''}<bdi data-preserve-case="true">{r.name}</bdi>{r.me?' (You)':''}</span><strong>{r.points} Pts</strong></li>)}</ol>;
}

export function Season({request}) {
    const [data,setData]=useState(null);
    const [retry,setRetry]=useState(0);
    const [period,setPeriod]=useState('week');
    const [message,setMessage]=useState('');
    useEffect(()=>{
        const ctrl=new AbortController();
        setData(null);
        request('season',{method:'GET',signal:ctrl.signal}).then(r=>{
            if(!ctrl.signal.aborted)setData(r.season?.career && r.season.boards ? r.season : false);
        }).catch(()=>{if(!ctrl.signal.aborted)setData(false);});
        return ()=>ctrl.abort();
    },[request,retry]);
    if(data===false)return <button className="pvp-control" onClick={()=>setRetry(n=>n+1)}>Retry Standings</button>;
    if(!data)return <p role="status">Loading Standings...</p>;
    const {career:c,boards,mastery,peers}=data;
    const board=boards[period];
    const weak=mastery.filter(r=>r.attempts-r.correct>=2).sort((a,b)=>a.correct/a.attempts-b.correct/b.attempts)[0];
    const spot=weak && getTrainingSpotForCategory(weak.category);
    const badges=[c.best===20 && 'Perfect Round', c.bestStreak>=3 && 'Three Straight',c.rivalWins>=3 && 'Rivalry Hat Trick',c.todayBest>=15 && 'Daily 15'].filter(Boolean);
    async function share() {
        const text='Smarter.Poker Trivia · Best '+c.best+'/20 · Best Win Streak '+c.bestStreak+(badges.length?' · '+badges.join(' · '):'');
        try {
            if(navigator.share){await navigator.share({text});setMessage('Shared');}
            else {await navigator.clipboard.writeText(text);setMessage('Copied');}
        } catch (err){setMessage(err.name==='AbortError'?'':'Sharing Unavailable');}
    }
    return <section className="pvp-progress" data-pvp-season="ready">
        <details className="pvp-panel"><summary>Standings · {division(boards.week.points)} · {boards.week.points} Weekly Points</summary>
            {Object.entries({week:'Week',month:'Month',previousWeek:'Last Week',previousMonth:'Last Month'}).map(([id,label])=>
                <button className="pvp-control" key={id} aria-pressed={period===id} onClick={()=>setPeriod(id)}>{label}</button>)}
            <p>From {board.start} CT · {board.rank?'Rank '+board.rank+' Of '+board.players:'Unranked'} · {board.points} Points</p>
            <Leaders rows={board.leaders}/>
            <p>Win +3 · Tie +1 · Loss 0. Wins Then Correct Answers Break Ties.</p>
            <p>Weekly Division · {division(boards.previousWeek.points)} → {division(boards.week.points)}. Earn 6 For Silver, 15 For Platinum Or 30 For Diamond Each Week.</p>
            <strong>Monthly Championship · {data.finalsStart} CT</strong>
            <p>Top Eight By Points Qualify For The Final Three Days. More Starts Break Ties, Then Fixed Draw Order. Finals Start At Zero. Standings Only.</p>
            <p>{data.today<data.finalsStart?'Provisional · ':''}{boards.month.qualified?'Qualified':'Outside Top Eight'}</p>
            <Leaders rows={boards.month.finals}/>
            {boards.previousMonth.finals.length>0 && <><strong>Last Month’s Finals</strong><Leaders rows={boards.previousMonth.finals}/></>}
        </details>
        <details className="pvp-panel"><summary>Personal Best · {c.best??'No Score'} · Win Streak {c.streak}</summary>
            <p>{c.games} Matches · Best Streak {c.bestStreak} · Most Wins Against One Rival {c.rivalWins}</p>
            <p>Daily Challenges · {c.todayGames?'Played':'Play A Match'} · {c.todayWins?'Won':'Win A Match'} · Score 15 ({c.todayBest??0}/20)</p>
            <p>{badges.join(' · ')}</p>
            {c.games>0 && <button className="pvp-control" onClick={share}>Share Personal Best</button>}<span role="status">{message}</span>
        </details>
        <details className="pvp-panel" data-pvp-coach="true"><summary>Jarvis Insights · {weak ? 'Focus On '+weak.category : 'Category Mastery'}</summary>
            <p>Average Score · Latest {Math.min(5,c.games)} Games {c.lastFive??'Pending'} · Previous {Math.min(5,Math.max(0,c.games-5))} Games {c.priorFive??'Pending'}</p>
            {c.games>=10 && <p>{c.lastFive>c.priorFive?'Up':c.lastFive<c.priorFive?'Down':'Steady'} · {Math.abs(c.lastFive-c.priorFive).toFixed(1)} Points Per Match</p>}
            <p>This Month · You {c.monthAverage??'Pending'} · Within 100 Elo {peers??'Waiting For Five Peers'}</p>
            {weak && <p>{weak.attempts-weak.correct} Missed In {weak.category}. <a href={spot.href}>Train {spot.label}</a></p>}
            <small>Latest 20 Settled Matches · At Least Two Questions Per Category</small>
            <ol>{mastery.map(r=><li key={r.category}>{r.category}<strong>{r.correct}/{r.attempts} · {Math.round(100*r.correct/r.attempts)}%</strong></li>)}</ol>
        </details>
    </section>;
}
