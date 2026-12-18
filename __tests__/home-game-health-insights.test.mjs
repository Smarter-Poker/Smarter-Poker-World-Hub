import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameHealthSections, GAME_HEALTH_ANCHOR } from '../src/lib/home-games/gameHealth.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('builds every figure with percentages from the three existing sources', () => {
  const sections = gameHealthSections({
    metrics: { completed: 9, cancelled: 1, average: 7, attendanceByCapacity: 80, promoted: 3, queue: 4 },
    recent: { members: 20, returning: 10, new: 5, inactive30: 4, inactive60: 2, inactive90: 1 },
    summary: { games: 10, completed: 9, cancelled: 1, confirmed: 50, checked: 40, repeat: 12 },
    feedback: { responses: 10, organized: 9, accurate: 8, returning: 7 },
    indicators: { minutes: 30, responses: 5, invitations: 20, never: 6 },
  });
  const text = sections.flatMap((s) => s.lines).join('\n');
  assert.match(text, /9 Completed · 1 Cancelled \(10%\)/);
  assert.match(text, /3 Of 4 Waitlist Entries Claimed \(75%\)/);
  assert.match(text, /10 Repeat Players \(50%\) · 5 Joined In 30 Days \(25%\)/);
  assert.match(text, /40 Check-Ins \(80%\)/);
  assert.match(text, /9 Organized \(90%\) · 8 Accurate Listing \(80%\) · 7 Would Play Again \(70%\)/);
  assert.match(text, /5 Replies After 20 Targeted Invitations \(25%\)/);
  assert.match(text, /Consider A Welcome Night/);
  assert.deepEqual(sections.map((s) => s.title), ['Games · Last 90 Days', 'Members', 'Attendance', 'Feedback · Selected Game', 'Recruiting And Retention · Last 90 Days']);
});

test('missing or zero denominators never print a percentage', () => {
  const text = gameHealthSections({ metrics: { completed: 0, cancelled: 0, promoted: 0, queue: 0 }, recent: { members: 0, returning: 0, new: 0 },
    indicators: { minutes: null, responses: 0, invitations: 0, never: 0 } }).flatMap((s) => s.lines).join('\n');
  assert.doesNotMatch(text, /%\)/);
  assert.match(text, /No Recorded Full Games/);
  assert.deepEqual(gameHealthSections({}), []);
});

test('GameDesk Insights is the single panel and the other two link to it', () => {
  const desk = read('src/components/home-games/GameDesk.jsx');
  assert.match(desk, /<details id=\{GAME_HEALTH_ANCHOR\}/);
  assert.match(desk, /gameHealthSections\(/);
  assert.match(desk, /supabase\.rpc\('hg_planner'/);
  assert.match(desk, /supabase\.rpc\('hg_trust'/);
  const trust = read('src/components/home-games/HomeTrust.jsx');
  assert.doesNotMatch(trust, /Recruiting And Retention<\/summary>/);
  assert.match(trust, /manage\?tab=night#'\+GAME_HEALTH_ANCHOR/);
  const planner = read('src/components/home-games/HomePlanner.jsx');
  assert.doesNotMatch(planner, /<summary>Attendance And Feedback<\/summary>/);
  assert.match(planner, /manage\?tab=night#'\+GAME_HEALTH_ANCHOR/);
  assert.equal(GAME_HEALTH_ANCHOR, 'game-health');
});
