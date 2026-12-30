import { gameStart } from './playerSchedule.mjs';
import { posterTextSafe } from './publicPoster.mjs';
import { locationProblem } from './hostSchedule.mjs';
import { listingFieldsProblem } from './listingText.mjs';
// Only fields the editor actually owns. Calendar edits preserve sibling settings under the revision check.
export const fields = Object.freeze({
  auto_generate_games:'Automatic Scheduling', auto_generate_weeks_ahead:'Weeks Ahead',
  calendar_anchor:'Series Anchor', calendar_skip:'Skipped Dates',
  name: 'Group Name', description: 'Description', stakes: 'Stakes', default_game_type: 'Format',
  typical_buyin_min: 'Minimum Buy-In', typical_buyin_max: 'Maximum Buy-In', max_players: 'Capacity',
  timezone: 'Time Zone', contact_phone: 'Public Phone', website_url: 'Public Link',
  requires_approval: 'Member Approval', visibility: 'Group Visibility',
  city: 'City', state: 'State', frequency: 'Schedule Cadence',
  typical_day: 'Game Days', typical_time: 'Start Time', profile_photo_url: 'Group Logo URL', cover_photo_url: 'Cover Banner URL',
});

function normalize(key, value) {
  if (typeof value === 'string') value = value.trim();
  if (key==='typical_time' && /^\d\d:\d\d:00$/.test(value)) return value.slice(0,5);
  if (value == null || value === '') return null;
  if (['typical_buyin_min','typical_buyin_max','max_players','auto_generate_weeks_ahead'].includes(key)) return Number(value);
  return value;
}

export function changesFor(base, draft) {
  const changes = {};
  for (const key of Object.keys(fields)) {
    if (!Object.hasOwn(draft, key)) continue;
    const value = normalize(key, draft[key]);
    if (normalize(key, base[key]) !== value) changes[key] = value;
  }
  return changes;
}

