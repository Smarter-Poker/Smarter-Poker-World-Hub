// Local planning only. The desk and the lineup remain authoritative for seats,
// offers, attendance and the published schedule.
const count = n => Number.isSafeInteger(n) && n >= 0;
const between = (n, lo, hi) => count(n) && n >= lo && n <= hi;

export function attendanceGuide(game, metrics, counts) {
  if (!['scheduled','confirmed'].includes(game?.status) || !counts) return null;
  const matching = (Array.isArray(metrics?.formats) ? metrics.formats : [])
    .find(r => r?.game_type && r.game_type === game.game_type && between(r.games, 3, 100000));
  const sample = matching || metrics;
  const games = matching ? sample.games : sample?.completed;
  const average = matching ? sample.players : sample?.average;
  if (!between(games, 3, 100000) || !Number.isFinite(average) || average < 0) return null;
  // Historical check-ins count accounts. Today's confirmed seats can include
  // guests. Dividing one by the other would make a misleading show-up rate.
  const cap = counts.max;
  const baseline = between(cap, 1, 100) ? Math.min(cap, Math.round(average)) : Math.round(average);
  return {
    games, average, baseline, setup:Math.max(baseline,count(counts.yes)?counts.yes:0), sameFormat: !!matching,
    low: count(counts.minimum) && baseline < counts.minimum,
    extra: between(cap, 1, 100) && average > cap,
  };
}

export function hostSuggestion(query, row, game) {
  const text = String(query || '').trim().slice(0,140);
  if (!text || !row?.staff || !game || game.id !== row.game) return '';
  const c = row.counts;
  if (/blind|structure|level|timer|tournament clock/i.test(text))
    return 'Open Tournament Clock In The Lineup. Set Your Time Budget Including Breaks, Then Review The Levels Before Starting.';
  if (/cancel|delay|reschedule|emergency/i.test(text))
    return 'For Immediate Danger Call Local Emergency Services. For A Schedule Change, Use Game Night Controls And Review A Message Before Sending.';
  if (/best (?:day|night)|friday|monday|tuesday|wednesday|thursday|saturday|sunday|stakes/i.test(text))
    return 'The Desk Has No Breakdown By Weekday Or Stakes. Ask About A Start Time Or Game Format Instead.';
  if (/best|popular|most|recommend/i.test(text) && /time|format|game type/i.test(text)) {
    const time = /time/i.test(text);
    const key = time ? 'start_time' : 'game_type';
    const groups = row.metrics?.[time ? 'times' : 'formats'];
    const choices = (Array.isArray(groups) ? groups : []).filter(r =>
      r?.[key] && between(r.games,3,100000) && Number.isFinite(r.players) && r.players >= 0);
    if (choices.length < 2) return 'Compare At Least Two Options With Three Completed Games Each Before Choosing A Favorite.';
    const high = Math.max(...choices.map(r => r.players));
    return 'Highest Average Check-Ins Among Recorded Options · ' + high + ' · ' +
      choices.filter(r => r.players === high).map(r => time ? String(r[key]).slice(0,5) : r[key]).join(', ') +
      ' · Last 90 Days';
  }
  if (!['scheduled','confirmed','in_progress'].includes(game.status) || !c) return '';
  if (/respond|repl(y|ied)|answer|regular/i.test(text) && count(c.unanswered))
    return c.unanswered + ' Approved Members Have Not Replied. This Count Includes New Members. Review Recipients Before Sending A Reminder.';
  if (/attendance|attend|turnout|show up|fill|expect|minimum|enough players/i.test(text)) {
    if (!count(c.yes) || !count(c.minimum)) return '';
    const need = Math.max(0,c.minimum - c.yes);
    const base = c.yes + ' Confirmed Seats Including Guests · ' +
      (need ? need + ' More Needed For The Minimum' : 'Minimum Reached');
    const guide = attendanceGuide(game,row.metrics,c);
    return base + (guide ? '. Recent Average · ' + guide.average + ' Check-Ins Across ' + guide.games +
      (guide.sameFormat ? ' Games Of This Type.' : ' Completed Games.') : '.') +
      (c.waiting > 0 ? ' Check The Waitlist Before Inviting Anyone Else.' : '');
  }
  return '';
}

// Ten levels, two short breaks. Start with 100 big blinds and keep all
// denominations usable at each level. No money or payout values are tracked.
const BLINDS = [[25,50],[50,100],[75,150],[100,200],[150,300],[200,400],[300,600],[400,800],[600,1200],[800,1600]];
export function planLevels(minutes, entries, breakMinutes) {
  if (!between(minutes,60,480) || !between(entries,2,100) ||
      ![0,5,10,15].includes(breakMinutes) || minutes - 2*breakMinutes < 50) return null;
  const segments = [];
  const levelMs = (minutes - 2*breakMinutes) * 6000;
  let total = 0;
  for (let i=0;i<BLINDS.length;i++) {
    const [small,big] = BLINDS[i];
    segments.push({label:'Level '+(i+1),small,big,start:total,end:total+=levelMs});
    if (breakMinutes && (i===3 || i===7))
      segments.push({label:'Break',start:total,end:total+=breakMinutes*60000});
  }
  const chips = [[25,8],[100,8],[500,4],[1000,2]].map(([value,each])=>({value,each,needed:each*entries}));
  return {minutes,entries,breakMinutes,segments,total,chips};
}

