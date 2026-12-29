// One set of host-side checks for the wizard, first game, templates and editors.
// Commander and the tournament RPCs remain authoritative when the form saves.
import { gameStart } from './playerSchedule.mjs';
import { isIsoCalendarDate, scheduleTimeZoneForVenue, validTimeZone } from '../poker-near-me/pnmToday.mjs';

const validTime = value => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
const daysChosen = days => Array.isArray(days) && days.length > 0
  && days.every(day => /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i.test(day));
const empty = value => value == null || String(value).trim() === '';
const whole = (value, min, max) => ['number', 'string'].includes(typeof value)
  && !empty(value) && Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;

export {locationProblem} from './memberPrivacy.mjs';
import {locationProblem} from './memberPrivacy.mjs';

export function startProblem(date, time, zone, now = Date.now()) {
  if (!isIsoCalendarDate(date)) return 'Choose A Valid Game Date.';
  if (!validTime(time)) return 'Choose A Start Time.';
  const start = gameStart({ scheduled_date: date, start_time: time }, zone);
  if (start == null) return 'That Time Does Not Exist In The Room Time Zone. Choose A Different Time.';
  if (start <= now) return 'Choose A Future Start In The Room Time Zone.';
  return null;
}

export function tournamentProblem(plan) {
  const privacy = locationProblem(plan.name, plan.description);
  if (privacy) return privacy;
  if (!plan.name?.trim()) return 'Enter A Tournament Name.';
  if (plan.name.length > 120) return 'Use Up To 120 Characters For The Name.';
  if (!whole(plan.buy_in, 0, 1000000)) return 'Enter A Whole Buy-In From 0 To 1,000,000. Enter 0 For Free Entry.';
  if (!empty(plan.starting_stack) && !whole(plan.starting_stack, 0, 100000000)) return 'Enter A Whole Starting Stack From 0 To 100,000,000.';
  if (!empty(plan.entries_cap) && !whole(plan.entries_cap, 2, 10000)) return 'Enter A Whole Entry Limit From 2 To 10,000.';
  if (plan.structure && !['turbo','standard','deep','bounty','rebuy'].includes(plan.structure)) return 'Choose A Valid Blind Structure.';
  return null;
}

export function setupScheduleProblem(form, now = Date.now()) {
  if (/\d/.test(form.city || '') || /\d/.test(form.state || '')) return 'Use City And State Only. Remove The Street Number Or ZIP.';
  const privacy = locationProblem(form.city, form.state, form.neighborhood);
  if (privacy) return privacy;
  if (form.timezone && !validTimeZone(form.timezone)) return 'Choose A Valid Room Time Zone.';
  const zone = scheduleTimeZoneForVenue(form);
  if (form.recurring && !daysChosen(form.schedule_days)) return 'Choose At Least One Weekly Game Day.';
  if (form.recurring && !validTime(form.start_time)) return 'Choose A Weekly Start Time.';
  if (form.first_date) {
    const problem = startProblem(form.first_date, form.start_time, zone, now);
    if (problem) return problem;
  }
  if (!form.schedules_tournaments) return null;
  if (!form.tournaments?.length) return 'Add A Tournament Or Turn Off Tournaments.';
  // An active game already occupies the group for its room date. Avoid
  // submitting competing RPCs and leaving a partially published schedule.
  const dates = new Set(form.first_date ? [form.first_date] : []);
  for (const [index, plan] of form.tournaments.entries()) {
    const prefix = 'Tournament ' + (index + 1) + ' · ';
    const details = tournamentProblem(plan);
    if (details) return prefix + details;
    if (plan.recurring && !daysChosen(plan.recurring_days)) return prefix + 'Choose At Least One Tournament Day.';
    if (!plan.scheduled_date) continue; // Explicitly an undated plan.
    const problem = startProblem(plan.scheduled_date, plan.scheduled_time, zone, now);
    if (problem) return prefix + problem;
    if (dates.has(plan.scheduled_date)) return prefix + 'Duplicate Date. Use One Game Per Date, Including The First Game.';
    dates.add(plan.scheduled_date);
  }
  return null;
}

export const guestCapacity = seats => Math.max(0, Math.min(10, Number(seats) - 1));

// Measure elapsed hours from the room's actual instant, even across a DST change.
export function registrationDeadline(event, zone) {
  if (empty(event.cutoff_hours) || !whole(event.cutoff_hours, 1, 168) || !validTime(event.scheduled_time)) return null;
  const start = gameStart({ scheduled_date:event.scheduled_date, start_time:event.scheduled_time },zone);
  return start == null ? null : new Date(start - Number(event.cutoff_hours) * 3600000).toISOString();
}

