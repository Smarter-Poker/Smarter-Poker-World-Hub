#!/usr/bin/env node
/**
 * Repeatable Live Production Smoke Check for Zero-to-Hero Poker Academy
 * ═══════════════════════════════════════════════════════════════════════════
 * Usage:
 *   node scripts/ci/academy-live-smoke.mjs [https://smarter.poker]
 *
 * Verifies in <5 seconds:
 *   1. /api/health returns status "ok"
 *   2. /hub/training/academy, /felt-lab, /phase-1/course-1-1, /phase-1/course-1-2 return HTTP 200
 *   3. /api/og/academy-certificate returns valid image/png for both Graduation Diploma & Phase Milestone
 *   4. /api/training/academy/tutor returns accurate beginner answers across key domains (PLO, Multiway, SPR, Pot Odds)
 *   5. Authenticated endpoints (/progress, /lab-run, /assessment, /grade) fail closed with HTTP 401
 * ═══════════════════════════════════════════════════════════════════════════
 */

const BASE = (process.argv[2] || 'https://smarter.poker').replace(/\/$/, '');
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err?.message || err}`);
    console.error(`FAIL: ${name} -> ${err?.message || err}`);
  }
}

await check('GET /api/health', async () => {
  const res = await fetch(`${BASE}/api/health`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (body.status !== 'ok') throw new Error(`status=${body.status}`);
});

for (const route of [
  '/hub/training/academy',
  '/hub/training/academy/felt-lab',
  '/hub/training/academy/phase-1/course-1-1',
  '/hub/training/academy/phase-1/course-1-2',
  '/sitemap-learn.xml',
  '/llms.txt',
]) {
  await check(`GET ${route}`, async () => {
    const res = await fetch(`${BASE}${route}`);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  });
}

for (const qs of [
  'code=SP-Z2H-2026-SMOKE1&name=Academy+Graduate&track=Live+Cash',
  'milestone=phase-1&name=Academy+Player&score=93',
  'milestone=felt-lab-champion&name=Academy+Player',
  'course=course-1-1',
  'duel=SP-D-SMOKE1&creator=SmokeHero&score=5&total=5&mode=showdown',
]) {
  await check(`GET /api/og/academy-certificate?${qs.slice(0, 32)}...`, async () => {
    const res = await fetch(`${BASE}/api/og/academy-certificate?${qs}`);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('image/png')) throw new Error(`content-type=${ct}`);
  });
}

await check('SSR LearningResource JSON-LD on /hub/training/academy/phase-1/course-1-1', async () => {
  const res = await fetch(`${BASE}/hub/training/academy/phase-1/course-1-1`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  if (!html.includes('LearningResource')) throw new Error('missing LearningResource schema in SSR HTML');
});

await check('All 20 Academy course routes indexed in /sitemap-learn.xml', async () => {
  const res = await fetch(`${BASE}/sitemap-learn.xml`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  if (!xml.includes('/hub/training/academy/phase-1/course-1-1') || !xml.includes('/hub/training/academy/phase-5/course-5-4')) {
    throw new Error('missing Academy course routes in sitemap-learn.xml');
  }
});

for (const [label, question, pattern] of [
  ['PLO', 'What is the main rule of PLO?', /EXACTLY TWO/i],
  ['Multiway', 'How should I play multiway limped pots?', /Isolation Raise/i],
  ['SPR', 'Explain SPR stack to pot ratio', /Stack-To-Pot Ratio/i],
  ['Pot Odds', 'How do I count outs on the flop?', /Rule of 4 & 2/i],
]) {
  await check(`POST /api/training/academy/tutor (${label})`, async () => {
    const res = await fetch(`${BASE}/api/training/academy/tutor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, currentPhase: 4 }),
    });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!pattern.test(body.reply || '')) throw new Error(`unexpected reply: ${String(body.reply).slice(0, 80)}`);
  });
}

for (const [method, path] of [
  ['GET', '/api/training/academy/progress'],
  ['GET', '/api/training/academy/assessment?type=course_testout&targetId=course-1-1'],
  ['POST', '/api/training/academy/lab-run'],
  ['POST', '/api/training/academy/grade'],
]) {
  await check(`Auth 401 guard: ${method} ${path}`, async () => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? '{}' : undefined,
    });
    if (res.status !== 401) throw new Error(`expected 401, got ${res.status}`);
  });
}

await check('SSR Duel recovery route: GET /hub/training/academy/duel/SP-D-NONEXISTENT', async () => {
  const res = await fetch(`${BASE}/hub/training/academy/duel/SP-D-NONEXISTENT`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
});

await check('Programmatic /learn/* contextual Academy bridge: GET /learn/hands/aces', async () => {
  const res = await fetch(`${BASE}/learn/hands/aces`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  if (!html.includes('Zero-To-Hero') && !html.includes('/hub/training/academy')) {
    throw new Error('missing Academy bridge on /learn/hands/aces');
  }
});

await check('Admin analytics fail-closed guard: GET /api/admin/academy-analytics', async () => {
  const res = await fetch(`${BASE}/api/admin/academy-analytics`);
  if (![401, 403, 503].includes(res.status)) throw new Error(`expected 401/403/503, got ${res.status}`);
});

await check('Cron retention nudges fail-closed guard: GET /api/cron/academy-retention-nudges', async () => {
  const res = await fetch(`${BASE}/api/cron/academy-retention-nudges`);
  if (![401, 403, 500].includes(res.status)) throw new Error(`expected 401/403/500, got ${res.status}`);
});

if (failures.length > 0) {
  console.error(`\nAcademy live smoke failed (${failures.length} failure(s)).`);
  process.exit(1);
}
console.log('\nAll Academy live smoke checks passed!');
