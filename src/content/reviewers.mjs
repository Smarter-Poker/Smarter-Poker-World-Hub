/**
 * NAMED REVIEWERS: real people who read pages and agreed to be named (2026-12-23).
 *
 * The list is empty until somebody has actually done that. Nothing on the site
 * says a page was reviewed unless the page's address is in a person's `reviewed`
 * list here with the date they read it. Adding an entry is all it takes: the
 * byline on the page, the reviewedBy markup and the card on /authors follow.
 *
 * Every field is required (checkReviewer, run by
 * __tests__/named-reviewers-are-real-people.law.test.mjs):
 *   slug        'jane-doe'
 *   name        their own name
 *   title       what they do, for example 'Tournament Director'
 *   bio         two sentences they approved
 *   photo       '/authors/jane-doe.webp', a photo they supplied, in public/
 *   profileUrl  a public https page of theirs that shows who they are
 *   consentOn   the day they agreed in writing to be named, YYYY-MM-DD
 *   reviewed    [{ path: '/tools/icm-calculator', on: 'YYYY-MM-DD' }]
 */
export const NAMED_REVIEWERS = Object.freeze([]);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The problems with an entry, in words. An empty list means it may ship. */
export function checkReviewer(r, today = new Date().toISOString().slice(0, 10)) {
  const problems = [];
  const text = (v, min) => typeof v === 'string' && v.trim().length >= min;
  const day = (v) => ISO_DAY.test(String(v)) && v <= today;
  if (!/^[a-z]+(-[a-z]+)+$/.test(String(r?.slug))) problems.push('slug must be a first and last name');
  if (!text(r?.name, 4) || !/\s/.test(r.name.trim()) || /smarter\.?poker|team|desk|group|staff|editor/i.test(r.name)) problems.push('name must be a person, not a team');
  if (!text(r?.title, 4)) problems.push('title is missing');
  if (!text(r?.bio, 40)) problems.push('bio is missing');
  if (!/^\/authors\/[a-z-]+\.(webp|jpg|png)$/.test(String(r?.photo))) problems.push('photo must be a file in public/authors');
  if (!/^https:\/\//.test(String(r?.profileUrl)) || /smarter\.poker/i.test(String(r?.profileUrl))) problems.push('profileUrl must be their own public page');
  if (!day(r?.consentOn)) problems.push('consentOn must be a past date');
  if (!Array.isArray(r?.reviewed) || r.reviewed.length === 0) problems.push('reviewed is empty');
  for (const item of r?.reviewed || []) {
    if (!/^\/[a-z0-9/-]*$/.test(String(item?.path))) problems.push(`not a page address: ${item?.path}`);
    if (!day(item?.on)) problems.push(`no review date for ${item?.path}`);
  }
  return problems;
}

const cleanPath = (path) => String(path || '').replace(/^https:\/\/smarter\.poker/, '').split(/[?#]/, 1)[0].replace(/(.)\/+$/, '$1') || '/';

/** Who read this page and when, or null. */
export function reviewerForPath(path, reviewers = NAMED_REVIEWERS) {
  const clean = cleanPath(path);
  for (const reviewer of reviewers) {
    const item = reviewer.reviewed.find((r) => r.path === clean);
    if (item) return { reviewer, on: item.on };
  }
  return null;
}

/** schema.org Person for a reviewer. */
export const reviewerPerson = (r) => ({
  '@type': 'Person',
  '@id': `https://smarter.poker/authors#${r.slug}`,
  name: r.name,
  jobTitle: r.title,
  image: `https://smarter.poker${r.photo}`,
  url: `https://smarter.poker/authors#${r.slug}`,
  sameAs: [r.profileUrl],
});
