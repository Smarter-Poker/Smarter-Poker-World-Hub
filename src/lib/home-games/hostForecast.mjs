// hg_night returns the last 20 completed games in room date/time order.
// Retain only evidence needed for this desk. Never copy names, player IDs,
// individual replies, hand histories or unstructured posts into a forecast.
import { playerSchedule } from './playerSchedule.mjs';
import { transferCandidates } from './hostTools.mjs';
import { openSeats } from './gamePhase.mjs';
import { exchangeRows, readExchange } from './communityExchange.mjs';

const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function weekday(value){
  if (typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value)) return '';
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value ? days[date.getUTCDay()] : '';
}
function stakes(value){
  return typeof value==='string' && /^\$?\d{1,5}(?:\.\d{1,2})?\s?\/\s?\$?\d{1,5}(?:\.\d{1,2})?$/.test(value) ? value : '';
}
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
const key=value=>typeof value==='string'&&value.length<=60 ? value.trim().toLowerCase() : '';
export function roomEvidence(board){
  if (board?.staff!==true) return null;
  const history=Array.isArray(board.history)?board.history.slice(0,20).flatMap(g=>{
    const day=weekday(g?.scheduled_date);
    if (!day||!count(g.checked_in)||g.status&&g.status!=='completed') return [];
    return [{day,date:g.scheduled_date,stakes:stakes(g.stakes),format:key(g.game_type),checked:g.checked_in}];
  }):null;
  const requests=Array.isArray(board.posts)?exchangeRows(board.posts.slice(0,25),'requests'):null;
  const demand=new Map(),seen=new Set();
  for (const {parsed,post} of requests||[]) {
    if(seen.has(post.id))continue;
    seen.add(post.id);
    const item=demand.get(parsed.summary)||{label:parsed.summary,posts:0,likes:0};
    item.posts++;
    if(count(post.likes_count))item.likes+=post.likes_count;
    demand.set(parsed.summary,item);
  }
  return {history,requests:requests?Array.from(demand.values()).sort((a,b)=>b.likes-a.likes||b.posts-a.posts):null};
}

// Only structured room requests and exact known formats are comparable.
// Never infer a game from a title, an address, a reminder or a user's locale.
const formats=new Map([
  ['Hold’em Cash',['nlhe','holdem','Holdem Cash','No Limit Holdem','lhe']],
  ['Omaha Cash',['omaha','Omaha Cash','plo','plo4','plo5','plo6','Big O','Pot Limit Omaha']],
  ['Mixed Games',['mixed','Mixed Games','horse','Dealers Choice']],
  ['Tournament',['tournament','mtt','NLHE Tournament','PLO Tournament','tourney']],
].flatMap(([label,values])=>values.map(v=>[key(v),label])));