export function settingsError(base, changes) {
  const row = { ...base, ...changes };
  const problem=calendarProblem(row,changes);
  if (problem) return problem;
  if ('visibility' in changes && !['private','public'].includes(changes.visibility)) return 'Choose A Visibility Setting.';
  if ('requires_approval' in changes && typeof changes.requires_approval !== 'boolean') return 'Choose A Membership Rule.';
  if (!base.updated_at) return 'Refresh To Verify The Current Settings Before Saving.';
  const location = locationProblem(changes.name,changes.description,changes.website_url,changes.contact_phone,changes.default_game_type,changes.stakes,changes.city,changes.state);
  if (location) return location;
  if (/\d/.test(changes.city || '') || /\d/.test(changes.state || '')) return 'Use City And State Only Without Street Numbers Or ZIP Codes.';
  const listing = listingFieldsProblem(changes);
  if (listing) return listing.problem;
  if (!row.name?.trim()) return 'Enter A Group Name.';
  if ('frequency' in changes && changes.frequency != null && !['weekly','biweekly','monthly','irregular'].includes(changes.frequency))
    return 'Choose A Valid Schedule Cadence.';
  if ('typical_time' in changes && changes.typical_time != null && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(changes.typical_time))
    return 'Choose A Valid Start Time.';
  if ('typical_day' in changes && changes.typical_day != null) {
    const days = String(changes.typical_day).split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
    if (!days.length || !days.every((d) => /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.test(d)))
      return 'Use Valid Weekday Names Separated By Commas.';
  }
  for (const mediaKey of ['profile_photo_url', 'cover_photo_url']) {
    if (changes[mediaKey]) {
      try {
        const mediaUrl = new URL(changes[mediaKey]);
        if (!/^https?:\/\//i.test(changes[mediaKey]) || mediaUrl.username || mediaUrl.password || !mediaUrl.hostname)
          return 'Use A Public Http Or Https Image URL.';
      } catch { return 'Use A Valid Http Or Https Image URL.'; }
    }
  }
  if ('max_players' in changes && (!Number.isInteger(row.max_players) || row.max_players < 2 || row.max_players > 100)) return 'Choose A Capacity From 2 To 100.';
  const {typical_buyin_min: min, typical_buyin_max: max} = row;
  if ('typical_buyin_min' in changes || 'typical_buyin_max' in changes) {
    if ([min,max].some(n => n != null && (!Number.isInteger(Number(n)) || Number(n)<0 || Number(n)>1000000))) return 'Enter Whole, Nonnegative Buy-Ins Up To 1,000,000.';
    if (min != null && max != null && Number(min)>Number(max)) return 'Minimum Buy-In Exceeds Maximum Buy-In.';
  }
  if ('timezone' in changes && !safeZone(changes.timezone)) return 'Select A Valid Time Zone.';
  if (changes.website_url) {
    try {
      const url=new URL(changes.website_url);
      if (!/^https?:\/\//i.test(changes.website_url) || url.username || url.password || !url.hostname)
        return 'Use A Public Http Or Https Website Without Sign-In Details.';
    } catch { return 'Use A Valid Http Or Https Website Address.'; }
  }
  return '';
}

export function confirmedGroup(result, id, changes) {
  const record=result?.group?.settings?.home_calendar_v1;
  if (Object.hasOwn(changes,'calendar_skip') && !Array.isArray(record?.skip)) return false;
  if (Object.hasOwn(changes,'calendar_anchor') && record?.anchor!==changes.calendar_anchor) return false;
  const group = calendarView(result?.group);
  return !!(result?.success === true && group?.id === id && group.updated_at &&
    (!Object.hasOwn(changes,'visibility') || (result.social_page_synced===true && group.is_private === (changes.visibility === 'private'))) &&
    Object.keys(changes).every(key => Object.hasOwn(group,key) && normalize(key,group[key]) === changes[key]));
}

export function discoveryState(group, listing, slug) {
  if (!group || group.is_active === false || group.is_private !== false || group.visibility !== 'public') return 'Private';
  if (!listing || listing.private || typeof listing.listed!=='boolean' || typeof listing.fresh!=='boolean') return 'Unconfirmed';
  if (!listing.listed) return 'Paused';
  if (!listing.fresh) return 'Inactive';
  return slug ? 'Listed' : 'Unconfirmed';
}

// Recover work only within the same signed-in console. No roster or invitation data.
export function rebaseDraft(base, draft, current) {
  if (!base || base.id !== current?.id) return { draft: {}, conflicts: [] };
  const edits = changesFor(base, draft);
  const conflicts = [];
  for (const key of Object.keys(edits)) {
    const value = normalize(key, current[key]);
    if (edits[key] === value) delete edits[key];
    else if (normalize(key, base[key]) !== value) conflicts.push(key);
  }
  return {draft: edits, conflicts};
}

const historyLabels = Object.freeze({
  ...fields, is_private:'Private Group', auto_generate_games:'Automatic Scheduling', default_stakes:'Default Stakes',
  city:'City', state:'State', tagline:'Tagline', typical_day:'Game Day', typical_time:'Start Time',
  frequency:'Frequency', cover_photo_url:'Cover Image', profile_photo_url:'Profile Image', tags:'Tags',
  settings:'Listing Preferences', is_active:'Active Group', smoking_policy:'Smoking Policy',
  is_21_plus:'Age Requirement', is_charity:'Charity Game', charity_beneficiary:'Charity',
  auto_generate_weeks_ahead:'Schedule Horizon', auto_ban_after_flakes:'Attendance Rule',
});
export function historyLines(change) {
  if (!Array.isArray(change?.fields)) return [];
  return change.fields.filter(key => typeof key === 'string' && Object.hasOwn(historyLabels,key)).map(key => {
    const label = historyLabels[key];
    const before = change.before?.[key], after = change.after?.[key];
    const valid = value => key === 'max_players' ? Number.isInteger(value) && value >= 2 && value <= 100 :
      ['is_private','requires_approval','auto_generate_games'].includes(key) && typeof value === 'boolean';
    const show = value => typeof value === 'boolean' ? (value ? 'On' : 'Off') : value;
    return valid(before) && valid(after) ? label + ' · ' + show(before) + ' → ' + show(after) : label;
  });
}

// The owner receives the ten most recent changes, newest first. Walk each
// selected field back from the current record. Never guess through a missing
// transition, a tie in the audit order or mismatched before/after values.
export function restorableSettings(history, index, current) {
  if (!Array.isArray(history) || !Number.isInteger(index) || index < 0 || index >= 10 ||
      index >= history.length || !current?.updated_at) return {};
  let newer=Infinity;
  for (let i=0; i<=index; i++) {
    const entry=history[i];
    const at=typeof entry?.created_at==='string' ? Date.parse(entry.created_at) : NaN;
    if (!Array.isArray(entry?.fields) || !Number.isFinite(at) || at>=newer ||
        at===Date.parse(history[i+1]?.created_at)) return {};
    newer=at;
  }
  const values={};
  for (const key of ['max_players','requires_approval','is_private']) {
    if (!history[index].fields.includes(key)) continue;
    const valid = value => key === 'max_players'
      ? Number.isInteger(value) && value >= 2 && value <= 100 : typeof value === 'boolean';
    let value=current[key];
    for (let i=0; i<=index; i++) {
      const row=history[i];
      if (!row.fields.includes(key)) continue;
      const before=row.before?.[key], after=row.after?.[key];
      if (!valid(before) || !valid(after) || before===after || after!==value) {
        value=undefined;
        break;
      }
      value=before;
    }
    if (value===undefined || value===current[key]) continue;
    // Publication must be a fresh decision in the visibility control.
    if (key==='is_private') {
      if (value && current.visibility==='public') values.visibility='private';
    } else values[key]=value;
  }
  return values;
}

export function settingEffects(keys) {
  const effects = new Set();
  for (const key of Array.isArray(keys) ? keys : []) {
    if (['visibility','is_private','is_active','settings'].includes(key)) effects.add('Poker Near Me, Social And Public Search');
    if (['name','description','city','state','contact_phone','website_url','tagline','profile_photo_url','cover_photo_url'].includes(key)) effects.add('Public Profile And Social Page');
    if (key === 'requires_approval') effects.add('New Member Requests');
    if (['max_players','default_game_type','stakes','default_stakes','typical_buyin_min','typical_buyin_max'].includes(key)) effects.add('Profile And New Game Defaults');
    if (['timezone','auto_generate_games','auto_generate_weeks_ahead','calendar_anchor','calendar_skip','typical_time','typical_day','frequency'].includes(key)) effects.add('Room Schedule');
  }
  return [...effects];
}

// Treat the directory response as untrusted, even inside a host-only session.
// Return only the public summary and event capacity. Never retain the response.
export function listingPreview(body, id, slug) {
  const data = body?.data;
  const group = data?.group;
  if (body?.success !== true || !id || group?.id !== id || !slug || data.page?.slug !== slug ||
      group?.is_private || group.is_active === false || group.visibility==='private' ||
      data.page.is_public===false || data.page.home_listing?.paused || !Array.isArray(data.upcoming_games)) return null;
  const safeText = value => typeof value === 'string' && posterTextSafe(value) ? value.trim().slice(0,100) : '';
  return {
    name: safeText(group.name),
    area: [safeText(data.page.city),safeText(data.page.state)].filter(Boolean).join(', '),
    games: data.upcoming_games.filter(g => g && ['scheduled','confirmed'].includes(g.status) &&
        typeof g.id === 'string' && /^[a-zA-Z0-9_-]+$/.test(g.id)).map(g=>({
      id:g.id, status:g.status, scheduled_date:g.scheduled_date, start_time:g.start_time,
      timezone:safeZone(g.timezone) ? g.timezone : undefined, max_players:g.max_players, rsvp_seats:g.rsvp_seats,
      closed:g.rsvp_closed !== false, deadline:g.rsvp_closes_at || null,
      format:safeText(g.game_type), stakes:safeText(g.stakes)
    })),
  };
}

export function canShareGame(game, now=Date.now()) {
  return !!game && game.closed === false && (!game.deadline || Date.parse(game.deadline)>now) &&
    Number.isInteger(game.max_players) && Number.isInteger(game.rsvp_seats) &&
    game.rsvp_seats>=0 && game.max_players>game.rsvp_seats;
}

export function publicSeatSummary(game, now=Date.now()) {
  const capacity=game?.max_players, occupied=game?.rsvp_seats;
  if (!game || game.closed || (game.deadline && !(Date.parse(game.deadline)>now))) return 'Requests Closed';
  if (!Number.isInteger(capacity) || capacity<1 || !Number.isInteger(occupied) || occupied<0) return 'Check Availability';
  const free = capacity - occupied;
  return free < 1 ? 'Full' : free === 1 ? '1 Open Seat' : free + ' Open Seats';
}

function safeZone(zone) {
  if (typeof zone!=='string' || !zone || zone.length>64) return false;
  try { new Intl.DateTimeFormat('en',{timeZone:zone}); return true; } catch { return false; }
}

// Only room defaults and membership choices survive a reload in this tab.
// Never store contact details, free text, invitation codes, roster or location.
export function recoverableChoices(raw) {
  const out = {};
  if (typeof raw?.requires_approval === 'boolean') out.requires_approval=raw.requires_approval;
  if (raw?.visibility === 'private') out.visibility='private';
  for (const key of ['max_players','typical_buyin_min','typical_buyin_max']) {
    const value=raw?.[key];
    if (value === '' || value === null) {
      if (key !== 'max_players') out[key]='';
    } else if (['number','string'].includes(typeof value) && /^\d{1,7}$/.test(String(value)) &&
        (key==='max_players' ? value>=2 && value<=100 : value<=1000000)) out[key]=value;
  }
  if (typeof raw?.default_game_type==='string' && /^(NLHE?|PLO[4568]?|Big O|HORSE|Stud|Short Deck|Mixed)$/i.test(raw.default_game_type))
    out.default_game_type=raw.default_game_type;
  if (safeZone(raw?.timezone)) out.timezone=raw.timezone;
  return out;
}

export function interruptedChoices(record,user,group,now=Date.now()) {
  if (!record || !user || !group?.id || record.user!==user || record.id!==group.id || !group.updated_at ||
      record.revision!==group.updated_at || !Number.isFinite(record.at) ||
      record.at>now || now-record.at>=3600000) return null;
  const values=recoverableChoices(record.values);
  return Object.keys(changesFor(group,values)).length ? values : null;
}

// Host-only planning signals. Missing or stale inputs must not turn into
// a claim of publication, a seat promise or an invented approval.
// State defaults are guidance. A host can confirm a different local
// zone for a border town. Never silently change existing event times.
export function roomClock(group, venueTimeZone) {
  const suggested = group?.state && typeof venueTimeZone === 'function'
    ? venueTimeZone({state:group.state}) : null;
  const valid = safeZone(group?.timezone);
  const mismatch = Boolean(valid && suggested && suggested !== group.timezone);
  return {suggested, valid, mismatch, ready:valid && !mismatch};
}

export function changesAutomaticSchedule(group, changes) {
  return group?.auto_generate_games === true && Object.keys(changes).some(key =>
    ['auto_generate_games','auto_generate_weeks_ahead','calendar_anchor','calendar_skip',
      'frequency','typical_time','typical_day','timezone','state'].includes(key));
}

export function roomHealth(group, upcoming, members, status, stale, now=Date.now(), venueTimeZone) {
  const profile=['name','description','default_game_type','max_players','timezone'];
  const missing=profile.filter(key=>!String(group?.[key]??'').trim());
  const lifecycle=stale?'Refresh Required':group?.is_active===false?'Inactive':
    group?.visibility!=='public'?'Private':status==='Listed'?'Listed':status==='Paused'?'Paused':
    status==='Inactive'?'Inactive':'Publication Unconfirmed';
  const issues=[];
  if (!stale) {
    if (missing.length) issues.push(['Complete '+missing.map(k=>fields[k]).join(', '),'profile']);
    if (!roomClock(group,venueTimeZone).ready) issues.push(['Review The Saved Room Time Zone','hg-setting-zone']);
    if (!upcoming.length) issues.push(['No Upcoming Game','events']);
    if (group?.visibility==='public' && lifecycle!=='Listed') issues.push(['Review Public Discovery','listing']);
    const pendingRequests = members.filter(m => m.status === 'pending').length;
    if (pendingRequests > 0) issues.push([`Review ${pendingRequests} Pending Member ${pendingRequests === 1 ? 'Request' : 'Requests'}`, 'members']);
    if (!members.some(m=>m.status==='approved' && m.user_id && m.user_id!==group.owner_id && (['admin','co_host'].includes(m.role) || m.can_host===true)))
      issues.push(['Review Backup Host Coverage','members']);
  }
  let waiting=0,known=true,closed=0;
  for(const event of stale?[]:upcoming) {
    if (Number.isSafeInteger(event.waitlist_count) && event.waitlist_count>=0) waiting+=event.waitlist_count;
    else known=false;
    if (event.rsvps_closed || event.rsvp_closed || (event.rsvp_closes_at && !(Date.parse(event.rsvp_closes_at)>now))) closed++;
  }
  if (waiting) issues.push(['Review Waiting Players','events']);
  return {lifecycle,issues,profile:stale?null:Math.round(100*(profile.length-missing.length)/profile.length),
    waiting:!stale && known?waiting:null,closed:stale?null:closed};
}

export function impactSummary(group,status,editing) {
  const hidden=group?.is_active===false || group?.visibility!=='public' || (!editing && group?.is_private!==false);
  const discover=hidden ? 'Hidden' :
    editing ? 'Verify After Saving' : status==='Listed'?'Listed':status==='Paused'||status==='Inactive'?'Hidden':'Unconfirmed';
  return [
    ['Poker Near Me',discover],['Public Search',discover],
    ['Membership',group?.is_active===false?'Inactive':hidden?'Invitation Required':group.requires_approval===false?'Open':'Approval Required'],
    ['Existing Members','Membership Stays Unchanged'],
    ['Scheduled Games','Check Each Game For Its Own Capacity And Cutoff'],
    ['Seat Requests','Each Game Has Separate Rules'],
    ['Exact Address','Private · Contact Host Directly'],
  ];
}


// The optional device snapshot and same-tab undo share a smaller allow-list.
// A stored value must never reopen discovery, change approval or expose text.
export function defaultSnapshot(user,group,raw,at=Date.now()) {
  if (!user || group?.owner_id!==user || !group.id || !group.updated_at) return null;
  const values=recoverableChoices(raw);
  delete values.visibility;
  delete values.requires_approval;
  if (!Object.keys(values).length) return null;
  return {user,id:group.id,revision:group.updated_at,at,values};
}

export function undoSnapshot(user,base,confirmed,changes,at=Date.now()) {
  if (!user || !base?.updated_at || base.owner_id!==user || base?.id!==confirmed?.id || base?.updated_at===confirmed?.updated_at) return null;
  const prior={};
  for (const key of Object.keys(changes)) {
    if (Object.hasOwn(base,key) && Object.hasOwn(confirmed,key) &&
      normalize(key,confirmed[key])===changes[key]) prior[key]=base[key];
  }
  return defaultSnapshot(user,confirmed,prior,at);
}

export function readSnapshot(record,user,group,now=Date.now()) {
  if (!group?.owner_id || group.owner_id!==user) return null;
  const checked=interruptedChoices(record,user,group,now);
  const values=defaultSnapshot(user,group,checked,now)?.values;
  return values && Object.keys(changesFor(group,values)).length ? values : null;
}

export function resolveConflict(draft,key,keep) {
  if (!draft?.conflicts?.includes(key)) return draft;
  const values={...draft.values};
  if (!keep) delete values[key];
  return Object.keys(changesFor(draft.base,values)).length ?
    {...draft,values,conflicts:draft.conflicts.filter(k=>k!==key)} : null;
}

// Calendar controls participate in the same revision-checked draft as
// ordinary group settings. Do not expose the other settings in a diff.
function calendarDate(value) {
  return typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
export function calendarView(room) {
  if (!room) return room;
  const record=room.settings?.home_calendar_v1;
  return {...room,
    calendar_anchor:calendarDate(record?.anchor)?record.anchor:null,
    calendar_skip:Array.isArray(record?.skip)?record.skip.filter(calendarDate).sort().join(',') || null:null};
}
export function calendarPatch(base, changes) {
  const {calendar_anchor,calendar_skip,...updates}=changes;
  if (calendar_anchor===undefined && calendar_skip===undefined) return updates;
  const current=base.settings?.home_calendar_v1;
  const next={...current};
  if (calendar_anchor!==undefined) next.anchor=calendar_anchor;
  if (calendar_skip!==undefined) next.skip=calendar_skip?calendar_skip.split(','):[];
  return {...updates,settings:{...base.settings,home_calendar_v1:next}};
}

// House rules live beside other room settings in one object. The PATCH carries
// all of them and the revision they were read at, so the server refuses it when
// anything changed in between. Null means the settings were never read.
export function houseRulesPatch(group, rules) {
  const settings=group?.settings;
  if (!group?.updated_at || !settings || typeof settings!=='object' || Array.isArray(settings)) return null;
  return {settings:{...settings,house_rules:rules},expected_updated_at:group.updated_at};
}

export function houseRulesSaved(result, group, rules) {
  const saved=result?.group?.settings?.house_rules;
  return result?.success===true && result.group.id===group.id && !!result.group.updated_at &&
    result.group.updated_at!==group.updated_at && !!saved && Object.keys(rules).every(key=>saved[key]===rules[key]);
}

export function calendarProblem(row,changes) {
  if ('auto_generate_games' in changes && typeof changes.auto_generate_games!=='boolean') return 'Choose A Scheduling Mode.';
  if ('auto_generate_weeks_ahead' in changes && (!Number.isInteger(row.auto_generate_weeks_ahead) ||
    row.auto_generate_weeks_ahead<1 || row.auto_generate_weeks_ahead>12)) return 'Choose 1 To 12 Weeks Ahead.';
  if ('calendar_anchor' in changes || 'calendar_skip' in changes) {
    if (!row.settings || Array.isArray(row.settings) || typeof row.settings!=='object') return 'Refresh To Verify Calendar Settings.';
    if (row.calendar_anchor && !calendarDate(row.calendar_anchor)) return 'Choose A Valid First Date.';
    const skip=row.calendar_skip?String(row.calendar_skip).split(','):[];
    if (skip.length>84 || !skip.every(calendarDate) || new Set(skip).size!==skip.length) return 'Choose Up To 84 Different Dates To Skip.';
  }
  if (!changesAutomaticSchedule(row, changes)) return '';
  if (!['weekly','biweekly','monthly'].includes(row.frequency) || !row.typical_day || !row.typical_time || !safeZone(row.timezone)) return 'Choose Room Days, Time, Time Zone And A Recurring Cadence.';
  if (row.frequency!=='weekly' && !row.calendar_anchor) return 'Choose A First Date To Set The Week Of The Series.';
  return '';
}

// A template can follow the same owner into another room. Keep only
// game terms, never the room's clock, access rules, name or free text.
export function gameDefaults(raw) {
  const safe=recoverableChoices(raw);
  const result={};
  for (const key of ['max_players','default_game_type','typical_buyin_min','typical_buyin_max']) {
    if (safe[key]!=null && safe[key]!=='') result[key]=normalize(key,safe[key]);
  }
  if (typeof raw?.stakes==='string' && /^\$?\d{1,5}(\.\d{1,2})?\/\$?\d{1,5}(\.\d{1,2})?$/.test(raw.stakes))
    result.stakes=raw.stakes;
  if (result.typical_buyin_min>result.typical_buyin_max) return {};
  return result;
}

export function previousCashGame(group,events,zone,now) {
  let latest=null;
  for (const game of events) {
    if (!group?.id || game?.group_id!==group.id || game.status!=='completed' ||
        game.format!=='cash' || !game.start_time || !calendarDate(game.scheduled_date)) continue;
    const start=gameStart(game,zone);
    if (start==null || start>=now || (latest && start<=latest.start)) continue;
    latest={start,date:game.scheduled_date,values:gameDefaults({
      default_game_type:game.game_type,max_players:game.max_players,stakes:game.stakes,
      typical_buyin_min:game.buyin_min,typical_buyin_max:game.buyin_max
    })};
  }
  return latest;
}

export function readTemplates(browser,user,now=Date.now()) {
  if (!user) return [];
  try {
    const rows=JSON.parse(browser.sessionStorage.getItem(JSON.stringify(['hg-templates-v1',user])));
    if (!Array.isArray(rows)) return [];
    return [0,1,2].map(i=>{
      const row=rows[i];
      if (row?.user!==user || !Number.isSafeInteger(row.at) || row.at>now || now-row.at>=3600000) return null;
      const values=gameDefaults(row.values);
      return Object.keys(values).length ? {user,at:row.at,values} : null;
    });
  } catch { return []; }
}

export function saveTemplate(browser,user,group,index,remove=false,now=Date.now()) {
  if (!user || group?.owner_id!==user || !group.updated_at || ![0,1,2].includes(index)) return false;
  const values=gameDefaults(group);
  if (!remove && !Object.keys(values).length) return false;
  const slots=readTemplates(browser,user,now);
  slots[index]=remove?null:{user,at:now,values};
  try {
    const key=JSON.stringify(['hg-templates-v1',user]);
    if (!slots.some(Boolean)) browser.sessionStorage.removeItem(key);
    else browser.sessionStorage.setItem(key,JSON.stringify(slots));
    return JSON.stringify(readTemplates(browser,user,now)[index]??null)===JSON.stringify(slots[index]);
  } catch { return false; }
}

export function holidayRange(existing,from,through) {
  if (!calendarDate(from) || (through && !calendarDate(through))) return null;
  const days=new Set(existing?existing.split(','):[]);
  const end=Date.parse(through || from), start=Date.parse(from);
  if (end<start || end-start>=84*86400000) return null;
  const before=days.size;
  for (let at=start;at<=end;at+=86400000) days.add(new Date(at).toISOString().slice(0,10));
  return days.size>before && days.size<=84 ? [...days].sort().join(',') : null;
}