export function clockReading(plan, clock, now) {
  const elapsed = Math.min(plan.total,clock.elapsed + (clock.since == null ? 0 : Math.max(0,now-clock.since)));
  const index = plan.segments.findIndex(s => s.end > elapsed);
  const current = plan.segments[index];
  const next = current ? plan.segments[index+1] : null;
  const seconds = current ? Math.ceil((current.end-elapsed)/1000) : 0;
  const upcoming = plan.segments.find(s=>!s.small && s.start>elapsed);
  return {elapsed,current,next,seconds,breakIn:upcoming ? Math.ceil((upcoming.start-elapsed)/60000) : null};
}

export function clockSnapshot(plan, clock, now) {
  return {minutes:plan.minutes, entries:plan.entries, breakMinutes:plan.breakMinutes,
    elapsed:clock.elapsed, since:clock.since, saved:now};
}

export function restoreClock(raw, now) {
  try {
    const {minutes,entries,breakMinutes,elapsed,since,saved} = JSON.parse(raw);
    const plan = planLevels(minutes,entries,breakMinutes);
    if (!plan || !between(elapsed,0,plan.total) || !between(saved,now-86400000,now) ||
        (since !== null && !between(since,0,saved))) return null;
    return {plan,clock:{elapsed,since}};
  } catch { return null; }
}

// This is a strict numeric projection. Never pass a player, title, table
// nickname, note, address or URL into the TV dialog.
export function publicFloor(game) {
  const tables = [];
  for (const t of game.tables || []) {
    if (!between(t.number,1,1000) || !between(t.capacity,1,100)) continue;
    const seats = (Array.isArray(t.seats) ? t.seats : [])
      .filter(s=>between(s?.seat,1,t.capacity))
      .map(s=>({seat:s.seat,status:s.status==='seated' ? 'seated':'reserved',name:'Seat '+s.seat}));
    const offers = (Array.isArray(t.offers) ? t.offers : []).filter(n=>between(n,1,t.capacity));
    const dealer = between(t.layout?.dealer,1,t.capacity) ? t.layout.dealer : null;
    const shape=['oval','round','rectangle'].includes(t.layout?.shape)?t.layout.shape:'oval';
    const rotation=[0,90,180,270].includes(t.layout?.rotation)?t.layout.rotation:0;
    tables.push({number:t.number,capacity:t.capacity,seats,offers,layout:{dealer,shape,rotation},
      status:t.status==='running'?'running':'open_for_rsvp'});
  }
  return {tables,waiting:count(game.waiting) ? game.waiting : 0};
}

// One reviewable move at a time. Running tables with seat holds, in-flight
// changes, or different formats/stakes cannot be treated as interchangeable.
export function tableAdvice(game) {
  if (game.waiting || game.queue?.length) return null;
  const tables=(game.tables||[]).filter(t=>t.status==='running' && t.gameType && t.stakes &&
    between(t.capacity,2,100) && between(t.number,1,1000) && !t.offers?.length &&
    t.seats.length>0 && t.seats.length<=t.capacity &&
    t.seats.every(s=>s.status==='seated' && !s.pending && !s.away));
  let best=null;
  for (const from of tables) for (const to of tables) {
    if (from===to || from.gameType!==to.gameType || from.stakes!==to.stakes) continue;
    const gap=from.seats.length-to.seats.length;
    if (gap<2 || to.seats.length>=to.capacity || gap<=(best?.gap||0)) continue;
    best={from:from.number,to:to.number,gap};
  }
  return best;
}

// A paired TV needs only the timing parameters and elapsed seconds. Never
// transmit a game ID, room name, roster, device timestamp or authorization.
export function levelTransfer(session,now=Date.now()) {
  if (!session) return '';
  const {plan,clock}=session;
  const seconds=Math.floor(clockReading(plan,clock,now).elapsed/1000);
  if (seconds*1000>=plan.total) return '';
  return [plan.minutes,plan.breakMinutes,seconds].join('-');
}

export function receiveLevels(code,running,now=Date.now()) {
  if (typeof code!=='string' || !/^\d{2,3}-(?:0|5|10|15)-\d{1,5}$/.test(code)) return null;
  const [minutes,rest,seconds]=code.split('-').map(Number);
  // Entries affect inventory only. No player data is needed by the display.
  const plan=planLevels(minutes,2,rest);
  if (!plan || seconds*1000>=plan.total) return null;
  return {plan,clock:{elapsed:seconds*1000,since:running===true ? now : null}};
}

export function levelAction(previous,action,now) {
  if (!previous) return null;
  const {plan,clock}=previous;
  const elapsed=clockReading(plan,clock,now).elapsed;
  if (action==='Start' && elapsed<plan.total && clock.since===null) return {plan,clock:{elapsed,since:now}};
  if (action==='Pause') return {plan,clock:{elapsed,since:null}};
  if (action==='Reset') return {plan,clock:{elapsed:0,since:null}};
  return previous;
}
