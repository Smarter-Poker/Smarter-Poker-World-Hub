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
  const active = notice?.state === 'active' && !notice.requested && !row.data?.join_closed && !row.data?.join_dismissed;
  const welcome = active && !!notice.canWelcome && !notice.welcomed;
  const ticket = active && ['Pending', 'Review Needed'].includes(notice.ticket?.status);
  return { welcome, ticket, attention: welcome || ticket };
}

export function matchesJoinFilter(row, filter) {
  if (filter === 'all') return true;
  if (!isClubAdmission(row)) return false;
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