export function templateProblem(event) {
  if (!empty(event.cutoff_hours) && !whole(event.cutoff_hours, 0, 168))
    return 'Choose A Whole Number Of RSVP Cutoff Hours From 0 To 168.';
  const privacy = locationProblem(event.title, event.notes, event.food_drinks, event.stakes, event.game_type);
  if (privacy) return privacy;
  if (!validTime(event.scheduled_time)) return 'Choose A Start Time.';
  if (!event.game_type?.trim()) return 'Choose A Game Type.';
  if (!whole(event.max_players, 2, 100)) return 'Choose 2 To 100 Players.';
  if (!whole(event.min_players, 2, Number(event.max_players))) return 'Minimum Players Must Be Between 2 And The Seat Limit.';
  if (event.allow_guests && !whole(event.guest_limit, 1, guestCapacity(event.max_players))) {
    return 'Choose A Guest Limit From 1 To ' + guestCapacity(event.max_players) + '.';
  }
  return null;
}

export function eventProblem(event, zone, now = Date.now()) {
  const {buyin_min:min,buyin_max:max} = event;
  if ([min,max].some(value=>!empty(value) && !whole(value,0,1000000))) return 'Choose Whole Buy-Ins From 0 To 1,000,000.';
  if (!empty(min) && !empty(max) && Number(max)<Number(min)) return 'Maximum Buy-In Must Cover The Minimum.';
  const problem = templateProblem(event) || startProblem(event.scheduled_date, event.scheduled_time, zone, now);
  if (problem) return problem;
  if (Number(event.cutoff_hours) > 0 && !(Date.parse(registrationDeadline(event,zone)) > now))
    return 'The RSVP Deadline Has Passed. Shorten The Cutoff Or Choose A Later Start.';
  return null;
}

// Typical days are suggestions, never reservations. Use calendar days in
// the room's zone, even when the operator is on another continent.
export function suggestedNights(group, events, now = Date.now()) {
  if (!['weekly','biweekly','monthly'].includes(group?.frequency) || !validTime(group.typical_time) ||
      (group.timezone && !validTimeZone(group.timezone))) return [];
  const zone = scheduleTimeZoneForVenue(group);
  const time = group.typical_time.slice(0,5);
  const days = String(group.typical_day || '').toLowerCase().split(',').map(day=>day.trim());
  // Older rooms use short day names accepted by the recurring job.
  if (!days.every(d=>daysChosen([d]) || /^(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)$/.test(d))) return [];
  const weekdays=new Set(days.map(d=>d.slice(0,3)));
  const calendar=group.settings?.home_calendar_v1 ?? {};
  if (typeof calendar!=='object' || Array.isArray(calendar) ||
      (Object.hasOwn(calendar,'skip') && (!Array.isArray(calendar.skip) || !calendar.skip.every(value=>typeof value==='string' && isIsoCalendarDate(value))))) return [];
  const civil=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const created=Date.parse(group.created_at);
  const anchor=calendar.anchor ?? (Number.isFinite(created) ? civil.format(created) : null);
  if (anchor==null ? group.frequency!=='weekly' : typeof anchor!=='string' || !isIsoCalendarDate(anchor)) return [];
  const excluded=new Set(calendar.skip);
  for (const row of events || []) if (row?.scheduled_date) excluded.add(row.scheduled_date);
  const midnight=Date.parse(civil.format(now)+'T00:00:00Z');
  const base=anchor && new Date(anchor+'T00:00:00Z');
  const day=86400000;
  // Match fn_generate_recurring_home_games. Calendar weeks start on Monday,
  // and a missing fifth weekday is never moved to an adjacent month.
  const monday=d=>d.getTime()-((d.getUTCDay()+6)%7)*day;
  const ordinal=d=>Math.floor((d.getUTCDate()-1)/7);
  const nights = [];
  const names = ['sun','mon','tue','wed','thu','fri','sat'];
  for (let i=0; i<84 && nights.length<4; i++) {
    const d=new Date(midnight+i*day);
    const date=d.toISOString().slice(0,10);
    if (excluded.has(date) || !weekdays.has(names[d.getUTCDay()]) || (anchor && date<anchor)) continue;
    if (group.frequency==='biweekly' && (monday(d)-monday(base))%(14*day)!==0) continue;
    if (group.frequency==='monthly' && ordinal(d)!==ordinal(base)) continue;
    if (!startProblem(date,time,zone,now)) nights.push({date,time});
  }
  return nights;
}

export function savedScheduleMatches(event, groupId, draft, zone) {
  const deadline = registrationDeadline(draft,zone);
  return (deadline ? Date.parse(event?.rsvp_closes_at) === Date.parse(deadline) : event?.rsvp_closes_at == null)
    && event?.group_id === groupId && event.scheduled_date === draft.scheduled_date
    && validTime(event.start_time) && event.start_time.slice(0,5) === draft.scheduled_time.slice(0,5)
    && (!event.timezone || event.timezone === zone)
    && (!event.status || ['scheduled','confirmed'].includes(event.status))
    && Number(event.max_players) === Number(draft.max_players);
}
