/**
 * Home Games card of the daily digest (2026-12-17), from
 * public.hg_daily_summary(p_day) for the digest's Central day.
 *
 * It is a card, not a Needs Your Attention item. Home Games operational
 * problems (seat claim failures, a push outage, a stuck game) already go to
 * the internal alert fleet through operational_alert_events, and the owner's
 * standing rule is that only real money-integrity problems need his
 * attention. Failed alerts and open reports are shown in red here so the
 * figure is visible without raising a second alert for the same fact.
 */
const int = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString('en-US') : 'Unavailable');

const STEPS = [['invited', 'Venues Invited'], ['claimed', 'Listings Claimed'], ['setUp', 'Setups Finished'],
  ['scheduled', 'First Games Scheduled'], ['played', 'First Games Played']];

/** Each step for the day with its running total, so the step where hosts are lost is visible. */
export function invitationRows(digest) {
  const f = digest && digest.organizer_invitations;
  if (!f) return [];
  if (f.error) return [['Invitation Report', 'Unavailable', `organizer_invite_funnel could not be read: ${String(f.error).slice(0, 160)}`, true]];
  return [...STEPS.map(([key, label]) => [label, int(f[key]), `${int(f[key + 'Total'])} in all`, false]), ...sendingRow(f.sending)];
}

/** On 2026-12-31 a bounce guard had stopped every invitation and no report said so. */
function sendingRow(s) {
  if (!s) return [];
  return [s.waiting > 0 && !(s.sent > 0)
    ? ['Organizer Email', 'Waiting For You', 'No email leaves until you approve its wording and who gets it', false]
    : s.cap > 0
    ? ['Organizer Email', 'On', `${int(s.sent)} sent in the last 24 hours, limit ${int(s.cap)}`, false]
    : ['Organizer Email', 'Stopped', 'The bounce guard is holding every invitation', true],
  ...(s.replies ? [s.replies === 'broken'
    ? ['Organizer Replies', 'Not Arriving', 'The daily test email did not come back', true]
    : ['Organizer Replies', 'Arriving', 'Tested every day with an email to ourselves', false]] : [])];
}

/** Hosts for the digest day, with the seven days that end on it. Absent when the figures could not be read; the card above says so. */
export function homeGameHostRows(digest) {
  const h = digest && digest.home_games && !digest.home_games.error && digest.home_games.hosts;
  if (!h) return [];
  const row = (label, key, what) => [label, int(h[key]), `${int(h[`${key}Week`])} in the last 7 days. ${what}`, false];
  return [
    row('Hosts Signed Up', 'signedUp', 'Accepted the host terms for the first time'),
    row('Listings Published', 'published', 'Home games made public for the first time'),
    row('First Games Played', 'firstGames', 'Hosts whose first game with a checked-in or seated player was that day'),
  ];
}

export function homeGamesRows(digest) {
  return [...figureRows(digest), ...invitationRows(digest)];
}

function figureRows(digest) {
  const h = digest && digest.home_games;
  if (!h) return [];
  if (h.error) return [['Home Games Report', 'Unavailable', `hg_daily_summary could not be read: ${String(h.error).slice(0, 160)}`, true]];
  const n = (key) => Number(h[key]) || 0;
  return [
    ['New Groups', int(h.newGroups), '', false],
    ['Games Run', int(h.gamesRun), 'Games scheduled that day that started or finished', false],
    ['Seats Filled', int(h.seatsFilled), 'Reserved or seated seats at those games', false],
    ['Alerts Sent', int(h.alertsCreated), `${int(h.emailsSent)} by fallback email; ${int(h.cappedPushes)} kept in the bell by the daily cap`, false],
    ['Failed Alerts', int(h.failedAlerts), 'Push jobs and fallback emails that failed', n('failedAlerts') > 0],
    ['Support Reports', `${int(h.openSupport)} Open`, `${int(h.newSupport)} new that day`, n('openSupport') > 0],
    ['Operational Alerts', `${int(h.openOpsAlerts)} Open`, 'Home Games checks recorded for the internal alert team', n('openOpsAlerts') > 0],
  ];
}

const WEEK = [['venueViews', 'Room Pages Opened', 'By real visitors'], ['claims', 'Rooms Claimed', 'By an owner or manager'],
  ['games', 'Home Games Played', 'Test groups left out'], ['checkins', 'Room Check-Ins', ''], ['reviews', 'Room Reviews', ''],
  ['emailsSent', 'Organizer Emails Sent', 'Only ones you approved'], ['replies', 'Organizer Replies', '']];
/** Seven days of what real people did, with the seven before. Figures that could not be read say so. */
export function weekRows(digest) {
  const w = digest && digest.poker_near_me_week;
  if (!w) return [];
  if (w.error) return [['Week Report', 'Unavailable', `poker_near_me_week could not be read: ${String(w.error).slice(0, 160)}`, true]];
  return [...WEEK.map(([key, label, what]) => [label, int(w[key]?.[0]), `${int(w[key]?.[1])} the week before${what ? `. ${what}` : ''}`, false]), ...publicGameRows(w)];
}

/** A page we cannot read keeps its game for 30 days only. On 2027-01-01 nothing said how many were about to end. */
function publicGameRows(w) {
  if (!('publicGames' in w)) return [];
  const g = w.publicGames;
  if (!g) return [['Public Poker Nights', 'Unavailable', 'The listings could not be counted', true]];
  return [['Public Poker Nights', int(g.listed), `${int(g.reachable)} show a phone or have an email`, false],
    ...(g.ending > 0 ? [['Nights About To End', int(g.ending), 'Their page has not been confirmed. They leave the directory within 10 days', true]] : []),
    ...(g.calls > 0 ? [['Calls From Poker Nights', int(g.calls), 'Times a player tapped Call in the last 7 days', false]] : []),
    ...(g.waiting > 0 ? [['Nights Waiting For Review', int(g.waiting), 'Two players said they closed, or they were just found', false]] : []),
    ...(g.disagree > 0 ? [['Phone Numbers In Doubt', int(g.disagree), 'Another public page prints a different number', false]] : [])];
}