function scheduleSlot(game){
  if(!['scheduled','confirmed'].includes(game?.status))return null;
  const day=weekday(game.scheduled_date);
  const format=key(game.format)==='tournament'?'Tournament':formats.get(key(game.game_type).replace(/['’]/g,'').replace(/[- ]+/g,' '));
  if(!day||!format)return null;
  const time=typeof game.start_time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(game.start_time);
  const hour=time?Number(game.start_time.slice(0,2)):null;
  const period=hour===null?'':hour<5||hour>=22?'Late Night':hour<12?'Morning':hour<17?'Afternoon':'Evening';
  return {format,day,period};
}

export function requestMatches(requests,selected,games){
  if(!Array.isArray(requests)||!Array.isArray(games))return null;
  const current=scheduleSlot(selected);
  const slots=games.slice(0,100).map(scheduleSlot).filter(Boolean);
  const rows=[];
  for(const item of requests.slice(0,25)){
    if(typeof item?.label!=='string'||!count(item.posts)||!item.posts||!count(item.likes))continue;
    const parsed=readExchange('Game Request · '+item.label);
    if(!parsed)continue;
    const [format,day,time]=parsed.summary.split(' · ');
    const matches=slot=>slot?.format===format&&(day==='Any Day'||day===slot.day)&&(time==='Any Time'||time===slot.period);
    rows.push({label:parsed.summary,posts:item.posts,likes:item.likes,selected:matches(current),scheduled:slots.some(matches)});
  }
  return {rows,total:rows.reduce((n,r)=>n+r.posts,0),
    selected:current?rows.reduce((n,r)=>n+(r.selected?r.posts:0),0):null,
    unmatched:rows.reduce((n,r)=>n+(!r.scheduled?r.posts:0),0)};
}

// Estimate the event "at least this many check-ins" with a uniform beta
// prior. Score each held-out game against strictly earlier dates. The Brier
// score is mean squared probability error, 0 perfect and 1 worst.
function minimumModel(sample,minimum){
  const reached=row=>Number(row.checked>=minimum);
  const estimate=rows=>(1+rows.reduce((n,r)=>n+reached(r),0))/(rows.length+2);
  const errors=[];
  for(const row of sample){
    const past=sample.filter(other=>other.date<row.date);
    if(past.length>=3)errors.push((estimate(past)-reached(row))**2);
  }
  if(errors.length<5)return null;
  return {percent:Math.round(100*estimate(sample)),trials:errors.length,
    brier:Math.round(1000*errors.reduce((n,v)=>n+v,0)/errors.length)/1000};
}

// A historical frequency is not a probability that the next game will run.
// The comparison includes zero check-ins. Backtesting predicts each later
// game only from older records in the same cohort, never its own outcome.
export function forecastEvidence(history,game,counts){
  if (!Array.isArray(history)||!['scheduled','confirmed'].includes(game?.status)||
    !count(counts?.minimum)||!counts.minimum||!count(counts.max)||counts.minimum>counts.max) return null;
  const day=weekday(game.scheduled_date),format=key(game.game_type),stake=stakes(game.stakes);
  if(!day)return null;
  // Exclude later and same-date sessions. History omits the start time, so
  // their chronological order relative to the selected game is unknown.
  const earlier=history.filter(r=>weekday(r?.date)&&r.date<game.scheduled_date&&count(r.checked)).sort((a,b)=>b.date.localeCompare(a.date));
  const same=earlier.filter(r=>format&&r.format===format);
  const match=[
    ['Format, Day And Stakes',same.filter(r=>day&&r.day===day&&stake&&r.stakes===stake)],
    ['Format And Day',same.filter(r=>day&&r.day===day)],
    ['Format And Stakes',same.filter(r=>stake&&r.stakes===stake)],
    ['Format',same],
    ['All Formats',earlier],
  ].find(([,rows])=>rows.length>=3);
  if (!match) return null;
  const [basis,sample]=match;
  const n=sample.map(r=>r.checked);
  const sorted=[...n].sort((a,b)=>a-b);
  const median=arr=>[...arr].sort((a,b)=>a-b)[1];
  const errors=sample.flatMap(current=>{
    const past=sample.filter(r=>r.date<current.date).slice(0,3);
    return past.length===3?[Math.abs(current.checked-median(past.map(r=>r.checked)))]:[];
  });
  const percentile=p=>{
    const rank=(n.length-1)*p,low=Math.floor(rank);
    return Math.round(10*(sorted[low]+(rank-low)*(sorted[Math.ceil(rank)]-sorted[low])))/10;
  };
  const latest=median(n.slice(0,3));
  return {
    basis,games:n.length,latest,minimumModel:minimumModel(sample,counts.minimum),
    minimumHits:n.filter(v=>v>=counts.minimum).length,capacityHits:n.filter(v=>v>=counts.max).length,
    lower:percentile(.25),upper:percentile(.75),
    trials:errors.length,error:errors.length>=3 ? Math.round(10*errors.reduce((sum,v)=>sum+v,0)/errors.length)/10:null,
  };
}

export function compareAttendance(history,field){
  if(!Array.isArray(history)||!['day','stakes'].includes(field))return [];
  const byName=new Map();
  for(const h of history){
    if(!h[field])continue;
    const entry=byName.get(h[field])||{name:h[field],total:0,games:0};
    entry.games++;entry.total+=h.checked;byName.set(h[field],entry);
  }
  return [...byName.values()].filter(v=>v.games>=3).map(v=>({
    name:v.name,games:v.games,average:Math.round(v.total*10/v.games)/10,
  })).sort((a,b)=>b.average-a.average);
}

export function alertEngagement(report){
  if(!Array.isArray(report))return null;
  const names={new:'New Games',rsvp:'RSVPs',promoted:'Seat Offers',announcement:'Announcements',
    '24h':'One-Day Reminders','2h':'Two-Hour Reminders',cancelled:'Cancellations'};
  const totals=new Map();
  for(const row of report.slice(0,30)){
    if(!count(row?.created)||!count(row.opened)||row.opened>row.created||!row.created)return null;
    const label=typeof row.kind==='string'&&Object.hasOwn(names,row.kind)?names[row.kind]:'Other Alerts';
    const item=totals.get(label)||{label,created:0,opened:0};
    item.created+=row.created;item.opened+=row.opened;
    totals.set(label,item);
  }
  return Array.from(totals.values()).sort((a,b)=>b.created-a.created);
}

export function evidenceAnswer(query,room,game,counts,report){
  if(/alert|notif|open rate|read rate/i.test(query)){
    const rows=alertEngagement(report);
    if(!rows?.length)return rows?'No Recent Alerts Recorded.':'Refresh To Check Alert Activity.';
    return rows.map(r=>r.label+' · '+r.opened+' Of '+r.created+' Marked Read').join('. ')+'. The Latest 30 Batches In 30 Days. Reads Do Not Prove Seat Claims.';
  }
  if(/request|demand|interest/i.test(query)){
    const requests=room?.requests;
    if(!requests?.length)return requests?'No Game Requests In The Latest 25 Posts.':'Refresh To Check Member Requests.';
    const match=requestMatches(requests,game,[game]);
    const note=match?.selected!=null?match.selected+' Of '+match.total+' Requests Match This Format, Day And Time. Style Is Not Compared. ':'';
    return note+match.rows.slice(0,3).map(r=>r.label+' · '+r.posts+' Requests · '+r.likes+' Likes').join('. ')+'. Latest 25 Posts. Likes Are Not Reservations Or Unique Players.';
  }
  if(!room?.history)return /forecast|confidence|likely|chance|projection|estimate|weekday|stakes/i.test(query)?
    'Could Not Read Game History. Refresh And Try Again.':'';
  const day=days.find(label=>query.toLowerCase().includes(label.toLowerCase()));
  if(/weekdays?|best (?:day|night)|stakes/i.test(query)||day){
    const field=/stakes/i.test(query)?'stakes':'day';
    const options=compareAttendance(room.history,field);
    const list=day&&field==='day'?options.filter(r=>r.name===day):options;
    if(!list.length)return 'No Breakdown With Three Completed Games Per Option In The Latest 20 Games.';
    return list.map(r=>r.name+' · '+r.average+' Average Check-Ins Across '+r.games+' Games').join('. ')+'. Latest 20 Completed Games. Each Option Needs Three Games.';
  }
  if(/forecast|confidence|likely|chance|projection|estimate/i.test(query)){
    const f=forecastEvidence(room.history,game,counts);
    if(!f){
      if(['scheduled','confirmed'].includes(game?.status)&&count(counts?.yes)&&count(counts?.minimum)&&counts.minimum>0){
        const needed=Math.max(0,counts.minimum-counts.yes);
        const waitNote=count(counts?.waiting)&&counts.waiting>0?' · '+counts.waiting+' Waitlisted':'';
        return 'Current Seats · '+counts.yes+' Confirmed'+(needed?' ('+needed+' More Needed For Minimum Of '+counts.minimum+')':' (Minimum Of '+counts.minimum+' Reached)')+waitNote+'. Choose An Upcoming Game With A Valid Minimum And Three Completed Games Of History.';
      }
      return 'Choose An Upcoming Game With A Valid Minimum And Three Completed Games Of History.';
    }
    const chance=f.minimumModel?'Estimated Chance Of Reaching '+counts.minimum+' Check-Ins · '+f.minimumModel.percent+'%. Backtested On '+f.minimumModel.trials+' Earlier Games. ':'';
    return chance+'Planning Estimate · '+f.latest+' Check-Ins From The Median Of The Latest Three. '+f.minimumHits+' Of '+f.games+
      ' Reached The Current Minimum Of '+counts.minimum+' · '+f.basis+'. Historical Check-Ins Do Not Count Guests Or Guarantee Attendance.';
  }
  return '';
}

// A question may prepare a draft, never a send. No query text, free-form
// game title or private details enter the message. The native composer
// revalidates the game, recipient preferences and any Smart Fill preview.
export function suggestedDraft(question,row,game){
  if(!row?.staff||!game?.id||game.id!==row.game||!['scheduled','confirmed'].includes(game.status))return null;
  const c=row.counts;
  if(!count(c?.yes)||!count(c.max)||!c.max)return null;
  const text=String(question||'').slice(0,140);
  if(/cancel|emergency|danger|reschedule|delay|address|location/i.test(text))return null;
  if(/reconfirm|confirm attendance|confirm.*coming/i.test(text)&&c.yes>0)
    return {audience:'confirmed',label:'Review Reconfirmation Draft',message:'Please Reconfirm Your Attendance Or Release Your Seat If You Cannot Attend.'};
  if(/repl(y|ied)|unanswered|respond|remind/i.test(text)&&count(c.unanswered)&&c.unanswered>0&&c.yes<c.max&&c.waiting===0)
    return {audience:'unanswered',label:'Review Reminder Draft',message:'Please Review The Game Details And Reply If You Can Attend.'};
  if(/fill|invite|more players/i.test(text)&&c.waiting===0&&c.yes<c.max)
    return {audience:'smart',label:'Review Invitation Draft',message:'Please Check The Latest Seat Availability And Request A Seat If You Can Attend.'};
  return null;
}


// The desk RPC supplies counts, while the event list carries cutoffs and
// optional end times. Join only on the selected event. Never treat missing
// capacity or a stale event date as an invitation to fill seats.
export function hostReadiness(row,game,events,members,userId,now=Date.now()){
  if(row?.staff!==true || !game?.id || game.id!==row.game ||
     !['scheduled','confirmed','in_progress'].includes(game.status))return null;
  const c=row.counts;
  const running=game.status==='in_progress';
  const valid=count(c?.yes)&&count(c.max)&&c.max>0&&count(c.minimum)&&c.minimum>0&&c.minimum<=c.max&&
    count(c.waiting)&&(!running||count(c.playing));
  const open=valid?openSeats(c,running):null;
  const wait=valid?c.waiting:0;
  const byId=new Map((Array.isArray(events)?events:[]).filter(e=>e?.id).map(e=>[e.id,e]));
  const detail=byId.get(game.id);
  const changed=detail&&((detail.scheduled_date&&detail.scheduled_date!==game.scheduled_date)||
    (detail.start_time&&String(detail.start_time).slice(0,5)!==String(game.start_time).slice(0,5))||
    (detail.status&&['completed','cancelled'].includes(detail.status)));
  const blocked=!!changed||[game,detail].some(e=>e?.rsvps_closed||e?.rsvp_closed||
    (e?.rsvp_closes_at&&!(Date.parse(e.rsvp_closes_at)>now)));
  const until=Date.parse(row.start)-now;
  const fill=valid&&!running&&!blocked&&until>0&&open>0&&!wait;
  const reviewWait=valid&&!blocked&&wait>0&&open>0;
  // The same interval rules as the player calendar, treating all active
  // room events as commitments. Unknown ends only match identical starts.
  const schedule=(Array.isArray(row.games)?row.games:[]).filter(e=>e?.id&&
    Math.abs(Date.parse(e.scheduled_date)-Date.parse(game.scheduled_date))<=2*86400000).map(e=>{
    const other=byId.get(e.id);
    const same=other&&e.scheduled_date===other.scheduled_date&&String(e.start_time).slice(0,5)===String(other.start_time).slice(0,5);
    return {...e,timezone:e.timezone||(same&&other.timezone)||row.zone,end_time:e.end_time||(same&&other.end_time)||null,my_rsvp:'yes'};
  });
  const collision=schedule.length>1&&playerSchedule(schedule).some(e=>e.id===game.id&&e.conflict);
  const backup=Array.isArray(members)?new Set(transferCandidates(members,row.owner_id)
    .filter(m=>m.role!=='owner'&&m.user_id!==userId&&!m.suspended_at).map(m=>m.user_id)).size:null;
  return {valid,open,wait,fill,reviewWait,collision,backup,blocked,
    lastMinute:fill&&until<=4*3600000,over:valid&&Math.max(c.yes,running?c.playing:0)>c.max,
    needed:valid?Math.max(0,c.minimum-c.yes):null};
}
