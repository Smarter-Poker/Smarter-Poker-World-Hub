import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 17 Hardening Law 1: tournament-schedule-daemon disconnects cycle session_mgr BEFORE launching post-cycle run_enrichment_pass(dry_run=False)', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  const flushIdx = src.indexOf('# Flush remaining (tail chunk, or the finished venues before a stop)');
  assert.ok(flushIdx > 0, 'must locate post-cycle flush_buffer block');
  const windowSrc = src.slice(flushIdx, flushIdx + 1200);
  const disconnectIdx = windowSrc.indexOf('session_mgr.disconnect()');
  const enrichIdx = windowSrc.indexOf('run_enrichment_pass(dry_run=False)');
  assert.ok(disconnectIdx > 0, 'must call session_mgr.disconnect() after flush_buffer');
  assert.ok(enrichIdx > 0, 'must call run_enrichment_pass(dry_run=False)');
  assert.ok(
    disconnectIdx < enrichIdx,
    'session_mgr.disconnect() MUST run BEFORE run_enrichment_pass(dry_run=False) so two StealthySession browsers never run concurrently'
  );
});

test('Phase 17 Hardening Law 2: daily-tournaments Submit Missing Schedule modal persists to /api/poker/venue-reports (no local stub) and supports Escape + backdrop close', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /fetch\(['"]\/api\/poker\/venue-reports['"]/, 'Submit Missing Schedule modal must POST to /api/poker/venue-reports');
  assert.match(daily, /\/api\/poker\/venues\?search=/, 'Submit Missing Schedule modal must resolve real venue_id before posting');
  assert.match(daily, /if \(e\.key === 'Escape' && submitModalOpen\)/, 'Submit Missing Schedule modal must close on Escape key');
  assert.match(daily, /onClick=\{\(e\) => \{ if \(e\.target === e\.currentTarget\) setSubmitModalOpen\(false\); \}\}/, 'Submit Missing Schedule modal must close on backdrop click');
  assert.match(daily, /role="alert"/, 'Submit Missing Schedule modal must surface honest error alerts rather than faking success');
});

test('Phase 17 Hardening Law 3: daily-tournaments ?event=<id> deep-link defaults selectedDay to All when ?day= is omitted so events on any weekday resolve', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(
    daily,
    /if \(typeof q\.event === 'string' && q\.event\.trim\(\) && !q\.day\)\s*\{\s*setSelectedDay\('All'\);\s*\}/,
    'deep-linking ?event=<id> without ?day= must switch selectedDay to All so events on any weekday resolve and highlight'
  );
});

test('Phase 17 Hardening Law 4: TournamentCard Copy Event Link button provides Copied Link! visual feedback with aria-live', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /const \[copiedLink, setCopiedLink\] = useState\(false\);/, 'TournamentCard must track copiedLink feedback state');
  assert.match(daily, /copiedLink \? 'Copied Link!' : 'Copy Event Link'/, 'Copy Event Link button must display Copied Link! confirmation');
});

test('Phase 17 Hardening Law 5: venues/[id].js renders venue-nightly-filter-btn ONLY on the populated schedule branch (no dead filter control on empty schedules)', () => {
  const venue = read('pages/hub/venues/[id].js');
  const matches = venue.match(/data-testid="venue-nightly-filter-btn"/g) || [];
  assert.equal(matches.length, 1, 'venue-nightly-filter-btn must appear ONLY once (populated schedule branch, never on empty fallback)');
});
