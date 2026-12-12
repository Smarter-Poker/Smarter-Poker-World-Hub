/**
 * Poker Academy study groups: the small rules the page, the home card and the
 * API share. A study group is private: up to eight friends, joined only by
 * its code, who see each other's display name and how many lessons each has
 * finished toward one shared goal. Nothing here pays or moves anything.
 *
 * The database owns every rule that matters (the caps, the code, the miss
 * limit): supabase/migrations/20261211145537_academy_study_group_functions.sql. These
 * helpers only tidy input and turn the database's answers into plain words.
 */

export const STUDY_GROUP_ENDPOINT = '/api/training/academy/study-groups';
export const STUDY_GROUP_PAGE = '/hub/training/academy/study-group';

export const STUDY_GROUP_LIMITS = Object.freeze({
  nameMin: 3,
  nameMax: 40,
  goalMin: 1,
  goalMax: 100,
  goalDefault: 20,
  members: 8,
  groups: 3,
});

/** The goals a learner can pick: lessons each member aims to finish. */
export const STUDY_GROUP_GOALS = Object.freeze([5, 10, 20, 50, 100]);

// The invite alphabet leaves out 0, 1, I and O, which look alike.
const INVITE_CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A typed or pasted code, tidied. Returns '' when it cannot be a code. */
export function normalizeInviteCode(raw) {
  if (typeof raw !== 'string') return '';
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return INVITE_CODE.test(code) ? code : '';
}

export function isStudyGroupId(raw) {
  return typeof raw === 'string' && UUID.test(raw);
}

/** A group name with outer spaces removed and inner runs of space collapsed. */
export function cleanGroupName(raw) {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
}

export function isValidGroupName(raw) {
  const name = cleanGroupName(raw);
  return name.length >= STUDY_GROUP_LIMITS.nameMin && name.length <= STUDY_GROUP_LIMITS.nameMax;
}

/** A whole number of lessons inside the allowed range, or null. */
export function cleanGoal(raw) {
  const goal = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  if (!Number.isInteger(goal)) return null;
  return goal >= STUDY_GROUP_LIMITS.goalMin && goal <= STUDY_GROUP_LIMITS.goalMax ? goal : null;
}

/** The link a learner shares. It opens the page with the code filled in. */
export function inviteHref(code, origin = '') {
  const clean = normalizeInviteCode(code);
  if (!clean) return '';
  return `${String(origin || '').replace(/\/+$/, '')}${STUDY_GROUP_PAGE}?code=${clean}`;
}

/** Lessons counted toward the goal, never past it. */
export function goalProgress(lessonsDone, goalLessons) {
  const goal = Math.max(1, Number(goalLessons) || 1);
  const done = Math.max(0, Math.min(goal, Math.floor(Number(lessonsDone) || 0)));
  return { done, goal, percent: Math.round((done / goal) * 100), reached: done >= goal };
}

export function groupSummary(group) {
  const members = Array.isArray(group?.members) ? group.members : [];
  const reached = members.filter((member) => goalProgress(member.lessonsDone, group.goalLessons).reached).length;
  return { memberCount: members.length, reachedCount: reached, openSeats: Math.max(0, STUDY_GROUP_LIMITS.members - members.length) };
}

/** The database's answer, in plain words for a brand-new player. */
export const STUDY_GROUP_MESSAGES = Object.freeze({
  bad_name: 'Give Your Group A Name Between 3 And 40 Letters.',
  bad_goal: 'Pick A Goal Between 1 And 100 Lessons.',
  bad_code: 'That Code Does Not Look Right. A Code Is 8 Letters And Numbers.',
  not_found: 'No Study Group Uses That Code. Check It With Your Friend And Try Again.',
  group_full: 'That Study Group Already Has 8 Members.',
  too_many_groups: 'You Can Be In 3 Study Groups At Once. Leave One To Join Another.',
  too_many_created_today: 'You Have Started 3 Groups Today. You Can Start Another Tomorrow.',
  slow_down: 'Too Many Wrong Codes. Wait An Hour, Then Try Again.',
  not_member: 'You Are Not In That Study Group.',
  not_signed_in: 'Sign In To Use Study Groups.',
  try_again: 'That Did Not Work. Try Again In A Moment.',
});

export function studyGroupMessage(code) {
  return STUDY_GROUP_MESSAGES[code] || STUDY_GROUP_MESSAGES.try_again;
}

/** HTTP status for each answer the database can give. */
export const STUDY_GROUP_STATUS = Object.freeze({
  bad_name: 400,
  bad_goal: 400,
  bad_code: 400,
  not_found: 404,
  not_member: 404,
  group_full: 409,
  too_many_groups: 409,
  too_many_created_today: 429,
  slow_down: 429,
  not_signed_in: 401,
  try_again: 503,
});

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const count = (value) => Math.max(0, Math.floor(Number(value) || 0));

/**
 * The board as the browser receives it. Built field by field, so a column the
 * database function gains later cannot reach a learner by accident: a member
 * is a display name, two flags and two lesson counts, and nothing else.
 */
export function publicStudyGroups(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => row && isStudyGroupId(row.id)).slice(0, STUDY_GROUP_LIMITS.groups).map((row) => ({
    id: row.id,
    name: text(row.name, STUDY_GROUP_LIMITS.nameMax),
    goalLessons: cleanGoal(row.goal_lessons) || STUDY_GROUP_LIMITS.goalDefault,
    inviteCode: normalizeInviteCode(row.invite_code),
    isOwner: row.is_owner === true,
    members: (Array.isArray(row.members) ? row.members : []).slice(0, STUDY_GROUP_LIMITS.members).map((member) => ({
      name: text(member?.name, 60) || 'Player',
      isYou: member?.is_you === true,
      isOwner: member?.is_owner === true,
      lessonsDone: count(member?.lessons_done),
      course1Done: count(member?.course1_done),
    })),
  }));
}
