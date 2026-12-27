/**
 * One reminder, once ever, for a new player who never joined a club.
 *
 * Poker Arena is empty until a player joins a club, and most new accounts
 * never do. Three days after signing up, and only then, a real player with no
 * club membership of any kind gets one bell notification that opens Join A
 * Club. No email and no text: new players already get those from other steps.
 * The one-day window means a release or an outage never reaches back to older
 * accounts. Rides the hourly signup-welcome-back job.
 *
 * A player with push alerts on also gets it on the phone, and the job runs all
 * night, so it goes out only from 10 AM to 8 PM Central. Every player's one-day
 * window holds a whole one of those.
 */
import { isRealHumanSignup } from '../acquisition/ownerNewUserAlert.mjs';

export const JOIN_CLUB_REMINDER = 'welcome_back_club_nudge';
// The type both apps already know (Bonuses switch). Its older sender is retired.
const DAY = 86_400_000;
const PAGE = 100;

export function reminderHours(now) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }).format(now));
  return hour >= 10 && hour < 20;
}

async function owned(sb, table, ids, narrow = query => query) {
  const found = new Set();
  for (let from = 0; from < ids.length; from += PAGE) {
    const { data, error } = await narrow(sb.from(table).select('user_id').in('user_id', ids.slice(from, from + PAGE)));
    if (error) throw new Error(table + ': ' + error.message);
    for (const row of data || []) found.add(row.user_id);
  }
  return found;
}

export async function runJoinClubReminder(sb, { now = Date.now(), limit = 40, deadline = Infinity, push = (_key, _user, send) => send() } = {}) {
  if (!reminderHours(now)) return { waiting: 'daytime' };
  const { data, error } = await sb.from('profiles').select('id,username,email,is_horse,created_at')
    .gte('created_at', new Date(now - 4 * DAY).toISOString()).lt('created_at', new Date(now - 3 * DAY).toISOString())
    .order('created_at').limit(1000);
  if (error) throw new Error('profiles: ' + error.message);
  const people = (data || []).filter(profile => isRealHumanSignup({ email: profile.email }, profile)).map(profile => profile.id);
  // Any membership, past or present, means they already know where clubs are.
  const members = await owned(sb, 'club_members', people);
  const clubless = people.filter(id => !members.has(id));
  const reminded = await owned(sb, 'notifications', clubless, query => query.eq('type', JOIN_CLUB_REMINDER));
  let sent = 0;
  let failed = 0;
  let held = 0;
  for (const userId of clubless.filter(id => !reminded.has(id)).slice(0, limit)) {
    if (Date.now() > deadline) break;
    const result = await push(`join-club:${userId}`, userId, async () => {
      const { error: refused } = await sb.from('notifications').insert({
        user_id: userId,
        type: JOIN_CLUB_REMINDER,
        title: 'Join Your First Club',
        message: 'Clubs Are Where The Games Are. Enter A Club Code Or Ask A Friend For Theirs, Then Pick A Table.',
        action_url: '/hub/club-arena/clubs-list?join=true',
        metadata: { source: 'join_club_reminder' },
        is_read: false,
      });
      return refused ? { ok: false, error: refused.message } : { ok: true };
    });
    if (result.held) held++; else if (result.ok) sent++; else failed++;
  }
  return { checked: people.length, clubless: clubless.length, sent, held, failed };
}
