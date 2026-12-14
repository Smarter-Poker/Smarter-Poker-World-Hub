import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 18 Law 1: /api/og/plan-card supports 9:16 mobile lock-screen format (?format=mobile -> 1080x1920) wired in daily-tournaments.js', () => {
  const og = read('pages/api/og/plan-card.js');
  assert.match(og, /isMobileLock\s*=\s*format === 'mobile'/, 'plan-card.js must support ?format=mobile');
  assert.match(og, /width:\s*isMobileLock \? 1080 : 1200/, 'plan-card.js must render 1080px width for mobile lock-screen format');
  assert.match(og, /height:\s*isMobileLock \? 1920 : 630/, 'plan-card.js must render 1920px height for mobile lock-screen format');

  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /data-testid="daily-plan-mobile-card"/, 'Session Plan tray must expose Pocket Card (9:16) link');
  assert.match(daily, /&format=mobile/, 'Pocket Card link must pass &format=mobile');
});

test('Phase 18 Law 2: daily-tournaments ships direct Compare Room shortcut and Live Cash Tables action pill on TournamentCard', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /data-testid="daily-compare-room-link"/, 'TournamentCard must include Compare Room shortcut');
  assert.match(daily, /\/hub\/poker-near-me\/compare\?mode=tournaments&venues=/, 'Compare Room link must pre-load venue in tournaments compare mode');
  assert.match(daily, /data-testid="daily-live-cash-pill"/, 'TournamentCard must render Live Cash Tables pill when room has active cash tables');
  assert.match(daily, /\/api\/poker\/live-tables\?(?:compact|countsOnly)=1/, 'daily-tournaments must fetch compact or countsOnly live cash table counts');
});

test('Phase 18 Law 3: events-calendar ships 1-tap Weekend (Fri-Sun) filter working across List, Calendar, and Map views', () => {
  const cal = read('pages/hub/events-calendar.js');
  assert.match(cal, /data-testid="calendar-weekend-filter-btn"/, 'events-calendar must render Weekend (Fri-Sun) quick-filter button');
  const weekendChecks = cal.match(/dayOfWeek === 'weekend'/g) || [];
  assert.ok(weekendChecks.length >= 4, 'weekend filter must be handled in List, Calendar, Map views and pill active state');
});

test('Phase 18 Law 4: pnm_post_deploy_verify.mjs probes 9:16 planMobileOgOk and emits apiTelemetry (latencyMs & vercelCache)', () => {
  const verifier = read('scripts/pnm_post_deploy_verify.mjs');
  assert.match(verifier, /planMobileOgOk/, 'post-deploy verifier must probe ?format=mobile PNG');
  assert.match(verifier, /probeApiTelemetry/, 'post-deploy verifier must measure API latency and x-vercel-cache');
  assert.match(verifier, /vercelCache:/, 'apiTelemetry must report x-vercel-cache header');
});
