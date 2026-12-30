import { hostImportChoices, INVITE_LIMIT, parseExistingInviteText } from './hostAdImport.mjs';
import { startProblem } from './hostSchedule.mjs';
import { locationProblem } from './memberPrivacy.mjs';
import { gameStart } from './playerSchedule.mjs';
import { isoDateInTimeZone, minutesInTimeZone, validTimeZone } from '../poker-near-me/pnmToday.mjs';

export const CALENDAR_LIMIT = 512 * 1024;
const INVALID = 'Choose An ICS Calendar With Up To 100 Events And 512 KB.';
const NO_EVENTS = 'No Eligible Poker Events. Use Future Games With Explicit Time Zones. Exclude Private, Cancelled And Repeating Events.';

// Read just the supported VEVENT fields. Never follow a calendar URL, expand
// recurrence, interpret an alarm, or carry over attendee, organizer or venue data.
function readEvents(raw) {
  if (typeof raw !== 'string' || raw.length > CALENDAR_LIMIT || raw.includes('\0')) return null;
  const lines = raw.replace(/\r?\n[ \t]/g, '').trim().split(/\r?\n/);
  if (lines.shift()?.toUpperCase() !== 'BEGIN:VCALENDAR' || lines.pop()?.toUpperCase() !== 'END:VCALENDAR') return null;
  const stack = [];
  const events = [];
  let event;
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon < 1) return null;
    const key = line.slice(0, colon);
    const name = key.split(';')[0].toUpperCase();
    const value = line.slice(colon + 1).trim();
    if (name === 'BEGIN') {
      if (!value || stack.length >= 4 || /^VCALENDAR$/i.test(value)) return null;
      if (/^VEVENT$/i.test(value)) {
        if (stack.length || events.length >= 100) return null;
        event = new Map();
      }
      stack.push(value.toUpperCase());
    } else if (name === 'END') {
      if (stack.pop() !== value.toUpperCase()) return null;
      if (!stack.length && event) {
        events.push(event);
        event = null;
      }
    } else if (!stack.length && name === 'METHOD' && !/^(PUBLISH|REQUEST)$/i.test(value)) {
      return null;
    } else if (event && stack.length === 1 &&
      /^(UID|CLASS|STATUS|SUMMARY|DESCRIPTION|DTSTART|RRULE|RDATE|EXDATE|RECURRENCE-ID)$/.test(name)) {
      if (event.has(name)) return null;
      event.set(name, { key, value });
    }
  }
  return stack.length ? null : events;
}

function eventReview(event, stakesOptions, now) {
  if (['RRULE', 'RDATE', 'EXDATE', 'RECURRENCE-ID'].some(name => event.has(name))) return null;
  if ((event.has('CLASS') && !/^PUBLIC$/i.test(event.get('CLASS').value)) ||
      (event.has('STATUS') && !/^CONFIRMED$/i.test(event.get('STATUS').value))) return null;
  const start = event.get('DTSTART');
  if (!start) return null;
  const attributes = start.key.split(';').slice(1);
  const tz = attributes.find(value => /^TZID=/i.test(value));
  const params = tz ? /^TZID=("[a-z0-9_+\/-]+"|[a-z0-9_+\/-]+)$/i.exec(tz) : null;
  if (attributes.filter(value => !/^VALUE=DATE-TIME$/i.test(value)).length !== (params ? 1 : 0)) return null;
  const parts = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)00(Z)?$/i.exec(start.value);
  if (!parts || (!!params === !!parts[6])) return null;
  const zone = validTimeZone(params ? params[1].replaceAll('"', '') : 'UTC');
  const date = parts[1] + '-' + parts[2] + '-' + parts[3];
  const time = parts[4] + ':' + parts[5];
  if (!zone || startProblem(date, time, zone, now)) return null;

  // A repeated autumn hour has no unique instant in a wall-clock draft.
  // Reject either occurrence instead of picking a side of the clock change.
  if (zone !== 'UTC') {
    const at = gameStart({ scheduled_date: date, start_time: time }, zone);
    const localMinute = Number(parts[4]) * 60 + Number(parts[5]);
    for (const delta of [-120, -60, -30, 30, 60, 120]) {
      const other = at + delta * 60_000;
      if (minutesInTimeZone(other, zone) === localMinute && isoDateInTimeZone(other, zone) === date) return null;
    }
  }
  const text = ['SUMMARY', 'DESCRIPTION'].map(key => event.get(key)?.value || '').join(' ')
    .replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  if (text.length > INVITE_LIMIT || locationProblem(text)) return null;
  const parsed = parseExistingInviteText(text);
  const poker = (parsed.gameType && parsed.gameType !== 'Tournament') || /\b(?:poker|nlhe?|plo[56]?)\b/i.test(text);
  if (parsed.problem || !poker) return null;
  // A date is always paired with the source's room zone. Never infer a
  // repeating schedule from a dated event's description.
  const choices = hostImportChoices(text, stakesOptions).choices.filter(choice => !choice.fields.recurring);
  const label = date + ' · ' + time + ' · ' + zone;
  choices.push({ label: 'First Game And Room Zone · ' + label,
    fields: { first_date: date, start_time: time, timezone: zone } });
  return { label: date + ' ' + time, choices };
}

export function calendarReviews(raw, stakesOptions, now = Date.now()) {
  const records = readEvents(raw);
  if (!records) return { events: [], problem: INVALID };
  // Multiple revisions or a cancellation for the same UID are ambiguous.
  const counts = new Map();
  for (const record of records) {
    const uid = record.get('UID')?.value;
    if (uid) counts.set(uid, (counts.get(uid) || 0) + 1);
  }
  const events = [];
  for (const record of records) {
    if (counts.get(record.get('UID')?.value) > 1) continue;
    const result = eventReview(record, stakesOptions, now);
    if (result) events.push(result);
  }
  return { events, skipped: records.length - events.length, problem: events.length ? null : NO_EVENTS };
}
