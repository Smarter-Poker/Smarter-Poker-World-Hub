// hg_night returns the last 20 completed games in room date/time order.
// Retain only evidence needed for this desk. Never copy names, player IDs,
// individual replies, hand histories or unstructured posts into a forecast.
import { exchangeRows } from './communityExchange.mjs';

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
  const demand=new Map();
  for (const {parsed,post} of requests||[]) {
    const item=demand.get(parsed.summary)||{label:parsed.summary,posts:0,likes:0};
    item.posts++;
    if(count(post.likes_count))item.likes+=post.likes_count;
    demand.set(parsed.summary,item);
  }
  return {history,requests:requests?Array.from(demand.values()).sort((a,b)=>b.likes-a.likes||b.posts-a.posts):null};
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
  const earlier=history.filter(r=>r?.date<game.scheduled_date&&count(r.checked)).sort((a,b)=>b.date.localeCompare(a.date));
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
    basis,games:n.length,latest,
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
    return requests.slice(0,3).map(r=>r.label+' · '+r.posts+' Requests · '+r.likes+' Likes').join('. ')+'. Latest 25 Posts. Likes Are Not Reservations Or Unique Players.';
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
    if(!f)return 'Choose An Upcoming Game With A Valid Minimum And Three Completed Games Of History.';
    return 'Planning Estimate · '+f.latest+' Check-Ins From The Median Of The Latest Three. '+f.minimumHits+' Of '+f.games+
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
