import { inboxFilters, matchesInbox } from './notifications/center.mjs';
/**
 * Keep feed grouping presentation-only. Rows stay intact so their individual
 * read, delete, authorization, and routing behavior remains authoritative.
 */
const dayStart = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

export function notificationDateLabel(createdAt, now = new Date()) {
  const date = dayStart(createdAt);
  const today = dayStart(now);
  if (!date || !today) return 'Earlier';

  const daysAgo = Math.round((today - date) / 86_400_000);
  if (daysAgo <= 0) return 'Today';
  if (daysAgo === 1) return 'Yesterday';
  if (daysAgo < 7) return 'Earlier This Week';
  return 'Earlier';
}

export function groupNotificationsByDate(notifications, now = new Date()) {
  const groups = [];
  const byLabel = new Map();
  for (const notification of notifications || []) {
    const label = notificationDateLabel(notification?.created_at, now);
    let group = byLabel.get(label);
    if (!group) {
      group = { label, notifications: [] };
      byLabel.set(label, group);
      groups.push(group);
    }
    group.notifications.push(notification);
  }
  return groups;
}

// This is the same receipt boundary as dismiss_personal_notifications.
// Other kinds (including a request for approval) are not restorable joins.
export function isClubAdmission(row) {
  return row?.type === 'member_joined' || (row?.type === 'club_invite_joined' &&
    (String(row.data?.join_delivery) === 'true' || ['approved', 'active'].includes(row.data?.membership_status)));
}

export function joinActions(row) {
  const notice = row?.joinNotice;
  const active = notice?.state === 'active' && !notice.requested && !notice.stale && !row.data?.join_closed && !row.data?.join_dismissed;
  const welcome = active && !!notice.canWelcome && !notice.welcomed;
  const ticket = active && ['Pending', 'Review Needed'].includes(notice.ticket?.status);
  const onboarding = active && notice.needsOnboarding === true;
  const unused = active && notice.ticket?.unused === true;
  return { welcome, ticket, onboarding, unused, attention: welcome || ticket ||
    ((onboarding || unused) && notice.followUp?.status !== 'closed') };
}

export function matchesJoinFilter(row, filter, prefs = {}, now = Date.now()) {
  if (Object.hasOwn(inboxFilters,filter)) return matchesInbox(row,filter,prefs,now);
  if (!isClubAdmission(row)) return false;
  if (filter === 'today') {
    const { start, end } = joinDay(now);
    const at = Date.parse(row.created_at);
    return at >= start && at < end;
  }
  if (filter === 'pinned') return prefs.pins?.includes(row.id) === true;
  if (filter === 'priority') return priorityKeys(row).some(entry => prefs.priority?.includes(entry.key));
  if (filter === 'returning') return row.joinNotice?.returning === true;
  const due = prefs.snooze?.[row.id];
  if (filter === 'snoozed') return due > now;
  if (filter === 'due') return due > 0 && due <= now;
  if (filter === 'attention') return !(due > now) && (due > 0 || joinActions(row).attention);
  if (filter === 'favorite') return row.data?.join_favorite === true;
  if (filter === 'joins' || filter === 'dismissed') return true;
  return joinActions(row)[filter] === true;
}

export function groupNotificationsByClub(rows) {
  const groups = new Map();
  for (const row of rows) {
    const club = row.joinNotice?.clubId || row.data?.club_id;
    const key = club || 'other';
    if (!groups.has(key)) groups.set(key, {
      key,
      label: row.joinNotice?.clubName || row.data?.club_name || (club ? 'Club Notifications' : 'Other Notifications'),
      notifications: [],
    });
    groups.get(key).notifications.push(row);
  }
  return [...groups.values()];
}

export function shouldDismissSwipe(start, end, id) {
  return !!end && start?.id === id && start.x - end.clientX >= 84 && Math.abs(start.y - end.clientY) <= 32;
}

export function shouldReadSwipe(start, end, id) {
  return !!end && start?.id === id && end.clientX - start.x >= 84 && Math.abs(start.y - end.clientY) <= 32;
}

// Device-local calendar boundaries, including 23/25-hour days. Filter in SQL
// before pagination and again in the client for compatibility during rollout.
export function joinDay(now) {
  const date = dayStart(now);
  return { start: date.getTime(), end: date.setDate(date.getDate() + 1) };
}

export function joinHistoryScope(view, now, prefs = {}) {
  if (view.filter === 'all' && !view.query) return '';
  if (Object.hasOwn(inboxFilters,view.filter)) return '&'+new URLSearchParams({inbox:view.filter,search:view.query||''});
  const params = new URLSearchParams({ history: view.filter === 'dismissed' ? 'dismissed' : 'joins', search: view.query });
  if (view.filter === 'today') {
    const { start, end } = joinDay(now);
    params.set('since', new Date(start).toISOString());
    params.set('until', new Date(end).toISOString());
  }
  if (view.clubId) params.set('clubId', view.clubId);
  const tracked = view.filter === 'pinned' ? prefs.pins :
    ['snoozed', 'due'].includes(view.filter) ? Object.keys(prefs.snooze || {}) : null;
  if (tracked?.length) params.set('tracked', tracked.join(','));
  return '&' + params;
}

export function priorityKeys(row) {
  if (!isClubAdmission(row)) return [];
  const club = row.joinNotice?.clubId || row.data?.club_id;
  if (!club) return [];
  const entries = [{ key:'club:' + club, label:'This Club' }];
  const campaign = row.joinNotice?.campaign || row.joinNotice?.ticket?.campaign;
  if (campaign) entries.push({ key:'campaign:' + club + ':' + campaign, label:'Campaign · ' + campaign });
  if (row.type === 'club_invite_joined' || row.joinNotice?.referrerName) {
    entries.push({ key:'referral:' + club, label:'Referrals In This Club' });
  }
  return entries;
}

const player = row => row.joinNotice?.playerId || row.data?.referee_id || row.actor_id;
export function memberCount(rows) {
  return new Set(rows.filter(isClubAdmission).map(player).filter(Boolean)).size;
}

// The summary never has an id. It cannot acknowledge, delete or navigate a
// receipt. Do not merge clubs by display name or infer identity from aliases.
export function burstRows(rows, expanded, pinned) {
  const buckets = new Map();
  const groups = new Map();
  for (const row of rows) {
    const club = row.joinNotice?.clubId || row.data?.club_id;
    const at = Date.parse(row.created_at);
    if (!club || !isClubAdmission(row) || !player(row) || !Number.isFinite(at) || pinned.includes(row.id)) continue;
    const key = club + ':' + Math.floor(at / 600000);
    if (!buckets.has(key)) buckets.set(key, []);
    const bucket = buckets.get(key);
    bucket.push(row);
    groups.set(row, key);
  }
  const summaries = new Map();
  for (const [burst, members] of buckets) {
    if (members.length < 3) continue;
    const count = memberCount(members);
    if (count < 3) continue;
    const first = members[0];
    summaries.set(burst, { burst, count, open: expanded.includes(burst), unread: members.filter(n => !n.read).length,
      club: first.joinNotice?.clubName || first.data?.club_name || 'This Club' });
  }
  if (!summaries.size) return rows;
  const result = [];
  for (const row of rows) {
    const key = groups.get(row);
    const summary = summaries.get(key);
    if (!summary) result.push(row);
    else if (buckets.get(key)[0] === row) {
      result.push(summary);
      if (summary.open) for (const member of buckets.get(key)) result.push(member);
    }
  }
  return result;
}
